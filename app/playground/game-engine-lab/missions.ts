// Game Engine Lab: the course. 8 worlds, from "Hello Phaser" to publishing on GitHub Pages.
import { helloMissions, physicsMissions, svgMissions } from "./m-basics";
import { platformerMissions } from "./m-platformer";
import { sceneMissions } from "./m-scenes";
import { shipMissions } from "./m-ship";
import { shooterMissions } from "./m-shooter";
import { topdownMissions } from "./m-topdown";
import type { LabMission } from "./types";

export const WORLDS = [
    { icon: "👋", title: "Hello Phaser", summary: "A game config, a Scene, text, pictures, shapes, the update loop and tweens." },
    { icon: "🎨", title: "Draw the art in SVG", summary: "Draw game pictures as code: circles, outlines, paths and a sprite sheet. Your coin is used in later worlds." },
    { icon: "🏀", title: "Arcade physics", summary: "Gravity, bounce and velocity with a bouncing ball." },
    { icon: "🏃", title: "A platformer", summary: "Colliders, arrow keys, jumping, groups of coins, overlaps, a patrolling enemy." },
    { icon: "🗺", title: "A top-down game", summary: "Tilemaps from a 2D array, solid walls, a following camera, animation, clicks and taps." },
    { icon: "🚀", title: "A shooter", summary: "Groups and object pooling, timers that spawn enemies, hits and score." },
    { icon: "🚪", title: "Scenes", summary: "Menu, game and game over. Passing data, restarting cleanly, and a sound note." },
    { icon: "📦", title: "Ship it", summary: "Vite and TypeScript, the base setting, assets, building, previewing and deploying to GitHub Pages." },
] as const;

export const RANKS = [
    { from: 0, icon: "🐣", title: "Newbie" },
    { from: 5, icon: "🎨", title: "Pixel Artist" },
    { from: 12, icon: "🏀", title: "Physics Tinkerer" },
    { from: 19, icon: "🏃", title: "Platformer Maker" },
    { from: 25, icon: "🗺", title: "Level Designer" },
    { from: 31, icon: "🚪", title: "Scene Director" },
    { from: 35, icon: "📦", title: "Release Captain" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Game Maker" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

/** Put the right answer in a different place for every mission: 0, 1, 2, 0, 1, 2 ... */
function rotate(list: LabMission[]): LabMission[] {
    return list.map((m, i) => {
        const shift = i % 3;
        const opts = [...m.quiz.options];
        const right = opts[0];
        const rest = opts.slice(1);
        const out: string[] = [];
        let r = 0;
        for (let k = 0; k < 3; k++) out.push(k === shift ? right : rest[r++]);
        return { ...m, quiz: { question: m.quiz.question, options: out, answer: shift } };
    });
}

export const missions: LabMission[] = rotate([...helloMissions, ...svgMissions, ...physicsMissions, ...platformerMissions, ...topdownMissions, ...shooterMissions, ...sceneMissions, ...shipMissions]);

export const worldStart = (world: number) => Math.max(0, missions.findIndex((m) => m.world === world));
