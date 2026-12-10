// Where things go in the picture of a running stack. Pure maths, so it can be tested.

import type { ComposeHost, Ctr } from "./engine";
import type { RunResult, JobResult } from "./ci";

export const SCENE_W = 720;
const MARGIN = 16;
const BOX_W = 160;
const BOX_H = 72;
const GAP = 16;
const COLS = 4;
export const NET_COLORS = ["#2563eb", "#db2777", "#059669", "#d97706", "#7c3aed", "#0891b2"];

export type SceneBox = { x: number; y: number; w: number; h: number; ctr: Ctr };
export type SceneNet = { name: string; full: string; y: number; color: string };
export type SceneVol = { key: string; label: string; kind: "named" | "anon" | "bind"; x: number; y: number; w: number; h: number; mounts: string[] };
export type SceneLink = { from: SceneBox; to: SceneVol; target: string };
export type Scene = { width: number; height: number; nets: SceneNet[]; boxes: SceneBox[]; vols: SceneVol[]; links: SceneLink[]; stubs: { x: number; y1: number; y2: number; color: string }[] };

export function layoutCompose(host: ComposeHost): Scene {
    const ctrs = [...host.containers].sort((a, b) => a.service.localeCompare(b.service) || a.index - b.index);
    const prefix = `${host.project}_`;
    const used = [...new Set(ctrs.flatMap((c) => c.networks))].sort();
    const nets: SceneNet[] = used.map((n, i) => ({ name: n, full: prefix + n, y: 34 + i * 22, color: NET_COLORS[i % NET_COLORS.length] }));
    const top = 34 + nets.length * 22 + 26;
    const cols = Math.min(COLS, Math.max(1, ctrs.length));
    const startX = Math.max(MARGIN, (SCENE_W - (cols * BOX_W + (cols - 1) * GAP)) / 2);
    const rowH = BOX_H + 38;
    const boxes: SceneBox[] = ctrs.map((c, i) => ({ x: startX + (i % COLS) * (BOX_W + GAP), y: top + Math.floor(i / COLS) * rowH, w: BOX_W, h: BOX_H, ctr: c }));
    const rows = Math.ceil(ctrs.length / COLS);
    const stubs: Scene["stubs"] = [];
    for (const b of boxes) {
        b.ctr.networks.forEach((n, k) => {
            const net = nets.find((x) => x.name === n)!;
            stubs.push({ x: b.x + 20 + k * 22, y1: net.y, y2: b.y, color: net.color });
        });
    }
    // volumes and bind mounts under the boxes
    const volMap = new Map<string, SceneVol>();
    const links: SceneLink[] = [];
    const volTop = top + rows * rowH + 10;
    for (const b of boxes) {
        for (const m of b.ctr.mounts) {
            if (m.kind === "secret") continue;
            const key = `${m.kind === "bind" ? "bind" : "vol"}:${m.source}`;
            let v = volMap.get(key);
            if (!v) {
                v = { key, label: m.kind === "bind" ? m.source : m.source.replace(prefix, ""), kind: m.kind === "bind" ? "bind" : m.kind === "anon" ? "anon" : "named", x: 0, y: volTop, w: 150, h: 46, mounts: [] };
                volMap.set(key, v);
            }
            v.mounts.push(`${b.ctr.service}:${m.target}${m.ro ? " (ro)" : ""}`);
        }
    }
    // named volumes that exist but nobody uses right now (kept after `down`)
    for (const vol of host.volumes) {
        const key = `vol:${vol.name}`;
        if (!volMap.has(key)) volMap.set(key, { key, label: vol.name.replace(prefix, ""), kind: vol.anon ? "anon" : "named", x: 0, y: volTop, w: 150, h: 46, mounts: ["not used by any container"] });
    }
    const vols = [...volMap.values()];
    const perRow = 4;
    vols.forEach((v, i) => {
        const inRow = Math.min(perRow, vols.length - Math.floor(i / perRow) * perRow);
        const sx = Math.max(MARGIN, (SCENE_W - (inRow * v.w + (inRow - 1) * GAP)) / 2);
        v.x = sx + (i % perRow) * (v.w + GAP);
        v.y = volTop + Math.floor(i / perRow) * (v.h + 16);
    });
    for (const b of boxes) {
        for (const m of b.ctr.mounts) {
            if (m.kind === "secret") continue;
            const v = volMap.get(`${m.kind === "bind" ? "bind" : "vol"}:${m.source}`)!;
            links.push({ from: b, to: v, target: m.target });
        }
    }
    const volRows = Math.ceil(vols.length / perRow);
    const bottom = vols.length ? volTop + volRows * 62 : top + rows * rowH;
    return { width: SCENE_W, height: Math.max(120, bottom + 8), nets, boxes, vols, links, stubs };
}

// ---------- the pipeline picture ----------
export type PipeNode = { x: number; y: number; w: number; h: number; job: JobResult; col: number };
export type PipeScene = { width: number; height: number; nodes: PipeNode[]; edges: { x1: number; y1: number; x2: number; y2: number }[]; bars: { y: number; job: JobResult }[]; axisY: number; axisX: number; axisW: number; total: number; ticks: number[] };

export const PIPE_W = 760;

export function layoutPipeline(run: RunResult): PipeScene {
    const ids = [...new Set(run.jobs.map((j) => j.id))];
    const needsOf = (id: string) => run.jobs.find((j) => j.id === id)?.needs ?? [];
    const depth = new Map<string, number>();
    const d = (id: string): number => {
        if (depth.has(id)) return depth.get(id)!;
        const v = needsOf(id).length ? 1 + Math.max(...needsOf(id).map(d)) : 0;
        depth.set(id, v);
        return v;
    };
    ids.forEach(d);
    const cols = Math.max(1, ...ids.map((i) => depth.get(i)! + 1));
    const gapX = 34;
    const w = Math.min(176, (PIPE_W - 2 * MARGIN - (cols - 1) * gapX) / cols);
    const h = 46;
    const nodes: PipeNode[] = [];
    const rowsInCol = new Array(cols).fill(0) as number[];
    for (const id of ids) {
        const col = depth.get(id)!;
        for (const job of run.jobs.filter((j) => j.id === id)) {
            nodes.push({ x: MARGIN + col * (w + gapX), y: MARGIN + rowsInCol[col] * (h + 10), w, h, job, col });
            rowsInCol[col]++;
        }
    }
    const edges: PipeScene["edges"] = [];
    for (const n of nodes) {
        for (const need of n.job.needs) {
            for (const m of nodes.filter((x) => x.job.id === need)) edges.push({ x1: m.x + m.w, y1: m.y + m.h / 2, x2: n.x, y2: n.y + n.h / 2 });
        }
    }
    const graphH = MARGIN + Math.max(...rowsInCol) * (h + 10);
    const total = Math.max(1, run.total);
    const axisY = graphH + 34;
    const bars = nodes.filter((n) => n.job.status !== "waiting" && n.job.status !== "pending").map((n, i) => ({ y: axisY + 12 + i * 20, job: n.job }));
    const stepSize = total <= 60 ? 10 : total <= 150 ? 30 : total <= 400 ? 60 : 120;
    const ticks: number[] = [];
    for (let t = 0; t <= total; t += stepSize) ticks.push(t);
    return { width: PIPE_W, height: axisY + 20 + bars.length * 20 + 24, nodes, edges, bars, axisY, axisX: 150, axisW: PIPE_W - 150 - MARGIN, total, ticks };
}
