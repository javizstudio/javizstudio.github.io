// Runs tsanim scenes in Node, for the tests. It loads the built engine copy in public/tsanim/ the same way the
// browser page (public/tsanim-game/host.js) does, with the same import map for its packages.
// No React and no DOM: only the tests import this.
import * as nodeModule from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Facts } from "../tsanim-captain/facts";

const here = dirname(fileURLToPath(import.meta.url));
const site = resolve(here, "..", "..", "..");
const nm = join(site, "public", "tsanim", "node_modules");
const map: Record<string, string> = {
    three: join(nm, "three", "build", "three.module.js"),
    "mp4-muxer": join(nm, "mp4-muxer", "build", "mp4-muxer.mjs"),
    "polygon-clipping": join(nm, "polygon-clipping", "dist", "polygon-clipping.esm.js"),
    splaytree: join(nm, "splaytree", "dist", "splaytree.js"),
    "robust-predicates": join(nm, "robust-predicates", "index.js"),
    "node:module": join(site, "public", "tsanim", "stubs", "node-module.js"),
};

export type RunResult = { facts?: Facts; error?: string; duration?: number };
export type Engine = { run: (code: string) => RunResult };

type ResolveHook = (specifier: string, context: unknown, next: (s: string, c: unknown) => unknown) => unknown;
// registerHooks is in Node 22.15 and later, and not yet in this project's @types/node
const registerHooks = (nodeModule as unknown as { registerHooks: (h: { resolve: ResolveHook }) => void }).registerHooks;

export async function loadEngine(): Promise<Engine> {
    registerHooks({
        resolve(specifier, context, next) {
            const hit = map[specifier] ?? (specifier.startsWith("three/examples/jsm/") ? join(nm, specifier) : undefined);
            if (hit) return { url: pathToFileURL(hit).href, shortCircuit: true };
            return next(specifier, context);
        },
    });
    const src = join(site, "public", "tsanim", "src", "clanim");
    const load = (f: string) => import(pathToFileURL(join(src, f)).href);
    const [api, sandbox, anim, color] = await Promise.all(["index.js", "sandbox.js", "anim.js", "color.js"].map(load));
    const { factsOf } = await import(pathToFileURL(join(site, "public", "tsanim-game", "facts.js")).href);
    return {
        run(code: string): RunResult {
            const r = sandbox.run(code);
            if (r.error) return { error: `${r.error} (line ${r.line})` };
            if (!r.scene) return { error: "no scene" };
            return { duration: r.scene.duration, facts: factsOf(r.scene, { stateAt: anim.stateAt, bbox: api.bbox }, code, color.palette) as Facts };
        },
    };
}
