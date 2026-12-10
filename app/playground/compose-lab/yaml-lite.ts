// A thin, friendly wrapper around the small YAML reader the Kubernetes lab already uses.
// It reads block maps and lists, quoted strings, [flow, lists], {flow: maps}, "|" and ">" text, comments and duplicate-key errors.
// It does NOT read anchors (&a, *a), merge keys (<<), tags or multi-line plain strings. Tabs are an error, as in real YAML.

import { parse as parseYaml } from "@/lib/k8s-sim/yaml";

export type Obj = Record<string, unknown>;

export type YamlResult = { ok: true; value: unknown } | { ok: false; error: string };

export function readYaml(text: string): YamlResult {
    const lines = text.replace(/\r\n/g, "\n").split("\n");
    for (let i = 0; i < lines.length; i++) {
        if (/^ *\t/.test(lines[i])) return { ok: false, error: `yaml: line ${i + 1}: found a tab character where indentation should be. YAML only allows spaces.` };
    }
    if (/^\s*[^#\n]*(:|-)\s+(&|\*)[A-Za-z]\w*\s*$/m.test(text) || /^\s*<<:/m.test(text)) {
        return { ok: false, error: "yaml: anchors (&name, *name) and merge keys (<<:) are not supported in this practice editor" };
    }
    try {
        return { ok: true, value: parseYaml(text) };
    } catch (e) {
        return { ok: false, error: `yaml: ${(e as Error).message}` };
    }
}

export const isObj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);

/** "5s", "1m30s", "500ms", "2h" to seconds. null when it is not a duration. */
export function seconds(v: unknown): number | null {
    if (typeof v === "number") return null;
    const s = String(v ?? "").trim();
    if (!/^(\d+(\.\d+)?(h|m|s|ms|us))+$/.test(s)) return null;
    let total = 0;
    for (const m of s.matchAll(/(\d+(?:\.\d+)?)(ms|us|h|m|s)/g)) {
        const n = Number(m[1]);
        total += m[2] === "h" ? n * 3600 : m[2] === "m" ? n * 60 : m[2] === "s" ? n : m[2] === "ms" ? n / 1000 : n / 1e6;
    }
    return total;
}

/** Split a command line like a shell: spaces separate words, quotes group them. */
export function shellSplit(line: string): string[] {
    const out: string[] = [];
    let cur = "";
    let q = "";
    let has = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (q) {
            if (ch === q) q = "";
            else if (ch === "\\" && q === '"' && i + 1 < line.length) cur += line[++i];
            else cur += ch;
        } else if (ch === '"' || ch === "'") {
            q = ch;
            has = true;
        } else if (/\s/.test(ch)) {
            if (cur || has) out.push(cur);
            cur = "";
            has = false;
        } else cur += ch;
    }
    if (cur || has) out.push(cur);
    return out;
}
