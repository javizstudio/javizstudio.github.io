// Runs every Data Structures in Python mission with real python3: the starter must NOT pass, the solution must,
// and some plausible wrong answers must be rejected (slow code, cheating, subtle mistakes).
// Run with: npm run test:dspy  (needs python3 on the PATH)
import { spawnSync } from "node:child_process";
import { HARNESS, type RunRequest, type RunResult } from "../python-captain/harness";
import { missions } from "./missions";

function run(req: RunRequest): RunResult {
    const script = `${HARNESS}\nimport sys\nprint(run_mission_json(sys.stdin.read()))`;
    const p = spawnSync("python3", ["-c", script], { input: JSON.stringify(req), encoding: "utf8", timeout: 20_000 });
    if (p.status !== 0) throw new Error(`python3 failed: ${p.stderr || p.error}`);
    return JSON.parse(p.stdout) as RunResult;
}

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};

const ids = missions.map((m) => m.id);
for (const id of ids.filter((x, i) => ids.indexOf(x) !== i)) fail(`duplicate mission id ${id}`);

for (const [i, m] of missions.entries()) {
    const label = `mission ${i + 1} ${m.id}`;
    if (m.quiz.options.length !== 3 || new Set(m.quiz.options).size !== 3 || m.quiz.answer < 0 || m.quiz.answer > 2) fail(`${label}: bad quiz`);
    const t0 = Date.now();
    const starter = run({ code: m.starter, check: m.check });
    if (starter.passed) fail(`${label}: the starter code already passes`);
    if (starter.error) fail(`${label}: the starter has an error: ${starter.error}`);
    const solved = run({ code: m.solution, check: m.check });
    if (!solved.passed) fail(`${label}: solution fails. ${solved.error || solved.message}`);
    else if (!starter.passed && !starter.error) console.log(`✓ ${label} (${Date.now() - t0} ms)`);
}

// Wrong answers that look reasonable. Each must be rejected.
const wrong: [id: string, why: string, code: string][] = [
    ["two-sum", "a loop inside a loop (right answer, too slow)", `def two_sum(nums, target):\n    for i in range(len(nums)):\n        for j in range(i + 1, len(nums)):\n            if nums[i] + nums[j] == target:\n                return (i, j)\n    return None\n`],
    ["two-sum", "returns positions in the wrong order", `def two_sum(nums, target):\n    seen = {}\n    for i, x in enumerate(nums):\n        if target - x in seen:\n            return (i, seen[target - x])\n        seen[x] = i\n    return None\n`],
    ["remove-duplicates", "checks a list instead of a set", `def remove_duplicates(items):\n    out = []\n    for x in items:\n        if x not in out:\n            out.append(x)\n    return out\n`],
    ["remove-duplicates", "loses the original order", `def remove_duplicates(items):\n    return list(set(items))\n`],
    ["merge-sorted", "sorts instead of merging", `def merge_sorted(a, b):\n    return sorted(a + b)\n`],
    ["first-duplicate", "returns the LAST repeat", `def first_duplicate(items):\n    seen = set()\n    found = None\n    for x in items:\n        if x in seen:\n            found = x\n        seen.add(x)\n    return found\n`],
    ["queue-class", "uses list.pop(0)", `class Queue:\n    def __init__(self):\n        self.items = []\n    def enqueue(self, x):\n        self.items.append(x)\n    def dequeue(self):\n        if not self.items:\n            raise IndexError\n        return self.items.pop(0)\n    def __len__(self):\n        return len(self.items)\n`],
    ["stack-class", "pop on empty returns None instead of raising", `class Stack:\n    def __init__(self):\n        self.items = []\n    def push(self, x):\n        self.items.append(x)\n    def pop(self):\n        return self.items.pop() if self.items else None\n    def peek(self):\n        return self.items[-1] if self.items else None\n    def is_empty(self):\n        return not self.items\n    def __len__(self):\n        return len(self.items)\n`],
    ["balanced", "only counts brackets, ignoring order", `def is_balanced(text):\n    return text.count("(") == text.count(")") and text.count("[") == text.count("]") and text.count("{") == text.count("}")\n`],
    ["hash-table", "cheats with a dict", `class HashTable:\n    def __init__(self, capacity=8):\n        self.capacity = capacity\n        self.buckets = [[] for _ in range(capacity)]\n        self.d = dict()\n    def put(self, key, value):\n        self.d[key] = value\n    def get(self, key, default=None):\n        return self.d.get(key, default)\n    def remove(self, key):\n        return self.d.pop(key, None) is not None\n    def __len__(self):\n        return len(self.d)\n`],
    ["bst-insert", "stores duplicates", `${"class Node:\n    def __init__(self, value):\n        self.value = value\n        self.left = None\n        self.right = None\n\n\nclass BST:\n    def __init__(self):\n        self.root = None\n\n    def insert(self, value):\n        node = Node(value)\n        if self.root is None:\n            self.root = node\n            return\n        cur = self.root\n        while True:\n            if value <= cur.value:\n                if cur.left is None:\n                    cur.left = node\n                    return\n                cur = cur.left\n            else:\n                if cur.right is None:\n                    cur.right = node\n                    return\n                cur = cur.right\n\n    def contains(self, value):\n        cur = self.root\n        while cur:\n            if value == cur.value:\n                return True\n            cur = cur.left if value < cur.value else cur.right\n        return False\n"}`],
    ["ll-reverse", "builds a new chain instead of turning the pointers", `class Node:\n    def __init__(self, value, next=None):\n        self.value = value\n        self.next = next\n\n\nclass LinkedList:\n    def __init__(self):\n        self.head = None\n    def prepend(self, value):\n        self.head = Node(value, self.head)\n    def append(self, value):\n        node = Node(value)\n        if self.head is None:\n            self.head = node\n            return\n        cur = self.head\n        while cur.next:\n            cur = cur.next\n        cur.next = node\n    def to_list(self):\n        out = []\n        cur = self.head\n        while cur:\n            out.append(cur.value)\n            cur = cur.next\n        return out\n    def reverse(self):\n        vals = self.to_list()\n        self.head = None\n        for v in vals:\n            self.prepend(v)\n`],
    ["min-heap", "cheats with heapq", `import heapq\n\nclass MinHeap:\n    def __init__(self):\n        self.items = []\n    def push(self, x):\n        heapq.heappush(self.items, x)\n    def pop(self):\n        if not self.items:\n            raise IndexError\n        return heapq.heappop(self.items)\n    def peek(self):\n        if not self.items:\n            raise IndexError\n        return self.items[0]\n    def __len__(self):\n        return len(self.items)\n`],
    ["shortest-path", "depth-first, so not the shortest", `def shortest_path(graph, start, goal):\n    def go(node, path):\n        if node == goal:\n            return path\n        for nxt in graph[node]:\n            if nxt not in path:\n                r = go(nxt, path + [nxt])\n                if r:\n                    return r\n        return None\n    return go(start, [start])\n`],
    ["bfs", "depth-first order", `def bfs_order(graph, start):\n    seen, order = set(), []\n    def visit(n):\n        seen.add(n)\n        order.append(n)\n        for m in graph[n]:\n            if m not in seen:\n                visit(m)\n    visit(start)\n    return order\n`],
    ["components", "counts nodes", `def count_components(graph):\n    return len(graph)\n`],
];
for (const [id, why, code] of wrong) {
    const m = missions.find((x) => x.id === id);
    if (!m) {
        fail(`no mission ${id}`);
        continue;
    }
    const r = run({ code, check: m.check });
    if (r.passed) fail(`${id}: a wrong answer was accepted (${why})`);
    else console.log(`✓ rejects ${id}: ${why}`);
}

console.log(failed ? `${failed} failure(s)` : `all ${missions.length} missions pass with their solutions, and ${wrong.length} wrong answers are rejected`);
process.exit(failed ? 1 : 0);
