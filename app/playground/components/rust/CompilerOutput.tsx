"use client";

const RED = "text-[#fca5a5]";
const BLUE = "text-[#7dd3fc]";

function Marks({ text }: { text: string }) {
    // leading marker characters, then the label in the colour of the last marker
    const m = /^([ ^|-]*)(.*)$/.exec(text)!;
    const bars = m[1];
    const label = m[2];
    const lastMark = [...bars].reverse().find((c) => c === "^" || c === "-");
    return (
        <>
            {[...bars].map((c, i) => (
                <span key={i} className={c === "^" ? `${RED} font-bold` : c === "-" ? BLUE : "text-[#64748b]"}>
                    {c}
                </span>
            ))}
            <span className={lastMark === "^" ? RED : lastMark === "-" ? BLUE : "text-[#e2e8f0]"}>{label}</span>
        </>
    );
}

function Line({ t }: { t: string }) {
    if (/^(error|note)/.test(t)) return <div className={`font-bold ${t.startsWith("note") ? "text-[#fde68a]" : RED}`}>{t}</div>;
    if (/^\s*-->/.test(t)) return <div className={BLUE}>{t}</div>;
    const eq = /^(\s*)= (note|help)(: .*)$/.exec(t);
    if (eq)
        return (
            <div className="text-[#cbd5e1]">
                {eq[1]}= <span className="font-bold text-[#86efac]">{eq[2]}</span>
                {eq[3]}
            </div>
        );
    const marker = /^(\s+\| )([ ^|-]+.*)$/.exec(t);
    if (marker) {
        return (
            <div>
                <span className="text-[#64748b]">{marker[1]}</span>
                <Marks text={marker[2]} />
            </div>
        );
    }
    if (/^\s*\d*\s*\|/.test(t) || t === "...") return <div className="text-[#94a3b8]">{t}</div>;
    return <div className="text-[#e2e8f0]">{t}</div>;
}

/** Compiler messages in the style of cargo, with colours */
export function CompilerOutput({ text }: { text: string }) {
    return (
        <pre className="overflow-x-auto font-mono text-[12.5px] leading-snug whitespace-pre" aria-label="Compiler output">
            {text.split("\n").map((t, i) => (
                <Line key={i} t={t || " "} />
            ))}
        </pre>
    );
}
