import type { Input, Vals } from "../../kitchen-science/levels";

const shown = (x: number) => Number(x.toFixed(3)).toString();

export function Controls({ inputs, vals, set, onEnter }: { inputs: Input[]; vals: Vals; set: (key: string, value: number) => void; onEnter: () => void }) {
    return (
        <div className="flex flex-col gap-4">
            {inputs.map((inp) => {
                if (inp.kind === "slider") {
                    return (
                        <label key={inp.key} className="block text-sm font-bold">
                            <span className="flex justify-between gap-2">
                                <span>{inp.label}</span>
                                <span className="font-mono">
                                    {shown(vals[inp.key])} {inp.unit}
                                </span>
                            </span>
                            <input type="range" min={inp.min} max={inp.max} step={inp.step} value={vals[inp.key]} onChange={(e) => set(inp.key, Number(e.target.value))} className="mt-1 w-full accent-[#f97316]" />
                        </label>
                    );
                }
                if (inp.kind === "choice") {
                    return (
                        <fieldset key={inp.key}>
                            <legend className="mb-1 text-sm font-bold">{inp.label}</legend>
                            <div className="flex flex-wrap gap-2">
                                {inp.options.map((o, i) => (
                                    <button key={o} type="button" aria-pressed={vals[inp.key] === i} onClick={() => set(inp.key, i)} className={`rounded-xl border-2 px-3 py-1.5 text-left text-sm font-semibold ${vals[inp.key] === i ? "border-[#f97316] bg-[#f97316] text-white" : "border-border bg-card hover:bg-accent"}`}>
                                        {o}
                                    </button>
                                ))}
                            </div>
                        </fieldset>
                    );
                }
                return (
                    <label key={inp.key} className="block text-sm font-bold">
                        <span>{inp.label}</span>
                        <span className="mt-1 flex items-center gap-2">
                            <input
                                type="number"
                                inputMode="decimal"
                                step="any"
                                value={vals[inp.key] === 0 ? "" : vals[inp.key]}
                                placeholder="type a number"
                                onChange={(e) => set(inp.key, Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : 0)}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter") onEnter();
                                }}
                                className="w-full rounded-xl border-2 border-border bg-card px-3 py-2 font-mono text-base"
                            />
                            <span className="text-muted-foreground">{inp.unit}</span>
                        </span>
                    </label>
                );
            })}
        </div>
    );
}
