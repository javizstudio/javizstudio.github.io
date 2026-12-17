"use client";

import { useEffect, useRef } from "react";
import { PH, PW } from "../../sketch-academy/paper";
import type { Guide } from "../../sketch-academy/refs";
import { drawGuides, drawValues } from "./canvas-draw";

/** The reference picture next to the drawing area: a grey picture made by code, with line guides on top. */
export default function ReferencePanel({ values, guides, label }: { values?: Float32Array; guides: Guide[]; label: string }) {
    const ref = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        const ctx = ref.current?.getContext("2d");
        if (!ctx) return;
        if (values) drawValues(ctx, values, PW, PH);
        else {
            ctx.fillStyle = "#fbf8f1";
            ctx.fillRect(0, 0, PW, PH);
        }
        drawGuides(ctx, guides, { color: "#334155", width: 2 });
    }, [values, guides]);
    return (
        <div className="overflow-hidden rounded-2xl border-4 border-[#1e293b] bg-white">
            <canvas ref={ref} width={PW} height={PH} role="img" aria-label={label} className="block h-auto w-full" />
        </div>
    );
}
