import { Arrow, Gear, Ground, INK, Person, Stage, T, clamp01, f, loop, pulse, rad } from "./kit";
import type { SceneProps } from "./scene-types";

// Scenes for the first ten stories. Each draws what step `step` explains, and moves its parts with the clock `t`.

export function LeverScene({ step, t }: SceneProps) {
    const a = step >= 2 ? 8 * pulse(t, 3.2) : 0;
    return (
        <Stage label="A lever lifting a heavy stone">
            <Ground y={160} />
            {step === 0 && (
                <g>
                    <rect x="150" y="104" width="60" height="56" rx="12" fill="#94a3b8" stroke={INK} strokeWidth="2" />
                    <Person x={90} y={100} s={0.9} hue={20} mood="worry" wave={pulse(t, 1)} />
                    <Arrow x1={118} y1={130} x2={148} y2={130} />
                    <T x={180} y={90}>Too heavy!</T>
                </g>
            )}
            {step >= 1 && (
                <g>
                    <polygon points="88,160 112,160 100,144" fill="#a16207" stroke={INK} strokeWidth="2" />
                    <g transform={`rotate(${f(a)} 100 140)`}>
                        <rect x="38" y="136" width="232" height="8" rx="3" fill="#d97706" stroke={INK} strokeWidth="2" />
                        <rect x="42" y="100" width="50" height="36" rx="10" fill="#94a3b8" stroke={INK} strokeWidth="2" />
                    </g>
                    <T x={100} y={178} size={10}>fulcrum</T>
                </g>
            )}
            {step === 2 && <Arrow x1={262} y1={96} x2={262} y2={f(128 + a * 2)} />}
            {step === 3 && (
                <g>
                    <line x1="42" y1="184" x2="100" y2="184" stroke="#2563eb" strokeWidth="3" />
                    <line x1="100" y1="184" x2="270" y2="184" stroke="#16a34a" strokeWidth="3" />
                    <T x={70} y={196} size={9} fill="#2563eb">short arm</T>
                    <T x={185} y={198} size={9} fill="#16a34a">long arm: small push</T>
                    <Arrow x1={262} y1={96} x2={262} y2={f(128 + a * 2)} />
                </g>
            )}
        </Stage>
    );
}

export function WheelScene({ step, t }: SceneProps) {
    const k = loop(t, 4);
    const spin = (r: number, x: number) => (x / (2 * Math.PI * r)) * 360;
    return (
        <Stage label="Rubbing on the ground, then logs, then a wheel and axle">
            <Ground y={160} />
            {step === 0 && (
                <g>
                    <rect x={f(110 + 3 * Math.sin(t * 9))} y="104" width="80" height="52" rx="8" fill="#b45309" stroke={INK} strokeWidth="2" />
                    <path d="M110 160 l8 -5 l8 5 l8 -5 l8 5 l8 -5 l8 5 l8 -5 l8 5 l8 -5 l8 5" fill="none" stroke="#dc2626" strokeWidth="2" />
                    <Arrow x1={200} y1={130} x2={250} y2={130} color="#16a34a" />
                    <Arrow x1={105} y1={176} x2={70} y2={176} color="#dc2626" />
                    <T x={160} y={190} size={10} fill="#dc2626">rubbing pulls back</T>
                </g>
            )}
            {step === 1 && (
                <g>
                    <rect x={f(70 + 90 * k)} y="96" width="80" height="48" rx="8" fill="#b45309" stroke={INK} strokeWidth="2" />
                    {[0, 1, 2].map((i) => {
                        const cx = 80 + 90 * k + i * 30 + 15;
                        return (
                            <g key={i}>
                                <circle cx={f(cx)} cy="152" r="9" fill="#d6a56a" stroke={INK} strokeWidth="2" />
                                <line x1={f(cx)} y1="152" x2={f(cx + 9 * Math.cos(rad(spin(9, 90 * k * 4))))} y2={f(152 + 9 * Math.sin(rad(spin(9, 90 * k * 4))))} stroke={INK} strokeWidth="2" />
                            </g>
                        );
                    })}
                    <T x={160} y={190} size={10}>logs roll, so no rubbing</T>
                </g>
            )}
            {step === 2 && (
                <g>
                    <rect x={f(50 + 100 * k)} y="84" width="90" height="40" rx="8" fill="#b45309" stroke={INK} strokeWidth="2" />
                    {[22, 68].map((dx) => {
                        const cx = 50 + 100 * k + dx;
                        const ang = spin(20, 100 * k * 4);
                        return (
                            <g key={dx}>
                                <circle cx={f(cx)} cy="140" r="20" fill="#f1f5f9" stroke={INK} strokeWidth="3" />
                                {[0, 60, 120].map((s) => (
                                    <line key={s} x1={f(cx - 18 * Math.cos(rad(ang + s)))} y1={f(140 - 18 * Math.sin(rad(ang + s)))} x2={f(cx + 18 * Math.cos(rad(ang + s)))} y2={f(140 + 18 * Math.sin(rad(ang + s)))} stroke={INK} strokeWidth="2" />
                                ))}
                                <circle cx={f(cx)} cy="140" r="4" fill="#ef4444" />
                            </g>
                        );
                    })}
                    <line x1={f(50 + 100 * k + 22)} y1="140" x2={f(50 + 100 * k + 68)} y2="140" stroke="#ef4444" strokeWidth="3" />
                    <T x={160} y={186} size={10}>the red stick is the axle</T>
                </g>
            )}
        </Stage>
    );
}

export function ZeroScene({ step, t }: SceneProps) {
    const labels = ["hundreds", "tens", "ones"];
    const digits = step === 0 ? ["2", "4", "5"] : step === 1 ? ["2", "", "5"] : ["2", "0", "5"];
    const p = pulse(t, 1.6);
    return (
        <Stage label="Place value boxes showing why zero matters" sky="#ede9fe">
            {step < 3 && (
                <g>
                    {[0, 1, 2].map((i) => (
                        <g key={i}>
                            <rect x={50 + i * 82} y="48" width="70" height="84" rx="12" fill={step === 2 && i === 1 ? "#fde68a" : "#fff"} stroke={step === 2 && i === 1 ? "#f59e0b" : INK} strokeWidth={step === 2 && i === 1 ? 4 : 2} />
                            <T x={85 + i * 82} y={44} size={11}>{labels[i]}</T>
                            <T x={85 + i * 82} y={108} size={step === 2 && i === 1 ? 52 + 8 * p : 52}>{digits[i]}</T>
                        </g>
                    ))}
                    {step === 1 && <T x={160} y={160} size={13} fill="#dc2626">An empty gap. Is it 25 or 205?</T>}
                    {step === 2 && <T x={160} y={160} size={14} fill="#16a34a">Zero holds the place. This is 205!</T>}
                    {step === 0 && <T x={160} y={160} size={13}>Every digit sits in a place.</T>}
                </g>
            )}
            {step === 3 && (
                <g>
                    {[0, 1, 2, 3, 4].map((i) => {
                        const gone = loop(t, 5) > (i + 1) / 6;
                        return <circle key={i} cx={70 + i * 34} cy="70" r="12" fill="#ef4444" stroke={INK} strokeWidth="2" opacity={gone ? 0.12 : 1} />;
                    })}
                    <T x={160} y={125} size={22}>5 − 5 = 0</T>
                    <T x={160} y={160} size={13}>Zero means none. It is a number too.</T>
                </g>
            )}
        </Stage>
    );
}

export function PaperScene({ step, t }: SceneProps) {
    const tub = (
        <g>
            <path d="M80 110 L90 170 H230 L240 110 Z" fill="#fde68a" stroke={INK} strokeWidth="2" />
            <path d={`M84 ${f(120 + Math.sin(t * 3))} Q120 ${f(114 + Math.sin(t * 3 + 1) * 3)} 160 ${f(120 + Math.sin(t * 3 + 2))} T236 120 L240 110 H80Z`} fill="#7dd3fc" opacity="0.8" />
        </g>
    );
    return (
        <Stage label="Making paper from pulp">
            {step <= 2 && tub}
            {step === 0 && (
                <g>
                    {[0, 1, 2, 3, 4].map((i) => (
                        <rect key={i} x={f(100 + i * 24 + 6 * Math.sin(t * 2 + i))} y={f(124 + 5 * Math.sin(t * 2.4 + i * 2))} width="22" height="6" rx="3" fill={["#65a30d", "#a16207", "#94a3b8", "#65a30d", "#a16207"][i]} />
                    ))}
                    <T x={160} y={90} size={11}>bark, rags and old nets, soaking</T>
                </g>
            )}
            {step === 1 && (
                <g>
                    <rect x="90" y="124" width="140" height="32" rx="10" fill="#e7d3a8" />
                    <g transform={`translate(0 ${f(30 * pulse(t, 1))})`}>
                        <rect x="150" y="20" width="12" height="82" rx="5" fill="#a16207" stroke={INK} strokeWidth="2" />
                        <ellipse cx="156" cy="104" rx="16" ry="8" fill="#a16207" stroke={INK} strokeWidth="2" />
                    </g>
                    <T x={160} y={190} size={11}>pound it into soft pulp</T>
                </g>
            )}
            {step === 2 && (
                <g>
                    <rect x="90" y="124" width="140" height="32" rx="10" fill="#e7d3a8" />
                    <g transform={`translate(0 ${f(26 * pulse(t, 2.4))})`}>
                        <rect x="105" y="52" width="110" height="34" rx="3" fill="#fff" fillOpacity="0.35" stroke={INK} strokeWidth="3" />
                        {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                            <line key={i} x1={118 + i * 11} y1="53" x2={118 + i * 11} y2="85" stroke="#64748b" strokeWidth="1" />
                        ))}
                    </g>
                    <T x={160} y={190} size={11}>dip a mesh screen. A thin layer stays.</T>
                </g>
            )}
            {step === 3 && (
                <g>
                    <circle cx="260" cy="42" r="18" fill="#fde047" stroke="#f59e0b" strokeWidth="2" />
                    {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                        <line key={i} x1={f(260 + 24 * Math.cos(rad(i * 45 + t * 30)))} y1={f(42 + 24 * Math.sin(rad(i * 45 + t * 30)))} x2={f(260 + 32 * Math.cos(rad(i * 45 + t * 30)))} y2={f(42 + 32 * Math.sin(rad(i * 45 + t * 30)))} stroke="#f59e0b" strokeWidth="3" strokeLinecap="round" />
                    ))}
                    <line x1="40" y1="60" x2="230" y2="60" stroke="#64748b" strokeWidth="3" />
                    <rect x="90" y="62" width="90" height="70" fill="#fff" stroke={INK} strokeWidth="2" />
                    {[0, 1, 2].map((i) => (
                        <circle key={i} cx={110 + i * 30} cy={f(138 + 28 * loop(t + i * 0.7, 2))} r="3.5" fill="#38bdf8" opacity={1 - loop(t + i * 0.7, 2)} />
                    ))}
                    <T x={135} y={104} size={12}>paper!</T>
                    <T x={160} y={190} size={11}>press out the water, then dry in the sun</T>
                </g>
            )}
        </Stage>
    );
}

export function CompassScene({ step, t }: SceneProps) {
    const u = loop(t, 5) * 5;
    const ang = step === 1 ? t * 260 : step === 2 ? 70 * Math.exp(-0.8 * u) * Math.cos(4.5 * u) : 2 * Math.sin(t * 2);
    return (
        <Stage label="The Earth's magnetism and a compass needle" sky="#ecfeff">
            {step === 0 ? (
                <g>
                    <circle cx="160" cy="100" r="46" fill="#38bdf8" stroke={INK} strokeWidth="2" />
                    <path d="M130 85 q12 -16 24 -4 q-4 14 -20 10z M165 108 q14 -8 22 6 q-6 16 -20 8z" fill="#4ade80" />
                    {[40, 70, 100].map((w) => (
                        <g key={w}>
                            <path d={`M160 54 C ${160 + w + 40} 54 ${160 + w + 40} 146 160 146`} fill="none" stroke="#ef4444" strokeWidth="2" strokeDasharray="5 4" strokeDashoffset={f(-t * 20)} />
                            <path d={`M160 54 C ${160 - w - 40} 54 ${160 - w - 40} 146 160 146`} fill="none" stroke="#ef4444" strokeWidth="2" strokeDasharray="5 4" strokeDashoffset={f(-t * 20)} />
                        </g>
                    ))}
                    <T x={160} y={30} size={12}>The Earth is a giant magnet</T>
                    <T x={160} y={190} size={10} fill="#dc2626">red lines: its invisible magnetic field</T>
                </g>
            ) : (
                <g>
                    <circle cx="160" cy="100" r="74" fill="#fff" stroke={INK} strokeWidth="4" />
                    {[["N", 160, 40], ["E", 220, 106], ["S", 160, 170], ["W", 100, 106]].map(([l, x, y]) => (
                        <T key={String(l)} x={Number(x)} y={Number(y)} size={14} fill={l === "N" ? "#dc2626" : INK}>{l}</T>
                    ))}
                    <g transform={`rotate(${f(ang)} 160 100)`}>
                        <polygon points="160,52 150,100 170,100" fill="#ef4444" stroke={INK} strokeWidth="1.5" />
                        <polygon points="160,148 150,100 170,100" fill="#f8fafc" stroke={INK} strokeWidth="1.5" />
                        <circle cx="160" cy="100" r="4" fill={INK} />
                    </g>
                    {step === 3 && <T x={160} y={194} size={12} fill="#16a34a">It points north!</T>}
                    {step === 1 && <T x={160} y={194} size={11}>a tiny magnet that can spin</T>}
                    {step === 2 && <T x={160} y={194} size={11}>it swings to line up with the Earth</T>}
                </g>
            )}
        </Stage>
    );
}

export function PrintingScene({ step, t }: SceneProps) {
    const letters = ["C", "A", "B"];
    const press = pulse(t, 3);
    return (
        <Stage label="Movable type: letter blocks, ink and a press" sky="#fff1f2">
            {step === 0 && (
                <g>
                    <Person x={80} y={80} s={1} hue={350} mood="worry" wave={pulse(t, 1)} />
                    <rect x="150" y="50" width="120" height="110" rx="6" fill="#fff" stroke={INK} strokeWidth="2" />
                    {[0, 1, 2, 3, 4].map((i) => (
                        <line key={i} x1="162" y1={72 + i * 18} x2={f(162 + (i < Math.floor(loop(t, 6) * 5) ? 96 : i === Math.floor(loop(t, 6) * 5) ? 96 * ((loop(t, 6) * 5) % 1) : 0))} y2={72 + i * 18} stroke="#475569" strokeWidth="3" strokeLinecap="round" />
                    ))}
                    <T x={160} y={186} size={11}>one letter at a time... for weeks</T>
                </g>
            )}
            {step === 1 && (
                <g>
                    {["A", "B", "C", "D", "E", "F"].map((l, i) => (
                        <g key={l} transform={`translate(${44 + i * 40} ${f(90 - (i === Math.floor(loop(t, 6) * 6) ? 8 : 0))})`}>
                            <rect width="34" height="48" rx="4" fill="#d6a56a" stroke={INK} strokeWidth="2" />
                            <T x={17} y={34} size={24}>{l}</T>
                        </g>
                    ))}
                    <T x={160} y={50} size={12}>A small block for every letter</T>
                    <T x={160} y={186} size={11}>these are called movable type</T>
                </g>
            )}
            {step === 2 && (
                <g>
                    <rect x="84" y="70" width="152" height="68" rx="6" fill="#64748b" stroke={INK} strokeWidth="2" />
                    {letters.map((l, i) => (
                        <g key={l} transform={`translate(${96 + i * 46} 78)`}>
                            <rect width="40" height="52" rx="4" fill="#d6a56a" stroke={INK} strokeWidth="2" />
                            <T x={20} y={38} size={28}>{l}</T>
                        </g>
                    ))}
                    <g transform={`translate(${f(70 + 170 * pulse(t, 3))} 0)`}>
                        <rect x="-8" y="40" width="16" height="22" rx="4" fill="#1e293b" />
                        <rect x="-3" y="62" width="6" height="12" fill="#1e293b" />
                    </g>
                    <T x={160} y={32} size={12}>Line up letters. Brush on ink.</T>
                </g>
            )}
            {step === 3 && (
                <g>
                    <rect x="60" y="130" width="130" height="28" rx="4" fill="#64748b" stroke={INK} strokeWidth="2" />
                    {letters.map((l, i) => (
                        <T key={l} x={f(88 + i * 38)} y={152} size={20} fill="#fff">{l}</T>
                    ))}
                    <g transform={`translate(0 ${f(40 * press)})`}>
                        <rect x="56" y="40" width="138" height="14" rx="3" fill="#94a3b8" stroke={INK} strokeWidth="2" />
                        <rect x="118" y="20" width="14" height="22" fill="#94a3b8" stroke={INK} strokeWidth="2" />
                    </g>
                    <g>
                        {[0, 1, 2].map((i) => (
                            <g key={i} transform={`translate(${216 + i * 6} ${70 - i * 6})`}>
                                <rect width="60" height="80" fill="#fff" stroke={INK} strokeWidth="2" />
                                {i === 2 && <T x={30} y={48} size={18}>CAB</T>}
                            </g>
                        ))}
                    </g>
                    <T x={160} y={190} size={11}>press, copy, repeat. Then change the letters.</T>
                </g>
            )}
        </Stage>
    );
}

export function AlJazariScene({ step, t }: SceneProps) {
    const th = rad(t * 90);
    const cx = 90;
    const cy = 120;
    const px = cx + 26 * Math.cos(th);
    const py = cy + 26 * Math.sin(th);
    const L = 105;
    const sx = px + Math.sqrt(L * L - (py - cy) * (py - cy));
    const head = sx + 40;
    return (
        <Stage label="A crank turning round-and-round into back-and-forth" sky="#ecfdf5">
            {step === 0 && (
                <g>
                    <rect x="80" y="30" width="160" height="130" rx="10" fill="#fef3c7" stroke={INK} strokeWidth="3" />
                    <line x1="160" y1="30" x2="160" y2="160" stroke={INK} strokeWidth="2" />
                    <Gear cx={120} cy={95} r={24} teeth={8} rot={t * 40} />
                    <Gear cx={198} cy={95} r={20} teeth={7} rot={-t * 46 + 20} fill="#86efac" />
                    <T x={160} y={190} size={11}>a book of clever machines, 1206 CE</T>
                </g>
            )}
            {step >= 1 && (
                <g>
                    <Gear cx={cx} cy={cy} r={42} teeth={10} rot={t * 90} />
                    <circle cx={f(px)} cy={f(py)} r="6" fill="#ef4444" stroke={INK} strokeWidth="2" />
                    {step === 1 && <T x={cx} y={186} size={10} fill="#dc2626">crank pin</T>}
                </g>
            )}
            {step >= 2 && (
                <g>
                    <line x1="150" y1="141" x2="320" y2="141" stroke="#64748b" strokeWidth="3" />
                    <line x1={f(px)} y1={f(py)} x2={f(sx)} y2={cy} stroke="#7c3aed" strokeWidth="5" strokeLinecap="round" />
                    <rect x={f(sx - 8)} y={cy - 12} width="16" height="24" rx="4" fill="#a78bfa" stroke={INK} strokeWidth="2" />
                </g>
            )}
            {step >= 3 && (
                <g>
                    <rect x="212" y="98" width="100" height="44" rx="6" fill="#bae6fd" stroke={INK} strokeWidth="3" />
                    <rect x={f(head)} y="98" width={f(Math.max(0, 312 - head))} height="44" fill="#38bdf8" opacity="0.55" />
                    <rect x={f(head)} y="100" width="10" height="40" fill="#475569" />
                    <line x1={f(sx + 8)} y1={cy} x2={f(head)} y2={cy} stroke="#475569" strokeWidth="4" />
                    <path d="M290 98 v-22 h22" fill="none" stroke="#64748b" strokeWidth="5" />
                    <Arrow x1={f(sx - 20)} y1={160} x2={f(sx + 30)} y2={160} color="#16a34a" />
                    <T x={190} y={186} size={10} fill="#16a34a">back and forth pushes water</T>
                </g>
            )}
        </Stage>
    );
}

export function PendulumScene({ step, t }: SceneProps) {
    const swing = 18 * Math.sin((2 * Math.PI * t) / 2);
    const ticks = Math.floor(t);
    const easeTick = (ticks + clamp01((t - ticks) * 6)) ;
    const bobX = 275 + 120 * Math.sin(rad(swing));
    const bobY = 15 + 120 * Math.cos(rad(swing));
    return (
        <Stage label="A pendulum clock" sky="#fffbeb">
            <line x1="275" y1="15" x2={f(bobX)} y2={f(bobY)} stroke="#a16207" strokeWidth="4" strokeLinecap="round" />
            <circle cx={f(bobX)} cy={f(bobY)} r="14" fill="#fbbf24" stroke={INK} strokeWidth="2" />
            <circle cx="275" cy="15" r="4" fill={INK} />
            {step >= 1 && (
                <T x={f(bobX - (swing > 0 ? 0 : 0))} y={f(bobY + 30)} size={13} fill="#dc2626">{Math.abs(Math.sin((2 * Math.PI * t) / 2)) > 0.8 ? (swing > 0 ? "tock" : "tick") : ""}</T>
            )}
            {step >= 2 && (
                <g>
                    <Gear cx={196} cy={68} r={26} teeth={12} rot={easeTick * 30} fill="#fcd34d" />
                    <g transform={`rotate(${f(-swing * 0.6)} 196 30)`}>
                        <polygon points="178,38 214,38 206,24 186,24" fill="#7c3aed" stroke={INK} strokeWidth="2" />
                    </g>
                    <T x={196} y={110} size={9}>escapement</T>
                </g>
            )}
            {step >= 3 && (
                <g>
                    <circle cx="70" cy="90" r="50" fill="#fff" stroke={INK} strokeWidth="4" />
                    {Array.from({ length: 12 }, (_, i) => (
                        <line key={i} x1={f(70 + 42 * Math.sin(rad(i * 30)))} y1={f(90 - 42 * Math.cos(rad(i * 30)))} x2={f(70 + 47 * Math.sin(rad(i * 30)))} y2={f(90 - 47 * Math.cos(rad(i * 30)))} stroke={INK} strokeWidth="2" />
                    ))}
                    <line x1="70" y1="90" x2={f(70 + 38 * Math.sin(rad(easeTick * 6)))} y2={f(90 - 38 * Math.cos(rad(easeTick * 6)))} stroke={INK} strokeWidth="3" strokeLinecap="round" />
                    <line x1="70" y1="90" x2={f(70 + 24 * Math.sin(rad(easeTick * 0.5)))} y2={f(90 - 24 * Math.cos(rad(easeTick * 0.5)))} stroke="#dc2626" strokeWidth="4" strokeLinecap="round" />
                    <rect x="146" y={f(110 + 30 * loop(t, 6))} width="16" height="22" rx="3" fill="#64748b" stroke={INK} strokeWidth="2" />
                    <line x1="154" y1="94" x2="154" y2={f(110 + 30 * loop(t, 6))} stroke={INK} strokeWidth="1.5" />
                    <T x={154} y={186} size={9}>weight pulls down</T>
                </g>
            )}
            {step === 0 && <T x={150} y={104} size={12}>A weight on a rod swings.</T>}
            {step === 1 && <T x={150} y={104} size={12}>Same time for each swing.</T>}
        </Stage>
    );
}

export function SteamScene({ step, t }: SceneProps) {
    const th = rad(t * 120);
    const wx = 292;
    const wy = 105;
    const px = wx + 13 * Math.cos(th);
    const py = wy + 13 * Math.sin(th);
    const head = px - Math.sqrt(55 * 55 - (py - wy) * (py - wy));
    return (
        <Stage label="A steam engine" sky="#f1f5f9">
            <Ground y={160} color="#94a3b8" />
            <rect x="14" y="96" width="92" height="56" rx="16" fill="#dc2626" stroke={INK} strokeWidth="2" />
            <rect x="24" y="128" width="72" height="18" rx="6" fill="#38bdf8" opacity="0.8" />
            {[0, 1, 2].map((i) => (
                <path key={i} d={`M${34 + i * 22} 166 q-8 ${f(-14 - 4 * Math.sin(t * 8 + i * 2))} 0 -26 q8 ${f(14)} 0 26z`} fill={i === 1 ? "#f59e0b" : "#ef4444"} />
            ))}
            {step >= 1 &&
                [0, 1, 2, 3].map((i) => {
                    const k = loop(t * 0.6 + i / 4, 1);
                    return <circle key={i} cx={f(40 + 20 * i + 6 * Math.sin(t * 3 + i))} cy={f(130 - 28 * k)} r={f(3 + 3 * k)} fill="#fff" stroke="#94a3b8" opacity={f(1 - k * 0.7)} />;
                })}
            {step >= 2 && (
                <g>
                    <path d="M70 96 V76 H150 V104" fill="none" stroke="#64748b" strokeWidth="6" />
                    <rect x="150" y="90" width="112" height="30" rx="4" fill="#e2e8f0" stroke={INK} strokeWidth="3" />
                    <rect x="152" y="92" width={f(Math.max(0, head - 152))} height="26" fill="#fff" opacity="0.9" />
                    <rect x={f(head - 6)} y="92" width="12" height="26" rx="2" fill="#475569" />
                    <T x={206} y={140} size={10}>cylinder and piston</T>
                </g>
            )}
            {step >= 3 && (
                <g>
                    <circle cx={wx} cy={wy} r="24" fill="#f8fafc" stroke={INK} strokeWidth="3" />
                    {[0, 90, 180, 270].map((a) => (
                        <line key={a} x1={wx} y1={wy} x2={f(wx + 22 * Math.cos(th + rad(a)))} y2={f(wy + 22 * Math.sin(th + rad(a)))} stroke={INK} strokeWidth="2" />
                    ))}
                    <line x1={f(head)} y1={wy} x2={f(px)} y2={f(py)} stroke="#7c3aed" strokeWidth="5" strokeLinecap="round" />
                    <circle cx={f(px)} cy={f(py)} r="4" fill="#ef4444" />
                    <T x={wx - 6} y={150} size={10}>wheel turns</T>
                </g>
            )}
        </Stage>
    );
}

export function VaccineScene({ step, t }: SceneProps) {
    const guards = [[110, 90], [160, 130], [210, 90], [140, 70], [190, 120]];
    const rush = step === 3 ? clamp01(loop(t, 4) * 2) : 0;
    const germX = step === 3 ? 270 - 100 * clamp01(loop(t, 4) * 2) : 0;
    return (
        <Stage label="Defender cells learning to spot a germ" sky="#fef2f2">
            <ellipse cx="160" cy="100" rx="130" ry="84" fill="#fecaca" stroke="#f87171" strokeWidth="3" />
            {guards.map(([x, y], i) => {
                const wx = x + 6 * Math.sin(t * 1.5 + i * 2);
                const wy = y + 5 * Math.cos(t * 1.3 + i);
                const tx = step === 1 ? 110 : step === 3 ? germX : wx;
                const ty = step === 1 ? 70 : step === 3 ? 100 : wy;
                const bx = step === 1 || step === 3 ? wx + (tx - wx) * (step === 3 ? rush : 0.55) + (i - 2) * 6 : wx;
                const by = step === 1 || step === 3 ? wy + (ty - wy) * (step === 3 ? rush : 0.55) + (i % 2) * 8 : wy;
                return (
                    <g key={i}>
                        <circle cx={f(bx)} cy={f(by)} r="14" fill="#86efac" stroke="#15803d" strokeWidth="2" />
                        <circle cx={f(bx - 4)} cy={f(by - 2)} r="2" fill={INK} />
                        <circle cx={f(bx + 4)} cy={f(by - 2)} r="2" fill={INK} />
                        <path d={`M${f(bx - 4)} ${f(by + 4)} q4 4 8 0`} fill="none" stroke={INK} strokeWidth="1.5" />
                    </g>
                );
            })}
            {step === 0 && (
                <g>
                    <circle cx="260" cy="100" r="16" fill="#ef4444" stroke={INK} strokeWidth="2" />
                    {Array.from({ length: 8 }, (_, i) => (
                        <line key={i} x1={f(260 + 16 * Math.cos(rad(i * 45)))} y1={f(100 + 16 * Math.sin(rad(i * 45)))} x2={f(260 + 24 * Math.cos(rad(i * 45)))} y2={f(100 + 24 * Math.sin(rad(i * 45)))} stroke="#ef4444" strokeWidth="3" />
                    ))}
                    <T x={260} y={140} size={10}>a germ</T>
                    <T x={160} y={190} size={11}>defenders do not know it yet. ?</T>
                </g>
            )}
            {step === 1 && (
                <g>
                    <g transform={`translate(${f(40 + 10 * pulse(t, 2))} 20) rotate(25 40 20)`}>
                        <rect x="0" y="12" width="60" height="16" rx="4" fill="#fff" stroke={INK} strokeWidth="2" />
                        <rect x="60" y="18" width="24" height="4" fill="#64748b" />
                    </g>
                    <circle cx="110" cy="60" r="9" fill="#fca5a5" stroke={INK} strokeWidth="2" />
                    <T x={110} y={50} size={9}>zz</T>
                    <T x={160} y={190} size={11}>a harmless piece or weak copy</T>
                </g>
            )}
            {step === 2 && (
                <g>
                    <ellipse cx="160" cy="48" rx="70" ry="24" fill="#fff" stroke={INK} strokeWidth="2" />
                    <circle cx="136" cy="48" r="9" fill="#fca5a5" stroke={INK} strokeWidth="2" />
                    <T x={186} y={52} size={11}>I remember!</T>
                    <T x={160} y={190} size={11}>the defenders practise and remember</T>
                </g>
            )}
            {step === 3 && (
                <g>
                    <circle cx={f(germX + 20)} cy="100" r={f(16 * (1 - rush * 0.6))} fill="#ef4444" stroke={INK} strokeWidth="2" opacity={f(1 - rush * 0.5)} />
                    <T x={160} y={190} size={11}>the real germ shows up. They know it!</T>
                </g>
            )}
        </Stage>
    );
}
