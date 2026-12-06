// Copies a fresh build of the tsanim engine into public/tsanim/ (the playground and the game load it from there).
//   npm run sync:tsanim                      (engine at ../../git/clj-three-demo/ts)
//   TSANIM_DIR=/path/to/clj-three-demo/ts npm run sync:tsanim
// public/tsanim/ is generated: do not edit it. The game's own files are in public/tsanim-game/.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const site = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const engine = resolve(process.env.TSANIM_DIR ?? join(site, "..", "..", "git", "clj-three-demo", "ts"));
const target = join(site, "public", "tsanim");

if (!existsSync(join(engine, "tools", "build.mjs"))) {
    console.error(`sync-tsanim: no tsanim engine at ${engine}\nSet TSANIM_DIR to the engine's ts/ folder.`);
    process.exit(1);
}

const build = spawnSync(process.execPath, ["tools/build.mjs"], { cwd: engine, stdio: "inherit" });
if (build.status !== 0) process.exit(build.status ?? 1);

rmSync(target, { recursive: true, force: true });
cpSync(join(engine, "dist"), target, { recursive: true });

// Nothing private may be published with the site. The words to block (a company or internal name) are not kept
// in the repository: list them one per line in temp/blocklist.txt (git ignores temp/) or set SYNC_BLOCKLIST="a,b".
const listFile = join(site, "temp", "blocklist.txt");
const words = [...(process.env.SYNC_BLOCKLIST ?? "").split(","), ...(existsSync(listFile) ? readFileSync(listFile, "utf8").split(/\r?\n/) : [])].map((w) => w.trim()).filter(Boolean);
const banned = words.map((w) => new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
if (!banned.length) console.warn("sync-tsanim: no blocklist configured, so nothing was checked for private words (see temp/blocklist.txt)");
const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
const textFile = /\.(js|mjs|ts|html|css|json|txt|md|svg)$/i;
const hits = walk(target).filter((f) => textFile.test(f) && banned.some((re) => re.test(readFileSync(f, "utf8"))));
if (hits.length) {
    rmSync(target, { recursive: true, force: true });
    console.error(`sync-tsanim: refusing to publish, a blocked word was found in:\n${hits.join("\n")}`);
    process.exit(1);
}
console.log(`sync-tsanim: copied ${walk(target).length} files from ${engine} to public/tsanim/`);
