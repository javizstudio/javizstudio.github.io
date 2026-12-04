/* eslint-disable @typescript-eslint/no-explicit-any */
// --query (a small part of JMESPath) and --output json|text|table, like the AWS CLI.
// Supported: a.b, a[0], a[], a[*], a[?k=='v'], a[?k!='v'], length(expr), and projections that continue after [].

type Seg = { name?: string; index?: number; project?: boolean; filter?: { key: string; op: "==" | "!="; value: string }; pick?: string[] };

function parsePath(expr: string): Seg[] {
    const segs: Seg[] = [];
    const re = /([A-Za-z_][\w]*)|\[([\w.]+(?:\s*,\s*[\w.]+)+)\]|\[(\*|\d+|\?\s*([\w.]+)\s*(==|!=)\s*['`"]?([^'`"\]]*)['`"]?\s*)?\]|\./g;
    let m: RegExpExecArray | null;
    let pos = 0;
    while ((m = re.exec(expr))) {
        if (m.index !== pos) throw new Error(`Bad value for --query ${expr}: invalid token`);
        pos = re.lastIndex;
        if (m[1]) segs.push({ name: m[1] });
        else if (m[2]) segs.push({ pick: m[2].split(",").map((x) => x.trim()) });
        else if (m[0] === "[]" || m[3] === "*") segs.push({ project: true });
        else if (m[3] && /^\d+$/.test(m[3])) segs.push({ index: Number(m[3]) });
        else if (m[4]) segs.push({ project: true, filter: { key: m[4], op: m[5] as "==" | "!=", value: m[6] } });
    }
    if (pos !== expr.length) throw new Error(`Bad value for --query ${expr}: invalid token`);
    return segs;
}

const get = (v: any, path: string) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), v);

function evalSegs(v: any, segs: Seg[]): any {
    let cur = v;
    for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (cur == null) return null;
        if (s.pick) cur = s.pick.map((k) => get(cur, k) ?? null);
        else if (s.name !== undefined) cur = cur[s.name];
        else if (s.index !== undefined) cur = Array.isArray(cur) ? cur[s.index] : null;
        else if (s.project) {
            if (!Array.isArray(cur)) return null;
            let list = cur;
            if (s.filter) list = list.filter((x) => (String(get(x, s.filter!.key)) === s.filter!.value) === (s.filter!.op === "=="));
            const rest = segs.slice(i + 1);
            const mapped = list.map((x) => evalSegs(x, rest)).filter((x) => x !== null && x !== undefined);
            return mapped.flatMap((x) => (Array.isArray(x) && rest.some((r) => r.project) ? x : [x]));
        }
    }
    return cur === undefined ? null : cur;
}

export function query(data: any, expr: string): any {
    const e = expr.trim();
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
