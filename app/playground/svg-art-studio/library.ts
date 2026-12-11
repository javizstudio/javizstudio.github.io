// The asset library (saved in localStorage), sending art to the Game Engine Lab, and the starter kit export.

import { ASSETS } from "../game-engine-lab/assets";
import { sanitizeSvg, serialize, type El } from "./sanitize";
import { readViewBox } from "./scene";
import type { AssetName } from "./types";

export const SAVE_KEY = "svg-art-studio-v1";
export const LAB_KEY = "game-engine-lab-v1";

export type AssetInfo = { name: AssetName; icon: string; label: string; w: number; h: number; fw: number; fh: number; frames: number; mission: string; file: string };

/** The fixed game names, sizes and where they are drawn */
export const ASSET_INFO: Record<AssetName, AssetInfo> = {
    player: { name: "player", icon: "🧑", label: "Player (idle + 4 walk frames)", w: 80, h: 24, fw: 16, fh: 24, frames: 5, mission: "player", file: "player" },
    coin: { name: "coin", icon: "🪙", label: "Coin", w: 16, h: 16, fw: 16, fh: 16, frames: 1, mission: "coin", file: "coin" },
    enemy: { name: "enemy", icon: "👾", label: "Enemy", w: 20, h: 16, fw: 20, fh: 16, frames: 1, mission: "enemy", file: "enemy" },
    platform: { name: "platform", icon: "🟩", label: "Platform tile", w: 16, h: 16, fw: 16, fh: 16, frames: 1, mission: "platform-tile", file: "platform-tile" },
    ground: { name: "ground", icon: "🪨", label: "Ground tile", w: 16, h: 16, fw: 16, fh: 16, frames: 1, mission: "ground-tile", file: "ground-tile" },
    sky: { name: "sky", icon: "☁", label: "Sky background", w: 480, h: 320, fw: 480, fh: 320, frames: 1, mission: "sky", file: "sky" },
    heart: { name: "heart", icon: "❤", label: "Heart", w: 16, h: 16, fw: 16, fh: 16, frames: 1, mission: "heart", file: "heart" },
    flag: { name: "flag", icon: "🚩", label: "Door / finish flag", w: 16, h: 32, fw: 16, fh: 32, frames: 1, mission: "flag", file: "flag" },
};
export const ASSET_NAMES = Object.keys(ASSET_INFO) as AssetName[];

export type AssetMap = Partial<Record<AssetName, string>>;
export type Saved = { step: number; stars: number; quizStars: number; done: string[]; assets: AssetMap };

export const EMPTY_SAVED: Saved = { step: 0, stars: 0, quizStars: 0, done: [], assets: {} };

const int = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);

/** Reads the saved JSON. Anything odd is dropped. Every SVG is cleaned again, in case the storage was edited by hand. */
export function parseSaved(raw: string | null): Saved {
    if (!raw) return { ...EMPTY_SAVED, done: [], assets: {} };
    try {
        const o = JSON.parse(raw) as Record<string, unknown>;
        const assets: AssetMap = {};
        const a = (o.assets ?? {}) as Record<string, unknown>;
        for (const name of ASSET_NAMES) {
            const v = a[name];
            if (typeof v !== "string") continue;
            const s = sanitizeSvg(v);
            if (s.ok) assets[name] = s.svg;
        }
        const done = Array.isArray(o.done) ? (o.done as unknown[]).filter((d): d is string => typeof d === "string").slice(0, 200) : [];
        return { step: int(o.step, 1000), stars: int(o.stars, 100000), quizStars: int(o.quizStars, 100000), done, assets };
    } catch {
        return { ...EMPTY_SAVED, done: [], assets: {} };
    }
}

export const sizeOf = (svg: string): { w: number; h: number } | null => {
    const s = sanitizeSvg(svg);
    if (!s.ok) return null;
    const vb = readViewBox(s.root);
    return vb ? { w: vb.w, h: vb.h } : null;
};

export const dataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** Gives the root a width and height (viewBox size times scale) so it opens at that size anywhere */
export function withSize(svg: string, scale = 1): string {
    const s = sanitizeSvg(svg);
    if (!s.ok) return svg;
    const vb = readViewBox(s.root);
    if (!vb) return s.svg;
    const root: El = { ...s.root, attrs: { ...s.root.attrs, width: String(vb.w * scale), height: String(vb.h * scale) } };
    return serialize(root);
}

// ---------------------------------------------------------------- cutting pictures

/** A new picture that shows only a window (x, y, w, h) of the old one */
export function windowOf(svg: string, x: number, y: number, w: number, h: number): string | null {
    const s = sanitizeSvg(svg);
    if (!s.ok) return null;
    const root: El = { ...s.root, attrs: { ...s.root.attrs, viewBox: `${x} ${y} ${w} ${h}`, width: String(w), height: String(h) } };
    return serialize(root);
}

/** A strip made of `count` copies of a tile, side by side */
export function tileStrip(svg: string, count: number): string | null {
    const s = sanitizeSvg(svg);
    if (!s.ok) return null;
    const vb = readViewBox(s.root);
    if (!vb) return null;
    const id = "svgart-tile";
    const holder: El = { tag: "symbol", attrs: { id, viewBox: `${vb.x} ${vb.y} ${vb.w} ${vb.h}` }, children: s.root.children };
    const uses: El[] = Array.from({ length: count }, (_, i) => ({ tag: "use", attrs: { href: `#${id}`, x: String(i * vb.w), y: "0", width: String(vb.w), height: String(vb.h) }, children: [] }));
    const root: El = {
        tag: "svg",
        attrs: { xmlns: "http://www.w3.org/2000/svg", viewBox: `0 0 ${vb.w * count} ${vb.h}`, width: String(vb.w * count), height: String(vb.h) },
        children: [{ tag: "defs", attrs: {}, children: [holder] }, ...uses],
    };
    return serialize(root);
}

// ---------------------------------------------------------------- Game Engine Lab

export type LabSend = { lab: string; from: AssetName; w: number; h: number; svg: string };
export type LabSkip = { lab: string; why: string };
export type LabPlan = { send: LabSend[]; skipped: LabSkip[] };

const need = (lab: string) => ASSETS[lab];

/**
 * Decide what can go to the Game Engine Lab. The lab loads art by name (coin, hero, ...) and expects a fixed size.
 * We send an asset only if the size matches what the lab expects.
 */
export function planLabMerge(assets: AssetMap): LabPlan {
    const send: LabSend[] = [];
    const skipped: LabSkip[] = [];
    const tryAdd = (lab: string, from: AssetName, make: () => string | null) => {
        const want = need(lab);
        if (!assets[from]) {
            skipped.push({ lab, why: `You have not drawn the ${ASSET_INFO[from].label.toLowerCase()} yet.` });
            return;
        }
        const svg = make();
        const size = svg ? sizeOf(svg) : null;
        if (!svg || !size) {
            skipped.push({ lab, why: `The ${from} picture could not be read.` });
            return;
        }
        if (size.w !== want.w || size.h !== want.h) {
            skipped.push({ lab, why: `Your ${from} is ${size.w}×${size.h}, but "${lab}" in the lab needs ${want.w}×${want.h}.` });
            return;
        }
        send.push({ lab, from, w: size.w, h: size.h, svg });
    };
    const a = assets;
    tryAdd("coin", "coin", () => (a.coin ? withSize(a.coin) : null));
    tryAdd("enemy", "enemy", () => (a.enemy ? withSize(a.enemy) : null));
    const pi = ASSET_INFO.player;
    const pSize = a.player ? sizeOf(a.player) : null;
    const sheetOk = !!pSize && pSize.w === pi.w && pSize.h === pi.h;
    tryAdd("player", "player", () => (a.player && sheetOk ? windowOf(a.player, 0, 0, pi.fw, pi.fh) : a.player ? withSize(a.player) : null));
    tryAdd("hero", "player", () => (a.player && sheetOk ? windowOf(a.player, pi.fw, 0, pi.fw * 4, pi.fh) : a.player ? withSize(a.player) : null));
    tryAdd("platform", "platform", () => (a.platform ? tileStrip(a.platform, 6) : null));
    tryAdd("sky", "sky", () => (a.sky ? withSize(a.sky) : null));
    skipped.push({ lab: "tiles", why: "The lab's tiles picture needs 4 different 16×16 tiles in a row. This game makes 2 tiles, so it is left as it is." });
    for (const n of ["ball", "bullet", "ship", "alien"]) skipped.push({ lab: n, why: "This game has no drawing for it." });
    for (const n of ["heart", "ground", "flag"] as const) {
        skipped.push({ lab: n, why: `The lab has no asset called "${n}", so your ${ASSET_INFO[n].label.toLowerCase()} stays here.` });
    }
    return { send, skipped };
}

export type MergeResult = { ok: true; json: string; sent: string[]; skipped: LabSkip[] } | { ok: false; error: string };

/** Puts the planned art into the lab's saved data. Every other field, and every other picture, stays as it was. */
export function mergeIntoLab(rawLab: string | null, plan: LabPlan): MergeResult {
    let old: Record<string, unknown> = { step: 0, stars: 0, quizStars: 0 };
    if (rawLab) {
        try {
            const parsed = JSON.parse(rawLab);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false, error: "The Game Engine Lab save has an unexpected shape, so nothing was changed." };
            old = parsed as Record<string, unknown>;
        } catch {
            return { ok: false, error: "The Game Engine Lab save could not be read, so nothing was changed." };
        }
    }
    const art: Record<string, string> = {};
    if (old.art && typeof old.art === "object" && !Array.isArray(old.art)) {
        for (const [k, v] of Object.entries(old.art as Record<string, unknown>)) if (typeof v === "string") art[k] = v;
    }
    for (const s of plan.send) art[s.lab] = s.svg;
    return { ok: true, json: JSON.stringify({ ...old, art }), sent: plan.send.map((s) => s.lab), skipped: plan.skipped };
}

// ---------------------------------------------------------------- starter kit

export type KitFile = { file: string; svg: string; info: AssetInfo };

export function kitFiles(assets: AssetMap): KitFile[] {
    const out: KitFile[] = [];
    for (const n of ASSET_NAMES) {
        const svg = assets[n];
        if (svg) out.push({ file: `${ASSET_INFO[n].file}.svg`, svg: withSize(svg), info: ASSET_INFO[n] });
    }
    return out;
}

/** Text for a Phaser preload() and create(), for the assets the player has drawn */
export function phaserSnippet(assets: AssetMap, pngScale = 1): string {
    const L: string[] = [];
    const have = (n: AssetName) => !!assets[n];
    L.push("// Put the files in public/assets/ (Vite). BASE_URL keeps the paths right on GitHub Pages.");
    L.push("preload() {");
    L.push('    this.load.setPath(import.meta.env.BASE_URL + "assets/");');
    if (have("player")) {
        const i = ASSET_INFO.player;
        L.push(`    // sprite sheet: ${i.frames} frames. The PNG was exported at ${pngScale}x, so a frame is ${i.fw * pngScale}x${i.fh * pngScale}.`);
        L.push(`    this.load.spritesheet("player", "player.png", { frameWidth: ${i.fw * pngScale}, frameHeight: ${i.fh * pngScale} });`);
    }
    for (const n of ASSET_NAMES) {
        if (n === "player" || !have(n)) continue;
        const i = ASSET_INFO[n];
        L.push(`    this.load.svg("${n}", "${i.file}.svg", { width: ${i.w * pngScale}, height: ${i.h * pngScale} });`);
    }
    L.push("}");
    if (have("player")) {
        L.push("");
        L.push("create() {");
        L.push('    this.anims.create({ key: "idle", frames: [{ key: "player", frame: 0 }], frameRate: 1 });');
        L.push('    this.anims.create({ key: "walk", frames: this.anims.generateFrameNumbers("player", { start: 1, end: 4 }), frameRate: 8, repeat: -1 });');
        L.push('    this.add.sprite(100, 100, "player").play("walk");');
        L.push("}");
    }
    return L.join("\n");
}

export const KIT_NOTE =
    "Put the files in the public/assets/ folder of your Vite project. Vite serves public/ at the root of the site, so the files are found at assets/coin.svg, not public/assets/coin.svg. " +
    'On GitHub Pages a project site lives under /repo-name/, so set base: "/repo-name/" in vite.config.ts and build the paths from import.meta.env.BASE_URL, as the snippet does.';
