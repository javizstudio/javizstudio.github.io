// Errors in the style of rustc: code, message, the source lines with ^^^ and --- marks, notes and help.

import type { Span } from "./lang";

export type Label = { span: Span; text: string; primary?: boolean };
export type Diag = { code?: string; msg: string; labels: Label[]; notes?: string[]; helps?: string[]; unsupported?: boolean };

export const FILE = "src/main.rs";

export function lineCol(src: string, off: number): { line: number; col: number } {
    let line = 1;
    let last = 0;
    for (let i = 0; i < off && i < src.length; i++) {
        if (src[i] === "\n") {
            line++;
            last = i + 1;
        }
    }
    return { line, col: off - last + 1 };
}

export const lineOf = (src: string, off: number) => lineCol(src, off).line;

function lineText(src: string, line: number): string {
    return src.split("\n")[line - 1] ?? "";
}

type Mark = { col: number; len: number; texts: string[]; primary: boolean };

/** Render one diagnostic as text, like cargo does. */
export function renderDiag(d: Diag, src: string): string {
    const out: string[] = [];
    out.push(`${d.unsupported ? "note" : "error"}${d.code ? `[${d.code}]` : ""}: ${d.msg}`);
    const primary = d.labels.find((l) => l.primary) ?? d.labels[0];
    const byLine = new Map<number, Mark[]>();
    for (const l of d.labels) {
        const a = lineCol(src, l.span.s);
        const lineLen = lineText(src, a.line).length;
        let len = l.span.e - l.span.s;
        if (len < 1) len = 1;
        len = Math.max(1, Math.min(len, lineLen - (a.col - 1) || 1));
        const list = byLine.get(a.line) ?? [];
        const same = list.find((m) => m.col === a.col && m.len === len);
        const isPrimary = l === primary || !!l.primary;
        if (same) {
            if (l.text) same.texts.push(l.text);
            same.primary = same.primary || isPrimary;
        } else list.push({ col: a.col, len, texts: l.text ? [l.text] : [], primary: isPrimary });
        byLine.set(a.line, list);
    }
    const lines = [...byLine.keys()].sort((x, y) => x - y);
    if (!lines.length) return out.join("\n");
    const width = String(lines[lines.length - 1]).length;
    const pad = " ".repeat(width);
    const pc = lineCol(src, primary.span.s);
    out.push(`${pad}--> ${FILE}:${pc.line}:${pc.col}`);
    out.push(`${pad} |`);
    let prev = 0;
    for (const ln of lines) {
        if (prev && ln - prev > 1) out.push(ln - prev === 2 ? `${String(prev + 1).padStart(width)} | ${lineText(src, prev + 1)}`.trimEnd() : "...");
        prev = ln;
        out.push(`${String(ln).padStart(width)} | ${lineText(src, ln)}`.trimEnd());
        const marks = byLine.get(ln)!.sort((a, b) => a.col - b.col);
        let bar = "";
        for (const m of marks) {
            bar = bar.padEnd(m.col - 1, " ");
            bar += (m.primary ? "^" : "-").repeat(m.len);
        }
        const last = marks[marks.length - 1];
        const inline = last.texts.length === 1;
        out.push(`${pad} | ${bar}${inline ? ` ${last.texts[0]}` : ""}`.trimEnd());
        const rest = marks.slice(0, inline ? -1 : undefined).filter((m) => m.texts.length);
        const stems = (upTo: number) => {
            let s = "";
            for (let j = 0; j < upTo; j++) s = s.padEnd(rest[j].col - 1, " ") + "|";
            return s;
        };
        for (let i = rest.length - 1; i >= 0; i--) {
            out.push(`${pad} | ${stems(i + 1)}`.trimEnd());
            rest[i].texts.forEach((t, ti) => out.push(`${pad} | ${stems(i).padEnd(rest[i].col - 1, " ")}${t}`.trimEnd() + (ti < 0 ? "" : "")));
        }
    }
    if (d.notes?.length || d.helps?.length) out.push(`${pad} |`);
    for (const n of d.notes ?? []) out.push(`${pad} = note: ${n}`);
    for (const h of d.helps ?? []) out.push(`${pad} = help: ${h}`);
    return out.join("\n");
}
