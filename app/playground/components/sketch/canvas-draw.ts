// Sketch Academy: drawing guides and pictures onto a 2D canvas. Browser only.

import { rad } from "../../sketch-academy/geom";
import type { Guide } from "../../sketch-academy/refs";

export type GuideStyle = { color: string; width?: number; labels?: boolean };

export function drawGuides(ctx: CanvasRenderingContext2D, guides: Guide[], style: GuideStyle) {
    ctx.save();
    ctx.strokeStyle = style.color;
    ctx.fillStyle = style.color;
    ctx.lineWidth = style.width ?? 1.4;
    ctx.font = "13px system-ui, sans-serif";
    ctx.lineCap = "round";
    for (const g of guides) {
        ctx.setLineDash([]);
        switch (g.k) {
            case "dot":
                ctx.beginPath();
                ctx.arc(g.p[0], g.p[1], 4.5, 0, Math.PI * 2);
                ctx.fill();
                if (g.label && style.labels !== false) ctx.fillText(g.label, g.p[0] + 8, g.p[1] - 8);
                break;
            case "line":
                if (g.dashed) ctx.setLineDash([6, 5]);
                ctx.beginPath();
                ctx.moveTo(g.a[0], g.a[1]);
                ctx.lineTo(g.b[0], g.b[1]);
                ctx.stroke();
                break;
            case "poly":
                ctx.beginPath();
                g.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
                if (g.closed) ctx.closePath();
                ctx.stroke();
                break;
            case "rect":
                ctx.strokeRect(g.x, g.y, g.w, g.h);
                if (g.label && style.labels !== false) ctx.fillText(g.label, g.x + 4, g.y - 5);
                break;
            case "ellipse":
                ctx.beginPath();
                ctx.ellipse(g.c[0], g.c[1], Math.max(0.5, g.rx), Math.max(0.5, g.ry), rad(g.rot ?? 0), 0, Math.PI * 2);
                ctx.stroke();
                break;
            case "text":
                if (style.labels !== false) ctx.fillText(g.text, g.p[0], g.p[1]);
                break;
        }
    }
    ctx.restore();
}

/** Grey values (1 = white) to canvas pixels */
export function drawValues(ctx: CanvasRenderingContext2D, values: ArrayLike<number>, w: number, h: number) {
    const img = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
        const g = Math.max(0, Math.min(255, Math.round(values[i] * 255)));
        img.data[i * 4] = g * 0.98 + 5;
        img.data[i * 4 + 1] = g * 0.98 + 4;
        img.data[i * 4 + 2] = g * 0.94 + 2;
        img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
}
