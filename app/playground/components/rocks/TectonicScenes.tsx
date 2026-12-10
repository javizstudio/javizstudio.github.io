"use client";

import { FEATURE_EXAMPLES, FEATURE_NAMES, PLATE_SPEEDS, VOLCANOES, boundaryFeatures, viscosityOf, volcanoFor, type Motion, type PlateKind } from "../../rock-lab/tectonics";
import { Frame, Slider, type SceneProps } from "./common";

const MOTIONS: { id: Motion; label: string; icon: string }[] = [
    { id: "apart", label: "Pull apart", icon: "⬅️➡️" },
    { id: "together", label: "Push together", icon: "➡️⬅️" },
    { id: "slide", label: "Slide past", icon: "⬆️⬇️" },
];

const Peak = ({ x, y, w, h, fill = "#78716c", lava = false }: { x: number; y: number; w: number; h: number; fill?: string; lava?: boolean }) => (
    <g>
        <polygon points={`${x - w / 2},${y} ${x},${y - h} ${x + w / 2},${y}`} fill={fill} stroke="#0f172a" strokeWidth={1.5} />
        {lava && <circle cx={x} cy={y - h - 4} r={4} fill="#ef4444" />}
    </g>
);

function BoundaryPicture({ motion, a, b }: { motion: Motion; a: PlateKind; b: PlateKind }) {
    const feats = boundaryFeatures(motion, a, b);
    const top = (k: PlateKind) => (k === "continent" ? 104 : 138);
    if (motion === "slide") {
        // map view: two blocks sliding in opposite directions
        return (
            <Frame viewBox="0 0 400 240" label="Two plates sliding past each other, seen from above">
                <rect x={0} y={0} width={400} height={240} fill="#e2e8f0" />
                <rect x={20} y={30} width={170} height={180} fill="#a16207" stroke="#0f172a" strokeWidth={2} rx={6} />
                <rect x={212} y={30} width={168} height={180} fill="#ca8a04" stroke="#0f172a" strokeWidth={2} rx={6} />
                <polyline points="201,30 205,70 197,110 205,150 197,190 201,210" fill="none" stroke="#dc2626" strokeWidth={3} />
                <text x={105} y={90} textAnchor="middle" fontSize={34}>⬆️</text>
                <text x={296} y={170} textAnchor="middle" fontSize={34}>⬇️</text>
                <text x={200} y={228} textAnchor="middle" fontSize={13} fontWeight={700} fill="#0f172a">View from above. Crack = {FEATURE_NAMES[feats[0]].toLowerCase()}</text>
            </Frame>
        );
    }
    const gap = motion === "apart" ? 26 : 0;
    const xL = 200 - gap / 2;
    const xR = 200 + gap / 2;
    return (
        <Frame viewBox="0 0 400 240" label="Side view of two plates meeting">
            <rect x={0} y={0} width={400} height={240} fill="#bae6fd" />
            <rect x={0} y={170} width={400} height={70} fill="#ea580c" />
            <text x={200} y={226} textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff">Hot mantle</text>
            {/* sea for ocean plates */}
            {a === "ocean" && <rect x={0} y={104} width={xL} height={34} fill="#38bdf8" opacity={0.8} />}
            {b === "ocean" && <rect x={xR} y={104} width={400 - xR} height={34} fill="#38bdf8" opacity={0.8} />}
            {/* plates */}
            <rect x={0} y={top(a)} width={xL} height={170 - top(a)} fill={a === "continent" ? "#a16207" : "#475569"} stroke="#0f172a" strokeWidth={2} />
            <rect x={xR} y={top(b)} width={400 - xR} height={170 - top(b)} fill={b === "continent" ? "#a16207" : "#475569"} stroke="#0f172a" strokeWidth={2} />
            {a === "continent" && <rect x={0} y={top(a)} width={xL} height={6} fill="#16a34a" />}
            {b === "continent" && <rect x={xR} y={top(b)} width={400 - xR} height={6} fill="#16a34a" />}
            {feats.includes("ridge") && (
                <g>
                    <rect x={xL} y={140} width={gap} height={30} fill="#ef4444" />
                    <Peak x={200} y={140} w={70} h={26} fill="#334155" lava />
                    <text x={200} y={96} textAnchor="middle" fontSize={12} fontWeight={800} fill="#0f172a">New crust forms</text>
                </g>
            )}
            {feats.includes("rift-valley") && (
                <g>
                    <rect x={xL} y={top(a) + 18} width={gap} height={170 - top(a) - 18} fill="#ef4444" />
                    <text x={200} y={80} textAnchor="middle" fontSize={12} fontWeight={800} fill="#0f172a">The land sinks into a valley</text>
                </g>
            )}
            {feats.includes("trench") && (
                <g>
                    <polygon points={`150,${top(a)} 200,${top(a) + 50} 215,${top(a) + 74} 205,${top(a) + 74} 150,${top(a) + 30}`} fill="#0f172a" opacity={0.35} />
                    <text x={150} y={96} textAnchor="middle" fontSize={12} fontWeight={800} fill="#0f172a">Trench</text>
                </g>
            )}
            {feats.includes("volcanic-arc") && [265, 305, 345].map((x, i) => <Peak key={x} x={x} y={top(b)} w={36} h={34 - i * 4} fill="#78716c" lava />)}
            {feats.includes("island-arc") && [250, 285, 320].map((x, i) => <Peak key={x} x={x} y={top(b) + 4} w={30} h={42 - i * 6} fill="#64748b" lava />)}
            {feats.includes("fold-mountains") && (
                <g>
                    <Peak x={170} y={top(a)} w={80} h={50} fill="#94a3b8" />
                    <Peak x={215} y={top(a)} w={100} h={70} fill="#cbd5e1" />
                    <Peak x={262} y={top(a)} w={80} h={46} fill="#94a3b8" />
                </g>
            )}
            <text x={xL / 2} y={158} textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff">{a === "ocean" ? "Ocean plate" : "Continent plate"}</text>
            <text x={(xR + 400) / 2} y={158} textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff">{b === "ocean" ? "Ocean plate" : "Continent plate"}</text>
            {motion === "apart" && (
                <g stroke="#0f172a" strokeWidth={4} fill="#0f172a">
                    <line x1={150} y1={190} x2={100} y2={190} />
                    <line x1={250} y1={190} x2={300} y2={190} />
                    <polygon points="100,183 88,190 100,197" />
                    <polygon points="300,183 312,190 300,197" />
                </g>
            )}
            {motion === "together" && (
                <g stroke="#0f172a" strokeWidth={4} fill="#0f172a">
                    <line x1={90} y1={190} x2={140} y2={190} />
                    <line x1={310} y1={190} x2={260} y2={190} />
                    <polygon points="140,183 152,190 140,197" />
                    <polygon points="260,183 248,190 260,197" />
                </g>
            )}
        </Frame>
    );
}

function PlateButtons({ label, value, onPick }: { label: string; value: PlateKind; onPick: (k: PlateKind) => void }) {
    return (
        <div className="flex items-center gap-2">
            <span className="w-24 text-sm font-bold">{label}</span>
            {(["ocean", "continent"] as PlateKind[]).map((k) => (
                <button key={k} type="button" aria-pressed={value === k} onClick={() => onPick(k)} className={`rounded-xl border-2 px-3 py-2 text-sm font-bold ${value === k ? "border-[#ea580c] bg-[#ffedd5]" : "border-border bg-card hover:bg-accent"}`}>
                    {k === "ocean" ? "🌊 Ocean" : "⛰️ Continent"}
                </button>
            ))}
        </div>
    );
}

export function BoundaryScene({ level, state, set }: SceneProps<"boundary">) {
    const motion = state.motion ?? "still";
    const a = state.a ?? level.a;
    const b = state.b ?? level.b;
    const feats = boundaryFeatures(motion, a, b);
    return (
        <div className="flex flex-col gap-3">
            <BoundaryPicture motion={motion} a={a} b={b} />
            <div className="grid grid-cols-3 gap-2">
                {MOTIONS.map((m) => (
                    <button key={m.id} type="button" aria-pressed={motion === m.id} onClick={() => set({ ...state, motion: m.id, a, b })} className={`rounded-xl border-2 px-2 py-3 text-sm font-bold ${motion === m.id ? "border-[#ea580c] bg-[#ffedd5]" : "border-border bg-card hover:bg-accent"}`}>
                        <span className="block text-lg">{m.icon}</span>
                        {m.label}
                    </button>
                ))}
            </div>
            <PlateButtons label="Left plate" value={a} onPick={(k) => set({ ...state, motion, a: k, b })} />
            <PlateButtons label="Right plate" value={b} onPick={(k) => set({ ...state, motion, a, b: k })} />
            <div className="rounded-xl border-2 border-border bg-card p-3 text-sm" aria-live="polite">
                {feats.length ? (
                    <p>
                        You made: <b>{feats.map((f) => FEATURE_NAMES[f]).join(" + ")}</b>. Real example: {feats.map((f) => FEATURE_EXAMPLES[f]).join(", ")}.
                    </p>
                ) : (
                    <p className="text-muted-foreground">Nothing is moving yet. Choose a motion.</p>
                )}
            </div>
            <details className="rounded-xl border-2 border-border bg-card p-3 text-sm">
                <summary className="cursor-pointer font-bold">How fast do plates move?</summary>
                <ul className="mt-1 list-disc pl-5">
                    {PLATE_SPEEDS.map((s) => (
                        <li key={s.what}>
                            {s.what}: {s.cmPerYear} cm a year
                        </li>
                    ))}
                </ul>
            </details>
        </div>
    );
}

function VolcanoPicture({ type }: { type: ReturnType<typeof volcanoFor> }) {
    const base = 200;
    const shape =
        type === "shield" ? "M10,200 C120,175 160,150 200,146 C240,150 280,175 390,200 Z" : type === "stratovolcano" ? "M90,200 C150,170 170,90 200,52 C230,90 250,170 310,200 Z" : "M150,200 L188,128 L212,128 L250,200 Z";
    const crater = type === "shield" ? { x: 200, y: 146 } : type === "stratovolcano" ? { x: 200, y: 52 } : { x: 200, y: 128 };
    return (
        <Frame viewBox="0 0 400 230" label={`A ${type.replace("-", " ")}`}>
            <rect width={400} height={230} fill="#e0f2fe" />
            <rect y={base} width={400} height={30} fill="#65a30d" />
            <path d={shape} fill={type === "cinder-cone" ? "#7c2d12" : type === "shield" ? "#57534e" : "#78716c"} stroke="#0f172a" strokeWidth={2} />
            {type === "stratovolcano" && <path d="M120,185 C165,160 180,110 195,70 M280,185 C235,160 220,110 205,70" stroke="#a8a29e" strokeWidth={2} fill="none" />}
            <circle cx={crater.x} cy={crater.y - 6} r={9} fill="#ef4444" />
            {type === "shield" && <path d="M200,146 C170,170 120,185 60,196 M200,146 C230,170 280,185 340,196" stroke="#ef4444" strokeWidth={3} fill="none" strokeLinecap="round" />}
            {type === "stratovolcano" && <path d="M200,40 C190,20 215,12 205,-4" stroke="#64748b" strokeWidth={8} fill="none" strokeLinecap="round" opacity={0.6} />}
            {type === "cinder-cone" && [0, 1, 2, 3].map((i) => <circle key={i} cx={190 + i * 8} cy={112 - i * 10} r={3} fill="#451a03" />)}
        </Frame>
    );
}

export function VolcanoScene({ level, state, set }: SceneProps<"volcano">) {
    const silica = state.silica ?? level.silica;
    const amount = state.amount ?? level.amount;
    const type = volcanoFor(silica, amount);
    const info = VOLCANOES.find((v) => v.id === type)!;
    const visc = viscosityOf(silica);
    const label = { low: "runny, like syrup", medium: "thick, like honey", high: "stiff, like toothpaste" }[visc];
    return (
        <div className="flex flex-col gap-3">
            <VolcanoPicture type={type} />
            <Slider label="Silica in the magma" value={silica} min={40} max={75} step={1} unit="%" onChange={(v) => set({ silica: v, amount })} />
            <p className="text-sm">
                Thickness (viscosity): <b>{visc}</b>, {label}.
            </p>
            <div className="flex items-center gap-2">
                <span className="text-sm font-bold">Magma amount</span>
                {(["small", "large"] as const).map((k) => (
                    <button key={k} type="button" aria-pressed={amount === k} onClick={() => set({ silica, amount: k })} className={`rounded-xl border-2 px-3 py-2 text-sm font-bold ${amount === k ? "border-[#ea580c] bg-[#ffedd5]" : "border-border bg-card hover:bg-accent"}`}>
                        {k === "small" ? "A little" : "A lot"}
                    </button>
                ))}
            </div>
            <div className="rounded-xl border-2 border-border bg-card p-3 text-sm" aria-live="polite">
                <p className="text-lg font-extrabold">{info.name}</p>
                <p>Shape: {info.shape}.</p>
                <p>{info.erupts}</p>
                <p className="text-muted-foreground">Example: {info.example}</p>
            </div>
            <p className="text-xs text-muted-foreground">Simplified: real volcanoes also depend on gas, water and how long they erupt.</p>
        </div>
    );
}
