// Game logic shared by the screen and the tests (no React here).

import { Cluster } from "./cluster";
import { Shell, type ExecResult } from "./kubectl";
import type { Mission, Step } from "./missions";

export type Game = { cluster: Cluster; shell: Shell };

/** Run one step: a command, a function that builds a command, a file write, or a wait. Returns the command result. */
export function runStep(g: Game, step: Step): ExecResult | undefined {
    if (typeof step === "object") {
        if ("file" in step) g.cluster.writeFile(step.file, step.text);
        else for (let i = 0; i < step.wait; i++) g.cluster.tick();
        return undefined;
    }
    const cmd = typeof step === "function" ? step(g.cluster) : step;
    return g.shell.exec(cmd);
}

/** A fresh cluster with the mission's starting situation built in, and the starter files in the Files tab. */
export function startMission(m: Mission, index: number): Game {
    const cluster = new Cluster({ seed: 100 + index });
    const shell = new Shell(cluster);
    const g = { cluster, shell };
    for (const s of m.setup ?? []) {
        const r = runStep(g, s);
        if (r && !r.ok) throw new Error(`setup of ${m.id} failed on "${r.cmd}": ${r.lines.map((l) => l.text).join(" ")}`);
    }
    if (m.setup?.length) cluster.settle();
    cluster.events = [];
    cluster.counters = {};
    cluster.memo = {};
    cluster.hits = {};
    cluster.files = { ...(m.files ?? {}) };
    cluster.version++;
    return g;
}

/**
 * Play steps like a player: after each one, let a few ticks pass. Returns true as soon as the mission's check passes
 * (at any tick). `extraTicks` keeps the clock running at the end.
 */
export function play(g: Game, m: Mission, steps: Step[], ticksPerStep = 6, extraTicks = 90): boolean {
    const done = () => m.check(g.cluster);
    for (const s of steps) {
        runStep(g, s);
        if (done()) return true;
        if (typeof s === "object" && "wait" in s) continue;
        for (let i = 0; i < ticksPerStep; i++) {
            g.cluster.tick();
            if (done()) return true;
        }
    }
    for (let i = 0; i < extraTicks; i++) {
        g.cluster.tick();
        if (done()) return true;
    }
    return false;
}

export const solveMission = (g: Game, m: Mission) => play(g, m, m.solve);
