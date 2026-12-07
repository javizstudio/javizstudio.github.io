"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { FAMOUS_ELEMENTS, TABLE_ELEMENTS, CAT_COLOR, byZ, bySymbol, type Element } from "../chemistry-lab/elements";
import { atomName, balanceReport, bondOrder, bondsUsed, charge, chargeText, mixPH, molarMass, moleculeFormula, parseFormula, pretty, react, setBond, shells, solveBalance, VALENCE, type AtomState } from "../chemistry-lab/engine";
import { LEVELS, MAX_ML, TOLERANCE, WORLDS, limitingReagent, solved, startState, targetGrams, type Level, type State } from "../chemistry-lab/levels";
import { AtomScene, type AtomTap } from "./chem/AtomScene";
import { BeakerScene, KitchenScene } from "./chem/Beaker";
import { IonicScene, MoleculeScene } from "./chem/MoleculeScene";
import { CATEGORIES, PeriodicTable } from "./chem/PeriodicTable";
import { ReactorScene } from "./chem/ReactorScene";

type Progress = Record<string, number>;
const SAVE_KEY = "chemistry-lab-v1";
/** Stars depend on how many wrong checks you made, and looking at the answer costs two stars */
const starsFor = (wrong: number, peeked: boolean) => (peeked || wrong > 3 ? 1 : wrong > 1 ? 2 : 3);

const MAX_P = 20;
const MAX_N = 22;
const MAX_E = 20;

function Slider({ label, value, min, max, step, unit, onChange, color = "#f97316" }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void; color?: string }) {
    return (
        <label className="block text-sm font-bold">
            <span className="flex justify-between">
                <span>{label}</span>
                <span className="font-mono">
                    {Number(value.toFixed(2))} {unit}
                </span>
            </span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full" style={{ accentColor: color }} />
        </label>
    );
}

function Stepper({ label, value, color, onMinus, onPlus, disableMinus, disablePlus }: { label: string; value: number; color: string; onMinus: () => void; onPlus: () => void; disableMinus: boolean; disablePlus: boolean }) {
    return (
        <div className="flex items-center gap-2">
            <span className="h-4 w-4 shrink-0 rounded-full border-2 border-[#1e293b]" style={{ background: color }} />
            <span className="flex-1 text-sm font-bold">{label}</span>
            <button type="button" aria-label={`remove one ${label}`} onClick={onMinus} disabled={disableMinus} className="h-10 w-10 rounded-xl border-2 border-border bg-card text-xl font-extrabold hover:bg-accent disabled:opacity-30">
                −
            </button>
            <span className="w-8 text-center font-mono text-lg font-bold">{value}</span>
            <button type="button" aria-label={`add one ${label}`} onClick={onPlus} disabled={disablePlus} className="h-10 w-10 rounded-xl border-2 border-border bg-card text-xl font-extrabold hover:bg-accent disabled:opacity-30">
                +
            </button>
        </div>
    );
}

// ---------- atom ----------

function AtomControls({ a, set }: { a: AtomState; set: (a: AtomState) => void }) {
    const c = charge(a);
    const sh = shells(a.e);
    return (
        <div className="flex flex-col gap-2">
            <Stepper label="Protons" value={a.p} color="#ef4444" onMinus={() => set({ ...a, p: a.p - 1 })} onPlus={() => set({ ...a, p: a.p + 1 })} disableMinus={a.p <= 0} disablePlus={a.p >= MAX_P} />
            <Stepper label="Neutrons" value={a.n} color="#94a3b8" onMinus={() => set({ ...a, n: a.n - 1 })} onPlus={() => set({ ...a, n: a.n + 1 })} disableMinus={a.n <= 0} disablePlus={a.n >= MAX_N} />
            <Stepper label="Electrons" value={a.e} color="#38bdf8" onMinus={() => set({ ...a, e: a.e - 1 })} onPlus={() => set({ ...a, e: a.e + 1 })} disableMinus={a.e <= 0} disablePlus={a.e >= MAX_E} />
            <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl bg-muted p-3 text-sm">
                <dt className="text-muted-foreground">Element</dt>
                <dd className="font-bold">{atomName(a)}</dd>
                <dt className="text-muted-foreground">Mass number</dt>
                <dd className="font-bold">{a.p + a.n}</dd>
                <dt className="text-muted-foreground">Charge</dt>
                <dd className="font-bold">{chargeText(c)}</dd>
                <dt className="text-muted-foreground">Shells</dt>
                <dd className="font-mono font-bold">{sh.length ? sh.join(", ") : "none"}</dd>
            </dl>
            <p className="text-xs text-muted-foreground">Tip: you can also tap a particle in the picture to remove it, or tap a ring to add an electron.</p>
        </div>
    );
}

function tapAtom(a: AtomState, what: AtomTap): AtomState {
    if (what === "p") return { ...a, p: Math.max(0, a.p - 1) };
    if (what === "n") return { ...a, n: Math.max(0, a.n - 1) };
    if (what === "e") return { ...a, e: Math.max(0, a.e - 1) };
    return { ...a, e: Math.min(MAX_E, a.e + 1) };
}

// ---------- element info ----------

function ElementInfo({ e }: { e: Element | undefined }) {
    if (!e) return <p className="text-sm text-muted-foreground">Tap an element to see its facts.</p>;
    return (
        <div className="flex items-center gap-3">
            <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-xl border-2 border-[#1e293b]" style={{ background: CAT_COLOR[e.cat] }}>
                <span className="text-xs font-bold">{e.z}</span>
                <span className="text-2xl font-extrabold leading-none">{e.sym}</span>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
                <dt className="text-muted-foreground">Name</dt>
                <dd className="font-bold">{e.name}</dd>
                <dt className="text-muted-foreground">Weight</dt>
                <dd className="font-bold">{e.mass} g/mol</dd>
                <dt className="text-muted-foreground">Group, period</dt>
                <dd className="font-bold">
                    {e.group}, {e.period}
                </dd>
                <dt className="text-muted-foreground">Family</dt>
                <dd className="font-bold capitalize">{e.cat}</dd>
            </dl>
        </div>
    );
}

function Legend() {
    return (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
            {CATEGORIES.map((c) => (
                <li key={c} className="flex items-center gap-1 capitalize">
                    <span className="h-3 w-3 rounded border border-[#1e293b]" style={{ background: CAT_COLOR[c] }} />
                    {c}
                </li>
            ))}
        </ul>
    );
}

// ---------- feedback ----------

function feedback(level: Level, st: State): string {
    if (level.kind === "atom" && st.kind === "atom") {
        const w = level.want;
        if (w.sym !== undefined && byZ(st.p)?.sym !== w.sym) return "Not the right element yet. Count the protons.";
        if (w.mass !== undefined && st.p + st.n !== w.mass) return `The mass number is ${st.p + st.n}. Protons plus neutrons must match the goal.`;
        if (w.charge !== undefined && charge(st) !== w.charge) return `The charge is ${chargeText(charge(st))}. Charge is protons minus electrons.`;
        if (w.full) return "The outer shell is not full yet.";
    }
    if (level.kind === "table" && st.kind === "table") {
        const right = st.picked.filter((z) => level.target.includes(z)).length;
        const wrong = st.picked.length - right;
        const missing = level.target.length - right;
        return `${right} right${wrong ? `, ${wrong} not part of the answer` : ""}${missing ? `, ${missing} still to find` : ""}.`;
    }
    if (level.kind === "molecule" && st.kind === "molecule") {
        const used = bondsUsed(level.atoms, st.bonds);
        const off = level.atoms.filter((a, i) => used[i] !== VALENCE[a]).length;
        return off ? `${off} atom${off === 1 ? " has" : "s have"} the wrong number of bonds. Look at the little numbers.` : "Every atom is happy, but the pieces must all be joined into one molecule.";
    }
    if (level.kind === "ionic" && st.kind === "ionic") return "Each non-metal should fill its outer shell, and the metal should give away all its outer electrons.";
    if (level.kind === "balance" && st.kind === "balance") return "Some atoms do not match. Red numbers show where. Use the smallest whole numbers.";
    if (level.kind === "acid" && st.kind === "acid") {
        const { pH } = mixPH(level.ca, st.va, level.cb, st.vb);
        const goal = level.lo === level.hi ? "exactly 7" : `between ${level.lo} and ${level.hi}`;
        return `The pH is ${pH.toFixed(2)}. You need ${goal}. ${pH < level.lo ? "Add more base or less acid." : "Add more acid or less base."}`;
    }
    if (level.kind === "kitchen" && st.kind === "kitchen") {
        const off = level.items.filter((i) => Math.abs((st.guess[i.id] ?? 7) - i.pH) > 1).map((i) => i.name);
        return `Still off: ${off.join(", ")}. Is it an acid, neutral or a base?`;
    }
    if ((level.kind === "weigh" || level.kind === "need") && (st.kind === "weigh" || st.kind === "need")) {
        const t = targetGrams(level);
        return st.grams < t ? "That is too light." : "That is too heavy.";
    }
    if (level.kind === "limit" && st.kind === "limit") {
        if (st.limiting !== limitingReagent(level)) return "Think in moles, not grams. Which reagent would be used up first?";
        return st.grams < targetGrams(level) ? "The product is heavier than that. Use the limiting reagent's moles." : "The product is lighter than that. Use the limiting reagent's moles.";
    }
    return "Not yet. Try again.";
}

function eqText(eq: { reactants: string[]; products: string[] }, coeffs: number[]) {
    const side = (fs: string[], off: number) => fs.map((f, i) => `${coeffs[off + i] > 1 ? coeffs[off + i] : ""}${pretty(f)}`).join(" + ");
    return `${side(eq.reactants, 0)} → ${side(eq.products, eq.reactants.length)}`;
}

// ---------- play ----------

function Play({ level, onBack, onDone }: { level: Level; onBack: () => void; onDone: (stars: number) => void }) {
    const [st, setSt] = useState<State>(() => startState(level));
    const [wrong, setWrong] = useState(0);
    const [msg, setMsg] = useState("");
    const [win, setWin] = useState(false);
    const [peeked, setPeeked] = useState(false);
    const [sel, setSel] = useState<number | null>(null);
    const [info, setInfo] = useState<number | null>(null);

    const change = (next: State) => {
        setSt(next);
        setMsg("");
    };
    const check = () => {
        if (solved(level, st)) {
            setWin(true);
            setMsg("");
        } else {
            setWrong((w) => w + 1);
            setMsg(feedback(level, st));
        }
    };
    const stars = starsFor(wrong, peeked);

    // ---- left side
    let stage: ReactNode = null;
    let controls: ReactNode = null;
    if (level.kind === "atom" && st.kind === "atom") {
        const a: AtomState = { p: st.p, n: st.n, e: st.e };
        stage = <AtomScene atom={a} onTap={(w) => change({ kind: "atom", ...tapAtom(a, w) })} />;
        controls = <AtomControls a={a} set={(x) => change({ kind: "atom", ...x })} />;
    }
    if (level.kind === "table" && st.kind === "table") {
        const toggle = (z: number) => {
            setInfo(z);
            change({ kind: "table", picked: st.picked.includes(z) ? st.picked.filter((x) => x !== z) : [...st.picked, z] });
        };
        stage = (
            <div className="rounded-3xl border-4 border-[#1e293b] bg-white p-2">
                <div className="overflow-x-auto">
                    <PeriodicTable picked={st.picked} onTap={toggle} />
                </div>
            </div>
        );
        controls = (
            <div className="flex flex-col gap-3">
                <p className="text-sm font-bold">Selected: {st.picked.length}</p>
                <ElementInfo e={info ? byZ(info) : undefined} />
                <button type="button" onClick={() => change({ kind: "table", picked: [] })} className="rounded-xl border-2 border-border px-3 py-1 text-sm font-semibold hover:bg-accent">
                    Clear my taps
                </button>
            </div>
        );
    }
    if (level.kind === "molecule" && st.kind === "molecule") {
        const tap = (i: number) => {
            if (sel === null) return setSel(i);
            if (sel === i) return setSel(null);
            change({ kind: "molecule", bonds: setBond(st.bonds, sel, i, (bondOrder(st.bonds, sel, i) + 1) % 4) });
            setSel(null);
        };
        stage = <MoleculeScene atoms={level.atoms} pos={level.pos} bonds={st.bonds} selected={sel} onTap={tap} />;
        controls = (
            <div className="flex flex-col gap-2 text-sm">
                <p className="text-2xl font-extrabold">{pretty(moleculeFormula(level.atoms))}</p>
                <p>
                    Tap one atom, then another. Each tap on the same pair adds a bond: single, double, triple, then none.
                </p>
                <p className="text-muted-foreground">The number on each atom is how many bonds it still wants. Green 0 means it is happy.</p>
                <button type="button" onClick={() => { setSel(null); change({ kind: "molecule", bonds: [] }); }} className="rounded-xl border-2 border-border px-3 py-1 font-semibold hover:bg-accent">
                    Remove all bonds
                </button>
            </div>
        );
    }
    if (level.kind === "ionic" && st.kind === "ionic") {
        const metalZ = bySymbol(level.metal)!.z;
        stage = <IonicScene metal={level.metal} metalZ={metalZ} nonmetals={level.nonmetals} got={st.got} />;
        controls = (
            <div className="flex flex-col gap-2">
                {level.nonmetals.map((s, i) => (
                    <Stepper key={i} label={`Electrons to ${s}${level.nonmetals.length > 1 ? ` #${i + 1}` : ""}`} value={st.got[i]} color="#38bdf8" onMinus={() => change({ kind: "ionic", got: st.got.map((g, k) => (k === i ? g - 1 : g)) })} onPlus={() => change({ kind: "ionic", got: st.got.map((g, k) => (k === i ? g + 1 : g)) })} disableMinus={st.got[i] <= 0} disablePlus={st.got[i] >= 3} />
                ))}
                <p className="text-xs text-muted-foreground">{level.metal} starts with {bySymbol(level.metal)!.z} electrons. Every electron you pass on makes {level.metal} more positive.</p>
            </div>
        );
    }
    if (level.kind === "balance" && st.kind === "balance") {
        const species = [...level.reactants, ...level.products];
        const rep = balanceReport(level, st.coeffs);
        const setC = (i: number, d: number) => change({ kind: "balance", coeffs: st.coeffs.map((c, k) => (k === i ? Math.max(1, Math.min(12, c + d)) : c)) });
        const answer = solveBalance(level);
        stage = (
            <div className="flex flex-col gap-4 rounded-3xl border-4 border-[#1e293b] bg-[#f0fdf4] p-4">
                <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-4">
                    {species.map((f, i) => (
                        <div key={i} className="flex items-center gap-2">
                            {i > 0 && <span className="text-2xl font-extrabold">{i === level.reactants.length ? "→" : "+"}</span>}
                            <div className="flex flex-col items-center gap-1">
                                <div className="flex items-center gap-1 rounded-2xl border-2 border-[#1e293b] bg-white px-2 py-1">
                                    <span className="min-w-[1.5ch] text-center text-2xl font-extrabold text-[#c2410c]">{st.coeffs[i]}</span>
                                    <span className="text-2xl font-bold">{pretty(f)}</span>
                                </div>
                                <div className="flex gap-1">
                                    <button type="button" aria-label={`less ${f}`} onClick={() => setC(i, -1)} className="h-10 w-10 rounded-xl border-2 border-border bg-card text-xl font-extrabold hover:bg-accent">
                                        −
                                    </button>
                                    <button type="button" aria-label={`more ${f}`} onClick={() => setC(i, 1)} className="h-10 w-10 rounded-xl border-2 border-border bg-card text-xl font-extrabold hover:bg-accent">
                                        +
                                    </button>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
                <table className="mx-auto w-full max-w-sm text-center text-lg font-bold">
                    <thead>
                        <tr className="text-sm text-muted-foreground">
                            <th>Atom</th>
                            <th>Left</th>
                            <th>Right</th>
                            <th />
                        </tr>
                    </thead>
                    <tbody>
                        {rep.map((r) => (
                            <tr key={r.element} className={r.ok ? "text-[#15803d]" : "text-[#dc2626]"}>
                                <td>{r.element}</td>
                                <td>{r.left}</td>
                                <td>{r.right}</td>
                                <td>{r.ok ? "✓" : "✗"}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        );
        const firstBad = rep.find((r) => !r.ok);
        controls = (
            <div className="flex flex-col gap-2 text-sm">
                <p>Atoms are never lost. Make every atom count match on both sides, with the smallest whole numbers.</p>
                {answer && !peeked && (
                    <button type="button" onClick={() => setMsg(`Hint: the smallest numbers add up to ${answer.reduce((a, b) => a + b, 0)}.${firstBad ? ` Look at ${firstBad.element} first.` : ""}`)} className="rounded-xl border-2 border-border px-3 py-1 font-semibold hover:bg-accent">
                        💡 Hint
                    </button>
                )}
                {answer && wrong >= 2 && (
                    <button type="button" onClick={() => { setPeeked(true); change({ kind: "balance", coeffs: answer }); }} className="rounded-xl border-2 border-border px-3 py-1 font-semibold hover:bg-accent">
                        Show me the answer (costs stars)
                    </button>
                )}
            </div>
        );
    }
    if (level.kind === "acid" && st.kind === "acid") {
        const mix = mixPH(level.ca, st.va, level.cb, st.vb);
        stage = <BeakerScene va={st.va} vb={st.vb} pH={mix.pH} maxTotal={2 * MAX_ML} acidLabel={`${level.ca} mol/L`} baseLabel={`${level.cb} mol/L`} />;
        controls = (
            <div className="flex flex-col gap-3">
                <Slider label="🔴 Acid (HCl)" value={st.va} min={0} max={MAX_ML} step={1} unit="mL" color="#ef4444" onChange={(va) => change({ ...st, va })} />
                <Slider label="🔵 Base (NaOH)" value={st.vb} min={0} max={MAX_ML} step={1} unit="mL" color="#6366f1" onChange={(vb) => change({ ...st, vb })} />
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl bg-muted p-3 text-sm">
                    <dt className="text-muted-foreground">H⁺ added</dt>
                    <dd className="font-mono font-bold">{(mix.molesH * 1000).toFixed(2)} mmol</dd>
                    <dt className="text-muted-foreground">OH⁻ added</dt>
                    <dd className="font-mono font-bold">{(mix.molesOH * 1000).toFixed(2)} mmol</dd>
                    <dt className="text-muted-foreground">Solution is</dt>
                    <dd className="font-bold">{st.va + st.vb === 0 ? "empty" : mix.pH < 7 ? "acidic" : mix.pH > 7 ? "basic" : "neutral"}</dd>
                </dl>
            </div>
        );
    }
    if (level.kind === "kitchen" && st.kind === "kitchen") {
        stage = <KitchenScene items={level.items} guess={st.guess} />;
        controls = (
            <div className="flex flex-col gap-3">
                {level.items.map((it) => (
                    <Slider key={it.id} label={it.name} value={st.guess[it.id] ?? 7} min={0} max={14} step={0.1} unit="pH" onChange={(v) => change({ kind: "kitchen", guess: { ...st.guess, [it.id]: v } })} />
                ))}
            </div>
        );
    }
    if ((level.kind === "weigh" || level.kind === "need") && (st.kind === "weigh" || st.kind === "need")) {
        const t = targetGrams(level);
        const max = Math.max(50, Math.ceil((t * 2.5) / 10) * 10);
        const formula = level.kind === "weigh" ? level.formula : [...level.reactants, ...level.products][level.want];
        const counts = parseFormula(formula);
        const cheat = Object.keys(counts).map((s) => `${s} = ${bySymbol(s)!.mass}`).join(" · ");
        const set = (g: number) => change({ kind: st.kind, grams: Math.max(0, Math.min(max, Math.round(g * 10) / 10)) });
        stage = (
            <div className="flex flex-col items-center gap-3 rounded-3xl border-4 border-[#1e293b] bg-[#fff7ed] p-5 text-center">
                {level.kind === "need" && <p className="text-xl font-bold">{eqText(level, solveBalance(level)!)}</p>}
                <p className="text-lg font-semibold">
                    {level.kind === "weigh" ? `${level.moles} mol of ${pretty(level.formula)}` : `${level.grams} g of ${pretty(level.reactants[level.known])} burn. How much ${pretty(formula)}?`}
                </p>
                <div className="rounded-2xl bg-[#0f172a] px-8 py-4 font-mono text-5xl font-bold text-[#4ade80]">{st.grams.toFixed(1)} g</div>
                <p className="text-sm text-muted-foreground">Atom weights: {cheat}</p>
            </div>
        );
        controls = (
            <div className="flex flex-col gap-3">
                <Slider label="⚖️ Scale" value={st.grams} min={0} max={max} step={0.1} unit="g" onChange={set} />
                <div className="flex gap-1">
                    {[-1, -0.1, 0.1, 1].map((d) => (
                        <button key={d} type="button" onClick={() => set(st.grams + d)} className="h-10 flex-1 rounded-xl border-2 border-border bg-card font-bold hover:bg-accent">
                            {d > 0 ? "+" : "−"}
                            {Math.abs(d)}
                        </button>
                    ))}
                </div>
                <p className="text-xs text-muted-foreground">Answers within {TOLERANCE * 100}% are fine.</p>
            </div>
        );
    }
    if (level.kind === "limit" && st.kind === "limit") {
        const r = react(level, level.grams);
        const total = level.grams.reduce((a, b) => a + b, 0);
        stage = (
            <ReactorScene
                reagents={level.reactants.map((f, i) => ({ formula: f, grams: level.grams[i] }))}
                product={level.products[0]}
                productGrams={win ? r.productGrams[0] : st.grams}
                productMax={total}
                leftover={r.leftover}
                run={win}
                chosen={st.limiting}
            />
        );
        controls = (
            <div className="flex flex-col gap-3">
                <fieldset className="flex flex-col gap-1">
                    <legend className="mb-1 text-sm font-bold">Which one runs out first?</legend>
                    {level.reactants.map((f, i) => (
                        <label key={i} className={`flex cursor-pointer items-center gap-2 rounded-xl border-2 px-3 py-2 font-semibold ${st.limiting === i ? "border-[#f97316] bg-[#ffedd5]" : "border-border bg-card"}`}>
                            <input type="radio" name="limiting" checked={st.limiting === i} onChange={() => change({ ...st, limiting: i })} />
                            {pretty(f)} ({level.grams[i]} g, {(level.grams[i] / molarMass(f)).toFixed(2)} mol)
                        </label>
                    ))}
                </fieldset>
                <p className="text-sm">Balanced: {eqText(level, solveBalance(level)!)}</p>
                <Slider label={`Product ${pretty(level.products[0])} made`} value={st.grams} min={0} max={total} step={0.1} unit="g" onChange={(grams) => change({ ...st, grams })} />
            </div>
        );
    }

    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-3 py-5">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-xl border-2 border-border bg-card px-3 py-1 font-semibold hover:bg-accent">
                    ← Map
                </button>
                <p className="font-bold">
                    {WORLDS[level.world].icon} {level.title}
                </p>
            </div>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
                <div className="min-w-0">{stage}</div>
                <aside className="flex flex-col gap-3">
                    <section className="card-pop p-4">
                        <p className="font-semibold leading-relaxed">{level.story}</p>
                        <p className="mt-2 rounded-lg bg-[#fef3c7] p-2 text-sm font-bold">🎯 {level.goal}</p>
                    </section>
                    <section className="card-pop flex flex-col gap-3 p-4">
                        {controls}
                        {!win && (
                            <button type="button" onClick={check} className="btn-chunky btn-chunky-primary">
                                ✅ Check
                            </button>
                        )}
                        {msg && !win && (
                            <p role="status" className="text-sm font-semibold text-[#b45309]">
                                {msg}
                            </p>
                        )}
                    </section>
                    {win && (
                        <section className="card-pop flex flex-col gap-2 bg-[#dcfce7] p-4">
                            <p className="text-xl font-extrabold">🎉 You did it! {"⭐".repeat(stars)}</p>
                            <p className="text-sm leading-relaxed">💡 {level.tip}</p>
                            <button type="button" onClick={() => onDone(stars)} className="btn-chunky btn-chunky-primary">
                                Next →
                            </button>
                        </section>
                    )}
                </aside>
            </div>
        </div>
    );
}

// ---------- free lab ----------

function FreeLab({ onBack }: { onBack: () => void }) {
    const [tab, setTab] = useState<"atom" | "table">("atom");
    const [a, setA] = useState<AtomState>({ p: 6, n: 6, e: 6 });
    const [info, setInfo] = useState<number | null>(26);
    const all = [...TABLE_ELEMENTS, ...FAMOUS_ELEMENTS];
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-3 py-5">
            <div className="flex items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-xl border-2 border-border bg-card px-3 py-1 font-semibold hover:bg-accent">
                    ← Map
                </button>
                <p className="font-bold">🔬 Free lab</p>
                <div className="ml-auto flex gap-1">
                    {(["atom", "table"] as const).map((t) => (
                        <button key={t} type="button" onClick={() => setTab(t)} aria-pressed={tab === t} className={`rounded-xl border-2 px-3 py-1 font-semibold ${tab === t ? "border-[#f97316] bg-[#ffedd5]" : "border-border bg-card"}`}>
                            {t === "atom" ? "Atom builder" : "Periodic table"}
                        </button>
                    ))}
                </div>
            </div>
            {tab === "atom" ? (
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
                    <AtomScene atom={a} onTap={(w) => setA(tapAtom(a, w))} />
                    <section className="card-pop p-4">
                        <AtomControls a={a} set={setA} />
                    </section>
                </div>
            ) : (
                <div className="flex flex-col gap-3">
                    <div className="rounded-3xl border-4 border-[#1e293b] bg-white p-2">
                        <div className="overflow-x-auto">
                            <PeriodicTable extra picked={info ? [info] : []} onTap={setInfo} />
                        </div>
                    </div>
                    <section className="card-pop flex flex-col gap-3 p-4">
                        <ElementInfo e={all.find((e) => e.z === info)} />
                        <Legend />
                    </section>
                </div>
            )}
        </div>
    );
}

// ---------- map ----------

export default function ChemistryLab() {
    const [progress, setProgress] = useState<Progress>({});
    const [loaded, setLoaded] = useState(false);
    const [levelId, setLevelId] = useState<string | null>(null);
    const [free, setFree] = useState(false);
    useEffect(() => {
        const t = setTimeout(() => {
            try {
                setProgress(JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Progress);
            } catch {
                /* ignore broken saves */
            }
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (loaded) localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
    }, [progress, loaded]);

    if (free) return <FreeLab onBack={() => setFree(false)} />;
    const level = LEVELS.find((l) => l.id === levelId);
    if (level) {
        const next = LEVELS[LEVELS.indexOf(level) + 1];
        return (
            <Play
                key={level.id}
                level={level}
                onBack={() => setLevelId(null)}
                onDone={(stars) => {
                    setProgress((p) => ({ ...p, [level.id]: Math.max(p[level.id] ?? 0, stars) }));
                    setLevelId(next ? next.id : null);
                }}
            />
        );
    }
    const total = Object.values(progress).reduce((a, b) => a + b, 0);
    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <div>
                    <Link href="/playground" className="text-sm font-semibold text-primary hover:underline">
                        ← Playground
                    </Link>
                    <h1 className="text-3xl font-extrabold">⚗️ Chemistry Lab</h1>
                    <p className="text-muted-foreground">Build atoms, join molecules, balance equations and mix acids. Real chemistry, one level at a time.</p>
                </div>
                <p className="ml-auto rounded-full border-2 border-border bg-card px-4 py-1 text-lg font-bold">
                    ⭐ {total} / {LEVELS.length * 3}
                </p>
            </header>
            <div className="grid gap-4 md:grid-cols-2">
                {WORLDS.map((w, wi) => {
                    const ls = LEVELS.filter((l) => l.world === wi);
                    const done = ls.filter((l) => (progress[l.id] ?? 0) > 0).length;
                    return (
                        <section key={w.title} className="card-pop p-4" style={{ borderTop: `6px solid ${w.color}` }}>
                            <h2 className="flex items-center gap-2 text-xl font-bold">
                                <span className="flex h-8 w-8 items-center justify-center rounded-full text-sm font-extrabold text-white" style={{ background: w.color }}>
                                    {wi + 1}
                                </span>
                                {w.icon} {w.title}
                                <span className="ml-auto text-sm font-semibold text-muted-foreground">
                                    {done}/{ls.length}
                                </span>
                            </h2>
                            <p className="mb-2 text-sm text-muted-foreground">{w.blurb}</p>
                            <div className="flex flex-col gap-2">
                                {ls.map((l) => {
                                    const s = progress[l.id] ?? 0;
                                    return (
                                        <button key={l.id} type="button" onClick={() => setLevelId(l.id)} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-2 text-left font-semibold hover:bg-accent">
                                            <span className="flex-1">{l.title}</span>
                                            <span aria-label={`${s} of 3 stars`}>
                                                {"⭐".repeat(s)}
                                                <span className="opacity-30">{"⭐".repeat(3 - s)}</span>
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </section>
                    );
                })}
                <section className="card-pop p-4" style={{ borderTop: "6px solid #64748b" }}>
                    <h2 className="text-xl font-bold">🔬 Free lab</h2>
                    <p className="mb-3 text-sm text-muted-foreground">No goals. Play with the atom builder, or explore the periodic table with a few famous heavy elements like gold and lead.</p>
                    <button type="button" onClick={() => setFree(true)} className="btn-chunky btn-chunky-primary">
                        Open the free lab
                    </button>
                </section>
            </div>
        </div>
    );
}
