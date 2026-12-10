"use client";

import { svgDataUrl } from "../../game-engine-lab/assets";
import { parseSvg } from "../../game-engine-lab/svgcheck";

/** A big preview of the SVG, and the same picture at its real size in the game. */
export default function SvgStage({ svg }: { svg: string }) {
    const p = parseSvg(svg);
    if (!p.ok) {
        return (
            <div className="rounded-2xl border-4 border-[#1e293b] bg-[#0f172a] p-4 text-sm text-[#fca5a5]" aria-live="polite">
                ❌ I cannot draw this yet: {p.error}
            </div>
        );
    }
    const url = svgDataUrl(svg);
    const checker = "bg-[linear-gradient(45deg,#e2e8f0_25%,transparent_25%,transparent_75%,#e2e8f0_75%),linear-gradient(45deg,#e2e8f0_25%,#fff_25%,#fff_75%,#e2e8f0_75%)] bg-[length:16px_16px] bg-[position:0_0,8px_8px]";
    return (
        <div className="rounded-2xl border-4 border-[#1e293b] bg-[#0f172a] p-4">
            <div className="flex flex-wrap items-center justify-center gap-6">
                <div>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt="Your drawing, enlarged" className={`h-48 w-auto max-w-full rounded-xl border-2 border-[#334155] ${checker}`} style={{ imageRendering: "auto" }} />
                    <p className="mt-1 text-center text-xs text-[#94a3b8]">Enlarged</p>
                </div>
                <div>
                    <div className="flex items-center justify-center rounded-xl border-2 border-[#334155] bg-[#38bdf8] p-4">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={url} alt="Your drawing at game size" />
                    </div>
                    <p className="mt-1 text-center text-xs text-[#94a3b8]">Real size, on a sky</p>
                </div>
            </div>
        </div>
    );
}
