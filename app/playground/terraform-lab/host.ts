// Your laptop in the Terraform lab: the project folder, the fake cloud, the state and the backend (no React here).
import { cmp } from "./eval";
import { Cloud, type Attrs, type Gen } from "./providers";
import type { SimLine } from "../components/sim/types";

export type Inst = {
    addr: string;
    mode: "managed" | "data";
    type: string;
    name: string;
    /** Module path such as `module.net`, or "" for the root module */
    mod: string;
    key: string | number | null;
    attrs: Attrs;
    /** Block addresses this one depends on (kept so destroys happen in the right order) */
    deps: string[];
    /** Set when create_before_destroy was on when the object was created */
    cbd?: boolean;
};
export type OutVal = { value: unknown; sensitive: boolean };
export type TfState = { serial: number; lineage: string; instances: Inst[]; outputs: Record<string, OutVal> };
export type LockInfo = { id: string; who: string; operation: string; created: string; path: string };

export type InitRecord = {
    providers: Record<string, string>;
    modules: Record<string, string>;
    backend: "local" | "s3";
    backendSig: string;
    /** True when the backend can lock the state (S3 with use_lockfile) */
    lock: boolean;
};

export type ExecResult = { lines: SimLine[]; clear?: boolean; echo?: string };

const newState = (n: number): TfState => ({ serial: 0, lineage: `5f3c9a1e-7b2d-4c88-9e10-00000000${String(n).padStart(4, "0")}`, instances: [], outputs: {} });

/** Files that are not shown in the Files tab. */
const HIDDEN = (f: string) => f.startsWith(".terraform/");

export class TfHost {
    files: Record<string, string> = {};
    cloud = new Cloud();
    workspace = "default";
    local: Record<string, TfState> = { default: newState(1) };
    remote: Record<string, TfState> = {};
    /** The backend from the last `terraform init` */
    init: InitRecord | null = null;
    lock: LockInfo | null = null;
    version = 0;
    memo: Record<string, unknown> = {};
    log: string[] = [];
    /** What the last apply printed, for missions that check the order of events */
    lastApply: string[] = [];
    lastPlanText = "";
    lastPlanSummary: { add: number; change: number; destroy: number } | null = null;
    private seed: number;
    private counter = 1;

    constructor(seed = 20260101) {
        this.seed = seed;
    }

    reset() {
        this.files = {};
        this.cloud = new Cloud();
        this.workspace = "default";
        this.local = { default: newState(++this.counter) };
        this.remote = {};
        this.init = null;
        this.lock = null;
        this.memo = {};
        this.log = [];
        this.lastApply = [];
        this.lastPlanText = "";
        this.lastPlanSummary = null;
        this.bump();
    }

    bump() {
        this.version++;
    }

    // ---------- randomness (seeded, so every run of the game is the same)
    private next(): number {
        let t = (this.seed += 0x6d2b79f5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    gen: Gen = {
        hex: (n) => Array.from({ length: n }, () => Math.floor(this.next() * 16).toString(16)).join(""),
        int: (n) => Math.floor(this.next() * n),
        pick: (a) => a[Math.floor(this.next() * a.length)],
    };

    // ---------- state
    get remoteBackend() {
        return this.init?.backend === "s3";
    }
    /** The state of the current workspace, in whichever backend is active */
    state(): TfState {
        const store = this.remoteBackend ? this.remote : this.local;
        return (store[this.workspace] ??= newState(++this.counter));
    }
    states(): Record<string, TfState> {
        return this.remoteBackend ? this.remote : this.local;
    }
    workspaceNames(): string[] {
        const names = Object.keys(this.states());
        if (!names.includes("default")) names.push("default");
        return names.sort((a, b) => (a === "default" ? -1 : b === "default" ? 1 : cmp(a, b)));
    }
    stateInst(addr: string): Inst | undefined {
        return this.state().instances.find((i) => i.addr === addr);
    }

    // ---------- files
    /** Returns a reason when the write is refused, otherwise null. */
    write(name: string, text: string): string | null {
        if (name === "terraform.tfstate" || name.startsWith("terraform.tfstate.") || name.startsWith(".terraform/")) return "That file belongs to Terraform. Do not edit state by hand. Use terraform state commands instead.";
        this.files[name] = text;
        this.bump();
        return null;
    }
    remove(name: string) {
        delete this.files[name];
        this.bump();
    }
    sourceFiles(): Record<string, string> {
        return Object.fromEntries(Object.entries(this.files).filter(([f]) => !HIDDEN(f)));
    }
    /** The files Terraform reads (.tf and .tfvars), for the "Files" counter */
    tfFiles(): string[] {
        return Object.keys(this.files).filter((f) => f.endsWith(".tf") || f.endsWith(".tfvars"));
    }
}
