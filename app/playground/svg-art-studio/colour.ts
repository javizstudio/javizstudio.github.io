// Colour helpers: parsing, WCAG luminance and contrast. Pure TypeScript.

export type Rgba = { r: number; g: number; b: number; a: number };

const NAMED: Record<string, string> = {
    black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff", yellow: "#ffff00", orange: "#ffa500",
    purple: "#800080", gray: "#808080", grey: "#808080", brown: "#a52a2a", pink: "#ffc0cb", gold: "#ffd700", cyan: "#00ffff",
    magenta: "#ff00ff", lime: "#00ff00", navy: "#000080", teal: "#008080", silver: "#c0c0c0", maroon: "#800000", olive: "#808000",
    skyblue: "#87ceeb", crimson: "#dc143c", tomato: "#ff6347", coral: "#ff7f50", salmon: "#fa8072", khaki: "#f0e68c", ivory: "#fffff0",
    beige: "#f5f5dc", tan: "#d2b48c", chocolate: "#d2691e", sienna: "#a0522d", darkgreen: "#006400", darkblue: "#00008b",
    darkred: "#8b0000", lightblue: "#add8e6", lightgreen: "#90ee90", lightgray: "#d3d3d3", lightgrey: "#d3d3d3", darkgray: "#a9a9a9",
    darkgrey: "#a9a9a9", violet: "#ee82ee", indigo: "#4b0082", turquoise: "#40e0d0", orchid: "#da70d6", plum: "#dda0dd",
};

export function parseColor(input: string): Rgba | null {
    const s = input.trim().toLowerCase();
    if (s === "none") return null;
    if (s === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
    const named = NAMED[s];
    if (named) return parseColor(named);
    let m = /^#([0-9a-f]{3,4})$/.exec(s);
    if (m) {
        const h = m[1];
        const v = (i: number) => parseInt(h[i] + h[i], 16);
        return { r: v(0), g: v(1), b: v(2), a: h.length === 4 ? v(3) / 255 : 1 };
    }
    m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(s);
    if (m) {
        const h = m[1];
        return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
    }
    m = /^rgba?\(\s*([^)]*)\)$/.exec(s);
    if (m) {
        const p = m[1].split(/[\s,/]+/).filter(Boolean);
        if (p.length < 3) return null;
        const ch = (t: string) => (t.endsWith("%") ? (parseFloat(t) * 255) / 100 : parseFloat(t));
        const r = ch(p[0]), g = ch(p[1]), b = ch(p[2]);
        const a = p[3] === undefined ? 1 : p[3].endsWith("%") ? parseFloat(p[3]) / 100 : parseFloat(p[3]);
        if ([r, g, b, a].some((n) => Number.isNaN(n))) return null;
        const c = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
        return { r: c(r), g: c(g), b: c(b), a: Math.max(0, Math.min(1, a)) };
    }
    m = /^hsla?\(\s*([^)]*)\)$/.exec(s);
    if (m) {
        const p = m[1].split(/[\s,/]+/).filter(Boolean);
        if (p.length < 3) return null;
        const h = ((parseFloat(p[0]) % 360) + 360) % 360;
        const sat = parseFloat(p[1]) / 100;
        const l = parseFloat(p[2]) / 100;
        const a = p[3] === undefined ? 1 : parseFloat(p[3]);
        if ([h, sat, l, a].some((n) => Number.isNaN(n))) return null;
        const f = (n: number) => {
            const k = (n + h / 30) % 12;
            return l - sat * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
        };
        return { r: Math.round(f(0) * 255), g: Math.round(f(8) * 255), b: Math.round(f(4) * 255), a };
    }
    return null;
}

const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** WCAG relative luminance, 0 (black) to 1 (white) */
export const luminance = (c: { r: number; g: number; b: number }) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);

/** WCAG contrast ratio, 1 to 21 */
export function contrast(a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }) {
    const la = luminance(a), lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Simple brightness 0..255 (Rec. 601), good enough for "lighter than" checks */
export const brightness = (c: { r: number; g: number; b: number }) => 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;

export const hex = (c: { r: number; g: number; b: number }) => "#" + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

/** Hue in degrees 0..360 and saturation 0..1 */
export function hueSat(c: { r: number; g: number; b: number }) {
    const r = c.r / 255, g = c.g / 255, b = c.b / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    if (d === 0) return { h: 0, s: 0 };
    let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
    return { h, s: d / (mx === 0 ? 1 : mx) };
}

export const dist = (a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
