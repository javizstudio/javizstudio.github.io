// Draws the platformer on a canvas, using ONLY the player's own pictures. A missing picture becomes a labelled box.

import { ASSET_INFO } from "../../svg-art-studio/library";
import { ENEMY_H, ENEMY_W, FLAG_H, FLAG_W, PH, PW, TILE, VIEW_H, VIEW_W, camera, playerFrame, solidAt, type Game } from "../../svg-art-studio/platformer";
import type { AssetName } from "../../svg-art-studio/types";
import { svgToCanvas } from "./browser";

export const SCALE = 2;
export type Sprites = Partial<Record<AssetName, HTMLCanvasElement>>;

/** Draws each saved SVG once, at the game's scale, so the loop only copies pixels */
export async function loadSprites(assets: Partial<Record<AssetName, string>>): Promise<Sprites> {
    const out: Sprites = {};
    await Promise.all(
        (Object.keys(assets) as AssetName[]).map(async (n) => {
            const svg = assets[n];
            if (!svg) return;
            const c = await svgToCanvas(svg, SCALE);
            if (c) out[n] = c;
        }),
    );
    return out;
}

const PLACEHOLDER: Record<AssetName, string> = { player: "#a78bfa", coin: "#fde047", enemy: "#f87171", platform: "#86efac", ground: "#a8a29e", sky: "#bae6fd", heart: "#fca5a5", flag: "#fdba74" };

/** Names of the assets the game has to replace with boxes */
export const missingAssets = (s: Sprites): AssetName[] => (Object.keys(ASSET_INFO) as AssetName[]).filter((n) => !s[n]);

export function drawGame(ctx: CanvasRenderingContext2D, g: Game, sp: Sprites) {
    const S = SCALE;
    ctx.imageSmoothingEnabled = false;
    const labelled = new Set<string>();
    const box = (name: AssetName, x: number, y: number, w: number, h: number, label: boolean) => {
        ctx.fillStyle = PLACEHOLDER[name];
        ctx.fillRect(x * S, y * S, w * S, h * S);
        ctx.strokeStyle = "#0f172a";
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1;
        ctx.strokeRect(x * S + 0.5, y * S + 0.5, w * S - 1, h * S - 1);
        ctx.setLineDash([]);
        if (label && !labelled.has(name)) {
            labelled.add(name);
            ctx.fillStyle = "#0f172a";
            ctx.font = "bold 9px monospace";
            ctx.textAlign = "left";
            ctx.textBaseline = "top";
            ctx.fillText(name, x * S + 2, y * S + 2);
        }
    };
    const pic = (name: AssetName, x: number, y: number, w: number, h: number, label = true) => {
        const c = sp[name];
        if (c) ctx.drawImage(c, Math.round(x * S), Math.round(y * S), w * S, h * S);
        else box(name, Math.round(x), Math.round(y), w, h, label);
    };

    // sky
    if (sp.sky) ctx.drawImage(sp.sky, 0, 0, VIEW_W * S, VIEW_H * S);
    else {
        ctx.fillStyle = PLACEHOLDER.sky;
        ctx.fillRect(0, 0, VIEW_W * S, VIEW_H * S);
        ctx.fillStyle = "#0f172a";
        ctx.font = "bold 9px monospace";
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText("sky (not drawn yet)", 4, 4);
    }

    const cam = Math.round(camera(g));
    ctx.save();
    ctx.translate(-cam * S, 0);

    const c0 = Math.max(0, Math.floor(cam / TILE)), c1 = Math.min(g.cols - 1, Math.ceil((cam + VIEW_W) / TILE));
    for (let r = 0; r < g.rows; r++) {
        for (let c = c0; c <= c1; c++) {
            const ch = g.map[r][c];
            if (ch === "=") pic("platform", c * TILE, r * TILE, TILE, TILE);
            else if (ch === "#") pic(solidAt(g, c, r - 1) ? "ground" : "platform", c * TILE, r * TILE, TILE, TILE);
        }
    }
    // flag
    pic("flag", g.flag.x, g.flag.y, FLAG_W, FLAG_H);
    // coins
    for (const c of g.coins) if (!c.taken) pic("coin", c.x - 8, c.y - 8, 16, 16);
    // enemies
    for (const e of g.enemies) if (e.alive) pic("enemy", e.x, e.y, ENEMY_W, ENEMY_H);
    // player: the sprite is 16×24, the body box is 10×22
    const blink = g.invuln > 0 && Math.floor(g.invuln * 10) % 2 === 0;
    if (!blink) {
        const px = g.x - (16 - PW) / 2, py = g.y + PH - 24;
        const c = sp.player;
        if (c) {
            const f = playerFrame(g);
            ctx.save();
            if (g.facing < 0) {
                ctx.translate((px + 16) * S, 0);
                ctx.scale(-1, 1);
                ctx.drawImage(c, f * 16 * S, 0, 16 * S, 24 * S, 0, Math.round(py * S), 16 * S, 24 * S);
            } else ctx.drawImage(c, f * 16 * S, 0, 16 * S, 24 * S, Math.round(px * S), Math.round(py * S), 16 * S, 24 * S);
            ctx.restore();
        } else box("player", Math.round(px), Math.round(py), 16, 24, true);
    }
    ctx.restore();

    // HUD
    for (let i = 0; i < g.lives; i++) pic("heart", 4 + i * 18, 4, 16, 16, i === 0);
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 12px monospace";
    ctx.textAlign = "right";
    ctx.textBaseline = "top";
    const got = g.coins.filter((c) => c.taken).length;
    ctx.fillText(`coins ${got}/${g.coins.length}   level ${g.level + 1}   score ${g.score}`, VIEW_W * S - 6, 8);
}
