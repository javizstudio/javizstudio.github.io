// Offline AWS account simulator for AWS Captain. No React, no network.
export { AwsAccount, isoTime, type Bucket, type IamUser, type IamGroup, type IamRole, type KmsKey, type Secret, type TrailEvent, type Finding, type AccessKey } from "./account";
export { AwsShell, HELP, type ExecResult } from "./shell";
export { awsCli, CONFIG_RULES, type Line } from "./cli";
export { REGIONS, EXTRA_ZONES, ACCOUNT_ID, azsOf, regionInfo, type RegionInfo } from "./data";
export { arnOf, evaluate, AWS_MANAGED, type Identity, type PolicyDoc } from "./iam";
export { isPublicSubnet, INSTANCE_TYPES, type Instance, type NetState } from "./ec2";
export { launchInstance, publicDns, targetHealth } from "./compute";
