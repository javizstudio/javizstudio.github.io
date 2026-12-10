// The checker: parse, type-check, then run the borrow checker on every function.

import { renderDiag, type Diag } from "./diag";
import { analyzeFn, type FlowInfo } from "./flow";
import { ParseError, parse } from "./lang";
import { lowerProgram } from "./lower";
import { tyStr } from "./types";

export type CheckResult = {
    /** no errors at all */
    ok: boolean;
    diags: Diag[];
    /** every error as cargo would print it, plus the closing lines */
    text: string;
    /** error codes in source order (codeless errors give "") */
    codes: string[];
    flows: FlowInfo[];
    /** struct name to its fields, for the memory picture */
    structs: Record<string, { name: string; ty: string }[]>;
    /** the code uses a feature this small checker does not know */
    unsupported: boolean;
};

export function checkProgram(src: string): CheckResult {
    let diags: Diag[] = [];
    const flows: FlowInfo[] = [];
    let unsupported = false;
    const structs: CheckResult["structs"] = {};
    try {
        const prog = parse(src);
        const low = lowerProgram(prog, src);
        diags = low.diags;
        for (const [n, st] of low.structs) structs[n] = [...st.fields].map(([name, t]) => ({ name, ty: tyStr(t) }));
        if (!diags.length) {
            for (const fn of low.fns) {
                const r = analyzeFn(fn, src);
                diags.push(...r.diags);
                flows.push(r.info);
            }
        }
    } catch (e) {
        if (e instanceof ParseError) {
            unsupported = e.unsupported;
            diags = [{ msg: e.message, labels: [{ span: e.span, text: e.unsupported ? "not supported by this checker" : "", primary: true }], unsupported: e.unsupported }];
        } else {
            // a bug in this checker must never break the page
            unsupported = true;
            diags = [{ msg: "this checker could not understand the program", labels: [{ span: { s: 0, e: 1 }, text: "", primary: true }], notes: [String((e as Error)?.message ?? e)], unsupported: true }];
        }
    }
    const pos = (d: Diag) => (d.labels.find((l) => l.primary) ?? d.labels[0])?.span.s ?? 0;
    diags.sort((a, b) => pos(a) - pos(b));
    const codes = diags.map((d) => d.code ?? "");
    const parts = diags.map((d) => renderDiag(d, src));
    let text = parts.join("\n\n");
    if (diags.length && !unsupported) {
        text += `\n\nerror: could not compile \`main\` due to ${diags.length === 1 ? "1 previous error" : `${diags.length} previous errors`}`;
        const uniq = [...new Set(codes.filter(Boolean))];
        if (uniq.length) text += `\n\nFor more information about ${uniq.length === 1 ? "this error" : "an error"}, try \`rustc --explain ${uniq[0]}\`.`;
    }
    return { ok: diags.length === 0, diags, text, codes, flows, structs, unsupported };
}
