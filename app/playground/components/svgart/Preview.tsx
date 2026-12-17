"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { dataUrl, withSize } from "../../svg-art-studio/library";
import { sanitizeSvg } from "../../svg-art-studio/sanitize";
import { MAX_EXPORT_PIXELS, copyText, download, downloadText, svgToCanvas, svgToPng } from "./browser";

type Bg = "checker" | "light" | "dark";

const BG_STYLE: Record<Bg, React.CSSProperties> = {
    checker: { backgroundColor: "#f8fafc", backgroundImage: "conic-gradient(#cbd5e1 25%, transparent 0 50%, #cbd5e1 0 75%, transparent 0)", backgroundSize: "16px 16px" },
    light: { backgroundColor: "#ffffff" },
    dark: { backgroundColor: "#1e293b" },
};

/** Live preview at 1x and as zoomed real pixels, on a checkerboard, light or dark background. Plus copy, download and PNG. */
export default function Preview({ code, name }: { code: string; name: string }) {
    const clean = useMemo(() => sanitizeSvg(code), [code]);
    const [bg, setBg] = useState<Bg>("checker");
    const [scale, setScale] = useState(4);
    const [note, setNote] = useState("");
    const canvas = useRef<HTMLCanvasElement>(null);
    const svg = clean.ok ? clean.svg : "";
    const size = useMemo(() => {
        if (!clean.ok) return null;
        const vb = clean.root.attrs.viewBox?.split(/[\s,]+/).map(Number);
        return vb && vb.length === 4 && vb[2] > 0 && vb[3] > 0 ? { w: vb[2], h: vb[3] } : null;
    }, [clean]);
    const zoom = size ? (size.w <= 96 ? 4 : size.w <= 200 ? 2 : 1) : 4;

    // the real pixels, drawn at 1x and then shown bigger without smoothing
    useEffect(() => {
        if (!svg || !size) return;
        let live = true;
        void svgToCanvas(svg, 1).then((c) => {
            const el = canvas.current;
            if (!live || !el || !c) return;
            el.width = c.width;
            el.height = c.height;
            el.getContext("2d")?.drawImage(c, 0, 0);
        });
        return () => {
            live = false;
        };
    }, [svg, size]);

    const say = (t: string) => {
        setNote(t);
        setTimeout(() => setNote(""), 2500);
    };

    return (
        <section aria-label="Preview" className="flex min-h-0 flex-1 flex-col gap-2 rounded-3xl border-4 border-[#1e293b] bg-[#0f172a] p-3 text-[#e2e8f0]">
            <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-[#93c5fd]">👁 Preview</span>
                {(["checker", "light", "dark"] as const).map((b) => (
                    <button key={b} type="button" onClick={() => setBg(b)} aria-pressed={bg === b} className={`rounded-full px-2 py-0.5 font-semibold ${bg === b ? "bg-[#334155] text-white" : "text-[#94a3b8] hover:text-white"}`}>
                        {b === "checker" ? "▦ checker" : b === "light" ? "◻ light" : "◼ dark"}
                    </button>
                ))}
                {size && (
                    <span className="ml-auto text-[#64748b]">
                        {size.w}×{size.h} units
                    </span>
                )}
            </div>
            {!clean.ok && <p className="rounded-xl bg-[#450a0a] p-3 text-sm text-[#fecaca]">❌ {clean.error}</p>}
            {clean.ok && clean.warnings.length > 0 && <p className="text-xs text-[#fde68a]">⚠ {clean.warnings.join(" ")}</p>}
            {clean.ok && (
                <div className="grid min-h-0 flex-1 gap-2 overflow-auto sm:grid-cols-2">
                    <figure className="flex flex-col items-center gap-1">
                        <figcaption className="text-xs text-[#94a3b8]">1× (real size)</figcaption>
                        <div className="max-w-full overflow-auto rounded-lg border border-[#334155] p-2" style={BG_STYLE[bg]}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={dataUrl(withSize(svg, 1))} alt="Your drawing at real size" style={size ? { width: size.w, height: size.h, maxWidth: "none" } : undefined} />
                        </div>
                    </figure>
                    <figure className="flex flex-col items-center gap-1">
                        <figcaption className="text-xs text-[#94a3b8]">{zoom}× pixels (zoomed, no smoothing)</figcaption>
                        <div className="max-w-full overflow-auto rounded-lg border border-[#334155] p-2" style={BG_STYLE[bg]}>
                            <canvas ref={canvas} aria-label="Your drawing, zoomed" style={size ? { width: size.w * zoom, height: size.h * zoom, imageRendering: "pixelated", maxWidth: "none" } : undefined} />
                        </div>
                    </figure>
                </div>
            )}
            <div className="flex flex-wrap items-center gap-2 border-t border-[#1e293b] pt-2 text-xs">
                <button
                    type="button"
                    disabled={!clean.ok}
                    onClick={async () => say((await copyText(withSize(svg, 1))) ? "📋 Copied the SVG." : "Could not copy. Select the code and copy it by hand.")}
                    className="rounded-full border border-[#334155] px-3 py-1 hover:bg-[#1e293b] disabled:opacity-40"
                >
                    📋 Copy SVG
                </button>
                <button type="button" disabled={!clean.ok} onClick={() => downloadText(`${name}.svg`, withSize(svg, 1))} className="rounded-full border border-[#334155] px-3 py-1 hover:bg-[#1e293b] disabled:opacity-40">
                    ⬇ .svg
                </button>
                <label className="flex items-center gap-1">
                    PNG at
                    <select value={scale} onChange={(e) => setScale(Number(e.target.value))} className="rounded bg-[#1e293b] px-1 py-0.5">
                        {[1, 2, 4, 8, 16].map((s) => (
                            <option key={s} value={s}>
                                {s}×
                            </option>
                        ))}
                    </select>
                </label>
                <button
                    type="button"
                    disabled={!clean.ok}
                    onClick={async () => {
                        const b = await svgToPng(svg, scale);
                        if (!b) return say(`Too big. A PNG can be at most ${MAX_EXPORT_PIXELS} pixels on a side.`);
                        download(`${name}@${scale}x.png`, b);
                    }}
                    className="rounded-full border border-[#334155] px-3 py-1 hover:bg-[#1e293b] disabled:opacity-40"
                >
                    🖼 .png
                </button>
                <span aria-live="polite" className="text-[#86efac]">
                    {note}
                </span>
            </div>
        </section>
    );
}
