// Checks a mission by playing it: every scenario starts from a fresh simulated laptop (or a fresh repository)
// and uses the player's files. The check looks at what happens, never at how the YAML is written.

import { runWorkflow } from "./ci";
import { ComposeHost, type Result } from "./engine";
import type { ComposeMission, ComposeScenario, CiMission, Files, Mission, Patch, Report } from "./types";

export function applyPatch(files: Files, patch?: Patch): Files {
    const out = { ...files };
    for (const [k, v] of Object.entries(patch ?? {})) {
        if (v === null) delete out[k];
        else out[k] = v;
    }
    return out;
}

export const WORKFLOW_FILE = ".github/workflows/ci.yml";

function runComposeScenario(m: ComposeMission, files: Files, s: ComposeScenario): string | null {
    const mine = applyPatch(files, s.patch);
    const host = new ComposeHost(s.before?.files ?? mine, { apps: m.apps, busyPorts: m.busyPorts });
    if (s.before) {
        for (const c of s.before.cmds) host.run(c);
        host.files = { ...host.files, ...mine };
        for (const k of Object.keys(host.files)) if (mine[k] === undefined && s.before.files[k] !== undefined) delete host.files[k];
    }
    const res: Result[] = s.cmds.map((c) => host.run(c));
    try {
        return s.expect({ host, res });
    } catch (e) {
        return `The check could not finish: ${(e as Error).message}`;
    }
}

function runCiScenario(m: CiMission, files: Files, i: number): string | null {
    const s = m.scenarios[i];
    const mine = applyPatch(files, s.patch);
    const workflow = mine[WORKFLOW_FILE] ?? "";
    const world = m.repo();
    const runs = s.events.map((e) => runWorkflow(workflow, e, world));
    const bad = runs.find((r) => r.error);
    if (bad) return bad.error!;
    try {
        return s.expect({ runs, world }, workflow);
    } catch (e) {
        return `The check could not finish: ${(e as Error).message}`;
    }
}

export function checkMission(m: Mission, files: Files): Report {
    const items: Report["items"] = [];
    if (m.part === "compose") {
        for (const s of m.scenarios) {
            const msg = runComposeScenario(m, files, s);
            items.push({ title: s.title, ok: msg === null, message: msg ?? "Works." });
        }
    } else {
        m.scenarios.forEach((s, i) => {
            const msg = runCiScenario(m, files, i);
            items.push({ title: s.title, ok: msg === null, message: msg ?? "Works." });
        });
    }
    return { passed: items.every((x) => x.ok), items };
}
