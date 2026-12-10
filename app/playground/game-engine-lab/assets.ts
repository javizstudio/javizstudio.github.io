// The game art of this lab. Every picture is a small SVG string drawn in code: no image files.
// In real Phaser you would load files such as "assets/ball.png". Here the loader looks up the file name
// ("ball" in "assets/ball.png") in this table. The same SVGs are used with the real Phaser view.

export type AssetDef = {
    /** Width and height of the whole picture */
    w: number;
    h: number;
    /** The SVG (a whole sprite sheet when frames > 1) */
    svg: string;
    /** Frame size, for sprite sheets */
    fw: number;
    fh: number;
};

const svg = (w: number, h: number, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;

const heroFrame = (i: number) => {
    const x = i * 16;
    const legs = [
        [4, 4],
        [2, 6],
        [4, 4],
        [6, 2],
    ][i];
    return `<g transform="translate(${x} 0)"><rect x="3" y="1" width="10" height="9" rx="3" fill="#f5c9a0"/><rect x="3" y="0" width="10" height="4" rx="2" fill="#7c3aed"/><rect x="5" y="5" width="2" height="2" fill="#1e293b"/><rect x="9" y="5" width="2" height="2" fill="#1e293b"/><rect x="3" y="10" width="10" height="8" rx="2" fill="#2563eb"/><rect x="${legs[0]}" y="18" width="3" height="6" rx="1" fill="#1e293b"/><rect x="${13 - legs[1]}" y="18" width="3" height="6" rx="1" fill="#1e293b"/></g>`;
};

export const ASSETS: Record<string, AssetDef> = {
    ball: {
        w: 32,
        h: 32,
        fw: 32,
        fh: 32,
        svg: svg(32, 32, `<circle cx="16" cy="16" r="15" fill="#ef4444" stroke="#7f1d1d" stroke-width="2"/><circle cx="11" cy="10" r="4" fill="#fecaca" opacity="0.8"/>`),
    },
    coin: {
        w: 16,
        h: 16,
        fw: 16,
        fh: 16,
        svg: svg(16, 16, `<circle cx="8" cy="8" r="7" fill="#facc15" stroke="#a16207" stroke-width="1.5"/><rect x="7" y="4" width="2" height="8" rx="1" fill="#a16207"/>`),
    },
    player: {
        w: 16,
        h: 24,
        fw: 16,
        fh: 24,
        svg: svg(16, 24, heroFrame(0)),
    },
    hero: {
        w: 64,
        h: 24,
        fw: 16,
        fh: 24,
        svg: svg(64, 24, [0, 1, 2, 3].map(heroFrame).join("")),
    },
    enemy: {
        w: 20,
        h: 16,
        fw: 20,
        fh: 16,
        svg: svg(20, 16, `<path d="M1 15 V8 a9 8 0 0 1 18 0 V15 Z" fill="#22c55e" stroke="#14532d" stroke-width="1.5"/><circle cx="7" cy="8" r="2.5" fill="#fff"/><circle cx="13" cy="8" r="2.5" fill="#fff"/><circle cx="7.5" cy="8.5" r="1.2" fill="#111827"/><circle cx="12.5" cy="8.5" r="1.2" fill="#111827"/>`),
    },
    platform: {
        w: 96,
        h: 16,
        fw: 96,
        fh: 16,
        svg: svg(96, 16, `<rect width="96" height="16" fill="#78350f"/><rect width="96" height="5" fill="#16a34a"/><path d="M0 5 h96" stroke="#14532d" stroke-width="1"/><g fill="#92400e"><rect x="10" y="9" width="6" height="3"/><rect x="40" y="10" width="8" height="3"/><rect x="72" y="9" width="6" height="3"/></g>`),
    },
    sky: {
        w: 480,
        h: 320,
        fw: 480,
        fh: 320,
        svg: svg(480, 320, `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#38bdf8"/><stop offset="1" stop-color="#e0f2fe"/></linearGradient></defs><rect width="480" height="320" fill="url(#g)"/><g fill="#fff" opacity="0.9"><ellipse cx="90" cy="60" rx="34" ry="12"/><ellipse cx="110" cy="52" rx="22" ry="10"/><ellipse cx="350" cy="90" rx="40" ry="13"/><ellipse cx="372" cy="80" rx="24" ry="10"/></g>`),
    },
    bullet: {
        w: 6,
        h: 12,
        fw: 6,
        fh: 12,
        svg: svg(6, 12, `<rect width="6" height="12" rx="3" fill="#fde047" stroke="#ca8a04" stroke-width="1"/>`),
    },
    ship: {
        w: 24,
        h: 24,
        fw: 24,
        fh: 24,
        svg: svg(24, 24, `<path d="M12 1 L22 22 L12 17 L2 22 Z" fill="#60a5fa" stroke="#1e3a8a" stroke-width="1.5" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.5" fill="#e0f2fe"/>`),
    },
    alien: {
        w: 20,
        h: 20,
        fw: 20,
        fh: 20,
        svg: svg(20, 20, `<rect x="3" y="4" width="14" height="10" rx="4" fill="#a855f7" stroke="#581c87" stroke-width="1.5"/><circle cx="7.5" cy="9" r="2" fill="#fff"/><circle cx="12.5" cy="9" r="2" fill="#fff"/><path d="M5 14 v4 M10 14 v4 M15 14 v4" stroke="#581c87" stroke-width="2" stroke-linecap="round"/>`),
    },
    tiles: {
        w: 64,
        h: 16,
        fw: 16,
        fh: 16,
        svg: svg(
            64,
            16,
            `<rect width="16" height="16" fill="#86efac"/><g fill="#4ade80"><rect x="2" y="3" width="3" height="3"/><rect x="9" y="9" width="4" height="3"/></g>` +
                `<g transform="translate(16 0)"><rect width="16" height="16" fill="#64748b"/><path d="M0 8 h16 M8 0 v8 M4 8 v8 M12 8 v8" stroke="#334155" stroke-width="1"/></g>` +
                `<g transform="translate(32 0)"><rect width="16" height="16" fill="#38bdf8"/><path d="M1 5 q3-3 6 0 t6 0 M1 11 q3-3 6 0 t6 0" stroke="#e0f2fe" stroke-width="1.2" fill="none"/></g>` +
                `<g transform="translate(48 0)"><rect width="16" height="16" fill="#fde68a"/><circle cx="8" cy="8" r="3" fill="#f472b6"/><circle cx="8" cy="8" r="1.2" fill="#fde047"/></g>`,
        ),
    },
};

/** The picture used when a texture key is unknown, like Phaser's green "missing" box */
export const MISSING: AssetDef = {
    w: 32,
    h: 32,
    fw: 32,
    fh: 32,
    svg: svg(32, 32, `<rect width="32" height="32" fill="#16a34a" opacity="0.5"/><path d="M0 0 L32 32 M32 0 L0 32" stroke="#14532d" stroke-width="2"/><rect x="1" y="1" width="30" height="30" fill="none" stroke="#14532d" stroke-width="2"/>`),
};

/** "assets/ball.png" becomes "ball" */
export function assetName(url: string): string {
    const file = url.split(/[?#]/)[0].split("/").pop() ?? "";
    return file.replace(/\.[a-z0-9]+$/i, "").toLowerCase();
}

export function svgDataUrl(svgText: string): string {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
}

/** Read the width and height of an SVG's viewBox (or width/height attributes). Null if it has none. */
export function svgSize(svgText: string): { w: number; h: number } | null {
    const vb = /viewBox\s*=\s*["']\s*(-?[\d.]+)[\s,]+(-?[\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/.exec(svgText);
    if (vb) return { w: Number(vb[3]), h: Number(vb[4]) };
    const w = /<svg[^>]*\swidth\s*=\s*["']([\d.]+)(?:px)?["']/.exec(svgText);
    const h = /<svg[^>]*\sheight\s*=\s*["']([\d.]+)(?:px)?["']/.exec(svgText);
    return w && h ? { w: Number(w[1]), h: Number(h[1]) } : null;
}
