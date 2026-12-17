import { currencyById, formatDenom, type Counts, type CurrencyId, type Denom } from "../../time-and-money/money";

/** Pixels per millimetre for coins and notes, so bigger coins look bigger (and small coins are still easy to tap). */
const COIN_PX = 2.9;
const NOTE_PX = 0.95;

function polygon(sides: number, r: number, cx: number, cy: number) {
    return Array.from({ length: sides }, (_, i) => {
        const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
        return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
    }).join(" ");
}

/** A simple drawn coin: metal colour, a rim, and the value in big letters. Not a copy of any real design. */
export function CoinArt({ d, cur, px }: { d: Denom; cur: CurrencyId; px?: number }) {
    const label = formatDenom(d.value, cur);
    const size = px ?? Math.max(46, d.mm * COIN_PX);
    const fontSize = label.length <= 2 ? 40 : label.length === 3 ? 33 : 27;
    return (
        <svg viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={`${label} coin`}>
            {d.sides ? <polygon points={polygon(d.sides, 47, 50, 50)} fill={d.color} stroke={d.rim} strokeWidth={4} strokeLinejoin="round" /> : <circle cx={50} cy={50} r={47} fill={d.color} stroke={d.rim} strokeWidth={4} />}
            {d.inner && <circle cx={50} cy={50} r={33} fill={d.inner} stroke={d.rim} strokeWidth={2.5} />}
            {!d.inner && (d.sides ? <polygon points={polygon(d.sides, 38, 50, 50)} fill="none" stroke={d.rim} strokeWidth={1.8} strokeDasharray="3 3" /> : <circle cx={50} cy={50} r={38} fill="none" stroke={d.rim} strokeWidth={1.8} strokeDasharray="3 3" />)}
            <text x={50} y={50 + fontSize * 0.36} textAnchor="middle" fontSize={fontSize} fontWeight={800} fontFamily="system-ui, sans-serif" fill="#1e293b">
                {label}
            </text>
        </svg>
    );
}

/** A simple drawn note: a colour, a frame, wavy lines, a round "picture" spot and the value. */
export function NoteArt({ d, cur, px }: { d: Denom; cur: CurrencyId; px?: number }) {
    const label = formatDenom(d.value, cur);
    const w = px ?? Math.max(110, d.mm * NOTE_PX);
    const big = label.length <= 3 ? 40 : label.length <= 4 ? 34 : label.length <= 6 ? 27 : label.length <= 7 ? 23 : 20;
    return (
        <svg viewBox="0 0 200 100" width={w} height={w / 2} role="img" aria-label={`${label} note`}>
            <rect x={3} y={3} width={194} height={94} rx={9} fill={d.color} stroke={d.rim} strokeWidth={4} />
            <rect x={11} y={11} width={178} height={78} rx={6} fill="none" stroke={d.rim} strokeWidth={1.5} strokeDasharray="5 4" />
            <path d="M16 74 q12 -10 24 0 t24 0 t24 0 t24 0 t24 0 t24 0 t24 0" fill="none" stroke={d.rim} strokeWidth={1.6} opacity={0.65} />
            <path d="M16 82 q12 -10 24 0 t24 0 t24 0 t24 0 t24 0 t24 0 t24 0" fill="none" stroke={d.rim} strokeWidth={1.6} opacity={0.45} />
            <circle cx={42} cy={40} r={19} fill="#ffffff" fillOpacity={0.45} stroke={d.rim} strokeWidth={2} />
            <circle cx={42} cy={34} r={6} fill={d.rim} opacity={0.55} />
            <path d="M30 52 q12 -14 24 0" fill="none" stroke={d.rim} strokeWidth={4} opacity={0.55} strokeLinecap="round" />
            <text x={128} y={50 + big * 0.2} textAnchor="middle" fontSize={big} fontWeight={800} fontFamily="system-ui, sans-serif" fill="#1e293b">
                {label}
            </text>
        </svg>
    );
}

export function MoneyArt({ value, cur, px }: { value: number; cur: CurrencyId; px?: number }) {
    const d = currencyById(cur).denoms.find((x) => x.value === value);
    if (!d) return null;
    return d.kind === "coin" ? <CoinArt d={d} cur={cur} px={px} /> : <NoteArt d={d} cur={cur} px={px} />;
}

/** A heap of coins and notes, grouped by value with the biggest first. Pieces of the same kind overlap a little. */
export function Pile({ counts, cur, label }: { counts: Counts; cur: CurrencyId; label?: string }) {
    const groups = Object.entries(counts)
        .filter(([, n]) => n > 0)
        .sort((a, b) => Number(b[0]) - Number(a[0]));
    if (groups.length === 0) return <p className="text-muted-foreground">Nothing here yet.</p>;
    return (
        <div className="flex flex-wrap items-end justify-center gap-x-4 gap-y-3" role="img" aria-label={label ?? "A pile of money"}>
            {groups.map(([v, n]) => (
                <div key={v} className="flex items-center">
                    {Array.from({ length: n }, (_, i) => (
                        <div key={i} style={{ marginLeft: i === 0 ? 0 : -12 }}>
                            <MoneyArt value={Number(v)} cur={cur} />
                        </div>
                    ))}
                </div>
            ))}
        </div>
    );
}
