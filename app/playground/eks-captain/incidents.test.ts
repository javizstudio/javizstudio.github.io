// Every incident must break the setup, stay broken on its own, and be fixable with its solve steps.
// Run with: npm run test:k8s
import { INCIDENTS, incidentCluster, runSteps } from "./incidents";

let failed = 0;
for (const inc of INCIDENTS) {
    const { cluster, shell } = incidentCluster(inc, 11);
    let fixedEarly = inc.fixed(cluster);
    for (let i = 0; i < 20 && !fixedEarly; i++) {
        cluster.tick();
        fixedEarly = inc.fixed(cluster);
    }
    runSteps(shell, inc.solve);
    let ok = inc.fixed(cluster);
    for (let i = 0; i < 80 && !ok; i++) {
        cluster.tick();
        ok = inc.fixed(cluster);
    }
    const good = !fixedEarly && ok;
    if (!good) failed++;
    console.log(`${good ? "✓" : "✗"} incident ${inc.id}${fixedEarly ? " (fixed itself without help)" : ""}${ok ? "" : " (solve didn't fix it)"}`);
}
process.exit(failed ? 1 : 0);
