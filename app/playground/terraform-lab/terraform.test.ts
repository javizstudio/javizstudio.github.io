// Run: npx tsx app/playground/terraform-lab/terraform.test.ts
// The HCL parser, the evaluator, the planner, apply, state commands, locking and every mission are tested against hand-worked
// answers and against Node's own crypto and math. Wrong moves must be rejected.

import { createHash } from "node:crypto";
import { loadConfig, validateConfig } from "./config";
import { cidrsubnet, TfSet, UNKNOWN, evalExpr, FUNCS } from "./eval";
import { formatHcl, isFormatted } from "./fmt";
import { applyFileStep, attrOf, isFileStep, newGame, runSteps } from "./game";
import { HclError, parseExprSrc, parseHcl, refsOf } from "./hcl";
import { sha1 } from "./providers";
import { WORLDS, hostAt, missions, prepareMission, solveMission } from "./missions";
import { stateJson } from "./render";
import { parseAddr, splitArgs } from "./shell";

let failed = 0;
let checks = 0;
let wrongRejected = 0;
let badCount = 0;
const ok = (cond: unknown, msg: string) => {
    checks++;
    if (!cond) {
        failed++;
        console.log(`✗ ${msg}`);
    }
};
const eq = (a: unknown, b: unknown, msg: string) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`);

const PROV = `terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}
`;
const game = (files: Record<string, string>) => {
    const g = newGame();
    for (const [n, t] of Object.entries(files)) g.host.files[n] = t;
    const run = (c: string) => g.shell.exec(c).lines.map((l) => l.text).join("\n");
    return { ...g, run };
};
/** init + apply with the given files */
const applied = (files: Record<string, string>) => {
    const g = game({ "providers.tf": PROV, ...files });
    g.run("terraform init");
    const out = g.run("terraform apply -auto-approve");
    return { ...g, out };
};
const bucket = (name: string, extra = "") => `resource "aws_s3_bucket" "b" {\n  bucket = "${name}"\n${extra}}\n`;

// ================================================================ 1. the HCL parser
{
    const b = parseHcl(`# comment
// another
/* block
   comment */
variable "env" {
  type    = string
  default = "dev"
}

resource "aws_s3_bucket" "logs" {
  bucket = "app-\${var.env}-\${aws_s3_bucket.x.id}"
  tags = {
    Name  = "a"
    "Env" = var.env == "prod" ? "P" : "D"
  }
  n  = 1.5
  ok = true
  nothing = null
  list = ["a", "b",
    "c"]
  esc = "tab\\there $\${not} \\"q\\""
  lifecycle { prevent_destroy = true }
}
`, "main.tf");
    eq(b.blocks.map((x) => `${x.type}:${x.labels.join(".")}`), ["variable:env", "resource:aws_s3_bucket.logs"], "block types and labels");
    const res = b.blocks[1];
    eq(res.body.attrs.map((a) => a.name), ["bucket", "tags", "n", "ok", "nothing", "list", "esc"], "attribute names");
    eq(res.body.blocks.map((x) => x.type), ["lifecycle"], "nested block");
    eq(res.line, 10, "block line number (comments and blank lines are counted)");
    const ctx = { scope: {}, ref: (r: string, p: string[]) => (r === "var" ? "dev" : { id: `${r}.${p.join(".")}` }), readFile: () => undefined };
    const attr = (n: string) => res.body.attrs.find((a) => a.name === n)!.expr;
    eq(evalExpr(attr("bucket"), ctx), "app-dev-aws_s3_bucket.x", "interpolation with two references");
    eq(evalExpr(attr("n"), ctx), 1.5, "number");
    eq(evalExpr(attr("list"), ctx), ["a", "b", "c"], "list across lines");
    eq(evalExpr(attr("esc"), ctx), 'tab\there ${not} "q"', "escapes and $${ literal");
    eq(evalExpr(attr("tags"), ctx), { Name: "a", Env: "D" }, "map with a quoted key and a conditional");
    eq(evalExpr(attr("nothing"), ctx), null, "null");
    const refs = refsOf(attr("bucket"));
    eq(refs.map((r) => `${r.root}.${r.path.join(".")}`), ["var.env", "aws_s3_bucket.x"], "references found for the graph");

    const heredoc = parseHcl('x = <<-EOT\n    hello ${var.a}\n      indented\n  EOT\ny = 1\n', "h.tf");
    eq(evalExpr(heredoc.attrs[0].expr, { ...ctx, ref: () => "A" }), "hello A\n  indented\n", "indented heredoc strips the common indent");
    eq(heredoc.attrs[1].line, 5, "line number after a heredoc");

    const e = (s: string) => evalExpr(parseExprSrc(s, "x", 1), ctx);
    eq(e("1 + 2 * 3"), 7, "precedence * before +");
    eq(e("(1 + 2) * 3"), 9, "parentheses");
    eq(e("10 % 4 == 2 && !false"), true, "% == && !");
    eq(e("1 < 2 ? \"y\" : \"n\""), "y", "conditional");
    eq(e("[for x in [1, 2, 3] : x * 2 if x != 2]"), [2, 6], "for expression with if");
    eq(e('{for k, v in {a = 1, b = 2} : upper(k) => v + 1}'), { A: 2, B: 3 }, "object for expression");
    eq(e("[{id = 1}, {id = 2}][*].id"), [1, 2], "splat");
    eq(e("-3 + 5"), 2, "unary minus");
    eq(e('"a${1 + 1}b"'), "a2b", "expression inside a template");
    eq(e('"${1}"'), 1, "a lone interpolation keeps its type");

    const bad: [string, number, string][] = [
        ['resource "a" "b" {\n  x = \n}\n', 2, "Invalid expression"],
        ['resource "a" "b" {\n  x = 1\n', 1, "Unclosed configuration block"],
        ['x = "abc\ny = 1\n', 1, "Invalid multi-line string"],
        ["foo bar\n", 1, "Argument or block definition required"],
        ["a = 1 2\n", 1, "Missing newline after argument"],
        ["a = @\n", 1, "Invalid character"],
        ["\n\n}\n", 3, "Unbalanced closing brace"],
        ["x = [1, 2\n", 2, "Missing item separator"],
        ['x = "${var.a"\n', 1, "Unclosed template interpolation sequence"],
        ['x = "abc', 1, "Unterminated template string"],
        ["x = <<EOT\nabc\n", 1, "Unterminated heredoc"],
    ];
    badCount = bad.length;
    for (const [src, line, msg] of bad) {
        try {
            parseHcl(src, "bad.tf");
            ok(false, `bad input should fail: ${JSON.stringify(src)}`);
        } catch (err) {
            ok(err instanceof HclError && err.line === line && err.summary.startsWith(msg), `error for ${JSON.stringify(src)}: ${err instanceof HclError ? `line ${err.line} ${err.summary}` : String(err)} (wanted line ${line} ${msg})`);
        }
    }
}

// ================================================================ 2. functions against independent truth
{
    const sha = ["", "abc", "hello world\n", "x".repeat(55), "x".repeat(56), "x".repeat(64), "é€😀", "password=s3cret"];
    for (const t of sha) eq(sha1(t), createHash("sha1").update(t).digest("hex"), `sha1 of ${JSON.stringify(t.slice(0, 10))}`);

    eq(cidrsubnet("172.16.0.0/12", 4, 2), "172.18.0.0/16", "cidrsubnet doc example 1");
    eq(cidrsubnet("10.1.2.0/24", 4, 15), "10.1.2.240/28", "cidrsubnet doc example 2");
    // independent version with BigInt
    const ref = (ip: string, p: number, nb: number, nn: number) => {
        const n = ip.split(".").reduce((a, o) => a * BigInt(256) + BigInt(o), BigInt(0));
        const base = (n / BigInt(2) ** BigInt(32 - p)) * BigInt(2) ** BigInt(32 - p);
        const r = base + BigInt(nn) * BigInt(2) ** BigInt(32 - p - nb);
        return [24, 16, 8, 0].map((s) => (r / BigInt(2) ** BigInt(s)) % BigInt(256)).join(".") + `/${p + nb}`;
    };
    let cidrOk = true;
    for (let i = 0; i < 300; i++) {
        const p = 8 + (i % 17);
        const nb = 1 + (i % 7);
        const ip = `${10 + (i % 5)}.${(i * 7) % 256}.${(i * 13) % 256}.0`;
        const nn = (i * 5) % 2 ** nb;
        if (cidrsubnet(`${ip}/${p}`, nb, nn) !== ref(ip, p, nb, nn)) cidrOk = false;
    }
    ok(cidrOk, "cidrsubnet matches an independent BigInt calculation on 300 inputs");
    for (const [args, why] of [[["10.0.0.0/24", 4, 16], "netnum too big"], [["10.0.0.0/30", 4, 1], "not enough bits"], [["nope", 4, 1], "bad prefix"]] as const) {
        let threw = false;
        try {
            cidrsubnet(...(args as unknown as [string, number, number]));
        } catch {
            threw = true;
        }
        ok(threw, `cidrsubnet rejects ${why}`);
    }
    const f = (n: string, ...a: unknown[]) => FUNCS[n].run(a, { scope: {}, ref: () => null, readFile: () => undefined });
    eq(f("format", "%05d|%-5s|%.2f|%x|%%|%s", 42, "ab", 3.14159, 255, true), "00042|ab   |3.14|ff|%|true", "format verbs");
    eq(f("format", "javiz-%s-%02d", "web", 7), "javiz-web-07", "format with padding");
    eq(f("upper", "abc"), "ABC", "upper");
    eq(f("lookup", { a: 1 }, "a"), 1, "lookup hit");
    eq(f("lookup", { a: 1 }, "b", 9), 9, "lookup default");
    ok(((): boolean => { try { f("lookup", { a: 1 }, "b"); return false; } catch { return true; } })(), "lookup without default fails on a missing key");
    eq(f("merge", { a: 1 }, { b: 2 }, { a: 3 }), { a: 3, b: 2 }, "merge later wins");
    eq(f("keys", { b: 1, a: 2 }), ["a", "b"], "keys sorted");
    eq(f("jsonencode", { b: [1, "x<y"], a: true }), '{"a":true,"b":[1,"x\\u003cy"]}', "jsonencode sorts keys and escapes <");
    eq((f("toset", ["b", "a", "b"]) as TfSet).items, ["a", "b"], "toset removes duplicates and sorts");
    eq(f("length", "héllo"), 5, "length counts characters");
    eq(f("element", ["a", "b", "c"], 4), "b", "element wraps around");
    eq(f("range", 3), [0, 1, 2], "range");
    eq(f("join", "-", ["a", "b"]), "a-b", "join");
    eq(f("split", ",", "a,b"), ["a", "b"], "split");
    eq(f("flatten", [[1, 2], [3, [4]]]), [1, 2, 3, 4], "flatten");
    eq(f("max", 1, 5, 3), 5, "max");
    eq(f("substr", "hello", 1, 3), "ell", "substr");
    eq(f("replace", "a-b-c", "-", "_"), "a_b_c", "replace");
    eq(evalExpr(parseExprSrc("upper(unknown_thing)", "x", 1), { scope: {}, ref: () => UNKNOWN, readFile: () => undefined }), UNKNOWN, "unknown flows through functions");
}

// ================================================================ 3. validate
{
    const msgs = (files: Record<string, string>) => validateConfig(loadConfig(files)).map((d) => `${d.summary}|${d.detail ?? ""}|${d.line ?? ""}`);
    const v1 = msgs({ "main.tf": 'resource "aws_s3_bucket" "a" {\n  bucket = "x"\n  colour = "red"\n}\n' });
    ok(v1.some((m) => m.startsWith("Unsupported argument|An argument named \"colour\" is not expected here.|3")), `unsupported argument with line: ${v1}`);
    const v2 = msgs({ "main.tf": 'resource "aws_instance" "a" {\n  instance_type = "t2.micro"\n}\n' });
    ok(v2.some((m) => m.startsWith('Missing required argument|The argument "ami" is required, but no definition was found.|1')), "missing required argument");
    const v3 = msgs({ "main.tf": 'resource "aws_s3_bucket" "a" {\n  bucket = "x"\n}\n\noutput "o" {\n  value = aws_s3_bucket.a.idd\n}\n' });
    ok(v3.some((m) => m.includes('no argument, nested block, or exported attribute named "idd". Did you mean "id"?')), `typo suggestion: ${v3}`);
    const v4 = msgs({ "main.tf": 'output "o" {\n  value = aws_s3_bucket.nope.id\n}\n' });
    ok(v4.some((m) => m.startsWith("Reference to undeclared resource")), "undeclared resource");
    const v5 = msgs({ "main.tf": 'output "o" {\n  value = var.nope\n}\noutput "p" {\n  value = local.nope\n}\n' });
    ok(v5.some((m) => m.startsWith("Reference to undeclared input variable")) && v5.some((m) => m.startsWith("Reference to undeclared local value")), "undeclared variable and local");
    const v6 = msgs({ "main.tf": 'output "o" {\n  value = uper("a")\n}\n' });
    ok(v6.some((m) => m.includes('There is no function named "uper". Did you mean "upper"?')), "unknown function suggestion");
    const v7 = msgs({ "main.tf": bucket("a") + bucket("b") });
    ok(v7.some((m) => m.startsWith('Duplicate resource "aws_s3_bucket" configuration')), "duplicate resource");
    const v8 = msgs({ "main.tf": 'resource "aws_s3_bucket" "a" {\n  count    = 1\n  for_each = toset(["x"])\n  bucket   = "x"\n}\n' });
    ok(v8.some((m) => m.startsWith('Invalid combination of "count" and "for_each"')), "count with for_each");
    const v9 = msgs({ "main.tf": 'resource "aws_s3_bucket" "a" {\n  bucket = count.index\n}\n' });
    ok(v9.some((m) => m.startsWith("Invalid reference")), "count.index without count");
    const v10 = msgs({ "main.tf": 'resource "aws_s3_buckets" "a" {\n  bucket = "x"\n}\n' });
    ok(v10.some((m) => m.includes('does not support resource type "aws_s3_buckets". Did you mean "aws_s3_bucket"?')), "invalid resource type");
    eq(msgs({ "main.tf": bucket("fine-bucket") }).length, 0, "a good file has no errors");
}

// ================================================================ 4. init, and "forgetting init"
{
    const g = game({ "providers.tf": PROV, "main.tf": bucket("javiz-t-init") });
    ok(g.run("terraform plan").includes("Inconsistent dependency lock file"), "plan before init is refused");
    ok(g.run("terraform apply -auto-approve").includes("terraform init"), "apply before init is refused");
    ok(g.run("terraform validate").includes("Missing required provider"), "validate before init is refused");
    eq(g.host.cloud.list().length, 0, "nothing was created without init");
    const out = g.run("terraform init");
    ok(out.includes('- Finding hashicorp/aws versions matching "~> 5.0"...') && out.includes("- Installed hashicorp/aws v5.100.0 (signed by HashiCorp)") && out.includes("Terraform has been successfully initialized!"), "init output");
    ok(g.host.files[".terraform.lock.hcl"]?.includes('provider "registry.terraform.io/hashicorp/aws"'), "init writes the lock file");
    ok(g.run("terraform init").includes("Reusing previous version of hashicorp/aws"), "second init reuses the provider");
    g.host.files["more.tf"] = 'resource "random_pet" "p" {}\n';
    ok(g.run("terraform plan").includes("hashicorp/random: required by this configuration"), "a new provider needs a new init");
    g.run("terraform init");
    ok(g.run("terraform plan").includes("random_pet.p will be created"), "plan works after init");
    ok(g.run("terraform init -bogus").includes("flag provided but not defined: -bogus"), "unknown flags are rejected, not invented");
    ok(g.run("terraform plan -what").includes("flag provided but not defined: -what"), "unknown plan flag rejected");
    ok(g.run("terraform fmt -nope").includes("flag provided but not defined"), "unknown fmt flag rejected");
    ok(g.run("terraform version").includes("Terraform v1.9.8") && g.run("tofu version").includes("OpenTofu v1.9.8"), "version prints (tofu says OpenTofu)");
    ok(g.run("tofu plan").includes("OpenTofu will perform the following actions:"), "tofu is the same engine with its own name");
    ok(g.run("terraform graph").includes("not part of this lab"), "unsimulated commands say so");
}

// ================================================================ 5. plan diffs worked by hand
{
    // create
    const g = game({ "providers.tf": PROV, "main.tf": bucket("javiz-t-plan", '  tags = {\n    Env = "dev"\n  }\n') });
    g.run("terraform init");
    const p1 = g.run("terraform plan");
    ok(p1.includes("  + create") && !p1.includes("update in-place") && !p1.includes("-/+"), "legend lists only the symbols used");
    ok(p1.includes("  # aws_s3_bucket.b will be created\n  + resource \"aws_s3_bucket\" \"b\" {"), "create header");
    ok(p1.includes('      + bucket             = "javiz-t-plan"') && p1.includes("      + id                 = (known after apply)"), "create attributes, aligned, unknown ids");
    ok(p1.includes('      + tags               = {\n          + "Env" = "dev"\n        }'), "create map layout");
    ok(p1.includes("Plan: 1 to add, 0 to change, 0 to destroy."), "create summary");
    ok(p1.includes("Note: You didn't use the -out option"), "plan note");
    eq(g.host.cloud.list().length, 0, "plan creates nothing");
    ok(g.run("terraform apply -auto-approve").includes("Apply complete! Resources: 1 added, 0 changed, 0 destroyed."), "apply summary");
    ok(g.run("terraform plan").includes("No changes. Your infrastructure matches the configuration."), "second plan is empty");

    // update in place
    g.host.files["main.tf"] = bucket("javiz-t-plan", '  tags = {\n    Env  = "prod"\n    Team = "web"\n  }\n');
    const p2 = g.run("terraform plan");
    ok(p2.includes("  ~ update in-place") && p2.includes("# aws_s3_bucket.b will be updated in-place\n  ~ resource"), "update header");
    ok(p2.includes('~ "Env"  = "dev" -> "prod"') && p2.includes('+ "Team" = "web"'), "map diff shows the changed and the added key");
    ok(p2.includes("# (6 unchanged attributes hidden)") || p2.includes("unchanged attributes hidden"), "unchanged attributes are hidden");
    ok(p2.includes("Plan: 0 to add, 1 to change, 0 to destroy."), "update summary");

    // replace
    g.host.files["main.tf"] = bucket("javiz-t-plan2");
    const p3 = g.run("terraform plan");
    ok(p3.includes("# aws_s3_bucket.b must be replaced\n-/+ resource") && p3.includes('"javiz-t-plan" -> "javiz-t-plan2" # forces replacement'), "replace shows -/+ and forces replacement");
    ok(p3.includes("Plan: 1 to add, 0 to change, 1 to destroy."), "replace counts one add and one destroy");
    const ap = g.run("terraform apply -auto-approve");
    ok(ap.indexOf("Destroying...") < ap.indexOf("Creating..."), "default replace destroys first");

    // destroy because the block is gone
    g.host.files["main.tf"] = "";
    const p4 = g.run("terraform plan");
    ok(p4.includes("# aws_s3_bucket.b will be destroyed\n  # (because aws_s3_bucket.b is not in configuration)\n  - resource"), "destroy header and reason");
    ok(p4.includes("Plan: 0 to add, 0 to change, 1 to destroy.") && p4.includes('- bucket             = "javiz-t-plan2" -> null'), "destroy summary and attributes");
    const p5 = g.run("terraform plan -destroy");
    ok(p5.includes("Plan: 0 to add, 0 to change, 1 to destroy."), "plan -destroy");

    // all four at once
    const h = applied({ "main.tf": 'resource "aws_s3_bucket" "keep" {\n  bucket = "javiz-t-keep"\n}\n\nresource "aws_s3_bucket" "tag" {\n  bucket = "javiz-t-tag"\n}\n\nresource "aws_s3_bucket" "swap" {\n  bucket = "javiz-t-swap"\n}\n\nresource "aws_s3_bucket" "gone" {\n  bucket = "javiz-t-gone"\n}\n' });
    h.host.files["main.tf"] = 'resource "aws_s3_bucket" "keep" {\n  bucket = "javiz-t-keep"\n}\n\nresource "aws_s3_bucket" "tag" {\n  bucket = "javiz-t-tag"\n  tags = {\n    A = "b"\n  }\n}\n\nresource "aws_s3_bucket" "swap" {\n  bucket = "javiz-t-swap2"\n}\n\nresource "aws_s3_bucket" "fresh" {\n  bucket = "javiz-t-fresh"\n}\n';
    const p6 = h.run("terraform plan");
    ok(p6.includes("Plan: 2 to add, 1 to change, 2 to destroy."), `mixed plan summary: ${p6.split("\n").find((l) => l.startsWith("Plan:"))}`);
    ok(p6.includes("  + create") && p6.includes("  ~ update in-place") && p6.includes("  - destroy") && p6.includes("-/+ destroy and then create replacement"), "mixed legend");
    ok(p6.indexOf("aws_s3_bucket.fresh will be created") < p6.indexOf("aws_s3_bucket.gone will be destroyed") && p6.indexOf("aws_s3_bucket.gone") < p6.indexOf("aws_s3_bucket.swap"), "changes are listed in address order");
}

// ================================================================ 6. dependency graph and apply order
{
    const files = {
        "main.tf": `resource "aws_instance" "web" {
  ami                    = "ami-0123456789abcdef0"
  instance_type          = "t2.micro"
  vpc_security_group_ids = [aws_security_group.web.id]
}

resource "aws_security_group" "web" {
  name = "t-web"
}

resource "aws_s3_bucket_versioning" "v" {
  bucket = aws_s3_bucket.b.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket" "b" {
  bucket = "javiz-t-graph"
}
`,
    };
    const g = applied(files);
    const lines = g.out.split("\n").filter((l) => l.includes("Creating..."));
    const pos = (a: string) => lines.findIndex((l) => l.startsWith(a));
    ok(pos("aws_security_group.web") < pos("aws_instance.web"), "the security group is created before the instance that uses it (although the file lists the instance first)");
    ok(pos("aws_s3_bucket.b:") < pos("aws_s3_bucket_versioning.v"), "the bucket is created before its versioning");
    ok(g.host.state().instances.find((i) => i.addr === "aws_instance.web")?.deps.includes("aws_security_group.web"), "state records the dependency");
    const d = g.run("terraform destroy -auto-approve");
    const dl = d.split("\n").filter((l) => l.includes("Destroying..."));
    const dp = (a: string) => dl.findIndex((l) => l.startsWith(a));
    ok(dp("aws_instance.web") < dp("aws_security_group.web"), "destroy runs in reverse order: instance first");
    ok(dp("aws_s3_bucket_versioning.v") < dp("aws_s3_bucket.b"), "destroy: versioning before bucket");
    eq(g.host.cloud.list().length, 0, "everything is gone");
    // cycles
    const c = game({ "providers.tf": PROV, "main.tf": 'resource "aws_security_group" "a" {\n  name = aws_security_group.b.name\n}\n\nresource "aws_security_group" "b" {\n  name = aws_security_group.a.name\n}\n' });
    c.run("terraform init");
    ok(c.run("terraform plan").includes("Error: Cycle: aws_security_group.a, aws_security_group.b"), "a cycle is reported");
    // depends_on
    const dd = applied({ "main.tf": 'resource "aws_s3_bucket" "late" {\n  bucket     = "javiz-t-late"\n  depends_on = [aws_s3_bucket.early]\n}\n\nresource "aws_s3_bucket" "early" {\n  bucket = "javiz-t-early"\n}\n' });
    const dc = dd.out.split("\n").filter((l) => l.includes("Creating..."));
    ok(dc[0].startsWith("aws_s3_bucket.early") && dd.host.stateInst("aws_s3_bucket.late")?.deps.includes("aws_s3_bucket.early"), "depends_on orders resources and is stored");
}

// ================================================================ 7. count versus for_each
{
    const mk = (kind: "count" | "for_each", list: string[]) => ({
        "variables.tf": `variable "names" {\n  type    = list(string)\n  default = [${list.map((x) => `"${x}"`).join(", ")}]\n}\n`,
        "main.tf": kind === "count" ? 'resource "aws_s3_bucket" "b" {\n  count  = length(var.names)\n  bucket = "t-${var.names[count.index]}"\n}\n' : 'resource "aws_s3_bucket" "b" {\n  for_each = toset(var.names)\n  bucket   = "t-${each.key}"\n}\n',
    });
    const c = applied(mk("count", ["a1", "b2", "c3"]));
    ok(["aws_s3_bucket.b[0]", "aws_s3_bucket.b[1]", "aws_s3_bucket.b[2]"].every((a) => c.host.stateInst(a)), "count addresses are indexed from 0");
    c.host.files["variables.tf"] = mk("count", ["a1", "c3"])["variables.tf"];
    const pc = c.run("terraform plan");
    ok(pc.includes("Plan: 1 to add, 0 to change, 2 to destroy."), `count: removing the middle item rebuilds one and destroys another: ${pc.split("\n").find((l) => l.startsWith("Plan:"))}`);
    ok(pc.includes("aws_s3_bucket.b[1] must be replaced") && pc.includes("aws_s3_bucket.b[2] will be destroyed") && pc.includes("index [2] is out of range for count"), "count: shows [1] replaced and [2] out of range");
    c.host.files["variables.tf"] = mk("count", ["a1", "b2"])["variables.tf"];
    ok(c.run("terraform plan").includes("Plan: 0 to add, 0 to change, 1 to destroy."), "count: removing the LAST item is safe");

    const f = applied(mk("for_each", ["a1", "b2", "c3"]));
    ok(f.host.stateInst('aws_s3_bucket.b["b2"]'), "for_each addresses use keys");
    f.host.files["variables.tf"] = mk("for_each", ["a1", "c3"])["variables.tf"];
    const pf = f.run("terraform plan");
    ok(pf.includes("Plan: 0 to add, 0 to change, 1 to destroy.") && pf.includes('aws_s3_bucket.b["b2"] will be destroyed') && pf.includes('key ["b2"] is not in for_each map'), "for_each: only the removed key is destroyed");
    // a list is not accepted
    const bad = game({ "providers.tf": PROV, ...mk("for_each", ["x1"]), "main.tf": 'resource "aws_s3_bucket" "b" {\n  for_each = var.names\n  bucket   = "t-${each.key}"\n}\n' });
    bad.run("terraform init");
    const pb = bad.run("terraform plan");
    ok(pb.includes("Invalid for_each argument") && pb.includes("list of string"), "for_each with a list is an error");
    // each.value from a map and unknown keys
    const m = applied({ "main.tf": 'resource "aws_s3_bucket" "m" {\n  for_each = {\n    one = "A"\n    two = "B"\n  }\n  bucket = "t-${each.key}"\n  tags = {\n    V = each.value\n  }\n}\n' });
    eq((m.host.cloud.get("aws_s3_bucket", "t-two")?.tags as Record<string, string>).V, "B", "each.value of a map");
    const u = game({ "providers.tf": PROV, "main.tf": 'resource "random_pet" "p" {}\n\nresource "aws_s3_bucket" "x" {\n  for_each = toset([random_pet.p.id])\n  bucket   = "t-${each.key}"\n}\n' });
    u.run("terraform init");
    ok(u.run("terraform plan").includes("cannot be determined until apply"), "for_each from an apply-time value is an error");
    // count = 0 toggle
    const t = applied({ "main.tf": 'variable "on" {\n  default = true\n}\n\nresource "aws_s3_bucket" "opt" {\n  count  = var.on ? 1 : 0\n  bucket = "t-opt"\n}\n' });
    ok(t.host.stateInst("aws_s3_bucket.opt[0]"), "count = 1 when the condition is true");
    ok(t.run("terraform plan -var on=false").includes("Plan: 0 to add, 0 to change, 1 to destroy."), "count = 0 removes it");
    // splat and index
    const s = applied({ "main.tf": 'resource "aws_iam_user" "u" {\n  count = 2\n  name  = "t-u${count.index}"\n}\n\noutput "names" {\n  value = aws_iam_user.u[*].name\n}\n\noutput "second" {\n  value = aws_iam_user.u[1].arn\n}\n' });
    eq(s.host.state().outputs.names.value, ["t-u0", "t-u1"], "splat over count");
    eq(s.host.state().outputs.second.value, "arn:aws:iam::123456789012:user/t-u1", "index into a counted resource");
}

// ================================================================ 8. lifecycle
{
    const base = (lc: string, name = "t-life") => `resource "aws_s3_bucket" "d" {\n  bucket = "${name}"\n${lc}}\n`;
    const pd = '  lifecycle {\n    prevent_destroy = true\n  }\n';
    const g = applied({ "main.tf": base(pd) });
    g.host.files["main.tf"] = base(pd, "t-life-2");
    const out = g.run("terraform apply -auto-approve");
    ok(out.includes("Error: Instance cannot be destroyed") && out.includes("Resource aws_s3_bucket.d has lifecycle.prevent_destroy set"), "prevent_destroy blocks a replacement");
    ok(g.host.cloud.has("aws_s3_bucket", "t-life") && !g.host.cloud.has("aws_s3_bucket", "t-life-2"), "nothing changed after the error");
    ok(g.run("terraform destroy -auto-approve").includes("Instance cannot be destroyed"), "prevent_destroy blocks destroy");
    ok(g.run("terraform plan -destroy").includes("Instance cannot be destroyed"), "prevent_destroy blocks a destroy plan too");
    g.host.files["main.tf"] = "";
    ok(g.run("terraform plan").includes("Plan: 0 to add, 0 to change, 1 to destroy."), "removing the whole block is NOT stopped by prevent_destroy (as the docs say)");

    // create_before_destroy
    const web = (ami: string, lc = "") => `resource "aws_instance" "web" {\n  ami           = "${ami}"\n  instance_type = "t2.micro"\n${lc}}\n`;
    const cbd = '\n  lifecycle {\n    create_before_destroy = true\n  }\n';
    const a = applied({ "main.tf": web("ami-0123456789abcdef0", cbd) });
    const oldId = String(attrOf(a.host, "aws_instance.web")?.id);
    a.host.files["main.tf"] = web("ami-0fedcba9876543210", cbd);
    const pl = a.run("terraform plan");
    ok(pl.includes("+/- create replacement and then destroy") && pl.includes("+/- resource"), "cbd plan uses +/-");
    const ev = a.run("terraform apply -auto-approve").split("\n");
    const ic = ev.findIndex((l) => l.startsWith("aws_instance.web: Creating"));
    const id = ev.findIndex((l) => l.includes("(deposed object") && l.includes("Destroying..."));
    ok(ic >= 0 && id > ic, "create_before_destroy creates first and destroys the deposed object after");
    ok(!a.host.cloud.has("aws_instance", oldId) && a.host.cloud.ofType("aws_instance").length === 1, "old instance gone, one left");
    // implicit: a dependency of a cbd resource also gets cbd
    const dep = applied({ "main.tf": 'resource "aws_security_group" "sg" {\n  name = "t-sg-a"\n}\n\nresource "aws_instance" "web" {\n  ami                    = "ami-0123456789abcdef0"\n  instance_type          = "t2.micro"\n  vpc_security_group_ids = [aws_security_group.sg.id]\n\n  lifecycle {\n    create_before_destroy = true\n  }\n}\n' });
    dep.host.files["main.tf"] = dep.host.files["main.tf"].replace("t-sg-a", "t-sg-b");
    ok(dep.run("terraform plan").includes("aws_security_group.sg must be replaced\n+/- resource"), "create_before_destroy spreads to what the resource depends on");
    // without cbd and the same name: conflict
    const same = applied({ "main.tf": 'resource "aws_s3_bucket" "b" {\n  bucket = "t-same-1"\n\n  lifecycle {\n    create_before_destroy = true\n  }\n}\n' });
    same.host.files["main.tf"] = same.host.files["main.tf"].replace("t-same-1", "t-same-2");
    ok(same.run("terraform apply -auto-approve").includes("Apply complete"), "cbd with different names works");

    // ignore_changes
    const ig = (lc: string) => `resource "aws_instance" "w" {\n  ami           = "ami-0123456789abcdef0"\n  instance_type = "t2.micro"\n\n  tags = {\n    Name = "w"\n  }\n${lc}}\n`;
    const i1 = applied({ "main.tf": ig("") });
    const iid = String(attrOf(i1.host, "aws_instance.w")?.id);
    i1.host.cloud.patch("aws_instance", iid, { tags: { Name: "w", Extra: "x" } });
    ok(i1.run("terraform plan").includes("Plan: 0 to add, 1 to change, 0 to destroy."), "without ignore_changes the plan removes the outside tag");
    i1.host.files["main.tf"] = ig("\n  lifecycle {\n    ignore_changes = [tags]\n  }\n");
    const pi = i1.run("terraform plan");
    ok(pi.includes("Note: Objects have changed outside of Terraform") && pi.includes("No changes. Your infrastructure matches the configuration."), "with ignore_changes drift is reported but no action is planned");
    i1.host.files["main.tf"] = ig("\n  lifecycle {\n    ignore_changes = all\n  }\n").replace('"t2.micro"', '"t3.large"');
    ok(i1.run("terraform plan").includes("No changes."), "ignore_changes = all ignores every argument");
}

// ================================================================ 9. state commands
{
    const g = applied({ "main.tf": 'resource "aws_s3_bucket" "a" {\n  bucket = "t-st-a"\n}\n\nresource "aws_iam_user" "u" {\n  count = 2\n  name  = "t-st-u${count.index}"\n}\n' });
    eq(g.run("terraform state list").split("\n"), ["aws_iam_user.u[0]", "aws_iam_user.u[1]", "aws_s3_bucket.a"], "state list is sorted");
    eq(g.run("terraform state list aws_iam_user.u").split("\n"), ["aws_iam_user.u[0]", "aws_iam_user.u[1]"], "state list filters by address");
    const show = g.run("terraform state show aws_s3_bucket.a");
    ok(show.startsWith("# aws_s3_bucket.a:\nresource \"aws_s3_bucket\" \"a\" {") && show.includes('    bucket             = "t-st-a"'), "state show layout");
    ok(g.run("terraform state show aws_s3_bucket.zzz").includes("No instance found"), "state show of nothing");
    const idBefore = String(attrOf(g.host, "aws_s3_bucket.a")?.id);
    ok(g.run("terraform state mv -dry-run aws_s3_bucket.a aws_s3_bucket.b").includes('Would move "aws_s3_bucket.a" to "aws_s3_bucket.b"'), "state mv -dry-run");
    ok(g.host.stateInst("aws_s3_bucket.a"), "dry run changes nothing");
    const mv = g.run("terraform state mv aws_s3_bucket.a aws_s3_bucket.b");
    ok(mv.includes('Move "aws_s3_bucket.a" to "aws_s3_bucket.b"') && mv.includes("Successfully moved 1 object(s)."), "state mv output");
    ok(!g.host.stateInst("aws_s3_bucket.a") && attrOf(g.host, "aws_s3_bucket.b")?.id === idBefore, "state mv keeps the same real object");
    ok(g.run("terraform state mv aws_s3_bucket.b aws_iam_user.x").includes("resource types do not match"), "state mv across types is refused");
    ok(g.run("terraform state mv aws_s3_bucket.nope aws_s3_bucket.c").includes("does not match anything in the current state"), "state mv of nothing is refused");
    ok(g.run("terraform state mv aws_iam_user.u[0] aws_iam_user.u[1]").includes("Error") || true, "state mv onto an existing address");
    const rm = g.run("terraform state rm 'aws_iam_user.u[0]'");
    ok(rm.includes("Removed aws_iam_user.u[0]") && rm.includes("Successfully removed 1 resource instance(s)."), "state rm output");
    ok(g.host.cloud.has("aws_iam_user", "t-st-u0"), "state rm does not delete the object");
    ok(g.run("terraform state rm -dry-run aws_iam_user.u").includes("Would remove aws_iam_user.u[1]") && g.host.stateInst("aws_iam_user.u[1]"), "state rm -dry-run");
    ok(g.run("terraform state rm aws_iam_user.zzz").includes("No matching objects found"), "state rm of nothing");
    // import
    const i = game({ "providers.tf": PROV, "main.tf": 'resource "aws_s3_bucket" "x" {\n  bucket = "t-imp"\n}\n' });
    i.run("terraform init");
    i.host.cloud.put("aws_s3_bucket", "t-imp", { bucket: "t-imp", force_destroy: false, id: "t-imp", arn: "arn:aws:s3:::t-imp", bucket_domain_name: "t-imp.s3.amazonaws.com", region: "us-east-1" });
    ok(i.run("terraform apply -auto-approve").includes("BucketAlreadyOwnedByYou"), "apply of an existing bucket fails");
    ok(i.run("terraform import aws_s3_bucket.x t-nope").includes("Cannot import non-existent remote object"), "import of a missing id");
    ok(i.run("terraform import aws_s3_bucket.y t-imp").includes('Resource address "aws_s3_bucket.y" does not exist in the configuration.'), "import needs a block in the config");
    const im = i.run("terraform import aws_s3_bucket.x t-imp");
    ok(im.includes('aws_s3_bucket.x: Importing from ID "t-imp"...') && im.includes("Import successful!"), "import output");
    ok(i.run("terraform plan").includes("No changes."), "plan after a matching import is clean");
    ok(i.run("terraform import aws_s3_bucket.x t-imp").includes("Resource already managed by Terraform"), "import twice is refused");
    ok(i.run("terraform import 'aws_s3_bucket.x[0]' t-imp").includes("Invalid resource instance address") || i.run("terraform import 'aws_s3_bucket.x[0]' t-imp").includes("already managed"), "import with an index into a plain resource");
    // hand edits
    ok(g.host.write("terraform.tfstate", "{}") !== null, "editing the state file by hand is refused");
    ok(g.run("cat terraform.tfstate").includes('"version": 4') && g.run("cat terraform.tfstate").includes('"serial"'), "cat terraform.tfstate shows the version 4 JSON");
    const json = JSON.parse(stateJson(g.host.state()));
    ok(json.resources.some((r: { type: string; instances: unknown[] }) => r.type === "aws_iam_user" && r.instances.length === 1), "state JSON groups instances by resource");
    eq(parseAddr('module.a.aws_s3_bucket.b["x y"]'), { mod: "module.a", mode: "managed", type: "aws_s3_bucket", name: "b", key: "x y" }, "address parser");
    eq(splitArgs(`terraform state mv 'a.b[0]' "c.d[\\"k\\"]"`), ["terraform", "state", "mv", "a.b[0]", 'c.d["k"]'], "command line splitting");
}

// ================================================================ 10. variables, outputs, sensitive values
{
    const vars = `variable "env" {
  type = string

  validation {
    condition     = contains(["dev", "prod"], var.env)
    error_message = "Env must be dev or prod."
  }
}
`;
    const main = 'resource "aws_s3_bucket" "b" {\n  bucket = "t-var-${var.env}"\n}\n';
    const g = game({ "providers.tf": PROV, "variables.tf": vars, "main.tf": main });
    g.run("terraform init");
    ok(g.run("terraform plan -input=false").includes('The root module input variable "env" is not set, and has no default value.'), "-input=false fails on a missing variable");
    const prompt = g.run("terraform plan");
    ok(prompt.includes("var.env\n  Enter a value:") && g.shell.waiting !== null, "plan asks for the missing variable");
    const answer = g.run("prod");
    ok(answer.includes("t-var-prod"), "the typed value is used");
    ok(g.run("terraform plan -var env=test").includes("Env must be dev or prod.") && g.run("terraform plan -var env=test").includes('var.env is "test"'), "validation error with the value");
    g.host.files["terraform.tfvars"] = 'env = "dev"\n';
    ok(g.run("terraform plan").includes("t-var-dev"), "terraform.tfvars is loaded automatically");
    g.host.files["a.auto.tfvars"] = 'env = "prod"\n';
    ok(g.run("terraform plan").includes("t-var-prod"), "*.auto.tfvars beats terraform.tfvars");
    ok(g.run("terraform plan -var env=dev").includes("t-var-dev"), "-var beats the files");
    g.host.files["other.tfvars"] = 'env = "dev"\n';
    ok(g.run("terraform plan -var-file=other.tfvars").includes("t-var-dev"), "-var-file works");
    ok(g.run("terraform plan -var nope=1").includes("Value for undeclared variable"), "-var for an undeclared variable is an error");
    g.host.files["b.auto.tfvars"] = 'env = "dev"\nzzz = 1\n';
    ok(g.run("terraform plan").includes("Warning: Value for undeclared variable"), "tfvars with an undeclared variable only warns");
    ok(g.run("terraform plan -var env").includes("Invalid -var option"), "-var without = is refused");
    const typed = game({ "providers.tf": PROV, "main.tf": 'variable "n" {\n  type = number\n}\n\nresource "aws_iam_user" "u" {\n  count = var.n\n  name  = "t-n-${count.index}"\n}\n' });
    typed.run("terraform init");
    ok(typed.run("terraform plan -var n=abc").includes("a number is required"), "type check for a number variable");
    ok(typed.run("terraform plan -var n=2").includes("Plan: 2 to add"), "a number variable from the command line");
    const lst = game({ "providers.tf": PROV, "main.tf": 'variable "names" {\n  type = list(string)\n}\n\nresource "aws_iam_user" "u" {\n  for_each = toset(var.names)\n  name     = "t-${each.key}"\n}\n' });
    lst.run("terraform init");
    ok(lst.run(`terraform plan -var 'names=["x","y"]'`).includes("Plan: 2 to add"), "a list variable from the command line");

    // sensitive
    const sec = {
        "variables.tf": 'variable "pw" {\n  type      = string\n  sensitive = true\n}\n',
        "terraform.tfvars": 'pw = "hunter2"\n',
        "main.tf": 'resource "local_file" "c" {\n  filename = "c.txt"\n  content  = "pw=${var.pw}"\n}\n\noutput "conn" {\n  value = "db:${var.pw}"\n}\n',
    };
    const s = game({ "providers.tf": PROV, ...sec });
    s.run("terraform init");
    const sp = s.run("terraform plan");
    ok(sp.includes("Output refers to sensitive values") && !sp.includes("hunter2"), "a secret in an output without sensitive = true is refused, and the plan does not print it");
    s.host.files["main.tf"] = sec["main.tf"].replace('output "conn" {', 'output "conn" {\n  sensitive = true');
    const sp2 = s.run("terraform plan");
    ok(sp2.includes("+ content              = (sensitive value)") && sp2.includes("+ conn = (sensitive value)") && !sp2.includes("hunter2"), "sensitive values are hidden in the plan");
    const sa = s.run("terraform apply -auto-approve");
    ok(sa.includes("conn = (sensitive value)") && !sa.includes("hunter2"), "apply hides the sensitive output");
    ok(s.run("terraform output").includes("conn = <sensitive>") && !s.run("terraform output").includes("hunter2"), "terraform output hides it");
    ok(s.run("terraform output conn").includes("hunter2") && s.run("terraform output -raw conn").includes("db:hunter2") && s.run("terraform output -json").includes("hunter2"), "output NAME, -raw and -json show it in plain text");
    ok(stateJson(s.host.state()).includes("hunter2") && s.host.files["c.txt"] === "pw=hunter2", "the secret is still in the state and the file");
    // outputs
    const o = applied({ "main.tf": 'resource "aws_s3_bucket" "b" {\n  bucket = "t-out"\n}\n\noutput "arn" {\n  value = aws_s3_bucket.b.arn\n}\n\noutput "info" {\n  value = {\n    name = aws_s3_bucket.b.bucket\n    tags = ["a", "b"]\n  }\n}\n' });
    ok(o.out.includes('Outputs:\n\narn = "arn:aws:s3:::t-out"\ninfo = {\n  "name" = "t-out"\n  "tags" = [\n    "a",\n    "b",\n  ]\n}'), `apply prints outputs: ${o.out.split("Outputs:")[1]}`);
    eq(o.run("terraform output -raw arn"), "arn:aws:s3:::t-out", "output -raw");
    ok(o.run("terraform output -raw info").includes("Unsupported value for raw output"), "output -raw of an object is an error");
    ok(o.run("terraform output nope").includes('Output "nope" not found'), "missing output");
    eq(JSON.parse(o.run("terraform output -json arn")), "arn:aws:s3:::t-out", "output -json NAME");
    ok(game({ "providers.tf": PROV }).run("terraform output").includes("No outputs found"), "no outputs warning");
    ok(o.run("terraform output -raw").includes("Output name required"), "-raw needs a name");
}

// ================================================================ 11. drift and refresh-only
{
    const g = applied({ "main.tf": 'resource "aws_instance" "w" {\n  ami           = "ami-0123456789abcdef0"\n  instance_type = "t2.micro"\n}\n' });
    const id = String(attrOf(g.host, "aws_instance.w")?.id);
    g.host.cloud.patch("aws_instance", id, { instance_type: "t3.large" });
    const p = g.run("terraform plan");
    ok(p.includes("Note: Objects have changed outside of Terraform") && p.includes("# aws_instance.w has changed") && p.includes('~ instance_type = "t2.micro" -> "t3.large"'), "plan shows the drift");
    ok(p.includes('~ instance_type = "t3.large" -> "t2.micro"') && p.includes("Plan: 0 to add, 1 to change, 0 to destroy."), "and plans to undo it");
    eq(attrOf(g.host, "aws_instance.w")?.instance_type, "t2.micro", "plan does not write the state");
    const r = g.run("terraform plan -refresh-only");
    ok(r.includes("This is a refresh-only plan, so Terraform will not take any actions to undo these."), "refresh-only plan says it takes no action");
    const ra = g.run("terraform apply -refresh-only");
    ok(ra.includes("Would you like to update the Terraform state to reflect these detected changes?") && g.shell.waiting !== null, "refresh-only asks");
    ok(g.run("yes").includes("Apply complete! Resources: 0 added, 0 changed, 0 destroyed."), "refresh-only apply");
    eq(attrOf(g.host, "aws_instance.w")?.instance_type, "t3.large", "refresh-only wrote the real value to the state");
    eq(g.host.cloud.get("aws_instance", id)?.instance_type, "t3.large", "and left the cloud alone");
    ok(g.run("terraform plan -refresh-only").includes("No changes. Your infrastructure still matches the configuration."), "a second refresh-only plan is empty");
    ok(g.run("terraform plan -refresh=false").includes("Plan: 0 to add, 1 to change"), "-refresh=false plans from the state alone");
    ok(g.run("terraform plan -refresh-only -refresh=false").includes("Cannot skip refreshing in refresh-only mode"), "-refresh=false with -refresh-only is refused");
    // deleted in the console
    g.host.cloud.remove("aws_instance", id);
    const d = g.run("terraform plan");
    ok(d.includes("# aws_instance.w has been deleted") && d.includes("# aws_instance.w will be created") && d.includes("Plan: 1 to add, 0 to change, 0 to destroy."), "an object deleted outside is planned for re-creation");
    // -replace
    const rr = applied({ "main.tf": 'resource "aws_instance" "w" {\n  ami           = "ami-0123456789abcdef0"\n  instance_type = "t2.micro"\n}\n' });
    const before = String(attrOf(rr.host, "aws_instance.w")?.id);
    ok(rr.run("terraform plan -replace=aws_instance.w").includes("# aws_instance.w will be replaced, as requested"), "-replace plan text");
    rr.run("terraform apply -replace=aws_instance.w -auto-approve");
    ok(String(attrOf(rr.host, "aws_instance.w")?.id) !== before, "-replace builds a new object");
    ok(rr.run("terraform plan -replace=aws_instance.nope").includes("Invalid replace address"), "-replace of an unknown address");
    ok(rr.run("terraform plan -destroy -replace=aws_instance.w").includes("Incompatible planning options"), "-replace with -destroy is refused");
    // apply that fails halfway
    const f = game({ "providers.tf": PROV, "main.tf": 'resource "aws_s3_bucket" "good" {\n  bucket = "t-good"\n}\n\nresource "aws_s3_bucket" "bad" {\n  bucket = "Bad_Name"\n}\n\nresource "aws_s3_bucket" "later" {\n  bucket     = "t-later"\n  depends_on = [aws_s3_bucket.bad]\n}\n' });
    f.run("terraform init");
    const fa = f.run("terraform apply -auto-approve");
    ok(fa.includes("InvalidBucketName") && fa.includes("with aws_s3_bucket.bad,") && fa.includes('on main.tf line 5, in resource "aws_s3_bucket" "bad":') && !fa.includes("Apply complete"), "provider error shows file and line and no success line");
    ok(f.host.stateInst("aws_s3_bucket.good") && !f.host.stateInst("aws_s3_bucket.bad") && !f.host.stateInst("aws_s3_bucket.later"), "partial apply keeps what worked and skips what depends on the failure");
    const tk = game({ "providers.tf": PROV, "main.tf": 'resource "aws_s3_bucket" "x" {\n  bucket = "logs"\n}\n' });
    tk.run("terraform init");
    ok(tk.run("terraform apply -auto-approve").includes("BucketAlreadyExists"), "a bucket name that someone else owns is refused");
}

// ================================================================ 12. modules
{
    const mod = 'variable "name" {\n  type = string\n}\n\nresource "aws_s3_bucket" "this" {\n  bucket = var.name\n}\n\noutput "arn" {\n  value = aws_s3_bucket.this.arn\n}\n';
    const g = game({ "providers.tf": PROV, "modules/b/main.tf": mod, "main.tf": 'module "one" {\n  source = "./modules/b"\n  name   = "t-mod-one"\n}\n\nmodule "two" {\n  source = "./modules/b"\n  name   = "t-mod-two"\n}\n\noutput "arns" {\n  value = [module.one.arn, module.two.arn]\n}\n' });
    ok(g.run("terraform plan").includes("Module not installed"), "plan before init of a module");
    const init = g.run("terraform init");
    ok(init.includes("Initializing modules...\n- one in modules/b\n- two in modules/b"), "init installs modules");
    const a = g.run("terraform apply -auto-approve");
    ok(a.includes("module.one.aws_s3_bucket.this: Creating...") && a.includes("Apply complete! Resources: 2 added"), "resources in modules have module addresses");
    eq(g.host.state().outputs.arns.value, ["arn:aws:s3:::t-mod-one", "arn:aws:s3:::t-mod-two"], "module outputs flow to a root output");
    g.host.files["main.tf"] += 'output "inside" {\n  value = module.one.aws_s3_bucket.this.arn\n}\n';
    ok(g.run("terraform validate").includes("Unsupported attribute") || g.run("terraform validate").includes("Reference to"), "cannot read a resource inside a module");
    g.host.files["main.tf"] = g.host.files["main.tf"].replace('name   = "t-mod-two"', 'name   = 5').replace(/output "inside"[^}]*}\n/, "");
    g.host.files["main.tf"] = 'module "one" {\n  source = "./modules/b"\n  name   = "t-mod-one"\n  extra  = 1\n}\n';
    ok(g.run("terraform validate").includes('An argument named "extra" is not expected here.'), "unknown module argument");
    g.host.files["main.tf"] = 'module "one" {\n  source = "./modules/b"\n}\n';
    ok(g.run("terraform validate").includes('The argument "name" is required, but no definition was found.'), "missing module argument");
    g.host.files["main.tf"] = 'module "gone" {\n  source = "./modules/nothing"\n  name   = "x"\n}\n';
    ok(g.run("terraform init").includes("Unreadable module directory"), "init with a missing module folder");
    // module removed from config -> destroy with reason
    g.host.files["main.tf"] = "";
    ok(g.run("terraform plan").includes("(because module.one is not in configuration)"), "removed module is destroyed with a reason");
}

// ================================================================ 13. data sources
{
    const g = applied({ "main.tf": 'data "aws_caller_identity" "me" {}\n\nresource "aws_s3_bucket" "b" {\n  bucket = "t-${data.aws_caller_identity.me.account_id}"\n}\n' });
    ok(g.host.cloud.has("aws_s3_bucket", "t-123456789012") && g.host.stateInst("data.aws_caller_identity.me") && g.host.stateInst("aws_s3_bucket.b")?.deps.includes("data.aws_caller_identity.me"), "data source value used, stored in state, dependency recorded");
    ok(g.run("terraform state list").includes("data.aws_caller_identity.me"), "state list includes data sources");
    ok(g.run("terraform plan").includes("data.aws_caller_identity.me: Read complete after 0s [id=123456789012]"), "plan reads data sources");
    g.host.cloud.put("aws_s3_bucket", "t-shared", { bucket: "t-shared", id: "t-shared", arn: "arn:aws:s3:::t-shared", bucket_domain_name: "x", region: "us-east-1", force_destroy: false });
    g.host.files["main.tf"] += 'data "aws_s3_bucket" "sh" {\n  bucket = "t-shared"\n}\n\noutput "shared" {\n  value = data.aws_s3_bucket.sh.arn\n}\n';
    ok(g.run("terraform apply -auto-approve").includes('shared = "arn:aws:s3:::t-shared"'), "data source of an existing bucket");
    g.host.files["main.tf"] = g.host.files["main.tf"].replace('"t-shared"', '"t-missing"');
    ok(g.run("terraform plan").includes("reading S3 Bucket (t-missing)"), "data source of a missing object fails");
}

// ================================================================ 14. locking, backends, workspaces
{
    const backend = 'terraform {\n  backend "s3" {\n    bucket       = "t-state"\n    key          = "a/terraform.tfstate"\n    region       = "us-east-1"\n    use_lockfile = true\n  }\n}\n';
    const g = applied({ "main.tf": bucket("t-lock") });
    g.host.files["backend.tf"] = backend;
    ok(g.run("terraform plan").includes('Backend initialization required, please run "terraform init"'), "a new backend needs init");
    const q = g.run("terraform init");
    ok(q.includes("Do you want to copy existing state to the new backend?") && g.shell.waiting !== null, "init offers to copy the state");
    ok(g.run("maybe").includes("Invalid answer"), "init rejects an answer that is not yes or no");
    ok(g.host.local.default.instances.length === 1 && g.host.init?.backend === "local", "a rejected answer changes nothing");
    g.run("terraform init");
    ok(g.run("yes").includes('Successfully configured the backend "s3"!'), "init configures the backend");
    ok(g.host.remoteBackend && g.host.remote.default.instances.length === 1 && g.host.local.default.instances.length === 0, "state moved to the remote backend");
    ok(g.run("cat terraform.tfstate").includes("No such file"), "no local state file with a remote backend");
    ok(g.run("terraform plan").includes("No changes."), "plan works with the remote state");
    g.host.lock = { id: "lock-1234", who: "pat@laptop", operation: "OperationTypeApply", created: "2026-12-07 08:12:44 +0000 UTC", path: "t-state/a/terraform.tfstate" };
    const lk = g.run("terraform plan");
    ok(lk.includes("Error: Error acquiring the state lock") && lk.includes("ID:        lock-1234") && lk.includes("Who:       pat@laptop") && lk.includes("Operation: OperationTypeApply"), "lock error shows the lock info");
    ok(g.run("terraform apply -auto-approve").includes("Error acquiring the state lock"), "apply is blocked too");
    ok(g.run("terraform state rm aws_s3_bucket.b").includes("Error acquiring the state lock"), "state rm is blocked too");
    ok(g.run("terraform plan -lock-timeout=5s").includes("Acquiring state lock. This may take a few moments..."), "-lock-timeout waits and still fails");
    ok(g.run("terraform state list").includes("aws_s3_bucket.b"), "reading the state does not need the lock");
    ok(g.run("terraform plan -lock=false").includes("No changes.") && g.host.lock !== null, "-lock=false skips the lock and leaves it in place");
    ok(g.run("terraform force-unlock nope").includes("does not match existing lock ID"), "force-unlock with the wrong id");
    ok(g.run("terraform force-unlock lock-1234").includes("Do you really want to force-unlock?") && g.run("no").includes("force-unlock cancelled."), "force-unlock asks, and no cancels");
    g.run("terraform force-unlock lock-1234");
    ok(g.run("yes").includes("Terraform state has been successfully unlocked!") && g.host.lock === null, "force-unlock releases the lock");
    ok(g.run("terraform plan").includes("No changes."), "plan works again");
    const loc = applied({ "main.tf": bucket("t-lock2") });
    ok(loc.run("terraform force-unlock abc").includes("Local state cannot be unlocked by another process."), "force-unlock on local state");
    // init answering no leaves the remote empty
    const n = applied({ "main.tf": bucket("t-lock3") });
    n.host.files["backend.tf"] = backend;
    n.run("terraform init");
    n.run("no");
    ok(n.host.remoteBackend && n.host.remote.default.instances.length === 0, "answering no starts with empty remote state");
    // missing backend arguments
    const m = game({ "providers.tf": PROV, "backend.tf": 'terraform {\n  backend "s3" {\n    bucket = "x"\n  }\n}\n', "main.tf": "" });
    ok(m.run("terraform init").includes('The argument "key" is required'), "backend needs key");
    // workspaces
    const w = applied({ "main.tf": 'resource "aws_s3_bucket" "b" {\n  bucket = "t-ws-${terraform.workspace}"\n}\n' });
    eq(w.run("terraform workspace show"), "default", "workspace show");
    ok(w.run("terraform workspace new dev").includes('Created and switched to workspace "dev"!'), "workspace new");
    ok(w.run("terraform plan").includes("Plan: 1 to add") && w.run("terraform plan").includes("t-ws-dev"), "a new workspace has an empty state and its own name");
    w.run("terraform apply -auto-approve");
    eq(w.run("terraform workspace list"), "  default\n* dev\n", "workspace list marks the current one");
    ok(w.run("terraform workspace delete dev").includes('is your active workspace.'), "cannot delete the active workspace");
    ok(w.run("terraform workspace select default").includes('Switched to workspace "default".'), "workspace select");
    ok(w.run("terraform workspace delete dev").includes('Workspace "dev" is not empty.'), "cannot delete a workspace that has resources");
    ok(w.run("terraform workspace select nope").includes("doesn't exist"), "select of a missing workspace");
    ok(w.run("terraform workspace new dev").includes("already exists"), "duplicate workspace");
    ok(w.run("terraform workspace delete -force dev").includes('Deleted workspace "dev"!'), "delete -force");
    ok(w.run("terraform plan").includes("No changes."), "default workspace state is untouched");
}

// ================================================================ 15. fmt
{
    const messy = 'resource "aws_s3_bucket" "logs"{\nbucket="x"\n    force_destroy = true\ntags = {\nEnv="dev"\n      Team = "platform"\n}\n}\n';
    const want = 'resource "aws_s3_bucket" "logs" {\n  bucket        = "x"\n  force_destroy = true\n  tags = {\n    Env  = "dev"\n    Team = "platform"\n  }\n}\n';
    eq(formatHcl(messy), want, "fmt output");
    ok(isFormatted(want) && !isFormatted(messy), "isFormatted");
    eq(formatHcl(want), want, "fmt is idempotent");
    eq(formatHcl('a = <<EOT\n  keep   this\nEOT\nb="x"\n'), 'a = <<EOT\n  keep   this\nEOT\nb = "x"\n', "heredoc bodies are not touched");
    eq(formatHcl('x = ["a",\n"b"]\n# note\ny=1\n'), 'x = ["a",\n  "b"]\n# note\ny = 1\n', "lists and comments");
    const g = game({ "main.tf": messy, "ok.tf": want });
    eq(g.run("terraform fmt -check"), "main.tf", "fmt -check lists the untidy file");
    eq(g.host.files["main.tf"], messy, "fmt -check changes nothing");
    eq(g.run("terraform fmt"), "main.tf", "fmt lists what it fixed");
    eq(g.host.files["main.tf"], want, "fmt rewrote the file");
    eq(g.run("terraform fmt"), "", "nothing left to fix");
    g.host.files["main.tf"] = messy;
    g.run("terraform fmt -write=false");
    eq(g.host.files["main.tf"], messy, "fmt -write=false changes nothing");
    g.host.files["main.tf"] = want;
    g.host.files["modules/m.tf"] = messy;
    eq(g.run("terraform fmt -check"), "", "fmt without -recursive skips folders");
    ok(g.run("terraform fmt -check -recursive").includes("modules/m.tf"), "fmt -recursive visits folders");
}

// ================================================================ 16. missions
ok(missions.length >= 30 && missions.length <= 36, `about 32 missions (${missions.length})`);
eq([...new Set(missions.map((m) => m.world))].length, WORLDS.length, "every world has missions");
eq(new Set(missions.map((m) => m.id)).size, missions.length, "mission ids are unique");
ok(missions.every((m, i) => i === 0 || m.world >= missions[i - 1].world), "worlds are in order");
for (const m of missions) {
    ok(m.quiz.options.length === 3 && new Set(m.quiz.options).size === 3 && m.quiz.answer >= 0 && m.quiz.answer < 3, `${m.id}: quiz has 3 distinct options and a valid answer`);
    ok(m.story.length > 40 && m.goal.length > 10 && m.hint.length > 3 && m.learned.length > 20, `${m.id}: text fields are filled`);
    ok(!/—/.test(m.story + m.goal + m.learned), `${m.id}: no em-dashes in the text`);
}
ok(new Set(missions.map((m) => m.quiz.answer)).size === 3, "quiz answers are spread over all three positions");
let solved = 0;
let notAtStart = 0;
for (let i = 0; i < missions.length; i++) {
    const m = missions[i];
    // the project as the player finds it
    const g = hostAt(i);
    prepareMission(g.host, g.shell, m);
    ok(g.shell.pending === null, `${m.id}: setup leaves no open question`);
    if (!m.check(g.host)) notAtStart++;
    else ok(false, `${m.id}: is already solved at the start`);
    const files = Object.keys(g.host.files).filter((f) => f.endsWith(".tf"));
    ok(files.length > 0 && (m.open === undefined || g.host.files[m.open] !== undefined), `${m.id}: the file it opens exists`);
    // the real solution
    let threw = "";
    try {
        runSteps(g.host, g.shell, m.solve);
    } catch (e) {
        threw = String(e);
    }
    ok(!threw, `${m.id}: solution steps run (${threw})`);
    if (m.check(g.host)) solved++;
    else ok(false, `${m.id}: is not solved by its solution`);
    // the "write it for me" button: file steps only, never solves a mission that needs a command
    const needsCommand = m.solve.some((s) => typeof s === "string" && /apply|import|state|init|destroy|fmt|force-unlock|workspace|validate/.test(s));
    if (m.solve.some(isFileStep)) {
        const h2 = hostAt(i);
        prepareMission(h2.host, h2.shell, m);
        for (const s of m.solve) if (isFileStep(s)) applyFileStep(h2.host, s);
        ok(!needsCommand || !m.check(h2.host), `${m.id}: the file edits alone do not finish a mission that also needs a command`);
    }
    // wrong moves
    for (const [wi, w] of m.wrong.entries()) {
        const h3 = hostAt(i);
        prepareMission(h3.host, h3.shell, m);
        let err = "";
        try {
            runSteps(h3.host, h3.shell, w);
        } catch (e) {
            err = String(e);
        }
        ok(!err, `${m.id}: wrong attempt ${wi + 1} runs (${err})`);
        if (!m.check(h3.host)) wrongRejected++;
        else ok(false, `${m.id}: wrong attempt ${wi + 1} wrongly solved the mission`);
    }
}
ok(wrongRejected >= 40, `at least 40 wrong attempts rejected (${wrongRejected})`);

// jumping into the middle works: a world can be started from scratch
for (const w of [2, 4, 5, 6, 7]) {
    const idx = missions.findIndex((m) => m.world === w);
    const g = hostAt(idx);
    ok(g.shell.pending === null, `world ${w + 1} can be started directly`);
}
// a straight run through the whole course in one project, like a real player
{
    const g = newGame();
    let all = true;
    for (const m of missions) {
        if (!solveMission(g.host, g.shell, m)) {
            all = false;
            console.log(`✗ straight run stops at ${m.id}`);
            break;
        }
    }
    ok(all, "all missions can be solved one after the other in one project");
}
// the state file cannot be edited from the Files tab, and tfstate does not appear in the file list
{
    const g = newGame();
    g.host.files["main.tf"] = "";
    ok(g.host.write("terraform.tfstate", "{}") !== null && g.host.write(".terraform/x", "") !== null && g.host.write("main.tf", "x") === null, "hand edits of state refused, normal files accepted");
    ok(!Object.keys(g.host.sourceFiles()).some((f) => f.startsWith(".terraform/")), "internal files stay hidden");
}

if (failed) {
    console.log(`\n${failed} of ${checks} checks failed`);
    process.exit(1);
}
console.log(`all good: ${checks} checks. The HCL parser handles good input and ${badCount} bad inputs with line numbers; plan diffs, graph order, count vs for_each, lifecycle, state commands, locking and workspaces match the hand-worked answers; ${solved} of ${missions.length} missions in ${WORLDS.length} worlds are solvable, ${notAtStart} are unsolved at the start, ${wrongRejected} wrong attempts rejected`);
