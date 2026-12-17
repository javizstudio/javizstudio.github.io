// Flags drawn from a small spec: stripes, crosses, circles, stars and a few polygons, on a 60 x 40 grid.
// Flags with crests or fine detail are SIMPLIFIED (marked `exact: false`). The colours are the official ones, close enough for a game.
// The same spec feeds the picture (flagSvg) and the tests.

export type Layer =
    | { t: "r"; x: number; y: number; w: number; h: number; f: string }
    | { t: "c"; x: number; y: number; r: number; f: string; s?: string; sw?: number }
    | { t: "p"; pts: [number, number][]; f: string; s?: string; sw?: number }
    | { t: "l"; x1: number; y1: number; x2: number; y2: number; w: number; s: string }
    | { t: "d"; d: string; f: string; s?: string; sw?: number }
    | { t: "g"; tf: string; layers: Layer[] };

export type FlagSpec = { layers: Layer[]; exact: boolean };
export const FLAG_W = 60;
export const FLAG_H = 40;

const rect = (x: number, y: number, w: number, h: number, f: string): Layer => ({ t: "r", x, y, w, h, f });
const circ = (x: number, y: number, r: number, f: string, s?: string, sw?: number): Layer => ({ t: "c", x, y, r, f, s, sw });
const poly = (pts: [number, number][], f: string, s?: string, sw?: number): Layer => ({ t: "p", pts, f, s, sw });
const line = (x1: number, y1: number, x2: number, y2: number, w: number, s: string): Layer => ({ t: "l", x1, y1, x2, y2, w, s });
const path = (d: string, f: string, s?: string, sw?: number): Layer => ({ t: "d", d, f, s, sw });

/** Five-pointed star */
function star(cx: number, cy: number, r: number, f: string, s?: string, sw?: number): Layer {
    const pts: [number, number][] = [];
    for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 === 0 ? r : r * 0.382;
        pts.push([Math.round((cx + rr * Math.cos(a)) * 100) / 100, Math.round((cy + rr * Math.sin(a)) * 100) / 100]);
    }
    return poly(pts, f, s, sw);
}
/** The five straight lines of a pentagram (used by Morocco) */
function pentagram(cx: number, cy: number, r: number, s: string, sw: number): Layer {
    const p = (k: number): [number, number] => {
        const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
        return [Math.round((cx + r * Math.cos(a)) * 100) / 100, Math.round((cy + r * Math.sin(a)) * 100) / 100];
    };
    return poly([p(0), p(2), p(4), p(1), p(3)], "none", s, sw);
}
/** A crescent: the part of the big circle that the shifted small circle does not cover. Opens to the right. */
function crescent(cx: number, cy: number, R: number, r: number, d: number, f: string): Layer {
    const a = (d * d + R * R - r * r) / (2 * d);
    const h = Math.sqrt(R * R - a * a);
    const x = Math.round((cx + a) * 100) / 100;
    const y1 = Math.round((cy - h) * 100) / 100;
    const y2 = Math.round((cy + h) * 100) / 100;
    return path(`M${x} ${y1}A${R} ${R} 0 1 0 ${x} ${y2}A${r} ${r} 0 1 1 ${x} ${y1}Z`, f);
}
/** Bands side by side. `weights` are the relative sizes. */
function bands(dir: "h" | "v", colors: string[], weights?: number[]): Layer[] {
    const w = weights ?? colors.map(() => 1);
    const total = w.reduce((a, b) => a + b, 0);
    const size = dir === "h" ? FLAG_H : FLAG_W;
    let at = 0;
    return colors.map((f, i) => {
        const len = (w[i] / total) * size;
        const l = dir === "h" ? rect(0, at, FLAG_W, len, f) : rect(at, 0, len, FLAG_H, f);
        at += len;
        return l;
    });
}
const round2 = (n: number) => Math.round(n * 100) / 100;

const WHITE = "#ffffff";
const BLACK = "#111111";

function unionJack(): Layer[] {
    return [
        rect(0, 0, 60, 40, "#012169"),
        line(0, 0, 60, 40, 8, WHITE),
        line(60, 0, 0, 40, 8, WHITE),
        line(0, 0, 60, 40, 2.6, "#c8102e"),
        line(60, 0, 0, 40, 2.6, "#c8102e"),
        rect(0, 15, 60, 10, WHITE),
        rect(25, 0, 10, 40, WHITE),
        rect(0, 17, 60, 6, "#c8102e"),
        rect(27, 0, 6, 40, "#c8102e"),
    ];
}
const jackCanton = (): Layer => ({ t: "g", tf: "scale(0.5)", layers: unionJack() });

function nordic(field: string, cross: string, inner?: string): Layer[] {
    const out = [rect(0, 0, 60, 40, field), rect(16, 0, inner ? 8 : 6, 40, cross), rect(0, inner ? 16 : 17, 60, inner ? 8 : 6, cross)];
    if (inner) out.push(rect(18, 0, 4, 40, inner), rect(0, 18, 60, 4, inner));
    return out;
}

function stripes9(): Layer[] {
    const out: Layer[] = [rect(0, 0, 60, 40, WHITE)];
    for (let i = 0; i < 9; i += 2) out.push(rect(0, round2((i * 40) / 9), 60, round2(40 / 9), "#0d5eaf"));
    out.push(rect(0, 0, round2((5 * 40) / 9), round2((5 * 40) / 9), "#0d5eaf"));
    const m = round2((5 * 40) / 18);
    out.push(rect(0, round2(m - 2), m * 2, 4, WHITE), rect(round2(m - 2), 0, 4, m * 2, WHITE));
    return out;
}

function usaStars(): Layer[] {
    const out: Layer[] = [];
    for (let row = 0; row < 4; row++) for (let col = 0; col < 5; col++) out.push(circ(2.6 + col * 4.9 + (row % 2) * 2.4, 2.6 + row * 4.6, 1.15, WHITE));
    return out;
}

function stripes13(): Layer[] {
    const out: Layer[] = [rect(0, 0, 60, 40, WHITE)];
    for (let i = 0; i < 13; i += 2) out.push(rect(0, round2((i * 40) / 13), 60, round2(40 / 13), "#b22234"));
    out.push(rect(0, 0, 26, round2((7 * 40) / 13), "#3c3b6e"), ...usaStars());
    return out;
}

function qatarTeeth(): Layer {
    const pts: [number, number][] = [[0, 0]];
    for (let i = 0; i <= 9; i++) pts.push([i % 2 === 0 ? 14 : 20, round2((i * 40) / 9)]);
    pts.push([0, 40]);
    return poly(pts, WHITE);
}

const maple: [number, number][] = [[30, 6], [32, 11], [35, 9.5], [34, 16], [38, 15], [37, 18], [40, 20], [35, 23.5], [36, 26], [31, 25], [31, 31], [29, 31], [29, 25], [24, 26], [25, 23.5], [20, 20], [23, 18], [22, 15], [26, 16], [25, 9.5], [28, 11]];

const ex = (layers: Layer[]): FlagSpec => ({ layers, exact: true });
const sim = (layers: Layer[]): FlagSpec => ({ layers, exact: false });

export const FLAGS: Record<string, FlagSpec> = {
    GB: sim(unionJack()),
    FR: ex(bands("v", ["#0055a4", WHITE, "#ef4135"])),
    DE: ex(bands("h", [BLACK, "#dd0000", "#ffce00"])),
    IT: ex(bands("v", ["#009246", WHITE, "#ce2b37"])),
    ES: sim([...bands("h", ["#aa151b", "#f1bf00", "#aa151b"], [1, 2, 1]), rect(14, 15, 6, 10, "#aa151b")]),
    PT: sim([...bands("v", ["#006600", "#ff0000"], [2, 3]), circ(24, 20, 6, "#ffcc00"), circ(24, 20, 3.4, "#ff0000", WHITE, 0.8)]),
    NL: ex(bands("h", ["#ae1c28", WHITE, "#21468b"])),
    GR: ex(stripes9()),
    SE: ex(nordic("#006aa7", "#fecc00")),
    NO: ex(nordic("#ba0c2f", WHITE, "#00205b")),
    PL: ex(bands("h", [WHITE, "#dc143c"])),
    IE: ex(bands("v", ["#169b62", WHITE, "#ff883e"])),
    CH: sim([rect(0, 0, 60, 40, "#da291c"), rect(25, 8, 10, 24, WHITE), rect(18, 15, 24, 10, WHITE)]),
    RU: ex(bands("h", [WHITE, "#0039a6", "#d52b1e"])),
    IS: ex(nordic("#02529c", WHITE, "#dc1e35")),
    UA: ex(bands("h", ["#0057b7", "#ffd700"])),
    CN: sim([rect(0, 0, 60, 40, "#de2910"), star(10, 10, 6, "#ffde00"), star(20, 4, 2, "#ffde00"), star(24, 8.5, 2, "#ffde00"), star(24, 14.5, 2, "#ffde00"), star(20, 19, 2, "#ffde00")]),
    JP: ex([rect(0, 0, 60, 40, WHITE), circ(30, 20, 12, "#bc002d")]),
    IN: sim([...bands("h", ["#ff9933", WHITE, "#138808"]), circ(30, 20, 5, "none", "#000080", 0.8), line(30, 15, 30, 25, 0.5, "#000080"), line(25, 20, 35, 20, 0.5, "#000080"), line(26.5, 16.5, 33.5, 23.5, 0.5, "#000080"), line(33.5, 16.5, 26.5, 23.5, 0.5, "#000080")]),
    KR: sim([rect(0, 0, 60, 40, WHITE), path("M20 20A10 10 0 0 1 40 20Z", "#cd2e3a"), path("M20 20A10 10 0 0 0 40 20Z", "#0047a0"), line(6, 6, 11, 10, 2, BLACK), line(54, 6, 49, 10, 2, BLACK), line(6, 34, 11, 30, 2, BLACK), line(54, 34, 49, 30, 2, BLACK)]),
    TH: ex(bands("h", ["#a51931", WHITE, "#2d2a4a", WHITE, "#a51931"], [1, 1, 2, 1, 1])),
    VN: ex([rect(0, 0, 60, 40, "#da251d"), star(30, 21, 11, "#ffff00")]),
    ID: ex(bands("h", ["#ce1126", WHITE])),
    PH: sim([rect(0, 0, 60, 20, "#0038a8"), rect(0, 20, 60, 20, "#ce1126"), poly([[0, 0], [0, 40], [34.6, 20]], WHITE), circ(10, 20, 4, "#fcd116"), star(3, 5, 2, "#fcd116"), star(3, 35, 2, "#fcd116"), star(26, 20, 2, "#fcd116")]),
    SA: sim([rect(0, 0, 60, 40, "#006c35"), rect(14, 10, 32, 4, WHITE), rect(14, 17, 32, 2, WHITE), rect(14, 27, 32, 2, WHITE), rect(20, 24, 22, 1.4, WHITE)]),
    TR: sim([rect(0, 0, 60, 40, "#e30a17"), crescent(23, 20, 10, 8, 3.5, WHITE), star(34, 20, 4, WHITE)]),
    MN: sim([...bands("v", ["#c4272f", "#015197", "#c4272f"]), circ(10, 12, 2.2, "#f9cf02"), rect(7, 16, 6, 2, "#f9cf02"), rect(8, 20, 4, 10, "#f9cf02")]),
    NP: sim([rect(0, 0, 60, 40, WHITE), poly([[8, 2], [46, 19], [26, 19], [46, 38], [8, 38]], "#dc143c", "#003893", 2.4), circ(17, 11, 2.4, WHITE), circ(17, 29, 3.4, WHITE)]),
    KZ: sim([rect(0, 0, 60, 40, "#00afca"), circ(34, 17, 6, "#fec50c"), rect(22, 28, 24, 2.4, "#fec50c"), rect(4, 3, 4, 34, "#fec50c")]),
    QA: sim([rect(0, 0, 60, 40, "#8a1538"), qatarTeeth()]),
    EG: sim([...bands("h", ["#ce1126", WHITE, BLACK]), circ(30, 20, 3.2, "#c09300")]),
    NG: ex(bands("v", ["#008751", WHITE, "#008751"])),
    KE: sim([rect(0, 0, 60, 11, BLACK), rect(0, 11, 60, 2, WHITE), rect(0, 13, 60, 14, "#bb0000"), rect(0, 27, 60, 2, WHITE), rect(0, 29, 60, 11, "#006600"), path("M25 20a5 9.5 0 1 0 10 0a5 9.5 0 1 0 -10 0Z", "#bb0000", WHITE, 1), line(30, 8, 30, 32, 1.2, BLACK)]),
    ZA: sim([rect(0, 0, 60, 20, "#de3831"), rect(0, 20, 60, 20, "#002395"), line(0, 2, 24, 20, 9, WHITE), line(0, 38, 24, 20, 9, WHITE), line(24, 20, 60, 20, 9, WHITE), line(0, 2, 24, 20, 5.5, "#007a4d"), line(0, 38, 24, 20, 5.5, "#007a4d"), line(24, 20, 60, 20, 5.5, "#007a4d"), poly([[0, 6], [0, 34], [16, 20]], BLACK, "#ffb612", 1.6)]),
    ET: sim([...bands("h", ["#078930", "#fcdd09", "#da121a"]), circ(30, 20, 8, "#0f47af"), star(30, 20, 6, "#fcdd09")]),
    MA: sim([rect(0, 0, 60, 40, "#c1272d"), pentagram(30, 21, 9, "#006233", 1.4)]),
    GH: ex([...bands("h", ["#ce1126", "#fcd116", "#006b3f"]), star(30, 20.5, 7, BLACK)]),
    TZ: ex([poly([[0, 0], [60, 0], [0, 40]], "#1eb53a"), poly([[60, 0], [60, 40], [0, 40]], "#00a3dd"), line(-2, 42, 62, -2, 13, "#fcd116"), line(-2, 42, 62, -2, 9, BLACK)]),
    DZ: sim([...bands("v", ["#006233", WHITE]), crescent(27, 20, 10, 8, 3.2, "#d21034"), star(33, 20, 4, "#d21034")]),
    MG: ex([rect(0, 0, 60, 40, WHITE), rect(20, 0, 40, 20, "#fc3d32"), rect(20, 20, 40, 20, "#007e3a")]),
    SN: ex([...bands("v", ["#00853f", "#fdef42", "#e31b23"]), star(30, 21, 6, "#00853f")]),
    UG: sim([...bands("h", [BLACK, "#fcdc04", "#d90000", BLACK, "#fcdc04", "#d90000"]), circ(30, 20, 7, WHITE), circ(30, 20, 3.4, "#555555")]),
    US: sim(stripes13()),
    CA: sim([...bands("v", ["#d52b1e", WHITE, "#d52b1e"], [1, 2, 1]), poly(maple, "#d52b1e")]),
    MX: sim([...bands("v", ["#006847", WHITE, "#ce1126"]), circ(30, 20, 5, "#a97c50")]),
    CU: ex([...bands("h", ["#002a8f", WHITE, "#002a8f", WHITE, "#002a8f"]), poly([[0, 0], [0, 40], [34.6, 20]], "#cf142b"), star(11, 20.5, 6.5, WHITE)]),
    JM: ex([rect(0, 0, 60, 40, "#009b3a"), poly([[0, 0], [0, 40], [26, 20]], BLACK), poly([[60, 0], [60, 40], [34, 20]], BLACK), line(0, 0, 60, 40, 6.5, "#fed100"), line(60, 0, 0, 40, 6.5, "#fed100")]),
    CR: ex(bands("h", ["#002b7f", WHITE, "#ce1126", WHITE, "#002b7f"], [1, 1, 2, 1, 1])),
    PA: sim([rect(0, 0, 60, 40, WHITE), rect(30, 0, 30, 20, "#d21034"), rect(0, 20, 30, 20, "#005293"), star(15, 10.5, 5.5, "#005293"), star(45, 30.5, 5.5, "#d21034")]),
    BR: sim([rect(0, 0, 60, 40, "#009c3b"), poly([[30, 3], [56, 20], [30, 37], [4, 20]], "#ffdf00"), circ(30, 20, 9, "#002776"), path("M21.5 18.5Q30 14.5 38.5 21", "none", WHITE, 1.6)]),
    AR: sim([...bands("h", ["#74acdf", WHITE, "#74acdf"]), circ(30, 20, 3.6, "#f6b40e")]),
    CL: ex([rect(0, 0, 60, 20, WHITE), rect(0, 20, 60, 20, "#d52b1e"), rect(0, 0, 20, 20, "#0039a6"), star(10, 10.5, 6, WHITE)]),
    PE: ex(bands("v", ["#d91023", WHITE, "#d91023"])),
    CO: ex(bands("h", ["#fcd116", "#003893", "#ce1126"], [2, 1, 1])),
    VE: sim([...bands("h", ["#ffcc00", "#00247d", "#cf142b"]), ...Array.from({ length: 8 }, (_, i) => star(round2(30 + 12 * Math.cos(((25 + i * (130 / 7)) * Math.PI) / 180)), round2(31 - 12 * Math.sin(((25 + i * (130 / 7)) * Math.PI) / 180)), 1.5, WHITE))]),
    EC: sim([...bands("h", ["#ffdd00", "#034ea2", "#ed1c24"], [2, 1, 1]), circ(30, 20, 4.5, "#a97c50")]),
    AU: sim([rect(0, 0, 60, 40, "#012169"), jackCanton(), star(15, 30, 5.5, WHITE), star(44, 8, 2.2, WHITE), star(52, 17, 2.2, WHITE), star(44, 33, 2.2, WHITE), star(37, 19, 2.2, WHITE), star(46, 22, 1.4, WHITE)]),
    NZ: sim([rect(0, 0, 60, 40, "#012169"), jackCanton(), star(45, 9, 3, "#cc142b", WHITE, 0.6), star(38, 19, 3, "#cc142b", WHITE, 0.6), star(52, 17, 3, "#cc142b", WHITE, 0.6), star(45, 31, 3, "#cc142b", WHITE, 0.6)]),
    FJ: sim([rect(0, 0, 60, 40, "#68bfe5"), jackCanton(), rect(38, 10, 14, 18, WHITE), rect(38, 10, 14, 6, "#ce1126"), path("M38 16V24Q45 32 52 24V16Z", "none", "#999999", 0.6)]),
    PG: sim([poly([[0, 0], [60, 0], [60, 40]], "#ce1126"), poly([[0, 0], [0, 40], [60, 40]], BLACK), circ(46, 13, 4, "#fcd116"), star(12, 23, 2.4, WHITE), star(19, 29, 2.4, WHITE), star(8, 31, 2.4, WHITE), star(14, 35, 2.4, WHITE), star(24, 36, 1.6, WHITE)]),
};

// ---------- drawing ----------
const attr = (f: string, s?: string, sw?: number) => ` fill="${f}"${s ? ` stroke="${s}" stroke-width="${sw ?? 1}"` : ""}`;
function layerSvg(l: Layer): string {
    switch (l.t) {
        case "r":
            return `<rect x="${l.x}" y="${l.y}" width="${l.w}" height="${l.h}" fill="${l.f}"/>`;
        case "c":
            return `<circle cx="${l.x}" cy="${l.y}" r="${l.r}"${attr(l.f, l.s, l.sw)}/>`;
        case "p":
            return `<polygon points="${l.pts.map((p) => p.join(",")).join(" ")}"${attr(l.f, l.s, l.sw)} stroke-linejoin="round"/>`;
        case "l":
            return `<line x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}" stroke="${l.s}" stroke-width="${l.w}"/>`;
        case "d":
            return `<path d="${l.d}"${attr(l.f, l.s, l.sw)}/>`;
        case "g":
            return `<g transform="${l.tf}">${l.layers.map(layerSvg).join("")}</g>`;
    }
}
/** The inside of the <svg> for a flag (viewBox "0 0 60 40") */
export const flagSvgInner = (spec: FlagSpec) => spec.layers.map(layerSvg).join("");
export const flagSvg = (spec: FlagSpec) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${FLAG_W} ${FLAG_H}" width="${FLAG_W * 5}" height="${FLAG_H * 5}">${flagSvgInner(spec)}</svg>`;

// ---------- build-a-flag ----------
export const PALETTE: { name: string; hex: string }[] = [
    { name: "red", hex: "#d52b1e" },
    { name: "white", hex: "#ffffff" },
    { name: "blue", hex: "#0039a6" },
    { name: "green", hex: "#169b62" },
    { name: "black", hex: "#111111" },
    { name: "yellow", hex: "#fcd116" },
    { name: "orange", hex: "#ff883e" },
];
export const hexOf = (name: string) => PALETTE.find((p) => p.name === name)?.hex ?? "#cccccc";

export type Layout = "h2" | "h3" | "v3" | "nordic2" | "nordic3" | "disc";
export const LAYOUTS: { id: Layout; label: string; slots: string[] }[] = [
    { id: "h2", label: "2 stripes across", slots: ["top", "bottom"] },
    { id: "h3", label: "3 stripes across", slots: ["top", "middle", "bottom"] },
    { id: "v3", label: "3 stripes down", slots: ["left", "middle", "right"] },
    { id: "nordic2", label: "cross, 2 colours", slots: ["background", "cross"] },
    { id: "nordic3", label: "cross, 3 colours", slots: ["background", "outer cross", "inner cross"] },
    { id: "disc", label: "circle", slots: ["background", "circle"] },
];
export type BuildAnswer = { layout: Layout; colors: string[] };

/** The flag that the builder shows for a choice of layout and colours */
export function buildFlag(a: BuildAnswer): FlagSpec {
    const c = a.colors.map(hexOf);
    switch (a.layout) {
        case "h2":
            return ex(bands("h", c.slice(0, 2)));
        case "h3":
            return ex(bands("h", c.slice(0, 3)));
        case "v3":
            return ex(bands("v", c.slice(0, 3)));
        case "nordic2":
            return ex(nordic(c[0], c[1]));
        case "nordic3":
            return ex(nordic(c[0], c[1], c[2]));
        case "disc":
            return ex([rect(0, 0, 60, 40, c[0]), circ(30, 20, 12, c[1])]);
    }
}
export const blankBuild = (): BuildAnswer => ({ layout: "h3", colors: ["white", "white", "white"] });
export const buildKey = (a: BuildAnswer) => `${a.layout}:${a.colors.slice(0, LAYOUTS.find((l) => l.id === a.layout)!.slots.length).join(",")}`;

/** The flags players can build. Each one is an exact, simple flag. */
export const BUILD_TARGETS: { iso2: string; answer: BuildAnswer }[] = [
    { iso2: "DE", answer: { layout: "h3", colors: ["black", "red", "yellow"] } },
    { iso2: "FR", answer: { layout: "v3", colors: ["blue", "white", "red"] } },
    { iso2: "IT", answer: { layout: "v3", colors: ["green", "white", "red"] } },
    { iso2: "IE", answer: { layout: "v3", colors: ["green", "white", "orange"] } },
    { iso2: "NL", answer: { layout: "h3", colors: ["red", "white", "blue"] } },
    { iso2: "RU", answer: { layout: "h3", colors: ["white", "blue", "red"] } },
    { iso2: "PL", answer: { layout: "h2", colors: ["white", "red"] } },
    { iso2: "UA", answer: { layout: "h2", colors: ["blue", "yellow"] } },
    { iso2: "PE", answer: { layout: "v3", colors: ["red", "white", "red"] } },
    { iso2: "NG", answer: { layout: "v3", colors: ["green", "white", "green"] } },
    { iso2: "SE", answer: { layout: "nordic2", colors: ["blue", "yellow"] } },
    { iso2: "NO", answer: { layout: "nordic3", colors: ["red", "white", "blue"] } },
    { iso2: "IS", answer: { layout: "nordic3", colors: ["blue", "white", "red"] } },
    { iso2: "JP", answer: { layout: "disc", colors: ["white", "red"] } },
];
