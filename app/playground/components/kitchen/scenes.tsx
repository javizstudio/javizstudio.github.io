import { EGG, tempAt, type Profile } from "../../kitchen-science/science";
import type { Bar, Band, Marker, SceneSpec } from "../../kitchen-science/levels";

const INK = "#1e293b";
const PAPER = "#fff7ed";

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export function blend(stops: [number, string][], x: number): string {
    if (x <= stops[0][0]) return stops[0][1];
    for (let i = 1; i < stops.length; i++) {
        if (x <= stops[i][0]) {
            const [a, ca] = stops[i - 1];
            const [b, cb] = stops[i];
            const t = (x - a) / (b - a);
            const A = hex(ca);
            const B = hex(cb);
            return `rgb(${A.map((v, k) => Math.round(v + (B[k] - v) * t)).join(",")})`;
        }
    }
    return stops[stops.length - 1][1];
}
const STEAK_STOPS: [number, string][] = [
    [5, "#9f1239"],
    [50, "#dc2626"],
    [57, "#f0867f"],
    [63, "#dba08e"],
    [71, "#b08968"],
    [90, "#7c5a3c"],
    [200, "#3b2314"],
];
const WHITE_STOPS: [number, string][] = [
    [5, "#bfdbfe"],
    [58, "#bfdbfe"],
    [66, "#f1f5f9"],
    [85, "#ffffff"],
];
const YOLK_STOPS: [number, string][] = [
    [5, "#f59e0b"],
    [62, "#f59e0b"],
    [68, "#fbbf24"],
    [72, "#fde68a"],
    [95, "#fef3c7"],
];
const n1 = (x: number) => Number(x.toFixed(1)).toString();

function Frame({ h, children, label }: { h: number; children: React.ReactNode; label: string }) {
    return (
        <svg viewBox={`0 0 640 ${h}`} className="w-full select-none" role="img" aria-label={label} fontFamily="ui-sans-serif, system-ui, sans-serif">
            <rect width={640} height={h} rx={14} fill={PAPER} />
            {children}
        </svg>
    );
}

// ---------- a number line with coloured bands and markers ----------
function Scale({ min, max, unit, bands, markers }: { min: number; max: number; unit: string; bands: Band[]; markers: Marker[] }) {
    const x0 = 36;
    const w = 568;
    const px = (v: number) => x0 + ((Math.min(Math.max(v, min), max) - min) / (max - min)) * w;
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => min + (max - min) * f);
    return (
        <Frame h={260} label={`Scale from ${min} to ${max} ${unit}`}>
            <rect x={x0} y={110} width={w} height={40} rx={8} fill="#e2e8f0" />
            {bands.map((b, i) => (
                <rect key={i} x={px(b.from)} y={110} width={Math.max(px(b.to) - px(b.from), 1)} height={40} fill={b.color} />
            ))}
            <rect x={x0} y={110} width={w} height={40} rx={8} fill="none" stroke={INK} strokeWidth={2} />
            {bands.map((b, i) => {
                const cx = (px(b.from) + px(b.to)) / 2;
                const row = i % 2;
                return b.label ? (
                    <g key={i}>
                        <line x1={cx} y1={150} x2={cx} y2={166 + row * 18} stroke="#64748b" strokeWidth={1} />
                        <text x={cx} y={178 + row * 18} textAnchor="middle" fontSize={13} fontWeight={600} fill={INK}>
                            {b.label}
                        </text>
                    </g>
                ) : null;
            })}
            {ticks.map((t, i) => (
                <text key={i} x={px(t)} y={242} textAnchor={i === 0 ? "start" : i === 4 ? "end" : "middle"} fontSize={12} fill="#475569">
                    {n1(t)}
                    {i === 4 ? ` ${unit}` : ""}
                </text>
            ))}
            {markers.map((m, i) => {
                const x = px(m.at);
                const y = 34 + (i % 2) * 24;
                const anchor = x < 110 ? "start" : x > 530 ? "end" : "middle";
                return (
                    <g key={i}>
                        <line x1={x} y1={y + 8} x2={x} y2={108} stroke={INK} strokeWidth={2} />
                        <polygon points={`${x - 8},100 ${x + 8},100 ${x},114`} fill={INK} />
                        <text x={x} y={y} textAnchor={anchor} fontSize={14} fontWeight={700} fill={INK}>
                            {m.label} {n1(m.at)} {unit}
                        </text>
                    </g>
                );
            })}
        </Frame>
    );
}

// ---------- horizontal bars ----------
function Bars({ bars }: { bars: Bar[] }) {
    const rowH = 64;
    const h = 24 + bars.length * rowH;
    return (
        <Frame h={h} label="Bar chart">
            {bars.map((b, i) => {
                const y = 18 + i * rowH;
                const w = 480;
                return (
                    <g key={i}>
                        <text x={24} y={y + 14} fontSize={14} fontWeight={600} fill={INK}>
                            {b.label}
                        </text>
                        <rect x={24} y={y + 24} width={w} height={22} rx={6} fill="#e2e8f0" />
                        <rect x={24} y={y + 24} width={Math.max((b.value / b.max) * w, 2)} height={22} rx={6} fill={b.color} />
                        {b.mark !== undefined ? <line x1={24 + (b.mark / b.max) * w} y1={y + 18} x2={24 + (b.mark / b.max) * w} y2={y + 52} stroke={INK} strokeWidth={2} strokeDasharray="4 3" /> : null}
                        <text x={24 + w + 10} y={y + 41} fontSize={14} fontWeight={700} fill={INK}>
                            {b.text}
                        </text>
                    </g>
                );
            })}
        </Frame>
    );
}

// ---------- steak slab and egg sphere ----------
function ProfileView({ mode, profile }: { mode: "steak" | "egg"; profile: Profile }) {
    const { T, radius } = profile;
    const n = T.length - 1;
    if (mode === "steak") {
        const x0 = 50;
        const w = 540;
        const cells = n * 2;
        const strip = w / cells;
        const tAtCell = (k: number) => T[Math.min(Math.floor(Math.abs(k + 0.5 - n)), n)];
        const maxT = Math.max(80, Math.ceil(Math.max(...T) / 20) * 20);
        const y = (t: number) => 370 - (Math.min(t, maxT) / maxT) * 160;
        const line = Array.from({ length: 2 * n + 1 }, (_, k) => `${x0 + (k / (2 * n)) * w},${y(T[Math.abs(k - n)])}`);
        return (
            <Frame h={400} label="Cross-section of a steak with its temperature curve">
                <text x={x0} y={26} fontSize={14} fontWeight={700} fill={INK}>
                    Cross-section of a 3 cm steak
                </text>
                <defs>
                    <clipPath id="steak-clip">
                        <rect x={x0} y={44} width={w} height={90} rx={34} />
                    </clipPath>
                </defs>
                <g clipPath="url(#steak-clip)">
                    {Array.from({ length: cells }, (_, k) => (
                        <rect key={k} x={x0 + k * strip - 0.3} y={44} width={strip + 0.6} height={90} fill={blend(STEAK_STOPS, tAtCell(k))} />
                    ))}
                </g>
                <rect x={x0} y={44} width={w} height={90} rx={34} fill="none" stroke="#3b2314" strokeWidth={3} />
                <text x={x0} y={158} fontSize={12} fill="#475569">
                    surface
                </text>
                <text x={x0 + w / 2} y={156} fontSize={12} textAnchor="middle" fill="#475569">
                    centre
                </text>
                <text x={x0 + w} y={156} fontSize={12} textAnchor="end" fill="#475569">
                    surface
                </text>
                {/* medium-rare band, 54 to 60 °C */}
                <rect x={x0} y={y(60)} width={w} height={Math.max(y(54) - y(60), 2)} fill="#f43f5e" opacity={0.28} />
                <text x={x0 + w} y={y(60) - 4} fontSize={11} fill="#be123c" textAnchor="end">
                    medium rare 54-60 °C
                </text>
                <line x1={x0} y1={y(0)} x2={x0 + w} y2={y(0)} stroke="#94a3b8" />
                <polyline points={line.join(" ")} fill="none" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
                <text x={x0} y={y(0) + 16} fontSize={12} fill="#475569">
                    0 °C
                </text>
                <text x={x0 + w} y={y(maxT) - 6} fontSize={12} textAnchor="end" fill="#475569">
                    {maxT} °C
                </text>
                <text x={x0 + w / 2} y={y(T[0]) + 24} fontSize={14} fontWeight={700} textAnchor="middle" fill={INK}>
                    centre {n1(T[0])} °C
                </text>
            </Frame>
        );
    }
    // egg
    const cx = 170;
    const cy = 150;
    const R = 120;
    const yolkR = (EGG.yolkRadius / radius) * R;
    const gx = 360;
    const gw = 250;
    const gy = 40;
    const gh = 180;
    const gxOf = (r: number) => gx + (r / radius) * gw;
    const gyOf = (t: number) => gy + gh - (Math.min(t, 100) / 100) * gh;
    const rings = Array.from({ length: n + 1 }, (_, k) => n - k);
    return (
        <Frame h={300} label="Cross-section of an egg with its temperature curve">
            {rings.map((i) => {
                const r = (i / n) * R;
                const t = T[i];
                return <circle key={i} cx={cx} cy={cy} r={Math.max(r, 0.5)} fill={r <= yolkR ? blend(YOLK_STOPS, t) : blend(WHITE_STOPS, t)} />;
            })}
            <circle cx={cx} cy={cy} r={R} fill="none" stroke="#94a3b8" strokeWidth={3} />
            <circle cx={cx} cy={cy} r={yolkR} fill="none" stroke="#b45309" strokeWidth={1.5} strokeDasharray="4 3" />
            <text x={cx} y={cy + R + 22} textAnchor="middle" fontSize={13} fontWeight={600} fill={INK}>
                Egg cross-section
            </text>
            <rect x={gx} y={gy} width={gw} height={gh} fill="#ffffff" stroke="#cbd5e1" />
            <line x1={gx} y1={gyOf(62)} x2={gx + gw} y2={gyOf(62)} stroke="#64748b" strokeDasharray="4 3" />
            <text x={gx + 4} y={gyOf(62) + 13} fontSize={11} fill="#475569">
                white sets 62 °C
            </text>
            <line x1={gx} y1={gyOf(70)} x2={gx + gw} y2={gyOf(70)} stroke="#b45309" strokeDasharray="4 3" />
            <text x={gx + 4} y={gyOf(70) - 4} fontSize={11} fill="#b45309">
                yolk set 70 °C
            </text>
            <line x1={gxOf(EGG.yolkRadius)} y1={gy} x2={gxOf(EGG.yolkRadius)} y2={gy + gh} stroke="#b45309" strokeDasharray="2 3" />
            <polyline points={T.map((t, i) => `${gx + (i / n) * gw},${gyOf(t)}`).join(" ")} fill="none" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
            <text x={gx} y={gy + gh + 18} fontSize={12} fill="#475569">
                centre
            </text>
            <text x={gx + gw} y={gy + gh + 18} fontSize={12} textAnchor="end" fill="#475569">
                shell
            </text>
            <text x={gx - 6} y={gy + 10} fontSize={11} textAnchor="end" fill="#475569">
                100
            </text>
            <text x={gx - 6} y={gy + gh} fontSize={11} textAnchor="end" fill="#475569">
                0 °C
            </text>
            <text x={gx + gw / 2} y={gy - 12} fontSize={13} fontWeight={600} textAnchor="middle" fill={INK}>
                Yolk centre {n1(T[0])} °C, yolk edge {n1(tempAt(profile, EGG.yolkRadius))} °C
            </text>
        </Frame>
    );
}

// ---------- boiling pot, mountain and pressure cooker ----------
function Pot({ altM, pressureKPa, bp, cooker }: { altM: number; pressureKPa: number; bp: number; cooker: boolean }) {
    const bubbles = Math.max(2, Math.round((bp - 60) / 4));
    const mx = 40 + (altM / 9000) * 150;
    const my = 230 - (altM / 9000) * 160;
    return (
        <Frame h={300} label="A pot of boiling water and a mountain">
            <polygon points="30,250 190,70 310,250" fill="#cbd5e1" />
            <polygon points="190,70 168,98 190,92 205,100" fill="#ffffff" />
            <line x1={30} y1={250} x2={310} y2={250} stroke="#64748b" />
            <circle cx={mx + (cooker ? 0 : 0)} cy={my} r={8} fill="#ef4444" />
            <text x={30} y={272} fontSize={12} fill="#475569">
                sea level
            </text>
            <text x={mx + 14} y={my + 4} fontSize={13} fontWeight={700} fill={INK}>
                {Math.round(altM)} m
            </text>
            <text x={30} y={28} fontSize={14} fontWeight={700} fill={INK}>
                Pressure {n1(pressureKPa)} kPa
            </text>
            <rect x={380} y={130} width={190} height={110} rx={12} fill="#475569" />
            <rect x={388} y={146} width={174} height={86} rx={6} fill="#7dd3fc" />
            <rect x={366} y={150} width={14} height={16} rx={4} fill="#475569" />
            <rect x={570} y={150} width={14} height={16} rx={4} fill="#475569" />
            {Array.from({ length: bubbles }, (_, i) => (
                <circle key={i} cx={402 + ((i * 47) % 150)} cy={218 - ((i * 29) % 50)} r={3 + (i % 3)} fill="#ffffff" opacity={0.85} />
            ))}
            {cooker ? (
                <g>
                    <path d="M372,130 Q475,80 578,130 Z" fill="#94a3b8" stroke="#475569" strokeWidth={2} />
                    <rect x={466} y={74} width={18} height={22} rx={3} fill="#475569" />
                    <circle cx={520} cy={106} r={10} fill="#ffffff" stroke="#475569" strokeWidth={2} />
                    <line x1={520} y1={106} x2={526} y2={100} stroke="#dc2626" strokeWidth={2} />
                </g>
            ) : (
                [0, 1, 2].map((i) => <path key={i} d={`M${420 + i * 50},120 q10,-14 0,-28 q-10,-14 0,-28`} fill="none" stroke="#94a3b8" strokeWidth={3} strokeLinecap="round" />)
            )}
            <text x={475} y={196} textAnchor="middle" fontSize={20} fontWeight={800} fill="#0c4a6e">
                {n1(bp)} °C
            </text>
            <text x={475} y={268} textAnchor="middle" fontSize={13} fontWeight={600} fill={INK}>
                water boils at {n1(bp)} °C
            </text>
        </Frame>
    );
}

// ---------- oil droplets in water ----------
function Droplets({ phi, layers }: { phi: number; layers: boolean }) {
    if (layers) {
        return (
            <Frame h={280} label="Oil floating on vinegar">
                <rect x={230} y={30} width={180} height={210} rx={18} fill="#e0f2fe" stroke="#64748b" strokeWidth={3} />
                <rect x={232} y={32} width={176} height={80} rx={16} fill="#fcd34d" />
                <text x={320} y={78} textAnchor="middle" fontSize={15} fontWeight={700} fill={INK}>
                    oil
                </text>
                <text x={320} y={180} textAnchor="middle" fontSize={15} fontWeight={700} fill={INK}>
                    vinegar
                </text>
                <text x={320} y={262} textAnchor="middle" fontSize={13} fill="#475569">
                    Two layers: no emulsifier to hold them together.
                </text>
            </Frame>
        );
    }
    const spacing = 30;
    const p = Math.min(Math.max(phi, 0.02), 0.9);
    const r = spacing * Math.sqrt((p * Math.sqrt(3)) / (2 * Math.PI));
    const dots: { x: number; y: number }[] = [];
    for (let row = 0; row < 7; row++) for (let col = 0; col < 16; col++) dots.push({ x: 88 + col * spacing + (row % 2 ? spacing / 2 : 0), y: 50 + row * spacing * 0.866 });
    return (
        <Frame h={280} label="Oil droplets in a watery mix">
            <rect x={70} y={26} width={500} height={196} rx={14} fill="#f1f5f9" stroke="#94a3b8" strokeWidth={2} />
            {dots.map((d, i) => (
                <circle key={i} cx={d.x} cy={d.y} r={r} fill="#fcd34d" stroke="#f59e0b" strokeWidth={1} />
            ))}
            <text x={320} y={250} textAnchor="middle" fontSize={14} fontWeight={700} fill={INK}>
                Oil is {Math.round(phi * 100)} % of the volume. Cartoon, not to scale.
            </text>
        </Frame>
    );
}

// ---------- fridge ----------
function Fridge({ shelf }: { shelf: number }) {
    const shelfY = [70, 130, 190];
    const chickenY = shelf === 0 ? 70 : shelf === 2 ? 190 : 100;
    const chickenX = shelf === 1 ? 470 : 150;
    return (
        <Frame h={280} label="A fridge with raw chicken and a salad">
            <rect x={90} y={14} width={460} height={250} rx={14} fill="#e0f2fe" stroke="#475569" strokeWidth={3} />
            {shelfY.map((y) => (
                <line key={y} x1={96} y1={y + 2} x2={440} y2={y + 2} stroke="#475569" strokeWidth={3} />
            ))}
            <rect x={440} y={14} width={110} height={250} fill="#bae6fd" stroke="#475569" strokeWidth={3} />
            <text x={495} y={34} textAnchor="middle" fontSize={12} fontWeight={700} fill={INK}>
                door
            </text>
            <text x={495} y={52} textAnchor="middle" fontSize={11} fill="#475569">
                warmest spot
            </text>
            <rect x={chickenX} y={chickenY - 34} width={110} height={34} rx={8} fill={shelf === 2 ? "#fecaca" : "#fca5a5"} stroke="#b91c1c" strokeWidth={2} />
            {shelf === 2 ? <rect x={chickenX - 6} y={chickenY - 8} width={122} height={8} rx={3} fill="#94a3b8" /> : null}
            <text x={chickenX + 55} y={chickenY - 12} textAnchor="middle" fontSize={13} fontWeight={700} fill="#7f1d1d">
                raw chicken
            </text>
            <rect x={190} y={92} width={110} height={36} rx={8} fill="#bbf7d0" stroke="#15803d" strokeWidth={2} />
            <text x={245} y={115} textAnchor="middle" fontSize={13} fontWeight={700} fill="#14532d">
                salad
            </text>
            {shelf === 0 ? (
                <g fill="#dc2626">
                    {[0, 1, 2].map((i) => (
                        <path key={i} d={`M${200 + i * 40},${76 + i * 3} q4,9 0,13 q-4,-4 0,-13`} />
                    ))}
                    <text x={310} y={96} fontSize={12} fontWeight={700}>
                        drips fall down!
                    </text>
                </g>
            ) : null}
            <text x={268} y={254} textAnchor="middle" fontSize={13} fill="#475569">
                Raw food goes below ready-to-eat food.
            </text>
        </Frame>
    );
}

// ---------- three ways heat travels ----------
function Modes() {
    const panel = (x: number, title: string, children: React.ReactNode) => (
        <g transform={`translate(${x},0)`}>
            <rect x={6} y={14} width={198} height={230} rx={12} fill="#ffffff" stroke="#cbd5e1" />
            <text x={105} y={40} textAnchor="middle" fontSize={20} fontWeight={800} fill={INK}>
                {title}
            </text>
            {children}
        </g>
    );
    return (
        <Frame h={260} label="Three pictures: a pan, a fan oven and a grill">
            {panel(
                8,
                "A",
                <g>
                    <ellipse cx={105} cy={140} rx={62} ry={9} fill="#475569" />
                    <rect x={43} y={134} width={124} height={8} fill="#475569" />
                    <rect x={165} y={134} width={34} height={6} fill="#334155" />
                    <ellipse cx={105} cy={130} rx={22} ry={8} fill="#ffffff" stroke="#94a3b8" />
                    <circle cx={105} cy={129} r={5} fill="#fbbf24" />
                    {[0, 1, 2, 3].map((i) => (
                        <path key={i} d={`M${72 + i * 22},214 q-8,-14 0,-26 q4,10 10,4 q4,10 -2,22 z`} fill="#f97316" />
                    ))}
                    <text x={105} y={236} textAnchor="middle" fontSize={12} fill="#475569">
                        frying pan on a hob
                    </text>
                </g>,
            )}
            {panel(
                218,
                "B",
                <g>
                    <rect x={36} y={62} width={138} height={120} rx={10} fill="#f1f5f9" stroke="#475569" strokeWidth={2} />
                    <ellipse cx={105} cy={152} rx={30} ry={14} fill="#b45309" />
                    <path d="M56,92 q18,-16 36,0 q-8,2 -10,8" fill="none" stroke="#ef4444" strokeWidth={3} />
                    <path d="M120,88 q18,12 14,34 q-6,-6 -12,-4" fill="none" stroke="#ef4444" strokeWidth={3} />
                    <path d="M54,128 q-10,14 6,26" fill="none" stroke="#ef4444" strokeWidth={3} />
                    <circle cx={105} cy={104} r={9} fill="#94a3b8" />
                    <text x={105} y={236} textAnchor="middle" fontSize={12} fill="#475569">
                        fan pushes hot air
                    </text>
                </g>,
            )}
            {panel(
                428,
                "C",
                <g>
                    <path d="M40,70 l14,-10 l14,10 l14,-10 l14,10 l14,-10 l14,10 l14,-10 l8,6" fill="none" stroke="#dc2626" strokeWidth={6} strokeLinejoin="round" />
                    {[0, 1, 2, 3].map((i) => (
                        <path key={i} d={`M${62 + i * 28},86 q8,10 0,20 q-8,10 0,20 q8,10 0,20`} fill="none" stroke="#f97316" strokeWidth={2.5} strokeDasharray="5 4" />
                    ))}
                    <rect x={50} y={170} width={110} height={16} rx={4} fill="#fcd34d" />
                    <rect x={50} y={162} width={110} height={8} rx={3} fill="#fde68a" />
                    <text x={105} y={236} textAnchor="middle" fontSize={12} fill="#475569">
                        glowing grill, nothing touching
                    </text>
                </g>,
            )}
        </Frame>
    );
}

export function Scene({ spec }: { spec: SceneSpec }) {
    switch (spec.kind) {
        case "modes":
            return <Modes />;
        case "scale":
            return <Scale {...spec} />;
        case "bars":
            return <Bars bars={spec.bars} />;
        case "profile":
            return <ProfileView mode={spec.mode} profile={spec.profile} />;
        case "pot":
            return <Pot {...spec} />;
        case "droplets":
            return <Droplets phi={spec.phi} layers={spec.layers} />;
        case "fridge":
            return <Fridge shelf={spec.shelf} />;
        default:
            return null;
    }
}
export { Frame, Scale, Bars, ProfileView, Pot, Droplets, Fridge, Modes };
