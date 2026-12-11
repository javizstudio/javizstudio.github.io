// Checked against:
//  - Java Language Specification SE 21, chapter 17 (threads, locks, memory model, 17.3 sleep has no synchronization semantics):
//      https://docs.oracle.com/javase/specs/jls/se21/html/jls-17.html
//  - java.util.concurrent package summary, "Memory Consistency Properties" (happens-before edges):
//      https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/package-summary.html
//  - Object.wait(long, int): wait inside a while loop, spurious wakeups, notify picks "arbitrarily":
//      https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/Object.html
//  - ConcurrentHashMap.computeIfAbsent: atomic, function invoked at most once per call when the key is absent:
//      https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html
//  - CompletableFuture: join() throws CompletionException, get() throws ExecutionException, exceptionally():
//      https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/CompletableFuture.html
//  - JEP 444 Virtual Threads (Java 21): pinned inside synchronized blocks and native calls, use semaphores to limit concurrency:
//      https://openjdk.org/jeps/444
//  - JEP 491 Synchronize Virtual Threads without Pinning (Java 24): monitors no longer pin, native frames still do:
//      https://openjdk.org/jeps/491
//  - AtomicInteger, ReentrantLock, Semaphore, CountDownLatch, ExecutorService API pages in the same java.util.concurrent package.
import { explore, runSchedule, type Explored, type Outcome, type Program, type Run } from "./engine";
import { SCENARIOS, defaultSettings, type Settings } from "./scenarios";
import type { Rank, SimMission, SimWorld } from "../components/sim/types";

export const WORLDS: SimWorld[] = [
    { icon: "🏁", title: "Race conditions", summary: "Two threads, one variable, wrong answers." },
    { icon: "🔒", title: "Monitors and synchronized", summary: "One thread at a time, but only with the right lock." },
    { icon: "👁", title: "Visibility and volatile", summary: "A write that other threads never see." },
    { icon: "⚛", title: "Atomics and CAS", summary: "Lock-free updates and their traps." },
    { icon: "💀", title: "Deadlock", summary: "Threads that wait for each other forever." },
    { icon: "📣", title: "wait, notify and queues", summary: "Producers and consumers." },
    { icon: "🧰", title: "java.util.concurrent", summary: "Pools, futures, latches, semaphores, maps." },
    { icon: "⚡", title: "Futures and virtual threads", summary: "CompletableFuture, Java 21 and Java 24." },
    { icon: "🛡", title: "Safe patterns", summary: "Share less, or share things that cannot change." },
];

export type Start = { s: Settings; order: string[] };
export type CheckCtx = { run: Run | null; ex: Explored | null; prog: Program };
export type Mission = SimMission & {
    scenario: string;
    /** Settings the player may change */
    controls: string[];
    /** Settings that are fixed for this mission (they differ from the scenario defaults) */
    fixed: Settings;
    /** Only these values are offered in a dropdown (default: all) */
    options?: Record<string, string[]>;
    /** schedule: the player's ordering is run. explore: every interleaving is tried. */
    mode: "schedule" | "explore";
    hint: string;
    start: Start;
    solution: Start;
    check: (c: CheckCtx) => string | null;
};

// ---------------------------------------------------------------- helpers
const progOf = (id: string, s: Settings) => SCENARIOS[id].build({ ...defaultSettings(SCENARIOS[id]), ...s });
export const allOutcomes = (ex: Explored): Outcome[] => [...ex.outcomes, ...(ex.hang ? [ex.hang] : [])];

/** The shortest schedule that reaches an outcome (found by the explorer, used as the "do it for me" answer) */
const pick = (id: string, s: Settings, pred: (o: Outcome) => boolean): string[] => {
    const o = allOutcomes(explore(progOf(id, s))).find(pred);
    if (!o) throw new Error(`no outcome for ${id} ${JSON.stringify(s)}`);
    return o.example;
};
/** Everyone runs to the end, one after the other */
export function serialOrder(p: Program): string[] {
    if (p.threads.length > 8) return [];
    return p.threads.flatMap((t) => Array.from({ length: p.codes[t.code].steps.length }, () => t.id));
}
const serial = (id: string, s: Settings) => serialOrder(progOf(id, s));

const allGood = (ex: Explored | null, extra?: (o: Outcome) => string | null): string | null => {
    if (!ex) return "Press 🔎 Explore all.";
    if (ex.truncated) return "That program is too big to explore completely.";
    for (const o of allOutcomes(ex)) {
        if (o.kind !== "good") return `Not yet: this can still happen: ${o.label}. Click it in the results to watch how.`;
        const e = extra?.(o);
        if (e) return e;
    }
    return null;
};
const tickOf = (o: Outcome) => Number(/tick (\d+)/.exec(o.label)?.[1] ?? NaN);
const noDeadlock = (ex: Explored | null): string | null => {
    if (!ex) return "Press 🔎 Explore all.";
    const o = allOutcomes(ex).find((x) => x.kind === "deadlock" || x.kind === "stuck" || x.kind === "hang");
    return o ? `Not yet: this can still happen: ${o.label}.` : null;
};

const m = (x: Omit<Mission, "fixed" | "mode"> & { fixed?: Settings; mode?: Mission["mode"] }): Mission => ({ fixed: {}, mode: "explore", ...x });

// ---------------------------------------------------------------- the course
export const missions: Mission[] = [
    // ---------- World 1: races
    m({
        id: "lost-update", world: 0, icon: "🧮", title: "The lost update", scenario: "counter", controls: [], mode: "schedule",
        fixed: { threads: "2", incs: "1", guard: "none" },
        story: "Two threads each run count++ once. count starts at 0, so the answer should be 2. But count++ is really three steps: read, add 1, write.",
        goal: "Order the steps so the final count is 1.",
        hint: "Let A read count. Then let B read count too, before A writes anything. Both will write 1.",
        learned: "count++ is read, add, write. If two threads read the same old value, one update is lost.",
        start: { s: {}, order: serial("counter", { guard: "none" }) },
        solution: { s: {}, order: pick("counter", { guard: "none" }, (o) => o.label === "count = 1") },
        check: ({ run }) => (run!.final.mem.count === 1 ? null : `The count is ${run!.final.mem.count}. Both threads must read before either one writes.`),
        quiz: { question: "Why can count++ lose an update?", options: ["It is three steps (read, add, write) and threads can interleave between them", "The JVM forgets values at random", "int is too small for two threads"], answer: 0 },
    }),
    m({
        id: "smallest-total", world: 0, icon: "📉", title: "How low can it go?", scenario: "counter", controls: [], mode: "schedule",
        fixed: { threads: "2", incs: "2", guard: "none" },
        story: "Now each of the two threads runs count++ twice. The right answer is 4. Press 🔎 Explore all to see every result that can happen.",
        goal: "Find an interleaving that ends with the smallest possible count.",
        hint: "Look at the results list. The smallest count is 2. Click it to see a schedule, or build one: let each thread read 0, then let both finish with their last write.",
        learned: "With 2 threads and 2 increments each, the count can end at 2, 3 or 4. Exploring every interleaving shows the whole range.",
        start: { s: {}, order: serial("counter", { guard: "none", incs: "2" }) },
        solution: { s: {}, order: pick("counter", { guard: "none", incs: "2" }, (o) => o.label === "count = 2") },
        check: ({ run }) => (run!.final.mem.count === 2 ? null : `The count is ${run!.final.mem.count}. The smallest possible is lower than that.`),
        quiz: { question: "Two threads each do count++ twice, with no protection. Which final values are possible?", options: ["Only 4", "2, 3 or 4", "Only 1 or 4"], answer: 1 },
    }),
    m({
        id: "cash-machines", world: 0, icon: "🏧", title: "Check, then act", scenario: "withdraw", controls: [], mode: "schedule",
        fixed: { guard: "none" },
        story: "An account holds 100. Each cash machine checks if the balance is at least 80 and then pays out 80. That is a check followed by an act. Another thread can change things in between.",
        goal: "Make the bank pay out 160 in total.",
        hint: "Let A read the balance and let B read it too. Both see 100, so both pass the check.",
        learned: "Check-then-act is a race. The check can be true when you look and false when you act.",
        start: { s: {}, order: serial("withdraw", {}) },
        solution: { s: {}, order: pick("withdraw", {}, (o) => o.label.includes("paid out = 160")) },
        check: ({ run }) => (run!.final.mem.paid === 160 ? null : `The bank paid out ${run!.final.mem.paid}. Let both machines pass the check before either one updates the balance.`),
        quiz: { question: "What is wrong with: if (balance >= 80) { balance -= 80; }?", options: ["The check and the update are separate steps, so they are not atomic together", "balance should be a double", "if statements are not allowed in threads"], answer: 0 },
    }),
    m({
        id: "lazy-singleton", world: 0, icon: "🪞", title: "The lazy singleton", scenario: "singleton", controls: ["guard"], fixed: {},
        story: "getInstance() builds the object the first time it is called. Two threads call it at the same time. The constructor must run exactly once.",
        goal: "Pick the protection so the constructor runs once in every interleaving.",
        hint: "Use the same lock in both threads: synchronized getInstance(). Make sure it is a lock they share.",
        learned: "Lazy initialization is check-then-act. Use one shared lock. Double-checked locking also works, but only with a volatile field.",
        start: { s: { guard: "none" }, order: [] },
        solution: { s: { guard: "sync" }, order: [] },
        check: ({ ex }) => allGood(ex),
        quiz: { question: "Making the instance field volatile (and nothing else) fixes the lazy singleton. True?", options: ["True: volatile makes the check safe", "False: two threads can both see null and both build it", "True, but only on Java 21"], answer: 1 },
    }),
    // ---------- World 2: monitors
    m({
        id: "fix-with-synchronized", world: 1, icon: "🔧", title: "Fix it with synchronized", scenario: "counter", controls: ["guard"], fixed: { threads: "2", incs: "2" },
        options: { guard: ["none", "volatile", "syncWrite", "sync", "lock"] },
        story: "The counter from World 1 loses updates. Make the read, add and write one unit that only one thread can run at a time.",
        goal: "Pick a protection so the count is 4 in every interleaving.",
        hint: "synchronized (SHARED_LOCK) around all three steps. ReentrantLock also works.",
        learned: "A lock must cover the whole read-modify-write. Guarding only the write does not help.",
        start: { s: { guard: "none" }, order: [] },
        solution: { s: { guard: "sync" }, order: [] },
        check: ({ ex }) => allGood(ex),
        quiz: { question: "What does synchronized guarantee besides mutual exclusion?", options: ["Visibility: what one thread wrote before unlock is seen by the next thread that locks", "Fairness between threads", "That no exception can happen"], answer: 0 },
    }),
    m({
        id: "wrong-lock", world: 1, icon: "🗝", title: "The wrong lock", scenario: "counter", controls: ["guard"], fixed: { threads: "2", incs: "1" },
        options: { guard: ["syncInst", "syncNew", "sync", "syncStatic"] },
        story: "All of these use synchronized, but a lock only works when threads compete for the same object. Check which monitor each version uses.",
        goal: "Find a protection that is always correct.",
        hint: "A synchronized instance method locks 'this'. If every thread has its own object, nobody waits. new Object() is different every time too.",
        learned: "synchronized only excludes other threads that lock the SAME object. A static method locks the Class object, which is shared.",
        start: { s: { guard: "syncNew" }, order: [] },
        solution: { s: { guard: "sync" }, order: [] },
        check: ({ ex }) => allGood(ex),
        quiz: { question: "Two threads each call synchronized increment() on their own Counter object. Do they block each other?", options: ["Yes, synchronized is global", "No, each object has its own monitor", "Only if the method is static"], answer: 1 },
    }),
    m({
        id: "finally-unlock", world: 1, icon: "🧯", title: "Always unlock", scenario: "lockfinally", controls: ["style"], fixed: {},
        story: "Thread A takes a lock and then work() throws an exception. Thread B needs the same lock. What happens to the lock?",
        goal: "Make sure B always finishes.",
        hint: "With ReentrantLock, put unlock() in a finally block. synchronized does this for you.",
        learned: "synchronized releases its monitor when an exception leaves the block. A ReentrantLock must be unlocked in finally.",
        start: { s: { style: "nofinally" }, order: [] },
        solution: { s: { style: "finally" }, order: [] },
        check: ({ ex }) => allGood(ex),
        quiz: { question: "A thread throws inside lock.lock(); work(); lock.unlock(); and nothing catches it. What happens to the lock?", options: ["It is released automatically", "It stays locked and other threads wait forever", "The JVM unlocks it after 1 second"], answer: 1 },
    }),
    // ---------- World 3: visibility
    m({
        id: "stop-flag", world: 2, icon: "🚩", title: "The flag nobody sees", scenario: "stopflag", controls: ["flag"], fixed: {},
        options: { flag: ["plain", "sleep", "syncWriter", "volatile", "atomic", "sync"] },
        story: "A worker loops until main sets stop = true. In the teaching model a thread can keep reading its own old copy of a plain field. Press 🔎 Explore all and look for ♾.",
        goal: "Make sure the worker always stops.",
        hint: "Mark the flag volatile (or use AtomicBoolean). A synchronized setter alone is not enough: the reader needs a happens-before edge too.",
        learned: "A plain field gives no visibility guarantee. volatile makes a write visible to later reads. Thread.sleep does not (JLS 17.3).",
        start: { s: { flag: "plain" }, order: [] },
        solution: { s: { flag: "volatile" }, order: [] },
        check: ({ ex }) => noDeadlock(ex),
        quiz: { question: "The loop is while (!stop) { Thread.sleep(1); } and stop is a plain boolean. Is it safe?", options: ["Yes, sleep refreshes the cache", "No: sleep has no synchronization semantics, so the loop may never see the write", "Yes, but only on one CPU"], answer: 1 },
    }),
    m({
        id: "happens-before", world: 2, icon: "🔗", title: "Happens-before", scenario: "publish", controls: ["ready", "data"], fixed: {},
        story: "A writer sets data = 42 and then ready = true. The reader had read data earlier, so it holds an old copy. It waits for ready and then reads data.",
        goal: "Make the reader always see 42 and never hang.",
        hint: "Make ready volatile. The volatile write happens-before the volatile read, so everything written before it becomes visible.",
        learned: "A volatile write to ready, followed by a volatile read, also publishes every plain write made before it. Making only data volatile does not help.",
        start: { s: { ready: "plain", data: "plain" }, order: [] },
        solution: { s: { ready: "volatile", data: "plain" }, order: [] },
        check: ({ ex }) => allGood(ex),
        quiz: { question: "Which of these creates a happens-before edge?", options: ["A volatile write, then a read of the same field", "Calling Thread.sleep() in both threads", "Printing to the console"], answer: 0 },
    }),
    m({
        id: "volatile-not-atomic", world: 2, icon: "🌀", title: "volatile is not atomic", scenario: "counter", controls: [], mode: "schedule",
        fixed: { threads: "2", incs: "2", guard: "volatile" },
        story: "Now count is volatile. Every read sees the latest write. Surely count++ is safe now? Two threads each add 2, so the answer should be 4.",
        goal: "Show that volatile is not enough: end with a count below 4.",
        hint: "volatile makes single reads and writes visible, but read-add-write is still three steps. Let both threads read the same value.",
        learned: "volatile gives visibility, not atomicity. count++ on a volatile int still loses updates. Use AtomicInteger or a lock.",
        start: { s: {}, order: serial("counter", { guard: "volatile", incs: "2" }) },
        solution: { s: {}, order: pick("counter", { guard: "volatile", incs: "2" }, (o) => o.label === "count = 2") },
        check: ({ run }) => (run!.final.mem.count < 4 ? null : "The count is 4. Make the two threads read the same value before either writes."),
        quiz: { question: "When is volatile enough?", options: ["For a flag that one thread writes and others read", "For count++ from many threads", "For any shared int"], answer: 0 },
    }),
    // ---------- World 4: atomics
    m({
        id: "atomic-integer", world: 3, icon: "⚛", title: "AtomicInteger", scenario: "counter", controls: ["guard"], fixed: { threads: "2", incs: "2" },
        options: { guard: ["atomicSplit", "atomic", "volatile"] },
        story: "AtomicInteger does the read-add-write as one hardware step. But you must use the right method.",
        goal: "Pick the version that always ends at 4.",
        hint: "incrementAndGet() is one atomic step. get() followed by set() is two separate steps.",
        learned: "incrementAndGet is atomic. count.set(count.get() + 1) has the same race as a plain int.",
        start: { s: { guard: "atomicSplit" }, order: [] },
        solution: { s: { guard: "atomic" }, order: [] },
        check: ({ ex }) => allGood(ex),
        quiz: { question: "Which line is a safe increment?", options: ["count.set(count.get() + 1)", "count.incrementAndGet()", "count = count + 1 on an AtomicInteger field reference"], answer: 1 },
    }),
    m({
        id: "cas-loop", world: 3, icon: "🔁", title: "The CAS retry loop", scenario: "casloop", controls: [], mode: "schedule", fixed: { threads: "2" },
        story: "compareAndSet(old, new) writes only if the value is still old. If another thread got there first it fails, and the loop tries again. No lock needed.",
        goal: "Order the steps so one thread's CAS fails and retries. The final count must still be 2.",
        hint: "Let A and B both read count (0). Let A do its CAS first. Then B's CAS fails because the value is now 1.",
        learned: "A CAS loop is optimistic: try, and if someone interfered, read again and retry. The result is always correct, and it never blocks.",
        start: { s: {}, order: serial("casloop", {}) },
        solution: { s: {}, order: pick("casloop", {}, (o) => o.label.includes("retries = 1")) },
        check: ({ run }) => (run!.final.mem.count === 2 && run!.final.mem.retries >= 1 ? null : run!.final.mem.retries === 0 ? "Nobody had to retry. Let both threads read before either one does its CAS." : `The count is ${run!.final.mem.count}.`),
        quiz: { question: "A CAS fails. What does the loop do?", options: ["Throws an exception", "Reads the current value and tries again", "Waits for a lock"], answer: 1 },
    }),
    m({
        id: "aba", world: 3, icon: "🎭", title: "The ABA problem", scenario: "aba", controls: ["stamp"], fixed: {},
        story: "A slow thread reads A and plans to swap A for X. Meanwhile a fast thread changes A to B and back to A. The slow thread's CAS sees A and succeeds, but the world changed.",
        goal: "Make the swap safe against ABA.",
        hint: "Compare a version stamp as well as the value: AtomicStampedReference.",
        learned: "CAS only asks 'is it still the same value?'. If a value can go A, B, A, the answer may be yes when it should be no. A stamp or version counter fixes that.",
        start: { s: { stamp: "ref" }, order: [] },
        solution: { s: { stamp: "stamped" }, order: [] },
        check: ({ ex }) => allGood(ex),
        quiz: { question: "What does AtomicStampedReference add to compareAndSet?", options: ["A timeout", "A version stamp that is compared too", "A lock"], answer: 1 },
    }),
    // ---------- World 5: deadlock
    m({
        id: "make-deadlock", world: 4, icon: "💀", title: "Make a deadlock", scenario: "transfer", controls: [], mode: "schedule",
        fixed: { n: "2", order: "ring", style: "sync" },
        story: "Thread A takes lock a and then b. Thread B takes b and then a. Each needs the lock the other holds.",
        goal: "Order the steps so the program deadlocks.",
        hint: "Let A take a. Let B take b. Now A wants b and B wants a.",
        learned: "A deadlock needs a cycle: A waits for B, and B waits for A. The lock graph shows it.",
        start: { s: {}, order: serial("transfer", { n: "2", order: "ring", style: "sync" }) },
        solution: { s: {}, order: pick("transfer", { n: "2" }, (o) => o.kind === "deadlock") },
        check: ({ run }) => (run!.end.kind === "deadlock" ? null : "No deadlock. Each thread must take its first lock before either takes its second."),
        quiz: { question: "Which is NOT needed for a deadlock?", options: ["A thread holding one lock while waiting for another", "A cycle of waiting threads", "More than 4 CPU cores"], answer: 2 },
    }),
    m({
        id: "three-way", world: 4, icon: "🔺", title: "Find it with exhaustive search", scenario: "transfer", controls: ["n"], fixed: { order: "ring", style: "sync" },
        story: "With 3 threads there are hundreds of interleavings. Nobody finds a bad one by hand. The explorer tries all of them.",
        goal: "Set 3 threads, press 🔎 Explore all, and find the deadlock with all three threads in the cycle.",
        hint: "Choose '3 threads' in the dropdown and press Explore all. Click the 💀 result to watch it.",
        learned: "Exhaustive search finds rare interleavings. It only works for small programs, because the number of interleavings grows very fast.",
        start: { s: { n: "2" }, order: [] },
        solution: { s: { n: "3" }, order: [] },
        check: ({ ex }) => (!ex ? "Press 🔎 Explore all." : ex.outcomes.some((o) => o.kind === "deadlock" && o.label.includes("Thread C")) ? null : "No three-thread deadlock yet. Set 3 threads and explore again."),
        quiz: { question: "Why is exhaustive search only used on tiny programs?", options: ["The number of interleavings explodes as steps and threads are added", "Java forbids it", "Deadlocks only happen in tiny programs"], answer: 0 },
    }),
    m({
        id: "lock-order", world: 4, icon: "📏", title: "Lock ordering", scenario: "transfer", controls: ["order"], fixed: { n: "3", style: "sync" },
        story: "The standard cure: give every lock a number and always take the lower number first. Then no cycle can form.",
        goal: "Choose the lock order that never deadlocks.",
        hint: "Pick 'everybody takes the lower lock first'.",
        learned: "If all threads take locks in one global order, a wait cycle is impossible.",
        start: { s: { order: "ring" }, order: [] },
        solution: { s: { order: "sorted" }, order: [] },
        check: ({ ex }) => noDeadlock(ex),
        quiz: { question: "Thread 1 locks a then b. Thread 2 locks a then b. Can they deadlock?", options: ["Yes, always", "No, both use the same order", "Only with 3 threads"], answer: 1 },
    }),
    m({
        id: "trylock", world: 4, icon: "⏲", title: "tryLock and livelock", scenario: "transfer", controls: ["style"], fixed: { n: "2", order: "ring" },
        story: "Instead of waiting for ever, tryLock() gives up when the lock is busy. But what do you do next? Retrying at once can make both threads back off and retry in lockstep.",
        goal: "Choose a style where every interleaving ends: no deadlock and no livelock.",
        hint: "Give up (time out) instead of retrying at once. The caller can retry later.",
        learned: "tryLock with a timeout avoids deadlock. Retrying at once can livelock: both threads keep running but make no progress.",
        start: { s: { style: "sync" }, order: [] },
        solution: { s: { style: "tryTimeout" }, order: [] },
        check: ({ ex }) => noDeadlock(ex),
        quiz: { question: "What is a livelock?", options: ["Threads blocked forever on locks", "Threads that keep running and reacting to each other but make no progress", "A thread that runs too fast"], answer: 1 },
    }),
    // ---------- World 6: wait / notify
    m({
        id: "lost-notify", world: 5, icon: "📭", title: "The lost notify", scenario: "lostnotify", controls: ["style"], fixed: {},
        story: "One thread waits for a signal. The other sends notify(). If notify() runs first, nobody is waiting and the signal is lost.",
        goal: "Make the waiter always finish.",
        hint: "Keep the state in a variable. The waiter checks it in a while loop before it waits.",
        learned: "notify has no memory. Always pair wait/notify with a state variable, and check it inside the lock.",
        start: { s: { style: "bare" }, order: [] },
        solution: { s: { style: "flag" }, order: [] },
        check: ({ ex }) => allGood(ex),
        quiz: { question: "notify() is called when no thread is waiting. What happens?", options: ["It is remembered for the next wait()", "Nothing, the signal is lost", "An exception is thrown"], answer: 1 },
    }),
    m({
        id: "if-vs-while", world: 5, icon: "🔄", title: "if is not enough", scenario: "pc", controls: [], mode: "schedule",
        fixed: { shape: "p1c2", check: "if", signal: "notify", spurious: "off" },
        story: "A producer puts 2 items. Two consumers each take one. They use if (empty) wait(). A woken consumer must compete for the lock again, and another consumer may take the item first.",
        goal: "Order the steps so a consumer takes an item from an empty buffer.",
        hint: "Let consumer 1 wait. Let the producer add one item and notify. Before consumer 1 wakes, let consumer 2 take the item. Then consumer 1 wakes and takes from nothing.",
        learned: "After wait() returns the condition may be false again. Always check it in a while loop.",
        start: { s: {}, order: serial("pc", { shape: "p1c2", check: "if" }) },
        solution: { s: {}, order: pick("pc", { shape: "p1c2", check: "if" }, (o) => o.kind === "bad") },
        check: ({ run }) => (run!.final.viol ? null : "No harm done yet. Wake a consumer after another consumer has already taken the item."),
        quiz: { question: "Why does the Javadoc say to call wait() in a loop?", options: ["It is faster", "The condition may be false after waking (another thread took it, or a spurious wakeup)", "wait() only works in loops"], answer: 1 },
    }),
    m({
        id: "spurious", world: 5, icon: "👻", title: "Spurious wakeups", scenario: "pc", controls: ["check"], fixed: { shape: "p1c1", signal: "notify", spurious: "on" },
        story: "The Java docs say a waiting thread can wake up without any notify. Rare, but allowed. Here is a single consumer, and spurious wakeups are switched on.",
        goal: "Choose the waiting style that is safe in every interleaving.",
        hint: "while (count == 0) wait();",
        learned: "A spurious wakeup is allowed by the specification. Only a while loop that rechecks the condition is correct.",
        start: { s: { check: "if" }, order: [] },
        solution: { s: { check: "while" }, order: [] },
        check: ({ ex }) => allGood(ex),
        quiz: { question: "A thread wakes from wait() but nobody called notify. What is true?", options: ["That is a JVM bug", "The spec allows it, so recheck the condition", "It only happens on Windows"], answer: 1 },
    }),
    m({
        id: "notify-all", world: 5, icon: "📢", title: "notify or notifyAll", scenario: "pc", controls: ["signal"], fixed: { shape: "p2c2", check: "while", spurious: "off" },
        story: "Producers and consumers wait on the same object. notify() wakes ONE waiter, chosen arbitrarily. It can pick a thread of the wrong kind, and then everybody is asleep.",
        goal: "Choose the signal so nobody is ever stuck.",
        hint: "notifyAll() wakes everyone. Each thread rechecks its own condition.",
        learned: "When different kinds of threads wait on one monitor, use notifyAll (or separate Conditions). notify can wake the wrong thread.",
        start: { s: { signal: "notify" }, order: [] },
        solution: { s: { signal: "notifyAll" }, order: [] },
        check: ({ ex }) => allGood(ex),
        quiz: { question: "Which can fix a lost wakeup between producers and consumers sharing one monitor?", options: ["notifyAll() with while loops", "A longer sleep", "Making count volatile"], answer: 0 },
    }),
    // ---------- World 7: java.util.concurrent
    m({
        id: "pool-size", world: 6, icon: "🏊", title: "A fixed thread pool", scenario: "pool", controls: ["size", "shutdown"], fixed: {},
        story: "Main submits 4 tasks of 3 ticks each. Workers take tasks from a queue. Look at the queue in the memory view. Also: a pool that is never shut down keeps its threads alive.",
        goal: "Finish all four tasks by tick 6 and let the program end.",
        hint: "Two workers need 2 rounds of 3 ticks. And call shutdown() so the workers stop.",
        learned: "A fixed pool runs at most N tasks at once. The rest wait in the queue. Call shutdown() or the worker threads keep the JVM alive.",
        start: { s: { size: "1", shutdown: "no" }, order: [] },
        solution: { s: { size: "2", shutdown: "yes" }, order: [] },
        check: ({ ex }) => allGood(ex, (o) => (tickOf(o) > 6 ? `Too slow: ${o.label}. Aim for tick 6 or earlier.` : null)),
        quiz: { question: "A fixed pool of 2 gets 5 tasks. What happens to tasks 3, 4 and 5?", options: ["They run at once on new threads", "They wait in the queue", "They are dropped"], answer: 1 },
    }),
    m({
        id: "future-get", world: 6, icon: "📬", title: "Future.get() blocks", scenario: "futures", controls: ["style"], fixed: {},
        story: "Main wants two prices. Each lookup takes 5 ticks. get() waits until the result is ready. Where you call it matters.",
        goal: "Get the sum 30 by tick 5.",
        hint: "Submit both tasks first. Only then call get().",
        learned: "Future.get() blocks the caller. Submit all the work first, then collect the results.",
        start: { s: { style: "seq" }, order: [] },
        solution: { s: { style: "par" }, order: [] },
        check: ({ ex }) => allGood(ex, (o) => (tickOf(o) > 5 ? `The sum is right but it took until tick ${tickOf(o)}. Start both lookups before you wait.` : null)),
        quiz: { question: "submit(a); get(); submit(b); get(); on a pool of 2 takes how long if each task takes 5?", options: ["5", "10", "2.5"], answer: 1 },
    }),
    m({
        id: "latch", world: 6, icon: "🚦", title: "CountDownLatch", scenario: "latch", controls: ["count"], fixed: {},
        story: "Three workers each add one result. Main must read the results only after all three are in. A latch starts at N, each worker counts it down, and await() waits for 0.",
        goal: "Make main always see 3 results and never wait for ever.",
        hint: "The latch count must equal the number of workers: 3.",
        learned: "countDown() happens-before the return of await(). Match the count to the number of events. Too low and main goes early. Too high and it waits for ever.",
        start: { s: { count: "none" }, order: [] },
        solution: { s: { count: "3" }, order: [] },
        check: ({ ex }) => allGood(ex),
        quiz: { question: "A latch is created with count 4 but only 3 workers call countDown(). What does await() do?", options: ["Returns after 3", "Waits for ever", "Throws an exception"], answer: 1 },
    }),
    m({
        id: "semaphore", world: 6, icon: "🎟", title: "A connection pool", scenario: "sempool", controls: ["permits"], fixed: {},
        story: "The database allows 2 connections at a time. Four clients each use one for 2 ticks. A Semaphore hands out permits.",
        goal: "Never use more than 2 connections, and finish by tick 4.",
        hint: "Use exactly 2 permits. 1 permit is safe but slow. 3 or more is too many.",
        learned: "Semaphore(n) lets at most n threads in at once. It limits concurrency without a pool of threads.",
        start: { s: { permits: "1" }, order: [] },
        solution: { s: { permits: "2" }, order: [] },
        check: ({ ex }) => allGood(ex, (o) => (tickOf(o) > 4 ? `Safe but slow: ${o.label}. Let two clients in at once.` : null)),
        quiz: { question: "How do you let at most 20 threads call a slow service at once?", options: ["A Semaphore with 20 permits", "A synchronized block", "Thread.sleep(20)"], answer: 0 },
    }),
    m({
        id: "chm-compound", world: 6, icon: "🗺", title: "Safe map, unsafe update", scenario: "cmap", controls: ["impl"], fixed: {},
        story: "Each call on a synchronized map or a ConcurrentHashMap is thread-safe. But get() followed by put() is two calls. The pair is not atomic.",
        goal: "Pick the update that always counts 2.",
        hint: "Either lock around the pair yourself, or use one atomic call like merge().",
        learned: "Thread-safe parts do not make a thread-safe whole. Use atomic methods (merge, compute, putIfAbsent) or lock around the compound action.",
        start: { s: { impl: "chmGetPut" }, order: [] },
        solution: { s: { impl: "chmMerge" }, order: [] },
        check: ({ ex }) => allGood(ex),
        quiz: { question: "ConcurrentHashMap: map.put(k, map.get(k) + 1) from two threads. Result?", options: ["Always correct, the map is concurrent", "Can lose an update", "Throws ConcurrentModificationException"], answer: 1 },
    }),
    m({
        id: "compute-if-absent", world: 6, icon: "🏭", title: "Build the value once", scenario: "cache", controls: ["impl"], fixed: {},
        story: "Two threads ask for the same missing key. Building the value is slow, so it should happen only once.",
        goal: "Pick the call that builds the value exactly once.",
        hint: "computeIfAbsent runs the function at most once per call when the key is absent, and it does it atomically.",
        learned: "putIfAbsent(k, build()) builds the value before the call, so it can build twice. computeIfAbsent builds inside the atomic step.",
        start: { s: { impl: "containsPut" }, order: [] },
        solution: { s: { impl: "computeIfAbsent" }, order: [] },
        check: ({ ex }) => allGood(ex),
        quiz: { question: "Why can map.putIfAbsent(k, build(k)) still build twice?", options: ["build(k) is evaluated before putIfAbsent runs", "putIfAbsent is not atomic", "HashMap ignores the key"], answer: 0 },
    }),
    // ---------- World 8: futures and virtual threads
    m({
        id: "cf-parallel", world: 7, icon: "🔗", title: "CompletableFuture chains", scenario: "cfchain", controls: ["style"], fixed: {},
        story: "supplyAsync starts work on another thread. thenApply and thenCombine say what to do when results arrive. The stages run by themselves, without main waiting.",
        goal: "Get the result 72 by tick 5.",
        hint: "Start both calls first, then chain thenApply and thenCombine, and join() once at the end.",
        learned: "Chain stages instead of joining in the middle. join() once at the end. Independent calls then run side by side.",
        start: { s: { style: "seq" }, order: [] },
        solution: { s: { style: "par" }, order: [] },
        check: ({ ex }) => allGood(ex, (o) => (tickOf(o) > 5 ? `The result is right, but it took until tick ${tickOf(o)}.` : null)),
        quiz: { question: "What does thenCombine(other, fn) do?", options: ["Runs fn when both futures are done, with both results", "Joins both threads", "Cancels the slower future"], answer: 0 },
    }),
    m({
        id: "cf-exception", world: 7, icon: "💥", title: "Exceptions in a future", scenario: "cfexc", controls: ["style"], fixed: {},
        options: { style: ["join", "get", "thenApply", "exceptionally", "catch"] },
        story: "The supplier throws. join() throws CompletionException, get() throws ExecutionException, and thenApply stages are skipped. Only a handler turns the failure into a value.",
        goal: "Make main finish normally with a fallback value.",
        hint: "exceptionally(ex -> -1) gives a fallback. A try/catch around join() also works.",
        learned: "A failed stage skips thenApply and passes the exception on. join() wraps it in CompletionException, get() in ExecutionException. Use exceptionally or handle to recover.",
        start: { s: { style: "join" }, order: [] },
        solution: { s: { style: "exceptionally" }, order: [] },
        check: ({ ex }) => allGood(ex),
        quiz: { question: "f.thenApply(x -> x + 1).join() where f failed. What happens?", options: ["The function runs with null", "join() throws CompletionException", "It returns 0"], answer: 1 },
    }),
    m({
        id: "virtual-cheap", world: 7, icon: "🪶", title: "Cheap virtual threads", scenario: "blocking", controls: ["kind"], mode: "schedule", fixed: { tasks: "400" },
        story: "400 tasks each wait 5 ticks for a slow service. A platform thread is an OS thread and costs a lot (about a megabyte of stack by default). A virtual thread is cheap and unmounts from its carrier while it waits.",
        goal: "Finish all 400 tasks by tick 10 with at most 16 OS threads.",
        hint: "Use one virtual thread per task. A thread per task is fast but needs 400 OS threads. A pool of 8 uses few threads but is slow.",
        learned: "Virtual threads (Java 21) let you write simple blocking code with one thread per task. Blocked virtual threads give their carrier thread back. Do not pool them: use a Semaphore to limit concurrency.",
        start: { s: { kind: "fixed" }, order: [] },
        solution: { s: { kind: "virtual" }, order: [] },
        check: ({ run }) => (run!.end.kind === "good" ? null : run!.end.label),
        quiz: { question: "What happens to a virtual thread's carrier when the virtual thread blocks on I/O?", options: ["The carrier waits too", "The virtual thread unmounts and the carrier runs another virtual thread", "The JVM creates a new OS thread"], answer: 1 },
    }),
    m({
        id: "pinning", world: 7, icon: "📌", title: "Pinning", scenario: "pinning", controls: ["jdk", "lock"], fixed: {},
        story: "4 virtual threads share 2 carriers. Each locks its own object and then makes a 10-tick blocking call. In Java 21 a virtual thread inside synchronized is pinned: it keeps its carrier while it waits. Java 24 (JEP 491) removed that for monitors.",
        goal: "Finish all four by tick 10.",
        hint: "On Java 21 use a ReentrantLock. Or run on Java 24 or newer.",
        learned: "Java 21: blocking inside synchronized pins the carrier. Fix it with ReentrantLock. Java 24 (JEP 491): synchronized no longer pins. Native frames can still pin.",
        start: { s: { jdk: "21", lock: "sync" }, order: [] },
        solution: { s: { jdk: "21", lock: "reentrant" }, order: [] },
        check: ({ ex }) => allGood(ex, (o) => (tickOf(o) > 10 ? `Pinned: ${o.label}. The carriers were busy waiting.` : null)),
        quiz: { question: "On Java 24, does blocking inside synchronized pin a virtual thread?", options: ["Yes, always", "No, JEP 491 lets it unmount (native frames can still pin)", "Only inside static methods"], answer: 1 },
    }),
    // ---------- World 9: safe patterns
    m({
        id: "immutability", world: 8, icon: "🧊", title: "Immutable objects", scenario: "point", controls: ["kind"], fixed: {},
        story: "A writer moves a point from (0,0) to (1,1). A reader reads x and y. With two mutable fields the reader can see half of the change.",
        goal: "Make the reader always see matching x and y.",
        hint: "Replace the whole Point with a new immutable one through a single reference. Or lock both sides.",
        learned: "An immutable object cannot be seen half-changed. Share it by swapping a single reference. Nothing to lock.",
        start: { s: { kind: "mutable" }, order: [] },
        solution: { s: { kind: "immutable" }, order: [] },
        check: ({ ex }) => allGood(ex),
        quiz: { question: "Why are immutable objects easy to share between threads?", options: ["They are faster", "Their state never changes after construction, so there is nothing to race on", "The JVM locks them"], answer: 1 },
    }),
    m({
        id: "thread-local", world: 8, icon: "🧳", title: "Confinement and ThreadLocal", scenario: "threadlocal", controls: ["fmt"], fixed: {},
        story: "Some classes (SimpleDateFormat is the famous one) keep working data inside the object. Share one between threads and they overwrite each other's data.",
        goal: "Make each thread always get back its own value.",
        hint: "Give every thread its own formatter (ThreadLocal, or new in each call). Locking works too, but it makes threads wait.",
        learned: "Thread confinement: data used by only one thread needs no lock. ThreadLocal gives each thread its own copy. (With millions of virtual threads, prefer creating the object per call.)",
        start: { s: { fmt: "shared" }, order: [] },
        solution: { s: { fmt: "local" }, order: [] },
        check: ({ ex }) => allGood(ex),
        quiz: { question: "What does ThreadLocal<T> give you?", options: ["One shared value for all threads", "A separate value for each thread", "A faster volatile"], answer: 1 },
    }),
];

// ---------------------------------------------------------------- shared helpers for the UI and tests
export const worldStart = (w: number) => Math.max(0, missions.findIndex((x) => x.world === w));

export const settingsOf = (mi: Mission, st: Start): Settings => ({ ...defaultSettings(SCENARIOS[mi.scenario]), ...mi.fixed, ...st.s });

export function programFor(mi: Mission, s: Settings): Program {
    return SCENARIOS[mi.scenario].build(s);
}

/** The order to show for a program: the serial order, unless it would be too long to edit */
export const defaultOrder = (p: Program) => serialOrder(p);

export function grade(mi: Mission, input: { s: Settings; order: string[] }, ex: Explored | null): { problem: string | null; ex: Explored | null; run: Run | null } {
    const prog = programFor(mi, input.s);
    if (mi.mode === "schedule") {
        const run = runSchedule(prog, input.order);
        return { problem: mi.check({ run, ex: null, prog }), ex, run };
    }
    const e = ex ?? explore(prog);
    return { problem: mi.check({ run: null, ex: e, prog }), ex: e, run: null };
}

const RANKS: Rank[] = [
    { icon: "🐣", title: "Thread Rookie" },
    { icon: "🧵", title: "Thread Spinner" },
    { icon: "🔒", title: "Lock Keeper" },
    { icon: "⚛", title: "Atomic Thinker" },
    { icon: "🏗", title: "Concurrency Architect" },
    { icon: "🏆", title: "Memory Model Master" },
];
export function rankFor(done: number, total: number): Rank {
    const f = done / total;
    return RANKS[f >= 1 ? 5 : f >= 0.8 ? 4 : f >= 0.55 ? 3 : f >= 0.3 ? 2 : f >= 0.1 ? 1 : 0];
}
