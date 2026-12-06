// Plays every AWS Captain mission's solve steps on a fresh account and checks each goal is reached.
// Also checks the question bank: unique ids, valid answers, and that every round's questions exist.
import { AwsAccount, AwsShell } from "@/lib/aws-sim";
import { missions } from "./missions";
import { solveMission } from "./game";
import { QUESTIONS } from "./questions";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const ids = missions.map((m) => m.id);
for (const d of ids.filter((id, i) => ids.indexOf(id) !== i)) fail(`duplicate mission id ${d}`);
const qids = QUESTIONS.map((q) => q.id);
for (const d of qids.filter((id, i) => qids.indexOf(id) !== i)) fail(`duplicate question id ${d}`);
for (const q of QUESTIONS) for (const k of Array.isArray(q.answer) ? q.answer : [q.answer]) if (k < 0 || k >= q.options.length) fail(`question ${q.id} has a bad answer index`);
for (const m of missions) for (const id of m.round?.ids ?? []) if (!qids.includes(id)) fail(`mission ${m.id} uses unknown question ${id}`);
for (const m of missions) if (m.quiz.answer >= m.quiz.options.length) fail(`mission ${m.id} quiz answer out of range`);

for (const seed of [1, 2, 3]) {
    const shell = new AwsShell(new AwsAccount({ seed }));
    let ok = true;
    for (const [i, m] of missions.entries()) {
        if (!solveMission(shell, m)) {
            fail(`seed ${seed} mission ${i + 1} ${m.id}`);
            ok = false;
            break;
        }
    }
    if (ok) console.log(`✓ seed ${seed}: all ${missions.length} AWS missions solvable`);
}
console.log(`  ${QUESTIONS.length} questions in the bank`);
process.exit(failed ? 1 : 0);
