"use client";

import { CHEATSHEET } from "../../opencv-lab/cheatsheet";
import type { Tile } from "../../opencv-lab/harness";

/** One picture, with a label. Small pictures are not blown up more than 4 times. */
export function ImageTile({ tile, label, tone = "plain" }: { tile: Tile; label: string; tone?: "plain" | "mine" | "target" }) {
    const border = tone === "mine" ? "border-[#38bdf8]" : tone === "target" ? "border-[#4ade80]" : "border-[#334155]";
    return (
        <figure className="min-w-0">
            <figcaption className={`mb-1 text-xs font-semibold ${tone === "mine" ? "text-[#7dd3fc]" : tone === "target" ? "text-[#86efac]" : "text-[#94a3b8]"}`}>
                {label} <span className="font-normal text-[#64748b]">{tile.w}×{tile.h}</span>
            </figcaption>
            {/* eslint-disable-next-line @next/next/no-img-element -- a small generated PNG (data URL), not a file for next/image */}
            <img src={`data:image/png;base64,${tile.png}`} alt={label} width={tile.w} height={tile.h} className={`block h-auto w-full rounded-lg border-2 bg-[#111c33] ${border}`} style={{ imageRendering: "pixelated", maxWidth: tile.w * 4 }} />
        </figure>
    );
}

/** The pictures of a run side by side: the inputs, the player's result and the target */
export function Pictures({ inputs, got, want }: { inputs: Tile[]; got?: Tile | null; want?: Tile | null }) {
    return (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(120px,1fr))] items-start gap-3">
            {inputs.map((t, i) => (
                <ImageTile key={t.name} tile={t} label={inputs.length > 1 || i > 0 ? `Input: ${t.name}` : `Input (${t.name})`} />
            ))}
            {got && <ImageTile tile={got} label="Your result" tone="mine" />}
            {want && <ImageTile tile={want} label="Target" tone="target" />}
        </div>
    );
}

/** The cheat sheet tab */
export function CheatSheet() {
    return (
        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-sm">
            <p className="text-[#94a3b8]">
                Pictures are NumPy arrays. <code className="text-[#fde68a]">cv2</code> and <code className="text-[#fde68a]">np</code> are ready. Colours are BGR. Points are (x, y). Sizes are (width, height).
            </p>
            {CHEATSHEET.map((s) => (
                <section key={s.title}>
                    <h3 className="mb-1 font-bold text-[#93c5fd]">{s.title}</h3>
                    <ul className="space-y-1">
                        {s.rows.map(([code, what]) => (
                            <li key={code} className="rounded-lg border border-[#1e293b] bg-[#111c33] px-2 py-1">
                                <code className="block break-words font-mono text-[12.5px] text-[#e2e8f0]">{code}</code>
                                <span className="text-xs text-[#94a3b8]">{what}</span>
                            </li>
                        ))}
                    </ul>
                </section>
            ))}
        </div>
    );
}
