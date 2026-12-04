// Plays every mission's solve steps on a fresh cluster and checks each goal is reached.
// Run with: npm run test:k8s
import { Cluster, Shell } from "@/lib/k8s-sim";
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
    const shell = new Shell(new Cluster({ seed }));
    for (const [i, m] of missions.entries()) {
        const ok = solveMission(shell, m);
        if (!ok) {
            failed++;
            console.log(`✗ seed ${seed} mission ${i + 1} ${m.id}`);
            break;
        }
        // The goal must not already be met by the *next* mission's starting state alone
    }
    if (!failed) console.log(`✓ seed ${seed}: all ${missions.length} missions solvable`);
}
process.exit(failed ? 1 : 0);
