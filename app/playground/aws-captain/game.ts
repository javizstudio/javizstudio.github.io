// AWS Captain game logic shared by the UI and the tests (no React here).
import { AwsAccount, AwsShell, type ExecResult } from "@/lib/aws-sim";
import { missions, type Mission } from "./missions";

/** Put the mission's files in place and run its setup (never overwrites edits, never runs twice) */
export function prepareMission(a: AwsAccount, m: Mission) {
    for (const [name, text] of Object.entries(m.files ?? {})) if (a.files[name] === undefined) a.files[name] = text;
    if (m.setup && !a.memo[`setup:${m.id}`]) {
        a.memo[`setup:${m.id}`] = true;
        m.setup(a);
    }
    a.touch();
}

export function solveMission(shell: AwsShell, m: Mission, maxTicks = 40): boolean {
    const a = shell.a;
    prepareMission(a, m);
    let last: ExecResult | undefined;
    const done = () => m.check(a, last);
    for (const step of m.solve) {
        if (typeof step === "object") {
            for (let i = 0; i < 60 && !step.waitFor(a); i++) a.tick();
            continue;
        }
        const cmd = typeof step === "function" ? step(a) : step;
        if (typeof cmd === "string") last = shell.exec(cmd);
        if (done()) return true;
    }
    for (let i = 0; i < maxTicks; i++) {
        a.tick();
        if (done()) return true;
    }
    return false;
}

/** An account where every mission before `index` has been done (for "jump to world") */
export function accountAt(index: number, seed?: number): { account: AwsAccount; shell: AwsShell } {
    const account = new AwsAccount({ seed });
    const shell = new AwsShell(account);
    for (let i = 0; i < index; i++) {
        if (!solveMission(shell, missions[i])) throw new Error(`could not set up mission ${missions[i].id}`);
    }
    return { account, shell };
}
