"use client";

import type { Track, TeethShape } from "../../dino-dig/data";
import type { Figure } from "../../dino-dig/levels";

function Teeth({ shape }: { shape: TeethShape }) {
    const n = shape === "peg" ? 9 : 7;
    return (
        <svg viewBox="0 0 320 130" className="mx-auto w-full max-w-sm" role="img" aria-label={shape === "sharp" ? "A jaw with sharp pointed teeth" : "A jaw with flat teeth"}>
            <path d="M10 20 Q160 -5 310 20 L310 40 L10 40 Z" fill="#e9dcb8" stroke="#8b7a55" strokeWidth={3} />
            <path d="M10 112 Q160 135 310 112 L310 92 L10 92 Z" fill="#e9dcb8" stroke="#8b7a55" strokeWidth={3} />
            {Array.from({ length: n }, (_, i) => {
                const x = 28 + (i * 264) / (n - 1);
                return shape === "sharp" ? (
                    <g key={i}>
                        <polygon points={`${x - 14},40 ${x + 14},40 ${x},82`} fill="#fffaf0" stroke="#8b7a55" strokeWidth={2.5} />
                    </g>
                ) : shape === "flat" ? (
                    <g key={i}>
                        <rect x={x - 16} y={40} width={32} height={20} rx={5} fill="#fffaf0" stroke="#8b7a55" strokeWidth={2.5} />
                        <line x1={x - 10} y1={46} x2={x + 10} y2={46} stroke="#8b7a55" strokeWidth={1.5} />
                        <line x1={x - 10} y1={53} x2={x + 10} y2={53} stroke="#8b7a55" strokeWidth={1.5} />
                        <rect x={x - 16} y={72} width={32} height={20} rx={5} fill="#fffaf0" stroke="#8b7a55" strokeWidth={2.5} />
                    </g>
                ) : (
                    <rect key={i} x={x - 4} y={40} width={8} height={36} rx={4} fill="#fffaf0" stroke="#8b7a55" strokeWidth={2} />
                );
            })}
        </svg>
    );
}

function Print({ x, y, toes, size = 1, small = false }: { x: number; y: number; toes: number; size?: number; small?: boolean }) {
    const k = (small ? 0.6 : 1) * size;
    const angles = toes === 2 ? [-14, 14] : toes === 3 ? [-30, 0, 30] : toes === 4 ? [-40, -14, 14, 40] : [-50, -25, 0, 25, 50];
    return (
        <g transform={`translate(${x} ${y}) scale(${k})`}>
            <ellipse cx={0} cy={0} rx={9} ry={8} fill="#7c5a3c" />
            {angles.map((a, i) => {
                const r = (a * Math.PI) / 180;
                return <line key={i} x1={4} y1={0} x2={4 + 20 * Math.cos(r)} y2={20 * Math.sin(r)} stroke="#7c5a3c" strokeWidth={6} strokeLinecap="round" />;
            })}
        </g>
    );
}

function Tracks({ tracks, show }: { tracks: Track[]; show: "toes" | "legs" | "stride" }) {
    if (show === "toes") {
        return (
            <svg viewBox="0 0 200 130" className="mx-auto w-full max-w-xs" role="img" aria-label="A fossil footprint">
                <rect width={200} height={130} rx={14} fill="#d9c7a1" />
                <Print x={70} y={65} toes={tracks[0].toes} size={2.2} />
            </svg>
        );
    }
    if (show === "legs") {
        const t = tracks[0];
        return (
            <svg viewBox="0 0 360 130" className="mx-auto w-full max-w-md" role="img" aria-label={t.lines === 1 ? "A trail of prints in one line" : "A trail with two lines of prints"}>
                <rect width={360} height={130} rx={14} fill="#d9c7a1" />
                {t.lines === 1
                    ? [0, 1, 2, 3].map((i) => <Print key={i} x={40 + i * 80} y={i % 2 ? 56 : 74} toes={t.toes} size={1.2} />)
                    : [0, 1, 2].map((i) => (
                          <g key={i}>
                              <Print x={40 + i * 100} y={32 + (i % 2) * 6} toes={t.toes} size={1.1} />
                              <Print x={64 + i * 100} y={44 + (i % 2) * 6} toes={t.toes} size={1.1} small />
                              <Print x={40 + i * 100} y={92 - (i % 2) * 6} toes={t.toes} size={1.1} />
                              <Print x={64 + i * 100} y={104 - (i % 2) * 6} toes={t.toes} size={1.1} small />
                          </g>
                      ))}
            </svg>
        );
    }
    return (
        <svg viewBox="0 0 360 150" className="mx-auto w-full max-w-md" role="img" aria-label="Three trails with different step lengths">
            <rect width={360} height={150} rx={14} fill="#d9c7a1" />
            {tracks.map((t, row) => {
                const step = t.stride * 34;
                const count = Math.max(2, Math.floor(300 / step));
                return (
                    <g key={row}>
                        <text x={8} y={22 + row * 46} fontSize={16} fontWeight={700} fill="#4a3624">
                            {"ABC"[row]}
                        </text>
                        {Array.from({ length: count + 1 }, (_, i) => (
                            <Print key={i} x={40 + i * step} y={20 + row * 46} toes={t.toes} size={0.7} />
                        ))}
                    </g>
                );
            })}
        </svg>
    );
}

export default function FigureView({ figure }: { figure: Figure }) {
    return figure.type === "teeth" ? <Teeth shape={figure.shape} /> : <Tracks tracks={figure.tracks} show={figure.show} />;
}
