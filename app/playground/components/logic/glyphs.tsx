import { ARROW, COLOUR_HEX, type Item } from "../../logic-lab/sequences";

const STAR = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 === 0 ? 1 : 0.45;
    const a = (Math.PI * i) / 5 - Math.PI / 2;
    return `${(Math.cos(a) * r).toFixed(3)},${(Math.sin(a) * r).toFixed(3)}`;
}).join(" ");

const INK = "#1e293b";

/** One shape drawn around (cx, cy). Shape numbers match SHAPES in sequences.ts. */
export function ShapeGlyph({ shape, color, rot = 0, cx, cy, r }: { shape: number; color: string; rot?: number; cx: number; cy: number; r: number }) {
    const common = { fill: color, stroke: INK, strokeWidth: 0.12, strokeLinejoin: "round" as const };
    let body;
    switch (shape) {
        case 0:
            body = <circle r={1} {...common} />;
            break;
        case 1:
            body = <rect x={-0.85} y={-0.85} width={1.7} height={1.7} rx={0.15} {...common} />;
            break;
        case 2:
            body = <polygon points="0,-1 0.95,0.8 -0.95,0.8" {...common} />;
            break;
        case 3:
            body = <polygon points={STAR} {...common} />;
            break;
        case ARROW:
            body = <polygon points="0,-1 0.9,0 0.35,0 0.35,1 -0.35,1 -0.35,0 -0.9,0" {...common} />;
            break;
        case 5:
            body = <path d="M0 0.9 C -1.4 -0.1 -0.9 -1 0 -0.4 C 0.9 -1 1.4 -0.1 0 0.9 Z" {...common} />;
            break;
        default:
            body = <polygon points="0,-1 0.8,0 0,1 -0.8,0" {...common} />;
    }
    return <g transform={`translate(${cx} ${cy}) rotate(${rot * 90}) scale(${r})`}>{body}</g>;
}

const LAYOUT: Record<number, { x: number; y: number }[]> = {
    1: [{ x: 50, y: 50 }],
    2: [{ x: 30, y: 50 }, { x: 70, y: 50 }],
    3: [{ x: 50, y: 28 }, { x: 28, y: 70 }, { x: 72, y: 70 }],
    4: [{ x: 30, y: 30 }, { x: 70, y: 30 }, { x: 30, y: 70 }, { x: 70, y: 70 }],
    5: [{ x: 26, y: 26 }, { x: 74, y: 26 }, { x: 50, y: 50 }, { x: 26, y: 74 }, { x: 74, y: 74 }],
    6: [{ x: 22, y: 32 }, { x: 50, y: 32 }, { x: 78, y: 32 }, { x: 22, y: 68 }, { x: 50, y: 68 }, { x: 78, y: 68 }],
};
const RADIUS: Record<number, number> = { 1: 32, 2: 21, 3: 19, 4: 19, 5: 16, 6: 14 };

/** A 100 x 100 picture of an item: a number of shapes with a colour and a turn. */
export function ItemArt({ item }: { item: Item }) {
    return (
        <>
            {LAYOUT[item.count].map((p, i) => (
                <ShapeGlyph key={i} shape={item.shape} color={COLOUR_HEX[item.colour]} rot={item.rot} cx={p.x} cy={p.y} r={RADIUS[item.count]} />
            ))}
        </>
    );
}

export function ItemTile({ item, label, className = "" }: { item: Item; label: string; className?: string }) {
    return (
        <svg viewBox="0 0 100 100" className={className} role="img" aria-label={label}>
            <ItemArt item={item} />
        </svg>
    );
}

/** The six pictures used in the picture version of the sudoku. */
export const SUDOKU_SYMBOLS: { shape: number; color: string; name: string }[] = [
    { shape: 0, color: "#ef4444", name: "red circle" },
    { shape: 1, color: "#3b82f6", name: "blue square" },
    { shape: 2, color: "#22c55e", name: "green triangle" },
    { shape: 3, color: "#facc15", name: "yellow star" },
    { shape: 5, color: "#ec4899", name: "pink heart" },
    { shape: 6, color: "#a855f7", name: "purple diamond" },
];
