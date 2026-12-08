// Printing plans, state and outputs the way Terraform does (no React here).
import { TfSet, UNKNOWN, deepEqual, isPlainObject, plain, sortedKeys } from "./eval";
import { resDef, type Attrs } from "./providers";
import type { Change, Drift, OutChange, PlanResult } from "./engine";
import type { Diag } from "./config";
import type { Inst, OutVal } from "./host";

const KNOWN_LATER = "(known after apply)";
const SENSITIVE = "(sensitive value)";
const isEmpty = (v: unknown) => v === undefined || v === null;

type Marker = "+" | "-" | "~" | " ";
const pad = (n: number) => " ".repeat(n);

/** A value written on one line when it is a scalar. */
function scalar(v: unknown): string {
    if (v === UNKNOWN) return KNOWN_LATER;
    if (v === null || v === undefined) return "null";
    if (typeof v === "string") return JSON.stringify(v);
    return String(v);
}

const asItems = (v: unknown): unknown[] | null => (Array.isArray(v) ? v : v instanceof TfSet ? v.items : null);

/** Lines for one value that is shown completely with the same marker on every line (create and destroy). */
function whole(marker: Marker, ind: number, label: string, v: unknown, tail = ""): string[] {
    const head = `${pad(ind)}${marker} ${label}`;
    const items = asItems(v);
    if (items) {
        if (!items.length) return [`${head}[]${tail}`];
        const out = [`${head}[`];
        for (const it of items) out.push(...elem(marker, ind + 4, it));
        out.push(`${pad(ind + 2)}]${tail}`);
        return out;
    }
    if (isPlainObject(v)) {
        const keys = sortedKeys(v);
        if (!keys.length) return [`${head}{}${tail}`];
        const w = Math.max(...keys.map((k) => JSON.stringify(k).length));
        const out = [`${head}{`];
        for (const k of keys) out.push(...whole(marker, ind + 4, `${JSON.stringify(k).padEnd(w)} = `, v[k], ""));
        out.push(`${pad(ind + 2)}}${tail}`);
        return out;
    }
    return [`${head}${scalar(v)}${tail}`];
}

function elem(marker: Marker, ind: number, v: unknown): string[] {
    if (isPlainObject(v)) {
        const keys = sortedKeys(v);
        const w = Math.max(0, ...keys.map((k) => k.length));
        const out = [`${pad(ind)}${marker} {`];
        for (const k of keys) out.push(...whole(marker, ind + 4, `${k.padEnd(w)} = `, v[k]));
        out.push(`${pad(ind + 2)}},`);
        return out;
    }
    const items = asItems(v);
    if (items) {
        const out = [`${pad(ind)}${marker} [`];
        for (const it of items) out.push(...elem(marker, ind + 4, it));
        out.push(`${pad(ind + 2)}],`);
        return out;
    }
    return [`${pad(ind)}${marker} ${scalar(v)},`];
}

/** Longest common subsequence of two lists, to show which items were added or removed. */
function listDiff(a: unknown[], b: unknown[]): { kind: "same" | "add" | "del"; v: unknown }[] {
    const n = a.length;
    const m = b.length;
    const t = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = deepEqual(a[i], b[j]) ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
    const out: { kind: "same" | "add" | "del"; v: unknown }[] = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
        if (deepEqual(a[i], b[j])) {
            out.push({ kind: "same", v: a[i] });
            i++;
            j++;
        } else if (t[i + 1][j] >= t[i][j + 1]) out.push({ kind: "del", v: a[i++] });
        else out.push({ kind: "add", v: b[j++] });
    }
    while (i < n) out.push({ kind: "del", v: a[i++] });
    while (j < m) out.push({ kind: "add", v: b[j++] });
    return out;
}

const hidden = (n: number, what: string) => `# (${n} unchanged ${what}${n === 1 ? "" : "s"} hidden)`;

/** Lines for an attribute that changed. `forced` adds the "# forces replacement" note. */
function changed(ind: number, name: string, w: number, before: unknown, after: unknown, forced: boolean, sens: boolean): string[] {
    const tail = forced ? " # forces replacement" : "";
    const label = `${name.padEnd(w)} = `;
    if (sens) return [`${pad(ind)}~ ${label}${SENSITIVE}${tail}`];
    if (isEmpty(before) && !isEmpty(after)) return whole("+", ind, label, after, tail);
    if (!isEmpty(before) && isEmpty(after)) return whole("-", ind, label, before, " -> null" + tail);
    if (isPlainObject(before) && isPlainObject(after)) {
        const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
        const kw = Math.max(...keys.map((k) => JSON.stringify(k).length));
        const out = [`${pad(ind)}~ ${label}{`];
        let same = 0;
        for (const k of keys) {
            const l = `${JSON.stringify(k).padEnd(kw)} = `;
            if (!(k in before)) out.push(...whole("+", ind + 4, l, after[k]));
            else if (!(k in after)) out.push(...whole("-", ind + 4, l, before[k]));
            else if (deepEqual(before[k], after[k])) same++;
            else out.push(...changed(ind + 4, JSON.stringify(k), kw, before[k], after[k], false, false));
        }
        if (same) out.push(`${pad(ind + 6)}${hidden(same, "element")}`);
        out.push(`${pad(ind + 2)}}${tail}`);
        return out;
    }
    const bi = asItems(before);
    const ai = asItems(after);
    if (bi && ai) {
        const out = [`${pad(ind)}~ ${label}[`];
        let same = 0;
        for (const d of listDiff(bi, ai)) {
            if (d.kind === "same") same++;
            else out.push(...elem(d.kind === "add" ? "+" : "-", ind + 4, d.v));
        }
        if (same) out.push(`${pad(ind + 6)}${hidden(same, "element")}`);
        out.push(`${pad(ind + 2)}]${tail}`);
        return out;
    }
    return [`${pad(ind)}~ ${label}${scalar(before)} -> ${scalar(after)}${tail}`];
}

function symbol(c: Change): string {
    if (c.action === "create") return "  +";
    if (c.action === "update") return "  ~";
    if (c.action === "delete") return "  -";
    return c.cbd ? "+/-" : "-/+";
}

function headline(c: Change): string {
    const a = c.addr;
    switch (c.action) {
        case "create":
            return `  # ${a} will be created`;
        case "update":
            return `  # ${a} will be updated in-place`;
        case "delete":
            return `  # ${a} will be destroyed`;
        default:
            return c.requested ? `  # ${a} will be replaced, as requested` : `  # ${a} must be replaced`;
    }
}

/** The block of text for one resource change. */
export function renderChange(c: Change): string[] {
    const def = resDef(c.type);
    const out = [headline(c)];
    if (c.action === "delete" && c.reason && c.reason !== "destroy mode") out.push(`  # (${c.reason})`);
    out.push(`${symbol(c)} resource "${c.type}" "${c.name}" {`);
    const before = c.before ?? {};
    const after = c.after ?? {};
    const blockNames = Object.entries(def?.blocks ?? {}).filter(([, b]) => b.as === "block").map(([n]) => n);
    const names = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((n) => !blockNames.includes(n)).sort();
    const sens = new Set(c.sensitive);
    const shown: string[][] = [];
    const lines: { name: string; fn: (w: number) => string[] }[] = [];
    let unchanged = 0;
    for (const n of names) {
        const b = before[n];
        const a = after[n];
        if (c.action === "create") {
            if (isEmpty(a)) continue;
            lines.push({ name: n, fn: (w) => (sens.has(n) ? [`${pad(6)}+ ${n.padEnd(w)} = ${SENSITIVE}`] : whole("+", 6, `${n.padEnd(w)} = `, a)) });
        } else if (c.action === "delete") {
            if (isEmpty(b)) continue;
            lines.push({ name: n, fn: (w) => (sens.has(n) ? [`${pad(6)}- ${n.padEnd(w)} = ${SENSITIVE} -> null`] : whole("-", 6, `${n.padEnd(w)} = `, b, " -> null")) });
        } else {
            if (deepEqual(b, a) || (isEmpty(b) && isEmpty(a))) {
                unchanged++;
                continue;
            }
            const forced = c.forces.includes(n);
            lines.push({ name: n, fn: (w) => changed(6, n, w, b, a, forced, sens.has(n)) });
        }
    }
    const w = Math.max(0, ...lines.map((l) => l.name.length));
    for (const l of lines) shown.push(l.fn(w));
    for (const s of shown) out.push(...s);
    // nested blocks such as versioning_configuration
    for (const bn of blockNames) {
        const bl = (before[bn] as Attrs[] | undefined) ?? [];
        const al = (after[bn] as Attrs[] | undefined) ?? [];
        const count = Math.max(bl.length, al.length);
        for (let i = 0; i < count; i++) {
            const b = bl[i];
            const a = al[i];
            const marker: Marker = c.action === "create" ? "+" : c.action === "delete" ? "-" : !b ? "+" : !a ? "-" : deepEqual(b, a) ? " " : "~";
            if (marker === " ") {
                unchanged++;
                continue;
            }
            const keys = [...new Set([...Object.keys(b ?? {}), ...Object.keys(a ?? {})])].sort();
            const kw = Math.max(...keys.map((k) => k.length));
            out.push(`${pad(6)}${marker} ${bn} {`);
            for (const k of keys) {
                if (marker === "+") out.push(...whole("+", 10, `${k.padEnd(kw)} = `, a?.[k]));
                else if (marker === "-") out.push(...whole("-", 10, `${k.padEnd(kw)} = `, b?.[k], " -> null"));
                else if (!deepEqual(b?.[k], a?.[k])) out.push(...changed(10, k, kw, b?.[k], a?.[k], c.forces.includes(bn), false));
            }
            out.push(`${pad(8)}}`);
        }
    }
    if (unchanged && c.action !== "create" && c.action !== "delete") out.push(`${pad(8)}${hidden(unchanged, "attribute")}`);
    out.push("    }");
    return out;
}

export function renderOutputs(outputs: OutChange[]): string[] {
    if (!outputs.length) return [];
    const out = ["Changes to Outputs:"];
    const w = Math.max(...outputs.map((o) => o.name.length));
    for (const o of outputs) {
        const sens = (o.after ?? o.before)?.sensitive;
        if (!o.before && o.after) out.push(...(sens ? [`  + ${o.name.padEnd(w)} = ${SENSITIVE}`] : whole("+", 2, `${o.name.padEnd(w)} = `, o.after.value)));
        else if (o.before && !o.after) out.push(...(sens ? [`  - ${o.name.padEnd(w)} = ${SENSITIVE} -> null`] : whole("-", 2, `${o.name.padEnd(w)} = `, o.before.value, " -> null")));
        else out.push(...changed(2, o.name, w, o.before!.value, o.after!.value, false, !!sens));
    }
    return out;
}

function legend(changes: Change[]): string[] {
    const acts = new Set(changes.map((c) => (c.action === "replace" ? (c.cbd ? "cbd" : "replace") : c.action)));
    const rows: string[] = [];
    if (acts.has("create")) rows.push("  + create");
    if (acts.has("update")) rows.push("  ~ update in-place");
    if (acts.has("delete")) rows.push("  - destroy");
    if (acts.has("replace")) rows.push("-/+ destroy and then create replacement");
    if (acts.has("cbd")) rows.push("+/- create replacement and then destroy");
    return rows;
}

const RULE = "─".repeat(77);

/** Things that changed outside Terraform, shown before the plan. */
export function renderDrift(drift: Drift[], refreshOnly: boolean): string[] {
    if (!drift.length) return [];
    const out = ["Note: Objects have changed outside of Terraform", "", `Terraform detected the following changes made outside of Terraform since the last "terraform apply" which may have affected this plan:`, ""];
    for (const d of drift) {
        if (d.kind === "deleted") {
            out.push(`  # ${d.addr} has been deleted`, `  - resource "${d.type}" "${d.name}" {`);
            const names = Object.keys(d.before).sort();
            const w = Math.max(...names.map((n) => n.length));
            for (const n of names) if (!isEmpty(d.before[n])) out.push(...whole("-", 6, `${n.padEnd(w)} = `, d.before[n], " -> null"));
            out.push("    }", "");
        } else {
            out.push(`  # ${d.addr} has changed`, `  ~ resource "${d.type}" "${d.name}" {`);
            const names = [...new Set([...Object.keys(d.before), ...Object.keys(d.after!)])].sort().filter((n) => !deepEqual(d.before[n], d.after![n]));
            const w = Math.max(...names.map((n) => n.length));
            let same = 0;
            for (const n of [...new Set([...Object.keys(d.before), ...Object.keys(d.after!)])]) if (deepEqual(d.before[n], d.after![n]) || (isEmpty(d.before[n]) && isEmpty(d.after![n]))) same++;
            for (const n of names) out.push(...changed(6, n, w, d.before[n], d.after![n], false, false));
            if (same) out.push(`${pad(8)}${hidden(same, "attribute")}`);
            out.push("    }", "");
        }
    }
    out.push(refreshOnly ? "This is a refresh-only plan, so Terraform will not take any actions to undo these. If you were expecting these changes then you can apply this plan to record the updated values in the Terraform state without changing your configuration." : "Unless you have made equivalent changes to your configuration, or ignored the relevant attributes using ignore_changes, the following plan may include actions to undo or respond to these changes.", "", RULE, "");
    return out;
}

/** Everything `terraform plan` prints after the refresh lines. */
export function renderPlan(p: PlanResult, opts: { saved?: boolean } = {}): string[] {
    const out: string[] = [];
    const real = p.changes.filter((c) => c.action !== "noop");
    out.push(...renderDrift(p.drift, p.mode === "refresh-only"));
    if (p.mode === "refresh-only") {
        if (!p.drift.length && !p.outputs.length) {
            out.push("No changes. Your infrastructure still matches the configuration.", "", "Terraform has checked that the real remote objects still match the result of your most recent changes, and found no differences.");
        } else out.push(...renderOutputs(p.outputs));
        return out;
    }
    if (!real.length && !p.outputs.length) {
        out.push("No changes. Your infrastructure matches the configuration.", "", "Terraform has compared your real infrastructure against your configuration", "and found no differences, so no changes are needed.");
        return out;
    }
    if (real.length) {
        out.push("Terraform used the selected providers to generate the following execution plan.", "Resource actions are indicated with the following symbols:", ...legend(real), "", "Terraform will perform the following actions:", "");
        for (const c of real) out.push(...renderChange(c), "");
        out.push(`Plan: ${p.counts.add} to add, ${p.counts.change} to change, ${p.counts.destroy} to destroy.`);
    } else out.push("You can apply this plan to save these new output values to the Terraform state, without changing any real infrastructure.");
    if (p.outputs.length) out.push("", ...renderOutputs(p.outputs));
    if (!opts.saved) out.push("", RULE, "", `Note: You didn't use the -out option to save this plan, so Terraform can't guarantee to take exactly these actions if you run "terraform apply" now.`);
    return out;
}

// ---------------------------------------------------------------- state and outputs

/** `terraform state show` */
export function renderStateShow(i: Inst): string[] {
    const out = [`# ${i.addr}:`, `${i.mode === "data" ? "data" : "resource"} "${i.type}" "${i.name}" {`];
    const names = Object.keys(i.attrs).filter((n) => !isEmpty(i.attrs[n])).sort();
    const w = Math.max(...names.map((n) => n.length));
    const def = resDef(i.type);
    const blockNames = Object.entries(def?.blocks ?? {}).filter(([, b]) => b.as === "block").map(([n]) => n);
    for (const n of names) {
        if (blockNames.includes(n)) {
            for (const item of i.attrs[n] as Attrs[]) {
                out.push(`    ${n} {`);
                const kw = Math.max(...Object.keys(item).map((k) => k.length));
                for (const k of Object.keys(item).sort()) out.push(`        ${k.padEnd(kw)} = ${JSON.stringify(item[k])}`);
                out.push("    }");
            }
        } else out.push(...showAttr(n.padEnd(w), i.attrs[n], 4));
    }
    out.push("}");
    return out;
}

function showAttr(label: string, v: unknown, ind: number): string[] {
    const items = asItems(v);
    if (items) {
        if (!items.length) return [`${pad(ind)}${label} = []`];
        return [`${pad(ind)}${label} = [`, ...items.flatMap((it) => (isPlainObject(it) ? [`${pad(ind + 4)}{`, ...Object.keys(it).sort().flatMap((k) => showAttr(k, it[k], ind + 8)), `${pad(ind + 4)}},`] : [`${pad(ind + 4)}${scalar(it)},`])), `${pad(ind)}]`];
    }
    if (isPlainObject(v)) {
        const keys = sortedKeys(v);
        if (!keys.length) return [`${pad(ind)}${label} = {}`];
        const w = Math.max(...keys.map((k) => JSON.stringify(k).length));
        return [`${pad(ind)}${label} = {`, ...keys.map((k) => `${pad(ind + 4)}${JSON.stringify(k).padEnd(w)} = ${scalar(v[k])}`), `${pad(ind)}}`];
    }
    return [`${pad(ind)}${label} = ${scalar(v)}`];
}

/** An output value as `terraform output` prints it (trailing commas only in the apply summary). */
export function outputText(v: unknown, commas = false, ind = 0): string[] {
    const items = asItems(v);
    if (items) {
        if (!items.length) return ["[]"];
        const lines = items.flatMap((it, i) => {
            const sub = outputText(it, commas, ind + 2);
            const last = commas || i < items.length - 1 ? "," : "";
            return sub.map((l, j) => (j === 0 ? pad(ind + 2) + l : l) + (j === sub.length - 1 ? last : ""));
        });
        return ["[", ...lines, pad(ind) + "]"];
    }
    if (isPlainObject(v)) {
        const keys = sortedKeys(v);
        if (!keys.length) return ["{}"];
        const w = Math.max(...keys.map((k) => JSON.stringify(k).length));
        const lines = keys.flatMap((k) => {
            const sub = outputText(v[k], commas, ind + 2);
            return sub.map((l, j) => (j === 0 ? `${pad(ind + 2)}${JSON.stringify(k).padEnd(w)} = ${l}` : l));
        });
        return ["{", ...lines, pad(ind) + "}"];
    }
    return [scalar(v)];
}

export function renderOutputList(outs: Record<string, OutVal>, apply = false): string[] {
    const lines: string[] = [];
    for (const k of Object.keys(outs).sort()) {
        const o = outs[k];
        if (o.sensitive) lines.push(`${k} = ${apply ? SENSITIVE : "<sensitive>"}`);
        else {
            const t = outputText(o.value, apply);
            lines.push(`${k} = ${t[0]}`, ...t.slice(1));
        }
    }
    return lines;
}

/** `terraform output -json` */
export function outputJson(v: unknown): string {
    return JSON.stringify(plain(v), null, 2);
}

/** The state file as JSON (version 4 format). */
export function stateJson(st: { serial: number; lineage: string; instances: Inst[]; outputs: Record<string, OutVal> }): string {
    const groups = new Map<string, Inst[]>();
    for (const i of st.instances) groups.set(`${i.mod}|${i.mode}|${i.type}|${i.name}`, [...(groups.get(`${i.mod}|${i.mode}|${i.type}|${i.name}`) ?? []), i]);
    const resources = [...groups.values()].map((g) => {
        const f = g[0];
        const prefix = f.type.split("_")[0];
        return {
            ...(f.mod ? { module: f.mod } : {}),
            mode: f.mode,
            type: f.type,
            name: f.name,
            provider: `provider["registry.terraform.io/hashicorp/${prefix}"]`,
            instances: g.map((i) => ({ ...(i.key !== null ? { index_key: i.key } : {}), schema_version: 0, attributes: plain(i.attrs), sensitive_attributes: [] })),
        };
    });
    return JSON.stringify({ version: 4, terraform_version: "1.9.8", serial: st.serial, lineage: st.lineage, outputs: Object.fromEntries(Object.entries(st.outputs).map(([k, v]) => [k, { value: plain(v.value), type: typeof v.value === "string" ? "string" : "dynamic", ...(v.sensitive ? { sensitive: true } : {}) }])), resources, check_results: null }, null, 2);
}

// ---------------------------------------------------------------- diagnostics

export function renderDiag(d: Diag, files: Record<string, string>): string[] {
    const out = ["╷", `│ ${d.severity}: ${d.summary}`, "│ "];
    if (d.file && d.line) {
        const text = files[d.file]?.split("\n")[d.line - 1]?.replace(/\r$/, "");
        const wth = d.extra?.filter((x) => x.startsWith("with "));
        if (wth?.length) out.push(`│   ${wth[0]}`);
        out.push(wth?.length ? `│   on ${d.file} line ${d.line}, in ${(text ?? "").replace(/\s*\{\s*$/, "").trim()}:` : `│   on ${d.file} line ${d.line}:`);
        if (text !== undefined) out.push(`│  ${String(d.line).padStart(2)}: ${text}`);
        for (const x of d.extra ?? []) if (!x.startsWith("with ")) out.push(`│ ${x}`);
        out.push("│ ");
    } else for (const x of d.extra ?? []) out.push(`│ ${x}`);
    if (d.detail) for (const l of d.detail.split("\n")) out.push(l ? `│ ${l}` : "│ ");
    out.push("╵");
    return out;
}
