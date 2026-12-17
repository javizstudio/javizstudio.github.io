// NeetCode Path, part 2: linked list, trees, heap, backtracking, graphs.

import { LISTS, TREES, type PyMission } from "../python-course/kit";

const LL = `ListNode = ns["ListNode"]\n${LISTS}`;
const TT = `TreeNode = ns["TreeNode"]\n${TREES}def shape(n):\n    return None if n is None else (n.val, shape(n.left), shape(n.right))\n\n`;

const LIST_NODE = `class ListNode:
    def __init__(self, val=0, next=None):
        self.val = val
        self.next = next
`;
const TREE_NODE = `class TreeNode:
    def __init__(self, val=0, left=None, right=None):
        self.val = val
        self.left = left
        self.right = right
`;

export const part2: PyMission[] = [
    // ---------- 5: Linked list ----------
    {
        id: "reverse-list",
        world: 5,
        icon: "↩️",
        title: "Reverse a linked list",
        story: "A linked list is a chain of nodes, each pointing to the next. To reverse it, turn every arrow around while you walk along. Careful: once you turn an arrow, you lose the way forward unless you saved it first.",
        goal: "Write reverse_list(head): reverse the chain by changing the next pointers (not by building a new list), and return the new head.",
        hint: "prev = None, cur = head. While cur: save nxt = cur.next, set cur.next = prev, then prev = cur and cur = nxt. At the end, prev is the new head.",
        learned: "Three pointers (prev, cur, next) are enough to reverse in place: O(n) time and O(1) memory. Always save 'next' before you overwrite the pointer.",
        quiz: { question: "Why save cur.next before changing it?", options: ["Otherwise you lose the rest of the list", "To make the code shorter", "Python requires it"], answer: 0 },
        starter: `${LIST_NODE}

def reverse_list(head):
    return head
`,
        check: `${LL}f = ns["reverse_list"]
for vals in [[1, 2, 3, 4, 5], [1, 2], [7], []]:
    head = mk(vals)
    nodes = []
    n = head
    while n:
        nodes.append(n)
        n = n.next
    r = f(head)
    assert tolist(r) == vals[::-1], f"Reversing {vals} should give {vals[::-1]}, not {tolist(r)}."
    if nodes:
        assert r is nodes[-1], "Turn the pointers of the existing nodes. The new head should be the old last node."`,
        solution: `${LIST_NODE}

def reverse_list(head):
    prev = None
    cur = head
    while cur:
        nxt = cur.next
        cur.next = prev
        prev = cur
        cur = nxt
    return prev
`,
    },
    {
        id: "merge-lists",
        world: 5,
        icon: "🧵",
        title: "Merge two sorted lists",
        story: "Two sorted chains must become one sorted chain. Look at the front of each and take the smaller. A dummy node at the start saves you from a special case for the first node.",
        goal: "Write merge_lists(a, b): merge two sorted linked lists into one sorted linked list and return its head.",
        hint: "dummy = ListNode(); tail = dummy. While both a and b exist: attach the smaller to tail.next and advance it. At the end attach whichever list remains. Return dummy.next.",
        learned: "A dummy head node removes the 'is this the first node?' special case. Merging sorted sequences is O(n + m) and it is the heart of merge sort.",
        quiz: { question: "What does the dummy node help with?", options: ["Avoiding a special case for the first node", "Making the merge faster", "Sorting the list"], answer: 0 },
        starter: `${LIST_NODE}

def merge_lists(a, b):
    return None
`,
        check: `${LL}import random
f = ns["merge_lists"]
for x, y in [([1, 2, 4], [1, 3, 4]), ([], []), ([], [0]), ([5], []), ([1, 1, 1], [1, 1])]:
    r = tolist(f(mk(x), mk(y)))
    assert r == sorted(x + y), f"Merging {x} and {y} should give {sorted(x + y)}, not {r}."
random.seed(21)
for _ in range(60):
    x = sorted(random.randint(0, 20) for _ in range(random.randint(0, 8)))
    y = sorted(random.randint(0, 20) for _ in range(random.randint(0, 8)))
    r = tolist(f(mk(x), mk(y)))
    assert r == sorted(x + y), f"Merging {x} and {y} should give {sorted(x + y)}, not {r}."`,
        solution: `${LIST_NODE}

def merge_lists(a, b):
    dummy = ListNode()
    tail = dummy
    while a and b:
        if a.val <= b.val:
            tail.next = a
            a = a.next
        else:
            tail.next = b
            b = b.next
        tail = tail.next
    tail.next = a or b
    return dummy.next
`,
    },
    {
        id: "has-cycle",
        world: 5,
        icon: "🐢",
        title: "Does the list loop?",
        story: "If the last node points back into the chain, walking it never ends. Send two runners: a slow one (one step) and a fast one (two steps). On a loop, the fast one laps the slow one and they meet.",
        goal: "Write has_cycle(head): True if following next pointers ever loops back, False if the chain ends. Use O(1) extra memory (no set of visited nodes).",
        hint: "slow = fast = head. While fast and fast.next: slow = slow.next; fast = fast.next.next; if slow is fast, return True. After the loop return False.",
        learned: "Floyd's tortoise and hare finds a cycle with no extra memory. If there is no cycle, the fast runner just falls off the end.",
        quiz: { question: "Fast moves 2 steps and slow moves 1. If there is a loop...", options: ["They eventually meet", "They never meet", "Fast stops"], answer: 0 },
        starter: `${LIST_NODE}

def has_cycle(head):
    return False
`,
        check: `${LL}f = ns["has_cycle"]
def build(vals, back):
    head = mk(vals)
    if back is not None:
        nodes = []
        n = head
        while n:
            nodes.append(n)
            n = n.next
        nodes[-1].next = nodes[back]
    return head
assert f(build([], None)) is False, "An empty list has no loop."
for vals, back in [([1], None), ([1], 0), ([1, 2], None), ([1, 2], 0), ([3, 2, 0, -4], 1), ([1, 2, 3, 4, 5], None), ([1, 2, 3, 4, 5], 4), ([1, 2, 3, 4, 5, 6, 7], 2)]:
    want = back is not None
    assert f(build(vals, back)) is want, f"A list {vals} " + ("that loops back to position %s" % back if want else "without a loop") + f" should give {want}."
assert f(build(list(range(5000)), None)) is False and f(build(list(range(5000)), 2500)) is True, "Long lists too."
assert "set(" not in src and "visited" not in src, "Do not remember visited nodes: use the slow and fast runners."`,
        solution: `${LIST_NODE}

def has_cycle(head):
    slow = fast = head
    while fast and fast.next:
        slow = slow.next
        fast = fast.next.next
        if slow is fast:
            return True
    return False
`,
    },
    {
        id: "remove-nth-from-end",
        world: 5,
        icon: "✂️",
        title: "Remove the nth from the end",
        story: "Delete the 3rd node from the END of a chain, but you do not know how long it is. Let one pointer run n steps ahead. Then move both together: when the front one reaches the end, the back one is just before the node to delete.",
        goal: "Write remove_nth(head, n): remove the n-th node from the end and return the head. n is always valid (1 up to the length).",
        hint: "Use a dummy node before head. Move fast n steps ahead of slow (both start at dummy). Then move both until fast.next is None. Now slow.next is the node to remove: slow.next = slow.next.next.",
        learned: "Two pointers with a fixed gap measure distance from the end in one pass. The dummy node handles the case where the head itself is removed.",
        quiz: { question: "The gap between the two pointers is...", options: ["n nodes", "Half the list", "Always 1"], answer: 0 },
        starter: `${LIST_NODE}

def remove_nth(head, n):
    return head
`,
        check: `${LL}f = ns["remove_nth"]
for size in range(1, 8):
    vals = list(range(10, 10 + size))
    for n in range(1, size + 1):
        want = vals[:size - n] + vals[size - n + 1:]
        got = tolist(f(mk(vals), n))
        assert got == want, f"Removing number {n} from the end of {vals} should give {want}, not {got}."`,
        solution: `${LIST_NODE}

def remove_nth(head, n):
    dummy = ListNode(0, head)
    slow = fast = dummy
    for _ in range(n):
        fast = fast.next
    while fast.next:
        slow = slow.next
        fast = fast.next
    slow.next = slow.next.next
    return dummy.next
`,
    },

    // ---------- 6: Trees ----------
    {
        id: "invert-tree",
        world: 6,
        icon: "🪞",
        title: "Invert a binary tree",
        story: "Mirror a tree: every node swaps its left and right child. A tree is a node plus two smaller trees, so a function that calls itself on the children is natural. This is recursion.",
        goal: "Write invert_tree(root): swap the left and right child of every node and return the root. An empty tree is None.",
        hint: "If root is None, return None. Otherwise swap root.left and root.right, call invert_tree on both, and return root.",
        learned: "Recursion on trees: handle the empty case (base case), do one step of work, trust the function for the smaller trees. Most tree problems have this shape.",
        quiz: { question: "What is the base case of a tree recursion?", options: ["The node is None", "The node has a value", "The tree is sorted"], answer: 0 },
        starter: `${TREE_NODE}

def invert_tree(root):
    return root
`,
        check: `${TT}f = ns["invert_tree"]
def mirror(s):
    return None if s is None else (s[0], mirror(s[2]), mirror(s[1]))
for vals in [[4, 2, 7, 1, 3, 6, 9], [2, 1, 3], [1], [], [1, 2, None, 3]]:
    t = tree(vals)
    want = mirror(shape(t))
    got = shape(f(t))
    assert got == want, f"Inverting the tree {vals} gave {got}, but it should be {want}."`,
        solution: `${TREE_NODE}

def invert_tree(root):
    if root is None:
        return None
    root.left, root.right = invert_tree(root.right), invert_tree(root.left)
    return root
`,
    },
    {
        id: "max-depth",
        world: 6,
        icon: "📏",
        title: "Maximum depth",
        story: "How many levels does the tree have? The depth of a tree is 1 (for the root) plus the deeper of its two subtrees. The empty tree has depth 0.",
        goal: "Write max_depth(root): the number of nodes on the longest path from the root down to a leaf.",
        hint: "If root is None return 0. Otherwise return 1 + max(max_depth(root.left), max_depth(root.right)).",
        learned: "A recursive answer is built from the answers for the children: 1 + max(left, right). Each node is visited once, so O(n).",
        quiz: { question: "What is the depth of an empty tree?", options: ["0", "1", "None"], answer: 0 },
        starter: `${TREE_NODE}

def max_depth(root):
    return 0
`,
        check: `${TT}f = ns["max_depth"]
for vals, want in [([3, 9, 20, None, None, 15, 7], 3), ([1, None, 2], 2), ([], 0), ([5], 1), ([1, 2, 3, 4, None, None, None, 5], 4)]:
    got = f(tree(vals))
    assert got == want, f"The tree {vals} has depth {want}, not {got}."`,
        solution: `${TREE_NODE}

def max_depth(root):
    if root is None:
        return 0
    return 1 + max(max_depth(root.left), max_depth(root.right))
`,
    },
    {
        id: "same-tree",
        world: 6,
        icon: "👭",
        title: "Are the trees the same?",
        story: "Two trees are the same when they have the same shape AND the same values. Compare the two roots, then the two left subtrees, then the two right subtrees.",
        goal: "Write is_same_tree(p, q): True when both trees have the same structure and the same values.",
        hint: "Both None: True. One None: False. Different values: False. Otherwise both subtrees must match: is_same_tree(p.left, q.left) and is_same_tree(p.right, q.right).",
        learned: "Walking two structures together is a recursion with two arguments. Order the checks: both empty, one empty, values differ, then recurse.",
        quiz: { question: "One tree is empty and the other is not. The answer is...", options: ["False", "True", "Depends on the values"], answer: 0 },
        starter: `${TREE_NODE}

def is_same_tree(p, q):
    return False
`,
        check: `${TT}f = ns["is_same_tree"]
for a, b, want in [([1, 2, 3], [1, 2, 3], True), ([1, 2], [1, None, 2], False), ([1, 2, 1], [1, 1, 2], False), ([], [], True), ([1], [], False), ([1, 2, 3], [1, 2, 4], False)]:
    got = f(tree(a), tree(b))
    assert got is want, f"is_same_tree({a}, {b}) should be {want}."`,
        solution: `${TREE_NODE}

def is_same_tree(p, q):
    if p is None and q is None:
        return True
    if p is None or q is None or p.val != q.val:
        return False
    return is_same_tree(p.left, q.left) and is_same_tree(p.right, q.right)
`,
    },
    {
        id: "level-order",
        world: 6,
        icon: "🪜",
        title: "Level by level",
        story: "Read the tree one row at a time, left to right: the root, then its children, then their children. That is breadth-first search, and it uses a queue (collections.deque).",
        goal: "Write level_order(root): a list of lists, one list of values for each level, from the top. An empty tree gives [].",
        hint: "queue = deque([root]). While the queue is not empty: take len(queue) nodes (one whole level), collect their values and append their children.",
        learned: "BFS processes nodes in order of distance from the start. Taking len(queue) nodes at a time separates the levels. The same idea finds shortest paths in graphs.",
        quiz: { question: "Which structure does breadth-first search use?", options: ["A queue", "A stack", "A set only"], answer: 0 },
        starter: `${TREE_NODE}

def level_order(root):
    return []
`,
        check: `${TT}f = ns["level_order"]
for vals, want in [([3, 9, 20, None, None, 15, 7], [[3], [9, 20], [15, 7]]), ([1], [[1]]), ([], []), ([1, 2, 3, 4, 5, 6, 7], [[1], [2, 3], [4, 5, 6, 7]]), ([1, 2, None, 3], [[1], [2], [3]])]:
    got = f(tree(vals))
    assert got == want, f"level_order of {vals} should be {want}, not {got}."`,
        solution: `from collections import deque


${TREE_NODE}

def level_order(root):
    if root is None:
        return []
    out = []
    queue = deque([root])
    while queue:
        level = []
        for _ in range(len(queue)):
            node = queue.popleft()
            level.append(node.val)
            if node.left:
                queue.append(node.left)
            if node.right:
                queue.append(node.right)
        out.append(level)
    return out
`,
    },
    {
        id: "validate-bst",
        world: 6,
        icon: "✅",
        title: "Is it a search tree?",
        story: "In a binary SEARCH tree, everything in a node's left subtree is smaller and everything in the right subtree is bigger. Checking only the parent and its children is not enough: a value deep in the right side must still be bigger than the ROOT.",
        goal: "Write is_valid_bst(root): True if the tree is a valid binary search tree (no duplicates allowed).",
        hint: "Pass down a range (low, high). The root may be anything. Going left, the new high is the node's value. Going right, the new low is the node's value. A value outside (low, high) means invalid.",
        learned: "A node must satisfy the bounds of ALL its ancestors, not only its parent. Carrying the allowed range down the recursion expresses that. An in-order walk of a valid BST is strictly increasing.",
        quiz: { question: "A node in the right subtree must be bigger than...", options: ["Every ancestor it is to the right of", "Only its parent", "Only the root's left child"], answer: 0 },
        starter: `${TREE_NODE}

def is_valid_bst(root):
    return False
`,
        check: `${TT}f = ns["is_valid_bst"]
for vals, want in [([2, 1, 3], True), ([5, 1, 4, None, None, 3, 6], False), ([5, 4, 6, None, None, 3, 7], False), ([1, 1], False), ([], True), ([7], True), ([8, 4, 12, 2, 6, 10, 14], True), ([10, 5, 15, None, None, 6, 20], False)]:
    got = f(tree(vals))
    assert got is want, f"is_valid_bst({vals}) should be {want}."`,
        solution: `${TREE_NODE}

def is_valid_bst(root, low=None, high=None):
    if root is None:
        return True
    if low is not None and root.val <= low:
        return False
    if high is not None and root.val >= high:
        return False
    return is_valid_bst(root.left, low, root.val) and is_valid_bst(root.right, root.val, high)
`,
    },
    {
        id: "lca-bst",
        world: 6,
        icon: "👨👩👧",
        title: "Lowest common ancestor",
        story: "Two people in a family tree: who is their closest shared ancestor? In a search tree you can tell from the values alone: if both are smaller than a node, go left. If both are bigger, go right. Otherwise this node splits them.",
        goal: "Write lowest_common_ancestor(root, p, q): p and q are values that exist in the search tree. Return the NODE that is their lowest common ancestor (a node may be its own ancestor).",
        hint: "Start at root. While true: if both p and q are less than node.val go left. If both are greater go right. Otherwise return the node.",
        learned: "The order inside a BST lets you decide a direction at each step, so you walk a single path: O(height), with no recursion needed.",
        quiz: { question: "p and q are on different sides of a node. That node is...", options: ["The lowest common ancestor", "Too high", "Not in the tree"], answer: 0 },
        starter: `${TREE_NODE}

def lowest_common_ancestor(root, p, q):
    return None
`,
        check: `${TT}f = ns["lowest_common_ancestor"]
t = tree([6, 2, 8, 0, 4, 7, 9, None, None, 3, 5])
for p, q, want in [(2, 8, 6), (2, 4, 2), (3, 5, 4), (0, 5, 2), (7, 9, 8), (6, 9, 6), (3, 3, 3)]:
    r = f(t, p, q)
    assert r is not None and r.val == want, f"The lowest common ancestor of {p} and {q} is {want}, not {getattr(r, 'val', r)}."`,
        solution: `${TREE_NODE}

def lowest_common_ancestor(root, p, q):
    node = root
    while node:
        if p < node.val and q < node.val:
            node = node.left
        elif p > node.val and q > node.val:
            node = node.right
        else:
            return node
    return None
`,
    },

    // ---------- 7: Heap ----------
    {
        id: "kth-largest",
        world: 7,
        icon: "🏔",
        title: "The kth largest",
        story: "Sorting everything just to find one value is wasteful. A min-heap of size k keeps the k biggest numbers seen so far, and its smallest item (the top) is the kth largest.",
        goal: "Write kth_largest(nums, k): the kth largest number in the list (k = 1 is the biggest). Duplicates count separately.",
        hint: "import heapq. Keep a heap of the k biggest: push each number, and when the heap has more than k items, heappop the smallest. At the end heap[0] is the answer.",
        learned: "A heap gives the smallest item in O(1) and removes it in O(log k). Keeping a heap of size k costs O(n log k), better than sorting O(n log n) when k is small.",
        quiz: { question: "A min-heap of size k holds the k largest. Its top is...", options: ["The kth largest", "The largest", "The average"], answer: 0 },
        starter: `def kth_largest(nums, k):
    return None
`,
        check: `import random
f = ns["kth_largest"]
for nums, k, want in [([3, 2, 1, 5, 6, 4], 2, 5), ([3, 2, 3, 1, 2, 4, 5, 5, 6], 4, 4), ([1], 1, 1), ([7, 7, 7], 2, 7)]:
    got = f(list(nums), k)
    assert got == want, f"kth_largest({nums}, {k}) should be {want}, not {got}."
random.seed(31)
for _ in range(50):
    nums = [random.randint(-20, 20) for _ in range(random.randint(1, 15))]
    k = random.randint(1, len(nums))
    assert f(list(nums), k) == sorted(nums, reverse=True)[k - 1], f"kth_largest({nums}, {k}) is wrong."`,
        solution: `import heapq


def kth_largest(nums, k):
    heap = []
    for x in nums:
        heapq.heappush(heap, x)
        if len(heap) > k:
            heapq.heappop(heap)
    return heap[0]
`,
    },
    {
        id: "last-stone",
        world: 7,
        icon: "🪨",
        title: "Smash the stones",
        story: "Take the two heaviest stones and smash them together. If they are equal, both vanish. Otherwise the difference stays. Repeat. You always need the LARGEST, but Python's heapq is a MIN-heap. Store negative numbers.",
        goal: "Write last_stone(stones): the weight of the last stone left, or 0 if none is left.",
        hint: "Push -weight for each stone. Pop two (the biggest weights). If they differ, push the negative of their difference. Repeat while more than one stone remains.",
        learned: "Negating values turns Python's min-heap into a max-heap. Each smash costs O(log n), so the whole game is O(n log n).",
        quiz: { question: "How do you get a max-heap from heapq?", options: ["Store negated values", "Use heapq.maxpop", "Sort the heap in reverse"], answer: 0 },
        starter: `def last_stone(stones):
    return 0
`,
        check: `import random
f = ns["last_stone"]
def brute(s):
    s = sorted(s)
    while len(s) > 1:
        a = s.pop()
        b = s.pop()
        if a != b:
            s.append(a - b)
            s.sort()
    return s[0] if s else 0
for stones, want in [([2, 7, 4, 1, 8, 1], 1), ([1], 1), ([2, 2], 0), ([], 0), ([3, 3, 3], 3)]:
    got = f(list(stones))
    assert got == want, f"last_stone({stones}) should be {want}, not {got}."
random.seed(32)
for _ in range(50):
    s = [random.randint(1, 30) for _ in range(random.randint(0, 10))]
    assert f(list(s)) == brute(s), f"last_stone({s}) should be {brute(s)}."`,
        solution: `import heapq


def last_stone(stones):
    heap = [-s for s in stones]
    heapq.heapify(heap)
    while len(heap) > 1:
        a = -heapq.heappop(heap)
        b = -heapq.heappop(heap)
        if a != b:
            heapq.heappush(heap, -(a - b))
    return -heap[0] if heap else 0
`,
    },
    {
        id: "k-closest",
        world: 7,
        icon: "📍",
        title: "k closest points",
        story: "Points on a map: which k are closest to the origin (0, 0)? You do not need the square root: comparing x² + y² gives the same order and avoids decimals.",
        goal: "Write k_closest(points, k): the k points closest to (0, 0), as a list of [x, y] in any order. The tests use distinct distances.",
        hint: "heapq.nsmallest(k, points, key=lambda p: p[0] ** 2 + p[1] ** 2) does it. Or push (distance, point) into a heap.",
        learned: "A key function lets a heap or a sort order things by any rule. Squared distance keeps the order of real distance without the cost or rounding of sqrt.",
        quiz: { question: "Why compare x² + y² and not the square root?", options: ["Same order, and no decimals", "It is more accurate", "sqrt is not in Python"], answer: 0 },
        starter: `def k_closest(points, k):
    return []
`,
        check: `import random
f = ns["k_closest"]
d = lambda p: p[0] ** 2 + p[1] ** 2
for pts, k, want in [([[1, 3], [-2, 2]], 1, [[-2, 2]]), ([[3, 3], [5, -1], [-2, 4]], 2, [[-2, 4], [3, 3]]), ([[0, 1]], 1, [[0, 1]])]:
    got = sorted(map(list, f([list(p) for p in pts], k)))
    assert got == sorted(want), f"k_closest({pts}, {k}) should be {want}, not {got}."
random.seed(33)
for _ in range(50):
    pts = []
    while len(pts) < random.randint(1, 10):
        p = [random.randint(-9, 9), random.randint(-9, 9)]
        if all(d(p) != d(q) for q in pts):
            pts.append(p)
    k = random.randint(1, len(pts))
    want = sorted(pts, key=d)[:k]
    got = sorted(map(list, f([list(p) for p in pts], k)))
    assert got == sorted(want), f"k_closest({pts}, {k}) should be {sorted(want)}, not {got}."`,
        solution: `import heapq


def k_closest(points, k):
    return heapq.nsmallest(k, points, key=lambda p: p[0] ** 2 + p[1] ** 2)
`,
    },
    {
        id: "median-stream",
        world: 7,
        icon: "⚖️",
        title: "Median of a stream",
        story: "Numbers arrive one at a time and you must answer 'what is the median now?' quickly. Keep the smaller half in a max-heap and the bigger half in a min-heap. The median is at the tops. Re-sorting after every number would be far too slow.",
        goal: "Write class MedianFinder with add_num(x) and find_median(). With an even count the median is the average of the two middle numbers.",
        hint: "Keep two heaps: low (max-heap, store negatives) and high (min-heap). Push to low, move low's top to high, and if high has more items than low, move high's top back to low. The median is low's top, or the average of both tops.",
        learned: "Two heaps split the data into a lower and an upper half, so the middle is always on top. Adding is O(log n) and the median is O(1).",
        quiz: { question: "Where is the median kept?", options: ["At the tops of the two heaps", "At the bottom of a heap", "In a sorted list"], answer: 0 },
        starter: `class MedianFinder:
    def __init__(self):
        pass

    def add_num(self, x):
        pass

    def find_median(self):
        return None
`,
        check: `import random, statistics
M = ns["MedianFinder"]
m = M()
m.add_num(1); m.add_num(2)
assert m.find_median() == 1.5, "The median of 1, 2 is 1.5."
m.add_num(3)
assert m.find_median() == 2, "The median of 1, 2, 3 is 2."
random.seed(34)
m = M()
seen = []
for _ in range(300):
    x = random.randint(-50, 50)
    m.add_num(x)
    seen.append(x)
    assert m.find_median() == statistics.median(seen), f"After adding {x} the median of {len(seen)} numbers should be {statistics.median(seen)}."
assert "sort" not in src, "Do not sort the numbers each time. Use two heaps (heapq)."
m = M()
for i in range(60000):
    m.add_num(i * 7919 % 10007)
    m.find_median()`,
        solution: `import heapq


class MedianFinder:
    def __init__(self):
        self.low = []
        self.high = []

    def add_num(self, x):
        heapq.heappush(self.low, -x)
        heapq.heappush(self.high, -heapq.heappop(self.low))
        if len(self.high) > len(self.low):
            heapq.heappush(self.low, -heapq.heappop(self.high))

    def find_median(self):
        if len(self.low) > len(self.high):
            return -self.low[0]
        return (-self.low[0] + self.high[0]) / 2
`,
    },

    // ---------- 8: Backtracking ----------
    {
        id: "subsets",
        world: 8,
        icon: "🧺",
        title: "All subsets",
        story: "For each number you have two choices: take it or leave it. Backtracking tries one choice, goes deeper, then undoes it and tries the other. [1, 2, 3] has 2 × 2 × 2 = 8 subsets.",
        goal: "Write subsets(nums): a list of all subsets (including the empty one) of a list of different numbers. Order does not matter.",
        hint: "def go(i, chosen): if i == len(nums): save a copy of chosen. Otherwise: chosen.append(nums[i]); go(i + 1, chosen); chosen.pop(); go(i + 1, chosen).",
        learned: "Backtracking = choose, explore, un-choose. The call tree has one level per decision. Remember to save a COPY of the list you are changing.",
        quiz: { question: "How many subsets does a list of 4 different numbers have?", options: ["16", "8", "24"], answer: 0 },
        starter: `def subsets(nums):
    return []
`,
        check: `import itertools
f = ns["subsets"]
for nums in [[], [1], [1, 2], [1, 2, 3], [4, 5, 6, 7]]:
    got = sorted(tuple(sorted(s)) for s in f(list(nums)))
    want = sorted(tuple(c) for r in range(len(nums) + 1) for c in itertools.combinations(sorted(nums), r))
    assert got == want, f"subsets({nums}) should give {len(want)} subsets, not {len(got)}: {got}"`,
        solution: `def subsets(nums):
    out = []

    def go(i, chosen):
        if i == len(nums):
            out.append(chosen[:])
            return
        chosen.append(nums[i])
        go(i + 1, chosen)
        chosen.pop()
        go(i + 1, chosen)

    go(0, [])
    return out
`,
    },
    {
        id: "permutations",
        world: 8,
        icon: "🔀",
        title: "All permutations",
        story: "Every ordering of the numbers: [1, 2, 3] has 6. At each position, try every number that has not been used yet, go deeper, then put it back.",
        goal: "Write permutations(nums): a list of all orderings of a list of different numbers. Order of the result does not matter.",
        hint: "Keep a 'used' list of booleans and the current path. When the path has len(nums) items, save a copy. Otherwise loop over the numbers, skipping used ones.",
        learned: "n numbers have n! orderings (3 → 6, 5 → 120, 10 → 3,628,800), so permutation problems only work on small inputs. Backtracking builds them one position at a time.",
        quiz: { question: "How many permutations do 4 different numbers have?", options: ["24", "16", "12"], answer: 0 },
        starter: `def permutations(nums):
    return []
`,
        check: `import itertools
f = ns["permutations"]
for nums in [[], [1], [1, 2], [1, 2, 3], [5, 6, 7, 8]]:
    got = sorted(tuple(p) for p in f(list(nums)))
    want = sorted(itertools.permutations(nums))
    assert got == want, f"permutations({nums}) should give {len(want)} orderings, not {len(got)}: {got}"`,
        solution: `def permutations(nums):
    out = []
    used = [False] * len(nums)

    def go(path):
        if len(path) == len(nums):
            out.append(path[:])
            return
        for i, x in enumerate(nums):
            if not used[i]:
                used[i] = True
                path.append(x)
                go(path)
                path.pop()
                used[i] = False

    go([])
    return out
`,
    },
    {
        id: "combination-sum",
        world: 8,
        icon: "🧮",
        title: "Combination sum",
        story: "Pick numbers from a list (you may reuse the same number as often as you like) so that they add up to a target. [2, 3, 6, 7] and 7 give [2, 2, 3] and [7]. To avoid the same set twice in a different order, only move forward through the candidates.",
        goal: "Write combination_sum(candidates, target): all different lists of candidates (reuse allowed) that add up to target. Candidates are different positive numbers. Order does not matter.",
        hint: "def go(start, path, remaining): if remaining == 0, save a copy. For i from start to the end: if candidates[i] <= remaining, add it and call go(i, ...) (the same i again, so it can be reused).",
        learned: "Passing a start index prevents the same combination in another order. Stopping early when the remaining amount is too small (pruning) saves a lot of work.",
        quiz: { question: "Why pass a start index in the recursion?", options: ["To avoid the same combination in a different order", "To make it faster only", "To allow negative numbers"], answer: 0 },
        starter: `def combination_sum(candidates, target):
    return []
`,
        check: `import itertools
f = ns["combination_sum"]
def brute(c, t):
    out = set()
    for r in range(1, t + 1):
        for combo in itertools.combinations_with_replacement(sorted(c), r):
            if sum(combo) == t:
                out.add(combo)
    return sorted(out)
for c, t in [([2, 3, 6, 7], 7), ([2, 3, 5], 8), ([2], 1), ([1], 3), ([3, 5, 8], 11), ([4, 2, 7], 14)]:
    got = sorted(tuple(sorted(x)) for x in f(list(c), t))
    assert got == brute(c, t), f"combination_sum({c}, {t}) should give {brute(c, t)}, not {got}."`,
        solution: `def combination_sum(candidates, target):
    out = []

    def go(start, path, remaining):
        if remaining == 0:
            out.append(path[:])
            return
        for i in range(start, len(candidates)):
            if candidates[i] <= remaining:
                path.append(candidates[i])
                go(i, path, remaining - candidates[i])
                path.pop()

    go(0, [], target)
    return out
`,
    },
    {
        id: "generate-parentheses",
        world: 8,
        icon: "🧬",
        title: "Generate parentheses",
        story: "List every well-formed string of n pairs of brackets. For n = 3 there are 5, like ((())) and ()()(). Add an opening bracket while you still have some, and a closing bracket only if it closes something that is open.",
        goal: "Write generate_parentheses(n): a list of all valid strings made of n pairs of ( and ). Order does not matter.",
        hint: "go(s, opened, closed): if len(s) == 2 * n, save s. If opened < n, add '('. If closed < opened, add ')'.",
        learned: "Instead of building every string and filtering, only make choices that keep the string valid. This pruning is what makes backtracking fast. The count is a Catalan number: 1, 2, 5, 14, 42...",
        quiz: { question: "When may you add a closing bracket?", options: ["When more are open than closed", "Always", "Only at the end"], answer: 0 },
        starter: `def generate_parentheses(n):
    return []
`,
        check: `import itertools
f = ns["generate_parentheses"]
def valid(s):
    d = 0
    for ch in s:
        d += 1 if ch == "(" else -1
        if d < 0:
            return False
    return d == 0
for n in range(0, 7):
    want = sorted(s for s in map("".join, itertools.product("()", repeat=2 * n)) if valid(s))
    got = sorted(f(n))
    assert got == want, f"generate_parentheses({n}) should give {len(want)} strings, not {len(got)}."`,
        solution: `def generate_parentheses(n):
    out = []

    def go(s, opened, closed):
        if len(s) == 2 * n:
            out.append(s)
            return
        if opened < n:
            go(s + "(", opened + 1, closed)
        if closed < opened:
            go(s + ")", opened, closed + 1)

    go("", 0, 0)
    return out
`,
    },

    // ---------- 9: Graphs ----------
    {
        id: "number-of-islands",
        world: 9,
        icon: "🏝",
        title: "Count the islands",
        story: "A grid of 1 (land) and 0 (water). An island is land connected up, down, left or right. Find a piece of land, then flood-fill the whole island so you never count it twice.",
        goal: "Write num_islands(grid): the number of islands in a grid (a list of lists of 0 and 1). Diagonals do not connect.",
        hint: "Loop over every cell. When you find a 1, add 1 to the count and 'sink' the whole island: visit its neighbours with a stack or recursion and set each to 0.",
        learned: "Flood fill (DFS or BFS) visits every cell of a region once. Marking visited cells (here by sinking them) prevents counting twice. Grids are graphs where each cell has up to 4 neighbours.",
        quiz: { question: "Why mark cells as visited?", options: ["So no cell is processed twice", "To make the grid smaller", "To count the water"], answer: 0 },
        starter: `def num_islands(grid):
    return 0
`,
        check: `import random, copy
f = ns["num_islands"]
def ref(g):
    h, w = len(g), len(g[0]) if g else 0
    seen = set()
    count = 0
    for r in range(h):
        for c in range(w):
            if g[r][c] == 1 and (r, c) not in seen:
                count += 1
                todo = [(r, c)]
                seen.add((r, c))
                while todo:
                    y, x = todo.pop()
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ny, nx = y + dy, x + dx
                        if 0 <= ny < h and 0 <= nx < w and g[ny][nx] == 1 and (ny, nx) not in seen:
                            seen.add((ny, nx))
                            todo.append((ny, nx))
    return count
for g, want in [([[1, 1, 0], [0, 1, 0], [0, 0, 1]], 2), ([[0]], 0), ([[1]], 1), ([[1, 0, 1], [0, 1, 0], [1, 0, 1]], 5), ([], 0)]:
    got = f(copy.deepcopy(g))
    assert got == want, f"num_islands({g}) should be {want}, not {got}."
random.seed(41)
for _ in range(60):
    h, w = random.randint(1, 8), random.randint(1, 8)
    g = [[1 if random.random() < 0.45 else 0 for _ in range(w)] for _ in range(h)]
    assert f(copy.deepcopy(g)) == ref(g), f"num_islands({g}) should be {ref(g)}."`,
        solution: `def num_islands(grid):
    count = 0
    for r in range(len(grid)):
        for c in range(len(grid[0])):
            if grid[r][c] == 1:
                count += 1
                grid[r][c] = 0
                stack = [(r, c)]
                while stack:
                    y, x = stack.pop()
                    for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                        if 0 <= ny < len(grid) and 0 <= nx < len(grid[0]) and grid[ny][nx] == 1:
                            grid[ny][nx] = 0
                            stack.append((ny, nx))
    return count
`,
    },
    {
        id: "max-island-area",
        world: 9,
        icon: "🗺",
        title: "The biggest island",
        story: "Same grid, new question: how many cells does the BIGGEST island have? Flood fill each island and count the cells you visit.",
        goal: "Write max_area(grid): the number of cells in the largest island (connected 1s, up, down, left, right), or 0 if there is no land.",
        hint: "Like counting islands, but count the cells while you flood each island, and keep the biggest count.",
        learned: "The same traversal can answer different questions: count regions, measure regions, find the largest. Keep the traversal the same and change what you do on each visit.",
        quiz: { question: "How is this different from counting islands?", options: ["You count the cells inside each island", "You use a different data structure", "You skip the water"], answer: 0 },
        starter: `def max_area(grid):
    return 0
`,
        check: `import random, copy
f = ns["max_area"]
def ref(g):
    h, w = len(g), len(g[0]) if g else 0
    seen = set()
    best = 0
    for r in range(h):
        for c in range(w):
            if g[r][c] == 1 and (r, c) not in seen:
                size = 0
                todo = [(r, c)]
                seen.add((r, c))
                while todo:
                    y, x = todo.pop()
                    size += 1
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ny, nx = y + dy, x + dx
                        if 0 <= ny < h and 0 <= nx < w and g[ny][nx] == 1 and (ny, nx) not in seen:
                            seen.add((ny, nx))
                            todo.append((ny, nx))
                best = max(best, size)
    return best
for g, want in [([[1, 1, 0], [0, 1, 0], [0, 0, 1]], 3), ([[0, 0]], 0), ([[1]], 1), ([[1, 0, 1], [1, 0, 1], [1, 1, 1]], 7)]:
    got = f(copy.deepcopy(g))
    assert got == want, f"max_area({g}) should be {want}, not {got}."
random.seed(42)
for _ in range(60):
    h, w = random.randint(1, 8), random.randint(1, 8)
    g = [[1 if random.random() < 0.5 else 0 for _ in range(w)] for _ in range(h)]
    assert f(copy.deepcopy(g)) == ref(g), f"max_area({g}) should be {ref(g)}."`,
        solution: `def max_area(grid):
    best = 0
    for r in range(len(grid)):
        for c in range(len(grid[0])):
            if grid[r][c] == 1:
                size = 0
                grid[r][c] = 0
                stack = [(r, c)]
                while stack:
                    y, x = stack.pop()
                    size += 1
                    for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                        if 0 <= ny < len(grid) and 0 <= nx < len(grid[0]) and grid[ny][nx] == 1:
                            grid[ny][nx] = 0
                            stack.append((ny, nx))
                best = max(best, size)
    return best
`,
    },
    {
        id: "course-schedule",
        world: 9,
        icon: "🎓",
        title: "Can you finish all courses?",
        story: "Some courses need others first: [1, 0] means 'to take course 1 you must first take course 0'. If the rules form a loop (A needs B, B needs A) nobody can finish. So the question is: does the graph have a cycle?",
        goal: "Write can_finish(n, prerequisites): n courses numbered 0..n-1, prerequisites is a list of [course, needs]. Return True if all courses can be taken in some order.",
        hint: "Count how many prerequisites each course has (in-degree). Keep a queue of courses with 0. Take one, lower the count of the courses that need it, and queue those that reach 0. If you took all n, return True.",
        learned: "Topological sort (Kahn's algorithm) orders tasks by their dependencies. If it cannot place every node, a cycle exists. Build systems and package managers do exactly this.",
        quiz: { question: "What does a cycle in the prerequisites mean?", options: ["It is impossible to finish", "Some courses are optional", "The list is sorted"], answer: 0 },
        starter: `def can_finish(n, prerequisites):
    return False
`,
        check: `import random
f = ns["can_finish"]
def ref(n, pre):
    state = [0] * n
    adj = [[] for _ in range(n)]
    for a, b in pre:
        adj[b].append(a)
    def cyc(u):
        state[u] = 1
        for v in adj[u]:
            if state[v] == 1 or (state[v] == 0 and cyc(v)):
                return True
        state[u] = 2
        return False
    return not any(state[u] == 0 and cyc(u) for u in range(n))
for n, pre, want in [(2, [[1, 0]], True), (2, [[1, 0], [0, 1]], False), (1, [], True), (3, [[1, 0], [2, 1]], True), (3, [[1, 0], [2, 1], [0, 2]], False), (4, [[1, 0], [2, 0], [3, 1], [3, 2]], True), (2, [[0, 0]], False)]:
    got = f(n, [list(p) for p in pre])
    assert got is want, f"can_finish({n}, {pre}) should be {want}."
random.seed(43)
for _ in range(80):
    n = random.randint(1, 7)
    pre = [[random.randrange(n), random.randrange(n)] for _ in range(random.randint(0, 8))]
    assert f(n, [list(p) for p in pre]) is ref(n, pre), f"can_finish({n}, {pre}) should be {ref(n, pre)}."`,
        solution: `from collections import deque


def can_finish(n, prerequisites):
    needs = [0] * n
    after = [[] for _ in range(n)]
    for course, first in prerequisites:
        needs[course] += 1
        after[first].append(course)
    queue = deque(c for c in range(n) if needs[c] == 0)
    taken = 0
    while queue:
        c = queue.popleft()
        taken += 1
        for nxt in after[c]:
            needs[nxt] -= 1
            if needs[nxt] == 0:
                queue.append(nxt)
    return taken == n
`,
    },
    {
        id: "rotting-oranges",
        world: 9,
        icon: "🍊",
        title: "Rotting oranges",
        story: "A grid: 0 empty, 1 fresh orange, 2 rotten orange. Every minute, each fresh orange next to a rotten one (up, down, left, right) rots. How long until no fresh orange is left? All the rotten oranges start spreading at the SAME time, so start the search from all of them together.",
        goal: "Write oranges_rotting(grid): the number of minutes until no fresh orange remains, or -1 if some can never rot.",
        hint: "Put every rotten orange in a queue (BFS with several starting points). Process the queue level by level: each level is one minute. Count the fresh oranges, and compare at the end.",
        learned: "Multi-source BFS starts from many nodes at once, so distances are measured from the nearest source. Each BFS level equals one time step.",
        quiz: { question: "Why start the BFS from all rotten oranges at once?", options: ["They all spread at the same time", "It uses less memory", "Fresh oranges move"], answer: 0 },
        starter: `def oranges_rotting(grid):
    return 0
`,
        check: `import random, copy
f = ns["oranges_rotting"]
def ref(g):
    g = copy.deepcopy(g)
    h, w = len(g), len(g[0])
    minutes = 0
    while True:
        new = [row[:] for row in g]
        changed = False
        for r in range(h):
            for c in range(w):
                if g[r][c] == 1 and any(0 <= r + dr < h and 0 <= c + dc < w and g[r + dr][c + dc] == 2 for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                    new[r][c] = 2
                    changed = True
        g = new
        if not changed:
            break
        minutes += 1
    return -1 if any(1 in row for row in g) else minutes
for g, want in [([[2, 1, 1], [1, 1, 0], [0, 1, 1]], 4), ([[2, 1, 1], [0, 1, 1], [1, 0, 1]], -1), ([[0, 2]], 0), ([[0]], 0), ([[1]], -1), ([[2, 1, 2]], 1)]:
    got = f(copy.deepcopy(g))
    assert got == want, f"oranges_rotting({g}) should be {want}, not {got}."
random.seed(44)
for _ in range(80):
    h, w = random.randint(1, 6), random.randint(1, 6)
    g = [[random.choice([0, 1, 1, 2]) for _ in range(w)] for _ in range(h)]
    assert f(copy.deepcopy(g)) == ref(g), f"oranges_rotting({g}) should be {ref(g)}."`,
        solution: `from collections import deque


def oranges_rotting(grid):
    h, w = len(grid), len(grid[0])
    queue = deque()
    fresh = 0
    for r in range(h):
        for c in range(w):
            if grid[r][c] == 2:
                queue.append((r, c))
            elif grid[r][c] == 1:
                fresh += 1
    minutes = 0
    while queue and fresh:
        for _ in range(len(queue)):
            r, c = queue.popleft()
            for nr, nc in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)):
                if 0 <= nr < h and 0 <= nc < w and grid[nr][nc] == 1:
                    grid[nr][nc] = 2
                    fresh -= 1
                    queue.append((nr, nc))
        minutes += 1
    return -1 if fresh else minutes
`,
    },
];
