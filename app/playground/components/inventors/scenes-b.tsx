import { Arrow, Gear, INK, Person, Stage, T, f, loop, pointAt, pulse, rad } from "./kit";
import type { SceneProps } from "./scene-types";

// Scenes for stories 11 to 20.

function Tree({ x, y, s = 1, flip = false }: { x: number; y: number; s?: number; flip?: boolean }) {
    return (
        <g transform={`translate(${x} ${y}) scale(${s} ${flip ? -s : s})`}>
            <rect x="-4" y="-14" width="8" height="14" fill="#92400e" />
            <polygon points="0,-60 -18,-14 18,-14" fill="#22c55e" stroke={INK} strokeWidth="1.5" />
        </g>
    );
}

export function CameraScene({ step, t }: SceneProps) {
    const A: [number, number][] = [[50, 60], [170, 110], [250, 143.3]];
    const B: [number, number][] = [[50, 60], [170, 80], [250, 143.3]];
    const fan: [number, number][][] = [[[50, 60], [120, 20]], [[50, 60], [125, 60]], [[50, 60], [120, 100]]];
    return (
        <Stage label="How a camera makes a picture" sky="#eef2ff">
            <line x1="20" y1="110" x2="300" y2="110" stroke="#cbd5e1" strokeDasharray="4 4" />
            <Tree x={50} y={110} s={1} />
            {step === 0 &&
                fan.map((p, i) => {
                    const [x, y] = pointAt(p, loop(t * 0.7 + i / 3, 1));
                    return (
                        <g key={i}>
                            <line x1={p[0][0]} y1={p[0][1]} x2={p[1][0]} y2={p[1][1]} stroke="#fde047" strokeWidth="2" />
                            <circle cx={f(x)} cy={f(y)} r="4" fill="#f59e0b" />
                        </g>
                    );
                })}
            {step >= 1 && (
                <g>
                    <ellipse cx="170" cy="110" rx="9" ry="42" fill="#bae6fd" stroke="#0284c7" strokeWidth="2.5" />
                    <T x={170} y={168} size={10}>lens</T>
                    {[A, B].map((p, i) => {
                        const [x, y] = pointAt(p, loop(t * 0.6 + i * 0.5, 1));
                        return (
                            <g key={i}>
                                <polyline points={p.map((q) => q.join(",")).join(" ")} fill="none" stroke="#f59e0b" strokeWidth="2" />
                                <circle cx={f(x)} cy={f(y)} r="4" fill="#f59e0b" />
                            </g>
                        );
                    })}
                </g>
            )}
            {step >= 2 && (
                <g>
                    <rect x="248" y="70" width="8" height="90" rx="2" fill="#475569" stroke={INK} strokeWidth="1.5" />
                    <Tree x={252} y={110} s={0.85} flip />
                    <T x={252} y={182} size={10}>film or sensor</T>
                    {step === 2 && <T x={252} y={60} size={10}>upside down!</T>}
                </g>
            )}
            {step === 3 && (
                <g>
                    <rect x="150" y="56" width="120" height="96" rx="12" fill="none" stroke="#334155" strokeWidth="3" strokeDasharray="2 0" />
                    <rect x="20" y="130" width="62" height="50" fill="#fff" stroke={INK} strokeWidth="2" opacity={f(pulse(t, 1.5) > 0.5 ? 1 : 0.5)} />
                    <Tree x={51} y={170} s={0.45} />
                    <T x={51} y={192} size={9}>a photo</T>
                    <circle cx="140" cy="38" r={f(10 + 6 * pulse(t, 1.5))} fill="#fef08a" opacity="0.7" />
                    <T x={140} y={42} size={9}>click</T>
                </g>
            )}
        </Stage>
    );
}

const DOTS: Record<string, number[]> = { a: [1], b: [1, 2], c: [1, 4] };
const DOT_POS: [number, number][] = [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]];

function Cell({ x, y, dots, size = 1, numbered = false, glow = 0 }: { x: number; y: number; dots: number[]; size?: number; numbered?: boolean; glow?: number }) {
    return (
        <g transform={`translate(${x} ${y}) scale(${size})`}>
            <rect x="-14" y="-14" width="58" height="86" rx="12" fill="#fff" stroke={INK} strokeWidth="2" />
            {DOT_POS.map(([c, r], i) => {
                const on = dots.includes(i + 1);
                return (
                    <g key={i}>
                        <circle cx={c * 30} cy={r * 28} r="9" fill={on ? "#7c3aed" : "#e2e8f0"} stroke={on ? INK : "#cbd5e1"} strokeWidth="1.5" opacity={on ? 1 - glow * 0.25 : 1} />
                        {numbered && <T x={c * 30} y={r * 28 + 4} size={11} fill={on ? "#fff" : "#64748b"}>{i + 1}</T>}
                    </g>
                );
            })}
        </g>
    );
}

export function BrailleScene({ step, t }: SceneProps) {
    const k = loop(t, 5);
    return (
        <Stage label="The six dots of a Braille cell" sky="#f5f3ff">
            {step === 0 && (
                <g>
                    <Cell x={125} y={42} dots={[1, 2, 3, 4, 5, 6]} size={1.15} numbered glow={pulse(t, 1.5)} />
                    <T x={160} y={186} size={11}>six places: two columns of three</T>
                </g>
            )}
            {step === 1 && (
                <g>
                    <Cell x={60} y={44} dots={DOTS.a} size={1} />
                    <Cell x={190} y={44} dots={DOTS.b} size={1} />
                    <T x={90} y={150} size={26}>A</T>
                    <T x={220} y={150} size={26}>B</T>
                    <T x={160} y={186} size={11}>A: one dot. B: two dots in a column.</T>
                </g>
            )}
            {step === 2 && (
                <g>
                    <Cell x={125} y={44} dots={DOTS.c} size={1.05} />
                    <T x={160} y={160} size={26}>C</T>
                    <T x={160} y={186} size={11}>C: two dots side by side at the top</T>
                </g>
            )}
            {step === 3 && (
                <g>
                    {(["c", "a", "b"] as const).map((l, i) => (
                        <g key={l}>
                            <Cell x={40 + i * 90} y={40} dots={DOTS[l]} size={0.9} />
                            <T x={66 + i * 90} y={150} size={20}>{l.toUpperCase()}</T>
                        </g>
                    ))}
                    <g transform={`translate(${f(60 + 170 * k)} ${f(104 + 3 * Math.sin(t * 8))})`}>
                        <ellipse cx="0" cy="0" rx="12" ry="9" fill="#f2c9a0" stroke={INK} strokeWidth="2" />
                        <rect x="-4" y="6" width="16" height="30" rx="7" fill="#f2c9a0" stroke={INK} strokeWidth="2" />
                    </g>
                    <T x={160} y={186} size={11}>a fingertip feels the dots</T>
                </g>
            )}
        </Stage>
    );
}

function Bike({ x, y, r, spin }: { x: number; y: number; r: number; spin: number }) {
    return (
        <g>
            <circle cx={x} cy={y} r={r} fill="none" stroke={INK} strokeWidth="4" />
            {[0, 60, 120].map((a) => (
                <line key={a} x1={f(x - (r - 2) * Math.cos(rad(a + spin)))} y1={f(y - (r - 2) * Math.sin(rad(a + spin)))} x2={f(x + (r - 2) * Math.cos(rad(a + spin)))} y2={f(y + (r - 2) * Math.sin(rad(a + spin)))} stroke="#64748b" strokeWidth="1.5" />
            ))}
        </g>
    );
}

export function BicycleScene({ step, t }: SceneProps) {
    const big = { x: 110, y: 100, r: 44, teeth: 24 };
    const small = { x: 240, y: 100, r: 18, teeth: 10 };
    const rot = t * 50;
    const dx = (big.r - small.r) / (small.x - big.x);
    const ny = -Math.sqrt(1 - dx * dx);
    const up: [number, number] = [big.x + big.r * dx, big.y + big.r * ny];
    const up2: [number, number] = [small.x + small.r * dx, small.y + small.r * ny];
    const dn: [number, number] = [big.x + big.r * dx, big.y - big.r * ny];
    const dn2: [number, number] = [small.x + small.r * dx, small.y - small.r * ny];
    return (
        <Stage label="From the first bicycle to pedals, chain and gears" sky="#f0fdf4">
            {step === 0 && (
                <g>
                    <rect x="0" y="162" width="320" height="38" fill="#a3e635" opacity="0.5" />
                    <Bike x={90} y={130} r={30} spin={t * 120} />
                    <Bike x={220} y={130} r={30} spin={t * 120} />
                    <line x1="90" y1="130" x2="150" y2="104" stroke="#b45309" strokeWidth="6" strokeLinecap="round" />
                    <line x1="150" y1="104" x2="220" y2="130" stroke="#b45309" strokeWidth="6" strokeLinecap="round" />
                    <line x1="215" y1="100" x2="205" y2="76" stroke={INK} strokeWidth="4" strokeLinecap="round" />
                    <Person x={158} y={50} s={0.7} hue={140} mood="smile" />
                    <line x1="158" y1="92" x2={f(150 + 14 * Math.sin(t * 6))} y2="158" stroke="#475569" strokeWidth="5" strokeLinecap="round" />
                    <T x={160} y={190} size={11}>no pedals: push with your feet!</T>
                </g>
            )}
            {step >= 1 && (
                <g>
                    <Gear cx={big.x} cy={big.y} r={big.r} teeth={big.teeth} rot={rot} />
                    <line x1={big.x} y1={big.y} x2={f(big.x + 52 * Math.cos(rad(rot)))} y2={f(big.y + 52 * Math.sin(rad(rot)))} stroke={INK} strokeWidth="5" strokeLinecap="round" />
                    <rect x={f(big.x + 52 * Math.cos(rad(rot)) - 8)} y={f(big.y + 52 * Math.sin(rad(rot)) - 4)} width="16" height="8" rx="3" fill="#475569" />
                </g>
            )}
            {step >= 2 && (
                <g>
                    <polyline points={`${up.join(",")} ${up2.join(",")}`} fill="none" stroke="#475569" strokeWidth="4" strokeDasharray="5 3" strokeDashoffset={f(-t * 20)} />
                    <polyline points={`${dn.join(",")} ${dn2.join(",")}`} fill="none" stroke="#475569" strokeWidth="4" strokeDasharray="5 3" strokeDashoffset={f(t * 20)} />
                    <Gear cx={small.x} cy={small.y} r={small.r} teeth={small.teeth} rot={rot * 2.4} fill="#86efac" />
                    <T x={big.x} y={170} size={10}>big gear</T>
                    <T x={small.x} y={146} size={10}>small gear, back wheel</T>
                </g>
            )}
            {step === 3 && (
                <g>
                    <T x={big.x} y={186} size={11} fill="#2563eb">1 turn</T>
                    <T x={small.x} y={186} size={11} fill="#16a34a">more than 2 turns</T>
                </g>
            )}
        </Stage>
    );
}

export function TelephoneScene({ step, t }: SceneProps) {
    const wave = (x0: number, x1: number, y: number, amp: number) => {
        const pts: string[] = [];
        for (let x = x0; x <= x1; x += 4) pts.push(`${x},${f(y + amp * Math.sin((x - t * 80) / 9))}`);
        return pts.join(" ");
    };
    const arcs = (cx: number, dir: 1 | -1) =>
        [0, 1, 2].map((i) => {
            const k = loop(t * 0.8 + i / 3, 1);
            return <path key={i} d={`M${f(cx + dir * (6 + 26 * k))} ${f(100 - 14 - 12 * k)} Q${f(cx + dir * (14 + 30 * k))} 100 ${f(cx + dir * (6 + 26 * k))} ${f(100 + 14 + 12 * k)}`} fill="none" stroke="#0ea5e9" strokeWidth="3" strokeLinecap="round" opacity={f(1 - k)} />;
        });
    const wig = 3 * Math.sin(t * 12);
    return (
        <Stage label="A voice becoming an electric signal and back" sky="#fdf4ff">
            <Person x={34} y={96} s={0.9} hue={290} mood="wow" />
            {step === 0 && arcs(60, 1)}
            {step >= 1 && (
                <g>
                    <rect x="92" y="70" width="40" height="64" rx="8" fill="#e9d5ff" stroke={INK} strokeWidth="2" />
                    <path d={`M96 80 Q${f(96 + wig)} 102 96 124`} fill="none" stroke="#7c3aed" strokeWidth="4" strokeLinecap="round" />
                    {step === 1 && <T x={112} y={152} size={10}>thin plate wiggles</T>}
                </g>
            )}
            {step >= 2 && (
                <g>
                    <line x1="132" y1="102" x2="208" y2="102" stroke="#cbd5e1" strokeWidth="2" />
                    <polyline points={wave(134, 206, 102, 12)} fill="none" stroke="#f59e0b" strokeWidth="3" strokeLinejoin="round" />
                    <T x={170} y={136} size={10} fill="#d97706">electric wiggles</T>
                </g>
            )}
            {step >= 3 && (
                <g>
                    <rect x="208" y="70" width="40" height="64" rx="8" fill="#e9d5ff" stroke={INK} strokeWidth="2" />
                    <path d={`M244 80 Q${f(244 - wig)} 102 244 124`} fill="none" stroke="#7c3aed" strokeWidth="4" strokeLinecap="round" />
                    {arcs(246, 1)}
                    <Person x={288} y={96} s={0.8} hue={30} mood="smile" skin="#c68642" hair="#1f1209" />
                </g>
            )}
        </Stage>
    );
}

export function LightBulbScene({ step, t }: SceneProps) {
    const path: [number, number][] = [[70, 190], [152, 190], [152, 140], [142, 80], [178, 80], [168, 140], [168, 190], [250, 190]];
    const hot = step >= 1 ? 0.5 + 0.5 * pulse(t, 1.6) : 0;
    return (
        <Stage label="A light bulb with a glowing filament" sky="#0f172a">
            {step >= 2 && <circle cx="160" cy="84" r={f(70 + 8 * pulse(t, 1.4))} fill="#fde047" opacity="0.22" />}
            <circle cx="160" cy="84" r="50" fill={step >= 2 ? "#fef9c3" : "#e2e8f0"} fillOpacity={step >= 2 ? 0.9 : 0.35} stroke="#cbd5e1" strokeWidth="3" />
            <rect x="144" y="124" width="32" height="22" fill="#e2e8f0" fillOpacity="0.5" stroke="#cbd5e1" strokeWidth="3" />
            <rect x="140" y="146" width="40" height="30" rx="4" fill="#94a3b8" stroke={INK} strokeWidth="2" />
            <line x1="140" y1="156" x2="180" y2="156" stroke="#64748b" strokeWidth="3" />
            <line x1="140" y1="166" x2="180" y2="166" stroke="#64748b" strokeWidth="3" />
            <polyline points="152,146 152,140 142,80" fill="none" stroke="#94a3b8" strokeWidth="3" />
            <polyline points="168,146 168,140 178,80" fill="none" stroke="#94a3b8" strokeWidth="3" />
            <polyline points="142,80 148,70 154,90 160,70 166,90 172,70 178,80" fill="none" stroke={step >= 1 ? `rgb(255, ${Math.round(110 + 90 * hot)}, 0)` : "#78716c"} strokeWidth={step >= 1 ? 4 : 3} strokeLinejoin="round" />
            {[0, 1, 2, 3, 4, 5].map((i) => {
                const [x, y] = pointAt(path, loop(t * (step >= 1 ? 0.2 : 0.3) + i / 6, 1));
                return <circle key={i} cx={f(x)} cy={f(y)} r="4" fill="#38bdf8" stroke="#fff" strokeWidth="1" />;
            })}
            <polyline points="70,190 152,190 152,176" fill="none" stroke="#94a3b8" strokeWidth="2" opacity="0.6" />
            {step === 0 && <T x={160} y={28} size={11} fill="#e2e8f0">electricity (blue dots) flows in</T>}
            {step === 1 && <T x={160} y={28} size={11} fill="#fca5a5">a thin thread: a squeeze. It gets hot!</T>}
            {step === 2 && <T x={160} y={28} size={11} fill="#fde047">very hot things glow</T>}
            {step === 3 && (
                <g>
                    <T x={160} y={28} size={11} fill="#e2e8f0">almost no air inside the glass</T>
                    {[[40, 60], [58, 100], [270, 70], [250, 120], [286, 150], [36, 140]].map(([x, y], i) => (
                        <circle key={i} cx={f(x + 4 * Math.sin(t * 2 + i))} cy={f(y + 4 * Math.cos(t * 2 + i))} r="4" fill="#94a3b8" />
                    ))}
                    <T x={60} y={178} size={9} fill="#94a3b8">air stays outside</T>
                </g>
            )}
        </Stage>
    );
}

const DROPS: [number, number][] = [[90, 60], [130, 40], [170, 52], [210, 70], [250, 50], [110, 100], [150, 90], [190, 110], [230, 105], [70, 120], [270, 95], [130, 135], [200, 140], [160, 120]];

export function WiperScene({ step, t }: SceneProps) {
    const cx = 160;
    const cy = 172;
    const c = loop(t, 3);
    const ease = (u: number) => 0.5 - 0.5 * Math.cos(Math.PI * u);
    const phi = step === 1 ? -70 : c < 0.5 ? -70 + 140 * ease(c / 0.5) : 70 - 140 * ease((c - 0.5) / 0.5);
    const forward = c < 0.5;
    return (
        <Stage label="A windscreen wiper clearing rain" sky="#334155">
            <rect x="20" y="14" width="280" height="160" rx="26" fill="#bae6fd" fillOpacity="0.55" stroke="#e2e8f0" strokeWidth="5" />
            {DROPS.map(([x, y], i) => {
                const ang = (Math.atan2(x - cx, cy - y) * 180) / Math.PI;
                const clean = step === 3 ? !(forward && ang > phi) : false;
                const fall = step === 0 ? 14 * loop(t * 0.7 + i * 0.13, 1) : 0;
                return clean ? null : <ellipse key={i} cx={x} cy={f(y + fall)} rx="4" ry="6" fill="#0284c7" opacity="0.75" />;
            })}
            {step >= 1 && (
                <g transform={`rotate(${f(phi)} ${cx} ${cy})`}>
                    <line x1={cx} y1={cy} x2={cx} y2={cy - 135} stroke="#0f172a" strokeWidth="5" strokeLinecap="round" />
                    <rect x={cx - 3} y={cy - 134} width="6" height="108" rx="2" fill={step === 1 ? "#ef4444" : "#111827"} />
                </g>
            )}
            {step >= 1 && <circle cx={cx} cy={cy} r="7" fill="#e2e8f0" stroke={INK} strokeWidth="2" />}
            {step === 1 && <T x={228} y={44} size={11} fill="#fecaca">rubber blade</T>}
            {step === 2 && <T x={cx} y={196} size={11} fill="#e2e8f0">the arm swings like a lever</T>}
            {step === 3 && <T x={cx} y={196} size={11} fill="#bbf7d0">clear!</T>}
            {step === 0 && <T x={cx} y={196} size={11} fill="#e2e8f0">rain makes it hard to see</T>}
        </Stage>
    );
}

export function RadioScene({ step, t }: SceneProps) {
    const rings = step >= 1 ? [0, 1, 2] : [];
    const maxR = step === 1 ? 70 : 260;
    return (
        <Stage label="Sound travelling as radio waves" sky="#fff7ed">
            {step === 0 && (
                <g>
                    <Person x={60} y={80} s={1} hue={20} mood="smile" />
                    <rect x="124" y="70" width="14" height="40" rx="7" fill="#475569" stroke={INK} strokeWidth="2" />
                    <line x1="131" y1="110" x2="131" y2="140" stroke={INK} strokeWidth="4" />
                    <polyline points={Array.from({ length: 20 }, (_, i) => `${150 + i * 6},${f(104 + 12 * Math.sin(i * 1.1 - t * 8))}`).join(" ")} fill="none" stroke="#f59e0b" strokeWidth="3" />
                    <T x={160} y={176} size={11}>the sound becomes a tiny electric signal</T>
                </g>
            )}
            {step >= 1 && (
                <g>
                    {rings.map((i) => {
                        const k = loop(t * 0.5 + i / 3, 1);
                        return <circle key={i} cx="70" cy="46" r={f(k * maxR)} fill="none" stroke="#ef4444" strokeWidth="3" opacity={f(1 - k)} />;
                    })}
                    <polygon points="70,170 54,170 70,46 86,170" fill="#e2e8f0" stroke={INK} strokeWidth="2" />
                    <line x1="70" y1="46" x2="70" y2="26" stroke={INK} strokeWidth="3" />
                    <circle cx="70" cy="24" r="4" fill="#ef4444" />
                    <T x={70} y={188} size={10}>transmitter</T>
                </g>
            )}
            {step >= 3 && (
                <g>
                    <rect x="204" y="110" width="92" height="58" rx="10" fill="#fdba74" stroke={INK} strokeWidth="2.5" />
                    <line x1="270" y1="110" x2="296" y2="60" stroke={INK} strokeWidth="3" />
                    <circle cx="228" cy="140" r="16" fill="#fff" stroke={INK} strokeWidth="2" />
                    {[0, 1, 2].map((i) => <line key={i} x1="218" y1={132 + i * 8} x2="238" y2={132 + i * 8} stroke="#94a3b8" strokeWidth="1.5" />)}
                    <circle cx="272" cy="140" r="10" fill="#fff" stroke={INK} strokeWidth="2" />
                    <line x1="272" y1="140" x2={f(272 + 8 * Math.cos(rad(-60 + 40 * Math.sin(t))))} y2={f(140 + 8 * Math.sin(rad(-60 + 40 * Math.sin(t))))} stroke="#dc2626" strokeWidth="2" />
                    {[0, 1].map((i) => {
                        const k = loop(t * 0.6 + i / 2, 1);
                        return <T key={i} x={f(224 + 10 * i)} y={f(100 - 40 * k)} size={16} fill="#7c3aed">♪</T>;
                    })}
                    <T x={250} y={186} size={10}>receiver with a dial</T>
                </g>
            )}
        </Stage>
    );
}

export function AeroplaneScene({ step, t }: SceneProps) {
    const lines = [48, 66, 84, 118, 136, 154];
    const sig = (x: number, c: number) => 1 / (1 + Math.exp(-(x - c) / 14));
    const bump = (x: number) => Math.exp(-(((x - 160) / 42) ** 2));
    const yOf = (x: number, y0: number) => {
        const near = 1 / (1 + Math.abs(y0 - 100) / 30);
        const side = y0 < 100 ? -1 : 1;
        const down = step >= 2 ? 15 * near * sig(x, 205) : 0;
        return y0 + side * 11 * near * bump(x) * (y0 < 100 ? 1 : 0.8) + down;
    };
    const speed = step === 3 ? 150 : 80;
    const xs = (i: number) => ((i * 70 + t * speed) % 360) - 20;
    return (
        <Stage label="Air flowing around a wing" sky="#e0f2fe">
            {step === 0 ? (
                <g>
                    <ellipse cx="160" cy="100" rx="70" ry="14" fill="#f8fafc" stroke={INK} strokeWidth="2.5" />
                    <polygon points="92,98 70,64 84,64 112,96" fill="#f8fafc" stroke={INK} strokeWidth="2" />
                    <polygon points="140,104 185,108 150,118" fill="#cbd5e1" stroke={INK} strokeWidth="2" />
                    <circle cx="230" cy="100" r="3" fill={INK} />
                    <Arrow x1={160} y1={86} x2={160} y2={30} color="#16a34a" w={4} />
                    <Arrow x1={160} y1={116} x2={160} y2={172} color="#dc2626" w={4} />
                    <Arrow x1={236} y1={100} x2={292} y2={100} color="#2563eb" w={4} />
                    <Arrow x1={84} y1={100} x2={32} y2={100} color="#d97706" w={4} />
                    <T x={160} y={24} size={11} fill="#16a34a">lift</T>
                    <T x={160} y={190} size={11} fill="#dc2626">weight</T>
                    <T x={266} y={90} size={11} fill="#2563eb">thrust</T>
                    <T x={52} y={90} size={11} fill="#d97706">drag</T>
                </g>
            ) : (
                <g>
                    {lines.map((y0) => (
                        <g key={y0}>
                            <polyline points={Array.from({ length: 33 }, (_, i) => `${i * 10},${f(yOf(i * 10, y0))}`).join(" ")} fill="none" stroke="#7dd3fc" strokeWidth="1.5" />
                            {[0, 1, 2, 3, 4].map((i) => {
                                const x = xs(i + (y0 % 7));
                                return <circle key={i} cx={f(x)} cy={f(yOf(x, y0))} r="3.2" fill="#0284c7" />;
                            })}
                        </g>
                    ))}
                    <g transform="rotate(-8 160 100)">
                        <path d="M105 100 C120 82 195 78 225 98 C190 108 125 110 105 100Z" fill="#f8fafc" stroke={INK} strokeWidth="2.5" />
                    </g>
                    {step === 1 && <T x={160} y={190} size={11}>moving air meets a tilted, curved wing</T>}
                    {step >= 2 && (
                        <g>
                            <Arrow x1={248} y1={92} x2={248} y2={f(126 - 6 * (step - 2))} color="#0284c7" w={step === 3 ? 5 : 3} />
                            <T x={276} y={146} size={10} fill="#0284c7">air pushed down</T>
                            <Arrow x1={160} y1={96} x2={160} y2={f(54 - 8 * (step - 2))} color="#16a34a" w={step === 3 ? 6 : 4} />
                            <T x={160} y={36} size={11} fill="#16a34a">lift: air pushes the wing up</T>
                        </g>
                    )}
                    {step === 3 && <T x={160} y={192} size={11}>faster = more air turned = more lift</T>}
                </g>
            )}
        </Stage>
    );
}

export function FridgeScene({ step, t }: SceneProps) {
    const loopPts: [number, number][] = [[140, 30], [140, 110], [140, 134], [190, 150], [215, 150], [215, 40], [215, 30], [140, 30]];
    const inside = step >= 1;
    return (
        <Stage label="A fridge moving heat from inside to outside" sky="#ecfeff">
            <rect x="46" y="14" width="140" height="160" rx="12" fill="#f1f5f9" stroke={INK} strokeWidth="3" />
            <rect x="54" y="22" width="124" height="104" rx="6" fill="#e0f2fe" />
            <circle cx="76" cy="108" r="9" fill="#ef4444" stroke={INK} strokeWidth="1.5" />
            <rect x="92" y="98" width="22" height="20" rx="3" fill="#fbbf24" stroke={INK} strokeWidth="1.5" />
            <T x={96} y={40} size={10}>cold inside</T>
            {step === 0 && (
                <g>
                    {[0, 1].map((i) => {
                        const k = loop(t * 0.5 + i / 2, 1);
                        return <Arrow key={i} x1={f(100 + k * 20)} y1={80 + i * 30} x2={f(130 + k * 150)} y2={80 + i * 30} color="#f97316" w={3} />;
                    })}
                    <T x={160} y={192} size={11}>a fridge moves heat out</T>
                </g>
            )}
            {inside && (
                <g>
                    <polyline points="140,30 140,40 150,48 130,58 150,68 130,78 150,88 130,98 140,108 140,134" fill="none" stroke="#3b82f6" strokeWidth="4" />
                    <T x={98} y={64} size={9} fill="#2563eb">pipe soaks</T><T x={98} y={75} size={9} fill="#2563eb">up heat</T>
                </g>
            )}
            {step >= 2 && (
                <g>
                    <line x1="140" y1="134" x2="150" y2="150" stroke="#64748b" strokeWidth="4" />
                    <circle cx="170" cy="150" r={f(14 + 2 * pulse(t, 0.8))} fill="#cbd5e1" stroke={INK} strokeWidth="2.5" />
                    <T x={170} y={153} size={8}>pump</T>
                    <line x1="184" y1="150" x2="215" y2="150" stroke="#ef4444" strokeWidth="4" />
                </g>
            )}
            {step >= 3 && (
                <g>
                    <polyline points="215,150 215,130 227,120 203,110 227,100 203,90 227,80 203,70 215,60 215,30 140,30" fill="none" stroke="#ef4444" strokeWidth="4" />
                    {[0, 1, 2].map((i) => {
                        const k = loop(t * 0.5 + i / 3, 1);
                        return <Arrow key={i} x1={238} y1={f(110 - i * 28)} x2={f(238 + 40 * k)} y2={f(110 - i * 28)} color="#f97316" w={3} />;
                    })}
                    <T x={282} y={64} size={10} fill="#dc2626">heat goes</T>
                    <T x={282} y={76} size={10} fill="#dc2626">out here</T>
                </g>
            )}
            {step >= 1 &&
                [0, 1, 2, 3, 4].map((i) => {
                    const pts = step >= 3 ? loopPts : step >= 2 ? loopPts.slice(0, 5) : loopPts.slice(0, 3);
                    const [x, y] = pointAt(pts, loop(t * 0.18 + i / 5, 1));
                    const hotPart = step >= 2 && x > 150 && y > 100 && x < 216 ? true : step >= 3 && x > 205;
                    return <circle key={i} cx={f(x)} cy={f(y)} r="4" fill={hotPart ? "#f87171" : "#60a5fa"} stroke="#fff" strokeWidth="1" />;
                })}
        </Stage>
    );
}

export function XrayScene({ step, t }: SceneProps) {
    const rows = [58, 74, 90, 106, 122, 138];
    const boneRows = [90, 106, 122];
    const showBody = step >= 1;
    const detector = step >= 2;
    return (
        <Stage label="X-rays going through a hand and making a picture" sky="#eef2ff">
            <rect x="14" y="60" width="40" height="92" rx="8" fill="#64748b" stroke={INK} strokeWidth="2.5" />
            <T x={34} y={108} size={9} fill="#fff">X-ray</T>
            {showBody && (
                <g>
                    <rect x="110" y="50" width="100" height="100" rx="30" fill="#fcd9b6" stroke={INK} strokeWidth="2" opacity="0.9" />
                    {[88, 104, 120].map((y) => (
                        <rect key={y} x="118" y={y} width="84" height="9" rx="4" fill="#fff" stroke="#94a3b8" strokeWidth="1.5" />
                    ))}
                </g>
            )}
            {rows.map((y, i) => {
                const blocked = showBody && boneRows.includes(y - 0) && step >= 1;
                const end = blocked ? 116 : detector ? 244 : 300;
                const [x] = pointAt([[56, y], [end, y]], loop(t * 0.5 + i * 0.13, 1));
                return (
                    <g key={y}>
                        <line x1="56" y1={y} x2={end} y2={y} stroke="#a78bfa" strokeWidth="1.5" strokeDasharray="4 4" />
                        <circle cx={f(x)} cy={y} r="3.5" fill="#7c3aed" />
                    </g>
                );
            })}
            {detector && (
                <g>
                    <rect x="246" y="46" width="22" height="110" rx="4" fill="#1e293b" stroke={INK} strokeWidth="2" />
                    {rows.map((y) => (
                        <rect key={y} x="249" y={y - 6} width="16" height="12" rx="2" fill={boneRows.includes(y) ? "#0f172a" : "#e0e7ff"} />
                    ))}
                    <T x={257} y={174} size={9}>detector</T>
                </g>
            )}
            {step === 0 && <T x={160} y={190} size={11}>invisible rays</T>}
            {step === 1 && <T x={160} y={190} size={11}>skin lets rays through. Bones stop more.</T>}
            {step === 2 && <T x={160} y={190} size={11}>bones leave dark shadows</T>}
            {step === 3 && (
                <g>
                    <rect x="268" y="36" width="46" height="126" rx="6" fill="#0f172a" stroke={INK} strokeWidth="2" />
                    {[62, 82, 102, 122].map((y) => (
                        <rect key={y} x="278" y={y} width="26" height="9" rx="4" fill="#f8fafc" opacity={f(0.7 + 0.3 * pulse(t, 1.6))} />
                    ))}
                    <T x={160} y={190} size={11}>the doctor sees the bones. No cutting!</T>
                </g>
            )}
        </Stage>
    );
}
