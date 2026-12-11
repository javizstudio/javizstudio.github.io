import type { PointerEvent, ReactNode, Ref } from "react";
import { buildScene, pathOf, type KnotDiagram, type Piece } from "../../knot-school/geometry";

export const STAGE_W = 400;
export const STAGE_H = 300;
const BG = "#f1f5f9";
const OUTLINE = "#0f172a";

function PieceView({ p, halo }: { p: Piece; halo?: boolean }) {
    const d = pathOf(p.pts);
    const w = p.width;
    if (p.kind === "post") {
        return (
            <g>
                <path d={d} fill="none" stroke={OUTLINE} strokeWidth={w + 5} strokeLinecap="round" strokeLinejoin="round" />
                <path d={d} fill="none" stroke={p.color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
                <path d={d} fill="none" stroke="#ffffff" strokeOpacity={0.22} strokeWidth={w * 0.25} strokeLinecap="round" transform="translate(-6 0)" />
            </g>
        );
    }
    return (
        <g>
            {halo && <path d={d} fill="none" stroke={BG} strokeWidth={w + 9} strokeLinecap="butt" strokeLinejoin="round" />}
            <path d={d} fill="none" stroke={OUTLINE} strokeWidth={w + 4} strokeLinecap={p.cap} strokeLinejoin="round" />
            <path d={d} fill="none" stroke={p.color} strokeWidth={w} strokeLinecap={p.cap} strokeLinejoin="round" />
            {/* the twist of the rope strands */}
            <path d={d} fill="none" stroke="#000" strokeOpacity={0.22} strokeWidth={w - 3} strokeDasharray="2 5.5" strokeDashoffset={-p.s0} strokeLinecap="butt" />
            <path d={d} fill="none" stroke="#fff" strokeOpacity={0.28} strokeWidth={w * 0.22} strokeLinecap={p.cap} transform="translate(0 -2)" />
        </g>
    );
}

/** One picture of a knot at time t on its timeline (t = 2.5 is half way through step 3). */
export function KnotSvg({
    diagram,
    t,
    label,
    className,
    children,
    svgRef,
    onPointerMove,
    onPointerUp,
}: {
    diagram: KnotDiagram;
    t: number;
    label: string;
    className?: string;
    children?: ReactNode;
    svgRef?: Ref<SVGSVGElement>;
    onPointerMove?: (e: PointerEvent<SVGSVGElement>) => void;
    onPointerUp?: () => void;
}) {
    const scene = buildScene(diagram, t);
    return (
        <svg
            ref={svgRef}
            viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
            className={className ?? "w-full rounded-2xl border-2 border-[#cbd5e1]"}
            role="img"
            aria-label={label}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={onPointerUp}
        >
            <rect width={STAGE_W} height={STAGE_H} fill={BG} />
            {scene.base.map((p, i) => (
                <PieceView key={`b${i}`} p={p} />
            ))}
            {scene.over.map((o, i) => (
                <g key={`o${i}`}>
                    {o.piece.map((p, j) => (
                        <PieceView key={j} p={p} halo={o.halo} />
                    ))}
                </g>
            ))}
            {children}
        </svg>
    );
}
