// Missions for AWS Captain. They run on the offline account in lib/aws-sim.

import { ACCOUNT_ID, isoTime, isPublicSubnet, launchInstance, type AwsAccount, type ExecResult, type Identity, type Instance } from "@/lib/aws-sim";
import type { SimMission, SimWorld } from "../components/sim";

export const WORLDS: readonly SimWorld[] = [
    { icon: "🌍", title: "Cloud & global infrastructure", summary: "Who you are in AWS, Regions and Availability Zones, choosing a Region, opt-in Regions, Local Zones and Wavelength, the six advantages of cloud computing." },
    { icon: "🪪", title: "Your account & IAM", summary: "The root user and MFA, an admin group, access keys and CLI profiles, least privilege, explicit deny, roles and temporary credentials." },
    { icon: "🛡", title: "Security & compliance", summary: "The shared responsibility model, CloudTrail, AWS Config and Block Public Access, KMS encryption, Secrets Manager, GuardDuty, and which security service does what." },
    { icon: "🖥", title: "Compute & pricing", summary: "AMIs and instance families, launching EC2 with user data, stop vs terminate and what you still pay for, Lambda, Spot Instances, and the EC2 pricing models." },
    { icon: "🌐", title: "Networking", summary: "The default VPC, your own VPC with public and private subnets, internet gateway and routes, security groups vs network ACLs, NAT gateway and Reachability Analyzer, connectivity services." },
    { icon: "⚖", title: "Scaling & availability", summary: "Application Load Balancer across two AZs, target groups and health checks, Auto Scaling groups that heal and scale with load, and surviving an AZ outage." },
    { icon: "🪣", title: "Storage", summary: "S3 Glacier restores, versioning and undoing a delete, lifecycle rules, EBS snapshots copied to another Region, EFS shared across AZs, and the storage service map." },
    { icon: "🗄", title: "Databases", summary: "Private subnets and security group references, RDS Multi-AZ with the password in Secrets Manager, failover, read replicas, DynamoDB, and picking the right database." },
    { icon: "🧩", title: "Integration, analytics & AI", summary: "SQS queues, SNS fan-out, EventBridge rules on EC2 events, Athena SQL on S3, Comprehend and Translate, and the analytics and AI services." },
    { icon: "🧭", title: "Management & governance", summary: "CloudWatch metrics, alarms and logs, infrastructure as code with CloudFormation, Systems Manager Run Command, AWS Organizations and service control policies." },
    { icon: "🏛", title: "Architecture & migration", summary: "CloudFront at the edge, AWS Backup plans, a Well-Architected review, the six pillars and the Cloud Adoption Framework, disaster recovery strategies, and the 7 Rs of migration." },
    { icon: "💰", title: "Billing, pricing & support", summary: "Cost Explorer and a forgotten Region, AWS Budgets with forecasts, cost allocation tags, the Price List API, support plans and Trusted Advisor." },
];

export const RANKS = [
    { from: 0, icon: "🐣", title: "Cloud Curious" },
    { from: 4, icon: "🌍", title: "Region Hopper" },
    { from: 7, icon: "🪪", title: "Key Keeper" },
    { from: 14, icon: "🛡", title: "Guardian" },
    { from: 22, icon: "🖥", title: "Instance Wrangler" },
    { from: 29, icon: "🌐", title: "Network Builder" },
    { from: 36, icon: "⚖", title: "Availability Architect" },
    { from: 44, icon: "🪣", title: "Storage Keeper" },
    { from: 50, icon: "🗄", title: "Data Steward" },
    { from: 56, icon: "🧩", title: "Service Integrator" },
    { from: 62, icon: "🧭", title: "Governor" },
    { from: 69, icon: "🏛", title: "Architect" },
    { from: 74, icon: "💰", title: "Cost Keeper" },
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
// ---------- Worlds 4-6 helpers ----------
const AL2023 = "ami-0d52744d6551d851e";
const WEB_SH = `#!/bin/bash
# User data: runs as root the first time the instance boots
dnf install -y nginx
systemctl enable --now nginx
`;
const b64 = (s: string) => (typeof btoa === "function" ? btoa(s) : Buffer.from(s).toString("base64"));
const RUN_WEB1 = `aws ec2 run-instances --image-id ${AL2023} --instance-type t3.micro --user-data file://web.sh --tag-specifications 'ResourceType=instance,Tags=[{Key=Name,Value=web-1}]'`;
const RUN_SPOT = `aws ec2 run-instances --image-id ${AL2023} --instance-type c7i.large --instance-market-options MarketType=spot --tag-specifications 'ResourceType=instance,Tags=[{Key=Name,Value=batch-1}]'`;
const APP_PY = `import json

def lambda_handler(event, context):
    # event is the JSON you send when invoking the function
    return {"statusCode": 200, "body": f"Hello, {event['name']}! From Lambda."}
`;
const LAMBDA_TRUST = `{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "Service": "lambda.amazonaws.com" },
      "Action": "sts:AssumeRole"
    }
  ]
}
`;
const CREATE_FN = `aws lambda create-function --function-name hello --runtime python3.13 --handler app.lambda_handler --role arn:aws:iam::${ACCOUNT_ID}:role/hello-lambda --zip-file fileb://function.zip`;
const INVOKE = `aws lambda invoke --function-name hello --cli-binary-format raw-in-base64-out --payload '{"name": "Captain"}' out.json`;
const CPU50_JSON = `{
  "TargetValue": 50.0,
  "PredefinedMetricSpecification": {
    "PredefinedMetricType": "ASGAverageCPUUtilization"
  }
}
`;
/** The newest instance with this Name tag (by default not terminated ones) */
const named = (a: AwsAccount, name: string, any = false): Instance | undefined => [...a.net.instances].reverse().find((i) => i.tags.Name === name && (any || i.state !== "terminated"));
const defaultVpc = (a: AwsAccount) => a.net.vpcs.find((v) => v.isDefault && v.region === "ap-northeast-1");
const shopVpc = (a: AwsAccount) => a.net.vpcs.find((v) => v.cidr === "10.0.0.0/16" && !v.isDefault);
const sub = (a: AwsAccount, name: string) => a.net.subnets.find((s) => s.tags.Name === name && s.vpcId === shopVpc(a)?.id);
const sgNamed = (a: AwsAccount, name: string) => a.net.sgs.find((g) => g.name === name && g.vpcId === shopVpc(a)?.id);
const publicRt = (a: AwsAccount) => a.net.routeTables.find((r) => r.tags.Name === "public-rt" && r.vpcId === shopVpc(a)?.id);
const privateRt = (a: AwsAccount) => a.net.routeTables.find((r) => r.tags.Name === "private-rt" && r.vpcId === shopVpc(a)?.id);
const publicNacl = (a: AwsAccount) => a.net.nacls.find((n) => n.subnets.includes(sub(a, "public-a")?.id ?? ""));
const isPublic = (a: AwsAccount, subnetId: string) => isPublicSubnet(a.net, subnetId);
const runIn = (a: AwsAccount, name: string, subnet: string, sg: string) => `aws ec2 run-instances --image-id ${AL2023} --instance-type t3.micro --subnet-id ${sub(a, subnet)?.id ?? "<subnet>"} --security-group-ids ${sgNamed(a, sg)?.id ?? "<sg>"} --user-data file://web.sh --tag-specifications 'ResourceType=instance,Tags=[{Key=Name,Value=${name}}]'`;
const lb = (a: AwsAccount) => a.net.lbs.find((l) => l.name === "shop-alb");
const tg = (a: AwsAccount) => a.net.tgs.find((t) => t.name === "web-tg");
const asg = (a: AwsAccount) => a.net.asgs.find((g) => g.name === "web-asg");
const asgRunning = (a: AwsAccount) => a.net.instances.filter((i) => i.asg === "web-asg" && i.state === "running");
const asgHealthy = (a: AwsAccount) => asgRunning(a).filter((i) => a.now - i.changedAt >= 6).length;
const ltJson = (a: AwsAccount) => `{
  "ImageId": "${AL2023}",
  "InstanceType": "t3.micro",
  "SecurityGroupIds": ["${sgNamed(a, "web-sg")?.id ?? "sg-REPLACE-WITH-web-sg"}"],
  "UserData": "${b64(WEB_SH)}",
  "TagSpecifications": [{ "ResourceType": "instance", "Tags": [{ "Key": "Name", "Value": "web-asg" }] }]
}
`;
const createAsg = (a: AwsAccount) => `aws autoscaling create-auto-scaling-group --auto-scaling-group-name web-asg --launch-template 'LaunchTemplateName=web-lt,Version=$Latest' --min-size 2 --max-size 6 --desired-capacity 2 --vpc-zone-identifier "${sub(a, "public-a")?.id},${sub(a, "public-b")?.id}" --target-group-arns ${tg(a)?.arn} --health-check-type ELB --health-check-grace-period 30`;

// ---------- Worlds 7-9 helpers ----------
const ARCHIVED = "archive/annual-report-2022.txt";
const LIFECYCLE_S3 = `{
  "Rules": [
    {
      "ID": "logs-to-cheaper-storage",
      "Status": "Enabled",
      "Filter": { "Prefix": "logs/" },
      "Transitions": [
        { "Days": 30, "StorageClass": "STANDARD_IA" },
        { "Days": 90, "StorageClass": "GLACIER" }
      ],
      "Expiration": { "Days": 365 },
      "NoncurrentVersionExpiration": { "NoncurrentDays": 30 }
    }
  ]
}
`;
const EC2_PATTERN = `{
  "source": ["aws.ec2"],
  "detail-type": ["EC2 Instance State-change Notification"],
  "detail": { "state": ["terminated"] }
}
`;
const PUT_ITEM = `aws dynamodb put-item --table-name Orders --item '{"orderId": {"S": "o-1001"}, "customer": {"S": "Tam"}, "total": {"N": "42"}, "items": {"N": "3"}}'`;
const ATHENA_QUERY = `aws athena start-query-execution --query-string "SELECT month, revenue FROM reports WHERE revenue > 130 ORDER BY revenue DESC" --result-configuration OutputLocation=s3://${BUCKET}/athena-results/`;
const asgVolume = (a: AwsAccount) => a.net.volumes.find((v) => v.state === "in-use" && a.net.instances.find((i) => i.id === v.attachedTo)?.asg)?.id;
const db = (a: AwsAccount) => a.svc.dbs.find((d) => d.id === "shop-db");
const createDb = (a: AwsAccount) => `aws rds create-db-instance --db-instance-identifier shop-db --engine postgres --db-instance-class db.t3.micro --allocated-storage 20 --master-username shopadmin --manage-master-user-password --multi-az --db-subnet-group-name shop-db-subnets --vpc-security-group-ids ${sgNamed(a, "db-sg")?.id} --no-publicly-accessible --backup-retention-period 7`;
const queue = (a: AwsAccount) => a.svc.queues.find((q) => q.name === "orders");
const topic = (a: AwsAccount) => a.svc.topics.find((t) => t.name === "order-events");

const customerKey = (a: AwsAccount) => [...a.kms].reverse().find((k) => k.manager === "CUSTOMER" && k.state === "Enabled");

// ---------- Worlds 10-12 helpers ----------
const TOKYO = "ap-northeast-1";
const OPS_TOPIC = `arn:aws:sns:${TOKYO}:${ACCOUNT_ID}:ops-alerts`;
const alarm = (a: AwsAccount) => a.mg.alarms.find((x) => x.name === "high-cpu");
const cpuStats = (a: AwsAccount) => `aws cloudwatch get-metric-statistics --namespace AWS/EC2 --metric-name CPUUtilization --dimensions Name=AutoScalingGroupName,Value=web-asg --statistics Average --period 60 --start-time ${isoTime(a.now - 600)} --end-time ${isoTime(a.now)}`;
const PUT_ALARM = `aws cloudwatch put-metric-alarm --alarm-name high-cpu --namespace AWS/EC2 --metric-name CPUUtilization --dimensions Name=AutoScalingGroupName,Value=web-asg --statistic Average --period 60 --evaluation-periods 2 --threshold 70 --comparison-operator GreaterThanThreshold --alarm-actions ${OPS_TOPIC}`;
const DESCRIBE_ALARM = "aws cloudwatch describe-alarms --alarm-names high-cpu --query 'MetricAlarms[].[AlarmName,StateValue,StateReason]' --output text";
const AUDIT_YAML = `AWSTemplateFormatVersion: "2010-09-09"
Description: Audit logs bucket and queue, the same in every Region

Parameters:
  Env:
    Type: String
    Default: prod
    AllowedValues: [prod, test]

Resources:
  AuditBucket:
    Type: AWS::S3::Bucket
    Properties:
      # Bucket names are global, so put the Region and account in it
      BucketName: !Sub "captain-audit-\${AWS::Region}-\${AWS::AccountId}"
      VersioningConfiguration:
        Status: Enabled
  AuditQueue:
    Type: AWS::SQS::Queue
    Properties:
      QueueName: !Sub "audit-\${Env}"
      VisibilityTimeout: 60

Outputs:
  BucketName:
    Description: Where the audit logs go
    Value: !Ref AuditBucket
`;
const stackIn = (a: AwsAccount, region: string) => a.mg.stacks.find((s) => s.name === "audit" && s.region === region && /^(CREATE|UPDATE)_COMPLETE$/.test(s.status));
const SEND_PATCH = `aws ssm send-command --document-name AWS-RunShellScript --targets Key=tag:aws:autoscaling:groupName,Values=web-asg --parameters 'commands=["dnf -y upgrade --security"]' --comment "OpenSSL fix"`;
const patchCmd = (a: AwsAccount) => [...a.mg.commands].reverse().find((x) => x.commands.some((c) => /upgrade|update/.test(c)));
const invocations = (id: string) => `aws ssm list-command-invocations --command-id ${id} --details --query 'CommandInvocations[].[InstanceId,Status,CommandPlugins[0].Output]' --output text`;
const sandbox = (a: AwsAccount) => a.mg.org?.accounts.find((x) => x.name === "sandbox");
const sandboxOu = (a: AwsAccount) => a.mg.org?.ous.find((u) => u.name === "Sandbox");
const ONLY_TOKYO = `{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "OnlyTokyo",
      "Effect": "Deny",
      "NotAction": ["iam:*", "organizations:*", "sts:*", "support:*", "budgets:*", "ce:*", "cloudfront:*", "route53:*"],
      "Resource": "*",
      "Condition": {
        "StringNotEquals": { "aws:RequestedRegion": "ap-northeast-1" }
      }
    }
  ]
}
`;
const dist = (a: AwsAccount) => a.mg.dists[a.mg.dists.length - 1];
const BACKUP_PLAN = `{
  "BackupPlanName": "shop-daily",
  "Rules": [
    {
      "RuleName": "daily-35-days",
      "TargetBackupVaultName": "shop-vault",
      "ScheduleExpression": "cron(0 18 * * ? *)",
      "StartWindowMinutes": 60,
      "Lifecycle": { "DeleteAfterDays": 35 }
    }
  ]
}
`;
const BACKUP_ROLE = `arn:aws:iam::${ACCOUNT_ID}:role/service-role/AWSBackupDefaultServiceRole`;
const BACKUP_SELECTION = `{
  "SelectionName": "shop-data",
  "IamRoleArn": "${BACKUP_ROLE}",
  "Resources": [
    "arn:aws:rds:ap-northeast-1:${ACCOUNT_ID}:db:shop-db",
    "arn:aws:elasticfilesystem:ap-northeast-1:${ACCOUNT_ID}:file-system/*"
  ]
}
`;
const START_BACKUP = `aws backup start-backup-job --backup-vault-name shop-vault --resource-arn arn:aws:rds:ap-northeast-1:${ACCOUNT_ID}:db:shop-db --iam-role-arn ${BACKUP_ROLE}`;
const workload = (a: AwsAccount) => a.mg.workloads.find((w) => w.name === "shop");
const CREATE_WORKLOAD = `aws wellarchitected create-workload --workload-name shop --description "Online shop" --environment PRODUCTION --aws-regions ap-northeast-1 --lenses wellarchitected --review-owner captain@example.com`;
/** What you honestly built in this course */
const REL_ANSWERS: [string, string[]][] = [
    ["rel-backup", ["rel_backup_identified", "rel_backup_automated", "rel_backup_secured"]],
    ["rel-fault-isolation", ["rel_fi_multiaz"]],
    ["rel-withstand", ["rel_wcf_monitor", "rel_wcf_failover", "rel_wcf_autoheal"]],
];
const answerCmd = (id: string, q: string, picks: string[]) => `aws wellarchitected update-answer --workload-id ${id} --lens-alias wellarchitected --question-id ${q} --selected-choices ${picks.join(" ")}`;
const LENS_REVIEW = (id: string) => `aws wellarchitected get-lens-review --workload-id ${id} --lens-alias wellarchitected --query 'LensReview.PillarReviewSummaries[].[PillarName,RiskCounts.HIGH,RiskCounts.MEDIUM,RiskCounts.NONE,RiskCounts.UNANSWERED]' --output table`;
const ceBy = (key: string) => `aws ce get-cost-and-usage --time-period Start=2025-01-01,End=2025-03-01 --granularity MONTHLY --metrics UnblendedCost --group-by Type=DIMENSION,Key=${key} --query 'ResultsByTime[].[TimePeriod.Start,Groups[].[Keys[0],Metrics.UnblendedCost.Amount]]' --output text`;
const loadTest = (a: AwsAccount) => a.net.instances.filter((i) => i.region === "us-east-1" && i.tags.Name === "load-test");
/** Last months' bills: a normal month, then one with a forgotten load test in N. Virginia */
function seedBill(a: AwsAccount) {
    if (a.mg.bill.length) return;
    const base: [string, number][] = [["Amazon Elastic Compute Cloud - Compute", 61.2], ["EC2 - Other", 48.9], ["Amazon Elastic Load Balancing", 19.1], ["Amazon Relational Database Service", 92.4], ["Amazon Simple Storage Service", 3.1], ["Amazon Elastic File System", 1.6], ["AmazonCloudWatch", 2.3]];
    const add = (month: string, share: number) => {
        for (const [service, usd] of base) a.mg.bill.push({ month, service, region: TOKYO, usd: +(usd * share).toFixed(4), team: "shop" });
    };
    add("2025-01", 1);
    add("2025-02", 28 / 31);
    add("2025-03", 12.4 / 31);
    // Three m7i.large in us-east-1 since 2 February: $0.1008 an hour each
    a.mg.bill.push({ month: "2025-02", service: "Amazon Elastic Compute Cloud - Compute", region: "us-east-1", usd: 3 * 0.1008 * 24 * 27, team: "data" }, { month: "2025-02", service: "EC2 - Other", region: "us-east-1", usd: 1.85, team: "data" });
    a.mg.bill.push({ month: "2025-03", service: "Amazon Elastic Compute Cloud - Compute", region: "us-east-1", usd: 3 * 0.1008 * 24 * 12.4, team: "data" }, { month: "2025-03", service: "EC2 - Other", region: "us-east-1", usd: 0.85, team: "data" });
}
const BUDGET_JSON = `{
  "BudgetName": "monthly-cost",
  "BudgetLimit": { "Amount": "300", "Unit": "USD" },
  "TimeUnit": "MONTHLY",
  "BudgetType": "COST"
}
`;
const NOTIFY_JSON = `[
  {
    "Notification": { "NotificationType": "ACTUAL", "ComparisonOperator": "GREATER_THAN", "Threshold": 80, "ThresholdType": "PERCENTAGE" },
    "Subscribers": [{ "SubscriptionType": "EMAIL", "Address": "captain@example.com" }]
  },
  {
    "Notification": { "NotificationType": "FORECASTED", "ComparisonOperator": "GREATER_THAN", "Threshold": 100, "ThresholdType": "PERCENTAGE" },
    "Subscribers": [{ "SubscriptionType": "EMAIL", "Address": "captain@example.com" }]
  }
]
`;
const CREATE_BUDGET = `aws budgets create-budget --account-id ${ACCOUNT_ID} --budget file://budget.json --notifications-with-subscribers file://notifications.json`;
const DESCRIBE_BUDGETS = `aws budgets describe-budgets --account-id ${ACCOUNT_ID} --query 'Budgets[].[BudgetName,BudgetLimit.Amount,CalculatedSpend.ActualSpend.Amount,CalculatedSpend.ForecastedSpend.Amount]' --output table`;
const CE_TEAM = "aws ce get-cost-and-usage --time-period Start=2025-03-01,End=2025-04-01 --granularity MONTHLY --metrics UnblendedCost --group-by Type=TAG,Key=Team --query 'ResultsByTime[].Groups[].[Keys[0],Metrics.UnblendedCost.Amount]' --output table";
const priceCmd = (region: string) => `aws pricing get-products --region us-east-1 --service-code AmazonEC2 --filters Type=TERM_MATCH,Field=instanceType,Value=t3.micro Type=TERM_MATCH,Field=regionCode,Value=${region} Type=TERM_MATCH,Field=operatingSystem,Value=Linux --max-results 1`;
const TA_CHECKS = "aws support describe-trusted-advisor-checks --language en --region us-east-1 --query 'checks[].[id,category,name]' --output text";
const TA_RESULT = "aws support describe-trusted-advisor-check-result --check-id Qch7DwouX1 --language en --region us-east-1";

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

    // ================= World 4: Compute & pricing =================
    {
        id: "amis",
        world: 3,
        icon: "💿",
        title: "AMIs and instance types",
        story:
            "An EC2 instance is a virtual server, launched from an AMI (Amazon Machine Image: the operating system and software) on an instance type (how many vCPUs, how much memory). Find Amazon Linux 2023, then compare a few instance families.",
        goal: "List Amazon's Amazon Linux 2023 AMIs, then describe the t3.micro, c7i.large and r7i.large instance types.",
        hint: (a) => (a.memo.sawAmis ? "aws ec2 describe-instance-types --instance-types t3.micro c7i.large r7i.large --query 'InstanceTypes[].[InstanceType,Family,VCpuInfo.DefaultVCpus,MemoryInfo.SizeInMiB]' --output text" : "aws ec2 describe-images --owners amazon --filters 'Name=name,Values=al2023-ami-*' --query 'Images[].[ImageId,Name,Architecture]' --output text"),
        check: (a, r) => {
            if (verb(r) === "ec2 describe-images" && r?.ok) a.memo.sawAmis = true;
            return !!a.memo.sawAmis && verb(r) === "ec2 describe-instance-types" && !!r?.ok;
        },
        learned: "Two AL2023 AMIs: x86_64 and arm64 (for Graviton). The letter is the family: t burstable, m general purpose, c compute, r memory, i storage, p/g accelerated (GPU). The number is the generation, g means Graviton.",
        quiz: { question: "A CPU-heavy video encoding job fits which family best?", options: ["Compute optimized (c)", "Memory optimized (r)", "Storage optimized (i)"], answer: 0 },
        solve: ["aws ec2 describe-images --owners amazon --filters 'Name=name,Values=al2023-ami-*' --query 'Images[].[ImageId,Name,Architecture]' --output text", "aws ec2 describe-instance-types --instance-types t3.micro c7i.large r7i.large --query 'InstanceTypes[].[InstanceType,Family,VCpuInfo.DefaultVCpus,MemoryInfo.SizeInMiB]' --output text"],
    },
    {
        id: "launch",
        world: 3,
        icon: "🚀",
        title: "Launch an instance",
        story: "Launch a t3.micro from Amazon Linux 2023 in your default VPC. web.sh (in Files) is user data: a script that runs at first boot and installs a web server. Tag it Name=web-1. It takes a few seconds to go from pending to running.",
        goal: "Run an instance with web.sh as user data, tag it web-1, and see it running with describe-instances.",
        files: { "web.sh": WEB_SH },
        hint: (a) => (named(a, "web-1") ? "aws ec2 describe-instances --query 'Reservations[].Instances[].[InstanceId,State.Name,PublicIpAddress,Placement.AvailabilityZone]' --output text" : RUN_WEB1),
        check: (a, r) => verb(r) === "ec2 describe-instances" && !!(r?.extra.instances as { id: string; state: string }[] | undefined)?.some((i) => i.id === named(a, "web-1")?.id && i.state === "running"),
        learned: "You pay for running instances per second (minimum a minute) for Linux. The instance got a private IP in the default VPC and, since the default subnets are public, a public IP too. You'll open it to the web in World 5.",
        quiz: { question: "What does EC2 user data do?", options: ["Runs a script when the instance first boots", "Stores the instance's logs", "Sets its price"], answer: 0 },
        solve: [RUN_WEB1, { waitFor: (a) => named(a, "web-1")?.state === "running" }, "aws ec2 describe-instances --query 'Reservations[].Instances[].[InstanceId,State.Name,PublicIpAddress,Placement.AvailabilityZone]' --output text"],
    },
    {
        id: "stopstart",
        world: 3,
        icon: "⏸",
        title: "Stop, start, and what you pay for",
        story: "Stop web-1 for the night. A stopped instance has no compute charges, but its EBS volume (the disk) is still there, and still billed. Check the volume, then start the instance again and compare its public IP.",
        goal: "Stop web-1, look at its EBS volume, start it again, and see it running.",
        hint: (a) => {
            const i = named(a, "web-1");
            if (!i) return RUN_WEB1;
            if (!a.memo.web1Stopped) return i.state === "stopping" ? "aws ec2 describe-instances --query 'Reservations[].Instances[].[InstanceId,State.Name]' --output text" : `aws ec2 stop-instances --instance-ids ${i.id}`;
            if (!a.memo.sawVolume) return "aws ec2 describe-volumes --query 'Volumes[].[VolumeId,Size,State,Attachments[0].InstanceId]' --output text";
            if (i.state === "stopped") return `aws ec2 start-instances --instance-ids ${i.id}`;
            return "aws ec2 describe-instances --query 'Reservations[].Instances[].[InstanceId,State.Name,PublicIpAddress]' --output text";
        },
        check: (a, r) => {
            const i = named(a, "web-1");
            if (i?.state === "stopped") {
                a.memo.web1Stopped = true;
                a.memo.web1OldIp = a.memo.web1OldIp ?? a.memo.web1Ip;
            }
            if (i?.publicIp && i.state === "running" && !a.memo.web1Stopped) a.memo.web1Ip = i.publicIp;
            if (a.memo.web1Stopped && verb(r) === "ec2 describe-volumes") a.memo.sawVolume = true;
            return !!a.memo.web1Stopped && !!a.memo.sawVolume && verb(r) === "ec2 describe-instances" && i?.state === "running";
        },
        learned: "The 8 GiB volume stayed attached while stopped, so storage was still billed. The public IP changed after the restart: public IPs are released when you stop. Need a fixed address? Allocate an Elastic IP.",
        quiz: { question: "While an EC2 instance is stopped, you still pay for…", options: ["Its EBS volumes", "Its compute hours", "Nothing"], answer: 0 },
        solve: [(a) => `aws ec2 stop-instances --instance-ids ${named(a, "web-1")!.id}`, { waitFor: (a) => named(a, "web-1")?.state === "stopped" }, "aws ec2 describe-volumes --query 'Volumes[].[VolumeId,Size,State,Attachments[0].InstanceId]' --output text", (a) => `aws ec2 start-instances --instance-ids ${named(a, "web-1")!.id}`, { waitFor: (a) => named(a, "web-1")?.state === "running" }, "aws ec2 describe-instances --query 'Reservations[].Instances[].[InstanceId,State.Name,PublicIpAddress]' --output text"],
    },
    {
        id: "terminate",
        world: 3,
        icon: "🗑",
        title: "Terminate",
        story: "Terminating deletes the instance for good. By default its root volume is deleted with it (DeleteOnTermination). Terminate web-1 and check that nothing is left to pay for.",
        goal: "Terminate web-1, wait until it's terminated, and check that its volume is gone.",
        hint: (a) => {
            const i = named(a, "web-1", true);
            if (i && i.state !== "terminated" && i.state !== "shutting-down") return `aws ec2 terminate-instances --instance-ids ${i.id}`;
            if (i?.state === "shutting-down") return "aws ec2 describe-instances --query 'Reservations[].Instances[].[InstanceId,State.Name]' --output text";
            return "aws ec2 describe-volumes --query 'Volumes[].[VolumeId,State]' --output text";
        },
        check: (a, r) => {
            const i = named(a, "web-1", true);
            return i?.state === "terminated" && verb(r) === "ec2 describe-volumes" && !a.net.volumes.some((v) => v.attachedTo === i.id && v.state !== "deleted");
        },
        learned: "Terminated: no more compute or storage charges for it, and it stays visible for about an hour in describe-instances. Stop is a pause, terminate is delete. Turn on termination protection for instances you never want deleted by mistake.",
        quiz: { question: "By default, what happens to an instance's root EBS volume when you terminate it?", options: ["It's deleted", "It's kept and still billed", "It's moved to S3"], answer: 0 },
        solve: [(a) => `aws ec2 terminate-instances --instance-ids ${named(a, "web-1")!.id}`, { waitFor: (a) => named(a, "web-1", true)?.state === "terminated" }, "aws ec2 describe-volumes --query 'Volumes[].[VolumeId,State]' --output text"],
    },
    {
        id: "lambda",
        world: 3,
        icon: "λ",
        title: "Serverless with Lambda",
        story:
            "AWS Lambda runs a function when something happens (an API call, a file upload, a schedule), with no servers to manage, and you pay per request and per millisecond. app.py (in Files) is a Python function. Lambda needs a role it can assume (lambda-trust.json) to write logs.",
        goal: "Create the role, zip app.py, create the function hello, invoke it with {\"name\": \"Captain\"}, and read out.json.",
        files: { "app.py": APP_PY, "lambda-trust.json": LAMBDA_TRUST },
        hint: (a) => {
            const role = a.role("hello-lambda");
            if (!role) return "aws iam create-role --role-name hello-lambda --assume-role-policy-document file://lambda-trust.json";
            if (!role.attached.length) return "aws iam attach-role-policy --role-name hello-lambda --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole";
            if (!a.files["function.zip"]) return "zip function.zip app.py";
            if (!a.net.fns.some((f) => f.name === "hello")) return CREATE_FN;
            if (!(a.files["out.json"] ?? "").includes("Captain")) return INVOKE;
            return "cat out.json";
        },
        check: (a, r) => r?.tool === "cat" && r.extra.file === "out.json" && (a.files["out.json"] ?? "").includes("Hello, Captain"),
        learned: "Lambda pulled your code, ran lambda_handler with the event, and you paid for a few milliseconds. The free tier includes 1 million requests a month. Limits to remember: at most 15 minutes per run, and up to 10 GB of memory.",
        quiz: { question: "How long can one Lambda invocation run at most?", options: ["15 minutes", "1 hour", "Unlimited"], answer: 0 },
        solve: ["aws iam create-role --role-name hello-lambda --assume-role-policy-document file://lambda-trust.json", "aws iam attach-role-policy --role-name hello-lambda --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole", "zip function.zip app.py", CREATE_FN, INVOKE, "cat out.json"],
    },
    {
        id: "spot",
        world: 3,
        icon: "🎰",
        title: "Spot Instances",
        story:
            "Spot Instances use EC2's spare capacity at a big discount, but EC2 can take them back with a two-minute warning when it needs the capacity. Compare the Spot price for c7i.large with On-Demand (about $0.112/hour), then launch one as Spot and watch what happens.",
        goal: "Check the Spot price, launch a c7i.large Spot Instance tagged batch-1, and find out why it stopped.",
        hint: (a) => {
            if (!a.memo.sawSpotPrice) return "aws ec2 describe-spot-price-history --instance-types c7i.large --query 'SpotPriceHistory[].[AvailabilityZone,SpotPrice]' --output text";
            const i = named(a, "batch-1", true);
            if (!i) return RUN_SPOT;
            return "aws ec2 describe-instances --filters Name=tag:Name,Values=batch-1 --query 'Reservations[].Instances[].[InstanceId,State.Name,StateReason.Code]' --output text";
        },
        check: (a, r) => {
            if (verb(r) === "ec2 describe-spot-price-history") a.memo.sawSpotPrice = true;
            return !!a.memo.sawSpotPrice && !!(r?.extra?.instances as { id: string; reason?: string }[] | undefined)?.some((i) => i.id === named(a, "batch-1", true)?.id && i.reason === "Server.SpotInstanceTermination");
        },
        learned: "About 68% cheaper, then Server.SpotInstanceTermination: EC2 needed the capacity back. Use Spot for work that can stop and restart (batch jobs, CI, rendering, stateless web servers in a mixed group), never for something that must not be interrupted.",
        quiz: { question: "Spot Instances are a good fit for…", options: ["Fault-tolerant work that can be interrupted", "A database that must never stop", "Long-term licences on dedicated servers"], answer: 0 },
        solve: ["aws ec2 describe-spot-price-history --instance-types c7i.large --query 'SpotPriceHistory[].[AvailabilityZone,SpotPrice]' --output text", RUN_SPOT, { waitFor: (a) => named(a, "batch-1", true)?.state === "terminated" }, "aws ec2 describe-instances --filters Name=tag:Name,Values=batch-1 --query 'Reservations[].Instances[].[InstanceId,State.Name,StateReason.Code]' --output text"],
    },
    {
        id: "pricing",
        world: 3,
        icon: "💲",
        title: "Pricing models, exam style",
        story: "EC2 pricing options and the other compute services are exam favourites. Answer 10 questions; you need 7 right.",
        goal: "Pass the round: 7 of 10 right.",
        hint: "On-Demand: no commitment. Savings Plans / Reserved: 1 or 3 years, up to ~72% off. Spot: up to 90% off, can be interrupted. Dedicated Hosts: your own physical server (licences). Capacity Reservations: guaranteed capacity in an AZ.",
        round: { title: "Compute & pricing", pass: 7, ids: ["b-ondemand", "b-ri", "b-sp", "b-spot", "b-dedhost", "b-capres", "b-lambdaprice", "t-beanstalk", "t-lightsail", "t-fargate"] },
        check: roundDone("pricing", 7),
        learned: "Match the pricing model to the workload: steady → Savings Plans or Reserved, unpredictable → On-Demand, interruptible → Spot, licences or compliance → Dedicated Hosts.",
        quiz: { question: "Which gives a discount for committing to a $/hour spend across EC2, Fargate and Lambda?", options: ["Compute Savings Plans", "Spot Instances", "Dedicated Hosts"], answer: 0 },
        solve: [roundSolve("pricing")],
    },

    // ================= World 5: Networking =================
    {
        id: "defaultvpc",
        world: 4,
        icon: "🏘",
        title: "The default VPC",
        story: "A VPC (Virtual Private Cloud) is your own private network in a Region. Every Region comes with a default VPC (172.31.0.0/16) with one public subnet per Availability Zone, which is where web-1 ran. Look at it.",
        goal: "Describe your VPCs, then the subnets of the default VPC.",
        hint: (a) => (a.memo.sawVpcs ? `aws ec2 describe-subnets --filters Name=vpc-id,Values=${defaultVpc(a)?.id} --query 'Subnets[].[SubnetId,AvailabilityZone,CidrBlock,MapPublicIpOnLaunch]' --output text` : "aws ec2 describe-vpcs --query 'Vpcs[].[VpcId,CidrBlock,IsDefault]' --output text"),
        check: (a, r) => {
            if (verb(r) === "ec2 describe-vpcs") a.memo.sawVpcs = true;
            return !!a.memo.sawVpcs && verb(r) === "ec2 describe-subnets" && !!r?.ok;
        },
        learned: "One subnet per AZ, each a /20 slice of 172.31.0.0/16, all giving instances public IPs. Handy for experiments; for real workloads you design your own VPC with public and private subnets.",
        quiz: { question: "A subnet lives in…", options: ["One Availability Zone", "Every AZ of the Region", "One edge location"], answer: 0 },
        solve: ["aws ec2 describe-vpcs --query 'Vpcs[].[VpcId,CidrBlock,IsDefault]' --output text", (a) => `aws ec2 describe-subnets --filters Name=vpc-id,Values=${defaultVpc(a)!.id} --query 'Subnets[].[SubnetId,AvailabilityZone,CidrBlock,MapPublicIpOnLaunch]' --output text`],
    },
    {
        id: "myvpc",
        world: 4,
        icon: "🏗",
        title: "Your own VPC",
        story: "Build the shop's network: a VPC with 10.0.0.0/16, a public subnet 10.0.1.0/24 for things the internet reaches (web servers, load balancers), and a private subnet 10.0.2.0/24 for things it mustn't (application servers, databases). Both in ap-northeast-1a.",
        goal: "Create the VPC shop-vpc, the subnet public-a and the subnet private-a.",
        hint: (a) => {
            const v = shopVpc(a);
            if (!v) return "aws ec2 create-vpc --cidr-block 10.0.0.0/16 --tag-specifications 'ResourceType=vpc,Tags=[{Key=Name,Value=shop-vpc}]'";
            if (!sub(a, "public-a")) return `aws ec2 create-subnet --vpc-id ${v.id} --cidr-block 10.0.1.0/24 --availability-zone ap-northeast-1a --tag-specifications 'ResourceType=subnet,Tags=[{Key=Name,Value=public-a}]'`;
            return `aws ec2 create-subnet --vpc-id ${v.id} --cidr-block 10.0.2.0/24 --availability-zone ap-northeast-1a --tag-specifications 'ResourceType=subnet,Tags=[{Key=Name,Value=private-a}]'`;
        },
        check: (a) => !!shopVpc(a) && !!sub(a, "public-a") && !!sub(a, "private-a"),
        learned: "Both subnets are private for now: \"public\" isn't a setting, it's a route. A new VPC gets a main route table (only the local route), a default network ACL (allows all) and a default security group.",
        quiz: { question: "What does a /24 subnet give you?", options: ["256 addresses (251 usable: AWS reserves 5)", "24 addresses", "65,536 addresses"], answer: 0 },
        solve: ["aws ec2 create-vpc --cidr-block 10.0.0.0/16 --tag-specifications 'ResourceType=vpc,Tags=[{Key=Name,Value=shop-vpc}]'", (a) => `aws ec2 create-subnet --vpc-id ${shopVpc(a)!.id} --cidr-block 10.0.1.0/24 --availability-zone ap-northeast-1a --tag-specifications 'ResourceType=subnet,Tags=[{Key=Name,Value=public-a}]'`, (a) => `aws ec2 create-subnet --vpc-id ${shopVpc(a)!.id} --cidr-block 10.0.2.0/24 --availability-zone ap-northeast-1a --tag-specifications 'ResourceType=subnet,Tags=[{Key=Name,Value=private-a}]'`],
    },
    {
        id: "igw",
        world: 4,
        icon: "🚪",
        title: "A door to the internet",
        story: "A subnet is public when its route table sends internet traffic (0.0.0.0/0) to an internet gateway. Create the gateway, attach it to shop-vpc, make a route table with that route, associate it with public-a, and let public-a give instances public IPs.",
        goal: "Make public-a a public subnet.",
        hint: (a) => {
            const v = shopVpc(a)!;
            const g = a.net.igws.find((x) => x.vpcId === v.id) ?? a.net.igws.find((x) => !x.vpcId);
            if (!g) return "aws ec2 create-internet-gateway";
            if (!g.vpcId) return `aws ec2 attach-internet-gateway --internet-gateway-id ${g.id} --vpc-id ${v.id}`;
            const rt = publicRt(a);
            if (!rt) return `aws ec2 create-route-table --vpc-id ${v.id} --tag-specifications 'ResourceType=route-table,Tags=[{Key=Name,Value=public-rt}]'`;
            if (!rt.routes.some((r) => r.dest === "0.0.0.0/0")) return `aws ec2 create-route --route-table-id ${rt.id} --destination-cidr-block 0.0.0.0/0 --gateway-id ${g.id}`;
            if (!rt.subnets.includes(sub(a, "public-a")!.id)) return `aws ec2 associate-route-table --route-table-id ${rt.id} --subnet-id ${sub(a, "public-a")!.id}`;
            return `aws ec2 modify-subnet-attribute --subnet-id ${sub(a, "public-a")!.id} --map-public-ip-on-launch`;
        },
        check: (a) => !!sub(a, "public-a") && isPublic(a, sub(a, "public-a")!.id) && sub(a, "public-a")!.mapPublicIp && !isPublic(a, sub(a, "private-a")!.id),
        learned: "public-a now routes 0.0.0.0/0 to the internet gateway; private-a still uses the main route table with only the local route. An internet gateway is free, scales by itself and is highly available.",
        quiz: { question: "What makes a subnet public?", options: ["A route to an internet gateway in its route table", "Its name", "A NAT gateway inside it"], answer: 0 },
        solve: [
            "aws ec2 create-internet-gateway",
            (a) => `aws ec2 attach-internet-gateway --internet-gateway-id ${a.net.igws.find((x) => !x.vpcId)!.id} --vpc-id ${shopVpc(a)!.id}`,
            (a) => `aws ec2 create-route-table --vpc-id ${shopVpc(a)!.id} --tag-specifications 'ResourceType=route-table,Tags=[{Key=Name,Value=public-rt}]'`,
            (a) => `aws ec2 create-route --route-table-id ${publicRt(a)!.id} --destination-cidr-block 0.0.0.0/0 --gateway-id ${a.net.igws.find((x) => x.vpcId === shopVpc(a)!.id)!.id}`,
            (a) => `aws ec2 associate-route-table --route-table-id ${publicRt(a)!.id} --subnet-id ${sub(a, "public-a")!.id}`,
            (a) => `aws ec2 modify-subnet-attribute --subnet-id ${sub(a, "public-a")!.id} --map-public-ip-on-launch`,
        ],
    },
    {
        id: "sg",
        world: 4,
        icon: "🧱",
        title: "Security groups",
        story:
            "A security group is a stateful firewall around each instance: it only has allow rules, and replies to allowed traffic are allowed automatically. A new one allows no inbound traffic. Launch web-2 in public-a with a new web-sg, try it from your laptop, then open port 80.",
        goal: "Create web-sg, launch web-2 in public-a with it, see curl time out, allow TCP 80 from anywhere, and load the page.",
        hint: (a) => {
            const sg = sgNamed(a, "web-sg");
            if (!sg) return `aws ec2 create-security-group --group-name web-sg --description "Web servers" --vpc-id ${shopVpc(a)!.id}`;
            const i = named(a, "web-2");
            if (!i) return runIn(a, "web-2", "public-a", "web-sg");
            if (i.state !== "running") return "aws ec2 describe-instances --filters Name=tag:Name,Values=web-2 --query 'Reservations[].Instances[].[State.Name,PublicIpAddress]' --output text";
            if (!a.memo.web2Timeout && !sg.ingress.length) return `curl http://${i.publicIp}`;
            if (!sg.ingress.some((r) => r.from <= 80 && r.to >= 80)) return `aws ec2 authorize-security-group-ingress --group-id ${sg.id} --protocol tcp --port 80 --cidr 0.0.0.0/0`;
            return `curl http://${i.publicIp}`;
        },
        check: (a, r) => {
            const i = named(a, "web-2");
            if (r?.tool === "curl" && !r.ok && i && r.extra.http?.host === i.publicIp) a.memo.web2Timeout = true;
            return !!a.memo.web2Timeout && r?.tool === "curl" && r.ok && r.extra.http?.served === i?.id;
        },
        learned: "A timeout (not \"connection refused\"): security groups silently drop packets they don't allow. One rule later the page loads. Security groups apply to instances, allow only, and are stateful. For SSH, allow port 22 from your own IP only, or use Session Manager.",
        quiz: { question: "Can a security group have deny rules?", options: ["No, only allow rules", "Yes", "Only for outbound traffic"], answer: 0 },
        solve: [
            (a) => `aws ec2 create-security-group --group-name web-sg --description "Web servers" --vpc-id ${shopVpc(a)!.id}`,
            (a) => runIn(a, "web-2", "public-a", "web-sg"),
            { waitFor: (a) => named(a, "web-2")?.state === "running" },
            (a) => `curl http://${named(a, "web-2")!.publicIp}`,
            (a) => `aws ec2 authorize-security-group-ingress --group-id ${sgNamed(a, "web-sg")!.id} --protocol tcp --port 80 --cidr 0.0.0.0/0`,
            (a) => `curl http://${named(a, "web-2")!.publicIp}`,
        ],
    },
    {
        id: "nacl",
        world: 4,
        icon: "🚧",
        title: "Network ACLs",
        story:
            "The security team added a network ACL to public-a, and the shop is down again, even though web-sg allows port 80. NACLs are a second firewall, at the subnet level: stateless, with numbered allow and deny rules checked lowest number first. Find the rule and remove it.",
        goal: "See the page time out, find the deny rule in the subnet's network ACL, delete it, and load the page again.",
        setup: (a) => {
            const s = sub(a, "public-a");
            if (!s || a.net.nacls.some((n) => n.subnets.includes(s.id))) return;
            for (const n of a.net.nacls) n.subnets = n.subnets.filter((x) => x !== s.id);
            a.net.nacls.push({ id: `acl-0${a.hex(16)}`, vpcId: s.vpcId, region: s.region, isDefault: false, subnets: [s.id], entries: [{ num: 90, egress: false, action: "deny", proto: "tcp", from: 80, to: 80, cidr: "0.0.0.0/0" }, { num: 100, egress: false, action: "allow", proto: "-1", from: 0, to: 65535, cidr: "0.0.0.0/0" }, { num: 100, egress: true, action: "allow", proto: "-1", from: 0, to: 65535, cidr: "0.0.0.0/0" }] });
        },
        hint: (a) => {
            const i = named(a, "web-2")!;
            const n = publicNacl(a);
            if (!a.memo.naclTimeout) return `curl http://${i.publicIp}`;
            if (n?.entries.some((e) => e.num === 90 && !e.egress)) return a.memo.sawNacl ? `aws ec2 delete-network-acl-entry --network-acl-id ${n.id} --rule-number 90 --ingress` : `aws ec2 describe-network-acls --filters Name=association.subnet-id,Values=${sub(a, "public-a")!.id}`;
            return `curl http://${i.publicIp}`;
        },
        check: (a, r) => {
            if (r?.tool === "curl" && !r.ok && publicNacl(a)?.entries.some((e) => e.num === 90)) a.memo.naclTimeout = true;
            if (verb(r) === "ec2 describe-network-acls") a.memo.sawNacl = true;
            return !!a.memo.naclTimeout && r?.tool === "curl" && r.ok && r.extra.http?.served === named(a, "web-2")?.id;
        },
        learned: "Rule 90 (deny TCP 80) came before rule 100 (allow all), so it won. NACLs are stateless: if you restrict them, allow the replies too (outbound TCP 1024-65535). Most teams leave NACLs open and do their filtering with security groups.",
        quiz: { question: "Network ACLs are…", options: ["Stateless and applied to subnets", "Stateful and applied to instances", "Only for IPv6"], answer: 0 },
        solve: [(a) => `curl http://${named(a, "web-2")!.publicIp}`, (a) => `aws ec2 describe-network-acls --filters Name=association.subnet-id,Values=${sub(a, "public-a")!.id}`, (a) => `aws ec2 delete-network-acl-entry --network-acl-id ${publicNacl(a)!.id} --rule-number 90 --ingress`, (a) => `curl http://${named(a, "web-2")!.publicIp}`],
    },
    {
        id: "nat",
        world: 4,
        icon: "↗",
        title: "Private, but online",
        story:
            "The app server app-1 runs in private-a with no public IP: the internet can't reach it, good. But it can't download updates either. A NAT gateway, placed in a public subnet, lets private instances connect out without being reachable. Prove it with Reachability Analyzer, before and after.",
        goal: "Analyze app-1 → the internet gateway on 443 (no path), add a NAT gateway and a private route table, and analyze again (path found).",
        setup: (a) => {
            if (named(a, "app-1") || !sub(a, "private-a")) return;
            const s = sub(a, "private-a")!;
            const sg = a.net.sgs.find((g) => g.vpcId === s.vpcId && g.name === "default")!;
            const r = launchInstance(a, { region: s.region, type: "t3.small", ami: AL2023, subnetId: s.id, sgIds: [sg.id], tags: { Name: "app-1" } });
            if (!("code" in r)) r.state = "running";
        },
        hint: (a) => {
            const app = named(a, "app-1")!;
            const igw = a.net.igws.find((g) => g.vpcId === shopVpc(a)!.id)!;
            const path = a.net.insightPaths.find((p) => p.source === app.id && p.destination === igw.id);
            if (!path) return `aws ec2 create-network-insights-path --source ${app.id} --destination ${igw.id} --protocol tcp --destination-port 443`;
            const runs = a.net.analyses.filter((x) => x.pathId === path.id);
            if (!runs.length) return `aws ec2 start-network-insights-analysis --network-insights-path-id ${path.id}`;
            if (!a.memo.sawNoPath) return `aws ec2 describe-network-insights-analyses --network-insights-analysis-ids ${runs[runs.length - 1].id}`;
            const eip = a.net.eips.find((e) => !e.associated);
            const nat = a.net.nats.find((n) => n.vpcId === shopVpc(a)!.id && n.state !== "deleted");
            if (!nat && !eip) return "aws ec2 allocate-address --domain vpc";
            if (!nat) return `aws ec2 create-nat-gateway --subnet-id ${sub(a, "public-a")!.id} --allocation-id ${eip!.allocationId}`;
            if (nat.state !== "available") return "aws ec2 describe-nat-gateways --query 'NatGateways[].[NatGatewayId,State]' --output text";
            const prt = privateRt(a);
            if (!prt) return `aws ec2 create-route-table --vpc-id ${shopVpc(a)!.id} --tag-specifications 'ResourceType=route-table,Tags=[{Key=Name,Value=private-rt}]'`;
            if (!prt.routes.some((r) => r.dest === "0.0.0.0/0")) return `aws ec2 create-route --route-table-id ${prt.id} --destination-cidr-block 0.0.0.0/0 --nat-gateway-id ${nat.id}`;
            if (!prt.subnets.includes(sub(a, "private-a")!.id)) return `aws ec2 associate-route-table --route-table-id ${prt.id} --subnet-id ${sub(a, "private-a")!.id}`;
            const last = runs[runs.length - 1];
            if (last.started < (a.memo.natRouteAt ?? Infinity) || !last.result) return last.result && last.started >= (a.memo.natRouteAt ?? 0) ? `aws ec2 describe-network-insights-analyses --network-insights-analysis-ids ${last.id}` : `aws ec2 start-network-insights-analysis --network-insights-path-id ${path.id}`;
            return `aws ec2 describe-network-insights-analyses --network-insights-analysis-ids ${last.id}`;
        },
        check: (a, r) => {
            const res = r?.extra?.analyses as { found?: boolean; done: boolean; path?: { source: string; destination: string } }[] | undefined;
            const app = named(a, "app-1");
            const prt = privateRt(a);
            if (prt?.subnets.includes(sub(a, "private-a")?.id ?? "") && prt.routes.some((x) => x.dest === "0.0.0.0/0") && a.memo.natRouteAt === undefined) a.memo.natRouteAt = a.now;
            const mine = res?.filter((x) => x.done && x.path?.source === app?.id && x.path?.destination.startsWith("igw-"));
            if (mine?.some((x) => x.found === false)) a.memo.sawNoPath = true;
            return !!a.memo.sawNoPath && !!mine?.some((x) => x.found === true);
        },
        learned: "First NO_ROUTE_TO_DESTINATION, then a path through the NAT gateway and the internet gateway. NAT gateways cost money per hour and per GB (look at the cost meter); for AWS services like S3, a VPC endpoint is free (gateway endpoints) and keeps traffic private.",
        quiz: { question: "Where does a NAT gateway go?", options: ["In a public subnet", "In the private subnet it serves", "Outside the VPC"], answer: 0 },
        solve: [
            (a) => `aws ec2 create-network-insights-path --source ${named(a, "app-1")!.id} --destination ${a.net.igws.find((g) => g.vpcId === shopVpc(a)!.id)!.id} --protocol tcp --destination-port 443`,
            (a) => `aws ec2 start-network-insights-analysis --network-insights-path-id ${a.net.insightPaths[a.net.insightPaths.length - 1].id}`,
            { waitFor: (a) => !!a.net.analyses[a.net.analyses.length - 1]?.result },
            (a) => `aws ec2 describe-network-insights-analyses --network-insights-analysis-ids ${a.net.analyses[a.net.analyses.length - 1].id}`,
            "aws ec2 allocate-address --domain vpc",
            (a) => `aws ec2 create-nat-gateway --subnet-id ${sub(a, "public-a")!.id} --allocation-id ${a.net.eips.find((e) => !e.associated)!.allocationId}`,
            { waitFor: (a) => a.net.nats.some((n) => n.state === "available") },
            (a) => `aws ec2 create-route-table --vpc-id ${shopVpc(a)!.id} --tag-specifications 'ResourceType=route-table,Tags=[{Key=Name,Value=private-rt}]'`,
            (a) => `aws ec2 create-route --route-table-id ${privateRt(a)!.id} --destination-cidr-block 0.0.0.0/0 --nat-gateway-id ${a.net.nats.find((n) => n.state === "available")!.id}`,
            (a) => `aws ec2 associate-route-table --route-table-id ${privateRt(a)!.id} --subnet-id ${sub(a, "private-a")!.id}`,
            (a) => `aws ec2 start-network-insights-analysis --network-insights-path-id ${a.net.insightPaths[a.net.insightPaths.length - 1].id}`,
            { waitFor: (a) => !!a.net.analyses[a.net.analyses.length - 1]?.result },
            (a) => `aws ec2 describe-network-insights-analyses --network-insights-analysis-ids ${a.net.analyses[a.net.analyses.length - 1].id}`,
        ],
    },
    {
        id: "netround",
        world: 4,
        icon: "🌐",
        title: "Networking, exam style",
        story: "The exam also asks about connecting networks and reaching users fast. Answer 10 questions; you need 7 right.",
        goal: "Pass the round: 7 of 10 right.",
        hint: "Route 53: DNS. CloudFront: CDN at the edge. Direct Connect: private dedicated link. Site-to-Site VPN: encrypted over the internet. Transit Gateway: hub for many VPCs. Global Accelerator: static anycast IPs over the AWS network. VPC endpoints: private access to AWS services.",
        round: { title: "Networking", pass: 7, ids: ["t-public", "t-nat", "t-sgnacl", "t-route53", "t-cloudfront", "t-dx", "t-vpn", "t-tgw", "t-ga", "t-endpoint"] },
        check: roundDone("netround", 7),
        learned: "VPC basics plus the connectivity services: you can now say which one solves which problem, a big chunk of the Technology domain.",
        quiz: { question: "Which is a dedicated, private physical connection from your data center to AWS?", options: ["AWS Direct Connect", "Site-to-Site VPN", "An internet gateway"], answer: 0 },
        solve: [roundSolve("netround")],
    },

    // ================= World 6: Scaling & availability =================
    {
        id: "alb",
        world: 5,
        icon: "⚖",
        title: "A load balancer needs two AZs",
        story:
            "One web server in one AZ is a single point of failure. An Application Load Balancer spreads traffic across healthy servers in several AZs, and AWS insists on at least two. Create its security group (HTTP from anywhere), try with just public-a, then add a second public subnet in ap-northeast-1c.",
        goal: "Create alb-sg, see the one-subnet load balancer fail, add public-b (10.0.3.0/24, ap-northeast-1c, public), and create shop-alb in both.",
        hint: (a) => {
            const v = shopVpc(a)!;
            const sg = sgNamed(a, "alb-sg");
            if (!sg) return `aws ec2 create-security-group --group-name alb-sg --description "Load balancer" --vpc-id ${v.id}`;
            if (!sg.ingress.length) return `aws ec2 authorize-security-group-ingress --group-id ${sg.id} --protocol tcp --port 80 --cidr 0.0.0.0/0`;
            if (!a.memo.albTwoAz && !lb(a)) return `aws elbv2 create-load-balancer --name shop-alb --subnets ${sub(a, "public-a")!.id} --security-groups ${sg.id}`;
            const pb = sub(a, "public-b");
            if (!pb) return `aws ec2 create-subnet --vpc-id ${v.id} --cidr-block 10.0.3.0/24 --availability-zone ap-northeast-1c --tag-specifications 'ResourceType=subnet,Tags=[{Key=Name,Value=public-b}]'`;
            if (!publicRt(a)!.subnets.includes(pb.id)) return `aws ec2 associate-route-table --route-table-id ${publicRt(a)!.id} --subnet-id ${pb.id}`;
            if (!pb.mapPublicIp) return `aws ec2 modify-subnet-attribute --subnet-id ${pb.id} --map-public-ip-on-launch`;
            return `aws elbv2 create-load-balancer --name shop-alb --subnets ${sub(a, "public-a")!.id} ${pb.id} --security-groups ${sg.id}`;
        },
        check: (a, r) => {
            if (verb(r) === "elbv2 create-load-balancer" && r?.extra.error === "ValidationError") a.memo.albTwoAz = true;
            return !!a.memo.albTwoAz && !!lb(a) && lb(a)!.subnets.length >= 2;
        },
        learned: "\"At least two subnets in two different Availability Zones\". The load balancer itself runs in both AZs, so losing one doesn't take it down. It takes a minute to provision; its DNS name is how users reach it.",
        quiz: { question: "Why does an ALB need subnets in two AZs?", options: ["So it stays available if one AZ fails", "To double the price", "Because one subnet can't hold it"], answer: 0 },
        solve: [
            (a) => `aws ec2 create-security-group --group-name alb-sg --description "Load balancer" --vpc-id ${shopVpc(a)!.id}`,
            (a) => `aws ec2 authorize-security-group-ingress --group-id ${sgNamed(a, "alb-sg")!.id} --protocol tcp --port 80 --cidr 0.0.0.0/0`,
            (a) => `aws elbv2 create-load-balancer --name shop-alb --subnets ${sub(a, "public-a")!.id} --security-groups ${sgNamed(a, "alb-sg")!.id}`,
            (a) => `aws ec2 create-subnet --vpc-id ${shopVpc(a)!.id} --cidr-block 10.0.3.0/24 --availability-zone ap-northeast-1c --tag-specifications 'ResourceType=subnet,Tags=[{Key=Name,Value=public-b}]'`,
            (a) => `aws ec2 associate-route-table --route-table-id ${publicRt(a)!.id} --subnet-id ${sub(a, "public-b")!.id}`,
            (a) => `aws ec2 modify-subnet-attribute --subnet-id ${sub(a, "public-b")!.id} --map-public-ip-on-launch`,
            (a) => `aws elbv2 create-load-balancer --name shop-alb --subnets ${sub(a, "public-a")!.id} ${sub(a, "public-b")!.id} --security-groups ${sgNamed(a, "alb-sg")!.id}`,
        ],
    },
    {
        id: "targets",
        world: 5,
        icon: "🎯",
        title: "Targets and a listener",
        story:
            "The load balancer sends traffic to a target group, and checks each target's health. Launch web-3 in public-b, create the target group web-tg, register web-2 and web-3, and add a listener on port 80. Then curl the load balancer a few times.",
        goal: "Get two different servers answering through the load balancer.",
        hint: (a) => {
            if (!named(a, "web-3")) return runIn(a, "web-3", "public-b", "web-sg");
            const t = tg(a);
            if (!t) return `aws elbv2 create-target-group --name web-tg --protocol HTTP --port 80 --vpc-id ${shopVpc(a)!.id} --health-check-path /`;
            if (t.targets.length < 2) return `aws elbv2 register-targets --target-group-arn ${t.arn} --targets Id=${named(a, "web-2")!.id} Id=${named(a, "web-3")!.id}`;
            if (!lb(a)!.listeners.length) return `aws elbv2 create-listener --load-balancer-arn ${lb(a)!.arn} --protocol HTTP --port 80 --default-actions Type=forward,TargetGroupArn=${t.arn}`;
            if (!(a.memo.sawHealthy ?? false)) return `aws elbv2 describe-target-health --target-group-arn ${t.arn} --query 'TargetHealthDescriptions[].[Target.Id,TargetHealth.State]' --output text`;
            return `curl http://${lb(a)!.dns}`;
        },
        check: (a, r) => {
            if ((r?.extra?.health as { state: string }[] | undefined)?.filter((h) => h.state === "healthy").length === 2) a.memo.sawHealthy = true;
            if (r?.tool === "curl" && r.ok && r.extra.http?.host === lb(a)?.dns) a.memo.albServed = [...new Set([...(a.memo.albServed ?? []), r.extra.http.served])];
            return (a.memo.albServed?.length ?? 0) >= 2;
        },
        learned: "web-2 (1a) and web-3 (1c) took turns. Their security group allows port 80 from anywhere; a tighter setup allows it only from alb-sg, so the servers can't be reached around the load balancer.",
        quiz: { question: "Which load balancer works at the HTTP level (paths, host names)?", options: ["Application Load Balancer", "Network Load Balancer", "Gateway Load Balancer"], answer: 0 },
        solve: [
            (a) => runIn(a, "web-3", "public-b", "web-sg"),
            { waitFor: (a) => named(a, "web-3")?.state === "running" },
            (a) => `aws elbv2 create-target-group --name web-tg --protocol HTTP --port 80 --vpc-id ${shopVpc(a)!.id} --health-check-path /`,
            (a) => `aws elbv2 register-targets --target-group-arn ${tg(a)!.arn} --targets Id=${named(a, "web-2")!.id} Id=${named(a, "web-3")!.id}`,
            (a) => `aws elbv2 create-listener --load-balancer-arn ${lb(a)!.arn} --protocol HTTP --port 80 --default-actions Type=forward,TargetGroupArn=${tg(a)!.arn}`,
            { waitFor: (a) => lb(a)?.state === "active" && a.now - (named(a, "web-3")?.changedAt ?? a.now) > 8 },
            (a) => `aws elbv2 describe-target-health --target-group-arn ${tg(a)!.arn} --query 'TargetHealthDescriptions[].[Target.Id,TargetHealth.State]' --output text`,
            (a) => `curl http://${lb(a)!.dns}`,
            (a) => `curl http://${lb(a)!.dns}`,
        ],
    },
    {
        id: "health",
        world: 5,
        icon: "🩺",
        title: "Health checks",
        story: "web-3's web server just crashed, but the instance is still running. The load balancer notices through its health checks and stops sending it traffic. Find the unhealthy target, then reboot it, which restarts the web server.",
        goal: "Find the unhealthy target, reboot it, and see both targets healthy again.",
        setup: (a) => {
            const i = named(a, "web-3");
            if (i) i.webDown = true;
        },
        hint: (a) => {
            const t = tg(a)!;
            if (!a.memo.sawUnhealthy) return `aws elbv2 describe-target-health --target-group-arn ${t.arn} --query 'TargetHealthDescriptions[].[Target.Id,TargetHealth.State,TargetHealth.Reason]' --output text`;
            if (named(a, "web-3")!.webDown) return `aws ec2 reboot-instances --instance-ids ${named(a, "web-3")!.id}`;
            return `aws elbv2 describe-target-health --target-group-arn ${t.arn} --query 'TargetHealthDescriptions[].[Target.Id,TargetHealth.State]' --output text`;
        },
        check: (a, r) => {
            const hs = r?.extra?.health as { id: string; state: string }[] | undefined;
            if (hs?.some((h) => h.id === named(a, "web-3")?.id && h.state === "unhealthy")) a.memo.sawUnhealthy = true;
            return !!a.memo.sawUnhealthy && !!hs && hs.length >= 2 && hs.every((h) => h.state === "healthy");
        },
        learned: "unhealthy (Target.FailedHealthChecks) while the app was down: users only reached web-2. Health checks are what make load balancing safe. An Auto Scaling group can use the same checks to replace bad instances by itself, which is next.",
        quiz: { question: "A target fails its health checks. The ALB…", options: ["Stops sending it traffic", "Terminates it", "Sends it more traffic"], answer: 0 },
        solve: [(a) => `aws elbv2 describe-target-health --target-group-arn ${tg(a)!.arn} --query 'TargetHealthDescriptions[].[Target.Id,TargetHealth.State,TargetHealth.Reason]' --output text`, (a) => `aws ec2 reboot-instances --instance-ids ${named(a, "web-3")!.id}`, { waitFor: (a) => a.now - (named(a, "web-3")?.changedAt ?? a.now) > 8 }, (a) => `aws elbv2 describe-target-health --target-group-arn ${tg(a)!.arn} --query 'TargetHealthDescriptions[].[Target.Id,TargetHealth.State]' --output text`],
    },
    {
        id: "asg",
        world: 5,
        icon: "♾",
        title: "Auto Scaling group",
        story:
            "Hand-made servers don't heal themselves. An Auto Scaling group keeps a number of instances running from a launch template, across AZs, registered with the target group, and replaces any that fail. lt.json (in Files) describes the instance. Then retire web-2 and web-3.",
        goal: "Create the launch template web-lt and the group web-asg (min 2, max 6, both public subnets, web-tg, ELB health checks), see 2 instances in service, then terminate web-2 and web-3.",
        fix: { label: "✏️ Fill in lt.json for me", file: "lt.json", apply: (a) => a.writeFile("lt.json", ltJson(a)) },
        setup: (a) => {
            if (a.files["lt.json"] === undefined) a.files["lt.json"] = ltJson(a);
        },
        hint: (a) => {
            if (!a.net.lts.some((l) => l.name === "web-lt")) return "aws ec2 create-launch-template --launch-template-name web-lt --launch-template-data file://lt.json";
            if (!asg(a)) return createAsg(a);
            const inService = asgRunning(a).length;
            if (inService < 2 || !a.memo.sawAsg) return "aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names web-asg --query 'AutoScalingGroups[].Instances[].[InstanceId,AvailabilityZone,LifecycleState]' --output text";
            const left = ["web-2", "web-3"].map((n) => named(a, n)).filter((i) => i && i.state !== "terminated" && i.state !== "shutting-down");
            if (left.length) return `aws ec2 terminate-instances --instance-ids ${left.map((i) => i!.id).join(" ")}`;
            return `curl http://${lb(a)!.dns}`;
        },
        check: (a, r) => {
            if (verb(r) === "autoscaling describe-auto-scaling-groups" && asgRunning(a).length >= 2) a.memo.sawAsg = true;
            const gone = ["web-2", "web-3"].every((n) => { const i = named(a, n, true); return !i || i.state === "terminated" || i.state === "shutting-down"; });
            return !!a.memo.sawAsg && gone && r?.tool === "curl" && r.ok && !!a.net.instances.find((i) => i.id === r.extra.http?.served)?.asg;
        },
        learned: "Two instances, one per AZ (Auto Scaling balances them), registered with web-tg, and the site kept working with web-2 and web-3 gone. From now on you change the launch template, not individual servers.",
        quiz: { question: "An Auto Scaling group keeps the number of instances at…", options: ["The desired capacity, between min and max", "Always the maximum", "Whatever was launched by hand"], answer: 0 },
        solve: ["aws ec2 create-launch-template --launch-template-name web-lt --launch-template-data file://lt.json", (a) => createAsg(a), { waitFor: (a) => asgRunning(a).length >= 2 }, "aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names web-asg --query 'AutoScalingGroups[].Instances[].[InstanceId,AvailabilityZone,LifecycleState]' --output text", (a) => `aws ec2 terminate-instances --instance-ids ${named(a, "web-2")!.id} ${named(a, "web-3")!.id}`, { waitFor: (a) => asgHealthy(a) >= 2 }, (a) => `curl http://${lb(a)!.dns}`],
    },
    {
        id: "selfheal",
        world: 5,
        icon: "🩹",
        title: "Self-healing",
        story: "Terminate one of web-asg's instances, as if it had died. The group notices it's below its desired capacity and launches a replacement. The scaling activities explain what happened and why.",
        goal: "Terminate one instance of web-asg, wait for the replacement, and read the scaling activities.",
        hint: (a) => {
            if (!a.memo.killedAsg) return `aws ec2 terminate-instances --instance-ids ${asgRunning(a)[0]?.id}`;
            return "aws autoscaling describe-scaling-activities --auto-scaling-group-name web-asg --max-items 3 --query 'Activities[].[StatusCode,Description]' --output text";
        },
        check: (a, r) => {
            const killed = (r?.extra?.changed as string[] | undefined)?.find((x) => a.net.instances.find((i) => i.id === x)?.asg);
            if (verb(r) === "ec2 terminate-instances" && killed) a.memo.killedAsg = { id: killed, at: a.now };
            const k = a.memo.killedAsg as { id: string; at: number } | undefined;
            return !!k && verb(r) === "autoscaling describe-scaling-activities" && !!asg(a)?.activities.some((x) => x.time >= k.at && x.description.startsWith("Launching a new EC2 instance: i-"));
        },
        learned: "\"…in response to a difference between desired and actual capacity, increasing the capacity from 1 to 2.\" No pager, no human. With ELB health checks, a server whose app hangs gets replaced the same way.",
        quiz: { question: "An instance in an Auto Scaling group fails. What happens?", options: ["The group launches a replacement", "Nothing until you act", "The group is deleted"], answer: 0 },
        solve: [(a) => `aws ec2 terminate-instances --instance-ids ${asgRunning(a)[0].id}`, { waitFor: (a) => !!asg(a)?.activities.some((x) => x.time >= (a.memo.killedAsg?.at ?? 0) && x.description.startsWith("Launching a new EC2 instance: i-")) }, "aws autoscaling describe-scaling-activities --auto-scaling-group-name web-asg --max-items 3 --query 'Activities[].[StatusCode,Description]' --output text"],
    },
    {
        id: "scaleout",
        world: 5,
        icon: "📈",
        title: "Scale with the load",
        story:
            "A sale is coming. Add a target tracking policy that keeps the group's average CPU at 50% (cpu50.json), then send a lot of traffic with hey, a load-testing tool. Watch the group grow by itself. Elasticity: capacity follows demand.",
        goal: "Add the cpu50 policy, start the load with hey, and see the desired capacity go above 2.",
        files: { "cpu50.json": CPU50_JSON },
        hint: (a) => {
            if (!asg(a)?.policies.length) return "aws autoscaling put-scaling-policy --auto-scaling-group-name web-asg --policy-name cpu50 --policy-type TargetTrackingScaling --target-tracking-configuration file://cpu50.json";
            if (!a.net.load || a.now >= a.net.load.until) return `hey -z 3m -c 50 http://${lb(a)!.dns}/`;
            return "aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names web-asg --query 'AutoScalingGroups[].[DesiredCapacity,length(Instances)]' --output text";
        },
        check: (a, r) => verb(r) === "autoscaling describe-auto-scaling-groups" && (asg(a)?.desired ?? 0) > 2 && !!asg(a)?.activities.some((x) => /AlarmHigh/.test(x.cause)),
        learned: "CPU went to ~99%, the AlarmHigh alarm fired, and the group grew to 4 so the average fell back towards 50%. When the load stops, it shrinks again (more slowly, to avoid flapping). You pay for the extra instances only while they run.",
        quiz: { question: "Adding instances as load grows is called…", options: ["Scaling out (horizontal)", "Scaling up (vertical)", "Failing over"], answer: 0 },
        solve: ["aws autoscaling put-scaling-policy --auto-scaling-group-name web-asg --policy-name cpu50 --policy-type TargetTrackingScaling --target-tracking-configuration file://cpu50.json", (a) => `hey -z 3m -c 50 http://${lb(a)!.dns}/`, { waitFor: (a) => (asg(a)?.desired ?? 0) > 2 }, "aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names web-asg --query 'AutoScalingGroups[].[DesiredCapacity,length(Instances)]' --output text"],
    },
    {
        id: "azoutage",
        world: 5,
        icon: "⚡",
        title: "Lose an Availability Zone",
        story:
            "Is the shop really highly available? AWS Fault Injection Service (FIS) can simulate an AZ power interruption. A template for ap-northeast-1a is ready. Start it, keep curling the load balancer, and watch the group move capacity to ap-northeast-1c.",
        goal: "Start the AZ experiment and get a page from the load balancer served from ap-northeast-1c while 1a is down.",
        setup: (a) => {
            if (!a.net.fisTemplates.length) a.net.fisTemplates.push({ id: "EXT6Vf2kZq9AZ1a", description: "AZ Availability: Power Interruption (ap-northeast-1a, 90s)", az: "ap-northeast-1a", region: "ap-northeast-1", duration: 90 });
        },
        hint: (a) => {
            if (!a.net.experiments.length) return "aws fis list-experiment-templates";
            return `curl http://${lb(a)!.dns}`;
        },
        check: (a, r) => r?.tool === "curl" && r.ok && r.extra.http?.host === lb(a)?.dns && a.net.downAzs["ap-northeast-1a"] !== undefined && a.net.instances.find((i) => i.id === r.extra.http.served)?.az === "ap-northeast-1c",
        learned: "Instances in 1a lost power; the load balancer stopped using them within seconds and the group launched replacements in 1c (1a had no capacity). Users never saw an error: that's the payoff of spreading across AZs. Test failures on purpose, before they happen for real.",
        quiz: { question: "The best protection against a whole AZ failing is to…", options: ["Run across several AZs behind a load balancer", "Use a larger instance", "Take more snapshots"], answer: 0 },
        solve: ["aws fis list-experiment-templates", "aws fis start-experiment --experiment-template-id EXT6Vf2kZq9AZ1a", { waitFor: (a) => a.net.downAzs["ap-northeast-1a"] !== undefined && asgHealthy(a) >= 1 }, (a) => `curl http://${lb(a)!.dns}`, (a) => `curl http://${lb(a)!.dns}`],
    },
    {
        id: "scaleround",
        world: 5,
        icon: "🏛",
        title: "Availability, exam style",
        story: "Answer 8 questions on load balancing, scaling and resilience; you need 6 right.",
        goal: "Pass the round: 6 of 8 right.",
        hint: "ELB spreads traffic and checks health. Auto Scaling adds, removes and replaces instances. HA vs fault tolerance. Scale out vs up. Reliability is a Well-Architected pillar.",
        round: { title: "Scaling & availability", pass: 6, ids: ["t-elb", "t-albnlb", "t-asg", "c-ha", "c-scaleout", "c-reliability", "c-elastic", "t-fis"] },
        check: roundDone("scaleround", 6),
        learned: "Load balancers, Auto Scaling and multiple AZs are the core of high availability on AWS, and a frequent topic on the exam.",
        quiz: { question: "Which Well-Architected pillar covers recovering from failure?", options: ["Reliability", "Cost Optimization", "Sustainability"], answer: 0 },
        solve: [roundSolve("scaleround")],
    },

    // ================= World 7: Storage =================
    {
        id: "glacier",
        world: 6,
        icon: "🧊",
        title: "Archived in Glacier",
        story: `Old annual reports in ${BUCKET} live in S3 Glacier Flexible Retrieval: very cheap to keep, but they must be restored before anyone can read them. An auditor needs the 2022 report today.`,
        goal: "Check the object's storage class, see the download fail, restore it with the Expedited tier, and download it.",
        setup: (a) => {
            const b = a.bucket(BUCKET);
            if (b && !b.objects[ARCHIVED]) b.objects[ARCHIVED] = { key: ARCHIVED, size: 182000, body: "Captain Inc. Annual Report 2022\nRevenue: 1.2M\nProfit: 140k\n", modified: a.now - 86400 * 700, storageClass: "GLACIER", sse: "AES256" };
        },
        hint: (a) => {
            const o = a.bucket(BUCKET)?.objects[ARCHIVED];
            if (!a.memo.sawClass) return `aws s3api head-object --bucket ${BUCKET} --key ${ARCHIVED}`;
            if (!a.memo.archiveFailed) return `aws s3 cp s3://${BUCKET}/${ARCHIVED} report-2022.txt`;
            if (!o?.restore) return `aws s3api restore-object --bucket ${BUCKET} --key ${ARCHIVED} --restore-request '{"Days":2,"GlacierJobParameters":{"Tier":"Expedited"}}'`;
            if (o.restore.ongoing) return `aws s3api head-object --bucket ${BUCKET} --key ${ARCHIVED} --query Restore`;
            return `aws s3 cp s3://${BUCKET}/${ARCHIVED} report-2022.txt`;
        },
        check: (a, r) => {
            if (verb(r) === "s3api head-object" && r?.extra.head?.storageClass === "GLACIER") a.memo.sawClass = true;
            if (verb(r) === "s3 cp" && r?.extra.archived) a.memo.archiveFailed = true;
            return !!a.memo.archiveFailed && verb(r) === "s3 cp" && r?.extra.downloaded?.key === ARCHIVED;
        },
        learned: "Expedited restores take 1-5 minutes, Standard 3-5 hours, Bulk 5-12 hours; the restored copy stays for the days you asked for. Glacier Instant Retrieval is the archive class that needs no restore (milliseconds, higher retrieval price).",
        quiz: { question: "Which S3 class must be restored before you can read an object?", options: ["S3 Glacier Flexible Retrieval", "S3 Standard-IA", "S3 Glacier Instant Retrieval"], answer: 0 },
        solve: [`aws s3api head-object --bucket ${BUCKET} --key ${ARCHIVED}`, `aws s3 cp s3://${BUCKET}/${ARCHIVED} report-2022.txt`, `aws s3api restore-object --bucket ${BUCKET} --key ${ARCHIVED} --restore-request '{"Days":2,"GlacierJobParameters":{"Tier":"Expedited"}}'`, { waitFor: (a) => a.bucket(BUCKET)?.objects[ARCHIVED]?.restore?.ongoing === false }, `aws s3 cp s3://${BUCKET}/${ARCHIVED} report-2022.txt`],
    },
    {
        id: "versioning",
        world: 6,
        icon: "🕰",
        title: "Undo a delete",
        story: "The price list is overwritten every week, and last week someone deleted it by mistake. Turn on versioning: S3 then keeps every version, and a delete only adds a delete marker. Upload v1, then v2, delete it, and bring it back.",
        goal: "Enable versioning, upload prices-v1.csv then prices-v2.csv as prices.csv, delete prices.csv, and restore it by removing the delete marker.",
        files: { "prices-v1.csv": "item,price\ncoffee,3.00\ntea,2.50\n", "prices-v2.csv": "item,price\ncoffee,3.20\ntea,2.60\ncake,4.00\n" },
        hint: (a) => {
            const b = a.bucket(BUCKET)!;
            const vs = b.versions?.["prices.csv"] ?? [];
            if (b.versioning !== "Enabled") return `aws s3api put-bucket-versioning --bucket ${BUCKET} --versioning-configuration Status=Enabled`;
            if (vs.filter((v) => !v.marker).length < 1) return `aws s3 cp prices-v1.csv s3://${BUCKET}/prices.csv`;
            if (vs.filter((v) => !v.marker).length < 2) return `aws s3 cp prices-v2.csv s3://${BUCKET}/prices.csv`;
            const marker = [...vs].reverse().find((v) => v.marker);
            if (!marker && !a.memo.pricesDeleted) return `aws s3 rm s3://${BUCKET}/prices.csv`;
            if (marker && !a.memo.sawVersions) return `aws s3api list-object-versions --bucket ${BUCKET} --prefix prices.csv`;
            if (marker) return `aws s3api delete-object --bucket ${BUCKET} --key prices.csv --version-id ${marker.versionId}`;
            return `aws s3 ls s3://${BUCKET}/`;
        },
        check: (a, r) => {
            const b = a.bucket(BUCKET);
            if (verb(r) === "s3 rm" && b?.versioning === "Enabled" && b.versions?.["prices.csv"]?.some((v) => v.marker)) a.memo.pricesDeleted = true;
            if (verb(r) === "s3api list-object-versions") a.memo.sawVersions = true;
            return !!a.memo.pricesDeleted && verb(r) === "s3api delete-object" && !!r?.extra.wasMarker && (b?.objects["prices.csv"]?.body ?? "").includes("cake");
        },
        learned: "Deleting the delete marker made the newest version current again: v2 is back. You pay for every version kept, so pair versioning with lifecycle rules for old versions. MFA Delete and S3 Object Lock add protection against deletes.",
        quiz: { question: "With versioning on, deleting an object…", options: ["Adds a delete marker; older versions stay", "Deletes every version", "Is blocked"], answer: 0 },
        solve: [`aws s3api put-bucket-versioning --bucket ${BUCKET} --versioning-configuration Status=Enabled`, `aws s3 cp prices-v1.csv s3://${BUCKET}/prices.csv`, `aws s3 cp prices-v2.csv s3://${BUCKET}/prices.csv`, `aws s3 rm s3://${BUCKET}/prices.csv`, `aws s3api list-object-versions --bucket ${BUCKET} --prefix prices.csv`, (a) => `aws s3api delete-object --bucket ${BUCKET} --key prices.csv --version-id ${[...a.bucket(BUCKET)!.versions!["prices.csv"]].reverse().find((v) => v.marker)!.versionId}`],
    },
    {
        id: "lifecycle",
        world: 6,
        icon: "🍂",
        title: "Lifecycle rules",
        story: "Application logs pile up in logs/. They're read in the first month, rarely after that, and can go after a year. A lifecycle rule (lifecycle-s3.json) moves them to cheaper classes automatically and then deletes them.",
        goal: "Apply lifecycle-s3.json to the bucket and read it back.",
        files: { "lifecycle-s3.json": LIFECYCLE_S3 },
        hint: (a) => (a.bucket(BUCKET)?.lifecycle ? `aws s3api get-bucket-lifecycle-configuration --bucket ${BUCKET}` : `aws s3api put-bucket-lifecycle-configuration --bucket ${BUCKET} --lifecycle-configuration file://lifecycle-s3.json`),
        check: (a, r) => verb(r) === "s3api get-bucket-lifecycle-configuration" && !!a.bucket(BUCKET)?.lifecycle,
        learned: "Logs move to Standard-IA after 30 days (the minimum for IA), Glacier Flexible Retrieval after 90, and are deleted after 365. Not sure about access patterns? S3 Intelligent-Tiering moves objects for you.",
        quiz: { question: "What can S3 Lifecycle rules do?", options: ["Move objects to cheaper classes and delete them later", "Encrypt objects", "Replicate to another account only"], answer: 0 },
        solve: [`aws s3api put-bucket-lifecycle-configuration --bucket ${BUCKET} --lifecycle-configuration file://lifecycle-s3.json`, `aws s3api get-bucket-lifecycle-configuration --bucket ${BUCKET}`],
    },
    {
        id: "snapshot",
        world: 6,
        icon: "📸",
        title: "EBS snapshots for disaster recovery",
        story: "An EBS volume lives in one Availability Zone. A snapshot is a point-in-time backup, stored regionally, that can be copied to another Region. Snapshot a web-asg instance's volume and copy it to Singapore (ap-southeast-1) for disaster recovery.",
        goal: "Snapshot an in-use volume, wait until it's completed, and copy it to ap-southeast-1.",
        hint: (a) => {
            const sn = a.svc.snapshots.find((x) => x.region === "ap-northeast-1");
            if (!sn) return `aws ec2 create-snapshot --volume-id ${asgVolume(a) ?? "<vol-id from describe-volumes>"} --description "web root volume"`;
            if (sn.state !== "completed") return `aws ec2 describe-snapshots --snapshot-ids ${sn.id}`;
            const copy = a.svc.snapshots.find((x) => x.region === "ap-southeast-1");
            if (!copy) return `aws ec2 copy-snapshot --region ap-southeast-1 --source-region ap-northeast-1 --source-snapshot-id ${sn.id} --description "DR copy"`;
            return "aws ec2 describe-snapshots --region ap-southeast-1";
        },
        check: (_a, r) => verb(r) === "ec2 describe-snapshots" && r?.extra.region === "ap-southeast-1" && !!(r.extra.snapshots as { state: string; from?: string }[] | undefined)?.some((x) => x.state === "completed" && x.from),
        learned: "The copy is in Singapore: if Tokyo had a disaster, you could create volumes (and AMIs) there. Snapshots are incremental: only changed blocks are stored after the first one. AWS Backup and Data Lifecycle Manager automate this.",
        quiz: { question: "How do you get an EBS volume's data into another Region?", options: ["Snapshot it and copy the snapshot", "Attach the volume there", "EBS volumes are global"], answer: 0 },
        solve: [(a) => `aws ec2 create-snapshot --volume-id ${asgVolume(a)} --description "web root volume"`, { waitFor: (a) => a.svc.snapshots.some((x) => x.state === "completed") }, (a) => `aws ec2 copy-snapshot --region ap-southeast-1 --source-region ap-northeast-1 --source-snapshot-id ${a.svc.snapshots[0].id} --description "DR copy"`, { waitFor: (a) => a.svc.snapshots.some((x) => x.region === "ap-southeast-1" && x.state === "completed") }, "aws ec2 describe-snapshots --region ap-southeast-1"],
    },
    {
        id: "efs",
        world: 6,
        icon: "🗂",
        title: "A shared file system",
        story: "Customers upload photos, and every web server must see every photo, in both AZs. An EBS volume belongs to one AZ and one instance; Amazon EFS is a shared NFS file system with a mount target in each AZ.",
        goal: "Create the EFS file system shared-uploads and a mount target in public-a and in public-b.",
        hint: (a) => {
            const f = a.svc.efs[0];
            if (!f) return "aws efs create-file-system --performance-mode generalPurpose --encrypted --tags Key=Name,Value=shared-uploads";
            if (f.state !== "available") return "aws efs describe-file-systems --query 'FileSystems[].[FileSystemId,LifeCycleState]' --output text";
            for (const n of ["public-a", "public-b"]) if (!f.mountTargets.some((m) => m.subnetId === sub(a, n)?.id)) return `aws efs create-mount-target --file-system-id ${f.id} --subnet-id ${sub(a, n)?.id} --security-groups ${sgNamed(a, "web-sg")?.id}`;
            return `aws efs describe-mount-targets --file-system-id ${f.id}`;
        },
        check: (_a, r) => verb(r) === "efs describe-mount-targets" && new Set((r?.extra.mountTargets as { az: string }[] | undefined)?.map((m) => m.az)).size >= 2,
        learned: "One file system, mount targets in 1a and 1c: every instance mounts it with NFS and sees the same files. EFS grows and shrinks automatically, and EFS Infrequent Access lowers the price of files nobody touches.",
        quiz: { question: "Several instances in different AZs need the same files. Use…", options: ["Amazon EFS", "One EBS volume", "Instance store"], answer: 0 },
        solve: ["aws efs create-file-system --performance-mode generalPurpose --encrypted --tags Key=Name,Value=shared-uploads", { waitFor: (a) => a.svc.efs[0]?.state === "available" }, (a) => `aws efs create-mount-target --file-system-id ${a.svc.efs[0].id} --subnet-id ${sub(a, "public-a")!.id} --security-groups ${sgNamed(a, "web-sg")!.id}`, (a) => `aws efs create-mount-target --file-system-id ${a.svc.efs[0].id} --subnet-id ${sub(a, "public-b")!.id} --security-groups ${sgNamed(a, "web-sg")!.id}`, (a) => `aws efs describe-mount-targets --file-system-id ${a.svc.efs[0].id}`],
    },
    {
        id: "storround",
        world: 6,
        icon: "🧺",
        title: "Storage, exam style",
        story: "Answer 10 storage questions; you need 7 right.",
        goal: "Pass the round: 7 of 10 right.",
        hint: "S3 classes: Standard, Intelligent-Tiering, Standard-IA, One Zone-IA, Glacier Instant/Flexible/Deep Archive. EBS: one AZ, block. EFS: shared NFS. FSx: Windows/Lustre. Storage Gateway: hybrid. Snow family: offline transfer. AWS Backup: central backups.",
        round: { title: "Storage", pass: 7, ids: ["st-durability", "st-ia", "st-glacier", "st-intelligent", "st-ebsaz", "st-fsx", "st-instancestore", "st-gateway", "st-snow", "st-backup"] },
        check: roundDone("storround", 7),
        learned: "Object (S3), block (EBS, instance store), file (EFS, FSx), hybrid (Storage Gateway), offline transfer (Snow) and backup (AWS Backup): the storage map the exam expects.",
        quiz: { question: "Which storage is lost when an instance stops?", options: ["Instance store", "EBS", "EFS"], answer: 0 },
        solve: [roundSolve("storround")],
    },

    // ================= World 8: Databases =================
    {
        id: "dbnet",
        world: 7,
        icon: "🔐",
        title: "A home for the database",
        story: "Databases go in private subnets, in at least two AZs, and accept connections only from the app's servers. Add private-b (10.0.4.0/24, ap-northeast-1c), a db-sg that allows PostgreSQL (5432) only from web-sg, and a DB subnet group with both private subnets.",
        goal: "Create private-b, db-sg (5432 from web-sg), and the DB subnet group shop-db-subnets.",
        hint: (a) => {
            const v = shopVpc(a)!;
            if (!sub(a, "private-b")) return `aws ec2 create-subnet --vpc-id ${v.id} --cidr-block 10.0.4.0/24 --availability-zone ap-northeast-1c --tag-specifications 'ResourceType=subnet,Tags=[{Key=Name,Value=private-b}]'`;
            const sg = sgNamed(a, "db-sg");
            if (!sg) return `aws ec2 create-security-group --group-name db-sg --description "PostgreSQL from the web servers" --vpc-id ${v.id}`;
            if (!sg.ingress.some((r) => r.sg === sgNamed(a, "web-sg")?.id)) return `aws ec2 authorize-security-group-ingress --group-id ${sg.id} --protocol tcp --port 5432 --source-group ${sgNamed(a, "web-sg")!.id}`;
            return `aws rds create-db-subnet-group --db-subnet-group-name shop-db-subnets --db-subnet-group-description "Private subnets for the shop database" --subnet-ids ${sub(a, "private-a")!.id} ${sub(a, "private-b")!.id}`;
        },
        check: (a) => !!a.svc.dbSubnetGroups.find((g) => g.name === "shop-db-subnets") && !!sgNamed(a, "db-sg")?.ingress.some((r) => r.sg === sgNamed(a, "web-sg")?.id && r.from <= 5432 && r.to >= 5432),
        learned: "The rule refers to web-sg instead of IP addresses: any instance with web-sg (including ones Auto Scaling launches tomorrow) may connect, nothing else. The subnet group tells RDS which subnets (and AZs) it may use.",
        quiz: { question: "A security group rule can allow traffic from…", options: ["Another security group", "Only IP addresses", "Only the internet"], answer: 0 },
        solve: [
            (a) => `aws ec2 create-subnet --vpc-id ${shopVpc(a)!.id} --cidr-block 10.0.4.0/24 --availability-zone ap-northeast-1c --tag-specifications 'ResourceType=subnet,Tags=[{Key=Name,Value=private-b}]'`,
            (a) => `aws ec2 create-security-group --group-name db-sg --description "PostgreSQL from the web servers" --vpc-id ${shopVpc(a)!.id}`,
            (a) => `aws ec2 authorize-security-group-ingress --group-id ${sgNamed(a, "db-sg")!.id} --protocol tcp --port 5432 --source-group ${sgNamed(a, "web-sg")!.id}`,
            (a) => `aws rds create-db-subnet-group --db-subnet-group-name shop-db-subnets --db-subnet-group-description "Private subnets for the shop database" --subnet-ids ${sub(a, "private-a")!.id} ${sub(a, "private-b")!.id}`,
        ],
    },
    {
        id: "rds",
        world: 7,
        icon: "🐘",
        title: "Amazon RDS, Multi-AZ",
        story:
            "Create the shop database: PostgreSQL on Amazon RDS, Multi-AZ (a standby in the other AZ), not publicly accessible, with 7 days of automated backups. --manage-master-user-password makes RDS keep the password in Secrets Manager. Creating it takes a while.",
        goal: "Create shop-db and wait until it's available.",
        hint: (a) => (db(a) ? "aws rds describe-db-instances --db-instance-identifier shop-db --query 'DBInstances[].[DBInstanceStatus,MultiAZ,AvailabilityZone,SecondaryAvailabilityZone,Endpoint.Address]' --output text" : createDb(a)),
        check: (a, r) => verb(r) === "rds describe-db-instances" && db(a)?.status === "available" && !!db(a)?.multiAz,
        learned: "available: Multi-AZ with the primary in one AZ and a synchronous standby in the other, one DNS endpoint, encrypted storage, backups for point-in-time restore. The password is in Secrets Manager (see aws secretsmanager list-secrets). You never log in to the server itself.",
        quiz: { question: "RDS Multi-AZ is mainly for…", options: ["High availability (automatic failover)", "More read capacity", "Cheaper storage"], answer: 0 },
        solve: [(a) => createDb(a), { waitFor: (a) => db(a)?.status === "available" }, "aws rds describe-db-instances --db-instance-identifier shop-db --query 'DBInstances[].[DBInstanceStatus,MultiAZ,AvailabilityZone,SecondaryAvailabilityZone,Endpoint.Address]' --output text"],
    },
    {
        id: "failover",
        world: 7,
        icon: "🔄",
        title: "Failover",
        story: "Test what happens if the primary's AZ has a problem: reboot with --force-failover. RDS promotes the standby, and the endpoint name stays the same, so the app reconnects to it without changing anything.",
        goal: "Force a failover, wait until shop-db is available, and read the RDS events.",
        hint: (a) => (a.memo.failedOver ? "aws rds describe-events --source-identifier shop-db --source-type db-instance --query 'Events[].Message' --output text" : "aws rds reboot-db-instance --db-instance-identifier shop-db --force-failover"),
        check: (a, r) => {
            if (r?.extra?.failover && !a.memo.failedOver) a.memo.failedOver = { az: db(a)?.az };
            return !!a.memo.failedOver && verb(r) === "rds describe-events" && !!(r?.extra.events as string[] | undefined)?.includes("Multi-AZ instance failover completed") && db(a)?.az !== a.memo.failedOver.az;
        },
        learned: "The primary moved to the other AZ in about a minute or two. That's Multi-AZ doing its job, automatically, during real failures too. Multi-AZ isn't for scaling: the standby takes no traffic.",
        quiz: { question: "After a Multi-AZ failover, the application…", options: ["Keeps using the same endpoint", "Needs a new endpoint", "Must restore a backup"], answer: 0 },
        solve: ["aws rds reboot-db-instance --db-instance-identifier shop-db --force-failover", { waitFor: (a) => db(a)?.status === "available" }, "aws rds describe-events --source-identifier shop-db --source-type db-instance --query 'Events[].Message' --output text"],
    },
    {
        id: "replica",
        world: 7,
        icon: "📖",
        title: "Read replicas",
        story: "The new reporting dashboard runs heavy read queries that slow down orders. A read replica gets a copy of the data (asynchronously) and serves reads, with its own endpoint.",
        goal: "Create the read replica shop-db-replica and wait until it's available.",
        hint: (a) => (a.svc.dbs.some((d) => d.id === "shop-db-replica") ? "aws rds describe-db-instances --query 'DBInstances[].[DBInstanceIdentifier,DBInstanceStatus,ReadReplicaSourceDBInstanceIdentifier]' --output text" : "aws rds create-db-instance-read-replica --db-instance-identifier shop-db-replica --source-db-instance-identifier shop-db"),
        check: (a, r) => verb(r) === "rds describe-db-instances" && a.svc.dbs.some((d) => d.id === "shop-db-replica" && d.status === "available" && d.replicaOf === "shop-db"),
        learned: "Multi-AZ for availability, read replicas for read scaling (up to 15). Replicas can also live in other Regions, and be promoted to a standalone database. Aurora does both with its shared storage.",
        quiz: { question: "Heavy read queries slow down your database. Add…", options: ["A read replica", "Multi-AZ", "A bigger subnet"], answer: 0 },
        solve: ["aws rds create-db-instance-read-replica --db-instance-identifier shop-db-replica --source-db-instance-identifier shop-db", { waitFor: (a) => a.svc.dbs.some((d) => d.id === "shop-db-replica" && d.status === "available") }, "aws rds describe-db-instances --query 'DBInstances[].[DBInstanceIdentifier,DBInstanceStatus,ReadReplicaSourceDBInstanceIdentifier]' --output text"],
    },
    {
        id: "dynamo",
        world: 7,
        icon: "⚡",
        title: "DynamoDB",
        story: "Shopping carts need very fast reads and writes at any scale, by key, with no servers: DynamoDB. Create an on-demand table keyed by orderId, write an order, and read it back.",
        goal: "Create the table Orders (PAY_PER_REQUEST), put one item, and get it by its key.",
        hint: (a) => {
            const t = a.svc.tables.find((x) => x.name === "Orders");
            if (!t) return "aws dynamodb create-table --table-name Orders --attribute-definitions AttributeName=orderId,AttributeType=S --key-schema AttributeName=orderId,KeyType=HASH --billing-mode PAY_PER_REQUEST";
            if (t.status !== "ACTIVE") return "aws dynamodb describe-table --table-name Orders --query Table.TableStatus";
            if (!t.items.length) return PUT_ITEM;
            return `aws dynamodb get-item --table-name Orders --key '{"orderId": {"S": "o-1001"}}'`;
        },
        check: (_a, r) => verb(r) === "dynamodb get-item" && !!r?.extra.item,
        learned: "No servers, no capacity planning (on-demand bills per request), single-digit millisecond reads. Items in one table can have different attributes. DynamoDB is key-value: you design around how you'll look data up.",
        quiz: { question: "Which database is serverless NoSQL key-value?", options: ["Amazon DynamoDB", "Amazon RDS", "Amazon Redshift"], answer: 0 },
        solve: ["aws dynamodb create-table --table-name Orders --attribute-definitions AttributeName=orderId,AttributeType=S --key-schema AttributeName=orderId,KeyType=HASH --billing-mode PAY_PER_REQUEST", { waitFor: (a) => a.svc.tables.some((x) => x.name === "Orders" && x.status === "ACTIVE") }, PUT_ITEM, `aws dynamodb get-item --table-name Orders --key '{"orderId": {"S": "o-1001"}}'`],
    },
    {
        id: "dbround",
        world: 7,
        icon: "🗄",
        title: "Pick the database",
        story: "The exam often describes a need and asks for the database. Answer 10 questions; you need 7 right.",
        goal: "Pass the round: 7 of 10 right.",
        hint: "RDS: managed relational. Aurora: AWS's high-performance relational. DynamoDB: serverless NoSQL. ElastiCache: in-memory cache. Redshift: data warehouse. Neptune: graph. DocumentDB: MongoDB-compatible. DMS + SCT: migrations.",
        round: { title: "Databases", pass: 7, ids: ["db-rds", "db-multiaz", "db-replica", "db-aurora", "db-dynamo", "db-elasticache", "db-redshift", "db-neptune", "db-dms", "db-srdb"] },
        check: roundDone("dbround", 7),
        learned: "Relational (RDS, Aurora), NoSQL (DynamoDB, DocumentDB, Keyspaces), in-memory (ElastiCache, MemoryDB), warehouse (Redshift), graph (Neptune), time series (Timestream), and DMS to move in.",
        quiz: { question: "Analysts run complex SQL over petabytes of history. Use…", options: ["Amazon Redshift", "Amazon DynamoDB", "Amazon ElastiCache"], answer: 0 },
        solve: [roundSolve("dbround")],
    },

    // ================= World 9: Integration, analytics & AI =================
    {
        id: "sqs",
        world: 8,
        icon: "📬",
        title: "A queue between services",
        story: "When an order comes in, the website shouldn't wait for invoices and emails to be done. It drops a message in an SQS queue, and a worker picks it up later. The worker deletes the message when it's finished; until then other workers can't see it (visibility timeout).",
        goal: "Create the queue orders, send a message, receive it, and delete it.",
        hint: (a) => {
            const q = queue(a);
            if (!q) return "aws sqs create-queue --queue-name orders";
            const m = q.messages[0];
            if (!m && !a.memo.sqsDeleted) return `aws sqs send-message --queue-url ${q.url} --message-body '{"orderId": "o-1002", "total": 18}'`;
            if (m && !m.receipt) return `aws sqs receive-message --queue-url ${q.url}`;
            if (m) return `aws sqs delete-message --queue-url ${q.url} --receipt-handle ${m.receipt}`;
            return `aws sqs get-queue-attributes --queue-url ${q.url} --attribute-names ApproximateNumberOfMessages`;
        },
        check: (a, r) => {
            if (r?.extra?.deletedMessage) a.memo.sqsDeleted = true;
            return !!r?.extra?.deletedMessage;
        },
        learned: "Producer and consumer never talk directly: if the worker is down, messages wait (up to 14 days). That's loose coupling. Standard queues are at-least-once and best-effort order; FIFO queues keep order and deliver exactly once.",
        quiz: { question: "SQS helps you…", options: ["Decouple parts of an application with a queue", "Send push notifications to phones", "Store files"], answer: 0 },
        solve: ["aws sqs create-queue --queue-name orders", (a) => `aws sqs send-message --queue-url ${queue(a)!.url} --message-body '{"orderId": "o-1002", "total": 18}'`, (a) => `aws sqs receive-message --queue-url ${queue(a)!.url}`, (a) => `aws sqs delete-message --queue-url ${queue(a)!.url} --receipt-handle ${queue(a)!.messages[0].receipt}`],
    },
    {
        id: "sns",
        world: 8,
        icon: "📣",
        title: "Fan-out with SNS",
        story: "Several teams want to know about every new order. An SNS topic pushes each message to all its subscribers: queues, Lambda functions, email, SMS. Subscribe the orders queue (you need its ARN) to a topic, publish, and read the queue.",
        goal: "Create the topic order-events, subscribe the orders queue, publish a message, and receive it from the queue.",
        hint: (a) => {
            const t = topic(a);
            const q = queue(a)!;
            if (!t) return "aws sns create-topic --name order-events";
            if (!t.subs.some((s) => s.endpoint === q.arn)) return a.memo.sawQueueArn ? `aws sns subscribe --topic-arn ${t.arn} --protocol sqs --notification-endpoint ${q.arn}` : `aws sqs get-queue-attributes --queue-url ${q.url} --attribute-names QueueArn`;
            if (!a.memo.published) return `aws sns publish --topic-arn ${t.arn} --subject "New order" --message "Order o-1003 was placed"`;
            return `aws sqs receive-message --queue-url ${q.url}`;
        },
        check: (a, r) => {
            if (verb(r) === "sqs get-queue-attributes") a.memo.sawQueueArn = true;
            if (r?.extra?.published) a.memo.published = true;
            return !!(r?.extra?.received as { body: string }[] | undefined)?.some((m) => m.body.includes('"TopicArn"') && m.body.includes("o-1003"));
        },
        learned: "The message arrived wrapped in an SNS envelope (Type, TopicArn, Message). Add more subscribers and each gets a copy: that's fan-out. In a real account the queue also needs a queue policy that lets SNS send to it.",
        quiz: { question: "One message must reach many subscribers at once. Use…", options: ["Amazon SNS", "One SQS queue", "Amazon S3"], answer: 0 },
        solve: ["aws sns create-topic --name order-events", (a) => `aws sqs get-queue-attributes --queue-url ${queue(a)!.url} --attribute-names QueueArn`, (a) => `aws sns subscribe --topic-arn ${topic(a)!.arn} --protocol sqs --notification-endpoint ${queue(a)!.arn}`, (a) => `aws sns publish --topic-arn ${topic(a)!.arn} --subject "New order" --message "Order o-1003 was placed"`, (a) => `aws sqs receive-message --queue-url ${queue(a)!.url}`],
    },
    {
        id: "eventbridge",
        world: 8,
        icon: "🚌",
        title: "React to events",
        story: "Operations wants a message whenever an EC2 instance is terminated. AWS services send events to Amazon EventBridge; a rule with an event pattern (ec2-terminated.json) picks the ones you care about and sends them to a target, here the order-events topic. Then terminate a web-asg instance.",
        goal: "Create the rule, target the topic, terminate a web-asg instance, and receive the event from the orders queue.",
        files: { "ec2-terminated.json": EC2_PATTERN },
        hint: (a) => {
            const r = a.svc.rules.find((x) => x.name === "ec2-terminated");
            if (!r) return "aws events put-rule --name ec2-terminated --event-pattern file://ec2-terminated.json";
            if (!r.targets.length) return `aws events put-targets --rule ec2-terminated --targets Id=ops-topic,Arn=${topic(a)!.arn}`;
            if (!a.memo.ebKilled) return `aws ec2 terminate-instances --instance-ids ${asgRunning(a)[0]?.id}`;
            return `aws sqs receive-message --queue-url ${queue(a)!.url} --max-number-of-messages 5`;
        },
        check: (a, r) => {
            if (verb(r) === "ec2 terminate-instances" && a.svc.rules.some((x) => x.name === "ec2-terminated" && x.targets.length)) a.memo.ebKilled = true;
            return !!(r?.extra?.received as { body: string }[] | undefined)?.some((m) => m.body.includes("EC2 Instance State-change Notification") && m.body.includes("terminated"));
        },
        learned: "terminated → EventBridge → SNS → SQS, with no code. EventBridge rules can also run on a schedule (cron or rate), and take events from SaaS partners and your own apps. Auto Scaling replaced the instance anyway.",
        quiz: { question: "Which service routes events from AWS services to targets based on rules?", options: ["Amazon EventBridge", "AWS CloudTrail", "Amazon SQS"], answer: 0 },
        solve: ["aws events put-rule --name ec2-terminated --event-pattern file://ec2-terminated.json", (a) => `aws events put-targets --rule ec2-terminated --targets Id=ops-topic,Arn=${topic(a)!.arn}`, (a) => `aws ec2 terminate-instances --instance-ids ${asgRunning(a)[0].id}`, { waitFor: (a) => queue(a)!.messages.some((m) => m.body.includes("terminated") && m.invisibleUntil <= a.now) }, (a) => `aws sqs receive-message --queue-url ${queue(a)!.url} --max-number-of-messages 5`],
    },
    {
        id: "athena",
        world: 8,
        icon: "🔎",
        title: "SQL on S3 with Athena",
        story: `Finance wants revenue numbers, and they're CSV files in ${BUCKET}/2025/. Amazon Athena runs SQL directly on files in S3, with nothing to load and no servers; a table in the AWS Glue Data Catalog (reports) describes the columns. You pay per data scanned.`,
        goal: "Find the months with revenue above 130, highest first, with Athena.",
        setup: (a) => {
            if (!a.svc.glue.some((t) => t.name === "reports")) a.svc.glue.push({ db: "default", name: "reports", location: `s3://${BUCKET}/2025/`, columns: [{ name: "month", type: "string" }, { name: "revenue", type: "int" }] });
        },
        hint: (a) => {
            const q = [...a.svc.queries].reverse().find((x) => /reports/i.test(x.sql));
            if (!q) return ATHENA_QUERY;
            if (q.state !== "SUCCEEDED") return `aws athena get-query-execution --query-execution-id ${q.id} --query QueryExecution.Status.State`;
            return `aws athena get-query-results --query-execution-id ${q.id}`;
        },
        check: (_a, r) => verb(r) === "athena get-query-results" && !!(r?.extra.rows as string[][] | undefined)?.some((row) => row[0] === "mar"),
        learned: "Serverless SQL on files: mar 160, feb 135. Athena wrote the results to S3 too. Glue crawlers can build the catalog for you; columnar formats like Parquet make queries scan (and cost) far less.",
        quiz: { question: "Which service runs SQL directly on data in S3?", options: ["Amazon Athena", "Amazon RDS", "Amazon DynamoDB"], answer: 0 },
        solve: [ATHENA_QUERY, { waitFor: (a) => a.svc.queries.some((x) => x.state === "SUCCEEDED") }, (a) => `aws athena get-query-results --query-execution-id ${a.svc.queries[a.svc.queries.length - 1].id}`],
    },
    {
        id: "aiapis",
        world: 8,
        icon: "🤖",
        title: "AI with one API call",
        story: "You don't need to train models for common AI tasks: AWS has pre-trained ones behind an API. Use Amazon Comprehend to find the sentiment of a customer review, and Amazon Translate to send a shipping message to Japanese customers.",
        goal: "Detect the sentiment of a review with Comprehend, then translate \"Your order has shipped.\" into Japanese.",
        hint: (a) => (a.memo.sentiment ? `aws translate translate-text --source-language-code en --target-language-code ja --text "Your order has shipped."` : `aws comprehend detect-sentiment --language-code en --text "Delivery was late and the box was broken"`),
        check: (a, r) => {
            if (r?.extra?.sentiment) a.memo.sentiment = r.extra.sentiment;
            return !!a.memo.sentiment && verb(r) === "translate translate-text" && r?.extra.target === "ja" && !!r.extra.translated;
        },
        learned: "NEGATIVE with high confidence, and ご注文の商品は発送されました。 Other ready-made AI services: Rekognition (images), Transcribe (speech to text), Polly (text to speech), Textract (documents), Lex (chatbots). For your own models: SageMaker AI; for generative AI: Amazon Bedrock and Amazon Q.",
        quiz: { question: "Which service detects sentiment in text?", options: ["Amazon Comprehend", "Amazon Polly", "Amazon Rekognition"], answer: 0 },
        solve: [`aws comprehend detect-sentiment --language-code en --text "Delivery was late and the box was broken"`, `aws translate translate-text --source-language-code en --target-language-code ja --text "Your order has shipped."`],
    },
    {
        id: "integround",
        world: 8,
        icon: "🧩",
        title: "Integration, analytics & AI, exam style",
        story: "Lots of services, one line each. Answer 12 questions; you need 8 right.",
        goal: "Pass the round: 8 of 12 right.",
        hint: "SQS queue, SNS pub/sub, EventBridge events, Step Functions workflows, MQ for existing brokers. Athena SQL on S3, Glue ETL/catalog, Kinesis streaming, QuickSight dashboards, EMR Spark/Hadoop, OpenSearch search. SageMaker AI own models, Bedrock generative AI, Rekognition/Transcribe/Polly/Textract/Comprehend/Lex.",
        round: { title: "Integration, analytics & AI", pass: 8, ids: ["i-sns", "i-eventbridge", "i-stepfn", "i-mq", "a-glue", "a-kinesis", "a-quicksight", "a-emr", "ai-sagemaker", "ai-bedrock", "ai-services", "ai-lex"] },
        check: roundDone("integround", 8),
        learned: "That's the last of the big service families in the Technology domain. Worlds 10-12 cover management, architecture and migration, and billing.",
        quiz: { question: "A workflow with retries and branches across Lambda functions: use…", options: ["AWS Step Functions", "Amazon SQS", "Amazon Kinesis"], answer: 0 },
        solve: [roundSolve("integround")],
    },
    // ================= World 10: Management & governance =================
    {
        id: "alarm",
        world: 9,
        icon: "🚨",
        title: "A CloudWatch alarm",
        story: "CloudWatch collects metrics from every service, for free at the basic level. Look at web-asg's average CPU, then make an alarm that tells the on-call team (an SNS topic, ops-alerts) when it stays above 70% for 2 minutes. Then send heavy traffic with hey and watch it fire.",
        goal: "Read web-asg's CPU metric, create the ops-alerts topic and the alarm high-cpu, start the load, and see the alarm in the ALARM state.",
        hint: (a) => {
            if (!a.memo.sawCpu) return cpuStats(a);
            if (!a.svc.topics.some((t) => t.arn === OPS_TOPIC)) return "aws sns create-topic --name ops-alerts";
            if (!alarm(a)) return PUT_ALARM;
            if (alarm(a)!.state !== "ALARM" && !(a.net.load && a.now < a.net.load.until && a.net.load.rps >= 3200)) return `hey -z 5m -c 200 http://${lb(a)!.dns}/`;
            return DESCRIBE_ALARM;
        },
        check: (a, r) => {
            if (verb(r) === "cloudwatch get-metric-statistics" && (r?.extra.datapoints ?? 0) > 0) a.memo.sawCpu = true;
            return !!a.memo.sawCpu && verb(r) === "cloudwatch describe-alarms" && !!(r?.extra.alarms as { name: string; state: string; actions: string[] }[] | undefined)?.some((x) => x.name === "high-cpu" && x.state === "ALARM" && x.actions.includes(OPS_TOPIC));
        },
        learned: "\"Threshold Crossed: 2 datapoints … were greater than the threshold (70.0)\", and the alarm published to ops-alerts (see describe-alarm-history). Subscribe an email address or a chat channel to the topic and people get paged. Alarms can also scale an Auto Scaling group or stop, reboot or recover an instance.",
        quiz: { question: "Which service watches metrics and raises alarms?", options: ["Amazon CloudWatch", "AWS CloudTrail", "AWS Config"], answer: 0 },
        solve: [(a) => cpuStats(a), "aws sns create-topic --name ops-alerts", PUT_ALARM, (a) => `hey -z 5m -c 200 http://${lb(a)!.dns}/`, { waitFor: (a) => alarm(a)?.state === "ALARM" }, { waitFor: (a) => alarm(a)?.state === "ALARM" }, DESCRIBE_ALARM],
    },
    {
        id: "logs",
        world: 9,
        icon: "📜",
        title: "CloudWatch Logs",
        story: "Everything a Lambda function prints goes to CloudWatch Logs, plus a START, END and REPORT line for every invocation, in the log group /aws/lambda/hello. By default logs are kept forever, and you pay for the storage. Invoke hello, read its log, and keep it for 30 days only.",
        goal: "Invoke hello, tail its log group, set a 30-day retention, and list the log groups.",
        hint: (a) => {
            if (!a.memo.invokedForLogs) return INVOKE;
            if (!a.memo.sawLogs) return "aws logs tail /aws/lambda/hello";
            if (a.mg.logRetention["/aws/lambda/hello"] !== 30) return "aws logs put-retention-policy --log-group-name /aws/lambda/hello --retention-in-days 30";
            return "aws logs describe-log-groups --log-group-name-prefix /aws/lambda/ --query 'logGroups[].[logGroupName,retentionInDays]' --output text";
        },
        check: (a, r) => {
            if (verb(r) === "lambda invoke" && r?.ok) a.memo.invokedForLogs = true;
            if (verb(r) === "logs tail" && (r?.extra.events ?? 0) > 0 && a.memo.invokedForLogs) a.memo.sawLogs = true;
            return !!a.memo.sawLogs && a.mg.logRetention["/aws/lambda/hello"] === 30 && verb(r) === "logs describe-log-groups";
        },
        learned: "The REPORT line shows the duration, the billed duration and the memory used: what Lambda charges for. Logs older than 30 days are now deleted automatically. CloudWatch Logs Insights queries logs with a SQL-like language, and metric filters turn log lines (like ERROR) into metrics you can alarm on.",
        quiz: { question: "Where does a Lambda function's output go by default?", options: ["Amazon CloudWatch Logs", "Amazon S3", "AWS CloudTrail"], answer: 0 },
        solve: [INVOKE, "aws logs tail /aws/lambda/hello", "aws logs put-retention-policy --log-group-name /aws/lambda/hello --retention-in-days 30", "aws logs describe-log-groups --log-group-name-prefix /aws/lambda/ --query 'logGroups[].[logGroupName,retentionInDays]' --output text"],
    },
    {
        id: "cfn",
        world: 9,
        icon: "📐",
        title: "Infrastructure as code",
        story: "Every Region needs the same audit setup: a versioned bucket and a queue. Built by hand twice, the two would drift apart. audit.yaml (in Files) describes it as an AWS CloudFormation template. Deploy it as a stack in Tokyo, and again in Ireland (eu-west-1). Same template, same result.",
        goal: "Deploy audit.yaml as the stack audit in ap-northeast-1 and in eu-west-1, then list the resources of the Ireland stack.",
        files: { "audit.yaml": AUDIT_YAML },
        hint: (a) => {
            if (!stackIn(a, TOKYO)) return "aws cloudformation deploy --template-file audit.yaml --stack-name audit";
            if (!stackIn(a, "eu-west-1")) return "aws cloudformation deploy --template-file audit.yaml --stack-name audit --region eu-west-1";
            return "aws cloudformation describe-stack-resources --stack-name audit --region eu-west-1 --query 'StackResources[].[LogicalResourceId,ResourceType,PhysicalResourceId,ResourceStatus]' --output text";
        },
        check: (a, r) => !!stackIn(a, TOKYO) && !!stackIn(a, "eu-west-1") && verb(r) === "cloudformation describe-stack-resources" && !!r?.ok,
        learned: "Two identical stacks from one template. The bucket name has ${AWS::Region} and ${AWS::AccountId} in it because bucket names are global: a fixed name would fail in the second Region and the stack would roll back. Change the template and deploy again to update; delete the stack to remove what it made. The AWS CDK lets you write the same thing in TypeScript or Python.",
        quiz: { question: "Which service creates AWS resources from a template?", options: ["AWS CloudFormation", "AWS Config", "AWS Systems Manager"], answer: 0 },
        solve: ["aws cloudformation deploy --template-file audit.yaml --stack-name audit", "aws cloudformation deploy --template-file audit.yaml --stack-name audit --region eu-west-1", "aws cloudformation describe-stack-resources --stack-name audit --region eu-west-1 --query 'StackResources[].[LogicalResourceId,ResourceType,PhysicalResourceId,ResourceStatus]' --output text"],
    },
    {
        id: "runcommand",
        world: 9,
        icon: "🛠",
        title: "Patch without SSH",
        story: "A security fix for OpenSSL is out. Instead of logging in to every server, AWS Systems Manager Run Command runs a script on many instances at once, picked by tag, with no SSH keys and no open port 22. (Amazon Linux comes with the SSM Agent; in this account the instances also have a role that lets it talk to Systems Manager.)",
        goal: "List the managed instances, run dnf -y upgrade --security on every web-asg instance by tag, and check that each one succeeded.",
        hint: (a) => {
            if (!a.memo.sawManaged) return "aws ssm describe-instance-information --query 'InstanceInformationList[].[InstanceId,PingStatus,PlatformName,IPAddress]' --output text";
            const x = patchCmd(a);
            return x ? invocations(x.id) : SEND_PATCH;
        },
        check: (a, r) => {
            if (verb(r) === "ssm describe-instance-information" && (r?.extra.managed?.length ?? 0) > 0) a.memo.sawManaged = true;
            const inv = r?.extra.invocations as { status: string }[] | undefined;
            return !!a.memo.sawManaged && verb(r) === "ssm list-command-invocations" && !!inv && inv.length >= 2 && inv.every((x) => x.status === "Success") && !!patchCmd(a);
        },
        learned: "Every web server upgraded nginx and openssl-libs, and you never opened SSH. Patch Manager does this on a schedule, Session Manager gives you a shell without SSH or a bastion host, and Parameter Store keeps configuration values and secrets. All of them are part of Systems Manager.",
        quiz: { question: "How can you run a command on 50 instances without SSH?", options: ["Systems Manager Run Command", "CloudFormation", "Amazon Inspector"], answer: 0 },
        solve: ["aws ssm describe-instance-information --query 'InstanceInformationList[].[InstanceId,PingStatus,PlatformName,IPAddress]' --output text", SEND_PATCH, { waitFor: (a) => !!patchCmd(a)?.runs.every((x) => x.status === "Success") }, (a) => invocations(patchCmd(a)!.id)],
    },
    {
        id: "org",
        world: 9,
        icon: "🏢",
        title: "AWS Organizations",
        story: "The team wants a sandbox to experiment in, with no risk to production. Accounts are the strongest boundary AWS has. Create an organization (your account becomes the management account) and a new member account for the sandbox. You still get one bill for all of them: consolidated billing.",
        goal: "Create the organization, create the account sandbox (sandbox@example.com), and list the accounts once it's ready.",
        hint: (a) => {
            const o = a.mg.org;
            if (!o) return "aws organizations create-organization --feature-set ALL";
            const req = o.requests.find((x) => x.name === "sandbox");
            if (!req) return "aws organizations create-account --email sandbox@example.com --account-name sandbox";
            if (req.state !== "SUCCEEDED") return `aws organizations describe-create-account-status --create-account-request-id ${req.id}`;
            return "aws organizations list-accounts --query 'Accounts[].[Name,Id,Email,JoinedMethod]' --output text";
        },
        check: (_a, r) => verb(r) === "organizations list-accounts" && !!(r?.extra.accounts as string[] | undefined)?.includes("sandbox"),
        learned: "Two accounts, one organization: yours (the management account, which pays the bill) and sandbox. Consolidated billing also adds up usage across accounts for volume discounts, and shares Reserved Instance and Savings Plans discounts. Use separate accounts for production, development and experiments.",
        quiz: { question: "Which feature gives several AWS accounts a single bill?", options: ["Consolidated billing in AWS Organizations", "AWS Budgets", "Cost allocation tags"], answer: 0 },
        solve: ["aws organizations create-organization --feature-set ALL", "aws organizations create-account --email sandbox@example.com --account-name sandbox", { waitFor: (a) => !!sandbox(a) }, "aws organizations list-accounts --query 'Accounts[].[Name,Id,Email,JoinedMethod]' --output text"],
    },
    {
        id: "scp",
        world: 9,
        icon: "🚧",
        title: "Service control policies",
        story: "Guardrails for the sandbox: it may only use Tokyo. A service control policy (SCP) sets the most that any user or role in an account may do, even its administrators. Put sandbox in an organizational unit (OU) called Sandbox, turn on SCPs, and attach only-tokyo.json to the OU.",
        goal: "Create the Sandbox OU, move sandbox into it, enable SCPs, create the only-tokyo policy and attach it to the OU, then list the OU's policies.",
        files: { "only-tokyo.json": ONLY_TOKYO },
        hint: (a) => {
            const o = a.mg.org!;
            const ou = sandboxOu(a);
            if (!ou) return `aws organizations create-organizational-unit --parent-id ${o.rootId} --name Sandbox`;
            if (sandbox(a)?.parent !== ou.id) return `aws organizations move-account --account-id ${sandbox(a)?.id} --source-parent-id ${o.rootId} --destination-parent-id ${ou.id}`;
            if (!o.scpEnabled) return `aws organizations enable-policy-type --root-id ${o.rootId} --policy-type SERVICE_CONTROL_POLICY`;
            const p = o.policies.find((x) => x.name === "only-tokyo");
            if (!p) return 'aws organizations create-policy --name only-tokyo --type SERVICE_CONTROL_POLICY --description "Sandbox may only use Tokyo" --content file://only-tokyo.json';
            if (!p.targets.includes(ou.id)) return `aws organizations attach-policy --policy-id ${p.id} --target-id ${ou.id}`;
            return `aws organizations list-policies-for-target --target-id ${ou.id} --filter SERVICE_CONTROL_POLICY --query 'Policies[].[Name,Id,AwsManaged]' --output text`;
        },
        check: (a, r) => {
            const ou = sandboxOu(a);
            return !!ou && sandbox(a)?.parent === ou.id && verb(r) === "organizations list-policies-for-target" && r?.extra.target === ou.id && !!(r.extra.policies as string[]).includes("only-tokyo");
        },
        learned: "The OU has FullAWSAccess (attached everywhere when SCPs are turned on) and only-tokyo. An SCP never grants anything: IAM policies still have to allow an action, and the SCP can only take permissions away. SCPs don't apply to the management account. AWS Control Tower sets up accounts, OUs and guardrails like this for you (a landing zone).",
        quiz: { question: "A service control policy can…", options: ["Limit what every user and role in member accounts can do", "Give a user extra permissions", "Encrypt data in an account"], answer: 0 },
        solve: [
            (a) => `aws organizations create-organizational-unit --parent-id ${a.mg.org!.rootId} --name Sandbox`,
            (a) => `aws organizations move-account --account-id ${sandbox(a)!.id} --source-parent-id ${a.mg.org!.rootId} --destination-parent-id ${sandboxOu(a)!.id}`,
            (a) => `aws organizations enable-policy-type --root-id ${a.mg.org!.rootId} --policy-type SERVICE_CONTROL_POLICY`,
            'aws organizations create-policy --name only-tokyo --type SERVICE_CONTROL_POLICY --description "Sandbox may only use Tokyo" --content file://only-tokyo.json',
            (a) => `aws organizations attach-policy --policy-id ${a.mg.org!.policies.find((x) => x.name === "only-tokyo")!.id} --target-id ${sandboxOu(a)!.id}`,
            (a) => `aws organizations list-policies-for-target --target-id ${sandboxOu(a)!.id} --filter SERVICE_CONTROL_POLICY --query 'Policies[].[Name,Id,AwsManaged]' --output text`,
        ],
    },
    {
        id: "govround",
        world: 9,
        icon: "🧭",
        title: "Management & governance, exam style",
        story: "Answer 10 questions on monitoring, operations and governance; you need 7 right.",
        goal: "Pass the round: 7 of 10 right.",
        hint: "CloudWatch: metrics, alarms, logs. CloudTrail: who called which API. Config: resource settings over time. CloudFormation/CDK: infrastructure as code. Systems Manager: run commands, patch, sessions, parameters. Organizations + SCPs, Control Tower, Service Catalog.",
        round: { title: "Management & governance", pass: 7, ids: ["g-cloudwatch", "g-cwlogs", "s-cloudtrail", "g-cfn", "g-cdk", "g-ssm", "g-org", "g-scp", "g-controltower", "g-servicecatalog"] },
        check: roundDone("govround", 7),
        learned: "Monitoring (CloudWatch), auditing (CloudTrail, Config), automation (CloudFormation, Systems Manager) and multi-account governance (Organizations, Control Tower) come up all over the exam.",
        quiz: { question: "Which service sets up a multi-account environment with guardrails?", options: ["AWS Control Tower", "AWS Trusted Advisor", "Amazon Inspector"], answer: 0 },
        solve: [roundSolve("govround")],
    },

    // ================= World 11: Architecture & migration =================
    {
        id: "cloudfront",
        world: 10,
        icon: "🌐",
        title: "CloudFront at the edge",
        story: "Customers now come from all over the world. Amazon CloudFront serves the shop from hundreds of edge locations close to them and caches the pages, so many requests never reach your servers in Tokyo. Put a distribution in front of shop-alb.",
        goal: "Create a CloudFront distribution for the load balancer, wait until it's Deployed, and get a cache hit (x-cache: Hit from cloudfront).",
        hint: (a) => {
            const d = dist(a);
            if (!d) return `aws cloudfront create-distribution --origin-domain-name ${lb(a)!.dns} --default-root-object index.html`;
            if (d.status !== "Deployed") return `aws cloudfront get-distribution --id ${d.id} --query 'Distribution.[Status,DomainName]' --output text`;
            return `curl -I https://${d.domain}`;
        },
        check: (a, r) => r?.tool === "curl" && r.extra.http?.cache === "Hit" && r.extra.http?.host === dist(a)?.domain,
        learned: "The first request was a Miss (CloudFront fetched the page from the load balancer); the next one was a Hit, served from the edge location (x-amz-cf-pop) without touching your servers. CloudFront also gives you HTTPS, AWS Shield Standard against DDoS, and AWS WAF if you add it. Changed a page? aws cloudfront create-invalidation --paths '/*'.",
        quiz: { question: "What makes a website faster for users far from its Region?", options: ["Amazon CloudFront", "A larger EC2 instance", "Amazon EBS"], answer: 0 },
        solve: [(a) => `aws cloudfront create-distribution --origin-domain-name ${lb(a)!.dns} --default-root-object index.html`, { waitFor: (a) => dist(a)?.status === "Deployed" }, (a) => `curl -I https://${dist(a)!.domain}`, (a) => `curl -I https://${dist(a)!.domain}`],
    },
    {
        id: "backup",
        world: 10,
        icon: "💾",
        title: "AWS Backup",
        story: "Backups made by hand get forgotten. AWS Backup backs up many services on a schedule, from one place: a vault (where backups are kept), a plan (when, and for how long) and a selection (what). Make a daily plan for the shop database and file systems, then run one backup now to be sure it works.",
        goal: "Create the vault shop-vault, the plan from backup-plan.json, the selection from backup-selection.json, start an on-demand backup of shop-db, and see the completed recovery point.",
        files: { "backup-plan.json": BACKUP_PLAN, "backup-selection.json": BACKUP_SELECTION },
        hint: (a) => {
            const m = a.mg;
            if (!m.vaults.some((v) => v.name === "shop-vault")) return "aws backup create-backup-vault --backup-vault-name shop-vault";
            const p = m.plans.find((x) => x.name === "shop-daily");
            if (!p) return "aws backup create-backup-plan --backup-plan file://backup-plan.json";
            if (!m.selections.some((s) => s.planId === p.id)) return `aws backup create-backup-selection --backup-plan-id ${p.id} --backup-selection file://backup-selection.json`;
            if (!m.jobs.some((j) => j.resourceType === "RDS")) return START_BACKUP;
            if (!m.jobs.some((j) => j.resourceType === "RDS" && j.state === "COMPLETED")) return "aws backup list-backup-jobs --query 'BackupJobs[].[ResourceType,State,PercentDone]' --output text";
            return "aws backup list-recovery-points-by-backup-vault --backup-vault-name shop-vault --query 'RecoveryPoints[].[ResourceType,Status,RecoveryPointArn]' --output text";
        },
        check: (a, r) => {
            const p = a.mg.plans.find((x) => x.name === "shop-daily");
            return !!p && a.mg.selections.some((s) => s.planId === p.id) && verb(r) === "backup list-recovery-points-by-backup-vault" && !!(r?.extra.points as { type: string }[] | undefined)?.some((x) => x.type === "RDS");
        },
        learned: "One completed recovery point now, and a backup of the database and every EFS file system each night at 18:00 UTC, kept for 35 days. AWS Backup can also copy backups to another Region or account, and lock a vault so nobody (not even root) can delete backups early. That covers the backup-and-restore disaster recovery strategy.",
        quiz: { question: "Which service manages backups across RDS, EFS, DynamoDB and EBS from one place?", options: ["AWS Backup", "Amazon S3 Glacier", "AWS Storage Gateway"], answer: 0 },
        solve: [
            "aws backup create-backup-vault --backup-vault-name shop-vault",
            "aws backup create-backup-plan --backup-plan file://backup-plan.json",
            (a) => `aws backup create-backup-selection --backup-plan-id ${a.mg.plans.find((x) => x.name === "shop-daily")!.id} --backup-selection file://backup-selection.json`,
            START_BACKUP,
            { waitFor: (a) => a.mg.jobs.some((j) => j.resourceType === "RDS" && j.state === "COMPLETED") },
            "aws backup list-recovery-points-by-backup-vault --backup-vault-name shop-vault --query 'RecoveryPoints[].[ResourceType,Status,RecoveryPointArn]' --output text",
        ],
    },
    {
        id: "wellarch",
        world: 10,
        icon: "🏛",
        title: "A Well-Architected review",
        story: "The AWS Well-Architected Tool reviews a workload against the six pillars of the Well-Architected Framework, question by question, and shows where the risks are. Review the shop's Reliability pillar, answering honestly from what you've built in this course.",
        goal: "Create the workload shop, answer the three Reliability questions, and get a review with no high risks and nothing unanswered in Reliability.",
        hint: (a) => {
            const w = workload(a);
            if (!w) return CREATE_WORKLOAD;
            if (!a.memo.sawWaQuestions) return `aws wellarchitected list-answers --workload-id ${w.id} --lens-alias wellarchitected --pillar-id reliability --query 'AnswerSummaries[].[QuestionId,Risk,QuestionTitle]' --output text`;
            const next = REL_ANSWERS.find(([q]) => !w.answers[q]);
            if (next) return answerCmd(w.id, next[0], next[1]);
            return LENS_REVIEW(w.id);
        },
        check: (a, r) => {
            if (verb(r) === "wellarchitected list-answers" && r?.extra.pillar === "reliability") a.memo.sawWaQuestions = true;
            const rel = (r?.extra.review as Record<string, Record<string, number>> | undefined)?.reliability;
            return verb(r) === "wellarchitected get-lens-review" && !!rel && rel.HIGH === 0 && rel.UNANSWERED === 0;
        },
        learned: "Reliability: no high risks, but two medium ones. You've never tested restoring a backup, and the shop runs in one Region. Medium risks are items to improve, not failures. The other five pillars are still to review: Operational Excellence, Security, Performance Efficiency, Cost Optimization and Sustainability.",
        quiz: { question: "Which tool reviews your workload against the Well-Architected pillars?", options: ["AWS Well-Architected Tool", "AWS Trusted Advisor", "AWS Config"], answer: 0 },
        solve: [CREATE_WORKLOAD, (a) => `aws wellarchitected list-answers --workload-id ${workload(a)!.id} --lens-alias wellarchitected --pillar-id reliability --query 'AnswerSummaries[].[QuestionId,Risk,QuestionTitle]' --output text`, ...REL_ANSWERS.map(([q, picks]) => (a: AwsAccount) => answerCmd(workload(a)!.id, q, picks)), (a) => LENS_REVIEW(workload(a)!.id)],
    },
    {
        id: "waround",
        world: 10,
        icon: "📏",
        title: "Well-Architected & CAF, exam style",
        story: "Answer 10 questions on the Well-Architected Framework, the Cloud Adoption Framework and disaster recovery; you need 7 right.",
        goal: "Pass the round: 7 of 10 right.",
        hint: "Six pillars and their design principles. CAF perspectives: Business, People, Governance (business side); Platform, Security, Operations (technical side). DR from cheapest to fastest: backup and restore, pilot light, warm standby, multi-site active/active. RPO = data you can lose, RTO = time to recover.",
        round: { title: "Well-Architected & CAF", pass: 7, ids: ["w-pillars", "w-opex", "w-security", "w-perf", "w-cost", "w-sustain", "w-caf", "w-cafbiz", "w-dr", "w-rpo"] },
        check: roundDone("waround", 7),
        learned: "The Well-Architected Framework is how AWS thinks about good architecture, the CAF is how it thinks about moving an organization to the cloud, and both are in the Cloud Concepts domain.",
        quiz: { question: "Which DR strategy keeps a scaled-down but fully working copy running all the time?", options: ["Warm standby", "Backup and restore", "Pilot light"], answer: 0 },
        solve: [roundSolve("waround")],
    },
    {
        id: "miground",
        world: 10,
        icon: "🚚",
        title: "Migration, exam style",
        story: "A company wants to move 200 servers to AWS. Answer 10 questions on the migration strategies (the 7 Rs) and the services that help; you need 7 right.",
        goal: "Pass the round: 7 of 10 right.",
        hint: "Rehost = lift and shift (Application Migration Service). Replatform = small changes (e.g. to RDS). Refactor = rebuild cloud-native. Repurchase = switch to SaaS. Retire, Retain, Relocate. DMS moves databases, DataSync moves files, Snowball moves data offline, Migration Hub tracks it all.",
        round: { title: "Migration", pass: 7, ids: ["m-rehost", "m-replatform", "m-refactor", "m-repurchase", "m-retire", "m-mgn", "m-dms", "m-datasync", "m-hub", "m-evaluator"] },
        check: roundDone("miground", 7),
        learned: "Most migrations mix strategies: rehost first to get out of the data center, then replatform and refactor the parts that matter. The exam asks you to match a scenario to the R and the service.",
        quiz: { question: "Moving a server to EC2 without changing it is called…", options: ["Rehosting (lift and shift)", "Refactoring", "Repurchasing"], answer: 0 },
        solve: [roundSolve("miground")],
    },

    // ================= World 12: Billing, pricing & support =================
    {
        id: "costexplorer",
        world: 11,
        icon: "🔍",
        title: "Why did the bill double?",
        story: "Finance noticed that February's bill was almost twice January's. AWS Cost Explorer shows where the money goes. Group the last two months by service, then by Region, find what is running where nobody looks, and stop it.",
        goal: "Compare January and February by service and by Region in Cost Explorer, find the forgotten instances, and terminate them.",
        setup: (a) => {
            seedBill(a);
            for (let k = 0; k < 3; k++) launchInstance(a, { region: "us-east-1", type: "m7i.large", ami: AL2023, tags: { Name: "load-test", Team: "data" } });
        },
        hint: (a) => {
            if (!a.memo.ceService) return ceBy("SERVICE");
            if (!a.memo.ceRegion) return ceBy("REGION");
            if (!a.memo.sawUse1) return "aws ec2 describe-instances --region us-east-1 --query 'Reservations[].Instances[].[InstanceId,InstanceType,State.Name,LaunchTime]' --output text";
            const live = loadTest(a).filter((i) => i.state !== "terminated" && i.state !== "shutting-down");
            return live.length ? `aws ec2 terminate-instances --region us-east-1 --instance-ids ${live.map((i) => i.id).join(" ")}` : "aws ec2 describe-instances --region us-east-1 --query 'Reservations[].Instances[].[InstanceId,State.Name]' --output text";
        },
        check: (a, r) => {
            if (verb(r) === "ce get-cost-and-usage") {
                const g = (r?.extra.groupBy as string[] | undefined) ?? [];
                if (g.includes("DIMENSION:SERVICE")) a.memo.ceService = true;
                if (g.includes("DIMENSION:REGION")) a.memo.ceRegion = true;
            }
            if (verb(r) === "ec2 describe-instances" && r?.extra.region === "us-east-1") a.memo.sawUse1 = true;
            const lt = loadTest(a);
            return !!a.memo.ceService && !!a.memo.ceRegion && lt.length === 3 && lt.every((i) => i.state === "terminated" || i.state === "shutting-down");
        },
        learned: "Three m7i.large instances from a load test in February, in us-east-1, where nobody looks: about $220 a month. Cost Explorer shows up to 13 months back and forecasts up to 12 months ahead, grouped or filtered by service, Region, account or tag. AWS Cost Anomaly Detection would have emailed you about the spike.",
        quiz: { question: "Which tool shows your costs over time, grouped by service or Region?", options: ["AWS Cost Explorer", "AWS Pricing Calculator", "AWS Artifact"], answer: 0 },
        solve: [ceBy("SERVICE"), ceBy("REGION"), "aws ec2 describe-instances --region us-east-1 --query 'Reservations[].Instances[].[InstanceId,InstanceType,State.Name,LaunchTime]' --output text", (a) => `aws ec2 terminate-instances --region us-east-1 --instance-ids ${loadTest(a).map((i) => i.id).join(" ")}`],
    },
    {
        id: "budget",
        world: 11,
        icon: "💰",
        title: "A budget with alerts",
        story: "Cost Explorer looks back; AWS Budgets looks ahead. Make a monthly cost budget of $300 with two alerts by email: one when actual costs pass 80%, and one when the forecast for the month passes 100%.",
        goal: "Create the monthly-cost budget with both notifications, then check its actual and forecasted spend.",
        files: { "budget.json": BUDGET_JSON, "notifications.json": NOTIFY_JSON },
        hint: (a) => (a.mg.budgets.some((b) => b.name === "monthly-cost") ? DESCRIBE_BUDGETS : CREATE_BUDGET),
        check: (a, r) => verb(r) === "budgets describe-budgets" && (a.mg.budgets.find((b) => b.name === "monthly-cost")?.notifications.length ?? 0) >= 2,
        learned: "About $180 spent so far, but the forecast for March is over $300: it assumes the rest of the month looks like the first part, load test included. So the FORECASTED alert would email you today. Budgets can also track usage, and Savings Plans or Reserved Instance coverage; budget actions can apply a policy or stop instances automatically.",
        quiz: { question: "You want an email before costs go over $300 this month. Use…", options: ["AWS Budgets", "AWS Cost Explorer", "AWS Trusted Advisor"], answer: 0 },
        solve: [CREATE_BUDGET, DESCRIBE_BUDGETS],
    },
    {
        id: "costtags",
        world: 11,
        icon: "🏷",
        title: "Cost allocation tags",
        story: "Who spends what? Teammates tag their resources with Team (shop or data). Tags don't appear in billing until you activate them as cost allocation tags, in the management account.",
        goal: "List the cost allocation tags, activate Team, and see this month's costs grouped by Team.",
        setup: (a) => {
            if (!a.mg.costTags.length) a.mg.costTags.push({ key: "Team", type: "UserDefined", status: "Inactive", updated: a.now - 86400 * 40 }, { key: "Name", type: "UserDefined", status: "Inactive", updated: a.now - 86400 * 40 }, { key: "aws:createdBy", type: "AWSGenerated", status: "Inactive", updated: a.now - 86400 * 40 });
        },
        hint: (a) => {
            if (!a.memo.sawCostTags) return "aws ce list-cost-allocation-tags --query 'CostAllocationTags[].[TagKey,Type,Status]' --output text";
            if (a.mg.costTags.find((t) => t.key === "Team")?.status !== "Active") return "aws ce update-cost-allocation-tags-status --cost-allocation-tags-status TagKey=Team,Status=Active";
            return CE_TEAM;
        },
        check: (a, r) => {
            if (verb(r) === "ce list-cost-allocation-tags") a.memo.sawCostTags = true;
            const res = r?.extra.results as { Groups: { Keys: string[] }[] }[] | undefined;
            return !!a.memo.sawCostTags && verb(r) === "ce get-cost-and-usage" && !!(r?.extra.groupBy as string[]).includes("TAG:Team") && !!res?.some((x) => x.Groups.some((g) => g.Keys[0] === "Team$shop"));
        },
        learned: "Team$shop and Team$data, plus Team$ (no value) for costs without the tag. Tags apply from the moment you activate them (you can ask for a backfill of up to 12 months). This is how companies do showback and chargeback: each team sees its own share of the bill.",
        quiz: { question: "To see costs per project on the bill, you…", options: ["Tag resources and activate the tag as a cost allocation tag", "Create one VPC per project", "Use a different Region per project"], answer: 0 },
        solve: ["aws ce list-cost-allocation-tags --query 'CostAllocationTags[].[TagKey,Type,Status]' --output text", "aws ce update-cost-allocation-tags-status --cost-allocation-tags-status TagKey=Team,Status=Active", CE_TEAM],
    },
    {
        id: "regionprices",
        world: 11,
        icon: "🧮",
        title: "Prices differ by Region",
        story: "Should the new batch servers run in Tokyo or in N. Virginia? Prices are different in every Region. The AWS Price List API returns every price as data (the AWS Pricing Calculator uses the same prices). Its endpoint is only in a few Regions, so add --region us-east-1.",
        goal: "Get the On-Demand Linux price of t3.micro in ap-northeast-1 and in us-east-1.",
        hint: (a) => {
            const got = (a.memo.prices as Record<string, number> | undefined) ?? {};
            return priceCmd(got[TOKYO] === undefined ? TOKYO : "us-east-1");
        },
        check: (a, r) => {
            if (verb(r) === "pricing get-products") for (const p of (r?.extra.products as { type: string; region: string; usd: number }[] | undefined) ?? []) if (p.type === "t3.micro") a.memo.prices = { ...(a.memo.prices ?? {}), [p.region]: p.usd };
            const got = (a.memo.prices as Record<string, number> | undefined) ?? {};
            return got[TOKYO] !== undefined && got["us-east-1"] !== undefined;
        },
        learned: "$0.0136 an hour in Tokyo and $0.0104 in N. Virginia: Tokyo is about 30% more. Choose a Region for compliance, latency and the services you need first, then price. To estimate a whole architecture, use the AWS Pricing Calculator (calculator.aws): it's free and doesn't need an account.",
        quiz: { question: "Which tool estimates the monthly cost of an architecture before you build it?", options: ["AWS Pricing Calculator", "AWS Cost Explorer", "AWS Budgets"], answer: 0 },
        solve: [priceCmd(TOKYO), priceCmd("us-east-1")],
    },
    {
        id: "support",
        world: 11,
        icon: "🛟",
        title: "Support plans and Trusted Advisor",
        story: "AWS Trusted Advisor checks your account against best practices for cost, performance, security, fault tolerance, service limits and operational excellence. The core checks are free in the console, but all checks and the Support API need the Business support plan or higher. Try the API, upgrade the plan in the console (Account tab), and look at the Low Utilization Amazon EC2 Instances check.",
        goal: "Try the Trusted Advisor API on the Basic plan, change the support plan to Business, list the checks, and get the result of check Qch7DwouX1.",
        hint: (a) => {
            if (!a.memo.sawSubRequired && a.mg.support === "Basic") return TA_CHECKS;
            if (a.mg.support === "Basic") return "Account tab → 🛟 Support plan → Change to Business (support plans are changed in the console, not with the CLI)";
            if (!a.memo.sawChecks) return TA_CHECKS;
            return TA_RESULT;
        },
        check: (a, r) => {
            if (r?.extra?.error === "SubscriptionRequiredException") a.memo.sawSubRequired = true;
            if (verb(r) === "support describe-trusted-advisor-checks" && r?.ok) a.memo.sawChecks = true;
            return !!a.memo.sawSubRequired && !!a.memo.sawChecks && verb(r) === "support describe-trusted-advisor-check-result" && r?.extra.check === "Qch7DwouX1";
        },
        learned: "Business gives you 24/7 phone, chat and email with Cloud Support Engineers, a response within 1 hour when production is down, every Trusted Advisor check and the API. It costs the greater of $100 a month or a share of your AWS bill. Enterprise On-Ramp adds a pool of Technical Account Managers (TAMs), Enterprise a designated TAM. Basic (free) has account and billing help, documentation, AWS re:Post and the core checks.",
        quiz: { question: "What is the cheapest support plan with 24/7 phone access to engineers?", options: ["Business", "Developer", "Basic"], answer: 0 },
        solve: [TA_CHECKS, (a) => void a.consoleSetSupportPlan("Business"), TA_CHECKS, TA_RESULT],
    },
    {
        id: "billround",
        world: 11,
        icon: "🧾",
        title: "Billing & pricing, exam style",
        story: "Answer 12 questions on pricing, the Free Tier and the billing tools; you need 8 right.",
        goal: "Pass the round: 8 of 12 right.",
        hint: "Free Tier: always free, 12 months free, trials. Pricing Calculator estimates; Cost Explorer analyzes; Budgets alerts; Cost and Usage Report has every line item; Cost Anomaly Detection spots spikes; Compute Optimizer right-sizes; Organizations consolidates bills; Marketplace sells third-party software.",
        round: { title: "Billing & pricing", pass: 8, ids: ["bl-freetier", "bl-calculator", "bl-consolidated", "bl-volume", "bl-cur", "bl-anomaly", "bl-budgets", "bl-ce", "bl-tags", "bl-optimizer", "bl-marketplace", "bl-conductor"] },
        check: roundDone("billround", 8),
        learned: "Know which tool answers which question: estimate (Pricing Calculator), analyze (Cost Explorer), alert (Budgets, Cost Anomaly Detection), detail (Cost and Usage Report), save (Savings Plans, Reserved Instances, Spot, Compute Optimizer).",
        quiz: { question: "Which tool gives the most detailed, line-by-line billing data?", options: ["AWS Cost and Usage Report", "AWS Budgets", "The AWS Pricing Calculator"], answer: 0 },
        solve: [roundSolve("billround")],
    },
    {
        id: "supportround",
        world: 11,
        icon: "🤝",
        title: "Support, exam style",
        story: "The last round: 10 questions on support plans and where to get help; you need 7 right. Then you've covered every domain of the exam.",
        goal: "Pass the round: 7 of 10 right.",
        hint: "Basic: free, billing help, re:Post, Health Dashboard, core checks. Developer: business-hours email. Business: 24/7, < 1 h production down, all checks. Enterprise On-Ramp: pool of TAMs, < 30 min. Enterprise: designated TAM, Concierge, < 15 min. Abuse: AWS Trust & Safety. Partners: AWS Partner Network.",
        round: { title: "Support", pass: 7, ids: ["su-basic", "su-developer", "su-business", "su-tam", "su-concierge", "su-response", "su-health", "su-repost", "su-trust", "su-partner"] },
        check: roundDone("supportround", 7),
        learned: "That's the whole course: cloud concepts, security, the technology and the billing. The next step is a practice exam with 65 questions weighted like the real one.",
        quiz: { question: "Who should you contact to report that an AWS resource is used for spam?", options: ["AWS Trust & Safety", "AWS Concierge Support", "AWS Marketplace"], answer: 0 },
        solve: [roundSolve("supportround")],
    },
];

export const worldStart = (w: number) => missions.findIndex((m) => m.world === w);
