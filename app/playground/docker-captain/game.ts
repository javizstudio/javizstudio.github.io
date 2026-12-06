// Docker Captain game logic shared by the UI and the tests (no React here).
import { DockerHost, DockerShell, type ExecResult } from "@/lib/docker-sim";
import { missions, type Mission } from "./missions";

/** Put the mission's files and folders in the project and run its setup (never overwrites edits). */
export function prepareMission(h: DockerHost, m: Mission) {
    for (const [name, text] of Object.entries(m.files ?? {})) if (h.files[name] === undefined) h.files[name] = text;
    for (const [name, size] of Object.entries(m.bulk ?? {})) h.bulk[name] = h.bulk[name] ?? size;
    if (m.setup && !h.memo[`setup:${m.id}`]) {
        h.memo[`setup:${m.id}`] = true;
        m.setup(h);
    }
    h.touch();
}

export function solveMission(shell: DockerShell, m: Mission, ticksPerStep = 2, maxTicks = 40): boolean {
    const h = shell.h;
    prepareMission(h, m);
    let last: ExecResult | undefined;
    const done = () => m.check(h, last);
    for (const step of m.solve) {
        if (typeof step === "object") {
            for (let i = 0; i < 60 && !step.waitFor(h); i++) h.tick();
            continue;
        }
        const cmd = typeof step === "function" ? step(h) : step;
        if (typeof cmd === "string") last = shell.exec(cmd);
        if (done()) return true;
        for (let i = 0; i < ticksPerStep; i++) {
            h.tick();
            if (done()) return true;
        }
    }
    for (let i = 0; i < maxTicks; i++) {
        h.tick();
        if (done()) return true;
    }
    return false;
}

/** A laptop where every mission before `index` has been done (for "jump to world"). */
export function hostAt(index: number, seed?: number): { host: DockerHost; shell: DockerShell } {
    const host = new DockerHost({ seed });
    const shell = new DockerShell(host);
    for (let i = 0; i < index; i++) {
        if (!solveMission(shell, missions[i])) throw new Error(`could not set up mission ${missions[i].id}`);
    }
    return { host, shell };
}
