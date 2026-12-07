// Advanced Data Structures in Python: tries, union-find, range-query trees, caches, AVL trees, probabilistic
// structures and graph tools. The code runs as real Python (Pyodide, in the browser) and hidden tests check it,
// including how fast it is: a slow but correct version is rejected.

import { READS, rotateQuiz, type PyMission } from "../python-course/kit";

export const WORLDS = [
    { icon: "🔤", title: "Tries", summary: "A tree of letters for fast prefix search, autocomplete and wildcards." },
    { icon: "🤝", title: "Union-Find", summary: "Group things and ask 'are these connected?' in nearly constant time." },
    { icon: "📏", title: "Range queries", summary: "Prefix sums, Fenwick tree, segment tree and sparse table: answer questions about a range fast." },
    { icon: "🗄", title: "Caches & queues", summary: "An LRU cache, a time-travelling key-value store and a monotonic queue." },
    { icon: "⚖️", title: "AVL trees", summary: "A search tree that rebalances itself with rotations." },
    { icon: "🎲", title: "Probabilistic structures", summary: "Bloom filter, count-min sketch and consistent hashing: tiny memory, small controlled errors." },
    { icon: "🧰", title: "Graph toolbox", summary: "Dijkstra, minimum spanning tree and topological order." },
] as const;

export const RANKS = [
    { from: 0, icon: "🐣", title: "Rookie" },
    { from: 4, icon: "🧑🔧", title: "Engineer" },
    { from: 9, icon: "🏗", title: "Senior Engineer" },
    { from: 15, icon: "🧠", title: "Staff Engineer" },
    { from: 19, icon: "🧙", title: "Data Structure Wizard" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Advanced DS Master" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export type Mission = PyMission;

// ---------- code shared by several missions ----------
const TRIE = `class Trie:
    def __init__(self):
        self.root = {}

    def insert(self, word):
        node = self.root
        for ch in word:
            node = node.setdefault(ch, {})
        node["$"] = True

    def _find(self, prefix):
        node = self.root
        for ch in prefix:
            if ch not in node:
                return None
            node = node[ch]
        return node

    def search(self, word):
        node = self._find(word)
        return node is not None and "$" in node

    def starts_with(self, prefix):
        return self._find(prefix) is not None
`;
const UF = `class UnionFind:
    def __init__(self, n):
        self.parent = list(range(n))
        self.size = [1] * n
        self.parts = n

    def find(self, x):
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra == rb:
            return False
        if self.size[ra] < self.size[rb]:
            ra, rb = rb, ra
        self.parent[rb] = ra
        self.size[ra] += self.size[rb]
        self.parts -= 1
        return True

    def connected(self, a, b):
        return self.find(a) == self.find(b)

    def count(self):
        return self.parts
`;
const AVL_NODE = `class Node:
    def __init__(self, val):
        self.val = val
        self.left = None
        self.right = None
        self.height = 1


def height(n):
    return n.height if n else 0


def update(n):
    n.height = 1 + max(height(n.left), height(n.right))
`;
const AVL_ROT = `
def rotate_right(y):
    x = y.left
    y.left = x.right
    x.right = y
    update(y)
    update(x)
    return x


def rotate_left(x):
    y = x.right
    x.right = y.left
    y.left = x
    update(x)
    update(y)
    return y
`;

const basics: Mission[] = [
    // ---------- 0: Tries ----------
    {
        id: "trie",
        world: 0,
        icon: "🔤",
        title: "Build a trie",
        story: "A trie (say 'try') stores words letter by letter in a tree, so words with the same beginning share the same path: car, card and care share c-a-r. Looking up a word or a prefix takes time proportional to its LENGTH, however many words are stored.",
        goal: "Write class Trie with insert(word), search(word) (True only for a whole word that was inserted) and starts_with(prefix).",
        hint: "Each node is a dict from a letter to the next node. insert: walk letter by letter, creating nodes (node.setdefault(ch, {})), and mark the end with a flag like node['$'] = True. search and starts_with walk the same path.",
        learned: "A trie finds words and prefixes in O(length of the word), not O(number of words). The end-of-word flag tells 'car' (a word) apart from 'ca' (only a prefix).",
        quiz: { question: "How long does a trie lookup take?", options: ["About the length of the word", "About the number of stored words", "Always 1 step"], answer: 0 },
        starter: `class Trie:
    def __init__(self):
        pass

    def insert(self, word):
        pass

    def search(self, word):
        return False

    def starts_with(self, prefix):
        return False
`,
        check: `import random
T = ns["Trie"]
t = T()
for w in ["apple", "app", "bat"]:
    t.insert(w)
assert t.search("apple") is True and t.search("app") is True, "apple and app were inserted."
assert t.search("appl") is False, "appl is only a prefix, not an inserted word."
assert t.starts_with("appl") is True and t.starts_with("b") is True and t.starts_with("c") is False, "Check starts_with."
assert t.search("") is False and t.starts_with("") is True, "The empty word was not inserted, but every word starts with the empty prefix."
random.seed(1)
words = {"".join(random.choice("abc") for _ in range(random.randint(1, 6))) for _ in range(60)}
t = T()
for w in words:
    t.insert(w)
for _ in range(300):
    q = "".join(random.choice("abc") for _ in range(random.randint(0, 7)))
    assert t.search(q) is (q in words), f"search({q!r}) should be {q in words}."
    want = any(w.startswith(q) for w in words)
    assert t.starts_with(q) is want, f"starts_with({q!r}) should be {want}."
words = ["".join(random.choice("abcdefgh") for _ in range(random.randint(8, 14))) for _ in range(30000)]
t = T()
for w in words:
    t.insert(w)
for w in words[:30000]:
    assert t.starts_with(w[:6]) is True
for _ in range(30000):
    t.starts_with("zzzzzz")`,
        solution: `class Trie:
    def __init__(self):
        self.root = {}

    def insert(self, word):
        node = self.root
        for ch in word:
            node = node.setdefault(ch, {})
        node["$"] = True

    def _find(self, prefix):
        node = self.root
        for ch in prefix:
            if ch not in node:
                return None
            node = node[ch]
        return node

    def search(self, word):
        node = self._find(word)
        return node is not None and "$" in node

    def starts_with(self, prefix):
        return self._find(prefix) is not None
`,
    },
    {
        id: "autocomplete",
        world: 0,
        icon: "⌨️",
        title: "Autocomplete",
        story: "Type 'ca' and a search box suggests car, card, care, cat. The trie below is finished. Walk to the node for the prefix, then collect every word BELOW it with a depth-first walk.",
        goal: "Add a method words_with_prefix(prefix) to the Trie: return a sorted list of all inserted words that start with prefix.",
        hint: "node = self._find(prefix). If it is None, return []. Otherwise walk down with a stack or recursion, building the text: when a node has the '$' flag, add the text so far. Sort the result.",
        learned: "The prefix leads you to one sub-tree that holds exactly the matching words, so the cost depends on how many matches there are, not on the whole dictionary.",
        quiz: { question: "After walking down a prefix, where are all the matches?", options: ["In the sub-tree below that node", "Spread over the whole trie", "In the parent"], answer: 0 },
        starter: `${TRIE}
    def words_with_prefix(self, prefix):
        return []
`,
        check: `import random
T = ns["Trie"]
t = T()
for w in ["car", "card", "care", "cat", "dog", "ca"]:
    t.insert(w)
assert t.words_with_prefix("ca") == ["ca", "car", "card", "care", "cat"], f"Got {t.words_with_prefix('ca')}"
assert t.words_with_prefix("car") == ["car", "card", "care"], "car is a word itself and also a prefix."
assert t.words_with_prefix("x") == [], "No word starts with x."
assert t.words_with_prefix("") == sorted(["car", "card", "care", "cat", "dog", "ca"]), "The empty prefix gives every word."
random.seed(2)
words = {"".join(random.choice("abc") for _ in range(random.randint(1, 6))) for _ in range(80)}
t = T()
for w in words:
    t.insert(w)
for _ in range(100):
    q = "".join(random.choice("abc") for _ in range(random.randint(0, 4)))
    want = sorted(w for w in words if w.startswith(q))
    assert t.words_with_prefix(q) == want, f"words_with_prefix({q!r}) should be {want}."`,
        solution: `${TRIE}
    def words_with_prefix(self, prefix):
        node = self._find(prefix)
        if node is None:
            return []
        out = []
        stack = [(node, prefix)]
        while stack:
            n, text = stack.pop()
            if "$" in n:
                out.append(text)
            for ch, child in n.items():
                if ch != "$":
                    stack.append((child, text + ch))
        return sorted(out)
`,
    },
    {
        id: "wildcard-dictionary",
        world: 0,
        icon: "🃏",
        title: "Wildcard search",
        story: "A word game: search for 'b.d' where the dot matches ANY one letter, so it finds bad, bed and bid. At a normal letter follow one branch. At a dot, try every branch.",
        goal: "Write class WordDictionary with add_word(word) and search(pattern). In a pattern, '.' matches any single letter. search returns True when some added word matches the whole pattern.",
        hint: "Use a trie of dicts. Write a helper go(node, i): if i == len(pattern) return '$' in node. If pattern[i] == '.', return True if go(child, i + 1) works for ANY child letter. Otherwise follow that letter if it exists.",
        learned: "A wildcard turns the walk into a search: you branch at each dot. Backtracking through the trie keeps it much cheaper than checking every word.",
        quiz: { question: "What happens at a '.' in the pattern?", options: ["Every child branch is tried", "Only the first child is tried", "The search stops"], answer: 0 },
        starter: `class WordDictionary:
    def __init__(self):
        pass

    def add_word(self, word):
        pass

    def search(self, pattern):
        return False
`,
        check: `import random, re
W = ns["WordDictionary"]
d = W()
for w in ["bad", "dad", "mad"]:
    d.add_word(w)
for p, want in [("pad", False), ("bad", True), (".ad", True), ("b..", True), ("b.", False), ("...", True), ("....", False), ("", False), ("m.d", True)]:
    assert d.search(p) is want, f"search({p!r}) should be {want}."
random.seed(3)
words = list({"".join(random.choice("abc") for _ in range(random.randint(1, 5))) for _ in range(50)})
d = W()
for w in words:
    d.add_word(w)
for _ in range(300):
    p = "".join(random.choice("abc.") for _ in range(random.randint(1, 5)))
    want = any(re.fullmatch(p, w) for w in words)
    assert d.search(p) is bool(want), f"search({p!r}) should be {bool(want)}."`,
        solution: `class WordDictionary:
    def __init__(self):
        self.root = {}

    def add_word(self, word):
        node = self.root
        for ch in word:
            node = node.setdefault(ch, {})
        node["$"] = True

    def search(self, pattern):
        def go(node, i):
            if i == len(pattern):
                return "$" in node
            ch = pattern[i]
            if ch == ".":
                return any(go(child, i + 1) for key, child in node.items() if key != "$")
            return ch in node and go(node[ch], i + 1)

        return pattern != "" and go(self.root, 0)
`,
    },

    // ---------- 1: Union-Find ----------
    {
        id: "union-find",
        world: 1,
        icon: "🤝",
        title: "Build union-find",
        story: "Union-Find (also called disjoint sets) keeps groups of things. 'union' joins two groups and 'find' tells which group something is in, by returning a group leader (the root). Two tricks make it almost O(1): PATH COMPRESSION (shorten the path to the root when you walk it) and joining the smaller group under the bigger one.",
        goal: "Write class UnionFind(n) for items 0..n-1 with find(x), union(a, b) (returns True if it joined two groups, False if they were already together), connected(a, b) and count() (the number of groups).",
        hint: "parent = list(range(n)). find: while parent[x] != x: parent[x] = parent[parent[x]]; x = parent[x]. union: find both roots; if equal return False; hang the smaller group under the bigger one and reduce the group count.",
        learned: "With both tricks each operation costs about O(α(n)), which is under 5 for any input you will ever see. Without path compression a chain of unions gives slow finds.",
        quiz: { question: "What does path compression do?", options: ["Makes later finds shorter by pointing nodes closer to the root", "Deletes unused nodes", "Sorts the groups"], answer: 0 },
        starter: `class UnionFind:
    def __init__(self, n):
        pass

    def find(self, x):
        return x

    def union(self, a, b):
        return False

    def connected(self, a, b):
        return False

    def count(self):
        return 0
`,
        check: `import random
U = ns["UnionFind"]
u = U(6)
assert u.count() == 6 and not u.connected(0, 1), "At the start every item is alone."
assert u.union(0, 1) is True and u.union(1, 0) is False, "The second union of the same two items joins nothing."
u.union(2, 3); u.union(1, 3)
assert u.connected(0, 2) and not u.connected(0, 4) and u.count() == 3, "Groups: {0,1,2,3}, {4}, {5}."
random.seed(4)
for _ in range(30):
    n = random.randint(1, 15)
    u = U(n)
    label = list(range(n))
    for _ in range(25):
        a, b = random.randrange(n), random.randrange(n)
        joined = label[a] != label[b]
        assert u.union(a, b) is joined, f"union({a}, {b}) should return {joined}."
        if joined:
            old = label[b]
            label = [label[a] if x == old else x for x in label]
        x, y = random.randrange(n), random.randrange(n)
        assert u.connected(x, y) is (label[x] == label[y]), f"connected({x}, {y}) is wrong."
        assert u.count() == len(set(label)), "count() is wrong."
n = 100000
u = U(n)
for i in range(n - 1):
    u.union(i, i + 1)
for _ in range(n):
    u.find(0)
assert u.count() == 1`,
        solution: `${UF}`,
    },
    {
        id: "provinces",
        world: 1,
        icon: "🗾",
        title: "Count the groups",
        story: "Cities are linked by roads in a matrix: is_connected[i][j] is 1 when cities i and j are directly connected. A group of cities connected directly or through others is a province. The UnionFind below is finished: use it.",
        goal: "Write count_provinces(is_connected): the number of provinces.",
        hint: "uf = UnionFind(n). For every pair i < j with is_connected[i][j] == 1: uf.union(i, j). Return uf.count().",
        learned: "When a problem says 'are these connected?' or 'how many groups?', think union-find. It handles edges arriving one at a time, which BFS cannot do as simply.",
        quiz: { question: "What does uf.count() return after all unions?", options: ["The number of groups", "The number of unions", "The biggest group"], answer: 0 },
        starter: `${UF}

def count_provinces(is_connected):
    return 0
`,
        check: `import random
f = ns["count_provinces"]
for m, want in [([[1, 1, 0], [1, 1, 0], [0, 0, 1]], 2), ([[1, 0, 0], [0, 1, 0], [0, 0, 1]], 3), ([[1]], 1), ([[1, 1], [1, 1]], 1), ([], 0)]:
    got = f([list(r) for r in m])
    assert got == want, f"count_provinces({m}) should be {want}, not {got}."
def ref(m):
    n = len(m)
    seen = set()
    c = 0
    for s in range(n):
        if s in seen:
            continue
        c += 1
        todo = [s]
        seen.add(s)
        while todo:
            x = todo.pop()
            for y in range(n):
                if m[x][y] and y not in seen:
                    seen.add(y)
                    todo.append(y)
    return c
random.seed(5)
for _ in range(60):
    n = random.randint(1, 9)
    m = [[1 if i == j else 0 for j in range(n)] for i in range(n)]
    for _ in range(random.randint(0, n)):
        a, b = random.randrange(n), random.randrange(n)
        m[a][b] = m[b][a] = 1
    assert f([list(r) for r in m]) == ref(m), f"count_provinces({m}) should be {ref(m)}."`,
        solution: `${UF}

def count_provinces(is_connected):
    n = len(is_connected)
    uf = UnionFind(n)
    for i in range(n):
        for j in range(i + 1, n):
            if is_connected[i][j]:
                uf.union(i, j)
    return uf.count()
`,
    },
    {
        id: "redundant-connection",
        world: 1,
        icon: "🔌",
        title: "The extra cable",
        story: "A network of n computers (numbered 1..n) was a tree, then ONE extra cable was added, which created a loop. Go through the cables in order. The cable that joins two computers that are ALREADY connected is the one that closes the loop.",
        goal: "Write find_redundant(edges): edges is a list of [a, b] cables over computers 1..n. Return the LAST cable in the list that can be removed so the rest is a tree (the first one that closes a loop when added in order).",
        hint: "uf = UnionFind(n + 1) (computers start at 1). For each edge in order: if uf.union(a, b) is False, return that edge.",
        learned: "A union that returns False means 'already connected', which is exactly cycle detection. Kruskal's minimum spanning tree uses the same test.",
        quiz: { question: "union(a, b) returns False. What does it mean?", options: ["a and b were already connected, so this edge makes a loop", "The edge is invalid", "The groups are full"], answer: 0 },
        starter: `${UF}

def find_redundant(edges):
    return None
`,
        check: `import random
f = ns["find_redundant"]
for edges, want in [([[1, 2], [1, 3], [2, 3]], [2, 3]), ([[1, 2], [2, 3], [3, 4], [1, 4], [1, 5]], [1, 4]), ([[1, 2], [2, 1]], [2, 1])]:
    got = f([list(e) for e in edges])
    assert list(got) == want, f"find_redundant({edges}) should be {want}, not {got}."
def ref(edges):
    for i, (a, b) in enumerate(edges):
        seen = {a}
        todo = [a]
        while todo:
            x = todo.pop()
            for p, q in edges[:i]:
                for u, v in ((p, q), (q, p)):
                    if u == x and v not in seen:
                        seen.add(v)
                        todo.append(v)
        if b in seen:
            return [a, b]
random.seed(6)
for _ in range(60):
    n = random.randint(3, 9)
    edges = [[random.randint(1, i), i + 1] for i in range(1, n)]
    a, b = random.sample(range(1, n + 1), 2)
    edges.insert(random.randint(0, len(edges)), [a, b])
    random.shuffle(edges)
    got = f([list(e) for e in edges])
    assert list(got) == ref(edges), f"find_redundant({edges}) should be {ref(edges)}, not {got}."`,
        solution: `${UF}

def find_redundant(edges):
    uf = UnionFind(len(edges) + 2)
    for a, b in edges:
        if not uf.union(a, b):
            return [a, b]
    return None
`,
    },

    // ---------- 2: Range queries ----------
    {
        id: "prefix-sums",
        world: 2,
        icon: "➕",
        title: "Prefix sums",
        story: "Many questions of the form 'what is the sum from position i to j?'. Adding up the slice each time costs O(n) per question. Instead, spend O(n) once to store running totals. Then every question is ONE subtraction: total up to j minus total before i.",
        goal: "Write class RangeSum(nums) with sum_range(i, j): the sum of nums[i..j] (both ends included). Every question must take O(1) time.",
        hint: "In __init__, build self.prefix = [0] and append the running total for each number. Then sum_range(i, j) is prefix[j + 1] - prefix[i].",
        learned: "Prefix sums trade O(n) set-up for O(1) range queries. The idea 'store totals so far, then subtract' appears again and again, including in 2-D grids.",
        quiz: { question: "How is sum from i to j computed?", options: ["prefix[j + 1] - prefix[i]", "prefix[j] + prefix[i]", "prefix[j] * i"], answer: 0 },
        starter: `class RangeSum:
    def __init__(self, nums):
        pass

    def sum_range(self, i, j):
        return 0
`,
        check: `import random
R = ns["RangeSum"]
r = R([-2, 0, 3, -5, 2, -1])
assert r.sum_range(0, 2) == 1 and r.sum_range(2, 5) == -1 and r.sum_range(0, 5) == -3 and r.sum_range(3, 3) == -5, "Check sum_range on [-2, 0, 3, -5, 2, -1]."
random.seed(7)
a = [random.randint(-9, 9) for _ in range(40)]
r = R(a)
for _ in range(200):
    i = random.randrange(40)
    j = random.randrange(i, 40)
    assert r.sum_range(i, j) == sum(a[i:j + 1]), f"sum_range({i}, {j}) should be {sum(a[i:j + 1])}."
n = 100000
r = R([1] * n)
for k in range(n):
    assert r.sum_range(0, k) == k + 1`,
        solution: `class RangeSum:
    def __init__(self, nums):
        self.prefix = [0]
        for x in nums:
            self.prefix.append(self.prefix[-1] + x)

    def sum_range(self, i, j):
        return self.prefix[j + 1] - self.prefix[i]
`,
    },
    {
        id: "fenwick",
        world: 2,
        icon: "🌲",
        title: "Fenwick tree",
        story: "Prefix sums break if the numbers CHANGE: each update would rebuild the totals. A Fenwick tree (binary indexed tree) allows both an update and a prefix sum in O(log n). It stores sums of blocks whose sizes are powers of two. The lowest set bit of an index, i & -i, tells the block size.",
        goal: "Write class Fenwick(n) for n numbers, all 0 at first (positions 0..n-1): add(i, delta) adds delta to position i, prefix(i) returns the sum of positions 0..i, and range_sum(l, r) returns the sum of positions l..r.",
        hint: "Use a list tree of size n + 1 and work with 1-based index i + 1. add: while idx <= n: tree[idx] += delta; idx += idx & -idx. prefix: while idx > 0: total += tree[idx]; idx -= idx & -idx.",
        learned: "Both loops take at most log2(n) steps because each step adds or removes the lowest set bit. A Fenwick tree is short to write and fast, and is great for counting and ranking.",
        quiz: { question: "What does i & -i give?", options: ["The lowest set bit of i", "The highest bit of i", "i with its sign changed"], answer: 0 },
        starter: `class Fenwick:
    def __init__(self, n):
        pass

    def add(self, i, delta):
        pass

    def prefix(self, i):
        return 0

    def range_sum(self, l, r):
        return 0
`,
        check: `import random
F = ns["Fenwick"]
f = F(8)
for i, v in enumerate([3, 1, 4, 1, 5, 9, 2, 6]):
    f.add(i, v)
assert f.prefix(0) == 3 and f.prefix(3) == 9 and f.prefix(7) == 31, "Check prefix on [3, 1, 4, 1, 5, 9, 2, 6]."
assert f.range_sum(2, 5) == 19 and f.range_sum(4, 4) == 5, "Check range_sum."
f.add(4, -5)
assert f.range_sum(2, 5) == 14 and f.prefix(7) == 26, "After changing position 4 the sums change."
random.seed(8)
n = 30
f = F(n)
ref = [0] * n
for _ in range(400):
    i = random.randrange(n)
    d = random.randint(-9, 9)
    f.add(i, d)
    ref[i] += d
    j = random.randrange(n)
    assert f.prefix(j) == sum(ref[:j + 1]), f"prefix({j}) should be {sum(ref[:j + 1])}."
n = 100000
f = F(n)
for k in range(n):
    f.add(k, 1)
    f.prefix(k)
assert f.range_sum(0, n - 1) == n`,
        solution: `class Fenwick:
    def __init__(self, n):
        self.n = n
        self.tree = [0] * (n + 1)

    def add(self, i, delta):
        i += 1
        while i <= self.n:
            self.tree[i] += delta
            i += i & -i

    def prefix(self, i):
        i += 1
        total = 0
        while i > 0:
            total += self.tree[i]
            i -= i & -i
        return total

    def range_sum(self, l, r):
        return self.prefix(r) - (self.prefix(l - 1) if l > 0 else 0)
`,
    },
    {
        id: "segment-tree",
        world: 2,
        icon: "🌳",
        title: "Segment tree",
        story: "Now the question is the MINIMUM of a range, with updates. Minimums cannot be subtracted like sums, so prefix tricks fail. A segment tree keeps the minimum of every block in a binary tree: the leaves are the numbers and each parent is the smaller of its two children. Both update and query take O(log n).",
        goal: "Write class SegmentTree(nums) with update(i, value) (set position i to value) and query_min(l, r): the smallest number in positions l..r.",
        hint: "Iterative version: size n; tree = [inf] * n + nums. Build: for i from n - 1 down to 1: tree[i] = min(tree[2i], tree[2i+1]). update: set the leaf at i + n, then go up. query [l, r+1): l += n; r += n + 1; while l < r: if l is odd take tree[l] and l += 1; if r is odd r -= 1 and take tree[r]; then halve both.",
        learned: "A segment tree answers any 'combine over a range' question (min, max, sum, gcd) with O(log n) updates and queries. A range is covered by only about 2 log n blocks.",
        quiz: { question: "Why can't prefix sums answer range-minimum with updates?", options: ["You cannot subtract a minimum", "Minimums are too large", "Python has no min"], answer: 0 },
        starter: `class SegmentTree:
    def __init__(self, nums):
        pass

    def update(self, i, value):
        pass

    def query_min(self, l, r):
        return None
`,
        check: `import random
S = ns["SegmentTree"]
s = S([5, 2, 8, 1, 9, 3])
assert s.query_min(0, 5) == 1 and s.query_min(0, 2) == 2 and s.query_min(4, 5) == 3 and s.query_min(2, 2) == 8, "Check query_min on [5, 2, 8, 1, 9, 3]."
s.update(3, 10)
assert s.query_min(0, 5) == 2 and s.query_min(2, 4) == 8, "After setting position 3 to 10."
random.seed(9)
for n in [1, 2, 3, 7, 16, 31]:
    a = [random.randint(-50, 50) for _ in range(n)]
    s = S(list(a))
    for _ in range(200):
        if random.random() < 0.4:
            i = random.randrange(n)
            a[i] = random.randint(-50, 50)
            s.update(i, a[i])
        l = random.randrange(n)
        r = random.randrange(l, n)
        assert s.query_min(l, r) == min(a[l:r + 1]), f"With {a}, query_min({l}, {r}) should be {min(a[l:r + 1])}."
n = 100000
a = [random.randint(0, 10**6) for _ in range(n)]
s = S(list(a))
for k in range(60000):
    s.update(k, a[k] + 1)
    s.query_min(0, n - 1)`,
        solution: `class SegmentTree:
    def __init__(self, nums):
        self.n = len(nums)
        self.tree = [float("inf")] * self.n + list(nums)
        for i in range(self.n - 1, 0, -1):
            self.tree[i] = min(self.tree[2 * i], self.tree[2 * i + 1])

    def update(self, i, value):
        i += self.n
        self.tree[i] = value
        while i > 1:
            i //= 2
            self.tree[i] = min(self.tree[2 * i], self.tree[2 * i + 1])

    def query_min(self, l, r):
        l += self.n
        r += self.n + 1
        best = float("inf")
        while l < r:
            if l & 1:
                best = min(best, self.tree[l])
                l += 1
            if r & 1:
                r -= 1
                best = min(best, self.tree[r])
            l //= 2
            r //= 2
        return best
`,
    },
    {
        id: "sparse-table",
        world: 2,
        icon: "🕸",
        title: "Sparse table",
        story: "If the numbers NEVER change, you can do better than a segment tree: answer a range-minimum in O(1). Store the minimum of every block of length 1, 2, 4, 8, ... starting at every position. Any range is then covered by two overlapping blocks of the same power-of-two length. For a minimum, overlap does no harm.",
        goal: "Write class SparseTable(nums) with query_min(l, r) for the smallest number in positions l..r. Build in O(n log n), then each query in O(1).",
        hint: "table[0] = nums. table[k][i] = min(table[k-1][i], table[k-1][i + 2^(k-1)]). For a query: length = r - l + 1, k = length.bit_length() - 1, answer min(table[k][l], table[k][r - 2^k + 1]).",
        learned: "Idempotent operations (min, max, gcd) allow overlapping blocks, giving O(1) queries. Sums are not idempotent, which is why they need Fenwick or prefix sums.",
        quiz: { question: "Why may the two blocks overlap for min?", options: ["Counting a number twice does not change the minimum", "Overlapping is faster", "Blocks never overlap"], answer: 0 },
        starter: `class SparseTable:
    def __init__(self, nums):
        pass

    def query_min(self, l, r):
        return None
`,
        check: `import random
S = ns["SparseTable"]
s = S([4, 6, 1, 5, 7, 3])
assert s.query_min(0, 5) == 1 and s.query_min(3, 5) == 3 and s.query_min(4, 4) == 7 and s.query_min(0, 1) == 4, "Check query_min on [4, 6, 1, 5, 7, 3]."
random.seed(10)
for n in [1, 2, 5, 8, 13, 40]:
    a = [random.randint(-30, 30) for _ in range(n)]
    s = S(list(a))
    for l in range(n):
        for r in range(l, n):
            assert s.query_min(l, r) == min(a[l:r + 1]), f"With {a}, query_min({l}, {r}) should be {min(a[l:r + 1])}."
n = 100000
a = [random.randint(0, 10**9) for _ in range(n)]
s = S(a)
for _ in range(100000):
    l = random.randrange(n)
    r = random.randrange(l, n)
    s.query_min(l, r)`,
        solution: `class SparseTable:
    def __init__(self, nums):
        n = len(nums)
        self.table = [list(nums)]
        k = 1
        while (1 << k) <= n:
            prev = self.table[-1]
            half = 1 << (k - 1)
            self.table.append([min(prev[i], prev[i + half]) for i in range(n - (1 << k) + 1)])
            k += 1

    def query_min(self, l, r):
        k = (r - l + 1).bit_length() - 1
        return min(self.table[k][l], self.table[k][r - (1 << k) + 1])
`,
    },

    // ---------- 3: Caches & queues ----------
    {
        id: "lru-cache",
        world: 3,
        icon: "🗃",
        title: "LRU cache",
        story: "A cache keeps recent results so you avoid slow work. When it is full, throw away the Least Recently Used item. Both get and put must be O(1). The classic design is a hash map plus a doubly linked list. In Python, a dict remembers insertion order, so moving a key to the end is delete then insert again.",
        goal: "Write class LRUCache(capacity) with get(key) (the value, or -1 if missing; a hit makes it the most recently used) and put(key, value) (insert or update; if over capacity, remove the least recently used key).",
        hint: "self.data = {}. get: if key in data, value = data.pop(key); data[key] = value; return value. put: data.pop(key, None); data[key] = value; if len(data) > capacity: remove the first key: del data[next(iter(data))].",
        learned: "Caches must evict something. LRU bets that what you used recently you will use again. O(1) needs both fast lookup (a dict) and fast reorder (a linked list, or an ordered dict).",
        quiz: { question: "Which item does an LRU cache remove when full?", options: ["The one not used for the longest time", "The newest one", "A random one"], answer: 0 },
        starter: `class LRUCache:
    def __init__(self, capacity):
        pass

    def get(self, key):
        return -1

    def put(self, key, value):
        pass
`,
        check: `import random
L = ns["LRUCache"]
c = L(2)
c.put(1, 1); c.put(2, 2)
assert c.get(1) == 1, "1 is in the cache."
c.put(3, 3)
assert c.get(2) == -1, "2 was the least recently used, so it was removed when 3 arrived."
c.put(4, 4)
assert c.get(1) == -1 and c.get(3) == 3 and c.get(4) == 4, "1 was removed when 4 arrived."
c = L(1)
c.put(1, 10); c.put(1, 20)
assert c.get(1) == 20, "put on an existing key updates the value."
random.seed(11)
for cap in [1, 2, 3, 5]:
    c = L(cap)
    order = []
    store = {}
    for _ in range(300):
        k = random.randint(1, 8)
        if random.random() < 0.5:
            v = random.randint(0, 99)
            c.put(k, v)
            store[k] = v
            if k in order:
                order.remove(k)
            order.append(k)
            if len(order) > cap:
                del store[order.pop(0)]
        else:
            got = c.get(k)
            if k in order:
                order.remove(k)
                order.append(k)
                assert got == store[k], f"get({k}) should be {store[k]}, not {got}."
            else:
                assert got == -1, f"get({k}) should be -1, not {got}."
c = L(50000)
for i in range(200000):
    c.put(i % 70000, i)
    c.get((i * 7) % 70000)`,
        solution: `class LRUCache:
    def __init__(self, capacity):
        self.capacity = capacity
        self.data = {}

    def get(self, key):
        if key not in self.data:
            return -1
        value = self.data.pop(key)
        self.data[key] = value
        return value

    def put(self, key, value):
        self.data.pop(key, None)
        self.data[key] = value
        if len(self.data) > self.capacity:
            del self.data[next(iter(self.data))]
`,
    },
    {
        id: "time-map",
        world: 3,
        icon: "⏳",
        title: "Time-travelling store",
        story: "A key-value store that remembers every value a key ever had, with timestamps. Asking for key k at time t gives the value that was current at time t: the latest one set at or before t. Timestamps for a key only increase, so each key's history is already sorted, and binary search finds the answer quickly.",
        goal: "Write class TimeMap with set(key, value, timestamp) and get(key, timestamp): the value set with the largest timestamp <= the given one, or '' if there is none.",
        hint: "self.data = {} mapping key to two lists: times and values. set: append to both. get: use bisect.bisect_right(times, timestamp) - 1 to find the last time <= timestamp. If that is -1, return ''.",
        learned: "Data that arrives in order is already sorted, so you can binary search it. bisect_right returns the position to the right of equal items, so minus 1 is the last item <= the target.",
        quiz: { question: "bisect_right(times, t) - 1 gives...", options: ["The last position with time <= t", "The first position with time >= t", "The middle position"], answer: 0 },
        starter: `class TimeMap:
    def __init__(self):
        pass

    def set(self, key, value, timestamp):
        pass

    def get(self, key, timestamp):
        return ""
`,
        check: `import random, bisect
T = ns["TimeMap"]
t = T()
t.set("love", "high", 10)
t.set("love", "low", 20)
assert t.get("love", 5) == "", "Nothing was set before time 10."
assert t.get("love", 10) == "high" and t.get("love", 15) == "high", "From time 10 the value is high."
assert t.get("love", 20) == "low" and t.get("love", 99) == "low", "From time 20 the value is low."
assert t.get("hate", 5) == "", "Unknown keys give an empty string."
random.seed(12)
t = T()
hist = {}
for k in ["a", "b", "c"]:
    times = sorted(random.sample(range(1, 200), 30))
    hist[k] = [(x, f"{k}{x}") for x in times]
    for x, v in hist[k]:
        t.set(k, v, x)
for _ in range(300):
    k = random.choice(["a", "b", "c", "zzz"])
    x = random.randint(0, 210)
    want = ""
    for tt, v in hist.get(k, []):
        if tt <= x:
            want = v
    assert t.get(k, x) == want, f"get({k!r}, {x}) should be {want!r}."
t = T()
n = 100000
for i in range(n):
    t.set("k", str(i), i)
for i in range(n):
    assert t.get("k", i) == str(i)`,
        solution: `import bisect


class TimeMap:
    def __init__(self):
        self.data = {}

    def set(self, key, value, timestamp):
        times, values = self.data.setdefault(key, ([], []))
        times.append(timestamp)
        values.append(value)

    def get(self, key, timestamp):
        if key not in self.data:
            return ""
        times, values = self.data[key]
        i = bisect.bisect_right(times, timestamp) - 1
        return values[i] if i >= 0 else ""
`,
    },
    {
        id: "sliding-window-max",
        world: 3,
        icon: "📊",
        title: "Sliding window maximum",
        story: "A window of size k slides over the list. Report the biggest number in each window. Taking max() of each window costs O(n × k). A monotonic deque keeps the INDEXES of useful candidates in decreasing order of value: the front is always the maximum, and anything smaller than a newer number can never be the maximum again, so it is dropped.",
        goal: "Write max_sliding_window(nums, k): the list of the maximum of every window of k neighbouring numbers. Read the list only about once.",
        hint: "dq = deque() of indexes. For each i: pop from the back while nums[dq[-1]] <= nums[i]. Append i. If dq[0] <= i - k, pop it from the front. Once i >= k - 1, the answer for this window is nums[dq[0]].",
        learned: "A monotonic deque gives the sliding maximum in O(n): each index enters and leaves once. 'Drop what can never win' is the key idea.",
        quiz: { question: "Why drop a smaller number when a bigger one arrives?", options: ["It can never be the maximum while the bigger one is in the window", "It is invalid", "The deque is full"], answer: 0 },
        starter: `def max_sliding_window(nums, k):
    return []
`,
        check: `${READS}import random
f = ns["max_sliding_window"]
for nums, k, want in [([1, 3, -1, -3, 5, 3, 6, 7], 3, [3, 3, 5, 5, 6, 7]), ([1], 1, [1]), ([9, 11], 2, [11]), ([4, 3, 2, 1], 2, [4, 3, 2]), ([1, 2, 3, 4], 4, [4])]:
    got = list(f(list(nums), k))
    assert got == want, f"max_sliding_window({nums}, {k}) should be {want}, not {got}."
random.seed(13)
for _ in range(60):
    nums = [random.randint(-9, 9) for _ in range(random.randint(1, 15))]
    k = random.randint(1, len(nums))
    want = [max(nums[i:i + k]) for i in range(len(nums) - k + 1)]
    got = list(f(list(nums), k))
    assert got == want, f"max_sliding_window({nums}, {k}) should be {want}, not {got}."
n = 100000
big = Reads([random.randint(0, 10**6) for _ in range(n)], limit=8 * n)
assert len(f(big, 5000)) == n - 5000 + 1`,
        solution: `from collections import deque


def max_sliding_window(nums, k):
    dq = deque()
    out = []
    for i, x in enumerate(nums):
        while dq and nums[dq[-1]] <= x:
            dq.pop()
        dq.append(i)
        if dq[0] <= i - k:
            dq.popleft()
        if i >= k - 1:
            out.append(nums[dq[0]])
    return out
`,
    },

    // ---------- 4: AVL trees ----------
    {
        id: "avl-rotations",
        world: 4,
        icon: "🔄",
        title: "Rotations",
        story: "A plain search tree can lean to one side: insert 1, 2, 3, 4, 5 in order and it becomes a long chain, as slow as a list. An AVL tree fixes this with ROTATIONS: a local rearrangement of three nodes that keeps the search order but lowers one side. A right rotation lifts the left child above its parent.",
        goal: "Write rotate_right(y) and rotate_left(x). They return the new top node of the changed part, and must fix the heights (use update(node), already written, on the lower node first).",
        hint: "rotate_right(y): x = y.left; y.left = x.right; x.right = y; update(y); update(x); return x. rotate_left is the mirror image: swap left and right everywhere.",
        learned: "A rotation moves ONE subtree to a new parent (the 'middle' one) and swaps who is on top. The in-order sequence (sorted order) stays the same, only the shape changes. After it, recompute the heights from the bottom up.",
        quiz: { question: "What does a rotation keep unchanged?", options: ["The sorted (in-order) order of the values", "The height", "The root"], answer: 0 },
        starter: `${AVL_NODE}

def rotate_right(y):
    return y


def rotate_left(x):
    return x
`,
        check: `import random
N = ns["Node"]; update = ns["update"]
rr, rl = ns["rotate_right"], ns["rotate_left"]
def inorder(n):
    return inorder(n.left) + [n.val] + inorder(n.right) if n else []
def heights_ok(n):
    if n is None:
        return 0
    h = 1 + max(heights_ok(n.left), heights_ok(n.right))
    assert n.height == h, f"Node {n.val} has height {n.height} but should have {h}."
    return h
y = N(3); y.left = N(2); y.left.left = N(1)
update(y.left); update(y)
r = rr(y)
assert (r.val, r.left.val, r.right.val) == (2, 1, 3) and r.height == 2 and r.left.height == 1 and r.right.height == 1, "Rotating right [3 <- 2 <- 1] makes 2 the root with children 1 and 3."
x = N(1); x.right = N(2); x.right.right = N(3)
update(x.right); update(x)
r = rl(x)
assert (r.val, r.left.val, r.right.val) == (2, 1, 3) and r.height == 2, "Rotating left [1 -> 2 -> 3] makes 2 the root with children 1 and 3."
def build(vals):
    root = None
    for v in vals:
        if root is None:
            root = N(v)
            continue
        cur = root
        while True:
            side = "left" if v < cur.val else "right"
            nxt = getattr(cur, side)
            if nxt is None:
                setattr(cur, side, N(v))
                break
            cur = nxt
    def fix(n):
        if n:
            fix(n.left); fix(n.right); update(n)
    fix(root)
    return root
random.seed(14)
for _ in range(40):
    vals = random.sample(range(100), random.randint(3, 12))
    t = build(vals)
    before = inorder(t)
    if t.left is not None:
        t2 = rr(t)
        assert inorder(t2) == before, "A rotation must keep the sorted order."
        heights_ok(t2)
        t = build(vals)
    if t.right is not None:
        t2 = rl(t)
        assert inorder(t2) == before, "A rotation must keep the sorted order."
        heights_ok(t2)`,
        solution: `${AVL_NODE}${AVL_ROT}`,
    },
    {
        id: "avl-insert",
        world: 4,
        icon: "⚖️",
        title: "Self-balancing insert",
        story: "An AVL tree keeps the heights of every node's two subtrees within 1 of each other (its balance factor is -1, 0 or 1). After an insert, walk back up. If a node is off balance (2 or -2), rotate. There are four cases: left-left and right-right need one rotation. Left-right and right-left need two.",
        goal: "Write insert(root, val): insert val into an AVL tree (ignore duplicates) and return the new root, keeping every node balanced. The rotations are finished for you.",
        hint: "Insert like a normal BST, recursively. Then update(root) and balance = height(root.left) - height(root.right). If balance > 1: if the left child is heavier on the right, rotate_left it first, then return rotate_right(root). If balance < -1: mirror it.",
        learned: "AVL trees guarantee height about 1.44 × log2(n), so search, insert and delete are O(log n) even for sorted input. Red-black trees (used in many standard libraries) make a similar promise with fewer rotations.",
        quiz: { question: "What are the four rebalancing cases?", options: ["Left-left, right-right, left-right, right-left", "Top, bottom, left, right", "Small, medium, large, huge"], answer: 0 },
        starter: `${AVL_NODE}${AVL_ROT}

def insert(root, val):
    return root
`,
        check: `import random, math
N = ns["Node"]; ins = ns["insert"]; height = ns["height"]
def inorder(n):
    return inorder(n.left) + [n.val] + inorder(n.right) if n else []
def check(n):
    if n is None:
        return 0
    lh, rh = check(n.left), check(n.right)
    assert abs(lh - rh) <= 1, f"Node {n.val} is out of balance: left height {lh}, right height {rh}."
    assert n.height == 1 + max(lh, rh), f"Node {n.val} has a wrong stored height."
    return 1 + max(lh, rh)
root = None
for v in [1, 2, 3]:
    root = ins(root, v)
assert root.val == 2 and root.left.val == 1 and root.right.val == 3, "Inserting 1, 2, 3 should rotate so that 2 is the root."
root = None
for v in [3, 1, 2]:
    root = ins(root, v)
assert root.val == 2 and root.left.val == 1 and root.right.val == 3, "Inserting 3, 1, 2 needs a double rotation."
root = None
for v in range(1, 513):
    root = ins(root, v)
h = check(root)
assert inorder(root) == list(range(1, 513)), "The values must stay in sorted order."
assert h <= 1.45 * math.log2(514), f"Sorted input should still give a short tree, but the height is {h}."
random.seed(15)
for _ in range(20):
    vals = [random.randint(0, 200) for _ in range(random.randint(1, 60))]
    root = None
    for v in vals:
        root = ins(root, v)
        check(root)
    assert inorder(root) == sorted(set(vals)), "Values must be sorted and without duplicates."`,
        solution: `${AVL_NODE}${AVL_ROT}

def insert(root, val):
    if root is None:
        return Node(val)
    if val < root.val:
        root.left = insert(root.left, val)
    elif val > root.val:
        root.right = insert(root.right, val)
    else:
        return root
    update(root)
    balance = height(root.left) - height(root.right)
    if balance > 1:
        if height(root.left.left) < height(root.left.right):
            root.left = rotate_left(root.left)
        return rotate_right(root)
    if balance < -1:
        if height(root.right.right) < height(root.right.left):
            root.right = rotate_right(root.right)
        return rotate_left(root)
    return root
`,
    },

    // ---------- 5: Probabilistic structures ----------
    {
        id: "bloom-filter",
        world: 5,
        icon: "🌸",
        title: "Bloom filter",
        story: "Is this username taken? Is this URL malicious? A Bloom filter answers 'definitely NOT in the set' or 'PROBABLY in the set' using only a small array of bits, without storing the items. To add an item, switch on k bits chosen by k different hashes. To ask, check that all k bits are on. A single off bit proves the item was never added. It never forgets an item, but it can claim one it never saw (a false positive).",
        goal: "Write class BloomFilter(size, hashes) with add(item) and might_contain(item). Use a bit array of 'size' bits and 'hashes' different positions per item. Do NOT store the items themselves.",
        hint: "self.bits = [False] * size. positions(item): [hash((i, item)) % size for i in range(hashes)]. add: set those bits. might_contain: all those bits are True.",
        learned: "A Bloom filter trades certainty for memory: 10 bits per item gives about 1% false positives. 'No' is always right and 'yes' is probably right. Databases use them to skip disk reads for keys that are not there.",
        quiz: { question: "A Bloom filter says NO. What do you know?", options: ["The item was definitely never added", "The item was probably not added", "Nothing"], answer: 0 },
        starter: `class BloomFilter:
    def __init__(self, size, hashes):
        pass

    def add(self, item):
        pass

    def might_contain(self, item):
        return True
`,
        check: `B = ns["BloomFilter"]
b = B(10000, 3)
items = [f"user{i}" for i in range(1000)]
for it in items:
    b.add(it)
missing = [it for it in items if not b.might_contain(it)]
assert not missing, f"A Bloom filter must never forget an item, but it forgot {missing[:3]}."
others = [f"other{i}" for i in range(2000)]
fp = sum(b.might_contain(o) for o in others)
assert fp / len(others) < 0.06, f"Too many false positives: {fp} of {len(others)}. Use several different positions per item, and do not return True for everything."
b2 = B(10000, 3)
assert not any(b2.might_contain(o) for o in others[:50]), "An empty filter should answer No."
for name, value in vars(b).items():
    assert not isinstance(value, (set, dict, frozenset)), f"self.{name} is a {type(value).__name__}: do not store the items, only bits."
    if isinstance(value, list):
        assert len(value) <= 10000, f"self.{name} has {len(value)} entries, but the filter has only 10000 bits."
assert "set(" not in src, "Do not use a set: only bits."`,
        solution: `class BloomFilter:
    def __init__(self, size, hashes):
        self.size = size
        self.hashes = hashes
        self.bits = [False] * size

    def _positions(self, item):
        return [hash((i, item)) % self.size for i in range(self.hashes)]

    def add(self, item):
        for p in self._positions(item):
            self.bits[p] = True

    def might_contain(self, item):
        return all(self.bits[p] for p in self._positions(item))
`,
    },
    {
        id: "count-min-sketch",
        world: 5,
        icon: "📈",
        title: "Count-min sketch",
        story: "How many times did each word appear in a stream of billions? A dict of counts would use too much memory. A count-min sketch keeps a small table: depth rows of width counters. Each row has its own hash. To count an item, add 1 in one counter per row. To estimate, take the SMALLEST of its counters. Collisions only ever ADD, so the estimate is never below the truth, and the smallest one is the closest.",
        goal: "Write class CountMinSketch(width, depth) with add(item, count=1) and estimate(item). The estimate must never be lower than the real count. Do not keep a dict of the items.",
        hint: "self.table = [[0] * width for _ in range(depth)]. For row r the column is hash((r, item)) % width. add: add count to each row's counter. estimate: min over the rows.",
        learned: "A count-min sketch counts approximately in fixed memory. It over-counts, never under-counts. The bigger the table, the smaller the error. It finds heavy hitters (the most frequent items) in huge streams.",
        quiz: { question: "Why take the minimum of the counters?", options: ["Collisions only add, so the smallest is the least inflated", "The minimum is the average", "The largest is wrong"], answer: 0 },
        starter: `class CountMinSketch:
    def __init__(self, width, depth):
        pass

    def add(self, item, count=1):
        pass

    def estimate(self, item):
        return 0
`,
        check: `import random
from collections import Counter
C = ns["CountMinSketch"]
random.seed(16)
words = [f"w{int(random.paretovariate(1.2))}" for _ in range(20000)]
true = Counter(words)
c = C(2000, 5)
for w in words:
    c.add(w)
for w, n in true.items():
    assert c.estimate(w) >= n, f"estimate({w!r}) is {c.estimate(w)}, below the true count {n}. A sketch can over-count, but never under-count."
for w, n in true.most_common(5):
    assert c.estimate(w) - n <= 0.02 * len(words), f"estimate({w!r}) is too far off: {c.estimate(w)} instead of about {n}."
assert c.estimate("never-seen-" + "x") <= 0.02 * len(words), "An unseen item should have a small estimate."
c2 = C(100, 4)
c2.add("a", 5); c2.add("a")
assert c2.estimate("a") >= 6, "add(item, count) adds count."
for name, value in vars(c).items():
    assert not isinstance(value, (set, dict, frozenset, Counter)), f"self.{name} is a {type(value).__name__}: do not store the items, only counters."`,
        solution: `class CountMinSketch:
    def __init__(self, width, depth):
        self.width = width
        self.depth = depth
        self.table = [[0] * width for _ in range(depth)]

    def add(self, item, count=1):
        for r in range(self.depth):
            self.table[r][hash((r, item)) % self.width] += count

    def estimate(self, item):
        return min(self.table[r][hash((r, item)) % self.width] for r in range(self.depth))
`,
    },
    {
        id: "consistent-hashing",
        world: 5,
        icon: "💍",
        title: "Consistent hashing",
        story: "You spread keys over servers with hash(key) % number_of_servers. Add or remove ONE server and almost every key moves to another server, so the whole cache goes cold. Consistent hashing places servers (many copies each, called virtual nodes) on a circle. A key belongs to the first server clockwise from its position. Removing a server moves only ITS keys.",
        goal: "Write class HashRing(nodes, replicas=50) with get_node(key), add_node(node) and remove_node(node). Place each node at 'replicas' points on a circle (hash numbers). A key goes to the node at the first point at or after the key's own hash, wrapping around at the end.",
        hint: "Use hashlib.md5(text.encode()).hexdigest() turned into an int as the hash. Keep a sorted list of (point, node). Point for node n, replica i: h(f'{n}#{i}'). get_node: bisect to the first point >= h(key), wrap to 0 if past the end.",
        learned: "Consistent hashing moves only about 1/n of the keys when a server joins or leaves. Many virtual points per server keep the load even. Distributed caches, databases and CDNs use it.",
        quiz: { question: "A server is removed. Which keys move?", options: ["Only the keys that lived on that server", "All keys", "No keys"], answer: 0 },
        starter: `class HashRing:
    def __init__(self, nodes, replicas=50):
        pass

    def get_node(self, key):
        return None

    def add_node(self, node):
        pass

    def remove_node(self, node):
        pass
`,
        check: `from collections import Counter
H = ns["HashRing"]
keys = [f"key{i}" for i in range(6000)]
ring = H(["a", "b", "c", "d"])
before = {k: ring.get_node(k) for k in keys}
assert before == {k: ring.get_node(k) for k in keys}, "The same key must always give the same node."
share = Counter(before.values())
assert set(share) == {"a", "b", "c", "d"} and min(share.values()) > 0.1 * len(keys) and max(share.values()) < 0.45 * len(keys), f"The keys should be spread fairly evenly, but got {dict(share)}. Use many virtual points per node."
ring.remove_node("c")
after = {k: ring.get_node(k) for k in keys}
assert "c" not in set(after.values()), "No key may stay on a removed node."
moved = [k for k in keys if before[k] != after[k]]
assert all(before[k] == "c" for k in moved), "Only keys that were on the removed node may move."
assert len(moved) == share["c"], "Every key of the removed node must move."
ring.add_node("c")
again = {k: ring.get_node(k) for k in keys}
assert again == before, "Adding the node back should restore the same placement."
ring.add_node("e")
grown = {k: ring.get_node(k) for k in keys}
moved = [k for k in keys if grown[k] != before[k]]
assert all(grown[k] == "e" for k in moved), "When a node is added, keys may only move TO the new node."
assert 0.05 * len(keys) < len(moved) < 0.4 * len(keys), f"About 1/5 of the keys should move to the new node, not {len(moved)} of {len(keys)}."`,
        solution: `import bisect
import hashlib


def _h(text):
    return int(hashlib.md5(text.encode()).hexdigest(), 16)


class HashRing:
    def __init__(self, nodes, replicas=50):
        self.replicas = replicas
        self.points = []
        for n in nodes:
            self.add_node(n)

    def add_node(self, node):
        for i in range(self.replicas):
            bisect.insort(self.points, (_h(f"{node}#{i}"), node))

    def remove_node(self, node):
        self.points = [p for p in self.points if p[1] != node]

    def get_node(self, key):
        if not self.points:
            return None
        i = bisect.bisect_left(self.points, (_h(key), ""))
        return self.points[i % len(self.points)][1]
`,
    },

    // ---------- 6: Graph toolbox ----------
    {
        id: "dijkstra",
        world: 6,
        icon: "🛣",
        title: "Shortest paths with weights",
        story: "BFS finds the path with the fewest steps, but roads have lengths. Dijkstra's algorithm always settles the closest unsettled place next, using a min-heap of (distance, node). It needs every weight to be zero or positive.",
        goal: "Write dijkstra(graph, start): graph is a dict from a node to a list of (neighbour, weight). Return a dict from every node reachable from start to its shortest distance.",
        hint: "dist = {}; heap = [(0, start)]. Pop (d, node). If node is already in dist, skip. Set dist[node] = d, and push (d + w, neighbour) for each neighbour not yet in dist.",
        learned: "The heap always gives the nearest unsettled node, so when you pop a node its distance is final. O((V + E) log V). With negative weights this reasoning breaks and you need Bellman-Ford.",
        quiz: { question: "Which node does Dijkstra settle next?", options: ["The closest unsettled one", "The one with the most edges", "A random one"], answer: 0 },
        starter: `def dijkstra(graph, start):
    return {}
`,
        check: `import random
f = ns["dijkstra"]
g = {"a": [("b", 7), ("c", 9), ("f", 14)], "b": [("a", 7), ("c", 10), ("d", 15)], "c": [("a", 9), ("b", 10), ("d", 11), ("f", 2)], "d": [("b", 15), ("c", 11), ("e", 6)], "e": [("d", 6), ("f", 9)], "f": [("a", 14), ("c", 2), ("e", 9)], "z": []}
assert f(g, "a") == {"a": 0, "b": 7, "c": 9, "d": 20, "e": 20, "f": 11}, f"Wrong distances: {f(g, 'a')}"
assert f(g, "z") == {"z": 0}, "From z nothing else is reachable."
def ref(graph, s):
    dist = {s: 0}
    for _ in range(len(graph)):
        for u, edges in graph.items():
            if u in dist:
                for v, w in edges:
                    if v not in dist or dist[u] + w < dist[v]:
                        dist[v] = dist[u] + w
    return dist
random.seed(17)
for _ in range(60):
    n = random.randint(1, 9)
    graph = {i: [] for i in range(n)}
    for _ in range(random.randint(0, 20)):
        a, b = random.randrange(n), random.randrange(n)
        graph[a].append((b, random.randint(0, 9)))
    got = f({k: list(v) for k, v in graph.items()}, 0)
    assert got == ref(graph, 0), f"On {graph} from 0 the distances should be {ref(graph, 0)}, not {got}."`,
        solution: `import heapq


def dijkstra(graph, start):
    dist = {}
    heap = [(0, start)]
    while heap:
        d, node = heapq.heappop(heap)
        if node in dist:
            continue
        dist[node] = d
        for nxt, w in graph.get(node, []):
            if nxt not in dist:
                heapq.heappush(heap, (d + w, nxt))
    return dist
`,
    },
    {
        id: "kruskal",
        world: 6,
        icon: "🌉",
        title: "Cheapest network",
        story: "Connect all n towns with cables so that every town can reach every other, and the total cost is as small as possible. That is a minimum spanning tree. Kruskal's algorithm: sort the cables by cost, and take each one unless it would make a loop. Union-Find answers 'would it make a loop?'.",
        goal: "Write min_spanning_tree(n, edges): towns are 0..n-1 and edges is a list of (a, b, cost). Return the total cost of the cheapest way to connect everything, or -1 if it is impossible.",
        hint: "Sort edges by cost. Use a UnionFind (write a small one, or reuse the idea from the earlier mission). For each edge, if union(a, b) joins two groups, add its cost and count it. Stop at n - 1 edges. If fewer were used, return -1.",
        learned: "Greedy works here: the cheapest edge that does not make a loop is always safe to take. Sorting costs O(E log E), union-find is almost free.",
        quiz: { question: "Kruskal skips an edge when...", options: ["Its ends are already connected", "It is the cheapest", "It is the longest"], answer: 0 },
        starter: `def min_spanning_tree(n, edges):
    return -1
`,
        check: `import random, itertools
f = ns["min_spanning_tree"]
for n, edges, want in [(4, [(0, 1, 1), (1, 2, 2), (2, 3, 3), (0, 3, 10), (0, 2, 4)], 6), (1, [], 0), (3, [(0, 1, 5)], -1), (2, [(0, 1, 7), (0, 1, 3)], 3), (0, [], 0)]:
    got = f(n, list(edges))
    assert got == want, f"min_spanning_tree({n}, {edges}) should be {want}, not {got}."
def connected(n, chosen):
    parent = list(range(n))
    def find(x):
        while parent[x] != x:
            x = parent[x]
        return x
    for a, b, w in chosen:
        ra, rb = find(a), find(b)
        if ra == rb:
            return False
        parent[ra] = rb
    return True
def brute(n, edges):
    if n <= 1:
        return 0
    best = None
    for combo in itertools.combinations(edges, n - 1):
        if connected(n, combo):
            c = sum(w for _, _, w in combo)
            best = c if best is None else min(best, c)
    return -1 if best is None else best
random.seed(18)
for _ in range(60):
    n = random.randint(1, 6)
    edges = [(random.randrange(n), random.randrange(n), random.randint(1, 9)) for _ in range(random.randint(0, 9))]
    assert f(n, list(edges)) == brute(n, edges), f"min_spanning_tree({n}, {edges}) should be {brute(n, edges)}."`,
        solution: `def min_spanning_tree(n, edges):
    parent = list(range(n))

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    total = 0
    used = 0
    for a, b, w in sorted(edges, key=lambda e: e[2]):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[ra] = rb
            total += w
            used += 1
    return total if used == max(0, n - 1) else -1
`,
    },
    {
        id: "topological-sort",
        world: 6,
        icon: "📋",
        title: "Topological order",
        story: "Tasks with dependencies: edge (a, b) means a must come before b. A topological order lists every task so that each one comes after everything it depends on. If the dependencies form a loop, no order exists. Build systems, spreadsheets and package installers all do this.",
        goal: "Write topo_order(n, edges): tasks 0..n-1, edges is a list of (a, b) meaning a before b. Return a list with every task in a valid order, or [] if there is a cycle.",
        hint: "Count how many dependencies each task has. Start with a queue of tasks that have none. Take one, add it to the order, and lower the count of the tasks that depend on it, queueing those that reach 0. If the order has fewer than n tasks, there is a cycle.",
        learned: "Kahn's algorithm is O(V + E). The leftover tasks when the queue runs dry are exactly those stuck in or behind a cycle.",
        quiz: { question: "The order has fewer than n tasks at the end. Why?", options: ["There is a cycle", "Some tasks have no edges", "The queue was too small"], answer: 0 },
        starter: `def topo_order(n, edges):
    return []
`,
        check: `import random
f = ns["topo_order"]
def has_cycle(n, edges):
    adj = [[] for _ in range(n)]
    for a, b in edges:
        adj[a].append(b)
    state = [0] * n
    def dfs(u):
        state[u] = 1
        for v in adj[u]:
            if state[v] == 1 or (state[v] == 0 and dfs(v)):
                return True
        state[u] = 2
        return False
    return any(state[u] == 0 and dfs(u) for u in range(n))
def valid(n, edges, order):
    if sorted(order) != list(range(n)):
        return False
    pos = {t: i for i, t in enumerate(order)}
    return all(pos[a] < pos[b] for a, b in edges)
for n, edges in [(4, [(0, 1), (1, 2), (0, 3), (3, 2)]), (3, []), (1, []), (5, [(4, 3), (3, 2), (2, 1), (1, 0)])]:
    got = f(n, list(edges))
    assert valid(n, edges, list(got)), f"topo_order({n}, {edges}) gave {got}, which is not a valid order."
assert list(f(2, [(0, 1), (1, 0)])) == [], "A cycle has no order: return []."
assert list(f(1, [(0, 0)])) == [], "A task that depends on itself is a cycle."
random.seed(19)
for _ in range(80):
    n = random.randint(1, 8)
    edges = [(random.randrange(n), random.randrange(n)) for _ in range(random.randint(0, 10))]
    got = list(f(n, list(edges)))
    if has_cycle(n, edges):
        assert got == [], f"topo_order({n}, {edges}) has a cycle, so it should be []."
    else:
        assert valid(n, edges, got), f"topo_order({n}, {edges}) gave {got}, which is not a valid order."`,
        solution: `from collections import deque


def topo_order(n, edges):
    needs = [0] * n
    after = [[] for _ in range(n)]
    for a, b in edges:
        after[a].append(b)
        needs[b] += 1
    queue = deque(t for t in range(n) if needs[t] == 0)
    order = []
    while queue:
        t = queue.popleft()
        order.append(t)
        for nxt in after[t]:
            needs[nxt] -= 1
            if needs[nxt] == 0:
                queue.append(nxt)
    return order if len(order) == n else []
`,
    },
];

export const missions: Mission[] = rotateQuiz(basics);

export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);
