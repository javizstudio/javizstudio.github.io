// Shared by the Python courses that run hidden tests (NeetCode Path, Advanced Data Structures).
//   check:    hidden Python. It sees `ns` (your variables, functions, classes), `out` (what was printed) and `src` (your code).
//   solution: used by the tests and by "write the code for me".

import type { SimMission } from "../components/sim";

export type PyMission = SimMission & {
    hint: string;
    starter: string;
    check: string;
    solution: string;
};

/** A list that counts how many items the code reads from it, and stops it when it reads far too many. */
export const READS = `class Reads(list):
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
        self._tick(len(range(*i.indices(len(self)))) if isinstance(i, slice) else 1)
        return list.__getitem__(self, i)

    def __contains__(self, x):
        return any(y == x for y in self)

    def index(self, x, *args):
        self._tick(len(self))
        return list.index(self, x, *args)

    def count(self, x):
        self._tick(len(self))
        return list.count(self, x)

`;

/** Linked list and tree helpers for the hidden checks */
export const LISTS = `def mk(vals):
    head = None
    for v in reversed(vals):
        head = ListNode(v, head)
    return head

def tolist(node, limit=10000):
    out = []
    while node is not None and len(out) < limit:
        out.append(node.val)
        node = node.next
    return out

`;
export const TREES = `def tree(vals):
    # level order with None for gaps, like [3, 9, 20, None, None, 15, 7]
    if not vals or vals[0] is None:
        return None
    nodes = [TreeNode(v) if v is not None else None for v in vals]
    kids = nodes[1:]
    i = 0
    for n in nodes:
        if n is None:
            continue
        if i < len(kids):
            n.left = kids[i]
            i += 1
        if i < len(kids):
            n.right = kids[i]
            i += 1
    return nodes[0]

`;

/** In the source the right answer is always the first option. Rotate the options so it moves around. */
export function rotateQuiz<M extends SimMission>(basics: M[]): M[] {
    return basics.map((m, i) => {
        const n = m.quiz.options.length;
        const k = i % n;
        const options = m.quiz.options.map((_, j) => m.quiz.options[(j - k + n) % n]);
        return { ...m, quiz: { ...m.quiz, options, answer: (m.quiz.answer + k) % n } };
    });
}
