// Game logic shared by the UI and the tests (no React here).
import { Cluster, Shell, type ExecResult } from "@/lib/k8s-sim";
import { missions, type Mission } from "./missions";

/** Put the mission's starter files in the Files tab (never overwrites the player's edits). */
export function prepareMission(c: Cluster, m: Mission) {
    for (const [name, text] of Object.entries(m.files ?? {})) if (c.files[name] === undefined) c.files[name] = text;
}

/** Play a mission's solve steps. Returns true once its check passes. */
export function solveMission(shell: Shell, m: Mission, ticksPerStep = m.solveTicks ?? 12, maxTicks = 80): boolean {
    const c = shell.c;
    prepareMission(c, m);
    let last: ExecResult | undefined;
    const done = () => m.check(c, last);
    for (const step of m.solve) {
        if (typeof step === "object") {
            // wait (like a player watching kubectl get) until something has happened
            for (let i = 0; i < 120 && !step.waitFor(c); i++) c.tick();
            continue;
        }
        const cmd = typeof step === "function" ? step(c) : step;
        if (typeof cmd === "string") last = shell.exec(cmd);
        if (done()) return true;
        for (let i = 0; i < ticksPerStep; i++) {
            c.tick();
            if (done()) return true;
        }
    }
    for (let i = 0; i < maxTicks; i++) {
        c.tick();
        if (done()) return true;
    }
    return false;
}

/** A fresh cluster with every mission before `index` already solved (for "jump to world"). */
export function clusterAt(index: number, seed?: number): { cluster: Cluster; shell: Shell } {
    const cluster = new Cluster({ seed });
    const shell = new Shell(cluster);
    for (let i = 0; i < index; i++) {
        if (!solveMission(shell, missions[i])) throw new Error(`could not set up mission ${missions[i].id}`);
    }
    cluster.events = [];
    return { cluster, shell };
}
