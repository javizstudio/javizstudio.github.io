// Missions for AWS Captain. They run on the offline account in lib/aws-sim.

import { ACCOUNT_ID, type AwsAccount, type ExecResult, type Identity } from "@/lib/aws-sim";
import type { SimMission, SimWorld } from "../components/sim";

export const WORLDS: readonly SimWorld[] = [
    { icon: "🌍", title: "Cloud & global infrastructure", summary: "Who you are in AWS, Regions and Availability Zones, choosing a Region, opt-in Regions, Local Zones and Wavelength, the six advantages of cloud computing." },
    { icon: "🪪", title: "Your account & IAM", summary: "The root user and MFA, an admin group, access keys and CLI profiles, least privilege, explicit deny, roles and temporary credentials." },
    { icon: "🛡", title: "Security & compliance", summary: "The shared responsibility model, CloudTrail, AWS Config and Block Public Access, KMS encryption, Secrets Manager, GuardDuty, and which security service does what." },
];

export const RANKS = [
    { from: 0, icon: "🐣", title: "Cloud Curious" },
    { from: 4, icon: "🌍", title: "Region Hopper" },
    { from: 7, icon: "🪪", title: "Key Keeper" },
    { from: 14, icon: "🛡", title: "Guardian" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Cloud Practitioner (in training)" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export type Step = string | ((a: AwsAccount) => string | void) | { waitFor: (a: AwsAccount) => boolean };

export type Mission = SimMission & {
    hint: string | ((a: AwsAccount) => string);
    check: (a: AwsAccount, last?: ExecResult) => boolean;
    solve: Step[];
    /** Runs once when the mission starts (never twice) */
    setup?: (a: AwsAccount) => void;
    /** Files put in your home folder when the mission starts (never overwrites) */
    files?: Record<string, string>;
    fix?: { label: string; file: string; apply: (a: AwsAccount) => void };
    /** A round of exam-style questions instead of (or after) terminal work */
    round?: { ids: string[]; pass: number; title: string };
};

// ---------- helpers ----------
const verb = (r?: ExecResult) => (r?.tool === "aws" ? r.verb : undefined);
const caller = (r?: ExecResult) => (verb(r) === "sts get-caller-identity" && r?.ok ? (r.extra.caller as Identity) : undefined);
const roundDone = (id: string, pass: number) => (a: AwsAccount) => ((a.memo[`round:${id}`] as number | undefined) ?? 0) >= pass;
const roundSolve = (id: string) => (a: AwsAccount) => void (a.memo[`round:${id}`] = 99);
const userKey = (a: AwsAccount, name: string) => [...a.keys].reverse().find((k) => k.owner.kind === "user" && k.owner.name === name);
const rootKey = (a: AwsAccount) => a.keys.find((k) => k.owner.kind === "root");
const ADMIN_ARN = "arn:aws:iam::aws:policy/AdministratorAccess";
const BUCKET = "captain-reports-2025";

/** Set up an IAM user with a working CLI profile (what a teammate would have done) */
function userWithProfile(a: AwsAccount, name: string, group: string, region = "ap-northeast-1") {
    if (!a.group(group)) a.groups.push({ name: group, created: a.now, attached: [], inline: {} });
    if (!a.user(name)) a.users.push({ name, created: a.now, groups: [group], attached: [], inline: {}, console: false, tags: {} });
    if (!userKey(a, name)) {
        const k = a.newKey({ kind: "user", name });
        a.iniSet(".aws/credentials", name, "aws_access_key_id", k.id);
        a.iniSet(".aws/credentials", name, "aws_secret_access_key", k.secret);
        a.iniSet(".aws/config", name, "region", region);
    }
}

const S3_READ_JSON = `{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "SeeTheBucketList",
      "Effect": "Allow",
      "Action": "s3:ListAllMyBuckets",
      "Resource": "*"
    },
    {
      "Sid": "ReadTheReportsBucket",
      "Effect": "Allow",
      "Action": ["s3:ListBucket", "s3:GetObject"],
      "Resource": ["arn:aws:s3:::${BUCKET}", "arn:aws:s3:::${BUCKET}/*"]
    }
  ]
}
`;
const DENY_DELETE_JSON = `{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "NobodyDeletesBuckets",
      "Effect": "Deny",
      "Action": "s3:DeleteBucket",
      "Resource": "*"
    }
  ]
}
`;
const AUDITOR_TRUST_JSON = `{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "AWS": "arn:aws:iam::${ACCOUNT_ID}:root" },
      "Action": "sts:AssumeRole"
    }
  ]
}
`;
const ENCRYPTION_JSON = `{
  "Rules": [
    {
      "ApplyServerSideEncryptionByDefault": {
        "SSEAlgorithm": "aws:kms",
        "KMSMasterKeyID": "alias/reports"
      },
      "BucketKeyEnabled": true
    }
  ]
}
`;
const AUDITOR_PROFILE = `\n[profile auditor]\nrole_arn = arn:aws:iam::${ACCOUNT_ID}:role/auditor\nsource_profile = captain\nregion = ap-northeast-1\n`;
const addAuditorProfile = (a: AwsAccount) => {
    if (!/\[profile auditor\]/.test(a.files[".aws/config"] ?? "")) a.writeFile(".aws/config", (a.files[".aws/config"] ?? "").replace(/\n*$/, "\n") + AUDITOR_PROFILE);
};
const configSet = (a: AwsAccount, key: "aws_access_key_id" | "aws_secret_access_key") => {
    const k = userKey(a, "captain");
    return `aws configure set ${key} ${k ? (key === "aws_access_key_id" ? k.id : k.secret) : "<from create-access-key>"} --profile captain`;
};
const gdIds = (a: AwsAccount) => a.guardduty.findings.map((f) => f.id);
const customerKey = (a: AwsAccount) => [...a.kms].reverse().find((k) => k.manager === "CUSTOMER" && k.state === "Enabled");

export const missions: Mission[] = [
    // ================= World 1: Cloud & global infrastructure =================
    {
        id: "whoami",
        world: 0,
        icon: "👋",
        title: "Who am I in AWS?",
        story: "You've just created an AWS account, and the AWS CLI on your laptop is set up (open ~/.aws in the Files tab). Before doing anything, ask AWS who you are.",
        goal: "Run aws sts get-caller-identity.",
        hint: "aws sts get-caller-identity",
        check: (_a, r) => !!caller(r),
        learned: "Account 111122223333, and the ARN ends in :root. You're the root user: the identity that created the account, with full power over everything. World 2 puts it away safely.",
        quiz: { question: "Which identity has complete access to every resource and setting in an account?", options: ["The root user", "Any IAM user", "AWS Support"], answer: 0 },
        solve: ["aws sts get-caller-identity"],
    },
    {
        id: "regions",
        world: 0,
        icon: "🗺",
        title: "Regions",
        story: "AWS runs in Regions all over the world. Each Region is a separate geographic area. List the Regions your account can use, just their names, on one line: --query picks fields and --output text drops the JSON.",
        goal: "List the Region names with aws ec2 describe-regions --query 'Regions[].RegionName' --output text.",
        hint: "aws ec2 describe-regions --query 'Regions[].RegionName' --output text",
        check: (_a, r) => verb(r) === "ec2 describe-regions" && !!r?.ok,
        learned: "Seventeen Regions are on by default, from us-east-1 (N. Virginia) to ap-southeast-2 (Sydney). Most services are regional: what you create in one Region stays there. Your Region is also in ~/.aws/config.",
        quiz: { question: "An AWS Region is…", options: ["A geographic area with several isolated Availability Zones", "A single data center", "A CloudFront cache"], answer: 0 },
        solve: ["aws ec2 describe-regions --query 'Regions[].RegionName' --output text"],
    },
    {
        id: "azs",
        world: 0,
        icon: "🏢",
        title: "Availability Zones",
        story: "Inside a Region are Availability Zones (AZs): separate groups of data centers, kilometres apart, with their own power and networking, linked by fast private fibre. Look at the AZs in Ireland.",
        goal: "Describe the Availability Zones of eu-west-1.",
        hint: "aws ec2 describe-availability-zones --region eu-west-1",
        check: (_a, r) => verb(r) === "ec2 describe-availability-zones" && r?.extra.region === "eu-west-1" && !!r.ok,
        learned: "Three AZs: eu-west-1a, b and c. ZoneName letters are shuffled per account, so use the ZoneId (euw1-az1…) to talk about the same physical AZ across accounts. Spread an app over two or more AZs and it survives the loss of one.",
        quiz: { question: "How do you protect an application from a whole data center failing?", options: ["Run it in more than one Availability Zone", "Use a bigger instance", "Add more IAM users"], answer: 0 },
        solve: ["aws ec2 describe-availability-zones --region eu-west-1"],
    },
    {
        id: "pickregion",
        world: 0,
        icon: "📍",
        title: "Choose your Region",
        story:
            "Your first customers are in Japan, and their contracts say their data must stay in Japan. That decides your Region: Tokyo, ap-northeast-1. Make it your default, so you don't have to type --region every time, then list its AZs without --region.",
        goal: "Set the default Region to ap-northeast-1 with aws configure set, then describe its Availability Zones.",
        hint: (a) => (a.ini(".aws/config").default?.region === "ap-northeast-1" ? "aws ec2 describe-availability-zones" : "aws configure set region ap-northeast-1"),
        check: (_a, r) => verb(r) === "ec2 describe-availability-zones" && r?.extra.region === "ap-northeast-1" && !(r.args ?? []).includes("--region"),
        learned: "~/.aws/config now says region = ap-northeast-1. Four things decide a Region: compliance (data residency), latency to your users, which services it has, and price (prices differ between Regions).",
        quiz: { question: "Which is NOT one of the main factors for choosing a Region?", options: ["How many IAM users you have", "Latency to your users", "Data residency laws"], answer: 0 },
        solve: ["aws configure set region ap-northeast-1", "aws ec2 describe-availability-zones"],
    },
    {
        id: "optin",
        world: 0,
        icon: "🔓",
        title: "Opt-in Regions",
        story:
            "You'll expand to Indonesia. Try the Jakarta Region, ap-southeast-3. Regions launched after March 2019 are switched off in new accounts: an administrator enables them first, with the Account Management API.",
        goal: "See Jakarta fail, enable it with aws account enable-region, wait until it's ENABLED, then describe its AZs.",
        hint: (a) => {
            if (!a.memo.jakartaFailed) return "aws ec2 describe-availability-zones --region ap-southeast-3";
            if (!a.enabledRegions.includes("ap-southeast-3") && !(a.memo.enabling ?? {})["ap-southeast-3"]) return "aws account enable-region --region-name ap-southeast-3";
            if (!a.enabledRegions.includes("ap-southeast-3")) return "aws account get-region-opt-status --region-name ap-southeast-3";
            return "aws ec2 describe-availability-zones --region ap-southeast-3";
        },
        check: (a, r) => {
            if (r?.extra?.regionDisabled === "ap-southeast-3") a.memo.jakartaFailed = true;
            return !!a.memo.jakartaFailed && verb(r) === "ec2 describe-availability-zones" && r?.extra.region === "ap-southeast-3" && !!r.ok;
        },
        learned: "AuthFailure, then ENABLING, then ENABLED, then three AZs. Opt-in Regions keep you from using a Region by accident. aws account list-regions shows them all, and Organizations can restrict which Regions accounts may use.",
        quiz: { question: "Why couldn't you use ap-southeast-3 at first?", options: ["It's an opt-in Region, disabled until enabled", "It has no AZs", "Your user was deleted"], answer: 0 },
        solve: ["aws ec2 describe-availability-zones --region ap-southeast-3", "aws account enable-region --region-name ap-southeast-3", { waitFor: (a) => a.enabledRegions.includes("ap-southeast-3") }, "aws ec2 describe-availability-zones --region ap-southeast-3"],
    },
    {
        id: "edge",
        world: 0,
        icon: "📡",
        title: "Closer than a Region",
        story:
            "Some apps need to be even closer to users than a Region. Local Zones put AWS compute in big cities, Wavelength Zones put it inside 5G networks. They hang off a parent Region and are listed with --all-availability-zones.",
        goal: "List every zone of us-west-2 (Oregon), including its Local Zones.",
        hint: "aws ec2 describe-availability-zones --region us-west-2 --all-availability-zones",
        check: (_a, r) => verb(r) === "ec2 describe-availability-zones" && !!(r?.extra.zones as { type: string }[] | undefined)?.some((z) => z.type === "local-zone"),
        learned:
            "us-west-2-lax-1a (Los Angeles) and us-west-2-phx-2a (Phoenix) are Local Zones (ZoneType local-zone). Also: hundreds of edge locations for CloudFront and Route 53, and AWS Outposts, which brings AWS racks into your own data center.",
        quiz: { question: "A factory must keep data on site but wants AWS services and APIs. What fits?", options: ["AWS Outposts", "A Local Zone", "An edge location"], answer: 0 },
        solve: ["aws ec2 describe-availability-zones --region us-west-2 --all-availability-zones"],
    },
    {
        id: "concepts",
        world: 0,
        icon: "☁",
        title: "Why the cloud?",
        story: "The exam loves the six advantages of cloud computing, deployment models and service models. Answer 8 scenario questions; you need 6 right.",
        goal: "Pass the round: 6 of 8 right.",
        hint: "Think: fixed vs variable cost, guessing capacity, economies of scale, speed, data centers, going global.",
        round: { title: "Cloud concepts", pass: 6, ids: ["c-capex", "c-guess", "c-scale", "c-agility", "c-global", "c-hybrid", "c-iaas", "c-paas"] },
        check: roundDone("concepts", 6),
        learned: "The six advantages: trade fixed for variable expense, economies of scale, stop guessing capacity, speed and agility, stop running data centers, go global in minutes. They come back again and again on the exam.",
        quiz: { question: "Paying monthly for what you use, instead of buying servers, is…", options: ["Trading fixed expense for variable expense", "Economies of scale", "Going global"], answer: 0 },
        solve: [roundSolve("concepts")],
    },

    // ================= World 2: Your account & IAM =================
    {
        id: "rootmfa",
        world: 1,
        icon: "🔐",
        title: "Lock up the root user",
        story:
            "The root user can do anything, including closing the account, so protect it first. Check the account summary: AccountMFAEnabled is 0. Root MFA is set up in the AWS Management Console, not the CLI: use the console button on the Account tab.",
        goal: "Look at aws iam get-account-summary, then assign an MFA device to the root user in the console.",
        hint: (a) => (a.memo.sawSummary ? "Open the ☁ Account tab and press \"Assign MFA (console)\" next to the root user." : "aws iam get-account-summary"),
        check: (a, r) => {
            if (verb(r) === "iam get-account-summary" && r?.ok) a.memo.sawSummary = true;
            return !!a.memo.sawSummary && a.mfaActive({ kind: "root" });
        },
        learned: "AccountMFAEnabled is now 1. Use a security key or authenticator app, keep the root email and password safe, and use root only for the few tasks that need it (like closing the account).",
        quiz: { question: "Which is a task only the root user can do?", options: ["Close the AWS account", "Create an S3 bucket", "Launch an EC2 instance"], answer: 0 },
        solve: ["aws iam get-account-summary", (a) => void a.consoleEnableRootMfa()],
    },
    {
        id: "admins",
        world: 1,
        icon: "👥",
        title: "An admin for daily work",
        story:
            "Day-to-day work should use an IAM identity, not root. Create a group called Admins with the AWS managed policy AdministratorAccess, then a user called captain in that group. Permissions go on groups, users join groups.",
        goal: "Create the Admins group, attach AdministratorAccess to it, create the user captain and add it to Admins.",
        hint: (a) => {
            if (!a.group("Admins")) return "aws iam create-group --group-name Admins";
            if (!a.group("Admins")!.attached.includes(ADMIN_ARN)) return `aws iam attach-group-policy --group-name Admins --policy-arn ${ADMIN_ARN}`;
            if (!a.user("captain")) return "aws iam create-user --user-name captain";
            return "aws iam add-user-to-group --user-name captain --group-name Admins";
        },
        check: (a) => !!a.user("captain")?.groups.includes("Admins") && !!a.group("Admins")?.attached.includes(ADMIN_ARN),
        learned: "captain gets AdministratorAccess through the group. Need another admin? Add them to the group. For many people and accounts, AWS recommends IAM Identity Center (single sign-on) instead of IAM users.",
        quiz: { question: "Why attach policies to groups instead of to each user?", options: ["Everyone in a role gets the same permissions, managed in one place", "Users can't have policies", "Groups are cheaper"], answer: 0 },
        solve: ["aws iam create-group --group-name Admins", `aws iam attach-group-policy --group-name Admins --policy-arn ${ADMIN_ARN}`, "aws iam create-user --user-name captain", "aws iam add-user-to-group --user-name captain --group-name Admins"],
    },
    {
        id: "profile",
        world: 1,
        icon: "🗝",
        title: "Keys and a CLI profile",
        story:
            "The CLI needs an access key to act as captain. Create one, store it in a profile called captain (aws configure set writes ~/.aws/credentials), give the profile the Tokyo Region, switch to it with export AWS_PROFILE=captain, and check who you are.",
        goal: "Create an access key for captain, save it in the captain profile with its Region, switch to it, and run get-caller-identity.",
        hint: (a) => {
            if (!userKey(a, "captain")) return "aws iam create-access-key --user-name captain";
            const c = a.ini(".aws/credentials").captain ?? {};
            if (c.aws_access_key_id !== userKey(a, "captain")!.id) return configSet(a, "aws_access_key_id");
            if (c.aws_secret_access_key !== userKey(a, "captain")!.secret) return configSet(a, "aws_secret_access_key");
            if (!a.ini(".aws/config").captain?.region) return "aws configure set region ap-northeast-1 --profile captain";
            if (a.env.AWS_PROFILE !== "captain") return "export AWS_PROFILE=captain";
            return "aws sts get-caller-identity";
        },
        check: (_a, r) => {
            const c = caller(r);
            return c?.kind === "user" && c.name === "captain";
        },
        learned: "user/captain. The secret is shown only once, when the key is created. Never commit keys to Git. On AWS itself (EC2, Lambda, ECS) you don't use keys at all: you use roles.",
        quiz: { question: "Access keys are for…", options: ["The CLI, SDKs and API calls", "Signing in to the console", "Encrypting S3 data"], answer: 0 },
        solve: ["aws iam create-access-key --user-name captain", (a) => configSet(a, "aws_access_key_id"), (a) => configSet(a, "aws_secret_access_key"), "aws configure set region ap-northeast-1 --profile captain", "export AWS_PROFILE=captain", "aws sts get-caller-identity"],
    },
    {
        id: "rootkey",
        world: 1,
        icon: "✂",
        title: "No keys for root",
        story: "The default profile still holds an access key for the root user. Anyone who finds it owns your account. Now that captain works, list root's keys (with --profile default) and delete the key.",
        goal: "List the root user's access keys and delete them.",
        hint: (a) => {
            const k = rootKey(a);
            return k ? (a.memo.sawRootKeys ? `aws iam delete-access-key --access-key-id ${k.id} --profile default` : "aws iam list-access-keys --profile default") : "aws iam get-account-summary";
        },
        check: (a, r) => {
            if (verb(r) === "iam list-access-keys" && r?.extra.profile === "default") a.memo.sawRootKeys = true;
            return !rootKey(a) && a.env.AWS_PROFILE === "captain";
        },
        learned: "AccountAccessKeysPresent is 0 now, and the default profile stops working (InvalidClientTokenId), which is exactly right. Root signs in only to the console, with MFA.",
        quiz: { question: "Should the root user have access keys?", options: ["No: delete them and use IAM identities", "Yes, for scripts", "Only one key"], answer: 0 },
        solve: ["aws iam list-access-keys --profile default", (a) => `aws iam delete-access-key --access-key-id ${rootKey(a)?.id ?? "none"} --profile default`],
    },
    {
        id: "leastpriv",
        world: 1,
        icon: "🤏",
        title: "Least privilege",
        story: `Your teammate dev (profile dev, group Developers) needs to read reports in ${BUCKET}, and nothing else. A new IAM identity can do nothing at all. s3-read-only.json (in Files) allows just listing buckets and reading that one bucket.`,
        goal: "See dev get AccessDenied, create a policy from s3-read-only.json, attach it to Developers, then let dev list the bucket but fail to delete it.",
        files: { "s3-read-only.json": S3_READ_JSON },
        setup: (a) => {
            userWithProfile(a, "dev", "Developers");
            if (!a.bucket(BUCKET)) a.buckets.push({ name: BUCKET, region: "ap-northeast-1", created: a.now, objects: { "2025/q1.csv": { key: "2025/q1.csv", size: 2048, body: "month,revenue\njan,120\nfeb,135\nmar,160\n", modified: a.now, storageClass: "STANDARD", sse: "AES256" } }, bpa: { BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: true, RestrictPublicBuckets: true }, encryption: { algorithm: "AES256" }, tags: {} });
        },
        hint: (a) => {
            const arn = `arn:aws:iam::${ACCOUNT_ID}:policy/ReportsReadOnly`;
            if (!a.memo.devDenied) return "aws s3 ls --profile dev";
            if (!a.policyByArn(arn)) return "aws iam create-policy --policy-name ReportsReadOnly --policy-document file://s3-read-only.json";
            if (!a.group("Developers")!.attached.includes(arn)) return `aws iam attach-group-policy --group-name Developers --policy-arn ${arn}`;
            if (!a.memo.devListed) return `aws s3 ls s3://${BUCKET} --recursive --profile dev`;
            return `aws s3 rb s3://${BUCKET} --profile dev`;
        },
        check: (a, r) => {
            const asDev = r?.extra?.profile === "dev" || (r?.args ?? []).join(" ").includes("--profile dev");
            if (asDev && r?.extra?.error === "AccessDenied" && !a.policyByArn(`arn:aws:iam::${ACCOUNT_ID}:policy/ReportsReadOnly`)) a.memo.devDenied = true;
            if (asDev && verb(r) === "s3 ls" && r?.ok && r.extra.bucket === BUCKET) a.memo.devListed = true;
            return !!a.memo.devDenied && !!a.memo.devListed && asDev && verb(r) === "s3 rb" && !r?.ok && !!a.bucket(BUCKET);
        },
        learned: "Implicit deny at first, then exactly what the policy allows: list and read, but s3:DeleteBucket is still denied because nothing allows it. Start small and add permissions when they're needed.",
        quiz: { question: "A new IAM user with no policies can…", options: ["Do nothing: everything is implicitly denied", "Read everything", "Do everything except billing"], answer: 0 },
        solve: ["aws s3 ls --profile dev", "aws iam create-policy --policy-name ReportsReadOnly --policy-document file://s3-read-only.json", `aws iam attach-group-policy --group-name Developers --policy-arn arn:aws:iam::${ACCOUNT_ID}:policy/ReportsReadOnly`, `aws s3 ls s3://${BUCKET} --recursive --profile dev`, `aws s3 rb s3://${BUCKET} --profile dev`],
    },
    {
        id: "deny",
        world: 1,
        icon: "⛔",
        title: "Explicit deny wins",
        story:
            "After an accident, the company rule is: nobody deletes buckets, admins included. deny-delete-buckets.json (in Files) denies s3:DeleteBucket. Attach it to Admins, then ask IAM's policy simulator what captain may do.",
        goal: "Create a policy from deny-delete-buckets.json, attach it to Admins, and simulate s3:DeleteBucket and s3:CreateBucket for captain.",
        files: { "deny-delete-buckets.json": DENY_DELETE_JSON },
        hint: (a) => {
            const arn = `arn:aws:iam::${ACCOUNT_ID}:policy/NoBucketDeletes`;
            if (!a.policyByArn(arn)) return "aws iam create-policy --policy-name NoBucketDeletes --policy-document file://deny-delete-buckets.json";
            if (!a.group("Admins")?.attached.includes(arn)) return `aws iam attach-group-policy --group-name Admins --policy-arn ${arn}`;
            return `aws iam simulate-principal-policy --policy-source-arn arn:aws:iam::${ACCOUNT_ID}:user/captain --action-names s3:DeleteBucket s3:CreateBucket`;
        },
        check: (_a, r) => {
            const sim = r?.extra?.simulated as { action: string; decision: string }[] | undefined;
            return !!sim?.some((s) => s.action === "s3:DeleteBucket" && s.decision === "explicitDeny") && !!sim.some((s) => s.action === "s3:CreateBucket" && s.decision === "allowed");
        },
        learned: "CreateBucket: allowed. DeleteBucket: explicitDeny, even with AdministratorAccess. The rule: explicit deny beats any allow; with no allow it's an implicit deny. In a multi-account setup, Organizations SCPs set limits like this for whole accounts.",
        quiz: { question: "A user has an Allow for s3:* and a Deny for s3:DeleteBucket. Deleting a bucket is…", options: ["Denied", "Allowed", "Allowed with MFA"], answer: 0 },
        solve: ["aws iam create-policy --policy-name NoBucketDeletes --policy-document file://deny-delete-buckets.json", `aws iam attach-group-policy --group-name Admins --policy-arn arn:aws:iam::${ACCOUNT_ID}:policy/NoBucketDeletes`, `aws iam simulate-principal-policy --policy-source-arn arn:aws:iam::${ACCOUNT_ID}:user/captain --action-names s3:DeleteBucket s3:CreateBucket`],
    },
    {
        id: "role",
        world: 1,
        icon: "🎭",
        title: "Roles: borrowed permissions",
        story:
            "An external auditor needs read-only access to your security settings for a week. Instead of a user with permanent keys, make a role. auditor-trust.json says who may assume it (identities in this account). The CLI assumes roles for you when a profile has role_arn.",
        goal: "Create the role auditor with auditor-trust.json, attach SecurityAudit, add an auditor profile to ~/.aws/config, and run get-caller-identity with it.",
        files: { "auditor-trust.json": AUDITOR_TRUST_JSON },
        fix: { label: "✏️ Add the auditor profile to ~/.aws/config", file: ".aws/config", apply: addAuditorProfile },
        hint: (a) => {
            if (!a.role("auditor")) return "aws iam create-role --role-name auditor --assume-role-policy-document file://auditor-trust.json";
            if (!a.role("auditor")!.attached.length) return "aws iam attach-role-policy --role-name auditor --policy-arn arn:aws:iam::aws:policy/SecurityAudit";
            if (!/\[profile auditor\]/.test(a.files[".aws/config"] ?? "")) return "Add a [profile auditor] with role_arn and source_profile = captain to ~/.aws/config (or use the button below), Save.";
            return "aws sts get-caller-identity --profile auditor";
        },
        check: (_a, r) => {
            const c = caller(r);
            return c?.kind === "role" && c.name === "auditor";
        },
        learned:
            "assumed-role/auditor/…: temporary credentials that expire (an hour by default). Roles are how AWS services get permissions too: an EC2 instance role, a Lambda execution role. A role has a trust policy (who can assume it) and permission policies (what it can do).",
        quiz: { question: "An EC2 instance needs to read S3. Best way?", options: ["Give it an IAM role", "Put an access key in the code", "Make the bucket public"], answer: 0 },
        solve: ["aws iam create-role --role-name auditor --assume-role-policy-document file://auditor-trust.json", "aws iam attach-role-policy --role-name auditor --policy-arn arn:aws:iam::aws:policy/SecurityAudit", addAuditorProfile, "aws sts get-caller-identity --profile auditor"],
    },
    {
        id: "iamround",
        world: 1,
        icon: "📝",
        title: "IAM, exam style",
        story: "IAM is a big part of the Security domain. Answer 8 questions; you need 6 right.",
        goal: "Pass the round: 6 of 8 right.",
        hint: "Remember: root needs MFA and no keys, groups hold permissions, roles give temporary credentials, explicit deny wins, Identity Center for workforce SSO, Cognito for app users.",
        round: { title: "IAM", pass: 6, ids: ["s-root", "s-leastpriv", "s-group", "s-role", "s-deny", "s-sso", "s-cognito", "s-iamglobal"] },
        check: roundDone("iamround", 6),
        learned: "That's IAM for the exam: identities (root, users, groups, roles), policies (allow, implicit and explicit deny), MFA, and the services around it (Identity Center, Cognito).",
        quiz: { question: "IAM users, groups and roles are…", options: ["Global: they work in every Region", "Created per Region", "Per Availability Zone"], answer: 0 },
        solve: [roundSolve("iamround")],
    },

    // ================= World 3: Security & compliance =================
    {
        id: "shared",
        world: 2,
        icon: "🤝",
        title: "Shared responsibility",
        story: "Security is split: AWS secures the cloud itself (buildings, hardware, the hypervisor), you secure what you put in it (data, identities, settings). How much is yours depends on the service. Answer 6 questions; you need 5 right.",
        goal: "Pass the round: 5 of 6 right.",
        hint: "AWS: security OF the cloud. You: security IN the cloud. The more managed the service (RDS, Lambda), the more AWS takes on.",
        round: { title: "Shared responsibility", pass: 5, ids: ["s-sr-physical", "s-sr-sg", "s-sr-patch", "s-sr-rds", "s-sr-shared", "s-sr-data"] },
        check: roundDone("shared", 5),
        learned: "EC2 (IaaS): you patch the OS. RDS (managed): AWS patches the OS and database engine. Either way, your data, IAM and network rules are yours. Patching, configuration and training are shared.",
        quiz: { question: "Who patches the guest operating system on EC2?", options: ["The customer", "AWS", "Both"], answer: 0 },
        solve: [roundSolve("shared")],
    },
    {
        id: "trail",
        world: 2,
        icon: "🕵",
        title: "Who deleted the bucket?",
        story: "The marketing website's bucket, marketing-site-2024, vanished overnight. Every API call is recorded by AWS CloudTrail: who, what, when and from where. Look it up in the event history.",
        goal: "Find who deleted the bucket with aws cloudtrail lookup-events.",
        setup: (a) => {
            if (!a.user("intern")) a.users.push({ name: "intern", created: a.now - 86400 * 20, groups: [], attached: [ADMIN_ARN], inline: {}, console: true, tags: {} });
            const ev = (dt: number, name: string, who: Identity, res: string) => a.trail.push({ id: a.uuid(), time: a.now - dt, name, source: "s3.amazonaws.com", region: "ap-northeast-1", identity: who, readOnly: false, resources: [{ type: "AWS::S3::Bucket", name: res }], ip: "198.51.100.77" });
            ev(86400 * 9, "CreateBucket", { kind: "user", name: "captain" }, "marketing-site-2024");
            ev(3 * 3600 + 40, "PutBucketPolicy", { kind: "user", name: "intern" }, "marketing-site-2024");
            ev(3 * 3600, "DeleteBucket", { kind: "user", name: "intern" }, "marketing-site-2024");
            a.trail.sort((x, y) => x.time - y.time);
        },
        hint: "aws cloudtrail lookup-events --lookup-attributes AttributeKey=EventName,AttributeValue=DeleteBucket",
        check: (_a, r) => verb(r) === "cloudtrail lookup-events" && !!(r?.extra.events as { name: string; user: string }[] | undefined)?.some((e) => e.name === "DeleteBucket" && e.user === "intern"),
        learned: "intern, three hours ago, from 198.51.100.77, after changing the bucket policy. (The intern also had AdministratorAccess: least privilege would have prevented it.) Event history keeps 90 days. For longer, and for data events, create a trail that writes to S3.",
        quiz: { question: "CloudTrail answers which question?", options: ["Who did what, and when, in my account?", "How much CPU is my server using?", "Is my bucket encrypted?"], answer: 0 },
        solve: ["aws cloudtrail lookup-events --lookup-attributes AttributeKey=EventName,AttributeValue=DeleteBucket"],
    },
    {
        id: "config",
        world: 2,
        icon: "📏",
        title: "AWS Config and public buckets",
        story:
            "Security turned on AWS Config, which records your resources' settings and checks them against rules. One rule is failing. Find which bucket breaks it, then fix it with S3 Block Public Access, and check again.",
        goal: "Find the non-compliant bucket, turn on all four Block Public Access settings for it, and see every rule COMPLIANT.",
        setup: (a) => {
            a.config = { recording: true, rules: ["s3-bucket-public-read-prohibited", "root-account-mfa-enabled", "iam-root-access-key-check"] };
            if (!a.bucket("legacy-assets-2019")) a.buckets.push({ name: "legacy-assets-2019", region: "ap-northeast-1", created: a.now - 86400 * 2000, objects: { "logo.png": { key: "logo.png", size: 18000, body: "PNG", modified: a.now - 86400 * 2000, storageClass: "STANDARD", sse: "AES256" } }, bpa: { BlockPublicAcls: false, IgnorePublicAcls: false, BlockPublicPolicy: false, RestrictPublicBuckets: false }, encryption: { algorithm: "AES256" }, policy: { Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: "*", Action: "s3:GetObject", Resource: "arn:aws:s3:::legacy-assets-2019/*" }] }, tags: {} });
        },
        hint: (a) => {
            const pub = a.bucket("legacy-assets-2019") && a.bucketPublic(a.bucket("legacy-assets-2019")!);
            if (!a.memo.sawNonCompliant) return "aws configservice describe-compliance-by-config-rule";
            if (pub && !a.memo.sawDetails) return "aws configservice get-compliance-details-by-config-rule --config-rule-name s3-bucket-public-read-prohibited";
            if (pub) return "aws s3api put-public-access-block --bucket legacy-assets-2019 --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true";
            return "aws configservice describe-compliance-by-config-rule";
        },
        check: (a, r) => {
            const comp = r?.extra?.compliance as Record<string, string> | undefined;
            if (comp && Object.values(comp).includes("NON_COMPLIANT")) a.memo.sawNonCompliant = true;
            if (verb(r) === "configservice get-compliance-details-by-config-rule") a.memo.sawDetails = true;
            return !!a.memo.sawNonCompliant && !!comp && Object.values(comp).every((x) => x === "COMPLIANT");
        },
        learned: "legacy-assets-2019 had a public bucket policy from before Block Public Access existed. With BPA on, that policy no longer makes it public, and Config marks the rule COMPLIANT. Config tracks configuration; CloudTrail tracks API calls.",
        quiz: { question: "Which service tells you that a resource doesn't follow your rules (for example, a public bucket)?", options: ["AWS Config", "AWS CloudTrail", "Amazon CloudWatch"], answer: 0 },
        solve: ["aws configservice describe-compliance-by-config-rule", "aws configservice get-compliance-details-by-config-rule --config-rule-name s3-bucket-public-read-prohibited", "aws s3api put-public-access-block --bucket legacy-assets-2019 --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true", "aws configservice describe-compliance-by-config-rule"],
    },
    {
        id: "kms",
        world: 2,
        icon: "🔑",
        title: "Your own encryption key",
        story: `S3 encrypts every new object by default (SSE-S3, keys managed by S3). For the reports, compliance wants a key you control and can audit: a customer managed key in AWS KMS. Create one, give it an alias, and make it the default for ${BUCKET}. encryption.json is in Files.`,
        goal: `Create a KMS key, alias it alias/reports, set it as ${BUCKET}'s default encryption, and check with get-bucket-encryption.`,
        files: { "encryption.json": ENCRYPTION_JSON },
        hint: (a) => {
            const k = customerKey(a);
            if (!k) return 'aws kms create-key --description "Key for the reports bucket"';
            if (!k.aliases.includes("alias/reports")) return `aws kms create-alias --alias-name alias/reports --target-key-id ${k.id}`;
            if (a.bucket(BUCKET)?.encryption.algorithm !== "aws:kms") return `aws s3api put-bucket-encryption --bucket ${BUCKET} --server-side-encryption-configuration file://encryption.json`;
            return `aws s3api get-bucket-encryption --bucket ${BUCKET}`;
        },
        check: (a, r) => verb(r) === "s3api get-bucket-encryption" && a.bucket(BUCKET)?.encryption.algorithm === "aws:kms" && a.kms.some((k) => k.manager === "CUSTOMER" && k.aliases.includes(a.bucket(BUCKET)!.encryption.kmsKey ?? "")),
        learned: "SSEAlgorithm aws:kms with your key. Every use of the key shows up in CloudTrail, and you can disable it, rotate it yearly, or set who may use it in the key policy. Need dedicated hardware you alone control? That's AWS CloudHSM.",
        quiz: { question: "Which service creates and controls the keys behind S3, EBS and RDS encryption?", options: ["AWS KMS", "AWS Secrets Manager", "Amazon Macie"], answer: 0 },
        solve: ['aws kms create-key --description "Key for the reports bucket"', (a) => `aws kms create-alias --alias-name alias/reports --target-key-id ${customerKey(a)!.id}`, `aws s3api put-bucket-encryption --bucket ${BUCKET} --server-side-encryption-configuration file://encryption.json`, `aws s3api get-bucket-encryption --bucket ${BUCKET}`],
    },
    {
        id: "secrets",
        world: 2,
        icon: "🤐",
        title: "Secrets out of the code",
        story: "The reports app has its database password in its source code. Move it to AWS Secrets Manager: the app reads it at start-up with its IAM permissions, and Secrets Manager can rotate it on a schedule.",
        goal: "Store the password as prod/reports-db, then read just the secret string back with --query and --output text.",
        hint: (a) => (a.secrets.some((s) => s.name === "prod/reports-db") ? "aws secretsmanager get-secret-value --secret-id prod/reports-db --query SecretString --output text" : "aws secretsmanager create-secret --name prod/reports-db --secret-string 'Tr0ub4dor&3'"),
        check: (_a, r) => verb(r) === "secretsmanager get-secret-value" && r?.extra.read === "prod/reports-db",
        learned: "Encrypted with KMS, readable only by identities you allow, every read logged in CloudTrail, and rotation on a schedule (with a Lambda function). Systems Manager Parameter Store is the cheaper, simpler option for configuration that doesn't need rotation.",
        quiz: { question: "Which service can rotate database credentials automatically?", options: ["AWS Secrets Manager", "AWS KMS", "AWS Artifact"], answer: 0 },
        solve: ["aws secretsmanager create-secret --name prod/reports-db --secret-string 'Tr0ub4dor&3'", "aws secretsmanager get-secret-value --secret-id prod/reports-db --query SecretString --output text"],
    },
    {
        id: "guardduty",
        world: 2,
        icon: "🐕",
        title: "Threat detection",
        story:
            "Amazon GuardDuty watches CloudTrail, VPC Flow Logs and DNS logs with machine learning and threat intelligence, and reports suspicious activity. Nothing to install: turn it on. Findings take a few minutes to appear.",
        goal: "Enable GuardDuty, list its findings, and look at the details of one.",
        setup: (a) => {
            a.memo.pendingFindings = [
                { id: "1ec8f1a2b3c4d5e6f7a8b9c0d1e2f3a4", type: "CryptoCurrency:EC2/BitcoinTool.B!DNS", severity: 8, title: "EC2 instance i-0a12b34c56d78e90f is querying a domain name that is associated with Bitcoin-related activity.", description: "The EC2 instance i-0a12b34c56d78e90f is querying a domain name associated with cryptocurrency mining. It may be compromised.", resource: "i-0a12b34c56d78e90f", created: 0, region: "ap-northeast-1" },
                { id: "2fd9a0b1c2d3e4f5a6b7c8d9e0f1a2b3", type: "UnauthorizedAccess:IAMUser/MaliciousIPCaller", severity: 5, title: "API GetCallerIdentity was invoked from a known malicious IP address.", description: "An API was invoked from an IP address on a threat list. The credentials of IAM user intern may be compromised.", resource: "intern", created: 0, region: "ap-northeast-1" },
            ];
        },
        hint: (a) => {
            const d = a.guardduty.detectorId;
            if (!d) return "aws guardduty create-detector --enable";
            if (!gdIds(a).length || !a.memo.listedFindings) return `aws guardduty list-findings --detector-id ${d}`;
            return `aws guardduty get-findings --detector-id ${d} --finding-ids ${gdIds(a)[0]}`;
        },
        check: (a, r) => {
            if (verb(r) === "guardduty list-findings" && (r?.extra.findings ?? 0) > 0) a.memo.listedFindings = true;
            return !!(r?.extra?.got as string[] | undefined)?.some((t) => t.startsWith("CryptoCurrency"));
        },
        learned: "A crypto-mining instance and calls from a malicious IP. GuardDuty detects; you respond (stop the instance, rotate the keys), often automatically with EventBridge. Inspector finds vulnerabilities, Macie finds sensitive data in S3, Detective helps investigate.",
        quiz: { question: "Which service detects threats like crypto mining and stolen credentials from your logs?", options: ["Amazon GuardDuty", "Amazon Inspector", "AWS WAF"], answer: 0 },
        solve: ["aws guardduty create-detector --enable", { waitFor: (a) => a.guardduty.findings.length > 0 }, (a) => `aws guardduty list-findings --detector-id ${a.guardduty.detectorId}`, (a) => `aws guardduty get-findings --detector-id ${a.guardduty.detectorId} --finding-ids ${gdIds(a)[0]}`],
    },
    {
        id: "secround",
        world: 2,
        icon: "🧰",
        title: "Which security service?",
        story: "The exam asks you to match a problem to a service, and many have similar names. Answer 10 questions; you need 7 right.",
        goal: "Pass the round: 7 of 10 right.",
        hint: "Inspector: vulnerabilities. Macie: sensitive data in S3. Shield: DDoS. WAF: web attacks. Artifact: compliance reports. Security Hub: one dashboard. Detective: investigate. CloudHSM: dedicated key hardware.",
        round: { title: "Security services", pass: 7, ids: ["s-inspector", "s-macie", "s-shield", "s-waf", "s-artifact", "s-sechub", "s-detective", "s-hsm", "s-fwmgr", "s-config"] },
        check: roundDone("secround", 7),
        learned: "You can now tell the security services apart, which is a big part of the 30% Security and Compliance domain.",
        quiz: { question: "An auditor needs AWS's PCI DSS report. Where?", options: ["AWS Artifact", "AWS Security Hub", "Amazon Inspector"], answer: 0 },
        solve: [roundSolve("secround")],
    },
];

export const worldStart = (w: number) => missions.findIndex((m) => m.world === w);
