/* eslint-disable @typescript-eslint/no-explicit-any */
// --query (a useful part of JMESPath) and --output json|text|table, like the AWS CLI.
// Supported: a.b, a[0], a[-1], a[], a[*], a[?k=='v'], a[?k!='v'], multiselect lists [x, y.z, w[0].v], length(expr),
// and projections that continue after [] (Reservations[].Instances[].InstanceId).

type Seg = { name?: string; index?: number; project?: boolean; filter?: { key: string; op: "==" | "!="; value: string }; pick?: string[] };

/** Split on commas that aren't inside brackets */
function splitTop(s: string): string[] {
    const out: string[] = [];
    let depth = 0;
    let cur = "";
    for (const ch of s) {
        if (ch === "[" || ch === "(") depth++;
        if (ch === "]" || ch === ")") depth--;
        if (ch === "," && depth === 0) {
            out.push(cur.trim());
            cur = "";
        } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
}

function parsePath(expr: string): Seg[] {
    const segs: Seg[] = [];
    const bad = () => new Error(`Bad value for --query ${expr}: invalid token`);
    let i = 0;
    while (i < expr.length) {
        const ch = expr[i];
        if (ch === ".") {
            i++;
            continue;
        }
        if (/[A-Za-z_]/.test(ch)) {
            const m = /^[A-Za-z_][\w]*/.exec(expr.slice(i))!;
            segs.push({ name: m[0] });
            i += m[0].length;
            continue;
        }
        if (ch === "[") {
            // find the matching bracket
            let depth = 0;
            let j = i;
            for (; j < expr.length; j++) {
                if (expr[j] === "[") depth++;
                if (expr[j] === "]" && --depth === 0) break;
            }
            if (j >= expr.length) throw bad();
            const inner = expr.slice(i + 1, j).trim();
            i = j + 1;
            if (inner === "" || inner === "*") segs.push({ project: true });
            else if (/^-?\d+$/.test(inner)) segs.push({ index: Number(inner) });
            else if (inner.startsWith("?")) {
                const f = /^\?\s*([\w.]+)\s*(==|!=)\s*['`"]?([^'`"]*)['`"]?\s*$/.exec(inner);
                if (!f) throw bad();
                segs.push({ project: true, filter: { key: f[1], op: f[2] as "==" | "!=", value: f[3] } });
            } else segs.push({ pick: splitTop(inner) });
            continue;
        }
        throw bad();
    }
    return segs;
}

const get = (v: any, path: string) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), v);

function evalSegs(v: any, segs: Seg[]): any {
    let cur = v;
    for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (cur == null) return null;
        if (s.pick) cur = s.pick.map((e) => query(cur, e));
        else if (s.name !== undefined) cur = cur[s.name];
        else if (s.index !== undefined) cur = Array.isArray(cur) ? cur[s.index < 0 ? cur.length + s.index : s.index] : null;
        else if (s.project) {
            if (!Array.isArray(cur)) return null;
            let items = cur;
            if (s.filter) items = items.filter((x) => (String(get(x, s.filter!.key)) === s.filter!.value) === (s.filter!.op === "=="));
            const rest = segs.slice(i + 1);
            const mapped = items.map((x) => evalSegs(x, rest)).filter((x) => x !== null && x !== undefined);
            // a projection after a projection flattens one level (Reservations[].Instances[].Id)
            return rest.some((r) => r.project && !r.filter) ? mapped.flat() : mapped;
        }
    }
    return cur === undefined ? null : cur;
}

export function query(data: any, expr: string): any {
    const e = expr.trim();
    // A multiselect hash at the top: {Name: expr, Other: expr}
    if (e.startsWith("{") && e.endsWith("}")) return Object.fromEntries(splitTop(e.slice(1, -1)).map((kv) => [kv.slice(0, kv.indexOf(":")).trim(), query(data, kv.slice(kv.indexOf(":") + 1).trim())]));
    const fn = /^length\((.*)\)$/.exec(e);
    if (fn) {
        const v = query(data, fn[1]);
        return Array.isArray(v) || typeof v === "string" ? v.length : v && typeof v === "object" ? Object.keys(v).length : null;
    }
    return evalSegs(data, parsePath(e));
}

/** --output text: scalars as they are, lists on one line separated by tabs, objects one row per item */
export function toText(v: any): string[] {
    if (v === null || v === undefined) return ["None"];
    if (typeof v !== "object") return [String(v)];
    if (Array.isArray(v)) {
        if (v.every((x) => x === null || typeof x !== "object")) return [v.map((x) => (x === null ? "None" : String(x))).join("\t")];
        // A row of a multiselect: scalars and short lists side by side
        // (a list made only of lists is several rows, one per line)
        if (v.some((x) => x === null || typeof x !== "object") && v.every((x) => x === null || typeof x !== "object" || (Array.isArray(x) && x.every((y) => typeof y !== "object")))) return [v.map((x) => (x === null ? "None" : Array.isArray(x) ? x.join("\t") : String(x))).join("\t")];
        return v.flatMap((x) => toText(x));
    }
    const scalars = Object.values(v).filter((x) => x === null || typeof x !== "object");
    const nested = Object.entries(v).filter(([, x]) => x !== null && typeof x === "object");
    const lines = scalars.length ? [scalars.map((x) => String(x)).join("\t")] : [];
    for (const [k, x] of nested) lines.push(...toText(x).map((l) => (Array.isArray(x) ? `${k.toUpperCase()}\t${l}` : l)));
    return lines;
}

/** --output table: a simple box around the rows */
export function toTable(v: any, title: string): string[] {
    const rows: string[][] = Array.isArray(v) ? v.map((x) => (x && typeof x === "object" ? Object.values(x).map(String) : [String(x)])) : v && typeof v === "object" ? Object.entries(v).map(([k, x]) => [k, typeof x === "object" ? JSON.stringify(x) : String(x)]) : [[String(v)]];
    const w = Math.max(title.length, ...rows.map((r) => r.join(" | ").length));
    const line = "-".repeat(w + 4);
    return [line, `|  ${title.padEnd(w)}|`, line, ...rows.map((r) => `|  ${r.join(" | ").padEnd(w)}|`), line];
}
