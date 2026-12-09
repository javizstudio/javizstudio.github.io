"use client";

/** The rule for a level, in one or two sentences, with the words that show it */
export default function RuleCard({ heading, text, examples, year }: { heading: string; text: string; examples: string[]; year: string }) {
    return (
        <div className="rounded-3xl border-4 border-[#f59e0b] bg-[#fffbeb] p-5 text-[#451a03] shadow-[0_6px_0_0_#d97706]">
            <p className="text-xs font-extrabold uppercase tracking-wide text-[#b45309]">📜 The rule · {year}</p>
            <h2 className="mt-1 text-xl font-extrabold sm:text-2xl">{heading}</h2>
            <p className="mt-2 text-base leading-relaxed sm:text-lg">{text}</p>
            <ul className="mt-3 flex flex-wrap gap-2" aria-label="Examples">
                {examples.map((e) => (
                    <li key={e} className="rounded-full border-2 border-[#d97706] bg-[#fde68a] px-3 py-1 text-lg font-extrabold">
                        {e}
                    </li>
                ))}
            </ul>
        </div>
    );
}
