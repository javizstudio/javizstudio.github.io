// Missions for Terraform Lab: write .tf files, run the real commands, watch a pretend cloud change.
//
// Checked against (fetched while writing this course, December 2026):
//   https://developer.hashicorp.com/terraform/cli/commands/init              (init, -upgrade, -reconfigure, -migrate-state, -force-copy, -backend=false)
//   https://developer.hashicorp.com/terraform/cli/commands/plan              (symbols + - ~ -/+, -destroy, -refresh-only, -refresh=false, -replace, -var, -var-file, -out, "Plan: X to add...")
//   https://developer.hashicorp.com/terraform/cli/commands/apply             (-auto-approve, -lock=false, -lock-timeout, -input=false, -replace, saved plans)
//   https://developer.hashicorp.com/terraform/cli/commands/destroy           (alias for apply -destroy)
//   https://developer.hashicorp.com/terraform/cli/commands/validate          (needs init, "does not validate remote services", -json)
//   https://developer.hashicorp.com/terraform/cli/commands/fmt               (-check, -diff, -list=false, -write=false, -recursive)
//   https://developer.hashicorp.com/terraform/cli/commands/output            (-json, -raw, sensitive shown as <sensitive>, plain text when asked by name)
//   https://developer.hashicorp.com/terraform/cli/commands/import            (ADDRESS ID, quoting 'aws_instance.baz[0]')
//   https://developer.hashicorp.com/terraform/cli/commands/state/list        (addresses, sorted)
//   https://developer.hashicorp.com/terraform/cli/commands/state/mv          (SOURCE DESTINATION, -dry-run)
//   https://developer.hashicorp.com/terraform/cli/commands/state/rm          (forget without destroying, -dry-run)
//   https://developer.hashicorp.com/terraform/cli/commands/workspace/new     (Created and switched to workspace "x"!)
//   https://developer.hashicorp.com/terraform/cli/commands/workspace/delete  (must be empty unless -force, not the current workspace)
//   https://developer.hashicorp.com/terraform/cli/commands/force-unlock      (LOCK_ID, -force)
//   https://developer.hashicorp.com/terraform/language/meta-arguments/count          (count.index, instances are indexed from 0)
//   https://developer.hashicorp.com/terraform/language/meta-arguments/for_each       (each.key, each.value, toset(), lists are not accepted)
//   https://developer.hashicorp.com/terraform/language/meta-arguments/lifecycle      (prevent_destroy, create_before_destroy, ignore_changes; removing the block still destroys)
//   https://developer.hashicorp.com/terraform/language/block/module                  (source, local paths, run init after changing source)
//   https://developer.hashicorp.com/terraform/language/block/output                  (sensitive = true, "(sensitive value)", sensitive values are still in state)
//   https://developer.hashicorp.com/terraform/language/values/variables              (precedence: -var, *.auto.tfvars, terraform.tfvars, default; sensitive; validation)
//   https://developer.hashicorp.com/terraform/language/validate                      (variable validation, error_message)
//   https://developer.hashicorp.com/terraform/language/functions/cidrsubnet          (cidrsubnet("10.1.2.0/24", 4, 15) = 10.1.2.240/28, cidrsubnet("172.16.0.0/12", 4, 2) = 172.18.0.0/16)
//   https://developer.hashicorp.com/terraform/language/state/locking                 (automatic locking, -lock=false, force-unlock needs the lock ID)
//   https://developer.hashicorp.com/terraform/language/backend/s3                    (bucket, key, region, use_lockfile = true; DynamoDB locking is deprecated; env:/<workspace>/ key prefix)
//   https://developer.hashicorp.com/terraform/tutorials/aws-get-started/aws-build    (init output, "Success! The configuration is valid.", plan output layout)
//   https://opentofu.org/  and  https://opentofu.org/docs/intro/migration/           (OpenTofu is the open-source fork, a drop-in replacement with the same commands)
//
// Not checked word for word (written from memory, so the simulator may differ in small ways): the exact text of the lock error, the backend
// "initialization required" message, the "Inconsistent dependency lock file" message, and provider API errors. The commands, flags, plan symbols and
// the "Plan: X to add, Y to change, Z to destroy." line are the checked part. Provider versions are examples.

import { loadConfig, validateConfig } from "./config";
import { unformatted } from "./fmt";
import { attrOf, countRefs, inState, newGame, planClean, runSteps, type Step } from "./game";
import type { TfHost } from "./host";
import { TfShell } from "./shell";
import type { Rank, SimMission, SimWorld } from "../components/sim/types";

export const WORLDS: readonly SimWorld[] = [
    { icon: "🌱", title: "First steps", summary: "init, plan, apply and destroy. Read a plan, change a resource in place and clean up." },
    { icon: "🔗", title: "Resources and links", summary: "Reference one resource from another, see what forces a replacement, fix a wrong order and replace on purpose." },
    { icon: "🎛", title: "Variables and outputs", summary: "Variables, tfvars files, validation, locals, outputs and secrets that stay hidden." },
    { icon: "🔢", title: "Count, for_each, functions", summary: "Make many copies, meet the count index trap, use for_each and a few built-in functions." },
    { icon: "🧩", title: "Modules and data", summary: "Read facts with a data source, build a module and pass values in and out of it." },
    { icon: "🗂", title: "State surgery", summary: "Rename without destroying, forget without deleting, import what already exists and move from count to for_each." },
    { icon: "🛡", title: "Safety nets", summary: "prevent_destroy, create_before_destroy, ignore_changes and what to do about drift." },
    { icon: "👥", title: "Teams and tidy code", summary: "fmt, validate, a remote backend, a stuck lock and workspaces." },
];

export type Mission = SimMission & {
    /** Start from an empty project. False means "keep what the last mission left". */
    fresh: boolean;
    files?: Record<string, string>;
    /** Commands run in silence before the mission starts (a "yes" line answers a question) */
    setup?: string[];
    /** Files written after setup: what you see when the mission starts */
    files2?: Record<string, string>;
    setup2?: string[];
    /** Something happens outside Terraform: a teammate clicks in the console, a lock appears */
    after?: (h: TfHost, sh: TfShell) => void;
    check: (h: TfHost) => boolean;
    hint: string;
    /** A way to solve it. The tests run it, and "Write it for me" applies its file edits. */
    solve: Step[];
    /** Plausible mistakes. Each one must leave the mission unsolved. */
    wrong: Step[][];
    open?: string;
    fixLabel?: string;
};

/** Write HCL in TypeScript strings: @{ stands for ${ */
const hcl = (s: string) => s.replace(/@\{/g, "${");

const PROVIDERS = hcl(`terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = "us-east-1"
}
`);

const INIT = ["terraform init"];
const INIT_APPLY = ["terraform init", "terraform apply -auto-approve"];

const bucketObj = (name: string, tags: Record<string, string>) => ({ bucket: name, force_destroy: false, tags, id: name, arn: `arn:aws:s3:::${name}`, bucket_domain_name: `${name}.s3.amazonaws.com`, region: "us-east-1" });
const hasBucket = (h: TfHost, name: string) => h.cloud.has("aws_s3_bucket", name);
const events = (h: TfHost) => h.lastApply;
const LOCK_ID = "b9c4e2d1-7a3f-4c55-8d61-2f0e9a7b1c33";

const MODULE_BUCKET = hcl(`variable "name" {
  type = string
}

resource "aws_s3_bucket" "this" {
  bucket = var.name
}

output "arn" {
  value = aws_s3_bucket.this.arn
}
`);

const LOGS_BUCKET = hcl(`resource "aws_s3_bucket" "logs" {
  bucket = "javiz-demo-logs"
}
`);

const NAMES_VAR = (list: string) => hcl(`variable "names" {
  type    = list(string)
  default = [${list}]
}
`);

export const missions: Mission[] = [
    // ------------------------------------------------------------------ World 1: First steps
    {
        id: "init",
        world: 0,
        icon: "🌱",
        title: "Say hello with init",
        story: "Welcome to the platform team. Your project folder has two files: providers.tf and main.tf. They describe one S3 bucket. Before Terraform can do anything it has to download the AWS plugin. That is what init is for.",
        goal: "Run terraform init in the terminal.",
        learned: "terraform init downloads the providers (and modules) your files need and sets up the backend. Run it first, and again when you add a provider, a module or a backend.",
        quiz: { question: "What does terraform init do?", options: ["It downloads providers and modules and sets up the backend", "It creates the resources in the cloud", "It tidies the formatting of your files"], answer: 0 },
        fresh: true,
        files: { "providers.tf": PROVIDERS, "main.tf": LOGS_BUCKET },
        open: "main.tf",
        check: (h) => !!h.init?.providers.aws,
        hint: "terraform init",
        solve: ["terraform init"],
        wrong: [["terraform plan"], ["terraform validate"], ["ls"]],
    },
    {
        id: "plan",
        world: 0,
        icon: "🔍",
        title: "Read the plan",
        story: "Now ask Terraform what it would do. A plan is only a preview. It changes nothing. Look for the + sign in front of the bucket.",
        goal: "Run terraform plan and read it. The plan should say 1 to add.",
        learned: "terraform plan compares your files with the state and the real cloud, then prints what it would do. + means create. Nothing changes until you apply.",
        quiz: { question: "In a plan, what does a + in front of a resource mean?", options: ["Terraform will destroy it", "Terraform will create it", "Terraform will update it in place"], answer: 1 },
        fresh: false,
        check: (h) => h.lastPlanSummary?.add === 1 && h.cloud.list().length === 0,
        hint: "terraform plan",
        solve: ["terraform plan"],
        wrong: [["terraform apply -auto-approve"], ["terraform init"]],
    },
    {
        id: "apply",
        world: 0,
        icon: "🚀",
        title: "Apply it",
        story: "The plan looks right, so make it real. terraform apply shows the plan again and asks for a yes. Only the word yes counts.",
        goal: "Create the bucket with terraform apply. Type yes when it asks.",
        learned: "terraform apply runs the plan. It asks you to type yes first. Add -auto-approve to skip the question in scripts. The result is saved in the state.",
        quiz: { question: "You type y at the apply question. What happens?", options: ["Terraform applies the plan", "Nothing is applied, because only the word yes is accepted", "Terraform applies half of the plan"], answer: 1 },
        fresh: false,
        check: (h) => inState(h, "aws_s3_bucket.logs") && hasBucket(h, "javiz-demo-logs"),
        hint: "terraform apply",
        solve: ["terraform apply", "yes"],
        wrong: [["terraform apply", "no"], ["terraform apply", "y"], ["terraform plan"]],
    },
    {
        id: "update",
        world: 0,
        icon: "✏️",
        title: "Change it in place",
        story: "Your lead wants every bucket tagged with its team. Add a tags block to the bucket in main.tf, save, then apply. Watch for the ~ sign. It means the bucket is updated, not rebuilt.",
        goal: 'Tag the bucket with Team = "platform" and apply.',
        learned: "Changing an argument that the cloud can update (like tags) gives ~ update in-place. The object keeps its id and nothing is rebuilt.",
        quiz: { question: "What does ~ mean in a plan?", options: ["The resource is updated in place", "The resource is destroyed and created again", "The resource is ignored"], answer: 0 },
        fresh: false,
        check: (h) => attrOf(h, "aws_s3_bucket.logs")?.tags !== undefined && (h.cloud.get("aws_s3_bucket", "javiz-demo-logs")?.tags as Record<string, string> | undefined)?.Team === "platform",
        hint: 'Add tags = { Team = "platform" } inside the resource block in main.tf, Save, then run terraform apply.',
        solve: [{ file: "main.tf", replace: ['  bucket = "javiz-demo-logs"\n', '  bucket = "javiz-demo-logs"\n\n  tags = {\n    Team = "platform"\n  }\n'] }, "terraform apply -auto-approve"],
        wrong: [[{ file: "main.tf", replace: ['  bucket = "javiz-demo-logs"\n', '  bucket = "javiz-demo-logs"\n\n  tags = {\n    Team = "platform"\n  }\n'] }], ["terraform apply -auto-approve"], [{ file: "main.tf", replace: ['"javiz-demo-logs"', '"javiz-demo-logs-2"'] }, "terraform apply -auto-approve"]],
        fixLabel: "Add the tags for me",
        open: "main.tf",
    },
    {
        id: "destroy",
        world: 0,
        icon: "🧹",
        title: "Clean up with destroy",
        story: "The demo is over. Remove everything Terraform made. Everything it knows about is listed in the state, so it can remove exactly those objects and nothing else.",
        goal: "Run terraform destroy and type yes.",
        learned: "terraform destroy removes every object in the state. It asks for yes first, and it is the same as terraform apply -destroy. terraform plan -destroy shows the damage first.",
        quiz: { question: "How can you see what a destroy would remove, without removing anything?", options: ["terraform plan -destroy", "terraform destroy -auto-approve", "terraform validate"], answer: 0 },
        fresh: false,
        check: (h) => h.cloud.list().length === 0 && h.state().instances.length === 0 && h.state().serial > 0,
        hint: "terraform destroy",
        solve: ["terraform destroy", "yes"],
        wrong: [["terraform plan -destroy"], ["terraform destroy", "no"]],
    },

    // ------------------------------------------------------------------ World 2: Resources and links
    {
        id: "link",
        world: 1,
        icon: "🔗",
        title: "Link two resources",
        story: "You want versioning on the bucket. The file lists the versioning first and gives the bucket name as plain text, so Terraform does not know the bucket must come first. Apply it and see what goes wrong.",
        goal: "Make both the bucket and its versioning exist. Refer to the bucket instead of typing its name.",
        learned: "A reference like aws_s3_bucket.logs.id does two jobs: it reads a value, and it tells Terraform the order. Terraform builds a graph from references, so the bucket is made first.",
        quiz: { question: "How does Terraform know to create the bucket before its versioning?", options: ["It creates resources in the order of the file", "The versioning refers to aws_s3_bucket.logs.id, so it depends on the bucket", "It always creates buckets first"], answer: 1 },
        fresh: true,
        files: {
            "providers.tf": PROVIDERS,
            "main.tf": hcl(`resource "aws_s3_bucket_versioning" "logs" {
  bucket = "javiz-link-logs"

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket" "logs" {
  bucket = "javiz-link-logs"
}
`),
        },
        setup: INIT,
        check: (h) => inState(h, "aws_s3_bucket.logs") && inState(h, "aws_s3_bucket_versioning.logs"),
        hint: 'Change bucket = "javiz-link-logs" in the versioning block to bucket = aws_s3_bucket.logs.id, then apply.',
        solve: [{ file: "main.tf", replace: ['resource "aws_s3_bucket_versioning" "logs" {\n  bucket = "javiz-link-logs"', 'resource "aws_s3_bucket_versioning" "logs" {\n  bucket = aws_s3_bucket.logs.id'] }, "terraform apply -auto-approve"],
        wrong: [["terraform apply -auto-approve"], [{ file: "main.tf", replace: ['resource "aws_s3_bucket_versioning" "logs" {\n  bucket = "javiz-link-logs"', 'resource "aws_s3_bucket_versioning" "logs" {\n  bucket = aws_s3_bucket.logs.id'] }]],
        fixLabel: "Link them for me",
        open: "main.tf",
    },
    {
        id: "replace",
        world: 1,
        icon: "♻️",
        title: "When a change means a rebuild",
        story: "The bucket and its versioning exist. Now the team wants a better name: javiz-link-logs-v2. A bucket cannot be renamed in S3, so Terraform has to build a new one. Change the name, read the plan, then apply.",
        goal: "Rename the bucket to javiz-link-logs-v2 and apply. The versioning must follow the new bucket.",
        learned: 'An argument marked "forces replacement" cannot be changed in place. Terraform destroys the object and creates a new one (-/+). Things that refer to it are rebuilt too.',
        quiz: { question: 'The plan shows # forces replacement next to bucket. What will happen?', options: ["The bucket is renamed in place", "The old bucket is destroyed and a new one is created", "Terraform refuses to apply"], answer: 1 },
        fresh: true,
        files: {
            "providers.tf": PROVIDERS,
            "main.tf": hcl(`resource "aws_s3_bucket" "logs" {
  bucket = "javiz-link-logs"
}

resource "aws_s3_bucket_versioning" "logs" {
  bucket = aws_s3_bucket.logs.id

  versioning_configuration {
    status = "Enabled"
  }
}
`),
        },
        setup: INIT_APPLY,
        check: (h) => hasBucket(h, "javiz-link-logs-v2") && !hasBucket(h, "javiz-link-logs") && attrOf(h, "aws_s3_bucket_versioning.logs")?.bucket === "javiz-link-logs-v2",
        hint: 'Change bucket = "javiz-link-logs" to bucket = "javiz-link-logs-v2" in main.tf, Save, run terraform plan to read it, then apply.',
        solve: [{ file: "main.tf", replace: ['"javiz-link-logs"', '"javiz-link-logs-v2"'] }, "terraform plan", "terraform apply -auto-approve"],
        wrong: [
            [{ file: "main.tf", replace: ['"javiz-link-logs"', '"javiz-link-logs-v2"'] }],
            [{ file: "main.tf", replace: ['  bucket = "javiz-link-logs"\n', '  bucket = "javiz-link-logs"\n  tags   = { A = "b" }\n'] }, "terraform apply -auto-approve"],
            // adding a second bucket instead of renaming leaves the old one behind
            [{ file: "main.tf", replace: ["aws_s3_bucket.logs.id", "aws_s3_bucket.logs2.id"] }, { file: "main.tf", append: 'resource "aws_s3_bucket" "logs2" {\n  bucket = "javiz-link-logs-v2"\n}\n' }, "terraform apply -auto-approve"],
        ],
        fixLabel: "Rename it for me",
        open: "main.tf",
    },
    {
        id: "order",
        world: 1,
        icon: "🧭",
        title: "A server and its firewall",
        story: 'A web server must sit behind a security group. Someone typed a security group id into the server by hand: "sg-0123456789abcdef0". That group does not exist. The plan looks fine, but the apply will fail.',
        goal: "Create the security group and the web server, with the server using the group you just created.",
        learned: "Hard-coded ids hide the link between resources. Refer to aws_security_group.web.id and Terraform creates the group first and fills in the real id. A mistake in a value shows up at apply time, not in the plan.",
        quiz: { question: "Which kind of dependency does a reference like aws_security_group.web.id create?", options: ["An implicit dependency", "An explicit dependency (depends_on)", "No dependency at all"], answer: 0 },
        fresh: true,
        files: {
            "providers.tf": PROVIDERS,
            "main.tf": hcl(`resource "aws_security_group" "web" {
  name        = "javiz-web"
  description = "Web server firewall"

  ingress {
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_instance" "web" {
  ami                    = "ami-0123456789abcdef0"
  instance_type          = "t2.micro"
  vpc_security_group_ids = ["sg-0123456789abcdef0"]
}
`),
        },
        setup: INIT,
        check: (h) => {
            const sg = attrOf(h, "aws_security_group.web");
            const inst = h.state().instances.find((i) => i.addr === "aws_instance.web");
            const ids = inst?.attrs.vpc_security_group_ids as { items?: string[] } | undefined;
            return !!sg && !!inst && !!ids?.items?.includes(String(sg.id)) && inst.deps.includes("aws_security_group.web");
        },
        hint: 'Replace ["sg-0123456789abcdef0"] with [aws_security_group.web.id], then apply.',
        solve: [{ file: "main.tf", replace: ['["sg-0123456789abcdef0"]', "[aws_security_group.web.id]"] }, "terraform apply -auto-approve"],
        wrong: [["terraform apply -auto-approve"], [{ file: "main.tf", replace: ['["sg-0123456789abcdef0"]', "[]"] }, "terraform apply -auto-approve"]],
        fixLabel: "Use the reference for me",
        open: "main.tf",
    },
    {
        id: "replace-flag",
        world: 1,
        icon: "🔄",
        title: "Replace on purpose",
        story: "The web server is acting strangely and nobody changed any code. Reboots did not help. You want a fresh server built from the same file. Use the -replace option to force it.",
        goal: "Rebuild aws_instance.web without changing any file. Its id must change.",
        learned: "terraform apply -replace=ADDRESS rebuilds one object even when the files did not change. It replaces the old terraform taint command. The plan shows it as 'will be replaced, as requested'.",
        quiz: { question: "When do you use terraform apply -replace=aws_instance.web?", options: ["When the files changed and you want a rename", "When the object is broken but the files did not change", "When you want to import the object"], answer: 1 },
        fresh: true,
        files: {
            "providers.tf": PROVIDERS,
            "main.tf": hcl(`resource "aws_instance" "web" {
  ami           = "ami-0123456789abcdef0"
  instance_type = "t2.micro"
}
`),
        },
        setup: INIT_APPLY,
        after: (h) => {
            h.memo.oldId = attrOf(h, "aws_instance.web")?.id;
        },
        check: (h) => {
            const a = attrOf(h, "aws_instance.web");
            return !!a && !!h.memo.oldId && a.id !== h.memo.oldId && h.cloud.ofType("aws_instance").length === 1;
        },
        hint: "terraform apply -replace=aws_instance.web",
        solve: ["terraform apply -replace=aws_instance.web -auto-approve"],
        wrong: [["terraform apply -auto-approve"], ["terraform apply -replace=aws_instance.nope -auto-approve"], ["terraform plan -replace=aws_instance.web"]],
        open: "main.tf",
    },

    // ------------------------------------------------------------------ World 3: Variables and outputs
    {
        id: "var-cli",
        world: 2,
        icon: "🎛",
        title: "Variables",
        story: "The same code should build a dev bucket or a prod bucket. Put the difference in a variable. variables.tf declares var.env with no default, so Terraform needs a value from you.",
        goal: "Create the bucket javiz-app-prod by giving env the value prod.",
        learned: 'A variable block declares an input. You give it a value with -var "env=prod", a .tfvars file, or by typing it when Terraform asks. With -input=false Terraform fails instead of asking.',
        quiz: { question: "A variable has no default and you pass no value. What happens on plan?", options: ["Terraform uses an empty string", "Terraform asks you for the value", "Terraform deletes the resource"], answer: 1 },
        fresh: true,
        files: {
            "providers.tf": PROVIDERS,
            "variables.tf": hcl(`variable "env" {
  type        = string
  description = "dev, staging or prod"
}
`),
            "main.tf": hcl(`resource "aws_s3_bucket" "app" {
  bucket = "javiz-app-@{var.env}"

  tags = {
    Env = var.env
  }
}
`),
        },
        setup: INIT,
        check: (h) => hasBucket(h, "javiz-app-prod") && inState(h, "aws_s3_bucket.app"),
        hint: "terraform apply -var 'env=prod' -auto-approve",
        solve: ["terraform apply -var 'env=prod' -auto-approve"],
        wrong: [["terraform apply -auto-approve -input=false"], ["terraform apply -var 'env=dev' -auto-approve"], ["terraform plan -var 'env=prod'"]],
        open: "variables.tf",
    },
    {
        id: "tfvars",
        world: 2,
        icon: "📄",
        title: "A tfvars file and a validation rule",
        story: 'Typing -var every time is tiring, so the team keeps values in terraform.tfvars. Terraform reads that file by itself. But someone wrote env = "test", and the variable has a rule: only dev, staging or prod are allowed.',
        goal: "Fix the value so the rule passes, then create the bucket javiz-app-staging.",
        learned: "terraform.tfvars and *.auto.tfvars are loaded automatically. A validation block checks a value before anything runs and prints your error_message. On the command line, -var and -var-file win over the files.",
        quiz: { question: "Which value wins when a variable is set in terraform.tfvars and also with -var?", options: ["The value in terraform.tfvars", "The value from -var", "Terraform reports a conflict"], answer: 1 },
        fresh: true,
        files: {
            "providers.tf": PROVIDERS,
            "variables.tf": hcl(`variable "env" {
  type = string

  validation {
    condition     = contains(["dev", "staging", "prod"], var.env)
    error_message = "Env must be dev, staging or prod."
  }
}
`),
            "terraform.tfvars": 'env = "test"\n',
            "main.tf": hcl(`resource "aws_s3_bucket" "app" {
  bucket = "javiz-app-@{var.env}"
}
`),
        },
        setup: INIT,
        check: (h) => hasBucket(h, "javiz-app-staging"),
        hint: 'Change terraform.tfvars to env = "staging", Save, then apply.',
        solve: [{ file: "terraform.tfvars", text: 'env = "staging"\n' }, "terraform apply -auto-approve"],
        wrong: [["terraform apply -auto-approve"], ["terraform apply -auto-approve -var 'env=Staging'"], [{ file: "terraform.tfvars", text: 'env = "staging"\n' }]],
        fixLabel: "Fix the tfvars for me",
        open: "terraform.tfvars",
    },
    {
        id: "locals",
        world: 2,
        icon: "🏷",
        title: "Locals: name it once",
        story: 'The name prefix "javiz-${var.project}-${var.env}" is typed in three places. Tidy it up with a locals block. A good refactor changes nothing real, so the plan must still say there is nothing to do.',
        goal: "Add locals { prefix = ... } and use local.prefix at least twice. The plan must show no changes.",
        learned: "A locals block gives a name to an expression so you write it once. Refer to it as local.name. Refactors like this should give a clean plan: No changes.",
        quiz: { question: "How do you refer to a value defined in locals { prefix = ... }?", options: ["var.prefix", "local.prefix", "locals.prefix"], answer: 1 },
        fresh: true,
        files: {
            "providers.tf": PROVIDERS,
            "variables.tf": hcl(`variable "project" {
  type    = string
  default = "shop"
}

variable "env" {
  type    = string
  default = "dev"
}
`),
            "main.tf": hcl(`resource "aws_s3_bucket" "assets" {
  bucket = "javiz-@{var.project}-@{var.env}-assets"

  tags = {
    Name = "javiz-@{var.project}-@{var.env}"
  }
}

resource "aws_iam_user" "bot" {
  name = "javiz-@{var.project}-@{var.env}-bot"
}
`),
        },
        setup: INIT_APPLY,
        check: (h) => loadConfig(h.files).locals.length >= 1 && countRefs(h, "local") >= 2 && planClean(h),
        hint: hcl('Add locals { prefix = "javiz-@{var.project}-@{var.env}" } and use "@{local.prefix}-assets" and "@{local.prefix}-bot".'),
        solve: [
            { file: "main.tf", append: hcl('\nlocals {\n  prefix = "javiz-@{var.project}-@{var.env}"\n}\n') },
            { file: "main.tf", replace: [hcl('"javiz-@{var.project}-@{var.env}-assets"'), hcl('"@{local.prefix}-assets"')] },
            { file: "main.tf", replace: [hcl('"javiz-@{var.project}-@{var.env}-bot"'), hcl('"@{local.prefix}-bot"')] },
            "terraform plan",
        ],
        wrong: [[{ file: "main.tf", append: hcl('\nlocals {\n  prefix = "javiz-@{var.project}-@{var.env}"\n}\n') }], [{ file: "main.tf", replace: [hcl('"javiz-@{var.project}-@{var.env}-bot"'), '"javiz-other-bot"'] }]],
        fixLabel: "Refactor it for me",
        open: "main.tf",
    },
    {
        id: "outputs",
        world: 2,
        icon: "📤",
        title: "Outputs",
        story: "The bucket exists, but nobody can see its ARN without digging through the state. An output block prints a value after apply and lets other tools read it with terraform output.",
        goal: "Add an output named bucket_arn that shows the bucket's arn, and apply.",
        learned: "An output block exposes a value. It is printed after apply and stored in the state. terraform output NAME shows one, -raw prints a bare string for scripts, -json prints JSON.",
        quiz: { question: "Which command prints one output as a bare string for a shell script?", options: ["terraform output -raw bucket_arn", "terraform show bucket_arn", "terraform state show bucket_arn"], answer: 0 },
        fresh: true,
        files: { "providers.tf": PROVIDERS, "main.tf": hcl(`resource "aws_s3_bucket" "reports" {\n  bucket = "javiz-reports"\n}\n`), "outputs.tf": "" },
        setup: INIT_APPLY,
        check: (h) => {
            const o = h.state().outputs.bucket_arn;
            const cfg = loadConfig(h.files);
            return !!o && o.value === "arn:aws:s3:::javiz-reports" && cfg.outputs.some((x) => x.name === "bucket_arn");
        },
        hint: "In outputs.tf write output \"bucket_arn\" { value = aws_s3_bucket.reports.arn }, then apply.",
        solve: [{ file: "outputs.tf", text: 'output "bucket_arn" {\n  value = aws_s3_bucket.reports.arn\n}\n' }, "terraform apply -auto-approve", "terraform output -raw bucket_arn"],
        wrong: [[{ file: "outputs.tf", text: 'output "bucket_arn" {\n  value = aws_s3_bucket.reports.arn\n}\n' }, "terraform plan"], ["terraform output bucket_arn"]],
        fixLabel: "Write the output for me",
        open: "outputs.tf",
    },
    {
        id: "sensitive",
        world: 2,
        icon: "🔐",
        title: "Keep secrets out of the screen",
        story: 'The app needs a connection string with a password in it. The password is a sensitive variable. The output below prints it, and Terraform refuses to plan: "Output refers to sensitive values". Mark the output as sensitive.',
        goal: "Make the plan work by marking the output sensitive, then apply.",
        learned: 'sensitive = true hides a value as (sensitive value) in plans and <sensitive> in terraform output. It is not encryption: the value is still in the state file, and terraform output NAME, -json and -raw print it in plain text. Protect the state.',
        quiz: { question: "A value is marked sensitive. Where can you still read it in plain text?", options: ["Nowhere, it is encrypted", "In the state file, and with terraform output NAME", "Only in the plan"], answer: 1 },
        fresh: true,
        files: {
            "providers.tf": PROVIDERS,
            "variables.tf": hcl(`variable "db_password" {
  type      = string
  sensitive = true
}
`),
            "terraform.tfvars": 'db_password = "hunter2-not-real"\n',
            "main.tf": hcl(`resource "local_file" "config" {
  filename = "app.conf"
  content  = "password=@{var.db_password}"
}

output "connection" {
  value = "postgres://app:@{var.db_password}@db.internal/shop"
}
`),
        },
        setup: INIT,
        check: (h) => h.state().outputs.connection?.sensitive === true && inState(h, "local_file.config"),
        hint: "Add sensitive = true inside output \"connection\" { ... }, Save, then apply.",
        solve: [{ file: "main.tf", replace: ['output "connection" {\n', 'output "connection" {\n  sensitive = true\n'] }, "terraform apply -auto-approve", "terraform output"],
        wrong: [["terraform apply -auto-approve"], [{ file: "main.tf", replace: ['output "connection" {\n', 'output "connection" {\n  description = "connection string"\n'] }, "terraform apply -auto-approve"]],
        fixLabel: "Mark it sensitive for me",
        open: "main.tf",
    },

    // ------------------------------------------------------------------ World 4: Count, for_each, functions
    {
        id: "count",
        world: 3,
        icon: "🔢",
        title: "Three users with count",
        story: "Three developers join today. They need IAM users dev-0, dev-1 and dev-2. Do not copy and paste three blocks. Write one aws_iam_user resource called dev with count = 3, and use count.index in the name.",
        goal: "Create aws_iam_user.dev[0], [1] and [2], named dev-0, dev-1 and dev-2.",
        learned: "count = N makes N copies. count.index (0, 1, 2 ...) tells them apart. The copies get addresses like aws_iam_user.dev[0].",
        quiz: { question: "With count = 3, what is the address of the second copy?", options: ["aws_iam_user.dev[1]", "aws_iam_user.dev[2]", "aws_iam_user.dev.2"], answer: 0 },
        fresh: true,
        files: { "providers.tf": PROVIDERS, "main.tf": "# Create three IAM users: dev-0, dev-1 and dev-2.\n" },
        setup: INIT,
        check: (h) => [0, 1, 2].every((i) => attrOf(h, `aws_iam_user.dev[${i}]`)?.name === `dev-${i}`) && h.cloud.ofType("aws_iam_user").length === 3,
        hint: 'resource "aws_iam_user" "dev" { count = 3  name = "dev-${count.index}" }',
        solve: [{ file: "main.tf", text: hcl('resource "aws_iam_user" "dev" {\n  count = 3\n  name  = "dev-@{count.index}"\n}\n') }, "terraform apply -auto-approve"],
        wrong: [[{ file: "main.tf", text: hcl('resource "aws_iam_user" "dev" {\n  count = 2\n  name  = "dev-@{count.index}"\n}\n') }, "terraform apply -auto-approve"], [{ file: "main.tf", text: 'resource "aws_iam_user" "dev0" {\n  name = "dev-0"\n}\n\nresource "aws_iam_user" "dev1" {\n  name = "dev-1"\n}\n\nresource "aws_iam_user" "dev2" {\n  name = "dev-2"\n}\n' }, "terraform apply -auto-approve"]],
        fixLabel: "Write it for me",
        open: "main.tf",
    },
    {
        id: "shift",
        world: 3,
        icon: "⚠️",
        title: "The count index trap",
        story: "Three buckets exist: demo-alpha, demo-beta and demo-gamma, made with count from a list. The team drops beta. Remove it from the list in variables.tf, then run plan. Read the numbers. Do NOT apply.",
        goal: "Remove \"beta\" from the list and run terraform plan. The plan should show 1 to add and 2 to destroy. Do not apply.",
        learned: "count tracks items by position. Removing the middle item shifts everything after it, so Terraform rebuilds one bucket and destroys another, when you only wanted to remove one. for_each tracks items by name and avoids this.",
        quiz: { question: "Why did removing \"beta\" from the middle of the list touch gamma too?", options: ["count identifies items by position, so gamma moved from [2] to [1]", "Terraform always rebuilds the last item", "gamma depends on beta"], answer: 0 },
        fresh: true,
        files: {
            "providers.tf": PROVIDERS,
            "variables.tf": NAMES_VAR('"alpha", "beta", "gamma"'),
            "main.tf": hcl(`resource "aws_s3_bucket" "b" {
  count  = length(var.names)
  bucket = "demo-@{var.names[count.index]}"
}
`),
        },
        setup: INIT_APPLY,
        check: (h) => h.lastPlanSummary?.add === 1 && h.lastPlanSummary.destroy === 2 && h.lastPlanSummary.change === 0 && h.cloud.ofType("aws_s3_bucket").length === 3,
        hint: 'In variables.tf change the list to ["alpha", "gamma"], Save, then run terraform plan.',
        solve: [{ file: "variables.tf", replace: ['["alpha", "beta", "gamma"]', '["alpha", "gamma"]'] }, "terraform plan"],
        wrong: [[{ file: "variables.tf", replace: ['["alpha", "beta", "gamma"]', '["alpha", "gamma"]'] }, "terraform apply -auto-approve"], [{ file: "variables.tf", replace: ['["alpha", "beta", "gamma"]', '["alpha", "beta"]'] }, "terraform plan"], [{ file: "variables.tf", replace: ['["alpha", "beta", "gamma"]', '["alpha", "gamma"]'] }]],
        fixLabel: "Edit the list for me",
        open: "variables.tf",
    },
    {
        id: "foreach",
        world: 3,
        icon: "🏷",
        title: "for_each remembers names",
        story: "Same three buckets, but this time built with for_each over toset(var.names). Each bucket is known by its name, not by a position. Drop beta again and apply. Only beta should go.",
        goal: "Remove \"beta\" and apply. Only demo-beta may be destroyed. Nothing else is created or destroyed.",
        learned: 'for_each = toset(list) gives each item a key: aws_s3_bucket.b["alpha"]. Removing one key only touches that one. for_each needs a map or a set of strings, so a list must go through toset().',
        quiz: { question: "for_each = var.names fails when var.names is a list. What fixes it?", options: ["count = length(var.names)", "for_each = toset(var.names)", "for_each = tolist(var.names)"], answer: 1 },
        fresh: true,
        files: {
            "providers.tf": PROVIDERS,
            "variables.tf": NAMES_VAR('"alpha", "beta", "gamma"'),
            "main.tf": hcl(`resource "aws_s3_bucket" "b" {
  for_each = toset(var.names)
  bucket   = "demo-@{each.key}"
}
`),
        },
        setup: INIT_APPLY,
        check: (h) => hasBucket(h, "demo-alpha") && hasBucket(h, "demo-gamma") && !hasBucket(h, "demo-beta") && events(h).filter((l) => l.includes("Destroying...")).length === 1 && !events(h).some((l) => l.includes("Creating...")),
        hint: 'In variables.tf change the list to ["alpha", "gamma"], Save, then apply.',
        solve: [{ file: "variables.tf", replace: ['["alpha", "beta", "gamma"]', '["alpha", "gamma"]'] }, "terraform apply -auto-approve"],
        wrong: [[{ file: "variables.tf", replace: ['["alpha", "beta", "gamma"]', "[]"] }, "terraform apply -auto-approve"], [{ file: "variables.tf", replace: ['["alpha", "beta", "gamma"]', '["alpha", "gamma"]'] }, "terraform plan"]],
        fixLabel: "Edit the list for me",
        open: "variables.tf",
    },
    {
        id: "functions",
        world: 3,
        icon: "🧮",
        title: "Built-in functions",
        story: "outputs.tf has three outputs with the value \"TODO\". Fill them in with functions. subnet_cidr is the second /24 slice of vpc_cidr (cidrsubnet). shout is app in capitals (upper). bucket_name is javiz-web-07, with the number padded to two digits (format).",
        goal: 'Set subnet_cidr = "10.0.1.0/24", shout = "WEB" and bucket_name = "javiz-web-07" using functions, then apply.',
        learned: 'Terraform has many built-in functions. cidrsubnet("10.0.0.0/16", 8, 1) is "10.0.1.0/24". upper("web") is "WEB". format("javiz-%s-%02d", "web", 7) is "javiz-web-07". Functions are pure. You cannot define your own.',
        quiz: { question: 'What does cidrsubnet("10.1.2.0/24", 4, 15) return?', options: ["10.1.2.240/28", "10.1.2.15/28", "10.1.15.0/28"], answer: 0 },
        fresh: true,
        files: {
            "variables.tf": hcl(`variable "vpc_cidr" {
  type    = string
  default = "10.0.0.0/16"
}

variable "app" {
  type    = string
  default = "web"
}
`),
            "outputs.tf": hcl(`output "subnet_cidr" {
  value = "TODO"
}

output "shout" {
  value = "TODO"
}

output "bucket_name" {
  value = "TODO"
}
`),
        },
        check: (h) => {
            const o = h.state().outputs;
            return o.subnet_cidr?.value === "10.0.1.0/24" && o.shout?.value === "WEB" && o.bucket_name?.value === "javiz-web-07" && !/"(10\.0\.1\.0\/24|WEB|javiz-web-07)"/.test(h.files["outputs.tf"] ?? "");
        },
        hint: 'subnet_cidr = cidrsubnet(var.vpc_cidr, 8, 1), shout = upper(var.app), bucket_name = format("javiz-%s-%02d", var.app, 7)',
        solve: [
            { file: "outputs.tf", text: hcl('output "subnet_cidr" {\n  value = cidrsubnet(var.vpc_cidr, 8, 1)\n}\n\noutput "shout" {\n  value = upper(var.app)\n}\n\noutput "bucket_name" {\n  value = format("javiz-%s-%02d", var.app, 7)\n}\n') },
            "terraform apply -auto-approve",
        ],
        wrong: [["terraform apply -auto-approve"], [{ file: "outputs.tf", text: 'output "subnet_cidr" {\n  value = "10.0.1.0/24"\n}\n\noutput "shout" {\n  value = "WEB"\n}\n\noutput "bucket_name" {\n  value = "javiz-web-07"\n}\n' }, "terraform apply -auto-approve"]],
        fixLabel: "Fill them in for me",
        open: "outputs.tf",
    },

    // ------------------------------------------------------------------ World 5: Modules and data
    {
        id: "data",
        world: 4,
        icon: "📡",
        title: "Ask the cloud with a data source",
        story: 'Bucket names must be unique worldwide, so the team adds the AWS account number to each name. Do not type the number. A data source reads facts that already exist. data "aws_caller_identity" "current" knows the account id.',
        goal: "Name the bucket javiz-logs-<account id> using data.aws_caller_identity.current.account_id, and apply.",
        learned: "A data block reads something that already exists and does not create anything. Refer to it as data.TYPE.NAME.attribute. It is read during plan, and it is kept in the state.",
        quiz: { question: "What does a data block do?", options: ["It creates a new object", "It reads an existing object or fact", "It stores a secret"], answer: 1 },
        fresh: true,
        files: {
            "providers.tf": PROVIDERS,
            "main.tf": hcl(`data "aws_caller_identity" "current" {}

resource "aws_s3_bucket" "logs" {
  bucket = "javiz-logs-000000000000"
}
`),
        },
        setup: INIT,
        check: (h) => hasBucket(h, "javiz-logs-123456789012") && !!h.state().instances.find((i) => i.addr === "aws_s3_bucket.logs")?.deps.includes("data.aws_caller_identity.current"),
        hint: hcl('Set bucket = "javiz-logs-@{data.aws_caller_identity.current.account_id}", then apply.'),
        solve: [{ file: "main.tf", replace: ['"javiz-logs-000000000000"', hcl('"javiz-logs-@{data.aws_caller_identity.current.account_id}"')] }, "terraform apply -auto-approve"],
        wrong: [["terraform apply -auto-approve"], [{ file: "main.tf", replace: ['"javiz-logs-000000000000"', '"javiz-logs-123456789012"'] }, "terraform apply -auto-approve"]],
        fixLabel: "Use the data source for me",
        open: "main.tf",
    },
    {
        id: "module",
        world: 4,
        icon: "🧩",
        title: "Your first module",
        story: "The team wrote a small module in modules/bucket. It takes a name and makes a bucket. Call it from main.tf with a module block. A new module needs terraform init before it can be used.",
        goal: "Call the module as module \"logs\" with name = \"javiz-mod-logs\" and apply.",
        learned: 'A module is a folder of .tf files. module "logs" { source = "./modules/bucket" name = "x" } calls it and passes inputs. Resources inside get addresses like module.logs.aws_s3_bucket.this. Run terraform init after adding or changing a module source.',
        quiz: { question: "You added a module block and ran plan. Terraform says the module is not installed. What now?", options: ["Run terraform init", "Run terraform apply", "Delete the .terraform folder"], answer: 0 },
        fresh: true,
        files: { "providers.tf": PROVIDERS, "main.tf": "# Call the bucket module here.\n", "modules/bucket/main.tf": MODULE_BUCKET },
        setup: INIT,
        check: (h) => inState(h, "module.logs.aws_s3_bucket.this") && hasBucket(h, "javiz-mod-logs"),
        hint: 'Add module "logs" { source = "./modules/bucket"  name = "javiz-mod-logs" } to main.tf, run terraform init, then apply.',
        solve: [{ file: "main.tf", append: 'module "logs" {\n  source = "./modules/bucket"\n  name   = "javiz-mod-logs"\n}\n' }, "terraform init", "terraform apply -auto-approve"],
        wrong: [[{ file: "main.tf", append: 'module "logs" {\n  source = "./modules/bucket"\n  name   = "javiz-mod-logs"\n}\n' }, "terraform apply -auto-approve"], [{ file: "main.tf", append: 'module "logs" {\n  source = "./module/bucket"\n  name   = "javiz-mod-logs"\n}\n' }, "terraform init"]],
        fixLabel: "Write the module call for me",
        open: "main.tf",
    },
    {
        id: "module-out",
        world: 4,
        icon: "📬",
        title: "Read a module's output",
        story: "The module is running. Now the root needs its ARN. You cannot reach inside a module and read its resources. A module shares only what it puts in an output block. The module has one called arn.",
        goal: "Add a root output logs_arn with the value module.logs.arn, and apply.",
        learned: "A module's outputs are its public interface. The parent reads them as module.NAME.OUTPUT. The parent cannot reference resources inside the module directly.",
        quiz: { question: "How does the root module read the arn that the bucket module exposes?", options: ["module.logs.arn", "module.logs.aws_s3_bucket.this.arn", "aws_s3_bucket.this.arn"], answer: 0 },
        fresh: true,
        files: {
            "providers.tf": PROVIDERS,
            "main.tf": 'module "logs" {\n  source = "./modules/bucket"\n  name   = "javiz-mod-logs"\n}\n',
            "outputs.tf": "",
            "modules/bucket/main.tf": MODULE_BUCKET,
        },
        setup: INIT_APPLY,
        check: (h) => h.state().outputs.logs_arn?.value === "arn:aws:s3:::javiz-mod-logs",
        hint: 'In outputs.tf: output "logs_arn" { value = module.logs.arn }, then apply.',
        solve: [{ file: "outputs.tf", text: 'output "logs_arn" {\n  value = module.logs.arn\n}\n' }, "terraform apply -auto-approve"],
        wrong: [[{ file: "outputs.tf", text: 'output "logs_arn" {\n  value = module.logs.aws_s3_bucket.this.arn\n}\n' }, "terraform apply -auto-approve"], [{ file: "outputs.tf", text: 'output "logs_arn" {\n  value = module.logs.arn\n}\n' }]],
        fixLabel: "Write the output for me",
        open: "outputs.tf",
    },

    // ------------------------------------------------------------------ World 6: State surgery
    {
        id: "state-mv",
        world: 5,
        icon: "🏷",
        title: "Rename without rebuilding",
        story: 'The bucket was called aws_s3_bucket.logs in your files. Someone renamed the block to "audit". The bucket in the cloud has not changed, but Terraform thinks it is a new resource. Run a plan and see. Then fix it without destroying anything.',
        goal: "Tell Terraform that logs is now audit, so that the plan says No changes. Do not apply.",
        learned: "A new name in your files means a new address. Terraform would destroy the old object and create a new one. terraform state mv OLD NEW re-labels the object in the state so nothing is rebuilt.",
        quiz: { question: "You renamed a resource block. How do you keep the real object?", options: ["terraform apply -replace", "terraform state mv OLD NEW", "terraform import OLD"], answer: 1 },
        fresh: true,
        files: { "providers.tf": PROVIDERS, "main.tf": 'resource "aws_s3_bucket" "logs" {\n  bucket = "javiz-state-logs"\n}\n' },
        setup: INIT_APPLY,
        files2: { "main.tf": 'resource "aws_s3_bucket" "audit" {\n  bucket = "javiz-state-logs"\n}\n' },
        check: (h) => inState(h, "aws_s3_bucket.audit") && !inState(h, "aws_s3_bucket.logs") && hasBucket(h, "javiz-state-logs") && planClean(h) && !events(h).some((l) => l.includes("Destroying")),
        hint: "terraform state mv aws_s3_bucket.logs aws_s3_bucket.audit",
        solve: ["terraform plan", "terraform state mv aws_s3_bucket.logs aws_s3_bucket.audit", "terraform plan"],
        wrong: [["terraform apply -auto-approve"], ["terraform state mv aws_s3_bucket.logs aws_s3_bucket.nope"], ["terraform state mv aws_s3_bucket.audit aws_s3_bucket.logs"]],
        open: "main.tf",
    },
    {
        id: "state-rm",
        world: 5,
        icon: "🫥",
        title: "Forget without deleting",
        story: 'The IAM user javiz-temp-bot is now managed by another team. Your files still describe it. If you delete the block and apply, Terraform will delete the user. Instead, make Terraform forget it. Use terraform state rm, then remove the block from main.tf.',
        goal: "Stop managing aws_iam_user.bot but keep the user in the cloud. The plan must show no changes.",
        learned: "terraform state rm ADDRESS removes an object from the state only. The real object stays. Remove the block from your files as well, or Terraform will want to create it again.",
        quiz: { question: "You delete a resource block and run apply. What happens to the real object?", options: ["It is kept, because the block is gone", "It is destroyed, because it is in the state but not in the files", "Terraform asks which one you want"], answer: 1 },
        fresh: true,
        files: { "providers.tf": PROVIDERS, "main.tf": 'resource "aws_s3_bucket" "keep" {\n  bucket = "javiz-keep-data"\n}\n\nresource "aws_iam_user" "bot" {\n  name = "javiz-temp-bot"\n}\n' },
        setup: INIT_APPLY,
        check: (h) => h.cloud.has("aws_iam_user", "javiz-temp-bot") && !inState(h, "aws_iam_user.bot") && planClean(h),
        hint: "terraform state rm aws_iam_user.bot, then delete the aws_iam_user block from main.tf.",
        solve: ["terraform state rm aws_iam_user.bot", { file: "main.tf", replace: ['\nresource "aws_iam_user" "bot" {\n  name = "javiz-temp-bot"\n}\n', ""] }, "terraform plan"],
        wrong: [[{ file: "main.tf", replace: ['\nresource "aws_iam_user" "bot" {\n  name = "javiz-temp-bot"\n}\n', ""] }, "terraform apply -auto-approve"], ["terraform state rm aws_iam_user.bot"], ["terraform state rm aws_iam_user.nobody"]],
        open: "main.tf",
    },
    {
        id: "import",
        world: 5,
        icon: "📥",
        title: "Adopt what already exists",
        story: "A teammate made the bucket javiz-legacy-assets by hand in the console. You wrote the block that matches it. If you apply, S3 says you already own it. Bring the existing bucket into the state with terraform import.",
        goal: "Import javiz-legacy-assets into aws_s3_bucket.legacy. The plan must then show no changes.",
        learned: "terraform import ADDRESS ID attaches an existing object to a block in your files. Write the block first, then import, then plan. Adjust the block until the plan is clean.",
        quiz: { question: "What does terraform import change?", options: ["Your .tf files", "The state (and nothing in the cloud)", "The cloud object"], answer: 1 },
        fresh: true,
        files: { "providers.tf": PROVIDERS, "main.tf": 'resource "aws_s3_bucket" "legacy" {\n  bucket = "javiz-legacy-assets"\n\n  tags = {\n    Team = "web"\n  }\n}\n' },
        setup: INIT,
        after: (h) => h.cloud.put("aws_s3_bucket", "javiz-legacy-assets", bucketObj("javiz-legacy-assets", { Team: "web" })),
        check: (h) => inState(h, "aws_s3_bucket.legacy") && planClean(h),
        hint: "terraform import aws_s3_bucket.legacy javiz-legacy-assets",
        solve: ["terraform apply -auto-approve", "terraform import aws_s3_bucket.legacy javiz-legacy-assets", "terraform plan"],
        wrong: [["terraform apply -auto-approve"], ["terraform import aws_s3_bucket.legacy javiz-wrong-name"], ["terraform import aws_s3_bucket.other javiz-legacy-assets"]],
        open: "main.tf",
    },
    {
        id: "count-to-foreach",
        world: 5,
        icon: "🚚",
        title: "Move from count to for_each",
        story: "Two buckets exist, built with count: site[0] and site[1]. You rewrote the block with for_each so they are known by name. Run a plan. Terraform wants to destroy both and build two new ones. Do not apply. Move the state instead.",
        goal: 'Move aws_s3_bucket.site[0] to ["alpha"] and [1] to ["beta"] in the state. The plan must show no changes.',
        learned: "Switching between count and for_each changes every address. Use terraform state mv for each instance so the real objects are kept. Quote the addresses: 'aws_s3_bucket.site[0]'.",
        quiz: { question: "Why quote the address in terraform state mv 'aws_s3_bucket.site[0]' ... ?", options: ["Terraform needs the quotes", "The shell would treat [ and ] as special characters", "To make it run faster"], answer: 1 },
        fresh: true,
        files: {
            "providers.tf": PROVIDERS,
            "main.tf": hcl(`locals {
  sites = ["alpha", "beta"]
}

resource "aws_s3_bucket" "site" {
  count  = length(local.sites)
  bucket = "javiz-site-@{local.sites[count.index]}"
}
`),
        },
        setup: INIT_APPLY,
        files2: {
            "main.tf": hcl(`locals {
  sites = ["alpha", "beta"]
}

resource "aws_s3_bucket" "site" {
  for_each = toset(local.sites)
  bucket   = "javiz-site-@{each.key}"
}
`),
        },
        check: (h) => inState(h, 'aws_s3_bucket.site["alpha"]') && inState(h, 'aws_s3_bucket.site["beta"]') && !inState(h, "aws_s3_bucket.site[0]") && planClean(h) && !events(h).some((l) => l.includes("Destroying")),
        hint: `terraform state mv 'aws_s3_bucket.site[0]' 'aws_s3_bucket.site["alpha"]' (and the same for [1] and "beta")`,
        solve: ["terraform plan", `terraform state mv 'aws_s3_bucket.site[0]' 'aws_s3_bucket.site["alpha"]'`, `terraform state mv 'aws_s3_bucket.site[1]' 'aws_s3_bucket.site["beta"]'`, "terraform plan"],
        wrong: [["terraform apply -auto-approve"], [`terraform state mv 'aws_s3_bucket.site[0]' 'aws_s3_bucket.site["alpha"]'`], [`terraform state mv 'aws_s3_bucket.site[0]' 'aws_s3_bucket.site["beta"]'`, `terraform state mv 'aws_s3_bucket.site[1]' 'aws_s3_bucket.site["alpha"]'`]],
        open: "main.tf",
    },

    // ------------------------------------------------------------------ World 7: Safety nets
    {
        id: "prevent-destroy",
        world: 6,
        icon: "🛑",
        title: "prevent_destroy",
        story: "The bucket javiz-app-data-v1 holds customer data, so its block says prevent_destroy = true. Now the team wants the name javiz-app-data-v2. Renaming means replacing, and Terraform refuses. Make the move on purpose, then put the protection back.",
        goal: "End with javiz-app-data-v2 in the cloud, v1 gone, and prevent_destroy = true back in the file.",
        learned: "prevent_destroy = true makes any plan that would destroy the object fail with an error. To go ahead you must turn it off in the file, apply, and turn it back on. Deleting the whole block is not blocked, so review such changes carefully.",
        quiz: { question: "What does prevent_destroy = true do?", options: ["It encrypts the data", "It makes a plan fail if it would destroy the object", "It stops other people from editing the file"], answer: 1 },
        fresh: true,
        files: { "providers.tf": PROVIDERS, "main.tf": 'resource "aws_s3_bucket" "data" {\n  bucket = "javiz-app-data-v1"\n\n  lifecycle {\n    prevent_destroy = true\n  }\n}\n' },
        setup: INIT_APPLY,
        check: (h) => hasBucket(h, "javiz-app-data-v2") && !hasBucket(h, "javiz-app-data-v1") && loadConfig(h.files).resources.find((r) => r.name === "data")?.lifecycle.preventDestroy === true,
        hint: 'Rename the bucket to "javiz-app-data-v2". Plan fails. Set prevent_destroy = false, apply, then set it back to true.',
        solve: [
            { file: "main.tf", replace: ['"javiz-app-data-v1"', '"javiz-app-data-v2"'] },
            "terraform plan",
            { file: "main.tf", replace: ["prevent_destroy = true", "prevent_destroy = false"] },
            "terraform apply -auto-approve",
            { file: "main.tf", replace: ["prevent_destroy = false", "prevent_destroy = true"] },
            "terraform apply -auto-approve",
        ],
        wrong: [[{ file: "main.tf", replace: ['"javiz-app-data-v1"', '"javiz-app-data-v2"'] }, "terraform apply -auto-approve"], ["terraform destroy -auto-approve"], [{ file: "main.tf", replace: ["prevent_destroy = true", "prevent_destroy = false"] }, { file: "main.tf", replace: ['"javiz-app-data-v1"', '"javiz-app-data-v2"'] }, "terraform apply -auto-approve"]],
        open: "main.tf",
    },
    {
        id: "cbd",
        world: 6,
        icon: "⏱",
        title: "create_before_destroy",
        story: "The web server must be rebuilt with a new AMI. By default Terraform destroys the old server first, and the site is down until the new one is up. Ask for the other order: build the new one first.",
        goal: "Change the AMI to ami-0fedcba9876543210 with create_before_destroy = true, and apply. The new server must be created before the old one is destroyed.",
        learned: "By default a replacement destroys first, then creates (-/+). With lifecycle { create_before_destroy = true } it creates first, then destroys the old one (+/-). It only works when the two objects can exist side by side, for example with different names.",
        quiz: { question: "What does the +/- symbol in a plan mean?", options: ["Create the replacement, then destroy the old object", "Destroy the object, then create the replacement", "Update in place, then restart"], answer: 0 },
        fresh: true,
        files: { "providers.tf": PROVIDERS, "main.tf": 'resource "aws_instance" "web" {\n  ami           = "ami-0123456789abcdef0"\n  instance_type = "t2.micro"\n}\n' },
        setup: INIT_APPLY,
        check: (h) => {
            const ev = events(h);
            const create = ev.findIndex((l) => l.startsWith("aws_instance.web: Creating..."));
            const dep = ev.findIndex((l) => l.includes("deposed object") && l.includes("Destroying..."));
            return attrOf(h, "aws_instance.web")?.ami === "ami-0fedcba9876543210" && create >= 0 && dep > create;
        },
        hint: 'Change the ami, and add lifecycle { create_before_destroy = true } inside the resource block. Then apply.',
        solve: [
            { file: "main.tf", replace: ['  instance_type = "t2.micro"\n}', '  instance_type = "t2.micro"\n\n  lifecycle {\n    create_before_destroy = true\n  }\n}'] },
            { file: "main.tf", replace: ['"ami-0123456789abcdef0"', '"ami-0fedcba9876543210"'] },
            "terraform plan",
            "terraform apply -auto-approve",
        ],
        wrong: [[{ file: "main.tf", replace: ['"ami-0123456789abcdef0"', '"ami-0fedcba9876543210"'] }, "terraform apply -auto-approve"], [{ file: "main.tf", replace: ['  instance_type = "t2.micro"\n}', '  instance_type = "t2.micro"\n\n  lifecycle {\n    create_before_destroy = true\n  }\n}'] }, "terraform apply -auto-approve"]],
        fixLabel: "Make the change for me",
        open: "main.tf",
    },
    {
        id: "ignore",
        world: 6,
        icon: "🙈",
        title: "ignore_changes",
        story: 'An autoscaling tool adds the tag Scaling = "on" to the server by itself. Terraform does not know about it, so every plan wants to remove it. Tell Terraform to leave the tags alone. A plan will still note the change, but it will not try to undo it.',
        goal: "Stop the plan from removing the tag, without removing it from the cloud. The plan must show no changes.",
        learned: "lifecycle { ignore_changes = [tags] } tells Terraform to ignore differences in those arguments after the object is created. Terraform still reports that the object changed outside, but it plans no action for it.",
        quiz: { question: "Someone changes a tag by hand. With ignore_changes = [tags], what does the next plan do?", options: ["Removes the tag again", "Plans no change for the tag", "Fails with an error"], answer: 1 },
        fresh: true,
        files: { "providers.tf": PROVIDERS, "main.tf": 'resource "aws_instance" "web" {\n  ami           = "ami-0123456789abcdef0"\n  instance_type = "t2.micro"\n\n  tags = {\n    Name = "web"\n  }\n}\n' },
        setup: INIT_APPLY,
        after: (h) => {
            const id = String(attrOf(h, "aws_instance.web")?.id);
            h.cloud.patch("aws_instance", id, { tags: { Name: "web", Scaling: "on" } });
        },
        check: (h) => {
            const id = String(attrOf(h, "aws_instance.web")?.id);
            const tags = h.cloud.get("aws_instance", id)?.tags as Record<string, string> | undefined;
            return tags?.Scaling === "on" && loadConfig(h.files).resources.find((r) => r.name === "web")?.lifecycle.ignore.includes("tags") === true && planClean(h);
        },
        hint: "Add lifecycle { ignore_changes = [tags] } inside the resource block and Save.",
        solve: [{ file: "main.tf", replace: ["    Name = \"web\"\n  }\n}", '    Name = "web"\n  }\n\n  lifecycle {\n    ignore_changes = [tags]\n  }\n}'] }, "terraform plan"],
        wrong: [["terraform apply -auto-approve"], [{ file: "main.tf", replace: ["    Name = \"web\"\n  }\n}", '    Name = "web"\n  }\n\n  lifecycle {\n    ignore_changes = [ami]\n  }\n}'] }, "terraform plan"]],
        fixLabel: "Add it for me",
        open: "main.tf",
    },
    {
        id: "drift",
        world: 6,
        icon: "🌊",
        title: "Drift and -refresh-only",
        story: "A teammate resized the server to t3.large in the AWS console during an incident. That is fine, the change is good. Terraform still says t2.micro. Run a plan to see the drift. Then record the new size in the state without changing the cloud, and update the file to match.",
        goal: "Keep the server at t3.large. The state and the file must both say t3.large, and the plan must show no changes.",
        learned: 'When someone changes an object outside Terraform, a plan shows "Objects have changed outside of Terraform". terraform apply -refresh-only copies the real values into the state without touching the cloud. Then update your files to match.',
        quiz: { question: "What does terraform apply -refresh-only do?", options: ["Updates the state to match the real objects and changes nothing else", "Reverts the real objects to match your files", "Deletes objects that drifted"], answer: 0 },
        fresh: true,
        files: { "providers.tf": PROVIDERS, "main.tf": 'resource "aws_instance" "web" {\n  ami           = "ami-0123456789abcdef0"\n  instance_type = "t2.micro"\n}\n' },
        setup: INIT_APPLY,
        after: (h) => {
            h.cloud.patch("aws_instance", String(attrOf(h, "aws_instance.web")?.id), { instance_type: "t3.large" });
        },
        check: (h) => attrOf(h, "aws_instance.web")?.instance_type === "t3.large" && h.cloud.get("aws_instance", String(attrOf(h, "aws_instance.web")?.id))?.instance_type === "t3.large" && planClean(h),
        hint: 'terraform apply -refresh-only (answer yes), then change instance_type to "t3.large" in main.tf.',
        solve: ["terraform plan", "terraform apply -refresh-only", "yes", { file: "main.tf", replace: ['"t2.micro"', '"t3.large"'] }, "terraform plan"],
        wrong: [["terraform apply -auto-approve"], [{ file: "main.tf", replace: ['"t2.micro"', '"t3.large"'] }], ["terraform apply -refresh-only", "no"]],
        open: "main.tf",
    },

    // ------------------------------------------------------------------ World 8: Teams and tidy code
    {
        id: "fmt",
        world: 7,
        icon: "✨",
        title: "terraform fmt",
        story: "A teammate's main.tf has odd indentation and no spaces around the equals signs. Reviewers hate that. terraform fmt rewrites files into the standard style. -check only tells you which files are untidy.",
        goal: "Make every .tf file follow the standard format.",
        learned: "terraform fmt rewrites files in the canonical style: two-space indents, one space around =, and aligned equals signs. fmt -check changes nothing and lists the files that need it, which is handy in CI.",
        quiz: { question: "Which command lists untidy files but does not change them?", options: ["terraform fmt", "terraform fmt -check", "terraform validate"], answer: 1 },
        fresh: true,
        files: { "providers.tf": PROVIDERS, "main.tf": 'resource "aws_s3_bucket" "logs"{\nbucket="javiz-fmt-logs"\n    force_destroy = true\ntags = {\nEnv="dev"\n      Team = "platform"\n}\n}\n' },
        check: (h) => !h.tfFiles().some((f) => f.endsWith(".tf") && h.files[f] !== undefined && unformattedNow(h, f)),
        hint: "terraform fmt",
        solve: ["terraform fmt -check", "terraform fmt"],
        wrong: [["terraform fmt -check"], ["terraform fmt -write=false"], ["terraform validate"]],
        open: "main.tf",
    },
    {
        id: "validate",
        world: 7,
        icon: "✅",
        title: "terraform validate",
        story: "This file has four mistakes: a typo in an attribute name, a missing required argument, an argument that does not exist, and a reference that is almost right. Run validate, read the messages, and fix them one by one. Validate needs init, but never touches the cloud.",
        goal: "Fix every error until terraform validate says Success.",
        learned: "terraform validate checks syntax, argument names, required arguments and references without calling the cloud. Errors point at the file and line. Run it in CI and in your editor.",
        quiz: { question: "Does terraform validate check that the cloud will accept your values?", options: ["Yes, it calls the cloud API", "No, it only checks that the configuration is valid on its own", "Only for S3 buckets"], answer: 1 },
        fresh: true,
        files: {
            "providers.tf": PROVIDERS,
            "main.tf": hcl(`resource "aws_s3_bucket" "logs" {
  bucket = "javiz-validate-logs"
  colour = "red"
}

resource "aws_instance" "web" {
  instance_type = "t2.micro"
}

output "logs_arn" {
  value = aws_s3_bucket.logs.arnn
}
`),
        },
        setup: INIT,
        check: (h) => h.memo.validateOk === true && validateConfig(loadConfig(h.files)).length === 0,
        hint: 'Remove colour = "red". Add ami = "ami-0123456789abcdef0". Change arnn to arn. Then run terraform validate.',
        solve: [
            "terraform validate",
            { file: "main.tf", replace: ['  colour = "red"\n', ""] },
            { file: "main.tf", replace: ['  instance_type = "t2.micro"', '  ami           = "ami-0123456789abcdef0"\n  instance_type = "t2.micro"'] },
            { file: "main.tf", replace: ["arnn", "arn"] },
            "terraform validate",
        ],
        wrong: [["terraform validate"], [{ file: "main.tf", replace: ["arnn", "arn"] }, "terraform validate"], [{ file: "main.tf", replace: ['  colour = "red"\n', ""] }, { file: "main.tf", replace: ["arnn", "arn"] }, { file: "main.tf", replace: ['  instance_type = "t2.micro"', '  ami           = "ami-0123456789abcdef0"\n  instance_type = "t2.micro"'] }]],
        fixLabel: "Fix them for me",
        open: "main.tf",
    },
    {
        id: "backend",
        world: 7,
        icon: "☁️",
        title: "Remote state",
        story: "Your state lives in a file on your laptop. Nobody else can see it, and a lost laptop means a lost state. Move it to an S3 backend. Add a backend block, run init, and let Terraform copy the state.",
        goal: 'Create backend.tf with terraform { backend "s3" { ... use_lockfile = true }}, run init and copy the state. The remote state must hold the bucket.',
        learned: "A backend decides where the state is stored. With the s3 backend the state sits in a bucket, and use_lockfile = true turns on locking. After adding or changing a backend, run terraform init. It offers to copy the existing state.",
        quiz: { question: "You added a backend block. What must you run before plan?", options: ["terraform init", "terraform fmt", "terraform refresh"], answer: 0 },
        fresh: true,
        files: { "providers.tf": PROVIDERS, "main.tf": 'resource "aws_s3_bucket" "logs" {\n  bucket = "javiz-backend-logs"\n}\n' },
        setup: INIT_APPLY,
        check: (h) => h.remoteBackend && !!h.remote.default?.instances.some((i) => i.addr === "aws_s3_bucket.logs") && h.local.default.instances.length === 0,
        hint: 'Make a new file backend.tf (the ＋ button) with terraform { backend "s3" { bucket = "javiz-tf-state"  key = "app/terraform.tfstate"  region = "us-east-1"  use_lockfile = true } }, then run terraform init and answer yes.',
        solve: [{ file: "backend.tf", text: BACKEND_TF() }, "terraform init", "yes"],
        wrong: [[{ file: "backend.tf", text: BACKEND_TF() }, "terraform plan"], [{ file: "backend.tf", text: BACKEND_TF() }, "terraform init", "no"], ["terraform init"]],
        fixLabel: "Write backend.tf for me",
        open: "main.tf",
    },
    {
        id: "lock",
        world: 7,
        icon: "🔒",
        title: "A stuck state lock",
        story: 'Your plan fails with "Error acquiring the state lock". Pat started an apply an hour ago and then lost the connection. Pat confirms no apply is running now. Read the lock info and release the lock the right way.',
        goal: "Release the lock with terraform force-unlock, then run a plan that works.",
        learned: 'Terraform locks the state while it runs, so two people cannot write at the same time. The error shows the lock ID, who holds it and when it started. Only if you are sure nothing is running, release it with terraform force-unlock LOCK_ID. -lock=false skips the lock and is dangerous.',
        quiz: { question: "A lock is held. What should you do first?", options: ["Run with -lock=false right away", "Find out who holds it and whether their run is finished", "Delete the state file"], answer: 1 },
        fresh: true,
        files: { "providers.tf": PROVIDERS, "main.tf": 'resource "aws_s3_bucket" "logs" {\n  bucket = "javiz-lock-logs"\n}\n' },
        setup: INIT_APPLY,
        files2: { "backend.tf": BACKEND_TF() },
        setup2: ["terraform init", "yes"],
        after: (h) => {
            h.lock = { id: LOCK_ID, who: "pat@laptop", operation: "OperationTypeApply", created: "2026-12-07 08:12:44.123456789 +0000 UTC", path: "javiz-tf-state/app/terraform.tfstate" };
        },
        check: (h) => h.lock === null && h.memo.forceUnlocked === true && h.lastPlanSummary !== null,
        hint: `terraform force-unlock ${LOCK_ID}`,
        solve: ["terraform plan", `terraform force-unlock ${LOCK_ID}`, "yes", "terraform plan"],
        wrong: [["terraform plan -lock=false"], ["terraform force-unlock not-the-id"], ["terraform plan"]],
        open: "backend.tf",
    },
    {
        id: "workspaces",
        world: 7,
        icon: "🗃",
        title: "Workspaces",
        story: "The same files should make a dev set of buckets and a staging set. A workspace gives the same configuration a separate state. The bucket name uses terraform.workspace, so the two sets do not clash.",
        goal: "Create the workspace staging and apply there. Keep default as it is.",
        learned: "Each workspace has its own state for the same files. terraform workspace new/select/list/show/delete manage them, and terraform.workspace gives the current name. Workspaces share one backend, so they suit small differences. Bigger differences usually need separate folders or accounts.",
        quiz: { question: "What does terraform workspace new staging give you?", options: ["A separate state for the same configuration", "A copy of the files in a new folder", "A new cloud account"], answer: 0 },
        fresh: true,
        files: { "providers.tf": PROVIDERS, "main.tf": hcl('resource "aws_s3_bucket" "app" {\n  bucket = "javiz-app-@{terraform.workspace}"\n}\n') },
        setup: INIT_APPLY,
        check: (h) => !!h.states().staging?.instances.some((i) => i.addr === "aws_s3_bucket.app" && i.attrs.bucket === "javiz-app-staging") && !!h.states().default?.instances.some((i) => i.attrs.bucket === "javiz-app-default") && hasBucket(h, "javiz-app-staging") && hasBucket(h, "javiz-app-default"),
        hint: "terraform workspace new staging, then terraform apply",
        solve: ["terraform workspace new staging", "terraform apply -auto-approve", "terraform workspace list"],
        wrong: [["terraform apply -auto-approve"], ["terraform workspace new staging"], ["terraform workspace new default"]],
        open: "main.tf",
    },
];

/** Spread the right answers over the three positions, the same way every time. */
missions.forEach((m, i) => {
    const k = i % 3;
    if (!k) return;
    const o = m.quiz.options;
    m.quiz.options = [...o.slice(k), ...o.slice(0, k)];
    m.quiz.answer = (m.quiz.answer - k + 3) % 3;
});

function BACKEND_TF(): string {
    return `terraform {\n  backend "s3" {\n    bucket       = "javiz-tf-state"\n    key          = "app/terraform.tfstate"\n    region       = "us-east-1"\n    use_lockfile = true\n  }\n}\n`;
}

function unformattedNow(h: TfHost, f: string): boolean {
    return unformatted({ [f]: h.files[f] }, { only: f }).length > 0;
}

export const RANKS: Rank[] = [
    { icon: "🌱", title: "Newcomer" },
    { icon: "🔍", title: "Plan reader" },
    { icon: "🏗", title: "Builder" },
    { icon: "🧩", title: "Module maker" },
    { icon: "🛡", title: "State keeper" },
    { icon: "🚀", title: "Infra captain" },
];

export function rankFor(done: number, total: number): Rank {
    return RANKS[Math.min(RANKS.length - 1, Math.floor((done / Math.max(1, total)) * (RANKS.length - 1) + (done >= total ? 1 : 0)))];
}

export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);

// ---------------------------------------------------------------- running missions (shared by the page and the tests)

/** Put the mission's files in the project and run its setup. The player starts from here. */
export function prepareMission(h: TfHost, sh: TfShell, m: Mission) {
    if (m.fresh) h.reset();
    for (const [n, t] of Object.entries(m.files ?? {})) h.files[n] = t;
    for (const c of m.setup ?? []) sh.exec(c);
    for (const [n, t] of Object.entries(m.files2 ?? {})) h.files[n] = t;
    for (const c of m.setup2 ?? []) sh.exec(c);
    delete h.memo.validateOk;
    delete h.memo.forceUnlocked;
    m.after?.(h, sh);
    // what happened during setup is not the player's doing
    h.log = [];
    h.lastApply = [];
    h.lastPlanSummary = null;
    h.lastPlanText = "";
    sh.pending = null;
    sh.waiting = null;
    h.bump();
}

export function solveMission(h: TfHost, sh: TfShell, m: Mission): boolean {
    prepareMission(h, sh, m);
    runSteps(h, sh, m.solve);
    return m.check(h);
}

/** A project where the missions before `index` are done. It replays from the last mission that starts from scratch. */
export function hostAt(index: number): { host: TfHost; shell: TfShell } {
    const g = newGame();
    let start = Math.max(0, index - 1);
    while (start > 0 && !missions[start].fresh) start--;
    for (let i = index === 0 ? 0 : start; i < index; i++) {
        if (!solveMission(g.host, g.shell, missions[i])) throw new Error(`could not set up mission ${missions[i].id}`);
    }
    return g;
}
