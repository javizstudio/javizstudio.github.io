// The fake cloud and the fake providers (aws, random, local) for the Terraform lab (no React here).
import { TfSet, UNKNOWN, deepEqual, isPlainObject } from "./eval";

export type Attrs = Record<string, unknown>;
export type Kind = "string" | "number" | "bool" | "map" | "list" | "set" | "any";

export type AttrDef = {
    kind: Kind;
    required?: boolean;
    /** Changing it means the object must be destroyed and created again ("forces replacement") */
    force?: boolean;
    /** The provider sets it. You cannot write it in your .tf file */
    out?: boolean;
    /** Optional in your file. If you leave it out the provider picks a value */
    pick?: boolean;
    defaultValue?: unknown;
};
export type BlockDef = { multi: boolean; args: Record<string, { required?: boolean }>; as: "attr" | "block" };

export interface Gen {
    hex(n: number): string;
    int(n: number): number;
    pick<T>(a: readonly T[]): T;
}

export class ProviderError extends Error {
    constructor(
        public code: string,
        public status: number,
        message: string,
    ) {
        super(message);
    }
}

export interface ResDef {
    type: string;
    provider: "aws" | "random" | "local";
    attrs: Record<string, AttrDef>;
    blocks?: Record<string, BlockDef>;
    /** Computed from other attributes. Recomputed when one of the sources changes. */
    derive?: Record<string, { from: string[]; fn: (a: Attrs) => unknown }>;
    /** Values the provider invents when the object is created (ids, addresses, random words) */
    gen?: (a: Attrs, g: Gen) => Attrs;
    /** Cloud-side rules, checked when the API call is made (not at plan time) */
    check?: (a: Attrs, cloud: Cloud, self?: Attrs) => ProviderError | null;
    /** The text Terraform puts in front of an API error, e.g. "creating S3 Bucket (name)" */
    action: (a: Attrs, op: "creating" | "updating" | "deleting") => string;
    store: "cloud" | "files" | "none";
    unique?: (a: Attrs) => string | undefined;
    importable: boolean;
}

export interface DataDef {
    type: string;
    provider: "aws";
    attrs: Record<string, AttrDef>;
    read(a: Attrs, cloud: Cloud): Attrs;
}

const ACCOUNT = "123456789012";
export const REGION = "us-east-1";
/** Bucket names that belong to someone else, so nobody can create them (S3 names are shared by the whole world). */
export const TAKEN_BUCKETS = ["logs", "data", "test", "backup", "my-bucket", "terraform", "assets"];
const REQUEST_ID = "5F6A8B21C3D4E5F6";

// ---------------------------------------------------------------- sha1 (the id of a local_file is the SHA1 of its content)

export function sha1(text: string): string {
    const bytes = new TextEncoder().encode(text);
    const bitLen = bytes.length * 8;
    const total = (((bytes.length + 8) >> 6) + 1) << 6;
    const buf = new Uint8Array(total);
    buf.set(bytes);
    buf[bytes.length] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(total - 8, Math.floor(bitLen / 2 ** 32));
    dv.setUint32(total - 4, bitLen >>> 0);
    let h0 = 0x67452301;
    let h1 = 0xefcdab89;
    let h2 = 0x98badcfe;
    let h3 = 0x10325476;
    let h4 = 0xc3d2e1f0;
    const w = new Uint32Array(80);
    const rol = (x: number, n: number) => (x << n) | (x >>> (32 - n));
    for (let off = 0; off < total; off += 64) {
        for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
        for (let i = 16; i < 80; i++) w[i] = rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
        let a = h0;
        let b = h1;
        let c = h2;
        let d = h3;
        let e = h4;
        for (let i = 0; i < 80; i++) {
            let f: number;
            let k: number;
            if (i < 20) {
                f = (b & c) | (~b & d);
                k = 0x5a827999;
            } else if (i < 40) {
                f = b ^ c ^ d;
                k = 0x6ed9eba1;
            } else if (i < 60) {
                f = (b & c) | (b & d) | (c & d);
                k = 0x8f1bbcdc;
            } else {
                f = b ^ c ^ d;
                k = 0xca62c1d6;
            }
            const t = (rol(a, 5) + f + e + k + w[i]) >>> 0;
            e = d;
            d = c;
            c = rol(b, 30) >>> 0;
            b = a;
            a = t;
        }
        h0 = (h0 + a) >>> 0;
        h1 = (h1 + b) >>> 0;
        h2 = (h2 + c) >>> 0;
        h3 = (h3 + d) >>> 0;
        h4 = (h4 + e) >>> 0;
    }
    return [h0, h1, h2, h3, h4].map((x) => x.toString(16).padStart(8, "0")).join("");
}

// ---------------------------------------------------------------- the fake cloud

export function cloneVal<T>(v: T): T {
    if (v instanceof TfSet) return new TfSet(v.items.map(cloneVal)) as T;
    if (Array.isArray(v)) return v.map(cloneVal) as T;
    if (isPlainObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cloneVal(x)])) as T;
    return v;
}

export class Cloud {
    objects = new Map<string, Attrs>();
    private key = (type: string, id: string) => `${type}/${id}`;
    has(type: string, id: string) {
        return this.objects.has(this.key(type, id));
    }
    get(type: string, id: string): Attrs | null {
        const o = this.objects.get(this.key(type, id));
        return o ? cloneVal(o) : null;
    }
    put(type: string, id: string, a: Attrs) {
        this.objects.set(this.key(type, id), cloneVal(a));
    }
    remove(type: string, id: string) {
        this.objects.delete(this.key(type, id));
    }
    /** Console change: patch some attributes of an object (a teammate clicking around in the AWS console) */
    patch(type: string, id: string, p: Attrs) {
        const o = this.objects.get(this.key(type, id));
        if (o) Object.assign(o, cloneVal(p));
    }
    list(): { type: string; id: string; attrs: Attrs }[] {
        return [...this.objects.entries()]
            .map(([k, attrs]) => {
                const i = k.indexOf("/");
                return { type: k.slice(0, i), id: k.slice(i + 1), attrs: cloneVal(attrs) };
            })
            .sort((a, b) => (a.type + a.id).localeCompare(b.type + b.id));
    }
    ofType(type: string) {
        return this.list().filter((x) => x.type === type);
    }
    clone(): Cloud {
        const c = new Cloud();
        for (const [k, v] of this.objects) c.objects.set(k, cloneVal(v));
        return c;
    }
}

// ---------------------------------------------------------------- schemas

const s = (extra: Partial<AttrDef> = {}): AttrDef => ({ kind: "string", ...extra });
const out = (kind: Kind = "string"): AttrDef => ({ kind, out: true });
const apiErr = (svc: string, op: string, e: ProviderError) => `operation error ${svc}: ${op}, https response error StatusCode: ${e.status}, RequestID: ${REQUEST_ID}, api error ${e.code}: ${e.message}`;

export const providerErrorText = (def: ResDef, op: "creating" | "updating" | "deleting", a: Attrs, e: ProviderError): string => {
    const svc = def.type.startsWith("aws_s3") ? ["S3", op === "creating" ? "CreateBucket" : "PutBucket"] : def.type === "aws_iam_user" ? ["IAM", op === "creating" ? "CreateUser" : "UpdateUser"] : def.type === "aws_instance" ? ["EC2", op === "creating" ? "RunInstances" : "ModifyInstanceAttribute"] : ["EC2", op === "creating" ? "CreateSecurityGroup" : "ModifySecurityGroupRules"];
    const op2 = def.type === "aws_s3_bucket_versioning" ? "PutBucketVersioning" : svc[1];
    return `${def.action(a, op)}: ${apiErr(svc[0], op2, e)}`;
};

const bucketOk = (n: unknown) => typeof n === "string" && /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(n);
const str = (v: unknown) => (typeof v === "string" ? v : "");

const RES: ResDef[] = [
    {
        type: "aws_s3_bucket",
        provider: "aws",
        attrs: {
            bucket: s({ force: true, pick: true }),
            force_destroy: { kind: "bool", defaultValue: false },
            tags: { kind: "map" },
            id: out(),
            arn: out(),
            bucket_domain_name: out(),
            region: out(),
        },
        derive: {
            id: { from: ["bucket"], fn: (a) => a.bucket },
            arn: { from: ["bucket"], fn: (a) => `arn:aws:s3:::${str(a.bucket)}` },
            bucket_domain_name: { from: ["bucket"], fn: (a) => `${str(a.bucket)}.s3.amazonaws.com` },
        },
        gen: (a, g) => ({ ...(a.bucket === UNKNOWN || a.bucket === undefined ? { bucket: `terraform-${g.hex(20)}` } : {}), region: REGION }),
        check: (a, cloud, self) => {
            if (!bucketOk(a.bucket)) return new ProviderError("InvalidBucketName", 400, "The specified bucket is not valid.");
            if (!self && cloud.has("aws_s3_bucket", str(a.bucket))) return new ProviderError("BucketAlreadyOwnedByYou", 409, "Your previous request to create the named bucket succeeded and you already own it.");
            if (TAKEN_BUCKETS.includes(str(a.bucket))) return new ProviderError("BucketAlreadyExists", 409, "The requested bucket name is not available. The bucket namespace is shared by all users of the system. Please select a different name and try again.");
            return null;
        },
        action: (a, op) => `${op} S3 Bucket (${str(a.bucket)})`,
        store: "cloud",
        unique: (a) => str(a.bucket),
        importable: true,
    },
    {
        type: "aws_s3_bucket_versioning",
        provider: "aws",
        attrs: { bucket: s({ force: true, required: true }), id: out() },
        blocks: { versioning_configuration: { multi: false, args: { status: { required: true } }, as: "block" } },
        derive: { id: { from: ["bucket"], fn: (a) => a.bucket } },
        check: (a, cloud) => {
            if (!cloud.has("aws_s3_bucket", str(a.bucket))) return new ProviderError("NoSuchBucket", 404, "The specified bucket does not exist");
            const st = ((a.versioning_configuration as Attrs[] | undefined) ?? [])[0]?.status;
            if (!["Enabled", "Suspended", "Disabled"].includes(str(st))) return new ProviderError("MalformedXML", 400, `The versioning status ${JSON.stringify(st)} is not valid. Use "Enabled" or "Suspended".`);
            return null;
        },
        action: (a, op) => `${op === "creating" ? "putting" : op === "updating" ? "putting" : "deleting"} S3 Bucket Versioning (${str(a.bucket)})`,
        store: "cloud",
        importable: false,
    },
    {
        type: "aws_instance",
        provider: "aws",
        attrs: {
            ami: s({ force: true, required: true }),
            instance_type: s({ required: true }),
            availability_zone: s({ force: true, pick: true }),
            subnet_id: s(),
            vpc_security_group_ids: { kind: "set" },
            tags: { kind: "map" },
            id: out(),
            arn: out(),
            private_ip: out(),
            public_ip: out(),
            instance_state: out(),
        },
        derive: { arn: { from: ["id"], fn: (a) => `arn:aws:ec2:${REGION}:${ACCOUNT}:instance/${str(a.id)}` } },
        gen: (a, g) => ({ id: `i-${g.hex(17)}`, private_ip: `10.0.${g.int(250) + 1}.${g.int(250) + 1}`, public_ip: `54.${g.int(200) + 20}.${g.int(250) + 1}.${g.int(250) + 1}`, instance_state: "running", ...(a.availability_zone === UNKNOWN || a.availability_zone === undefined ? { availability_zone: `${REGION}a` } : {}) }),
        check: (a, cloud) => {
            if (!/^ami-[0-9a-f]{8,17}$/.test(str(a.ami))) return new ProviderError("InvalidAMIID.Malformed", 400, `Invalid id: ${JSON.stringify(str(a.ami))} (expecting "ami-...")`);
            if (!/^[a-z][a-z0-9-]*\.[a-z0-9]+$/.test(str(a.instance_type))) return new ProviderError("InvalidParameterValue", 400, `Invalid value '${str(a.instance_type)}' for InstanceType.`);
            const ids = a.vpc_security_group_ids instanceof TfSet ? a.vpc_security_group_ids.items : [];
            for (const id of ids) if (!cloud.has("aws_security_group", str(id))) return new ProviderError("InvalidGroup.NotFound", 400, `The security group '${str(id)}' does not exist`);
            return null;
        },
        action: (_a, op) => `${op === "creating" ? "creating EC2 Instance" : op === "updating" ? "updating EC2 Instance" : "deleting EC2 Instance"}`,
        store: "cloud",
        importable: true,
    },
    {
        type: "aws_security_group",
        provider: "aws",
        attrs: {
            name: s({ force: true, pick: true }),
            description: s({ force: true, defaultValue: "Managed by Terraform" }),
            ingress: { kind: "list", defaultValue: [] },
            egress: { kind: "list", defaultValue: [] },
            tags: { kind: "map" },
            id: out(),
            arn: out(),
            owner_id: out(),
        },
        blocks: { ingress: { multi: true, args: {}, as: "attr" }, egress: { multi: true, args: {}, as: "attr" } },
        derive: { arn: { from: ["id"], fn: (a) => `arn:aws:ec2:${REGION}:${ACCOUNT}:security-group/${str(a.id)}` } },
        gen: (a, g) => ({ id: `sg-${g.hex(17)}`, owner_id: ACCOUNT, ...(a.name === UNKNOWN || a.name === undefined ? { name: `terraform-${g.hex(26)}` } : {}) }),
        check: (a, cloud, self) => {
            const dup = cloud.ofType("aws_security_group").find((o) => o.attrs.name === a.name && o.attrs.id !== self?.id);
            return dup ? new ProviderError("InvalidGroup.Duplicate", 400, `The security group '${str(a.name)}' already exists`) : null;
        },
        action: (a, op) => `${op === "creating" ? "creating" : op === "updating" ? "updating" : "deleting"} Security Group (${str(a.name)})`,
        store: "cloud",
        importable: true,
    },
    {
        type: "aws_iam_user",
        provider: "aws",
        attrs: {
            name: s({ required: true }),
            path: s({ defaultValue: "/" }),
            force_destroy: { kind: "bool", defaultValue: false },
            tags: { kind: "map" },
            id: out(),
            arn: out(),
            unique_id: out(),
        },
        derive: {
            id: { from: ["name"], fn: (a) => a.name },
            arn: { from: ["name", "path"], fn: (a) => `arn:aws:iam::${ACCOUNT}:user${str(a.path)}${str(a.name)}` },
        },
        gen: (_a, g) => ({ unique_id: `AIDA${g.hex(16).toUpperCase()}` }),
        check: (a, cloud, self) => {
            if (!/^[\w+=,.@-]{1,64}$/.test(str(a.name))) return new ProviderError("ValidationError", 400, `The specified value for userName is invalid. It must contain only alphanumeric characters and/or the following: +=,.@_-`);
            const dup = cloud.ofType("aws_iam_user").find((o) => o.attrs.name === a.name && o.id !== self?.id);
            return dup ? new ProviderError("EntityAlreadyExists", 409, `User with name ${str(a.name)} already exists.`) : null;
        },
        action: (a, op) => `${op === "creating" ? "creating" : op === "updating" ? "updating" : "deleting"} IAM User (${str(a.name)})`,
        store: "cloud",
        importable: true,
    },
    {
        type: "random_pet",
        provider: "random",
        attrs: { length: { kind: "number", force: true, defaultValue: 2 }, separator: s({ force: true, defaultValue: "-" }), prefix: s({ force: true }), keepers: { kind: "map", force: true }, id: out() },
        gen: (a, g) => {
            const adj = ["happy", "gentle", "brave", "clever", "quiet", "sunny", "witty", "lucky", "proud", "calm", "eager", "fancy"];
            const animal = ["otter", "lark", "mink", "koala", "heron", "panda", "gecko", "bison", "falcon", "lemur", "newt", "yak"];
            const n = typeof a.length === "number" ? a.length : 2;
            const words: string[] = [];
            for (let i = 0; i < n - 1; i++) words.push(g.pick(adj));
            words.push(g.pick(animal));
            const sep = str(a.separator);
            const pre = str(a.prefix);
            return { id: (pre ? pre + sep : "") + words.join(sep) };
        },
        action: () => "random_pet",
        store: "none",
        importable: false,
    },
    {
        type: "random_id",
        provider: "random",
        attrs: { byte_length: { kind: "number", force: true, required: true }, prefix: s({ force: true }), keepers: { kind: "map", force: true }, id: out(), hex: out(), b64_url: out(), b64_std: out(), dec: out() },
        gen: (a, g) => {
            const n = typeof a.byte_length === "number" ? a.byte_length : 4;
            const bytes = Array.from({ length: n }, () => g.int(256));
            const hex = bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
            const b64 = btoa(String.fromCharCode(...bytes));
            const url = b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
            return { id: url, hex, b64_url: url, b64_std: b64, dec: BigInt("0x" + (hex || "0")).toString() };
        },
        action: () => "random_id",
        store: "none",
        importable: false,
    },
    {
        type: "local_file",
        provider: "local",
        attrs: { filename: s({ force: true, required: true }), content: s({ force: true }), file_permission: s({ force: true, defaultValue: "0777" }), directory_permission: s({ force: true, defaultValue: "0777" }), id: out() },
        derive: { id: { from: ["content"], fn: (a) => sha1(str(a.content)) } },
        action: (a) => `writing ${str(a.filename)}`,
        store: "files",
        importable: false,
    },
];

const DATA: DataDef[] = [
    {
        type: "aws_caller_identity",
        provider: "aws",
        attrs: { account_id: out(), arn: out(), user_id: out(), id: out() },
        read: () => ({ account_id: ACCOUNT, arn: `arn:aws:iam::${ACCOUNT}:user/terraform`, user_id: "AIDAEXAMPLEUSERID1", id: ACCOUNT }),
    },
    {
        type: "aws_s3_bucket",
        provider: "aws",
        attrs: { bucket: s({ required: true }), id: out(), arn: out(), bucket_domain_name: out(), region: out() },
        read: (a, cloud) => {
            const b = str(a.bucket);
            if (!cloud.has("aws_s3_bucket", b)) throw new ProviderError("NotFound", 404, "Not Found");
            return { bucket: b, id: b, arn: `arn:aws:s3:::${b}`, bucket_domain_name: `${b}.s3.amazonaws.com`, region: REGION };
        },
    },
];

export const resDef = (type: string) => RES.find((r) => r.type === type);
export const dataDef = (type: string) => DATA.find((r) => r.type === type);
export const RESOURCE_TYPES = RES.map((r) => r.type);
export const DATA_TYPES = DATA.map((r) => r.type);

/** "aws_s3_bucket" -> "aws", "random_pet" -> "random", "local_file" -> "local" */
export const providerOf = (type: string) => type.split("_")[0];

export const PROVIDER_VERSIONS: Record<string, string> = { aws: "5.100.0", random: "3.7.2", local: "2.5.3" };
export const PROVIDER_PREFIXES = Object.keys(PROVIDER_VERSIONS);

export const isComputedOnly = (d: AttrDef) => !!d.out;

/** Compare two attribute bags and list the names that differ. */
export function changedKeys(before: Attrs, after: Attrs): string[] {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    return [...keys].filter((k) => !deepEqual(before[k] ?? null, after[k] ?? null)).sort();
}
