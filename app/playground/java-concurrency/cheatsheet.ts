export type Cheat = {
    id: string;
    title: string;
    intro?: string;
    header: string[];
    rows: string[][];
    notes?: string[];
    links: { label: string; url: string }[];
};

const JLS = { label: "JLS chapter 17", url: "https://docs.oracle.com/javase/specs/jls/se21/html/jls-17.html" };
const JUC = { label: "java.util.concurrent: memory consistency", url: "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/package-summary.html" };

export const CHEATS: Cheat[] = [
    {
        id: "hb",
        title: "Happens-before: when does a thread see another thread's write?",
        intro: "A write is guaranteed to be seen by a read only if the write happens-before the read. These are the main edges.",
        header: ["Edge", "Meaning", "In this lab"],
        rows: [
            ["unlock → lock", "Everything before unlock of a monitor is visible after the next lock of the same monitor.", "Taking a lock drops the thread's old copies."],
            ["volatile write → volatile read", "Everything before the write is visible after the read of the same field.", "A volatile read reads memory and drops old copies."],
            ["Thread.start()", "Actions before start() are visible to the new thread.", "A new thread has no old copies."],
            ["thread end → join()", "Everything the thread did is visible after join() returns.", "join() drops old copies."],
            ["countDown / release / unlock → await / acquire / lock", "Same idea for latches, semaphores and locks.", "Each one drops old copies."],
            ["Future completion → Future.get()", "The task's writes are visible to the caller of get().", "get() and join() drop old copies."],
            ["Thread.sleep()", "No edge at all (JLS 17.3).", "Sleeping keeps old copies."],
        ],
        notes: ["Teaching model: every write goes to memory at once. A plain read may keep using the thread's own copy until a synchronization point. The real Java Memory Model also allows reordering of writes. A volatile write/read pair prevents that, which this lab does not show."],
        links: [JLS, JUC],
    },
    {
        id: "tools",
        title: "Which tool fixes which problem?",
        header: ["Problem", "Tool", "Remember"],
        rows: [
            ["Lost update on count++", "AtomicInteger, synchronized, ReentrantLock", "volatile does NOT help: read-add-write is three steps."],
            ["A thread never sees a flag", "volatile (or AtomicBoolean)", "A plain field has no visibility guarantee."],
            ["Check-then-act (if absent, put)", "One lock around both, or an atomic method such as computeIfAbsent", "Two thread-safe calls are not one atomic action."],
            ["Update a value without blocking", "compareAndSet in a retry loop", "ABA: use AtomicStampedReference if the value can return to an old state."],
            ["Wait for a condition", "while (!cond) wait(); with notifyAll()", "Never wait() under an if."],
            ["Limit concurrent users of a resource", "Semaphore(n)", "Not a pool of threads."],
            ["Wait for N events", "CountDownLatch(N)", "A latch cannot be reset."],
            ["Share without locking", "Immutable objects, thread confinement, ThreadLocal", "Data nobody can change needs no lock."],
        ],
        links: [JUC, { label: "Object.wait()", url: "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/lang/Object.html" }],
    },
    {
        id: "liveness",
        title: "Things that go wrong without a wrong answer",
        header: ["Name", "What it looks like", "Typical fix"],
        rows: [
            ["Deadlock", "Threads wait in a cycle for locks. Nothing moves.", "Take locks in one global order. Or tryLock with a timeout."],
            ["Livelock", "Threads keep running and reacting to each other, but make no progress.", "Back off with a random delay, or use a lock order."],
            ["Starvation", "A thread is ready but never gets to run or never gets the lock.", "Fair locks, smaller critical sections, no priority games."],
            ["Lost wakeup", "notify() ran before wait(). The waiter sleeps for ever.", "Keep the condition in a variable and check it in a while loop."],
            ["Forgotten shutdown", "Pool worker threads wait for tasks. The JVM does not exit.", "Call shutdown() (in finally), or use try-with-resources on Java 19+."],
        ],
        links: [JLS],
    },
    {
        id: "juc",
        title: "java.util.concurrent in one table",
        header: ["Class", "Use it for", "Careful"],
        rows: [
            ["ExecutorService (fixed pool)", "Run tasks on N threads. Extra tasks wait in a queue.", "Call shutdown(). get() blocks the caller."],
            ["CompletableFuture", "Chain async steps: supplyAsync, thenApply, thenCombine, join.", "join() throws CompletionException, get() throws ExecutionException. Recover with exceptionally or handle."],
            ["CountDownLatch", "Wait until N things happened once.", "Count too high means waiting for ever."],
            ["Semaphore", "At most N users of a resource.", "Release in finally."],
            ["ConcurrentHashMap", "A shared map with many writers.", "get + put is not atomic. Use merge, compute, computeIfAbsent."],
            ["ReentrantLock + Condition", "Locks with tryLock, timeouts and several wait sets.", "Always unlock in finally."],
        ],
        links: [JUC, { label: "ConcurrentHashMap", url: "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/ConcurrentHashMap.html" }, { label: "CompletableFuture", url: "https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/CompletableFuture.html" }],
    },
    {
        id: "virtual",
        title: "Virtual threads, Java 21 and Java 24",
        header: ["Topic", "Java 21 (JEP 444)", "Java 24 (JEP 491)"],
        rows: [
            ["Blocking I/O or sleep", "The virtual thread unmounts and frees its carrier.", "Same."],
            ["Blocking inside synchronized", "Pinned: the carrier stays blocked.", "Not pinned: the virtual thread can unmount."],
            ["Waiting to enter synchronized, Object.wait()", "Pinned.", "Not pinned."],
            ["ReentrantLock", "Not pinned.", "Not pinned."],
            ["Native frames, class initializers", "Pinned.", "Still pinned."],
            ["Limit concurrency", "Use a Semaphore. Do not pool virtual threads.", "Same."],
        ],
        notes: ["Virtual threads are cheap, so use one per task. ThreadLocal values are per virtual thread, so avoid expensive ThreadLocal caches."],
        links: [{ label: "JEP 444", url: "https://openjdk.org/jeps/444" }, { label: "JEP 491", url: "https://openjdk.org/jeps/491" }],
    },
    {
        id: "limits",
        title: "What this lab leaves out",
        header: ["Real Java", "In this lab"],
        rows: [
            ["Full Java Memory Model: reordering, causality rules, final-field semantics", "A simple model: reads may use a stale private copy until a synchronization point."],
            ["tryLock(timeout) waits before it gives up", "tryLock gives up at once."],
            ["notify() wakes an arbitrary waiter", "The explorer tries every choice of waiter."],
            ["Time and CPU speed", "Time only passes when every thread is blocked or sleeping."],
            ["Thousands of virtual threads", "Hundreds to a thousand, each standing for many."],
        ],
        links: [JLS],
    },
];
