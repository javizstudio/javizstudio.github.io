import { CALLS, CMAPS, FORMAT, MISTAKES, STYLES, STYLE_COMPARE } from "../../plot-studio/cheatsheet";
import { Anatomy } from "./Anatomy";

function Pairs({ title, pairs }: { title: string; pairs: [string, string][] }) {
    return (
        <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[#94a3b8]">{title}</p>
            <ul className="flex flex-wrap gap-1.5">
                {pairs.map(([k, v]) => (
                    <li key={k} className="rounded-lg border border-[#334155] bg-[#111c33] px-2 py-0.5 font-mono text-[12.5px]">
                        <span className="font-bold text-[#fde68a]">{k}</span> <span className="font-sans text-[#94a3b8]">{v}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

export function CheatSheet() {
    return (
        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-sm">
            <section>
                <h3 className="mb-2 font-bold text-[#93c5fd]">The parts of a figure</h3>
                <Anatomy />
                <p className="mt-2 text-[#94a3b8]">
                    A <b className="text-[#e2e8f0]">Figure</b> is the page. An <b className="text-[#e2e8f0]">Axes</b> is one plot on it. Most of what you write is a method of an Axes.
                </p>
            </section>

            <section>
                <h3 className="mb-2 font-bold text-[#93c5fd]">pyplot or object-oriented?</h3>
                <p className="mb-2 text-[#94a3b8]">pyplot (plt.plot) works on a hidden current plot. The object-oriented style names the Axes, so you always know where you draw. Use fig, ax = plt.subplots().</p>
                <div className="overflow-auto rounded-xl border border-[#334155]">
                    <table className="w-full border-collapse font-mono text-[12.5px]">
                        <thead className="bg-[#1e293b] text-left text-[#93c5fd]">
                            <tr>
                                <th className="px-2 py-1 font-sans font-semibold">to</th>
                                <th className="px-2 py-1 font-semibold">pyplot</th>
                                <th className="px-2 py-1 font-semibold">object-oriented</th>
                            </tr>
                        </thead>
                        <tbody>
                            {STYLE_COMPARE.map((r) => (
                                <tr key={r.what} className="odd:bg-[#0f172a] even:bg-[#111c33]">
                                    <td className="px-2 py-0.5 font-sans text-[#94a3b8]">{r.what}</td>
                                    <td className="px-2 py-0.5">{r.pyplot}</td>
                                    <td className="px-2 py-0.5 text-[#86efac]">{r.oo}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>

            {CALLS.map((g) => (
                <section key={g.title}>
                    <h3 className="mb-2 font-bold text-[#93c5fd]">{g.title}</h3>
                    <ul className="space-y-1">
                        {g.rows.map(([code, about]) => (
                            <li key={code} className="rounded-lg border border-[#334155] px-2 py-1">
                                <code className="break-words font-mono text-[12.5px] text-[#fde68a]">{code}</code>
                                <span className="block text-[#94a3b8]">{about}</span>
                            </li>
                        ))}
                    </ul>
                </section>
            ))}

            <section className="space-y-2">
                <h3 className="font-bold text-[#93c5fd]">Format strings: colour + line + marker</h3>
                <Pairs title="Colour" pairs={FORMAT.colours} />
                <Pairs title="Line" pairs={FORMAT.lines} />
                <Pairs title="Marker" pairs={FORMAT.markers} />
                <Pairs title="Examples" pairs={FORMAT.examples} />
                <p className="text-[#94a3b8]">
                    Style sheets: <span className="font-mono text-[#e2e8f0]">{STYLES.join(", ")}</span>. Colour maps: <span className="font-mono text-[#e2e8f0]">{CMAPS.join(", ")}</span>.
                </p>
            </section>

            <section>
                <h3 className="mb-2 font-bold text-[#93c5fd]">Easy mistakes</h3>
                <ul className="space-y-1">
                    {MISTAKES.map(([t, d]) => (
                        <li key={t} className="rounded-lg border border-[#334155] px-2 py-1">
                            <b className="text-[#fca5a5]">{t}.</b> <span className="text-[#cbd5e1]">{d}</span>
                        </li>
                    ))}
                </ul>
            </section>
        </div>
    );
}
