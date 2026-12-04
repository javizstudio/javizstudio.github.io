// Every incident must break the setup, stay broken on its own, and be fixable with its solve steps.
// Run with: npm run test:k8s
import { INCIDENTS, incidentHost, runSteps } from "./incidents";

let failed = 0;
for (const seed of [11, 42]) {
    for (const inc of INCIDENTS) {
        const { host, shell } = incidentHost(inc, seed);
        let fixedEarly = inc.fixed(host);
        for (let i = 0; i < 30 && !fixedEarly; i++) {
            host.tick();
            fixedEarly = inc.fixed(host);
        }
        runSteps(shell, inc.solve);
        let ok = inc.fixed(host);
        for (let i = 0; i < 80 && !ok; i++) {
            host.tick();
            ok = inc.fixed(host);
        }
        const good = !fixedEarly && ok;
        if (!good) failed++;
        console.log(`${good ? "✓" : "✗"} docker incident ${inc.id} (seed ${seed})${fixedEarly ? " (fixed itself without help)" : ""}${ok ? "" : " (solve didn't fix it)"}`);
    }
}
process.exit(failed ? 1 : 0);
