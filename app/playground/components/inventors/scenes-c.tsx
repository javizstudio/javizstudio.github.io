import { Arrow, Gear, INK, Person, Stage, T, clamp01, f, loop, pointAt, pulse, rad } from "./kit";
import type { SceneProps } from "./scene-types";

// Scenes for stories 21 to 30.

const GERMS = Array.from({ length: 70 }, (_, i) => {
    const a = i * 2.399963;
    const r = 70 * Math.sqrt((i + 0.5) / 70);
    return [160 + r * Math.cos(a), 100 + r * Math.sin(a)] as [number, number];
});

export function PenicillinScene({ step, t }: SceneProps) {
    const R = step === 0 ? 30 + 6 * pulse(t, 3) : 34;
    const dying = step === 3 ? loop(t, 4) : 0;
    return (
        <Stage label="Mould on a dish with a clear ring where germs cannot grow" sky="#f7fee7">
            {step <= 1 || step === 3 ? (
                <g>
                    <circle cx="160" cy="100" r="82" fill="#fef3c7" stroke="#94a3b8" strokeWidth="4" />
                    {GERMS.map(([x, y], i) => {
                        const d = Math.hypot(x - 160, y - 100);
                        if (step !== 3 && d < R + 4) return null;
                        const gone = step === 3 && dying * 90 > 90 - (d % 90) ? 0.15 : 1;
                        return <circle key={i} cx={f(x)} cy={f(y)} r="4" fill="#a855f7" opacity={gone} />;
                    })}
                    {step !== 3 && <circle cx="160" cy="100" r="14" fill="#65a30d" stroke="#365314" strokeWidth="2.5" />}
                    {step === 1 &&
                        Array.from({ length: 8 }, (_, i) => {
                            const k = loop(t * 0.5 + i / 8, 1);
                            return <circle key={i} cx={f(160 + (14 + 24 * k) * Math.cos(rad(i * 45)))} cy={f(100 + (14 + 24 * k) * Math.sin(rad(i * 45)))} r="3" fill="#0ea5e9" opacity={f(1 - k)} />;
                        })}
                </g>
            ) : (
                <g>
                    {[0, 1, 2].map((i) => {
                        const level = 20 + 40 * loop(t * 0.3 + i * 0.3, 1);
                        return (
                            <g key={i} transform={`translate(${60 + i * 80} 40)`}>
                                <path d="M10 0 H40 V30 L56 100 Q58 120 40 120 H10 Q-8 120 -6 100 L10 30Z" fill="#fff" fillOpacity="0.7" stroke={INK} strokeWidth="2.5" />
                                <path d={`M-4 ${f(120 - level)} H54 L56 100 Q58 120 40 120 H10 Q-8 120 -6 100Z`} fill="#fde047" opacity="0.85" />
                            </g>
                        );
                    })}
                    <T x={160} y={186} size={11}>Florey, Chain and a big team made lots</T>
                </g>
            )}
            {step === 0 && <T x={160} y={14} size={11}>no germs near the mould!</T>}
            {step === 1 && <T x={160} y={14} size={11}>the mould makes penicillin</T>}
            {step === 3 && (
                <g>
                    <circle cx="276" cy="40" r="14" fill="#fb7185" stroke={INK} strokeWidth="2" />
                    {Array.from({ length: 8 }, (_, i) => <line key={i} x1={f(276 + 14 * Math.cos(rad(i * 45)))} y1={f(40 + 14 * Math.sin(rad(i * 45)))} x2={f(276 + 20 * Math.cos(rad(i * 45)))} y2={f(40 + 20 * Math.sin(rad(i * 45)))} stroke="#fb7185" strokeWidth="3" />)}
                    <T x={276} y={74} size={9}>virus (colds, flu)</T>
                    <T x={276} y={86} size={9} fill="#dc2626">not stopped</T>
                    <T x={160} y={14} size={11}>germs (bacteria) fade away</T>
                </g>
            )}
        </Stage>
    );
}

export function KevlarScene({ step, t }: SceneProps) {
    const amp = step === 0 ? 13 : step === 1 ? 13 * (1 - clamp01(loop(t, 4) * 1.6)) : 0;
    const ys = [40, 62, 84, 106, 128];
    return (
        <Stage label="Long molecule chains, tangled and then lined up straight" sky="#fefce8">
            {step <= 2 && (
                <g>
                    {ys.map((y0, i) => (
                        <polyline key={i} points={Array.from({ length: 27 }, (_, k) => `${30 + k * 10},${f(y0 + (step === 0 ? 12 * Math.sin(k * 0.9 + i * 2 + t) : amp * Math.sin(k * 0.9 + i * 2)))}`).join(" ")} fill="none" stroke={["#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7"][i]} strokeWidth="4" strokeLinecap="round" />
                    ))}
                </g>
            )}
            {step === 0 && <T x={160} y={176} size={11}>usually the chains are tangled</T>}
            {step === 1 && <T x={160} y={176} size={11}>in Kevlar they line up, side by side</T>}
            {step === 2 && (
                <g>
                    {[0, 1, 2, 3].map((i) => (
                        <line key={i} x1={80 + i * 50} y1={f(40 + 6 * pulse(t, 1))} x2={80 + i * 50} y2={128} stroke="#94a3b8" strokeWidth="2" strokeDasharray="3 3" />
                    ))}
                    <Arrow x1={30} y1={160} x2={4 + f(10 * pulse(t, 1))} y2={160} color="#dc2626" />
                    <Arrow x1={290} y1={160} x2={316 - f(10 * pulse(t, 1))} y2={160} color="#dc2626" />
                    <T x={160} y={176} size={11}>pull! All the chains share the load.</T>
                </g>
            )}
            {step === 3 && (
                <g>
                    {Array.from({ length: 8 }, (_, i) => <line key={`v${i}`} x1={180 + i * 14} y1="30" x2={180 + i * 14} y2="170" stroke="#facc15" strokeWidth="4" />)}
                    {Array.from({ length: 10 }, (_, i) => <line key={`h${i}`} x1="180" y1={36 + i * 14} x2="278" y2={36 + i * 14} stroke="#ca8a04" strokeWidth="4" />)}
                    {(() => {
                        const k = clamp01(loop(t, 3) * 1.3);
                        const x = k < 0.8 ? 30 + (k / 0.8) * 130 : 160 - 4 * (k - 0.8) * 10;
                        return <circle cx={f(x)} cy="100" r="14" fill="#64748b" stroke={INK} strokeWidth="2.5" />;
                    })()}
                    <T x={100} y={60} size={12}>stop!</T>
                    <T x={160} y={192} size={11}>woven Kevlar cloth stops a fast ball</T>
                </g>
            )}
        </Stage>
    );
}

export function HoppingScene({ step, t }: SceneProps) {
    const pattern = [2, 5, 1, 4, 0, 3, 5, 2];
    const col = Math.floor(loop(t, 6) * 8);
    const cell = (c: number, r: number, fill: string, key: string) => <rect key={key} x={46 + c * 30} y={24 + r * 22} width="26" height="18" rx="3" fill={fill} stroke="#94a3b8" strokeWidth="1" />;
    return (
        <Stage label="A radio signal hopping between channels" sky="#fdf2f8">
            {(step <= 1 || step === 3) && (
                <g>
                    {Array.from({ length: 6 }, (_, r) => Array.from({ length: 8 }, (_, c) => cell(c, r, "#fff", `${r}-${c}`)))}
                    <T x={24} y={22} size={9} fill="#64748b">channel</T>
                    <T x={160} y={170} size={9} fill="#64748b">time →</T>
                </g>
            )}
            {step === 0 && (
                <g>
                    {Array.from({ length: 8 }, (_, c) => cell(c, 3, c <= col ? "#60a5fa" : "#dbeafe", `s${c}`))}
                    <rect x="46" y="66" width="236" height="22" rx="3" fill="#ef4444" opacity={f(0.2 + 0.4 * pulse(t, 1))} />
                    <T x={160} y={192} size={11}>one channel: easy to block</T>
                </g>
            )}
            {step === 1 && (
                <g>
                    {pattern.map((r, c) => cell(c, r, c <= col ? "#a855f7" : "#f3e8ff", `p${c}`))}
                    <T x={160} y={192} size={11}>jump to a new channel every moment</T>
                </g>
            )}
            {step === 2 && (
                <g>
                    {[0, 1].map((i) => (
                        <g key={i} transform={`translate(${i === 0 ? 30 : 190} 30)`}>
                            <rect width="100" height="64" rx="8" fill="#fff" stroke={INK} strokeWidth="2" />
                            {pattern.map((r, c) => (
                                <circle key={c} cx={10 + c * 11.5} cy={8 + r * 9} r="3.5" fill={c === col ? "#ef4444" : "#7c3aed"} />
                            ))}
                            <T x={50} y={84} size={11}>{i === 0 ? "sender" : "receiver"}</T>
                        </g>
                    ))}
                    <Arrow x1={140} y1={62} x2={180} y2={62} color="#a855f7" />
                    <T x={160} y={150} size={11}>both follow the same secret pattern</T>
                    <T x={160} y={170} size={9}>(a paper roll, like a player piano)</T>
                </g>
            )}
            {step === 3 && (
                <g>
                    {pattern.map((r, c) => cell(c, r, "#e9d5ff", `q${c}`))}
                    <rect x={46 + col * 30} y={24 + ((pattern[col] + 2) % 6) * 22} width="26" height="18" rx="3" fill="#ef4444" />
                    <T x={160} y={192} size={11} fill="#dc2626">a jammer guesses the wrong channel</T>
                </g>
            )}
        </Stage>
    );
}

export function ComputerScene({ step, t }: SceneProps) {
    const bits = Array.from({ length: 8 }, (_, i) => ((Math.floor(t * 3) * 7 + i * 5) % 3 === 0 ? "1" : "0")).join("");
    const lit = (n: number) => (step === n ? 1 : 0.35);
    const pathIn: [number, number][] = [[78, 100], [118, 100]];
    const pathOut: [number, number][] = [[204, 100], [244, 100]];
    return (
        <Stage label="Input, processor and output of a computer" sky="#eef2ff">
            <g opacity={step === 0 ? 1 : lit(1)}>
                <rect x="14" y="76" width="64" height="48" rx="8" fill="#e2e8f0" stroke={INK} strokeWidth="2.5" />
                {[0, 1, 2, 3].map((i) => <rect key={i} x={22 + i * 13} y="86" width="10" height="8" rx="2" fill="#94a3b8" />)}
                {[0, 1, 2, 3].map((i) => <rect key={i} x={22 + i * 13} y="100" width="10" height="8" rx="2" fill="#94a3b8" />)}
                <T x={46} y={144} size={10}>input</T>
            </g>
            <g opacity={step === 0 ? 1 : lit(2)}>
                <rect x="118" y="62" width="86" height="76" rx="8" fill="#c7d2fe" stroke={INK} strokeWidth="2.5" />
                <T x={161} y={82} size={10}>processor</T>
                <T x={161} y={102} size={14} fill="#4338ca">{bits}</T>
                <T x={161} y={124} size={10}>memory</T>
            </g>
            <g opacity={step === 0 ? 1 : lit(3)}>
                <rect x="244" y="64" width="64" height="48" rx="6" fill="#0f172a" stroke={INK} strokeWidth="2.5" />
                <T x={276} y={96} size={24} fill="#4ade80">{step === 3 ? "5" : "?"}</T>
                <rect x="268" y="112" width="16" height="10" fill="#94a3b8" />
                <T x={276} y={144} size={10}>output</T>
            </g>
            {step === 0 && (
                <g>
                    <T x={160} y={36} size={12} fill={Math.floor(loop(t, 6) * 3) === 0 ? "#dc2626" : INK}>1. take 2</T>
                    <T x={160} y={52} size={12} fill={Math.floor(loop(t, 6) * 3) === 1 ? "#dc2626" : INK}>2. add 3</T>
                    <T x={160} y={168} size={12} fill={Math.floor(loop(t, 6) * 3) === 2 ? "#dc2626" : INK}>3. show the answer</T>
                </g>
            )}
            {step === 1 && [0, 1, 2].map((i) => {
                const [x, y] = pointAt(pathIn, loop(t * 0.6 + i / 3, 1));
                return <circle key={i} cx={f(x)} cy={f(y)} r="5" fill="#f59e0b" />;
            })}
            {step === 3 && [0, 1, 2].map((i) => {
                const [x, y] = pointAt(pathOut, loop(t * 0.6 + i / 3, 1));
                return <circle key={i} cx={f(x)} cy={f(y)} r="5" fill="#22c55e" />;
            })}
            {step === 2 && <T x={161} y={170} size={11}>numbers made of 0s and 1s</T>}
        </Stage>
    );
}

export function AnalyticalScene({ step, t }: SceneProps) {
    return (
        <Stage label="Ada Lovelace's notes about a machine of gears" sky="#faf5ff">
            {step <= 1 && (
                <g>
                    {[0, 1, 2].map((c) => (
                        <g key={c}>
                            {[0, 1, 2].map((r) => (
                                <Gear key={r} cx={200 + c * 40} cy={46 + r * 40} r={17} teeth={8} rot={(c + r) % 2 === 0 ? t * 50 : -t * 50 + 20} fill={["#fcd34d", "#a7f3d0", "#fca5a5"][c]} />
                            ))}
                        </g>
                    ))}
                    <T x={240} y={180} size={10}>the Analytical Engine (a design)</T>
                </g>
            )}
            {step === 1 && (
                <g>
                    {Array.from({ length: 5 }, (_, i) => {
                        const x = ((i * 34 - t * 20) % 170 + 170) % 170;
                        return (
                            <g key={i} transform={`translate(${f(x - 4)} 70)`}>
                                <rect width="28" height="50" rx="3" fill="#fef3c7" stroke={INK} strokeWidth="2" />
                                {[0, 1, 2, 3].map((k) => <circle key={k} cx={7 + (k % 2) * 14} cy={10 + k * 10} r="3" fill={(i + k) % 3 === 0 ? "#fef3c7" : INK} />)}
                            </g>
                        );
                    })}
                    <T x={80} y={150} size={10}>punched cards give the steps</T>
                </g>
            )}
            {step >= 2 && (
                <g>
                    <Person x={70} y={64} s={1.1} hue={285} mood="smile" hair="#2a1608" />
                    <rect x="130" y="46" width="80" height="96" rx="4" fill="#fff" stroke={INK} strokeWidth="2" />
                    {[0, 1, 2, 3, 4].map((i) => (
                        <g key={i}>
                            <line x1="138" y1={60 + i * 18} x2="202" y2={60 + i * 18} stroke="#cbd5e1" strokeWidth="1.5" />
                            <T x={146} y={56 + i * 18} size={8} anchor="start" fill="#7c3aed">{["step 1", "step 2", "step 3", "step 4", "step 5"][i]}</T>
                        </g>
                    ))}
                    <T x={170} y={160} size={10}>{"Ada's note: a list of steps"}</T>
                </g>
            )}
            {step === 3 &&
                [0, 1, 2].map((i) => {
                    const k = loop(t * 0.4 + i / 3, 1);
                    return <T key={i} x={f(246 + i * 20)} y={f(130 - 80 * k)} size={20} fill="#7c3aed">♪</T>;
                })}
            {step === 3 && <T x={270} y={160} size={10}>maybe even music?</T>}
        </Stage>
    );
}

export function CompilerScene({ step, t }: SceneProps) {
    const bits = (n: number) => Array.from({ length: n }, (_, i) => ((Math.floor(t * 2) + i * 3) % 4 < 2 ? "0" : "1")).join("");
    return (
        <Stage label="A compiler turning words into machine code" sky="#ecfeff">
            {step === 0 && (
                <g>
                    <rect x="96" y="60" width="128" height="60" rx="10" fill="#0f172a" stroke={INK} strokeWidth="3" />
                    <T x={160} y={96} size={20} fill="#4ade80">{bits(8)}</T>
                    <T x={160} y={150} size={11}>a computer understands only 0s and 1s</T>
                </g>
            )}
            {step === 1 && (
                <g>
                    <Person x={80} y={80} s={1.1} hue={170} mood="worry" />
                    <rect x="130" y="40" width="150" height="46" rx="14" fill="#fff" stroke={INK} strokeWidth="2.5" />
                    <T x={205} y={70} size={17}>ADD 2 AND 3</T>
                    <T x={160} y={160} size={11}>people prefer easy words</T>
                </g>
            )}
            {step >= 2 && (
                <g>
                    <rect x="12" y="60" width="92" height="56" rx="10" fill="#fff" stroke={INK} strokeWidth="2.5" />
                    <T x={58} y={93} size={13}>ADD 2 AND 3</T>
                    <rect x="216" y="60" width="92" height="56" rx="10" fill="#0f172a" stroke={INK} strokeWidth="2.5" />
                    <T x={262} y={93} size={14} fill="#4ade80">{bits(8)}</T>
                    <rect x="126" y="50" width="68" height="76" rx="10" fill="#fde68a" stroke={INK} strokeWidth="2.5" />
                    <Gear cx={160} cy={76} r={16} teeth={8} rot={t * 90} fill="#fff" />
                    <T x={160} y={116} size={10}>compiler</T>
                    {[0, 1, 2].map((i) => {
                        const q = loop(t * 0.5 + i / 3, 1);
                        return <circle key={i} cx={f(104 + 112 * q)} cy={f(88)} r="4" fill={q < 0.5 ? "#2563eb" : "#16a34a"} />;
                    })}
                    {step === 2 && <T x={160} y={158} size={11}>words in, machine code out</T>}
                    {step === 3 && (
                        <g>
                            <T x={160} y={158} size={11}>{"Grace Hopper's A-0 did this in 1952"}</T>
                            <T x={160} y={178} size={11} fill="#16a34a">✓ no more hand-written 0s and 1s</T>
                        </g>
                    )}
                </g>
            )}
        </Stage>
    );
}

const NET: Record<string, [number, number]> = { A: [34, 100], B: [286, 100], R1: [110, 46], R2: [110, 154], R3: [180, 100], R4: [236, 46], R5: [236, 154] };
const EDGES = [["A", "R1"], ["A", "R2"], ["R1", "R3"], ["R2", "R3"], ["R1", "R4"], ["R2", "R5"], ["R3", "R4"], ["R3", "R5"], ["R4", "B"], ["R5", "B"]];
const ROUTES: string[][] = [["A", "R1", "R4", "B"], ["A", "R1", "R3", "R5", "B"], ["A", "R2", "R5", "B"], ["A", "R2", "R3", "R4", "B"]];
const PACKET_COLORS = ["#ef4444", "#f59e0b", "#22c55e", "#3b82f6"];

export function InternetScene({ step, t }: SceneProps) {
    return (
        <Stage label="A message cut into packets travelling across a network" sky="#f0f9ff">
            {EDGES.map(([a, b]) => (
                <line key={a + b} x1={NET[a][0]} y1={NET[a][1]} x2={NET[b][0]} y2={NET[b][1]} stroke="#94a3b8" strokeWidth="3" />
            ))}
            {Object.entries(NET).map(([k, [x, y]]) =>
                k === "A" || k === "B" ? (
                    <g key={k}>
                        <rect x={x - 18} y={y - 14} width="36" height="26" rx="4" fill="#fff" stroke={INK} strokeWidth="2.5" />
                        <rect x={x - 8} y={y + 12} width="16" height="5" fill="#94a3b8" />
                    </g>
                ) : (
                    <circle key={k} cx={x} cy={y} r="11" fill="#bae6fd" stroke={INK} strokeWidth="2.5" />
                ),
            )}
            {step === 0 && <T x={160} y={192} size={11}>cables join the computers</T>}
            {step === 1 && (
                <g>
                    <rect x="8" y="172" width="52" height="16" rx="3" fill="#fff" stroke={INK} strokeWidth="2" />
                    <T x={34} y={183} size={9}>HELLO!</T>
                    {PACKET_COLORS.map((c, i) => (
                        <g key={c}>
                            <rect x={f(70 + i * 14 + 4 * Math.sin(t * 3 + i))} y="174" width="12" height="12" rx="2" fill={c} stroke={INK} strokeWidth="1.5" />
                            <T x={f(76 + i * 14 + 4 * Math.sin(t * 3 + i))} y={183} size={8} fill="#fff">{String(i + 1)}</T>
                        </g>
                    ))}
                    <T x={222} y={183} size={10}>the message is cut into packets</T>
                </g>
            )}
            {step === 2 &&
                ROUTES.map((route, i) => {
                    const k = loop(t * 0.22 + i * 0.07, 1);
                    const [x, y] = pointAt(route.map((n) => NET[n]), k);
                    return (
                        <g key={i}>
                            <rect x={f(x - 6)} y={f(y - 6)} width="12" height="12" rx="2" fill={PACKET_COLORS[i]} stroke={INK} strokeWidth="1.5" />
                            <T x={f(x)} y={f(y + 3)} size={8} fill="#fff">{String(i + 1)}</T>
                        </g>
                    );
                })}
            {step === 2 && <T x={160} y={192} size={11}>each packet picks its own way</T>}
            {step === 3 && (
                <g>
                    {PACKET_COLORS.map((c, i) => (
                        <g key={c}>
                            <rect x={40 + i * 56} y="172" width="48" height="18" rx="4" fill={c} stroke={INK} strokeWidth="2" opacity={f(0.5 + 0.5 * pulse(t, 1.4))} />
                            <T x={64 + i * 56} y={185} size={11} fill="#fff">{String(i + 1)}</T>
                        </g>
                    ))}
                    <T x={160} y={199} size={10}>packets arrive and are put in order</T>
                </g>
            )}
        </Stage>
    );
}

export function WebScene({ step, t }: SceneProps) {
    const clickK = loop(t, 3);
    return (
        <Stage label="Linked pages, a browser and a web server" sky="#f0fdfa">
            {step === 0 && (
                <g>
                    {[[60, 50], [150, 110], [240, 50], [100, 140], [220, 140]].map(([x, y], i) => (
                        <g key={i} transform={`translate(${x} ${f(y + 4 * Math.sin(t * 1.5 + i))}) rotate(${(i - 2) * 6})`}>
                            <rect width="44" height="54" rx="3" fill="#fff" stroke={INK} strokeWidth="2" />
                            <T x={22} y={34} size={20} fill="#94a3b8">?</T>
                        </g>
                    ))}
                    <T x={160} y={192} size={11}>lots of files, but how to find them?</T>
                </g>
            )}
            {step === 1 && (
                <g>
                    {[[40, 50], [140, 100], [240, 50]].map(([x, y], i) => (
                        <g key={i} transform={`translate(${x} ${y})`}>
                            <rect width="56" height="66" rx="3" fill="#fff" stroke={INK} strokeWidth="2" />
                            <line x1="8" y1="14" x2="48" y2="14" stroke="#94a3b8" strokeWidth="3" />
                            <line x1="8" y1="26" x2="40" y2="26" stroke="#94a3b8" strokeWidth="3" />
                            <line x1="8" y1="48" x2="40" y2="48" stroke="#2563eb" strokeWidth="3" />
                        </g>
                    ))}
                    <Arrow x1={96} y1={98} x2={f(136 + 4 * pulse(t, 1))} y2={118} color="#2563eb" w={2.5} />
                    <Arrow x1={196} y1={118} x2={f(236 + 4 * pulse(t, 1))} y2={98} color="#2563eb" w={2.5} />
                    <T x={160} y={192} size={11}>pages joined by links. Click to jump!</T>
                </g>
            )}
            {step >= 2 && (
                <g>
                    <rect x="12" y="24" width="150" height="124" rx="8" fill="#fff" stroke={INK} strokeWidth="2.5" />
                    <rect x="12" y="24" width="150" height="24" rx="8" fill="#e2e8f0" stroke={INK} strokeWidth="2.5" />
                    <T x={24} y={40} size={9} anchor="start" fill="#0f766e">example.org/page</T>
                    <T x={87} y={168} size={10}>browser</T>
                    <rect x="232" y="52" width="70" height="90" rx="6" fill="#cbd5e1" stroke={INK} strokeWidth="2.5" />
                    {[0, 1, 2].map((i) => <rect key={i} x="242" y={62 + i * 26} width="50" height="16" rx="3" fill="#94a3b8" />)}
                    <T x={267} y={162} size={10}>web server</T>
                    {step === 2 && <Arrow x1={170} y1={72} x2={f(222 - 0)} y2={72} color="#2563eb" w={3} />}
                    {step === 2 && <T x={196} y={64} size={9} fill="#2563eb">please send it</T>}
                    {step === 3 && (
                        <g>
                            <Arrow x1={226} y1={112} x2={172} y2={112} color="#16a34a" w={3} />
                            <T x={198} y={128} size={9} fill="#16a34a">here it is</T>
                            <line x1="24" y1="68" x2="100" y2="68" stroke="#94a3b8" strokeWidth="3" />
                            <line x1="24" y1="82" x2="120" y2="82" stroke="#94a3b8" strokeWidth="3" />
                            <line x1="24" y1="106" x2="90" y2="106" stroke="#2563eb" strokeWidth="3" />
                            <circle cx={f(40 + 40 * clamp01(clickK * 2))} cy={f(130 - 22 * clamp01(clickK * 2))} r="5" fill="#f59e0b" stroke={INK} strokeWidth="1.5" />
                        </g>
                    )}
                </g>
            )}
        </Stage>
    );
}

export function TouchScene({ step, t }: SceneProps) {
    const fx = 160 + 26 * Math.sin(t * 0.9);
    const fy = 100 + 34 * Math.cos(t * 0.7);
    const cols = 6;
    const rows = 9;
    const cw = 80 / cols;
    const ch = 140 / rows;
    return (
        <Stage label="A finger changing the electric field on a touchscreen" sky="#eef2ff">
            <rect x="106" y="14" width="108" height="172" rx="16" fill="#1e293b" stroke={INK} strokeWidth="3" />
            <rect x="120" y="30" width="80" height="140" rx="4" fill="#f8fafc" />
            {step >= 1 &&
                Array.from({ length: cols + 1 }, (_, i) => <line key={`c${i}`} x1={120 + i * cw} y1="30" x2={120 + i * cw} y2="170" stroke="#facc15" strokeWidth="1.5" />)}
            {step >= 1 &&
                Array.from({ length: rows + 1 }, (_, i) => <line key={`r${i}`} x1="120" y1={30 + i * ch} x2="200" y2={30 + i * ch} stroke="#facc15" strokeWidth="1.5" />)}
            {step >= 2 &&
                Array.from({ length: cols * rows }, (_, n) => {
                    const c = n % cols;
                    const r = Math.floor(n / cols);
                    const d = Math.hypot(120 + (c + 0.5) * cw - fx, 30 + (r + 0.5) * ch - fy);
                    return d < 24 ? <rect key={n} x={120 + c * cw} y={30 + r * ch} width={cw} height={ch} fill="#ef4444" opacity={f(0.6 * (1 - d / 24))} /> : null;
                })}
            <g transform={`translate(${f(fx)} ${f(fy)})`}>
                <circle cx="0" cy="0" r="9" fill="#f2c9a0" stroke={INK} strokeWidth="2" />
                <rect x="-8" y="6" width="16" height="50" rx="8" fill="#f2c9a0" stroke={INK} strokeWidth="2" />
                {step === 0 && ["+", "+", "+"].map((s, i) => <T key={i} x={f(-20 + i * 20)} y={f(-12 - 6 * pulse(t + i * 0.3, 1))} size={12} fill="#f59e0b">{s}</T>)}
            </g>
            {step === 3 && (
                <g>
                    <T x={262} y={80} size={11}>x = {Math.round(fx - 120)}</T>
                    <T x={262} y={98} size={11}>y = {Math.round(fy - 30)}</T>
                    <T x={262} y={126} size={10} fill="#16a34a">the app answers</T>
                    <circle cx="262" cy="150" r="12" fill={loop(t, 2) > 0.5 ? "#4ade80" : "#cbd5e1"} stroke={INK} strokeWidth="2" />
                </g>
            )}
            {step === 0 && <T x={262} y={90} size={10}>tiny electricity in a finger</T>}
            {step === 1 && <T x={262} y={90} size={10}>a grid of wires: a weak field</T>}
            {step === 2 && <T x={262} y={90} size={10}>the field changes at the touch</T>}
        </Stage>
    );
}

export function SolarScene({ step, t }: SceneProps) {
    const photons = [0, 1, 2, 3].map((i) => {
        const k = loop(t * 0.5 + i / 4, 1);
        return [60 + 120 * k + i * 10, 50 + 60 * k] as [number, number];
    });
    return (
        <Stage label="Sunlight knocking electrons loose in a solar cell" sky="#ecfeff">
            <circle cx="44" cy="36" r="20" fill="#fde047" stroke="#f59e0b" strokeWidth="3" />
            {Array.from({ length: 10 }, (_, i) => (
                <line key={i} x1={f(44 + 25 * Math.cos(rad(i * 36 + t * 20)))} y1={f(36 + 25 * Math.sin(rad(i * 36 + t * 20)))} x2={f(44 + 33 * Math.cos(rad(i * 36 + t * 20)))} y2={f(36 + 33 * Math.sin(rad(i * 36 + t * 20)))} stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />
            ))}
            {step === 0 && (
                <g>
                    <polygon points="110,150 240,150 262,118 132,118" fill="#1d4ed8" stroke={INK} strokeWidth="2.5" />
                    {[0, 1, 2, 3].map((i) => <line key={i} x1={f(110 + i * 38 + 22 * 0)} y1="150" x2={f(132 + i * 38)} y2="118" stroke="#93c5fd" strokeWidth="1.5" />)}
                    {photons.map(([x, y], i) => <circle key={i} cx={f(x)} cy={f(y)} r="5" fill="#fde047" stroke="#f59e0b" strokeWidth="1.5" />)}
                    <T x={170} y={182} size={11}>sunlight comes in tiny packets</T>
                </g>
            )}
            {step >= 1 && (
                <g>
                    <rect x="90" y="70" width="140" height="22" fill="#bae6fd" stroke={INK} strokeWidth="2" opacity="0.8" />
                    <rect x="90" y="92" width="140" height="26" fill="#818cf8" stroke={INK} strokeWidth="2" />
                    <rect x="90" y="118" width="140" height="26" fill="#6366f1" stroke={INK} strokeWidth="2" />
                    <T x={160} y={85} size={9}>glass</T>
                    <T x={160} y={109} size={9} fill="#fff">silicon layer 1</T>
                    <T x={160} y={135} size={9} fill="#fff">silicon layer 2</T>
                </g>
            )}
            {step === 1 && photons.map(([x, y], i) => <circle key={i} cx={f(x + 30)} cy={f(Math.min(y, 100) - 10)} r="5" fill="#fde047" stroke="#f59e0b" strokeWidth="1.5" />)}
            {step === 2 &&
                [0, 1, 2, 3].map((i) => {
                    const k = loop(t * 0.6 + i / 4, 1);
                    return (
                        <g key={i}>
                            <circle cx={f(110 + i * 34)} cy={f(130 - 24 * k)} r="5" fill="#38bdf8" stroke="#fff" strokeWidth="1" />
                            <T x={f(110 + i * 34)} y={f(133 - 24 * k)} size={8} fill="#fff">−</T>
                        </g>
                    );
                })}
            {step === 3 && (
                <g>
                    <polyline points="230,105 270,105 270,150 150,150 150,144" fill="none" stroke="#475569" strokeWidth="4" />
                    <circle cx="150" cy="174" r={f(15 + 3 * pulse(t, 1))} fill="#fef08a" stroke={INK} strokeWidth="2.5" />
                    <T x={150} y={178} size={9}>bulb</T>
                    {[0, 1, 2, 3, 4].map((i) => {
                        const [x, y] = pointAt([[230, 105], [270, 105], [270, 150], [150, 150]], loop(t * 0.25 + i / 5, 1));
                        return <circle key={i} cx={f(x)} cy={f(y)} r="4.5" fill="#38bdf8" stroke="#fff" strokeWidth="1" />;
                    })}
                    <T x={270} y={96} size={10}>electrons flow</T>
                </g>
            )}
        </Stage>
    );
}
