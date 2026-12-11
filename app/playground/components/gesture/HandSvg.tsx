import { drawHand, look, type Look, type Shape } from "../../gesture-lab/draw";
import { FINGER_START, type Hand } from "../../gesture-lab/hand-model";

const GROUPS = FINGER_START.map((s) => [0, s, s + 1, s + 2, s + 3]);

function ShapeEl({ s }: { s: Shape }) {
    if (s.kind === "line") return <line x1={s.a.x} y1={s.a.y} x2={s.b.x} y2={s.b.y} stroke={s.color} strokeWidth={s.w} strokeLinecap={s.cap} opacity={s.opacity} />;
    return <polygon points={s.pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")} fill={s.fill} stroke={s.color} strokeWidth={s.w} strokeLinejoin="round" />;
}

export type SkeletonMode = "none" | "lines" | "numbers";

/**
 * A hand drawn from its 21 landmarks. `fit` scales it to the box; turn it off for a camera-like picture where
 * landmarks are 0..1 across the picture. With a skeleton it also shows the points (and their numbers).
 */
export function HandSvg({
    hand,
    W = 400,
    H = 300,
    fit = true,
    skeleton = "none",
    drawn = true,
    lk = look(),
    marked,
    onPick,
    label,
    className = "w-full",
}: {
    hand: Hand;
    W?: number;
    H?: number;
    fit?: boolean;
    skeleton?: SkeletonMode;
    drawn?: boolean;
    lk?: Look;
    marked?: number[];
    onPick?: (id: number) => void;
    label: string;
    className?: string;
}) {
    const d = drawHand(hand, W, H, lk, fit);
    const r = Math.max(4, d.unit * 0.05);
    return (
        <svg viewBox={`0 0 ${W} ${H}`} className={className} role="img" aria-label={label}>
            {drawn && (
                <g opacity={skeleton === "none" ? 1 : 0.35}>
                    {d.shapes.map((s, i) => (
                        <ShapeEl key={i} s={s} />
                    ))}
                </g>
            )}
            {skeleton !== "none" && (
                <g>
                    {GROUPS.map((g, i) => (
                        <polyline key={i} points={g.map((id) => `${d.points[id].x},${d.points[id].y}`).join(" ")} fill="none" stroke="#0f172a" strokeWidth={Math.max(1.5, r * 0.4)} strokeLinejoin="round" />
                    ))}
                    {[5, 9, 13, 17].slice(0, 3).map((id, i) => (
                        <line key={id} x1={d.points[id].x} y1={d.points[id].y} x2={d.points[[9, 13, 17][i]].x} y2={d.points[[9, 13, 17][i]].y} stroke="#0f172a" strokeWidth={Math.max(1.5, r * 0.4)} />
                    ))}
                    <line x1={d.points[0].x} y1={d.points[0].y} x2={d.points[17].x} y2={d.points[17].y} stroke="#0f172a" strokeWidth={Math.max(1.5, r * 0.4)} />
                    {d.points.map((p, id) => {
                        const on = marked?.includes(id);
                        return (
                            <g key={id} onClick={onPick ? () => onPick(id) : undefined} className={onPick ? "cursor-pointer" : undefined} role={onPick ? "button" : undefined} aria-label={onPick ? `landmark ${id}` : undefined}>
                                {onPick && <circle cx={p.x} cy={p.y} r={r * 2.2} fill="transparent" />}
                                <circle cx={p.x} cy={p.y} r={on ? r * 1.5 : r} fill={on ? "#f97316" : id === 0 ? "#ef4444" : "#22c55e"} stroke="#fff" strokeWidth={1.5} />
                                {skeleton === "numbers" && (
                                    <text x={p.x + r * 1.3} y={p.y - r * 1.1} fontSize={Math.max(9, r * 2.1)} fontWeight="bold" fill="#0f172a" stroke="#fff" strokeWidth={2.5} paintOrder="stroke">
                                        {id}
                                    </text>
                                )}
                            </g>
                        );
                    })}
                </g>
            )}
        </svg>
    );
}
