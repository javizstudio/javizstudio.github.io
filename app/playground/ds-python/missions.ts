// Data Structures in Python: write the structures yourself. The code runs as real Python (Pyodide, in the browser)
// and hidden tests check it, the same way as Python Captain. Some tests also count how many items your code reads,
// so a loop inside a loop is caught: it is correct but too slow.
//   check:    hidden Python. It sees `ns` (your variables, functions, classes), `out` (what was printed) and `src` (your code).
//   solution: used by the tests and by "write the code for me".

import type { SimMission } from "../components/sim";

export const WORLDS = [
    { icon: "📦", title: "Lists", summary: "Python's list is an array. Slicing, one pass over the data, and merging with two pointers." },
    { icon: "🥞", title: "Stacks & queues", summary: "Build a Stack and a Queue, match brackets with a stack, and keep the last n items with a deque." },
    { icon: "🔗", title: "Linked lists", summary: "Nodes that point to the next node. Walk, find, reverse and remove by changing pointers." },
    { icon: "🗝", title: "Hash maps", summary: "dict and set for fast lookups, and your own hash table with buckets and chains." },
    { icon: "🌳", title: "Trees", summary: "A binary search tree: insert, contains, in-order, height and level by level." },
    { icon: "⛰", title: "Heaps", summary: "heapq, and a min-heap of your own that sifts values up and down." },
    { icon: "🕸", title: "Graphs", summary: "A graph as a dict of neighbours. Breadth-first, depth-first, shortest path and connected parts." },
] as const;

export const RANKS = [
    { from: 0, icon: "🐣", title: "Rookie" },
    { from: 5, icon: "👨‍💻", title: "Junior Dev" },
    { from: 10, icon: "🧑‍🔧", title: "Engineer" },
    { from: 17, icon: "🏗", title: "Architect" },
    { from: 23, icon: "🧙", title: "Algorithm Wizard" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Data Structure Master" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export type Mission = SimMission & {
    hint: string;
    starter: string;
    check: string;
    solution: string;
};

/** A list that counts how many items the code reads from it, and stops it when it reads far too many. */
const READS = `class Reads(list):
    def __init__(self, items, limit):
        super().__init__(items)
        self.reads = 0
        self.limit = limit

    def _tick(self, n=1):
        self.reads += n
        if self.reads > self.limit:
            raise AssertionError(f"Your code read {self.reads} items from a list of {len(self)}. Reading each item about once is enough. Is there a loop inside a loop?")

    def __iter__(self):
        for x in list.__iter__(self):
            self._tick()
            yield x

    def __getitem__(self, i):
        self._tick()
        return list.__getitem__(self, i)

`;

// ---------- code shared by several missions (a mission starts from the finished code of the one before it) ----------
const NODE_LL = `class Node:
    def __init__(self, value, next=None):
        self.value = value
        self.next = next


class LinkedList:
    def __init__(self):
        self.head = None
`;
const LL_BUILD = `
    def prepend(self, value):
        self.head = Node(value, self.head)

    def append(self, value):
        node = Node(value)
        if self.head is None:
            self.head = node
            return
        cur = self.head
        while cur.next:
            cur = cur.next
        cur.next = node

    def to_list(self):
        out = []
        cur = self.head
        while cur:
            out.append(cur.value)
            cur = cur.next
        return out
`;
const LL_FIND = `
    def __len__(self):
        n = 0
        cur = self.head
        while cur:
            n += 1
            cur = cur.next
        return n

    def find(self, value):
        i = 0
        cur = self.head
        while cur:
            if cur.value == value:
                return i
            cur = cur.next
            i += 1
        return -1
`;
const LL_REVERSE = `
    def reverse(self):
        prev = None
        cur = self.head
        while cur:
            nxt = cur.next
            cur.next = prev
            prev = cur
            cur = nxt
        self.head = prev
`;
const LL_REMOVE = `
    def remove(self, value):
        prev = None
        cur = self.head
        while cur:
            if cur.value == value:
                if prev:
                    prev.next = cur.next
                else:
                    self.head = cur.next
                return True
            prev = cur
            cur = cur.next
        return False
`;

const NODE_TREE = `class Node:
    def __init__(self, value):
        self.value = value
        self.left = None
        self.right = None


class BST:
    def __init__(self):
        self.root = None
`;
const BST_INSERT = `
    def insert(self, value):
        if self.root is None:
            self.root = Node(value)
            return
        cur = self.root
        while True:
            if value == cur.value:
                return
            side = "left" if value < cur.value else "right"
            nxt = getattr(cur, side)
            if nxt is None:
                setattr(cur, side, Node(value))
                return
            cur = nxt

    def contains(self, value):
        cur = self.root
        while cur:
            if value == cur.value:
                return True
            cur = cur.left if value < cur.value else cur.right
        return False
`;
const BST_INORDER = `
    def inorder(self):
        out = []

        def walk(node):
            if node:
                walk(node.left)
                out.append(node.value)
                walk(node.right)

        walk(self.root)
        return out
`;
const BST_HEIGHT = `
    def height(self):
        def h(node):
            return 0 if node is None else 1 + max(h(node.left), h(node.right))

        return h(self.root)
`;

/** Builds a BST from values, using the player's class, for the tree checks */
const BUILD_TREE = `def tree_of(values):
    t = ns["BST"]()
    for v in values:
        t.insert(v)
    return t

`;

const GRAPH = `G = {"A": ["B", "C"], "B": ["A", "D"], "C": ["A", "D"], "D": ["B", "C", "E"], "E": ["D"]}
`;

const basics: Mission[] = [
    // ---------- World 1: Lists ----------
    {
        id: "second-largest",
        world: 0,
        icon: "🥈",
        title: "Second largest",
        story: "A Python list is an array: items in numbered boxes, read by position in 1 step. You can find things in one trip along the list, with no sorting.",
        goal: "Write second_largest(nums): the second largest DIFFERENT value, or None if there is not one. Make one pass over the list.",
        hint: "Keep two variables, largest and second. For each n: if n beats largest, the old largest becomes second. Otherwise, if n is different from largest and beats second, it becomes second.",
        learned: "One pass with a couple of variables is O(n): the work grows in step with the list. Sorting would be O(n log n), which is slower.",
        quiz: { question: "Finding the second largest in one pass over n items takes about...", options: ["n steps", "n × n steps", "1 step"], answer: 0 },
        starter: `def second_largest(nums):
    # return the second largest DIFFERENT value, or None
    return None
`,
        check: `f = ns["second_largest"]
assert f([3, 1, 4, 1, 5]) == 4, f"second_largest([3, 1, 4, 1, 5]) should be 4 but gave {f([3, 1, 4, 1, 5])!r}."
assert f([5, 5, 5]) is None, "All the values are the same, so there is no second largest. Return None."
assert f([2, 9]) == 2, "second_largest([2, 9]) should be 2."
assert f([-3, -1, -2]) == -2, "Negative numbers must work too."
assert f([]) is None and f([7]) is None, "With fewer than two different values, return None."`,
        solution: `def second_largest(nums):
    largest = second = None
    for n in nums:
        if largest is None or n > largest:
            largest, second = n, largest
        elif n != largest and (second is None or n > second):
            second = n
    return second
`,
    },
    {
        id: "rotate-left",
        world: 0,
        icon: "🔄",
        title: "Rotate a list",
        story: "Slicing cuts a list in pieces: items[k:] is everything from position k, and items[:k] is everything before it. Glue the pieces in a new order to rotate.",
        goal: "Write rotate_left(items, k): a NEW list with the first k items moved to the end. k can be bigger than the list.",
        hint: "k = k % len(items) first (and return [] for an empty list). Then return items[k:] + items[:k].",
        learned: "k % len(items) wraps a big k round the list. Slices make new lists, so the original is left alone.",
        quiz: { question: "[1, 2, 3, 4, 5] rotated left by 2 is...", options: ["[3, 4, 5, 1, 2]", "[4, 5, 1, 2, 3]", "[2, 3, 4, 5, 1]"], answer: 0 },
        starter: `def rotate_left(items, k):
    return items
`,
        check: `f = ns["rotate_left"]
assert f([1, 2, 3, 4, 5], 2) == [3, 4, 5, 1, 2], f"rotate_left([1, 2, 3, 4, 5], 2) should be [3, 4, 5, 1, 2] but gave {f([1, 2, 3, 4, 5], 2)!r}."
assert f([1, 2, 3, 4, 5], 7) == [3, 4, 5, 1, 2], "k can be bigger than the list: rotating by 7 is the same as rotating by 2."
assert f([1, 2, 3], 0) == [1, 2, 3] and f([], 3) == [], "k = 0 and an empty list must work."
orig = [1, 2, 3]
f(orig, 1)
assert orig == [1, 2, 3], "Return a NEW list. Do not change the list you were given."`,
        solution: `def rotate_left(items, k):
    if not items:
        return []
    k %= len(items)
    return items[k:] + items[:k]
`,
    },
    {
        id: "remove-duplicates",
        world: 0,
        icon: "🧹",
        title: "Remove duplicates",
        story: "To drop repeats you must remember what you have already seen. A list remembers slowly (looking in it checks every item). A set remembers fast.",
        goal: "Write remove_duplicates(items): the items without repeats, in their original order. Use a set to remember what you have seen.",
        hint: "seen = set() and out = []. For each x: if x is not in seen, add it to seen and append it to out.",
        learned: "x in a set is O(1) on average, so the whole job is O(n). Checking x in a list is O(n), which would make it O(n²).",
        quiz: { question: "Why use a set to remember what you have seen?", options: ["Looking in a set is fast", "A set keeps the order", "A set is smaller"], answer: 0 },
        starter: `def remove_duplicates(items):
    return list(items)
`,
        check: `${READS}f = ns["remove_duplicates"]
assert f([3, 1, 3, 2, 1]) == [3, 1, 2], f"remove_duplicates([3, 1, 3, 2, 1]) should be [3, 1, 2] but gave {f([3, 1, 3, 2, 1])!r}. Keep the first of each value, in order."
assert f([]) == [] and f([1, 1, 1]) == [1], "An empty list gives [], and all-the-same gives one item."
assert "set" in src, "Use a set to remember what you have already seen. Looking in a set is fast (O(1))."
big = Reads(list(range(3000)) + list(range(1500)), limit=4 * 4500)
assert f(big) == list(range(3000)), "The answer for the big list is wrong."`,
        solution: `def remove_duplicates(items):
    seen = set()
    out = []
    for x in items:
        if x not in seen:
            seen.add(x)
            out.append(x)
    return out
`,
    },
    {
        id: "merge-sorted",
        world: 0,
        icon: "🧵",
        title: "Merge two sorted lists",
        story: "Two lists are already sorted. You do not need to sort the result: keep one finger on each list, take the smaller item, and move that finger on. These are two pointers.",
        goal: "Write merge_sorted(a, b): one sorted list with every item of both. Do not call sort or sorted: use two pointers.",
        hint: "i = j = 0. While both lists have items left: append the smaller of a[i] and b[j] and move that pointer. Then add whatever is left: out.extend(a[i:]) and out.extend(b[j:]).",
        learned: "Merging with two pointers is O(n + m): each item is looked at once. This is the merge step of merge sort.",
        quiz: { question: "Merging sorted lists of n and m items with two pointers takes...", options: ["About n + m steps", "About n × m steps", "About log n steps"], answer: 0 },
        starter: `def merge_sorted(a, b):
    return []
`,
        check: `${READS}import re
f = ns["merge_sorted"]
assert f([1, 4, 7], [2, 3, 9]) == [1, 2, 3, 4, 7, 9], f"merge_sorted([1, 4, 7], [2, 3, 9]) should be [1, 2, 3, 4, 7, 9] but gave {f([1, 4, 7], [2, 3, 9])!r}."
assert f([], [1, 2]) == [1, 2] and f([1, 2], []) == [1, 2] and f([], []) == [], "An empty list on either side must work."
assert f([1, 1, 2], [1, 3]) == [1, 1, 1, 2, 3], "Repeated values must all be kept."
assert not re.search(r"\\.sort\\(|(?<![\\w])sorted\\(", src), "Do not sort. Both lists are already sorted: use two pointers instead."
a = Reads(range(0, 4000, 2), limit=10**9)
b = Reads(range(1, 4001, 2), limit=10**9)
a.limit = b.limit = 6 * (len(a) + len(b))
assert f(a, b) == list(range(4000)), "The merged big lists are wrong."`,
        solution: `def merge_sorted(a, b):
    out = []
    i = j = 0
    while i < len(a) and j < len(b):
        if a[i] <= b[j]:
            out.append(a[i])
            i += 1
        else:
            out.append(b[j])
            j += 1
    out.extend(a[i:])
    out.extend(b[j:])
    return out
`,
    },

    // ---------- World 2: Stacks & queues ----------
    {
        id: "stack-class",
        world: 1,
        icon: "🥞",
        title: "Build a Stack",
        story: "A stack lets you touch only the top: last in, first out. A Python list already does it well: append adds on top and pop removes from the top, both in 1 step.",
        goal: "Finish the Stack class: push(x), pop(), peek(), is_empty() and len(stack). pop and peek on an empty stack raise IndexError.",
        hint: "self.items.append(x) for push, self.items.pop() for pop, self.items[-1] for peek. Check for empty first and raise IndexError(\"empty stack\").",
        learned: "A stack is a list where you only use one end. push and pop are O(1). Undo buttons and the call stack of your program work like this.",
        quiz: { question: "After push 1, push 2, push 3, what does pop() give?", options: ["3", "1", "2"], answer: 0 },
        starter: `class Stack:
    def __init__(self):
        self.items = []

    # add push, pop, peek, is_empty and __len__
`,
        check: `S = ns["Stack"]
s = S()
assert s.is_empty() is True and len(s) == 0, "A new stack is empty: is_empty() should be True and len() 0."
s.push(1)
s.push(2)
s.push(3)
assert len(s) == 3 and s.peek() == 3 and s.is_empty() is False, "After three pushes the stack has 3 items and 3 is on top."
assert s.pop() == 3 and s.pop() == 2, "pop should give back the NEWEST item first (last in, first out)."
assert s.peek() == 1 and len(s) == 1, "peek looks at the top without removing it."
s.pop()
for name in ("pop", "peek"):
    try:
        getattr(s, name)()
    except IndexError:
        pass
    else:
        raise AssertionError(f"{name}() on an empty stack should raise IndexError.")`,
        solution: `class Stack:
    def __init__(self):
        self.items = []

    def push(self, x):
        self.items.append(x)

    def pop(self):
        if not self.items:
            raise IndexError("pop from an empty stack")
        return self.items.pop()

    def peek(self):
        if not self.items:
            raise IndexError("peek at an empty stack")
        return self.items[-1]

    def is_empty(self):
        return not self.items

    def __len__(self):
        return len(self.items)
`,
    },
    {
        id: "balanced",
        world: 1,
        icon: "🧩",
        title: "Matching brackets",
        story: "Editors check that every ( has a ) and that they close in the right order. The most recent opening bracket must be closed first: that is exactly what a stack gives you.",
        goal: "Write is_balanced(text): True if every ( [ { is closed by the matching ) ] } in the right order. Ignore other characters.",
        hint: "Push each opening bracket. For a closing bracket, pop and check that it matches (return False if the stack is empty or it does not match). At the end the stack must be empty.",
        learned: "A stack remembers what is still open, newest first. One pass over the text, so it is O(n).",
        quiz: { question: "Is \"([)]\" balanced?", options: ["No: they close in the wrong order", "Yes: every bracket has a partner", "Yes: it has equal opens and closes"], answer: 0 },
        starter: `def is_balanced(text):
    return True
`,
        check: `f = ns["is_balanced"]
for good in ["", "()", "([]{})", "a(b)c", "{[()()]}"]:
    assert f(good) is True, f"is_balanced({good!r}) should be True."
for bad in ["(", ")", ")(", "([)]", "((", "{[}]", "(()"]:
    assert f(bad) is False, f"is_balanced({bad!r}) should be False."`,
        solution: `def is_balanced(text):
    pairs = {")": "(", "]": "[", "}": "{"}
    stack = []
    for ch in text:
        if ch in "([{":
            stack.append(ch)
        elif ch in pairs:
            if not stack or stack.pop() != pairs[ch]:
                return False
    return not stack
`,
    },
    {
        id: "queue-class",
        world: 1,
        icon: "🚶",
        title: "Build a Queue",
        story: "A queue is a line: first in, first out. A plain list is slow at the front, because list.pop(0) shifts every other item. collections.deque (say \"deck\") is made for both ends.",
        goal: "Finish the Queue class using the deque: enqueue(x), dequeue() (use popleft) and len(queue). dequeue on an empty queue raises IndexError.",
        hint: "self.items.append(x) for enqueue, self.items.popleft() for dequeue. popleft is 1 step; list.pop(0) is n steps.",
        learned: "deque.popleft() is O(1), but list.pop(0) is O(n) because everything shifts. Pick the right tool and a queue stays fast with a million items.",
        quiz: { question: "Which is O(1) for taking from the FRONT?", options: ["deque.popleft()", "list.pop(0)", "Neither"], answer: 0 },
        starter: `from collections import deque


class Queue:
    def __init__(self):
        self.items = deque()

    # add enqueue, dequeue and __len__
`,
        check: `from collections import deque
Q = ns["Queue"]
q = Q()
assert len(q) == 0, "A new queue is empty."
for name in ("Ann", "Bo", "Cy"):
    q.enqueue(name)
assert len(q) == 3, "After three enqueues the queue has 3 people."
assert q.dequeue() == "Ann" and q.dequeue() == "Bo", "dequeue should give back the person who waited LONGEST (first in, first out)."
assert len(q) == 1
q.dequeue()
try:
    q.dequeue()
except IndexError:
    pass
else:
    raise AssertionError("dequeue on an empty queue should raise IndexError.")
assert isinstance(q.items, deque) and "popleft" in src, "Keep the items in a deque and use popleft(): it takes from the front in 1 step."
big = Q()
for i in range(100000):
    big.enqueue(i)
for i in range(100000):
    assert big.dequeue() == i`,
        solution: `from collections import deque


class Queue:
    def __init__(self):
        self.items = deque()

    def enqueue(self, x):
        self.items.append(x)

    def dequeue(self):
        if not self.items:
            raise IndexError("dequeue from an empty queue")
        return self.items.popleft()

    def __len__(self):
        return len(self.items)
`,
    },
    {
        id: "last-n",
        world: 1,
        icon: "🪟",
        title: "Remember the last n",
        story: "A deque can have a maximum length. Once it is full, adding a new item pushes the oldest out of the other end. That is perfect for \"the last 10 things\": recent files, the last few log lines.",
        goal: "Write last_n(items, n): the last n items of any iterable as a list. Use deque(items, maxlen=n). It must read the items only once, so it also works on a generator.",
        hint: "list(deque(items, maxlen=n)). A deque with a maxlen throws away the oldest items by itself.",
        learned: "deque(maxlen=n) keeps only the newest n items, in O(1) per item and with O(n) memory, however long the input is.",
        quiz: { question: "A deque has maxlen=3 and holds 1, 2, 3. You append 4. It now holds...", options: ["2, 3, 4", "1, 2, 3, 4", "1, 2, 4"], answer: 0 },
        starter: `from collections import deque


def last_n(items, n):
    return []
`,
        check: `f = ns["last_n"]
assert f(range(10), 3) == [7, 8, 9], f"last_n(range(10), 3) should be [7, 8, 9] but gave {f(range(10), 3)!r}."
assert f([1, 2], 5) == [1, 2] and f([], 3) == [], "If there are fewer than n items, return them all."
assert f((x for x in range(5)), 2) == [3, 4], "It must work on a generator, which can only be read once."
assert f([1, 2, 3], 0) == [], "n = 0 gives an empty list."
assert "maxlen" in src, "Use deque(items, maxlen=n)."`,
        solution: `from collections import deque


def last_n(items, n):
    return list(deque(items, maxlen=n))
`,
    },

    // ---------- World 3: Linked lists ----------
    {
        id: "ll-build",
        world: 2,
        icon: "🔗",
        title: "Nodes and pointers",
        story: "A linked list is a chain of Node objects. Each Node holds a value and next, a pointer to the following node. The list only knows its head. There are no numbered boxes.",
        goal: "Finish the LinkedList: prepend(value) adds at the head, append(value) adds at the end (walk to the last node), and to_list() returns the values in order.",
        hint: "prepend: self.head = Node(value, self.head). append: if the list is empty set the head, otherwise walk with cur = cur.next until cur.next is None. to_list: walk the chain and collect cur.value.",
        learned: "prepend is O(1): only one pointer changes. append is O(n) because you must walk to the end first (unless you also keep a tail pointer).",
        quiz: { question: "Adding at the head of a linked list takes...", options: ["1 step", "n steps", "log n steps"], answer: 0 },
        starter: `${NODE_LL}
    # add prepend, append and to_list
`,
        check: `L, N = ns["LinkedList"], ns["Node"]
ll = L()
assert ll.to_list() == [], "An empty list gives []."
ll.prepend(2)
ll.prepend(1)
ll.append(3)
ll.append(4)
assert ll.to_list() == [1, 2, 3, 4], f"After prepend(2), prepend(1), append(3), append(4) the list should be [1, 2, 3, 4] but is {ll.to_list()!r}."
assert isinstance(ll.head, N) and ll.head.value == 1 and ll.head.next.value == 2, "head must be a Node, and each Node must point to the next one."
count, node = 0, ll.head
while node:
    count += 1
    node = node.next
assert count == 4, "The chain of next pointers should have exactly 4 nodes."
e = L()
e.append(9)
assert e.to_list() == [9] and e.head.next is None, "append on an empty list should make that node the head."`,
        solution: NODE_LL + LL_BUILD,
    },
    {
        id: "ll-find",
        world: 2,
        icon: "🔍",
        title: "Walk the list",
        story: "There are no positions in a linked list, so to find something you follow the arrows from the head, one node at a time.",
        goal: "Add __len__ (how many nodes) and find(value): the position of the first node holding value, or -1.",
        hint: "Walk with cur = self.head and a counter i. Return i when cur.value == value, otherwise move on. Return -1 at the end.",
        learned: "Walking is O(n): the list has no shortcut to the middle. An array reads position i in 1 step but a linked list needs i steps.",
        quiz: { question: "Reading the 500th item of a linked list takes about...", options: ["500 steps", "1 step", "9 steps"], answer: 0 },
        starter: `${NODE_LL}${LL_BUILD}
    # add __len__ and find
`,
        check: `L = ns["LinkedList"]
ll = L()
for v in [10, 20, 30, 20]:
    ll.append(v)
assert len(ll) == 4 and len(L()) == 0, "len(list) should count the nodes (and be 0 for an empty list)."
assert ll.find(10) == 0 and ll.find(30) == 2, "find returns the position, counting from 0."
assert ll.find(20) == 1, "find returns the FIRST match."
assert ll.find(99) == -1 and L().find(1) == -1, "A value that is not there gives -1."`,
        solution: NODE_LL + LL_BUILD + LL_FIND,
    },
    {
        id: "ll-reverse",
        world: 2,
        icon: "🔃",
        title: "Reverse the arrows",
        story: "To reverse a linked list you do not make a new one: you turn every next pointer round, node by node. Keep track of the previous node so you do not lose your place.",
        goal: "Add reverse(): reverse the list in place by changing the pointers. No new nodes, and no extra list.",
        hint: "prev = None, cur = self.head. Loop: nxt = cur.next, then cur.next = prev, then prev = cur, then cur = nxt. At the end self.head = prev.",
        learned: "Reversing is O(n) time and O(1) extra space: three variables (prev, cur, nxt) are all you need.",
        quiz: { question: "Why keep the next node in a variable before changing cur.next?", options: ["Otherwise the rest of the list is lost", "To make it faster", "Python requires it"], answer: 0 },
        starter: `${NODE_LL}${LL_BUILD}${LL_FIND}
    # add reverse
`,
        check: `L = ns["LinkedList"]
ll = L()
for v in [1, 2, 3, 4]:
    ll.append(v)
before = []
node = ll.head
while node:
    before.append(node)
    node = node.next
ll.reverse()
assert ll.to_list() == [4, 3, 2, 1], f"After reverse the list should be [4, 3, 2, 1] but is {ll.to_list()!r}."
assert ll.head is before[-1] and before[0].next is None, "Reverse in place: re-use the SAME nodes and turn their pointers round. The old head must now be the last node."
e = L()
e.reverse()
assert e.to_list() == [], "Reversing an empty list must work."
s = L()
s.append(7)
s.reverse()
assert s.to_list() == [7], "Reversing a one-item list must work."`,
        solution: NODE_LL + LL_BUILD + LL_FIND + LL_REVERSE,
    },
    {
        id: "ll-remove",
        world: 2,
        icon: "✂",
        title: "Cut a node out",
        story: "To remove a node, make the node BEFORE it point past it. The first node is special, because nothing points to it: you move the head.",
        goal: "Add remove(value): remove the first node holding value and return True. Return False if there is none. It must handle the head, the middle and the end.",
        hint: "Walk with prev and cur. When cur.value == value: if prev exists, prev.next = cur.next, otherwise self.head = cur.next.",
        learned: "Removing is just re-pointing one arrow, once you have walked to the node. Finding it is O(n), but nothing is shifted like in an array.",
        quiz: { question: "To remove a middle node you change...", options: ["The pointer of the node before it", "Every node's value", "The head only"], answer: 0 },
        starter: `${NODE_LL}${LL_BUILD}${LL_FIND}${LL_REVERSE}
    # add remove
`,
        check: `L = ns["LinkedList"]
def make(*vals):
    ll = L()
    for v in vals:
        ll.append(v)
    return ll
ll = make(1, 2, 3, 4)
assert ll.remove(3) is True and ll.to_list() == [1, 2, 4], "Removing a middle value."
assert ll.remove(1) is True and ll.to_list() == [2, 4], "Removing the head: the head must move on."
assert ll.remove(4) is True and ll.to_list() == [2], "Removing the last node."
assert ll.remove(99) is False and ll.to_list() == [2], "A missing value returns False and changes nothing."
assert ll.remove(2) is True and ll.to_list() == [] and ll.head is None, "Removing the only node leaves an empty list."
dup = make(5, 5, 5)
dup.remove(5)
assert dup.to_list() == [5, 5], "Only the FIRST match is removed."
assert L().remove(1) is False, "Removing from an empty list returns False."`,
        solution: NODE_LL + LL_BUILD + LL_FIND + LL_REVERSE + LL_REMOVE,
    },

    // ---------- World 4: Hash maps ----------
    {
        id: "word-count",
        world: 3,
        icon: "🔢",
        title: "Count the words",
        story: "A dict is Python's hash map: key → value, with lookups in about 1 step. The word is the key and its count is the value, so counting needs one trip through the text.",
        goal: "Write word_count(text): a dict of how many times each word appears. Ignore capital letters. Words are separated by spaces.",
        hint: "counts = {} then for word in text.lower().split(): counts[word] = counts.get(word, 0) + 1.",
        learned: "dict.get(key, default) reads safely. Counting with a dict is O(n): one lookup and one store per word. (collections.Counter does the same job.)",
        quiz: { question: "What does {\"a\": 1}.get(\"b\", 0) give?", options: ["0", "None", "An error"], answer: 0 },
        starter: `def word_count(text):
    counts = {}
    return counts
`,
        check: `f = ns["word_count"]
assert f("to be or not to be") == {"to": 2, "be": 2, "or": 1, "not": 1}, f"Wrong counts for 'to be or not to be': {f('to be or not to be')!r}."
assert f("Go go GO") == {"go": 3}, "Ignore capital letters: Go, go and GO are the same word."
assert f("") == {}, "No words gives an empty dict."`,
        solution: `def word_count(text):
    counts = {}
    for word in text.lower().split():
        counts[word] = counts.get(word, 0) + 1
    return counts
`,
    },
    {
        id: "two-sum",
        world: 3,
        icon: "➕",
        title: "Two numbers that add up",
        story: "A famous interview question. The slow way tries every pair: a loop inside a loop. The fast way asks, for each number: \"have I already seen the number that completes it?\" A dict answers in 1 step.",
        goal: "Write two_sum(nums, target): return (i, j) with i < j and nums[i] + nums[j] == target, or None. Read the list only about once.",
        hint: "seen = {} (value → position). For i, x in enumerate(nums): if target - x is in seen, return (seen[target - x], i). Otherwise seen[x] = i.",
        learned: "A dict turns an O(n²) search into O(n): instead of searching for the partner, you look it up in 1 step. This is the most common use of a hash map.",
        quiz: { question: "Trying every pair of n numbers takes about...", options: ["n × n steps", "n steps", "2 steps"], answer: 0 },
        starter: `def two_sum(nums, target):
    return None
`,
        check: `${READS}f = ns["two_sum"]
def valid(nums, target):
    r = f(nums, target)
    assert r is not None, f"two_sum({nums}, {target}) should find a pair."
    i, j = r
    assert i < j and nums[i] + nums[j] == target, f"two_sum({nums}, {target}) returned {r}, but nums[{i}] + nums[{j}] is {nums[i] + nums[j]}."
valid([2, 7, 11, 15], 9)
valid([3, 2, 4], 6)
valid([3, 3], 6)
assert f([1, 2, 3], 100) is None and f([], 1) is None, "If no pair adds up, return None."
n = 2000
big = Reads(list(range(n)), limit=5 * n)
r = f(big, 2 * n - 3)
assert r is not None and tuple(r) == (n - 2, n - 1), "The big list should give the last two positions."`,
        solution: `def two_sum(nums, target):
    seen = {}
    for i, x in enumerate(nums):
        if target - x in seen:
            return (seen[target - x], i)
        seen[x] = i
    return None
`,
    },
    {
        id: "first-duplicate",
        world: 3,
        icon: "👯",
        title: "The first repeat",
        story: "A set is a hash map with only keys. It answers \"have I seen this before?\" in 1 step, so you can spot the first repeat in a single pass.",
        goal: "Write first_duplicate(items): the first value that turns up a second time while reading left to right, or None. Use a set.",
        hint: "seen = set(). For each x: if x is in seen, return x. Otherwise seen.add(x). Return None at the end.",
        learned: "A set lets you test membership in about 1 step. Duplicate detection becomes O(n) instead of O(n²).",
        quiz: { question: "A set is best for...", options: ["Asking \"have I seen this?\"", "Keeping items in order", "Reading by position"], answer: 0 },
        starter: `def first_duplicate(items):
    return None
`,
        check: `${READS}f = ns["first_duplicate"]
assert f([2, 1, 3, 1, 2]) == 1, f"first_duplicate([2, 1, 3, 1, 2]) should be 1 (it repeats first) but gave {f([2, 1, 3, 1, 2])!r}."
assert f(["a", "b", "a"]) == "a", "It works for text too."
assert f([1, 2, 3]) is None and f([]) is None, "No repeats gives None."
assert "set" in src, "Use a set to remember what you have seen."
big = Reads(list(range(3000)) + [5], limit=3 * 3001)
assert f(big) == 5, "The big list repeats 5."`,
        solution: `def first_duplicate(items):
    seen = set()
    for x in items:
        if x in seen:
            return x
        seen.add(x)
    return None
`,
    },
    {
        id: "hash-table",
        world: 3,
        icon: "🗂",
        title: "Build a hash table",
        story: "A dict hides how it works. Here it is: a list of buckets. hash(key) % capacity picks a bucket, and each bucket is a list of [key, value] pairs. Two keys in the same bucket is a collision, and the pairs just share the list (chaining).",
        goal: "Finish HashTable: put(key, value), get(key, default=None), remove(key) (True or False) and len(table). Use the buckets list. Do not use a dict.",
        hint: "bucket = self.buckets[hash(key) % self.capacity]. put: look through the bucket for the key and replace its value, or append [key, value] and count it. get and remove also search just that one bucket.",
        learned: "Only one bucket is searched, so put and get are O(1) on average. If everything lands in one bucket (capacity 1) it becomes a list scan: O(n). Real tables grow when they fill up.",
        quiz: { question: "What is a collision in a hash table?", options: ["Two keys that go to the same bucket", "A key that is missing", "A table that is full"], answer: 0 },
        starter: `class HashTable:
    def __init__(self, capacity=8):
        self.capacity = capacity
        self.buckets = [[] for _ in range(capacity)]
        self.count = 0

    # add put, get, remove and __len__
`,
        check: `H = ns["HashTable"]
h = H(4)
h.put("cat", 1)
h.put("dog", 2)
h.put("cat", 3)
assert h.get("cat") == 3 and h.get("dog") == 2, "Putting an existing key again should replace its value."
assert len(h) == 2, f"The table holds 2 keys, but len says {len(h)}. Replacing a value must not count twice."
assert h.get("zzz") is None and h.get("zzz", 0) == 0, "get of a missing key returns the default (None unless you pass one)."
for i in range(100):
    h.put(f"key{i}", i)
assert len(h) == 102 and all(h.get(f"key{i}") == i for i in range(100)), "Many keys must all be found again (some will collide)."
assert h.remove("cat") is True and h.get("cat") is None and len(h) == 101, "remove deletes the pair and returns True."
assert h.remove("cat") is False, "Removing a missing key returns False."
c = H(1)
for i in range(20):
    c.put(i, i * i)
assert c.get(7) == 49 and len(c) == 20 and len(c.buckets) == 1 and len(c.buckets[0]) == 20, "With ONE bucket every key collides: all 20 pairs should sit in that bucket's chain."
assert "dict" not in src and "{" not in src, "Build it from the buckets (lists), not from a dict."`,
        solution: `class HashTable:
    def __init__(self, capacity=8):
        self.capacity = capacity
        self.buckets = [[] for _ in range(capacity)]
        self.count = 0

    def _bucket(self, key):
        return self.buckets[hash(key) % self.capacity]

    def put(self, key, value):
        bucket = self._bucket(key)
        for pair in bucket:
            if pair[0] == key:
                pair[1] = value
                return
        bucket.append([key, value])
        self.count += 1

    def get(self, key, default=None):
        for k, v in self._bucket(key):
            if k == key:
                return v
        return default

    def remove(self, key):
        bucket = self._bucket(key)
        for i, pair in enumerate(bucket):
            if pair[0] == key:
                del bucket[i]
                self.count -= 1
                return True
        return False

    def __len__(self):
        return self.count
`,
    },

    // ---------- World 5: Trees ----------
    {
        id: "bst-insert",
        world: 4,
        icon: "🌱",
        title: "Grow a search tree",
        story: "A binary search tree keeps smaller values on the LEFT of a node and bigger ones on the RIGHT. To insert or look for a value, walk down from the root choosing left or right: each step skips about half the tree.",
        goal: "Finish BST: insert(value) (ignore duplicates) and contains(value).",
        hint: "Walk from self.root. If value < cur.value go left, if it is bigger go right. insert: when the next spot is None, put a new Node there. contains: return True when you find it, False when you fall off the tree.",
        learned: "In a balanced tree, insert and contains are O(log n): 20 steps for a million values. If the values arrive already sorted the tree becomes a stick and it is O(n).",
        quiz: { question: "Where does 5 go in a tree whose root is 8?", options: ["In the left side", "In the right side", "It replaces the root"], answer: 0 },
        starter: `${NODE_TREE}
    # add insert and contains
`,
        check: `t = ns["BST"]()
for v in [8, 3, 10, 1, 6, 14]:
    t.insert(v)
assert all(t.contains(v) for v in [8, 3, 10, 1, 6, 14]), "Every inserted value should be found."
assert not t.contains(5) and not t.contains(100), "A value that was not inserted must not be found."
assert t.root.value == 8 and t.root.left.value == 3 and t.root.right.value == 10, "The first value is the root. 3 is smaller than 8 so it goes left. 10 is bigger so it goes right."
t.insert(8)
t.insert(3)
assert t.root.left.value == 3 and t.root.left.left.value == 1 and t.root.right.right.value == 14, "Inserting a duplicate should change nothing."
def count(node):
    return 0 if node is None else 1 + count(node.left) + count(node.right)
assert count(t.root) == 6, f"The tree should still have 6 nodes after inserting duplicates, but has {count(t.root)}. A value that is already there must not be added again."
assert not ns["BST"]().contains(1), "An empty tree contains nothing."`,
        solution: NODE_TREE + BST_INSERT,
    },
    {
        id: "bst-inorder",
        world: 4,
        icon: "📶",
        title: "Sorted for free",
        story: "Visit the LEFT subtree, then the node itself, then the RIGHT subtree. On a search tree that gives the values in sorted order. A small recursive function does it.",
        goal: "Add inorder(): a list of all the values from smallest to biggest.",
        hint: "def walk(node): if node: walk(node.left), then out.append(node.value), then walk(node.right). Call walk(self.root).",
        learned: "In-order traversal visits every node once (O(n)) and returns sorted values. A search tree is a sorting machine.",
        quiz: { question: "In-order traversal of a binary search tree gives...", options: ["The values sorted", "The root first", "Row by row"], answer: 0 },
        starter: `${NODE_TREE}${BST_INSERT}
    # add inorder
`,
        check: `${BUILD_TREE}assert tree_of([]).inorder() == [], "An empty tree gives []."
assert tree_of([8, 3, 10, 1, 6, 14]).inorder() == [1, 3, 6, 8, 10, 14], f"inorder should be sorted but gave {tree_of([8, 3, 10, 1, 6, 14]).inorder()!r}."
vals = [(i * 37) % 101 for i in range(100)]
assert tree_of(vals).inorder() == sorted(set(vals)), "inorder must give every value once, sorted."
assert tree_of(range(300)).inorder() == list(range(300)), "A long stick-shaped tree must work too."`,
        solution: NODE_TREE + BST_INSERT + BST_INORDER,
    },
    {
        id: "bst-height",
        world: 4,
        icon: "📏",
        title: "How tall is the tree?",
        story: "The height is the number of nodes on the longest path from the root down. An empty tree has height 0 and a single node has height 1. A tall, thin tree is slow, so height tells you how well-balanced it is.",
        goal: "Add height(): 0 for an empty tree, otherwise 1 + the taller of the two subtrees.",
        hint: "A small recursive helper: if node is None return 0, otherwise return 1 + max(h(node.left), h(node.right)).",
        learned: "A balanced tree of n values has height about log₂ n. Inserting 1, 2, 3, 4, 5, 6, 7 in order gives height 7 (a stick), but starting with 4 gives height 3.",
        quiz: { question: "Inserting 1 to 7 in sorted order gives a tree of height...", options: ["7", "3", "4"], answer: 0 },
        starter: `${NODE_TREE}${BST_INSERT}${BST_INORDER}
    # add height
`,
        check: `${BUILD_TREE}assert tree_of([]).height() == 0, "An empty tree has height 0."
assert tree_of([5]).height() == 1, "One node has height 1."
assert tree_of([8, 3, 10, 1, 6, 14]).height() == 3, "[8, 3, 10, 1, 6, 14] has 3 levels."
assert tree_of([1, 2, 3, 4, 5, 6, 7]).height() == 7, "Sorted inserts make a stick: height 7."
assert tree_of([4, 2, 6, 1, 3, 5, 7]).height() == 3, "The middle value first makes a balanced tree: height 3."
assert tree_of(range(300)).height() == 300, "A stick of 300 values has height 300."`,
        solution: NODE_TREE + BST_INSERT + BST_INORDER + BST_HEIGHT,
    },
    {
        id: "bst-levels",
        world: 4,
        icon: "🪜",
        title: "Level by level",
        story: "Breadth-first order visits the tree row by row: the root, then its children, then their children. A queue makes it easy: take a node from the front, add its children to the back.",
        goal: "Add level_order(): a list of the values row by row, left to right. Use a deque.",
        hint: "queue = deque([self.root]) (if the tree is empty return []). While the queue has nodes: node = queue.popleft(), add node.value to the result, then append node.left and node.right if they exist.",
        learned: "A queue gives breadth-first order. O(n) time. The same idea (queue + visit neighbours) solves shortest paths in graphs.",
        quiz: { question: "Which structure helps visit a tree row by row?", options: ["A queue", "A stack", "A set"], answer: 0 },
        starter: `from collections import deque

${NODE_TREE}${BST_INSERT}${BST_INORDER}${BST_HEIGHT}
    # add level_order
`,
        check: `${BUILD_TREE}assert tree_of([]).level_order() == [], "An empty tree gives []."
assert tree_of([8, 3, 10, 1, 6, 14]).level_order() == [8, 3, 10, 1, 6, 14], f"level_order should be [8, 3, 10, 1, 6, 14] but gave {tree_of([8, 3, 10, 1, 6, 14]).level_order()!r}."
assert tree_of([5, 3, 8, 2, 4, 9]).level_order() == [5, 3, 8, 2, 4, 9], "Row by row, left to right."
assert tree_of([5, 3, 8, 2]).level_order() == [5, 3, 8, 2], "The deepest value comes last."
assert "deque" in src, "Use a deque as the queue."`,
        solution: `from collections import deque

${NODE_TREE}${BST_INSERT}${BST_INORDER}${BST_HEIGHT}
    def level_order(self):
        if self.root is None:
            return []
        out = []
        queue = deque([self.root])
        while queue:
            node = queue.popleft()
            out.append(node.value)
            if node.left:
                queue.append(node.left)
            if node.right:
                queue.append(node.right)
        return out
`,
    },

    // ---------- World 6: Heaps ----------
    {
        id: "heapq-k-smallest",
        world: 5,
        icon: "⛰",
        title: "The k smallest",
        story: "A heap is a tree where the smallest value is always on top. Python's heapq module gives you one inside a plain list. You can ask for the smallest k values without sorting everything.",
        goal: "Write k_smallest(nums, k): the k smallest numbers, in ascending order. Use the heapq module. Do not change the list you are given.",
        hint: "import heapq, then return heapq.nsmallest(k, nums).",
        learned: "A heap finds the k smallest in O(n log k), which beats sorting everything (O(n log n)) when k is small. heapq.heappush and heappop are O(log n).",
        quiz: { question: "Where is the smallest value in a min-heap?", options: ["At the top (index 0)", "At the end", "In the middle"], answer: 0 },
        starter: `import heapq


def k_smallest(nums, k):
    return []
`,
        check: `f = ns["k_smallest"]
assert f([5, 3, 8, 1, 9, 7], 3) == [1, 3, 5], f"k_smallest([5, 3, 8, 1, 9, 7], 3) should be [1, 3, 5] but gave {f([5, 3, 8, 1, 9, 7], 3)!r}."
assert f([4, 4, 1], 2) == [1, 4], "Repeated values count separately."
assert f([2, 1], 5) == [1, 2] and f([1, 2], 0) == [], "k bigger than the list gives everything, and k = 0 gives []."
data = [9, 2, 7]
f(data, 2)
assert data == [9, 2, 7], "Do not change the list you were given."
assert "heapq" in src, "Use the heapq module."`,
        solution: `import heapq


def k_smallest(nums, k):
    return heapq.nsmallest(k, nums)
`,
    },
    {
        id: "min-heap",
        world: 5,
        icon: "🏗",
        title: "Build a min-heap",
        story: "A heap is stored in a plain list. The children of position i are at 2i + 1 and 2i + 2, and its parent is at (i - 1) // 2. push adds at the end and SIFTS UP while it is smaller than its parent. pop takes the root, moves the last item to the top and SIFTS DOWN.",
        goal: "Finish MinHeap: push(x), pop() (the smallest), peek() and len(heap), keeping every parent <= its children. Do not use heapq. pop and peek on an empty heap raise IndexError.",
        hint: "push: append, then while i > 0 and items[i] < items[(i - 1) // 2]: swap them and move up. pop: save items[0], put the last item at index 0, then swap it down with its SMALLER child while a child is smaller.",
        learned: "push and pop are O(log n): at most one swap per level of the tree. The smallest is always at items[0], so peek is O(1). Repeated pop gives sorted order: heap sort.",
        quiz: { question: "The parent of the item at index 5 is at index...", options: ["2", "5", "11"], answer: 0 },
        starter: `class MinHeap:
    def __init__(self):
        self.items = []

    # add push, pop, peek and __len__
`,
        check: `H = ns["MinHeap"]
def ok(items):
    return all(items[(i - 1) // 2] <= items[i] for i in range(1, len(items)))
h = H()
assert len(h) == 0, "A new heap is empty."
for v in [5, 3, 8, 1, 9, 7, 2]:
    h.push(v)
    assert ok(h.items), f"After push({v}) every parent must be <= its children, but items is {h.items}."
assert h.peek() == 1 and len(h) == 7, "peek is the smallest value and does not remove it."
assert [h.pop() for _ in range(7)] == [1, 2, 3, 5, 7, 8, 9], "Popping again and again must give the values in sorted order."
assert len(h) == 0
for name in ("pop", "peek"):
    try:
        getattr(h, name)()
    except IndexError:
        pass
    else:
        raise AssertionError(f"{name}() on an empty heap should raise IndexError.")
vals = [(i * 7919) % 1009 for i in range(500)]
big = H()
for v in vals:
    big.push(v)
assert ok(big.items), "The heap property must hold for a big heap too."
assert [big.pop() for _ in range(500)] == sorted(vals), "Heap sort of 500 values."
assert "heapq" not in src, "Build the heap yourself: do not use heapq."`,
        solution: `class MinHeap:
    def __init__(self):
        self.items = []

    def push(self, x):
        items = self.items
        items.append(x)
        i = len(items) - 1
        while i > 0:
            parent = (i - 1) // 2
            if items[parent] <= items[i]:
                break
            items[parent], items[i] = items[i], items[parent]
            i = parent

    def pop(self):
        items = self.items
        if not items:
            raise IndexError("pop from an empty heap")
        top = items[0]
        last = items.pop()
        if items:
            items[0] = last
            i = 0
            while True:
                left, right = 2 * i + 1, 2 * i + 2
                smallest = i
                if left < len(items) and items[left] < items[smallest]:
                    smallest = left
                if right < len(items) and items[right] < items[smallest]:
                    smallest = right
                if smallest == i:
                    break
                items[i], items[smallest] = items[smallest], items[i]
                i = smallest
        return top

    def peek(self):
        if not self.items:
            raise IndexError("peek at an empty heap")
        return self.items[0]

    def __len__(self):
        return len(self.items)
`,
    },
    {
        id: "top-k-frequent",
        world: 5,
        icon: "📈",
        title: "Most common words",
        story: "Count with a dict (or Counter), then pick the top k. A heap helps you pick without sorting every word.",
        goal: "Write top_k_frequent(words, k): the k most common words, most common first. Break ties alphabetically.",
        hint: "from collections import Counter, then counts = Counter(words). heapq.nsmallest(k, counts, key=lambda w: (-counts[w], w)) gives the top k with ties in alphabetical order.",
        learned: "Counter + heap finds the top k in O(n log k). The same pattern powers \"trending\" lists and leaderboards.",
        quiz: { question: "Why count with a dict first?", options: ["Each word is looked up in 1 step", "A dict sorts the words", "A dict removes duplicates"], answer: 0 },
        starter: `from collections import Counter
import heapq


def top_k_frequent(words, k):
    return []
`,
        check: `f = ns["top_k_frequent"]
assert f(["a", "b", "a", "c", "b", "a"], 2) == ["a", "b"], f"top_k_frequent(['a', 'b', 'a', 'c', 'b', 'a'], 2) should be ['a', 'b'] but gave {f(['a', 'b', 'a', 'c', 'b', 'a'], 2)!r}."
assert f(["z", "y", "x", "y", "z", "x"], 2) == ["x", "y"], "A tie is broken alphabetically."
assert f(["a"], 3) == ["a"] and f([], 2) == [], "Fewer words than k, or no words, must work."
assert f(["b", "a"], 1) == ["a"], "With a tie, the alphabetical first wins."`,
        solution: `from collections import Counter
import heapq


def top_k_frequent(words, k):
    counts = Counter(words)
    return heapq.nsmallest(k, counts, key=lambda w: (-counts[w], w))
`,
    },

    // ---------- World 7: Graphs ----------
    {
        id: "build-graph",
        world: 6,
        icon: "🔺",
        title: "Connect the dots",
        story: "A graph is nodes joined by edges: friends, roads, links. In Python the simplest way to store one is a dict that maps each node to a list of its neighbours (an adjacency list).",
        goal: "Write build_graph(edges): from a list of pairs like (\"A\", \"B\"), return a dict mapping every node to a SORTED list of its neighbours. Edges go both ways, and a repeated edge counts once.",
        hint: "graph = {} then for each (a, b): graph.setdefault(a, set()).add(b) and graph.setdefault(b, set()).add(a). At the end turn each set into a sorted list.",
        learned: "An adjacency list stores only the edges that exist, so it takes O(nodes + edges) space. A set per node stops repeated edges.",
        quiz: { question: "In an undirected graph, the edge (A, B) means...", options: ["A is a neighbour of B and B of A", "Only A points to B", "A and B are the same node"], answer: 0 },
        starter: `def build_graph(edges):
    graph = {}
    return graph
`,
        check: `f = ns["build_graph"]
r = f([("A", "B"), ("A", "C"), ("B", "D")])
assert r == {"A": ["B", "C"], "B": ["A", "D"], "C": ["A"], "D": ["B"]}, f"build_graph gave {r!r}. Every node needs its neighbours, sorted, and edges go both ways."
assert f([("A", "B"), ("B", "A"), ("A", "B")]) == {"A": ["B"], "B": ["A"]}, "A repeated edge must count only once."
assert f([]) == {}, "No edges gives an empty graph."`,
        solution: `def build_graph(edges):
    graph = {}
    for a, b in edges:
        graph.setdefault(a, set()).add(b)
        graph.setdefault(b, set()).add(a)
    return {node: sorted(neighbours) for node, neighbours in graph.items()}
`,
    },
    {
        id: "bfs",
        world: 6,
        icon: "🌊",
        title: "Ripples: breadth-first",
        story: "Breadth-first search visits everything 1 step from the start, then 2 steps away, like ripples in a pond. A queue holds the nodes waiting to be visited, and a set remembers which ones you have already queued.",
        goal: "Write bfs_order(graph, start): the nodes in the order breadth-first search visits them, taking neighbours in the order they are listed. Use a deque.",
        hint: "seen = {start}, queue = deque([start]). While the queue is not empty: node = queue.popleft(), add it to the order, and for each unseen neighbour mark it seen and append it to the queue.",
        learned: "BFS visits each node and edge once: O(nodes + edges). Marking nodes as seen when you QUEUE them stops the same node being queued twice.",
        quiz: { question: "Breadth-first search uses which structure for the nodes waiting to be visited?", options: ["A queue", "A stack", "A heap"], answer: 0 },
        starter: `from collections import deque


def bfs_order(graph, start):
    return []
`,
        check: `${GRAPH}f = ns["bfs_order"]
assert f(G, "A") == ["A", "B", "C", "D", "E"], f"bfs_order(G, 'A') should be ['A', 'B', 'C', 'D', 'E'] but gave {f(G, 'A')!r}."
assert f(G, "E") == ["E", "D", "B", "C", "A"], f"bfs_order(G, 'E') should be ['E', 'D', 'B', 'C', 'A'] but gave {f(G, 'E')!r}."
G2 = dict(G, X=["Y"], Y=["X"])
assert f(G2, "A") == ["A", "B", "C", "D", "E"], "Only nodes you can reach from the start are visited."
assert f({"A": []}, "A") == ["A"], "A single node visits itself."
assert "deque" in src, "Use a deque as the queue."`,
        solution: `from collections import deque


def bfs_order(graph, start):
    seen = {start}
    queue = deque([start])
    order = []
    while queue:
        node = queue.popleft()
        order.append(node)
        for nxt in graph[node]:
            if nxt not in seen:
                seen.add(nxt)
                queue.append(nxt)
    return order
`,
    },
    {
        id: "dfs",
        world: 6,
        icon: "🕳",
        title: "Dive deep: depth-first",
        story: "Depth-first search goes as deep as it can along one path, then backs up and tries the next. A recursive function does it with almost no code, because the call stack remembers where to go back to.",
        goal: "Write dfs_order(graph, start): the nodes in depth-first order, taking neighbours in the order they are listed.",
        hint: "seen = set() and order = []. Define visit(node): add it to seen and order, then for each neighbour not in seen, visit(neighbour). Call visit(start).",
        learned: "DFS is O(nodes + edges) too. It suits mazes, puzzles and finding cycles. Its order differs from BFS: it dives down one path first.",
        quiz: { question: "Depth-first search is like...", options: ["Exploring a maze one path at a time", "Ripples spreading in a pond", "Sorting a list"], answer: 0 },
        starter: `def dfs_order(graph, start):
    return []
`,
        check: `${GRAPH}f = ns["dfs_order"]
assert f(G, "A") == ["A", "B", "D", "C", "E"], f"dfs_order(G, 'A') should be ['A', 'B', 'D', 'C', 'E'] but gave {f(G, 'A')!r}. From A go to B, then dive on to D before coming back to C."
assert f(G, "E") == ["E", "D", "B", "A", "C"], f"dfs_order(G, 'E') should be ['E', 'D', 'B', 'A', 'C'] but gave {f(G, 'E')!r}."
assert f({"A": []}, "A") == ["A"], "A single node visits itself."
assert f(dict(G, X=["Y"], Y=["X"]), "A") == ["A", "B", "D", "C", "E"], "Only reachable nodes are visited."`,
        solution: `def dfs_order(graph, start):
    seen = set()
    order = []

    def visit(node):
        seen.add(node)
        order.append(node)
        for nxt in graph[node]:
            if nxt not in seen:
                visit(nxt)

    visit(start)
    return order
`,
    },
    {
        id: "shortest-path",
        world: 6,
        icon: "🧭",
        title: "The shortest way",
        story: "Because breadth-first search spreads out evenly, the first time it reaches a node is by the shortest route. Remember where you came from (the parent of each node) and you can walk the route back.",
        goal: "Write shortest_path(graph, start, goal): the list of nodes from start to goal using the fewest edges, or None if there is no way.",
        hint: "Run a BFS but keep parent = {start: None}. When you reach goal, follow parent back to start and reverse the list. If the queue runs out, return None.",
        learned: "BFS finds the shortest path when every edge counts the same. It is the idea behind \"degrees of separation\" and many map and puzzle solvers.",
        quiz: { question: "BFS finds the shortest path when...", options: ["All edges cost the same", "The graph has no loops", "The graph is a tree"], answer: 0 },
        starter: `from collections import deque


def shortest_path(graph, start, goal):
    return None
`,
        check: `${GRAPH}f = ns["shortest_path"]
def valid(g, a, b, length):
    p = f(g, a, b)
    assert p is not None, f"shortest_path(G, {a!r}, {b!r}) should find a way."
    assert p[0] == a and p[-1] == b, f"The path must start at {a!r} and end at {b!r}, but is {p!r}."
    assert all(q in g[p_] for p_, q in zip(p, p[1:])), f"{p!r} uses a step that is not an edge."
    assert len(p) == length, f"{p!r} has {len(p) - 1} edges, but the shortest way has {length - 1}."
valid(G, "A", "E", 4)
valid(G, "A", "D", 3)
assert f(G, "A", "A") == ["A"], "From a node to itself the path is just that node."
ring = {"A": ["B", "E"], "B": ["A", "C"], "C": ["B", "D"], "D": ["C", "E"], "E": ["A", "D"]}
valid(ring, "A", "E", 2)
assert f(dict(G, X=["Y"], Y=["X"]), "A", "X") is None, "No way between separate parts: None."`,
        solution: `from collections import deque


def shortest_path(graph, start, goal):
    parent = {start: None}
    queue = deque([start])
    while queue:
        node = queue.popleft()
        if node == goal:
            path = []
            while node is not None:
                path.append(node)
                node = parent[node]
            return path[::-1]
        for nxt in graph[node]:
            if nxt not in parent:
                parent[nxt] = node
                queue.append(nxt)
    return None
`,
    },
    {
        id: "components",
        world: 6,
        icon: "🏝",
        title: "Islands",
        story: "A graph can fall into separate parts with no edges between them, like islands. Each part is a connected component. Start a search from any node you have not visited: everything it reaches is one island.",
        goal: "Write count_components(graph): how many separate connected parts the graph has. A node with no neighbours is its own part.",
        hint: "seen = set() and count = 0. For each node not in seen: count += 1 and explore everything reachable from it (BFS or DFS), adding it all to seen.",
        learned: "Counting components is O(nodes + edges): each node is explored once. It is used to find groups of friends, networks and regions.",
        quiz: { question: "A graph has 3 nodes and no edges. How many connected components?", options: ["3", "1", "0"], answer: 0 },
        starter: `def count_components(graph):
    return 0
`,
        check: `${GRAPH}f = ns["count_components"]
assert f(G) == 1, f"count_components(G) should be 1 but gave {f(G)!r}: every node can reach every other."
assert f(dict(G, X=["Y"], Y=["X"])) == 2, "Adding a separate pair X-Y makes 2 parts."
assert f(dict(G, X=["Y"], Y=["X"], Z=[])) == 3, "A node with no neighbours (Z) is its own part."
assert f({}) == 0, "An empty graph has no parts."`,
        solution: `def count_components(graph):
    seen = set()
    count = 0
    for start in graph:
        if start in seen:
            continue
        count += 1
        stack = [start]
        seen.add(start)
        while stack:
            node = stack.pop()
            for nxt in graph[node]:
                if nxt not in seen:
                    seen.add(nxt)
                    stack.append(nxt)
    return count
`,
    },
];

// In the source the right answer is always the first option. Rotate the options so it moves around.
export const missions: Mission[] = basics.map((m, i) => {
    const n = m.quiz.options.length;
    const k = i % n;
    const options = m.quiz.options.map((_, j) => m.quiz.options[(j - k + n) % n]);
    return { ...m, quiz: { ...m.quiz, options, answer: (m.quiz.answer + k) % n } };
});

export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);
