// NeetCode Path, part 3: 1-D dynamic programming, 2-D dynamic programming, greedy, intervals, math & bits.

import { READS, type PyMission } from "../python-course/kit";

export const part3: PyMission[] = [
    // ---------- 10: 1-D DP ----------
    {
        id: "climbing-stairs",
        world: 10,
        icon: "🪜",
        title: "Climbing stairs",
        story: "You climb a staircase taking 1 or 2 steps at a time. How many different ways reach step n? To stand on step n you came from step n-1 or n-2, so ways(n) = ways(n-1) + ways(n-2). That is the Fibonacci idea. A plain recursive version recomputes the same values again and again and becomes hopelessly slow.",
        goal: "Write climb_stairs(n): the number of distinct ways to reach step n (n >= 1). It must handle n = 90 instantly.",
        hint: "Keep only the last two answers: a, b = 1, 2. Loop n - 2 times: a, b = b, a + b. Or use a dict/lru_cache so each value is computed once.",
        learned: "Dynamic programming = solve small cases first and reuse them. Remembering results (memoisation) or building from the bottom up turns an exponential algorithm into a linear one.",
        quiz: { question: "Why is plain recursion slow here?", options: ["It solves the same smaller cases again and again", "Python is slow at recursion", "The numbers are negative"], answer: 0 },
        starter: `def climb_stairs(n):
    return 0
`,
        check: `f = ns["climb_stairs"]
for n, want in [(1, 1), (2, 2), (3, 3), (4, 5), (5, 8), (10, 89), (45, 1836311903), (90, 4660046610375530309)]:
    got = f(n)
    assert got == want, f"climb_stairs({n}) should be {want}, not {got}."`,
        solution: `def climb_stairs(n):
    a, b = 1, 1
    for _ in range(n - 1):
        a, b = b, a + b
    return b
`,
    },
    {
        id: "house-robber",
        world: 10,
        icon: "🏚",
        title: "House robber",
        story: "A row of houses, each with some money. Two houses side by side have linked alarms, so you cannot take from neighbours. What is the most you can take? At each house you choose: skip it (keep the best so far), or take it (its money plus the best from two houses back).",
        goal: "Write rob(nums): the largest sum you can take without using two neighbouring houses.",
        hint: "Keep two numbers: prev (best up to the house before) and prev2 (best up to two houses before). For each money m: best = max(prev, prev2 + m). Then shift them.",
        learned: "Each step depends only on the last two results, so you do not need a whole table: O(n) time and O(1) memory. The choice at each step is 'take or skip'.",
        quiz: { question: "At each house the choice is...", options: ["Take it, or skip it", "Take all", "Take the biggest only"], answer: 0 },
        starter: `def rob(nums):
    return 0
`,
        check: `import random
f = ns["rob"]
def brute(a):
    best = 0
    for mask in range(1 << len(a)):
        if mask & (mask >> 1):
            continue
        best = max(best, sum(a[i] for i in range(len(a)) if mask >> i & 1))
    return best
for a, want in [([1, 2, 3, 1], 4), ([2, 7, 9, 3, 1], 12), ([], 0), ([5], 5), ([2, 1, 1, 2], 4), ([10, 1, 1, 10], 20)]:
    got = f(list(a))
    assert got == want, f"rob({a}) should be {want}, not {got}."
random.seed(51)
for _ in range(60):
    a = [random.randint(0, 20) for _ in range(random.randint(0, 12))]
    assert f(list(a)) == brute(a), f"rob({a}) should be {brute(a)}."
big = [random.randint(0, 9) for _ in range(100000)]
f(big)`,
        solution: `def rob(nums):
    prev = prev2 = 0
    for m in nums:
        prev, prev2 = max(prev, prev2 + m), prev
    return prev
`,
    },
    {
        id: "coin-change",
        world: 10,
        icon: "🪙",
        title: "Fewest coins",
        story: "You have coin values and an amount to pay. What is the fewest coins that make it exactly? Always taking the biggest coin first is a trap: with coins 1, 3, 4 and amount 6, greedy gives 4+1+1 (3 coins) but 3+3 needs only 2. Build the answer for every amount from 0 up.",
        goal: "Write coin_change(coins, amount): the fewest coins (each value may be used many times) that sum to amount, or -1 if impossible.",
        hint: "best = [0] + [infinity] * amount. For each a from 1 to amount and each coin c <= a: best[a] = min(best[a], best[a - c] + 1). Return -1 if best[amount] is still infinity.",
        learned: "best[a] is built from smaller amounts: the answer to a is 1 + the answer to (a - coin) for the best coin. A table over the amounts takes O(amount × coins) time.",
        quiz: { question: "Why does 'take the biggest coin first' fail?", options: ["It can use more coins than another choice", "Big coins are not allowed", "It is too slow"], answer: 0 },
        starter: `def coin_change(coins, amount):
    return -1
`,
        check: `import random
from functools import lru_cache
f = ns["coin_change"]
def ref(coins, amount):
    @lru_cache(None)
    def go(a):
        if a == 0:
            return 0
        opts = [go(a - c) for c in coins if c <= a]
        opts = [o for o in opts if o >= 0]
        return min(opts) + 1 if opts else -1
    return go(amount)
for coins, amount, want in [([1, 2, 5], 11, 3), ([2], 3, -1), ([1], 0, 0), ([1, 3, 4], 6, 2), ([186, 419, 83, 408], 6249, 20), ([5, 10], 3, -1), ([2, 5, 10, 1], 27, 4)]:
    got = f(list(coins), amount)
    assert got == want, f"coin_change({coins}, {amount}) should be {want}, not {got}."
random.seed(52)
for _ in range(60):
    coins = random.sample(range(1, 12), random.randint(1, 4))
    amount = random.randint(0, 40)
    assert f(list(coins), amount) == ref(tuple(coins), amount), f"coin_change({coins}, {amount}) should be {ref(tuple(coins), amount)}."`,
        solution: `def coin_change(coins, amount):
    INF = float("inf")
    best = [0] + [INF] * amount
    for a in range(1, amount + 1):
        for c in coins:
            if c <= a and best[a - c] + 1 < best[a]:
                best[a] = best[a - c] + 1
    return -1 if best[amount] == INF else best[amount]
`,
    },
    {
        id: "longest-increasing-subsequence",
        world: 10,
        icon: "📶",
        title: "Longest increasing subsequence",
        story: "Pick numbers from a list, keeping their order but skipping some, so that each is bigger than the one before. [10, 9, 2, 5, 3, 7, 101, 18] gives 2, 3, 7, 18: length 4. For each position, ask: what is the longest increasing run that ENDS here?",
        goal: "Write length_of_lis(nums): the length of the longest strictly increasing subsequence. The empty list gives 0.",
        hint: "best[i] = 1 + max(best[j]) over all j < i with nums[j] < nums[i] (or 1 if there is none). The answer is the maximum of best.",
        learned: "A table where entry i answers 'the best ending at i' is a classic DP shape. This version is O(n²). A cleverer version with binary search gets O(n log n).",
        quiz: { question: "What does best[i] mean?", options: ["The longest increasing run that ends at position i", "The biggest number so far", "The number of items before i"], answer: 0 },
        starter: `def length_of_lis(nums):
    return 0
`,
        check: `import random, itertools
f = ns["length_of_lis"]
def brute(a):
    for r in range(len(a), 0, -1):
        for c in itertools.combinations(a, r):
            if all(c[i] < c[i + 1] for i in range(len(c) - 1)):
                return r
    return 0
for a, want in [([10, 9, 2, 5, 3, 7, 101, 18], 4), ([0, 1, 0, 3, 2, 3], 4), ([7, 7, 7, 7], 1), ([], 0), ([5], 1), ([4, 3, 2, 1], 1)]:
    got = f(list(a))
    assert got == want, f"length_of_lis({a}) should be {want}, not {got}."
random.seed(53)
for _ in range(60):
    a = [random.randint(0, 9) for _ in range(random.randint(0, 11))]
    assert f(list(a)) == brute(a), f"length_of_lis({a}) should be {brute(a)}."`,
        solution: `def length_of_lis(nums):
    best = []
    for i, x in enumerate(nums):
        top = 1
        for j in range(i):
            if nums[j] < x:
                top = max(top, best[j] + 1)
        best.append(top)
    return max(best, default=0)
`,
    },
    {
        id: "word-break",
        world: 10,
        icon: "✂️",
        title: "Word break",
        story: "Can a text with no spaces be cut into dictionary words? 'applepenapple' with words apple and pen can: apple|pen|apple. Let ok[i] mean 'the first i letters can be cut into words'. Then ok[i] is true when some word ends exactly at i and ok is true where that word starts.",
        goal: "Write word_break(s, words): True if s can be split into one or more words from the list (words may be reused).",
        hint: "ok = [False] * (len(s) + 1); ok[0] = True. For i from 1 to len(s): for each word w, if i >= len(w) and ok[i - len(w)] and s[i - len(w):i] == w, then ok[i] = True. Return ok[len(s)].",
        learned: "A boolean table over prefixes remembers which starting points are reachable. Trying every split by recursion without memory is exponential, so the table is the difference between instant and never.",
        quiz: { question: "What does ok[i] store?", options: ["Whether the first i letters can be split into words", "The i-th word", "The number of words"], answer: 0 },
        starter: `def word_break(s, words):
    return False
`,
        check: `import random
from functools import lru_cache
f = ns["word_break"]
def ref(s, words):
    @lru_cache(None)
    def go(i):
        return i == len(s) or any(s.startswith(w, i) and go(i + len(w)) for w in words)
    return go(0)
for s, words, want in [("leetcode", ["leet", "code"], True), ("applepenapple", ["apple", "pen"], True), ("catsandog", ["cats", "dog", "sand", "and", "cat"], False), ("a", ["b"], False), ("aaaa", ["a", "aa"], True)]:
    got = f(s, list(words))
    assert got is want, f"word_break({s!r}, {words}) should be {want}."
random.seed(54)
for _ in range(80):
    words = list({"".join(random.choice("ab") for _ in range(random.randint(1, 3))) for _ in range(random.randint(1, 3))})
    s = "".join(random.choice("ab") for _ in range(random.randint(1, 10)))
    assert f(s, list(words)) is ref(s, tuple(words)), f"word_break({s!r}, {words}) should be {ref(s, tuple(words))}."
assert f("a" * 80 + "b", ["a", "aa", "aaa"]) is False, "The long text cannot be split, and your code must say so quickly."`,
        solution: `def word_break(s, words):
    ok = [False] * (len(s) + 1)
    ok[0] = True
    for i in range(1, len(s) + 1):
        for w in words:
            if i >= len(w) and ok[i - len(w)] and s[i - len(w):i] == w:
                ok[i] = True
                break
    return ok[len(s)]
`,
    },

    // ---------- 11: 2-D DP ----------
    {
        id: "unique-paths",
        world: 11,
        icon: "🤖",
        title: "Unique paths",
        story: "A robot stands in the top-left corner of a grid and may only move right or down. How many different paths reach the bottom-right? A cell can be entered from above or from the left, so paths(cell) = paths(above) + paths(left).",
        goal: "Write unique_paths(m, n): the number of paths in a grid with m rows and n columns. It must handle 100 × 100.",
        hint: "Keep one row of numbers, starting as all 1s. For each further row, for each column j from 1: row[j] += row[j - 1]. The last number is the answer.",
        learned: "A 2-D table fills in order, and each cell uses its neighbours. You only need the previous row, so memory shrinks from m × n to n.",
        quiz: { question: "How is a cell reached?", options: ["From the cell above or the cell to the left", "From any cell", "Only from the left"], answer: 0 },
        starter: `def unique_paths(m, n):
    return 0
`,
        check: `import math
f = ns["unique_paths"]
for m, n in [(1, 1), (3, 7), (3, 2), (7, 3), (1, 5), (5, 1), (10, 10), (100, 100), (23, 12)]:
    want = math.comb(m + n - 2, m - 1)
    got = f(m, n)
    assert got == want, f"unique_paths({m}, {n}) should be {want}, not {got}."`,
        solution: `def unique_paths(m, n):
    row = [1] * n
    for _ in range(m - 1):
        for j in range(1, n):
            row[j] += row[j - 1]
    return row[-1]
`,
    },
    {
        id: "lcs",
        world: 11,
        icon: "🧬",
        title: "Longest common subsequence",
        story: "How much do two texts share, if you may skip letters but keep the order? 'abcde' and 'ace' share 'ace'. Compare the last letters: if equal they are part of the answer. If not, drop one letter from one text and take the better result.",
        goal: "Write lcs(a, b): the length of the longest common subsequence of two strings.",
        hint: "grid[i][j] is the answer for a[:i] and b[:j]. If a[i-1] == b[j-1]: grid[i-1][j-1] + 1. Otherwise max(grid[i-1][j], grid[i][j-1]). Row 0 and column 0 are 0.",
        learned: "Two sequences give a 2-D table. This exact table (and its relatives) powers diff tools, DNA comparison and spell checkers. O(len(a) × len(b)).",
        quiz: { question: "The last letters of a and b differ. What do you do?", options: ["Drop one of them and take the better result", "The answer is 0", "Add 1"], answer: 0 },
        starter: `def lcs(a, b):
    return 0
`,
        check: `import random, itertools
f = ns["lcs"]
def is_sub(c, s):
    it = iter(s)
    return all(ch in it for ch in c)
def brute(a, b):
    for r in range(len(a), 0, -1):
        for idx in itertools.combinations(range(len(a)), r):
            if is_sub("".join(a[i] for i in idx), b):
                return r
    return 0
for a, b, want in [("abcde", "ace", 3), ("abc", "abc", 3), ("abc", "def", 0), ("", "abc", 0), ("bl", "yby", 1), ("AGGTAB", "GXTXAYB", 4)]:
    got = f(a, b)
    assert got == want, f"lcs({a!r}, {b!r}) should be {want}, not {got}."
random.seed(61)
for _ in range(60):
    a = "".join(random.choice("abc") for _ in range(random.randint(0, 8)))
    b = "".join(random.choice("abc") for _ in range(random.randint(0, 8)))
    assert f(a, b) == brute(a, b), f"lcs({a!r}, {b!r}) should be {brute(a, b)}."`,
        solution: `def lcs(a, b):
    grid = [[0] * (len(b) + 1) for _ in range(len(a) + 1)]
    for i in range(1, len(a) + 1):
        for j in range(1, len(b) + 1):
            if a[i - 1] == b[j - 1]:
                grid[i][j] = grid[i - 1][j - 1] + 1
            else:
                grid[i][j] = max(grid[i - 1][j], grid[i][j - 1])
    return grid[len(a)][len(b)]
`,
    },
    {
        id: "edit-distance",
        world: 11,
        icon: "✏️",
        title: "Edit distance",
        story: "The fewest single-letter edits (insert, delete or replace) to turn one word into another: 'horse' to 'ros' takes 3. Spell checkers use this to suggest corrections. It is a table like the last one, with three choices at each cell.",
        goal: "Write edit_distance(a, b): the minimum number of insertions, deletions and replacements to turn a into b.",
        hint: "grid[i][j] = edits to turn a[:i] into b[:j]. Row 0 is 0..len(b) and column 0 is 0..len(a). If a[i-1] == b[j-1], copy grid[i-1][j-1]. Otherwise 1 + the smallest of grid[i-1][j-1] (replace), grid[i-1][j] (delete), grid[i][j-1] (insert).",
        learned: "When the letters match, no edit is needed. When not, take the cheapest of three edits. The table of sub-answers is the same kind as the previous problem.",
        quiz: { question: "Which edits are allowed?", options: ["Insert, delete or replace one letter", "Only replace", "Swap two words"], answer: 0 },
        starter: `def edit_distance(a, b):
    return 0
`,
        check: `import random
from functools import lru_cache
f = ns["edit_distance"]
def ref(a, b):
    @lru_cache(None)
    def go(i, j):
        if i == len(a):
            return len(b) - j
        if j == len(b):
            return len(a) - i
        if a[i] == b[j]:
            return go(i + 1, j + 1)
        return 1 + min(go(i + 1, j), go(i, j + 1), go(i + 1, j + 1))
    return go(0, 0)
for a, b, want in [("horse", "ros", 3), ("intention", "execution", 5), ("", "", 0), ("abc", "", 3), ("", "abc", 3), ("same", "same", 0), ("a", "b", 1)]:
    got = f(a, b)
    assert got == want, f"edit_distance({a!r}, {b!r}) should be {want}, not {got}."
random.seed(62)
for _ in range(60):
    a = "".join(random.choice("abc") for _ in range(random.randint(0, 8)))
    b = "".join(random.choice("abc") for _ in range(random.randint(0, 8)))
    assert f(a, b) == ref(a, b), f"edit_distance({a!r}, {b!r}) should be {ref(a, b)}."`,
        solution: `def edit_distance(a, b):
    grid = [[0] * (len(b) + 1) for _ in range(len(a) + 1)]
    for i in range(len(a) + 1):
        grid[i][0] = i
    for j in range(len(b) + 1):
        grid[0][j] = j
    for i in range(1, len(a) + 1):
        for j in range(1, len(b) + 1):
            if a[i - 1] == b[j - 1]:
                grid[i][j] = grid[i - 1][j - 1]
            else:
                grid[i][j] = 1 + min(grid[i - 1][j - 1], grid[i - 1][j], grid[i][j - 1])
    return grid[len(a)][len(b)]
`,
    },

    // ---------- 12: Greedy ----------
    {
        id: "max-subarray",
        world: 12,
        icon: "🌊",
        title: "Maximum subarray",
        story: "Find the stretch of neighbouring numbers (a subarray) with the biggest sum. [-2, 1, -3, 4, -1, 2, 1, -5, 4] has 4, -1, 2, 1 = 6. Walk along with a running sum. If the running sum turns negative, it can only hurt, so start fresh.",
        goal: "Write max_subarray(nums): the largest sum of a non-empty run of neighbouring numbers. Read the list only about once.",
        hint: "current = best = nums[0]. For each next x: current = max(x, current + x); best = max(best, current).",
        learned: "Kadane's algorithm: at each position choose 'extend the run' or 'start a new run here'. It is greedy and DP at the same time: O(n) time and O(1) memory.",
        quiz: { question: "The running sum is negative. What do you do?", options: ["Start a new run at the next number", "Keep it, it may recover", "Stop"], answer: 0 },
        starter: `def max_subarray(nums):
    return 0
`,
        check: `${READS}import random
f = ns["max_subarray"]
def brute(a):
    return max(sum(a[i:j]) for i in range(len(a)) for j in range(i + 1, len(a) + 1))
for a, want in [([-2, 1, -3, 4, -1, 2, 1, -5, 4], 6), ([1], 1), ([5, 4, -1, 7, 8], 23), ([-3, -2, -5], -2), ([-1], -1)]:
    got = f(list(a))
    assert got == want, f"max_subarray({a}) should be {want}, not {got}."
random.seed(71)
for _ in range(60):
    a = [random.randint(-9, 9) for _ in range(random.randint(1, 12))]
    assert f(list(a)) == brute(a), f"max_subarray({a}) should be {brute(a)}."
n = 3000
big = Reads([random.randint(-9, 9) for _ in range(n)], limit=5 * n)
f(big)`,
        solution: `def max_subarray(nums):
    current = best = nums[0]
    for x in nums[1:]:
        current = max(x, current + x)
        best = max(best, current)
    return best
`,
    },
    {
        id: "jump-game",
        world: 12,
        icon: "🦘",
        title: "Jump game",
        story: "Each number says the farthest you can jump from that spot. Can you reach the last position starting from the first? Do not search all paths. Just track the farthest position you can reach so far.",
        goal: "Write can_jump(nums): True if you can reach the last index starting from index 0.",
        hint: "reach = 0. For each index i: if i > reach, you are stuck: return False. Otherwise reach = max(reach, i + nums[i]). If you finish the loop, return True.",
        learned: "Greedy: you only need the farthest reachable index, because everything before it is reachable too. One pass, O(n).",
        quiz: { question: "What single number do you track?", options: ["The farthest index you can reach", "The number of jumps", "The sum of the list"], answer: 0 },
        starter: `def can_jump(nums):
    return False
`,
        check: `import random
f = ns["can_jump"]
def brute(a):
    ok = [False] * len(a)
    ok[-1] = True
    for i in range(len(a) - 2, -1, -1):
        ok[i] = any(ok[j] for j in range(i + 1, min(len(a), i + a[i] + 1)))
    return ok[0]
for a, want in [([2, 3, 1, 1, 4], True), ([3, 2, 1, 0, 4], False), ([0], True), ([0, 1], False), ([1, 0, 1], False), ([2, 0, 0], True)]:
    got = f(list(a))
    assert got is want, f"can_jump({a}) should be {want}."
random.seed(72)
for _ in range(80):
    a = [random.randint(0, 3) for _ in range(random.randint(1, 10))]
    assert f(list(a)) is brute(a), f"can_jump({a}) should be {brute(a)}."`,
        solution: `def can_jump(nums):
    reach = 0
    for i, jump in enumerate(nums):
        if i > reach:
            return False
        reach = max(reach, i + jump)
    return True
`,
    },
    {
        id: "gas-station",
        world: 12,
        icon: "⛽",
        title: "Gas station",
        story: "Stations stand in a circle. Station i gives gas[i] litres and the trip to the next station costs cost[i]. Starting with an empty tank, from which station can you drive the whole circle? If the total gas is less than the total cost, never. Otherwise, whenever your tank goes negative, the start must be AFTER that point.",
        goal: "Write can_complete(gas, cost): the index of a station to start from to complete the circle once (clockwise), or -1 if impossible.",
        hint: "If sum(gas) < sum(cost) return -1. Otherwise walk with tank = 0 and start = 0. Add gas[i] - cost[i]. If tank < 0, set start = i + 1 and tank = 0. Return start.",
        learned: "A greedy argument: if you cannot get from A to B, you cannot get there from any station between A and B either. One pass replaces trying every start.",
        quiz: { question: "The tank goes negative at station i. The new start is...", options: ["Station i + 1", "Station 0", "Station i - 1"], answer: 0 },
        starter: `def can_complete(gas, cost):
    return -1
`,
        check: `import random
f = ns["can_complete"]
def works(gas, cost, s):
    tank = 0
    n = len(gas)
    for k in range(n):
        i = (s + k) % n
        tank += gas[i] - cost[i]
        if tank < 0:
            return False
    return True
for gas, cost, want in [([1, 2, 3, 4, 5], [3, 4, 5, 1, 2], 3), ([2, 3, 4], [3, 4, 3], -1), ([5], [4], 0), ([5], [6], -1)]:
    got = f(list(gas), list(cost))
    assert got == want, f"can_complete({gas}, {cost}) should be {want}, not {got}."
random.seed(73)
for _ in range(100):
    n = random.randint(1, 8)
    gas = [random.randint(0, 6) for _ in range(n)]
    cost = [random.randint(0, 6) for _ in range(n)]
    got = f(list(gas), list(cost))
    possible = any(works(gas, cost, s) for s in range(n))
    if possible:
        assert isinstance(got, int) and 0 <= got < n and works(gas, cost, got), f"can_complete({gas}, {cost}) returned {got}, but a valid start exists and {got} is not one."
    else:
        assert got == -1, f"can_complete({gas}, {cost}) should be -1."`,
        solution: `def can_complete(gas, cost):
    if sum(gas) < sum(cost):
        return -1
    tank = 0
    start = 0
    for i in range(len(gas)):
        tank += gas[i] - cost[i]
        if tank < 0:
            start = i + 1
            tank = 0
    return start
`,
    },

    // ---------- 13: Intervals ----------
    {
        id: "merge-intervals",
        world: 13,
        icon: "🧱",
        title: "Merge intervals",
        story: "A calendar has busy periods like [1, 3] and [2, 6]. They overlap, so together they are [1, 6]. Sort by start time first, then each period either overlaps the last merged one (extend it) or starts a new one.",
        goal: "Write merge(intervals): merge all overlapping intervals (touching ends like [1, 4] and [4, 5] count as overlapping) and return the result sorted by start.",
        hint: "Sort by start. Put the first in the result. For each next [s, e]: if s <= result[-1][1], set result[-1][1] = max(result[-1][1], e). Otherwise append it.",
        learned: "Sorting makes overlapping intervals neighbours, so one pass is enough. Sorting dominates the cost: O(n log n). Do not forget to take the MAX of the ends.",
        quiz: { question: "Why sort the intervals by start first?", options: ["So overlapping ones sit next to each other", "To make them shorter", "To remove duplicates"], answer: 0 },
        starter: `def merge(intervals):
    return []
`,
        check: `import random
f = ns["merge"]
def ref(iv):
    iv = [list(x) for x in iv]
    changed = True
    while changed:
        changed = False
        for i in range(len(iv)):
            for j in range(i + 1, len(iv)):
                if iv[i][0] <= iv[j][1] and iv[j][0] <= iv[i][1]:
                    iv[i] = [min(iv[i][0], iv[j][0]), max(iv[i][1], iv[j][1])]
                    del iv[j]
                    changed = True
                    break
            if changed:
                break
    return sorted(iv)
for iv, want in [([[1, 3], [2, 6], [8, 10], [15, 18]], [[1, 6], [8, 10], [15, 18]]), ([[1, 4], [4, 5]], [[1, 5]]), ([[1, 4], [2, 3]], [[1, 4]]), ([], []), ([[5, 6], [1, 2]], [[1, 2], [5, 6]])]:
    got = [list(x) for x in f([list(x) for x in iv])]
    assert got == want, f"merge({iv}) should be {want}, not {got}."
random.seed(81)
for _ in range(80):
    iv = []
    for _ in range(random.randint(0, 7)):
        s = random.randint(0, 15)
        iv.append([s, s + random.randint(0, 5)])
    got = [list(x) for x in f([list(x) for x in iv])]
    assert got == ref(iv), f"merge({iv}) should be {ref(iv)}, not {got}."`,
        solution: `def merge(intervals):
    out = []
    for s, e in sorted(intervals):
        if out and s <= out[-1][1]:
            out[-1][1] = max(out[-1][1], e)
        else:
            out.append([s, e])
    return out
`,
    },
    {
        id: "meeting-rooms",
        world: 13,
        icon: "🏢",
        title: "How many meeting rooms?",
        story: "Meetings run from a start to an end (the end time is free for the next meeting). What is the smallest number of rooms so that no two meetings share a room? It is the largest number of meetings that run at the same moment. Sort the starts and the ends separately and sweep through time.",
        goal: "Write min_rooms(intervals): the fewest rooms needed. A meeting [1, 3] and one that starts at 3 can share a room.",
        hint: "starts = sorted(starts), ends = sorted(ends). For each start, if it is >= the earliest unfinished end, reuse that room (move the end pointer). Otherwise you need one more room.",
        learned: "A sweep line counts how many things are 'open' at each moment. Sorting starts and ends separately works because you only need the COUNT, not which meeting is which.",
        quiz: { question: "The answer equals...", options: ["The most meetings running at one moment", "The number of meetings", "The longest meeting"], answer: 0 },
        starter: `def min_rooms(intervals):
    return 0
`,
        check: `import random
f = ns["min_rooms"]
def ref(iv):
    return max((sum(1 for s, e in iv if s <= t < e) for t, _ in iv), default=0)
for iv, want in [([[0, 30], [5, 10], [15, 20]], 2), ([[7, 10], [2, 4]], 1), ([], 0), ([[1, 3], [3, 5]], 1), ([[1, 5], [2, 6], [3, 7]], 3)]:
    got = f([list(x) for x in iv])
    assert got == want, f"min_rooms({iv}) should be {want}, not {got}."
random.seed(82)
for _ in range(80):
    iv = []
    for _ in range(random.randint(0, 8)):
        s = random.randint(0, 15)
        iv.append([s, s + random.randint(1, 6)])
    assert f([list(x) for x in iv]) == ref(iv), f"min_rooms({iv}) should be {ref(iv)}."`,
        solution: `def min_rooms(intervals):
    starts = sorted(s for s, e in intervals)
    ends = sorted(e for s, e in intervals)
    rooms = 0
    j = 0
    for s in starts:
        if s >= ends[j]:
            j += 1
        else:
            rooms += 1
    return rooms
`,
    },
    {
        id: "non-overlapping",
        world: 13,
        icon: "🗓",
        title: "Fewest to remove",
        story: "You want a schedule with no overlapping meetings. What is the fewest meetings to cancel? Keep as MANY as you can. The greedy rule: always keep the meeting that ENDS earliest, since it leaves the most room for the others.",
        goal: "Write erase_overlap(intervals): the minimum number of intervals to remove so the rest do not overlap. Intervals that only touch ([1, 2] and [2, 3]) do not overlap.",
        hint: "Sort by END time. Keep the first. For each next interval: if its start >= the end of the last kept one, keep it. Otherwise it is removed (count it).",
        learned: "'Earliest finish first' is a classic greedy choice, and you can prove it never loses. Sorting by START instead gives wrong answers, which is why the sort key matters.",
        quiz: { question: "Which meeting should you keep first?", options: ["The one that ends earliest", "The one that starts earliest", "The longest one"], answer: 0 },
        starter: `def erase_overlap(intervals):
    return 0
`,
        check: `import random, itertools
f = ns["erase_overlap"]
def brute(iv):
    best = 0
    for mask in range(1 << len(iv)):
        chosen = sorted(iv[i] for i in range(len(iv)) if mask >> i & 1)
        if all(chosen[k][1] <= chosen[k + 1][0] for k in range(len(chosen) - 1)):
            best = max(best, len(chosen))
    return len(iv) - best
for iv, want in [([[1, 2], [2, 3], [3, 4], [1, 3]], 1), ([[1, 2], [1, 2], [1, 2]], 2), ([[1, 2], [2, 3]], 0), ([], 0), ([[1, 100], [11, 22], [1, 11], [2, 12]], 2)]:
    got = f([list(x) for x in iv])
    assert got == want, f"erase_overlap({iv}) should be {want}, not {got}."
random.seed(83)
for _ in range(100):
    iv = []
    for _ in range(random.randint(0, 8)):
        s = random.randint(0, 12)
        iv.append([s, s + random.randint(1, 6)])
    assert f([list(x) for x in iv]) == brute(iv), f"erase_overlap({iv}) should be {brute(iv)}."`,
        solution: `def erase_overlap(intervals):
    removed = 0
    last_end = None
    for s, e in sorted(intervals, key=lambda x: x[1]):
        if last_end is None or s >= last_end:
            last_end = e
        else:
            removed += 1
    return removed
`,
    },

    // ---------- 14: Math & bits ----------
    {
        id: "single-number",
        world: 14,
        icon: "1️⃣",
        title: "The single number",
        story: "Every number appears twice except one. Find it, using no extra memory. XOR (^) is the tool: a ^ a = 0 and a ^ 0 = a, so the pairs cancel and the lonely number is left.",
        goal: "Write single_number(nums): the number that appears once, when all the others appear exactly twice. Read the list only about once.",
        hint: "result = 0. For each x: result ^= x. Return result.",
        learned: "XOR is its own inverse and does not care about order. It is a favourite in bit-manipulation puzzles: O(n) time and O(1) memory, while a set would need O(n) memory.",
        quiz: { question: "What is 5 ^ 5?", options: ["0", "5", "10"], answer: 0 },
        starter: `def single_number(nums):
    return 0
`,
        check: `${READS}import random
f = ns["single_number"]
for a, want in [([2, 2, 1], 1), ([4, 1, 2, 1, 2], 4), ([7], 7), ([-3, 5, 5], -3), ([0, 9, 0], 9)]:
    got = f(list(a))
    assert got == want, f"single_number({a}) should be {want}, not {got}."
random.seed(91)
n = 3000
vals = list(range(1, n + 1)) * 2 + [4242424]
random.shuffle(vals)
big = Reads(vals, limit=3 * len(vals))
assert f(big) == 4242424, "The big list has one single number: 4242424."
assert "set(" not in src and "dict" not in src and "Counter" not in src and "{}" not in src, "Try it with no extra memory: use XOR (^)."`,
        solution: `def single_number(nums):
    result = 0
    for x in nums:
        result ^= x
    return result
`,
    },
    {
        id: "count-bits",
        world: 14,
        icon: "🔢",
        title: "Number of 1 bits",
        story: "In binary, 11 is 1011: three 1s. Count them. A neat trick: n & (n - 1) switches off the LOWEST 1 bit, so the number of times you can do it before reaching 0 is the number of 1s.",
        goal: "Write hamming_weight(n): how many 1s are in the binary form of the non-negative whole number n.",
        hint: "count = 0. While n: n &= n - 1, count += 1. Return count. (Or loop over n & 1 and n >>= 1.)",
        learned: "& (and), | (or), ^ (xor), >> and << work on the bits of a number. n & (n - 1) clears the lowest set bit, so the loop runs once per 1 bit, not once per bit.",
        quiz: { question: "What does n & (n - 1) do?", options: ["Switches off the lowest 1 bit", "Doubles n", "Counts the zeros"], answer: 0 },
        starter: `def hamming_weight(n):
    return 0
`,
        check: `import random
f = ns["hamming_weight"]
for n, want in [(0, 0), (1, 1), (11, 3), (128, 1), (2**31 - 1, 31), (255, 8), (2**64 - 1, 64)]:
    got = f(n)
    assert got == want, f"hamming_weight({n}) should be {want}, not {got}."
random.seed(92)
for _ in range(200):
    n = random.randint(0, 2**40)
    assert f(n) == bin(n).count("1"), f"hamming_weight({n}) should be {bin(n).count('1')}."`,
        solution: `def hamming_weight(n):
    count = 0
    while n:
        n &= n - 1
        count += 1
    return count
`,
    },
    {
        id: "missing-number",
        world: 14,
        icon: "❓",
        title: "The missing number",
        story: "A list holds n different numbers from 0 to n, so exactly one number is missing. You could use a set, but arithmetic does it with no memory: add up 0..n with a formula and subtract what you have.",
        goal: "Write missing_number(nums): the one number from 0..n that is missing from a list of n different numbers. Read the list only about once.",
        hint: "The sum of 0..n is n * (n + 1) // 2. Subtract sum(nums) from it.",
        learned: "Look for a formula before reaching for a data structure. The sum 0 + 1 + ... + n equals n(n+1)/2, so the missing number is the difference. XOR of all indexes and values works too.",
        quiz: { question: "What is 0 + 1 + 2 + ... + n?", options: ["n × (n + 1) / 2", "n × n", "n + 1"], answer: 0 },
        starter: `def missing_number(nums):
    return 0
`,
        check: `${READS}import random
f = ns["missing_number"]
for a, want in [([3, 0, 1], 2), ([0, 1], 2), ([9, 6, 4, 2, 3, 5, 7, 0, 1], 8), ([0], 1), ([1], 0), ([], 0)]:
    got = f(list(a))
    assert got == want, f"missing_number({a}) should be {want}, not {got}."
random.seed(93)
n = 3000
vals = [x for x in range(n + 1) if x != 1234]
random.shuffle(vals)
big = Reads(vals, limit=4 * n)
assert f(big) == 1234, "The number 1234 is missing."`,
        solution: `def missing_number(nums):
    n = len(nums)
    return n * (n + 1) // 2 - sum(nums)
`,
    },
    {
        id: "counting-bits",
        world: 14,
        icon: "🧮",
        title: "Counting bits for every number",
        story: "Now do it for EVERY number from 0 to n: the list of how many 1 bits each has. Calling the bit count for each is fine, but there is a pattern: the bits of i are the bits of i // 2 (shift right) plus its last bit.",
        goal: "Write count_bits(n): a list of length n + 1 where item i is the number of 1 bits in i.",
        hint: "result = [0] * (n + 1). For i from 1 to n: result[i] = result[i >> 1] + (i & 1).",
        learned: "Use answers you already computed: result[i] depends on a smaller index. That is dynamic programming on bits, giving O(n) overall with no extra counting loop.",
        quiz: { question: "How does i relate to i >> 1?", options: ["It is the same bits plus one last bit", "It is double", "It is unrelated"], answer: 0 },
        starter: `def count_bits(n):
    return []
`,
        check: `f = ns["count_bits"]
for n in [0, 1, 2, 5, 16, 100, 1000]:
    want = [bin(i).count("1") for i in range(n + 1)]
    got = list(f(n))
    assert got == want, f"count_bits({n}) should be {want[:12]}..., not {got[:12]}..."
assert len(f(200000)) == 200001, "Handle a big n quickly."`,
        solution: `def count_bits(n):
    result = [0] * (n + 1)
    for i in range(1, n + 1):
        result[i] = result[i >> 1] + (i & 1)
    return result
`,
    },
];
