// Plays every Docker Captain mission's solve steps on a fresh laptop and checks each goal is reached.
import { DockerHost, DockerShell } from "@/lib/docker-sim";
import { missions } from "./missions";
import { solveMission } from "./game";

let failed = 0;
const ids = missions.map((m) => m.id);
const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
if (dupes.length) {
    failed++;
    console.log(`✗ duplicate mission ids: ${dupes.join(", ")}`);
}
for (const seed of [1, 2, 3]) {
    const shell = new DockerShell(new DockerHost({ seed }));
    let ok = true;
    for (const [i, m] of missions.entries()) {
        if (!solveMission(shell, m)) {
            failed++;
            ok = false;
            console.log(`✗ seed ${seed} mission ${i + 1} ${m.id}`);
            break;
        }
    }
    if (ok) console.log(`✓ seed ${seed}: all ${missions.length} Docker missions solvable`);
}
process.exit(failed ? 1 : 0);
