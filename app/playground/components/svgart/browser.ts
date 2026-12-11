// Browser-only helpers: download, copy, and drawing an SVG into a canvas. Only call these from event handlers or effects.

import { dataUrl, withSize } from "../../svg-art-studio/library";

export const MAX_EXPORT_PIXELS = 4096;

/** Draws the SVG at `scale` pixels per unit into a canvas. Resolves with null if the picture cannot be drawn. */
export function svgToCanvas(svg: string, scale: number): Promise<HTMLCanvasElement | null> {
    return new Promise((resolve) => {
        const sized = withSize(svg, scale);
        const img = new Image();
        img.onload = () => {
            const w = Math.round(img.naturalWidth), h = Math.round(img.naturalHeight);
            if (!w || !h || w > MAX_EXPORT_PIXELS || h > MAX_EXPORT_PIXELS) return resolve(null);
            const c = document.createElement("canvas");
            c.width = w;
            c.height = h;
            c.getContext("2d")?.drawImage(img, 0, 0, w, h);
            resolve(c);
        };
        img.onerror = () => resolve(null);
        img.src = dataUrl(sized);
    });
}

export async function svgToPng(svg: string, scale: number): Promise<Blob | null> {
    const c = await svgToCanvas(svg, scale);
    if (!c) return null;
    return new Promise((resolve) => c.toBlob((b) => resolve(b), "image/png"));
}

export function download(name: string, blob: Blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const downloadText = (name: string, text: string, type = "image/svg+xml") => download(name, new Blob([text], { type }));

export async function copyText(text: string): Promise<boolean> {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        return false;
    }
}
