// The "Cheat sheet" tab. It is readable without playing. Facts follow the docs listed at the top of missions.ts.

export type Block = { kind: "note" | "warn" | "cmd" | "code"; title?: string; text: string };
export type CheatSection = { id: string; icon: string; title: string; blocks: Block[]; links: { label: string; url: string }[] };

const D = "https://developer.hashicorp.com/terraform";

export const CHEAT: CheatSection[] = [
    {
        id: "loop",
        icon: "🔁",
        title: "The loop",
        blocks: [
            { kind: "note", title: "Write, plan, apply", text: "You describe what you want in .tf files. Terraform compares the files with the state (its notes about what it made) and with the real cloud. A plan shows the difference. Apply makes it true and updates the state." },
            { kind: "cmd", title: "Every day", text: "terraform init       # once, and again after a new provider, module or backend\nterraform fmt        # tidy the files\nterraform validate   # check the files, no cloud calls\nterraform plan       # preview\nterraform apply      # do it (type yes)\nterraform destroy    # remove everything in the state" },
            { kind: "note", title: "OpenTofu", text: "OpenTofu is the open-source fork of Terraform. It is a drop-in replacement with the same commands, so tofu plan works like terraform plan. In this lab you can type tofu instead of terraform. The output says OpenTofu, but the simulation behind it is the same." },
        ],
        links: [
            { label: "terraform init", url: `${D}/cli/commands/init` },
            { label: "terraform plan", url: `${D}/cli/commands/plan` },
            { label: "terraform apply", url: `${D}/cli/commands/apply` },
            { label: "terraform destroy", url: `${D}/cli/commands/destroy` },
            { label: "OpenTofu", url: "https://opentofu.org/" },
        ],
    },
    {
        id: "plan-symbols",
        icon: "➕",
        title: "Reading a plan",
        blocks: [
            { kind: "code", title: "The symbols", text: "  + create\n  - destroy\n  ~ update in-place\n-/+ destroy and then create replacement\n+/- create replacement and then destroy   (create_before_destroy)" },
            { kind: "code", title: "Things you will see", text: "# aws_s3_bucket.b must be replaced\n  ~ bucket = \"a\" -> \"b\" # forces replacement\n  + id     = (known after apply)\n  ~ pw     = (sensitive value)\n\nPlan: 1 to add, 0 to change, 1 to destroy." },
            { kind: "note", title: "How the numbers add up", text: "A replacement counts as 1 to add and 1 to destroy. An update counts as 1 to change. If nothing differs you get: No changes. Your infrastructure matches the configuration." },
            { kind: "warn", title: "Plan, then apply", text: "terraform plan changes nothing. A plan is only a prediction: if someone changes the cloud in between, the real apply can differ. Read the plan before you type yes." },
        ],
        links: [{ label: "terraform plan (symbols and options)", url: `${D}/cli/commands/plan` }],
    },
    {
        id: "commands",
        icon: "⌨️",
        title: "Commands and flags",
        blocks: [
            { kind: "cmd", title: "Plan and apply options", text: "terraform plan -var 'env=prod'            # one variable\nterraform plan -var-file=prod.tfvars       # many variables\nterraform plan -destroy                    # preview a destroy\nterraform plan -refresh-only               # preview recording drift in the state\nterraform plan -refresh=false              # skip reading the cloud\nterraform apply -auto-approve              # skip the yes question\nterraform apply -replace=aws_instance.web  # rebuild one object\nterraform apply -refresh-only              # update the state to match the cloud\nterraform apply -input=false               # never ask questions, fail instead\nterraform apply -lock=false                # skip the state lock (risky)" },
            { kind: "cmd", title: "Output", text: "terraform output                 # all outputs\nterraform output NAME            # one output\nterraform output -raw NAME       # bare string for scripts\nterraform output -json           # JSON" },
            { kind: "cmd", title: "Tidy and check", text: "terraform fmt                    # rewrite files in the standard style\nterraform fmt -check             # list untidy files, change nothing\nterraform fmt -recursive         # include folders\nterraform validate               # needs init, no cloud calls" },
            { kind: "cmd", title: "init options", text: "terraform init -upgrade          # newer providers and modules\nterraform init -migrate-state    # move state to a changed backend\nterraform init -reconfigure      # use the new backend, copy nothing\nterraform init -backend=false    # skip the backend" },
        ],
        links: [
            { label: "terraform apply", url: `${D}/cli/commands/apply` },
            { label: "terraform output", url: `${D}/cli/commands/output` },
            { label: "terraform fmt", url: `${D}/cli/commands/fmt` },
            { label: "terraform validate", url: `${D}/cli/commands/validate` },
            { label: "terraform init", url: `${D}/cli/commands/init` },
        ],
    },
    {
        id: "blocks",
        icon: "🧱",
        title: "Block syntax",
        blocks: [
            { kind: "code", title: "Provider and requirements", text: 'terraform {\n  required_providers {\n    aws = {\n      source  = "hashicorp/aws"\n      version = "~> 5.0"\n    }\n  }\n}\n\nprovider "aws" {\n  region = "us-east-1"\n}' },
            { kind: "code", title: "Resource and data source", text: 'resource "aws_s3_bucket" "logs" {\n  bucket = "my-logs"\n  tags = {\n    Team = "platform"\n  }\n}\n\ndata "aws_caller_identity" "current" {}\n# read it as data.aws_caller_identity.current.account_id' },
            { kind: "code", title: "Variable with a rule, local, output", text: 'variable "env" {\n  type = string\n\n  validation {\n    condition     = contains(["dev", "prod"], var.env)\n    error_message = "Env must be dev or prod."\n  }\n}\n\nlocals {\n  prefix = "app-${var.env}"\n}\n\noutput "arn" {\n  value     = aws_s3_bucket.logs.arn\n  sensitive = false\n}' },
            { kind: "code", title: "Module", text: 'module "logs" {\n  source = "./modules/bucket"\n  name   = "my-logs"\n}\n# module.logs.arn reads the module\'s output "arn"' },
            { kind: "code", title: "Lifecycle", text: "lifecycle {\n  prevent_destroy       = true\n  create_before_destroy = true\n  ignore_changes        = [tags]\n}" },
        ],
        links: [
            { label: "count", url: `${D}/language/meta-arguments/count` },
            { label: "for_each", url: `${D}/language/meta-arguments/for_each` },
            { label: "lifecycle", url: `${D}/language/meta-arguments/lifecycle` },
            { label: "variables", url: `${D}/language/values/variables` },
            { label: "validation", url: `${D}/language/validate` },
            { label: "output block", url: `${D}/language/block/output` },
            { label: "module block", url: `${D}/language/block/module` },
        ],
    },
    {
        id: "expressions",
        icon: "🧮",
        title: "Expressions and functions",
        blocks: [
            {
                kind: "code",
                title: "References",
                text: "var.env                         # input variable\nlocal.prefix                    # local value\naws_s3_bucket.logs.id           # attribute of a resource\naws_s3_bucket.b[0].id           # one copy made with count\naws_s3_bucket.b[\"x\"].id         # one copy made with for_each\naws_s3_bucket.b[*].id           # all copies\ndata.aws_caller_identity.current.account_id\nmodule.logs.arn                 # output of a module\ncount.index  each.key  each.value\nterraform.workspace  path.module",
            },
            { kind: "code", title: "Count and for_each", text: 'resource "aws_iam_user" "dev" {\n  count = 3\n  name  = "dev-${count.index}"\n}\n\nresource "aws_s3_bucket" "b" {\n  for_each = toset(["a", "b"])   # a list must go through toset()\n  bucket   = "x-${each.key}"\n}' },
            { kind: "warn", title: "The count index trap", text: "count tracks copies by position. Take a name out of the middle of the list and every later copy shifts down, so Terraform rebuilds or destroys more than you meant. for_each tracks copies by key, so only the removed key goes." },
            { kind: "code", title: "Functions taught here", text: 'format("javiz-%s-%02d", "web", 7)        # "javiz-web-07"\nupper("web")  lower("WEB")  replace("a-b", "-", "_")\nlength(list)  join("-", ["a", "b"])  split(",", "a,b")\ntoset(list)  tolist(set)  concat(a, b)  merge(m1, m2)\nlookup(map, "key", "default")  keys(map)  values(map)\nelement(list, 1)  contains(list, "x")  range(3)\ncidrsubnet("10.0.0.0/16", 8, 1)           # "10.0.1.0/24"\njsonencode({ a = 1 })  file("path")' },
            { kind: "code", title: "Conditional and for expressions", text: 'count = var.enabled ? 1 : 0\nnames = [for n in var.list : upper(n) if n != "x"]\nmap   = { for k, v in var.map : k => v * 2 }' },
        ],
        links: [
            { label: "count", url: `${D}/language/meta-arguments/count` },
            { label: "for_each", url: `${D}/language/meta-arguments/for_each` },
            { label: "cidrsubnet", url: `${D}/language/functions/cidrsubnet` },
        ],
    },
    {
        id: "variables",
        icon: "🎛",
        title: "Variables and secrets",
        blocks: [
            { kind: "note", title: "Where a value can come from (strongest first)", text: "1. -var and -var-file on the command line\n2. *.auto.tfvars files, in alphabetical order\n3. terraform.tfvars\n4. the default in the variable block\nTerraform asks you when none of them gives a value (unless -input=false)." },
            { kind: "warn", title: "Sensitive is not secret storage", text: 'sensitive = true hides a value in plans and in terraform output. The value is still written in plain text to the state file, and terraform output NAME, -raw and -json print it. Keep the state private. A root output that contains a sensitive value must be marked sensitive too, or Terraform refuses to plan.' },
        ],
        links: [
            { label: "Input variables", url: `${D}/language/values/variables` },
            { label: "Validation", url: `${D}/language/validate` },
            { label: "output block", url: `${D}/language/block/output` },
        ],
    },
    {
        id: "state",
        icon: "🗂",
        title: "State, import and drift",
        blocks: [
            { kind: "cmd", title: "State commands", text: "terraform state list                         # addresses in the state\nterraform state show aws_s3_bucket.logs     # one object\nterraform state mv OLD NEW                   # rename without rebuilding\nterraform state rm ADDRESS                   # forget, keep the real object\nterraform import ADDRESS ID                  # adopt an object that already exists\nterraform state mv 'a.b[0]' 'a.b[\"x\"]'       # quote addresses with [ ]" },
            { kind: "note", title: "Drift", text: 'Plan reads the real objects first. If something changed outside Terraform you see "Objects have changed outside of Terraform". terraform apply -refresh-only copies those values into the state and changes nothing else. Then edit your files to match, or apply to undo the change.' },
            { kind: "note", title: "lifecycle in one line each", text: "prevent_destroy: a plan that would destroy the object fails. Removing the whole block is still allowed.\ncreate_before_destroy: build the replacement first, then destroy the old one.\nignore_changes: leave these arguments alone after creation." },
        ],
        links: [
            { label: "state mv", url: `${D}/cli/commands/state/mv` },
            { label: "state rm", url: `${D}/cli/commands/state/rm` },
            { label: "state list", url: `${D}/cli/commands/state/list` },
            { label: "import", url: `${D}/cli/commands/import` },
            { label: "lifecycle", url: `${D}/language/meta-arguments/lifecycle` },
            { label: "plan (-refresh-only)", url: `${D}/cli/commands/plan` },
        ],
    },
    {
        id: "teams",
        icon: "👥",
        title: "Backends, locks, workspaces",
        blocks: [
            { kind: "code", title: "S3 backend with locking", text: 'terraform {\n  backend "s3" {\n    bucket       = "my-tf-state"\n    key          = "app/terraform.tfstate"\n    region       = "us-east-1"\n    use_lockfile = true\n  }\n}' },
            { kind: "note", title: "Locking", text: 'Terraform locks the state for every command that could write it. If a lock is held you see "Error acquiring the state lock" with the lock ID, who holds it and when it began. Find out whether that run is really over. Then: terraform force-unlock LOCK_ID. -lock=false skips locking and can corrupt the state. DynamoDB locking for the S3 backend is deprecated in favour of use_lockfile.' },
            { kind: "cmd", title: "Workspaces", text: "terraform workspace list\nterraform workspace show\nterraform workspace new staging\nterraform workspace select default\nterraform workspace delete staging   # must be empty, or add -force" },
        ],
        links: [
            { label: "State locking", url: `${D}/language/state/locking` },
            { label: "S3 backend", url: `${D}/language/backend/s3` },
            { label: "force-unlock", url: `${D}/cli/commands/force-unlock` },
            { label: "workspace new", url: `${D}/cli/commands/workspace/new` },
            { label: "workspace delete", url: `${D}/cli/commands/workspace/delete` },
        ],
    },
    {
        id: "simplified",
        icon: "🧪",
        title: "What this game simplifies",
        blocks: [
            {
                kind: "warn",
                title: "It is a simulation",
                text: [
                    "Nothing real is created. The cloud is a small pretend one with S3 buckets (and versioning), EC2 instances, security groups and IAM users, plus the random and local providers.",
                    "Provider versions and ids are examples. Real plans list more attributes (for example tags_all).",
                    "The exact wording of some errors (the lock error, the backend and lock-file messages, provider API errors) is written from memory and can differ from the real tool.",
                    "terraform fmt handles indentation, spacing and = alignment, not every rule of the real command.",
                    "Sensitive values are tracked from variables, locals and module outputs by reading your expressions.",
                    "Not simulated: terraform console, graph, taint, refresh, providers, test, import and removed blocks, moved blocks, saved plan files (-out), -target, remote modules, environment variables (TF_VAR_...), and HCP Terraform.",
                    "-var and -var-file are applied in a fixed order, not strictly the order you typed them.",
                ].join("\n"),
            },
        ],
        links: [{ label: "Terraform docs", url: `${D}` }],
    },
];
