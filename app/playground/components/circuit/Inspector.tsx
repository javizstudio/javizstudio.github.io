"use client";

import { BAND_HEX, E12_VALUES, KIND_NAMES, LED_COLORS, LED_VF, bandsOf, fmtAmps, fmtOhms, fmtVolts, fmtWatts, propsOf, type LedColor, type Part, type PartState, type Props } from "../../circuit-lab/engine";

const FUSES = [0.1, 0.25, 0.5, 1, 2, 5];
const POT_VALUES = [100, 1000, 10000];

function Row({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <label className="flex items-center justify-between gap-2 text-sm font-bold">
            <span>{label}</span>
            {children}
        </label>
    );
}

export default function Inspector({ part, st, onProps, onDelete, hideOhms }: { part: Part | null; st?: PartState; onProps: (patch: Props) => void; onDelete: () => void; hideOhms: boolean }) {
    if (!part) {
        return (
            <section className="card-pop p-3 text-sm text-muted-foreground">
                <p className="font-bold text-foreground">Part card</p>
                <p>Tap a part on the bench to see its numbers and settings.</p>
            </section>
        );
    }
    const p = propsOf(part);
    const sel = "rounded-lg border-2 border-border bg-background px-2 py-1 text-sm font-bold";
    return (
        <section className="card-pop flex flex-col gap-2 p-3">
            <div className="flex items-center gap-2">
                <p className="flex-1 font-bold">{KIND_NAMES[part.kind]}</p>
                {!part.locked && (
                    <button type="button" onClick={onDelete} className="rounded-lg border-2 border-border px-2 py-1 text-xs font-bold hover:bg-accent">
                        🗑 Remove
                    </button>
                )}
            </div>
            {st && (
                <p className="rounded-lg bg-muted px-2 py-1 font-mono text-xs">
                    {part.kind === "pot" ? `${fmtVolts(st.v)} across · ${fmtAmps(st.i)}` : `${fmtVolts(Math.abs(st.v))} · ${fmtAmps(Math.abs(st.i))} · ${fmtWatts(Math.abs(st.p))}`}
                </p>
            )}
            {part.kind === "cell" && (
                <Row label={`Cells in a stack: ${p.cells}  (${(1.5 * (p.cells ?? 1)).toFixed(1)} V)`}>
                    <span className="flex gap-1">
                        <button type="button" className={sel} onClick={() => onProps({ cells: Math.max(1, (p.cells ?? 1) - 1) })} aria-label="Fewer cells">
                            −
                        </button>
                        <button type="button" className={sel} onClick={() => onProps({ cells: Math.min(6, (p.cells ?? 1) + 1) })} aria-label="More cells">
                            +
                        </button>
                    </span>
                </Row>
            )}
            {part.kind === "supply" && (
                <label className="block text-sm font-bold">
                    <span className="flex justify-between">
                        <span>Voltage</span>
                        <span className="font-mono">{(p.volts ?? 0).toFixed(1)} V</span>
                    </span>
                    <input type="range" min={0} max={p.max ?? 12} step={0.1} value={p.volts ?? 0} onChange={(e) => onProps({ volts: Number(e.target.value) })} className="mt-1 w-full accent-[#f97316]" />
                </label>
            )}
            {(part.kind === "switch" || part.kind === "button") && (
                <p className="text-sm">{part.kind === "switch" ? "Tap the switch on the bench to flip it." : "Hold the button on the bench to press it."} It is {p.closed ? "closed (current can flow)" : "open (a gap)"}.</p>
            )}
            {part.kind === "switch2" && (
                <Row label={`Lever: ${p.up ? "up (w joins a)" : "down (w joins b)"}`}>
                    <button type="button" className={sel} onClick={() => onProps({ up: !p.up })}>
                        Flip
                    </button>
                </Row>
            )}
            {part.kind === "resistor" && (
                <>
                    {hideOhms ? (
                        <p className="text-sm">The value is a secret. Read the bands, or measure it.</p>
                    ) : (
                        <Row label="Value">
                            <select className={sel} value={p.ohms} onChange={(e) => onProps({ ohms: Number(e.target.value) })}>
                                {E12_VALUES.map((v) => (
                                    <option key={v} value={v}>
                                        {fmtOhms(v)}
                                    </option>
                                ))}
                            </select>
                        </Row>
                    )}
                    <div className="flex flex-wrap items-center gap-1 text-xs">
                        {bandsOf(p.ohms ?? 1000).map((b, k) => (
                            <span key={k} className="flex items-center gap-1 rounded-full border border-border px-2 py-0.5 font-bold">
                                <span className="inline-block h-3 w-3 rounded-full border border-black/30" style={{ background: BAND_HEX[b] }} />
                                {b}
                            </span>
                        ))}
                    </div>
                    <p className="text-xs text-muted-foreground">Bands: digit, digit, number of zeros, tolerance. Rated {p.watts} W.</p>
                </>
            )}
            {part.kind === "bulb" && <p className="text-sm">A {fmtOhms(p.ohms ?? 10)} bulb rated about {p.watts} W (3 V). Above 1.5 times that it burns out.</p>}
            {part.kind === "led" && (
                <>
                    <Row label="Colour">
                        <select className={sel} value={p.color} onChange={(e) => onProps({ color: e.target.value as LedColor })}>
                            {LED_COLORS.map((c) => (
                                <option key={c} value={c}>
                                    {c} ({LED_VF[c]} V)
                                </option>
                            ))}
                        </select>
                    </Row>
                    <p className="text-xs text-muted-foreground">Current flows from a (+, the flat side of the triangle) to b (−). It needs a resistor. Over 30 mA it burns.</p>
                </>
            )}
            {part.kind === "fuse" && (
                <Row label="Blows above">
                    <select className={sel} value={p.amps} onChange={(e) => onProps({ amps: Number(e.target.value) })}>
                        {FUSES.map((a) => (
                            <option key={a} value={a}>
                                {a} A
                            </option>
                        ))}
                    </select>
                </Row>
            )}
            {part.kind === "pot" && (
                <>
                    <label className="block text-sm font-bold">
                        <span className="flex justify-between">
                            <span>Knob</span>
                            <span className="font-mono">
                                a–w {fmtOhms((p.ohms ?? 100) * (p.pos ?? 0.5))} · w–b {fmtOhms((p.ohms ?? 100) * (1 - (p.pos ?? 0.5)))}
                            </span>
                        </span>
                        <input type="range" min={0} max={1} step={0.01} value={p.pos ?? 0.5} onChange={(e) => onProps({ pos: Number(e.target.value) })} className="mt-1 w-full accent-[#f97316]" />
                    </label>
                    <Row label="Total">
                        <select className={sel} value={p.ohms} onChange={(e) => onProps({ ohms: Number(e.target.value) })}>
                            {POT_VALUES.map((v) => (
                                <option key={v} value={v}>
                                    {fmtOhms(v)}
                                </option>
                            ))}
                        </select>
                    </Row>
                </>
            )}
            {part.kind === "multimeter" && (
                <Row label={`Mode: ${p.mode === "A" ? "amps (in series)" : "volts (in parallel)"}`}>
                    <button type="button" className={sel} onClick={() => onProps({ mode: p.mode === "A" ? "V" : "A" })}>
                        Switch to {p.mode === "A" ? "V" : "A"}
                    </button>
                </Row>
            )}
            {part.kind === "ammeter" && <p className="text-sm">Goes in series: in the loop, in a row with the part you measure. Never across a battery!</p>}
            {part.kind === "voltmeter" && <p className="text-sm">Goes in parallel: its two dots touch the two sides of the part you measure.</p>}
            {part.kind === "buzzer" && <p className="text-sm">{fmtOhms(p.ohms ?? 50)} buzzer. Louder with more current. It needs at least 10 mA.</p>}
            {part.kind === "motor" && <p className="text-sm">{fmtOhms(p.ohms ?? 8)} motor. Full speed at 6 V.</p>}
            {part.kind === "battery9" && <p className="text-sm">A 9 V battery. Careful: it is strong enough to burn a bulb or an LED.</p>}
            {st?.burnt && <p className="rounded-lg bg-[#7f1d1d] px-2 py-1 text-sm font-bold text-[#fecaca]">This part is burnt out. Fix the cause and it works again.</p>}
        </section>
    );
}
