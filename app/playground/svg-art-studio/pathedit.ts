// Logic for the point-and-drag path editor: find the path in the text, list its handles, move one, write the markup back.

import { parsePath, type Seg } from "./geometry";

export type Handle = { seg: number; key: "p" | "c1" | "c2"; x: number; y: number };

const D_RE = /(<path\b[^>]*?\sd\s*=\s*)(["'])([\s\S]*?)\2/i;

/** The d attribute of the first <path> in the text */
export function findPathD(code: string): string | null {
    const m = D_RE.exec(code);
    return m ? m[3] : null;
}

export function replacePathD(code: string, d: string): string {
    return code.replace(D_RE, (_all, pre: string, q: string) => `${pre}${q}${d}${q}`);
}

const f = (n: number) => String(Number(n.toFixed(2)));

export function segsToD(segs: Seg[]): string {
    return segs
        .map((s) => {
            switch (s.t) {
                case "M":
                case "L":
                    return `${s.t}${f(s.x)} ${f(s.y)}`;
                case "Q":
                    return `Q${f(s.x1)} ${f(s.y1)} ${f(s.x)} ${f(s.y)}`;
                case "C":
                    return `C${f(s.x1)} ${f(s.y1)} ${f(s.x2)} ${f(s.y2)} ${f(s.x)} ${f(s.y)}`;
                case "A":
                    return `A${f(s.rx)} ${f(s.ry)} ${f(s.rot)} ${s.large ? 1 : 0} ${s.sweep ? 1 : 0} ${f(s.x)} ${f(s.y)}`;
                default:
                    return "Z";
            }
        })
        .join(" ");
}

export function handlesOf(segs: Seg[]): Handle[] {
    const out: Handle[] = [];
    segs.forEach((s, i) => {
        if (s.t === "Z") return;
        if (s.t === "Q") out.push({ seg: i, key: "c1", x: s.x1, y: s.y1 });
        if (s.t === "C") {
            out.push({ seg: i, key: "c1", x: s.x1, y: s.y1 });
            out.push({ seg: i, key: "c2", x: s.x2, y: s.y2 });
        }
        out.push({ seg: i, key: "p", x: s.x, y: s.y });
    });
    return out;
}

/** The point the pen was at before segment i (for drawing control lines) */
export function anchorBefore(segs: Seg[], i: number): [number, number] | null {
    for (let k = i - 1; k >= 0; k--) {
        const s = segs[k];
        if (s.t !== "Z") return [s.x, s.y];
        // after Z the pen is back at the subpath start
        for (let j = k - 1; j >= 0; j--) if (segs[j].t === "M") return [(segs[j] as { x: number }).x, (segs[j] as { y: number }).y];
    }
    return null;
}

export function moveHandle(segs: Seg[], h: { seg: number; key: Handle["key"] }, x: number, y: number): Seg[] {
    return segs.map((s, i) => {
        if (i !== h.seg || s.t === "Z") return s;
        if (h.key === "p") return { ...s, x, y } as Seg;
        if (h.key === "c1" && (s.t === "Q" || s.t === "C")) return { ...s, x1: x, y1: y } as Seg;
        if (h.key === "c2" && s.t === "C") return { ...s, x2: x, y2: y } as Seg;
        return s;
    });
}

export type AddKind = "L" | "Q" | "C";

/** Adds a segment that goes 3 units to the right of the last point (or back, near the edge). It goes before a final Z. */
export function addSegment(segs: Seg[], kind: AddKind, width: number, height: number): Seg[] {
    const closed = segs.length > 0 && segs[segs.length - 1].t === "Z";
    const body = closed ? segs.slice(0, -1) : segs;
    const last = [...body].reverse().find((s) => s.t !== "Z") as { x: number; y: number } | undefined;
    const lx = last?.x ?? 0, ly = last?.y ?? 0;
    const dx = lx + 3 <= width ? 3 : -3;
    const x = lx + dx, y = Math.max(0, Math.min(height, ly));
    const next: Seg =
        kind === "L"
            ? { t: "L", x, y }
            : kind === "Q"
              ? { t: "Q", x1: lx + dx / 2, y1: Math.max(0, ly - 3), x, y }
              : { t: "C", x1: lx + dx / 3, y1: Math.max(0, ly - 3), x2: lx + (2 * dx) / 3, y2: Math.min(height, ly + 3), x, y };
    return [...body, next, ...(closed ? [{ t: "Z" } as Seg] : [])];
}

export function closePath(segs: Seg[]): Seg[] {
    return segs.length && segs[segs.length - 1].t !== "Z" ? [...segs, { t: "Z" }] : segs;
}

/** Removes the last drawn segment (never the first M) */
export function removeLast(segs: Seg[]): Seg[] {
    return segs.length > 1 ? segs.slice(0, -1) : segs;
}

export const parseD = (d: string) => parsePath(d);
