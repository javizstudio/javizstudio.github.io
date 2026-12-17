"use client";

/** Read-only code with line numbers. Lines with a problem get a red number. */
export function CodeView({ code, start = 1, bad = [], label }: { code: string; start?: number; bad?: number[]; label?: string }) {
    const lines = code.replace(/\n$/, "").split("\n");
    return (
        <div role="group" aria-label={label} className="overflow-x-auto bg-[#0b1220] py-2 font-mono text-[13.5px] leading-6 text-[#cbd5e1]">
            {lines.map((line, i) => {
                const n = start + i;
                const isBad = bad.includes(n);
                return (
                    <div key={i} className={`flex ${isBad ? "bg-[#7f1d1d]/40" : ""}`}>
                        <span aria-hidden="true" className={`w-10 shrink-0 select-none pr-2 text-right ${isBad ? "text-[#fca5a5]" : "text-[#475569]"}`}>
                            {n}
                        </span>
                        <span className="whitespace-pre pr-4">{line || " "}</span>
                    </div>
                );
            })}
        </div>
    );
}
