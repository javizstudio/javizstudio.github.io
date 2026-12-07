// NeetCode Path, part 1: arrays & hashing, two pointers, sliding window, stack, binary search.
// Each mission has hidden Python tests (`check`) that see `ns`, `out` and `src`, and a `solution` for the tests.
// The problem ideas are the well-known interview classics. The statements here are written from scratch.

import { READS, type PyMission } from "../python-course/kit";

export const part1: PyMission[] = [
    // ---------- 0: Arrays & hashing ----------
    {
        id: "contains-duplicate",
        world: 0,
        icon: "👯",
        title: "Contains duplicate",
        story: "The easiest way in. You could compare every pair, but a set remembers what it has seen and answers \"have I seen this?\" in one step.",
        goal: "Write contains_duplicate(nums): return True if any number appears more than once, otherwise False. Read the list only about once.",
        hint: "seen = set(). For each x: if x is in seen, return True. Otherwise add it. After the loop, return False.",
        learned: "A set gives O(1) membership, so one pass is O(n). Comparing every pair is O(n²). This 'seen set' idea is behind a huge share of interview problems.",
        quiz: { question: "Checking whether x is in a set takes about...", options: ["1 step", "n steps", "n × n steps"], answer: 0 },
        starter: `def contains_duplicate(nums):
    return False
`,
        check: `${READS}f = ns["contains_duplicate"]
assert f([1, 2, 3, 1]) is True, "[1, 2, 3, 1] has a repeat, so return True."
assert f([1, 2, 3, 4]) is False, "[1, 2, 3, 4] has no repeat, so return False."
assert f([]) is False and f([7]) is False, "An empty list or one number has no repeat."
n = 3000
big = Reads(list(range(n)), limit=5 * n)
assert f(big) is False, "The big list has no repeat."`,
        solution: `def contains_duplicate(nums):
    seen = set()
    for x in nums:
        if x in seen:
            return True
        seen.add(x)
    return False
`,
    },
    {
        id: "valid-anagram",
        world: 0,
        icon: "🔤",
        title: "Valid anagram",
        story: "Two words are anagrams when they use exactly the same letters the same number of times: listen and silent. Counting letters is the key.",
        goal: "Write is_anagram(s, t): True when t is a rearrangement of the letters of s.",
        hint: "Count the letters of each word (a dict, or collections.Counter) and compare the counts.",
        learned: "Counting with a dict (a frequency map) is the second most common hash map trick. Sorting both words also works, but it costs O(n log n) instead of O(n).",
        quiz: { question: "What does a frequency map store?", options: ["How many times each item appears", "The position of each item", "The sorted items"], answer: 0 },
        starter: `def is_anagram(s, t):
    return False
`,
        check: `f = ns["is_anagram"]
for s, t, want in [("anagram", "nagaram", True), ("rat", "car", False), ("a", "ab", False), ("", "", True), ("aab", "abb", False), ("listen", "silent", True), ("aa", "a", False)]:
    assert f(s, t) is want, f"is_anagram({s!r}, {t!r}) should be {want}."`,
        solution: `from collections import Counter


def is_anagram(s, t):
    return Counter(s) == Counter(t)
`,
    },
    {
        id: "two-sum",
        world: 0,
        icon: "➕",
        title: "Two sum",
        story: "The most famous interview question. Find two numbers that add up to a target. For each number, ask: have I already seen the one that completes it?",
        goal: "Write two_sum(nums, target): return (i, j) with i < j and nums[i] + nums[j] == target, or None if there is no such pair. Read the list only about once.",
        hint: "seen = {} (value → position). For i, x in enumerate(nums): if target - x is in seen, return (seen[target - x], i). Otherwise seen[x] = i.",
        learned: "A dict lets you look up the partner in 1 step instead of searching for it, so O(n²) becomes O(n).",
        quiz: { question: "Trying every pair of n numbers takes about...", options: ["n × n steps", "n steps", "log n steps"], answer: 0 },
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
valid([-3, 4, 3, 90], 0)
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
        id: "group-anagrams",
        world: 0,
        icon: "🗂",
        title: "Group the anagrams",
        story: "Given many words, put the anagrams together: eat, tea and ate go in one group. Words in a group share something. What could be the dict key?",
        goal: "Write group_anagrams(words): return a list of groups (lists) of words that are anagrams of each other. The order of groups and of words inside does not matter.",
        hint: "Two anagrams give the same result when you sort their letters: tuple(sorted(word)). Use it as the dict key, and append the word to a list.",
        learned: "A good key makes equal things collide on purpose. The sorted letters are a 'signature' of the word. Keys must be hashable, so use a tuple or a string, not a list.",
        quiz: { question: "Why can a tuple be a dict key but a list cannot?", options: ["A tuple cannot change, so it can be hashed", "A tuple is shorter", "A list is slower"], answer: 0 },
        starter: `def group_anagrams(words):
    return []
`,
        check: `f = ns["group_anagrams"]
got = sorted(sorted(g) for g in f(["eat", "tea", "tan", "ate", "nat", "bat"]))
assert got == [["ate", "eat", "tea"], ["bat"], ["nat", "tan"]], f"Wrong groups: {got}"
assert f([""]) == [[""]], "One empty word is one group with that word."
assert f([]) == [], "No words, no groups."
got = sorted(sorted(g) for g in f(["a", "a", "b"]))
assert got == [["a", "a"], ["b"]], "Repeated words stay in the group."`,
        solution: `def group_anagrams(words):
    groups = {}
    for w in words:
        groups.setdefault(tuple(sorted(w)), []).append(w)
    return list(groups.values())
`,
    },
    {
        id: "top-k-frequent",
        world: 0,
        icon: "🏅",
        title: "Top k frequent",
        story: "Which words are the most popular? Count first, then pick the k biggest counts.",
        goal: "Write top_k_frequent(nums, k): return a list of the k most frequent numbers, in any order. The tests only use inputs where the answer is clear.",
        hint: "Counter(nums).most_common(k) gives (number, count) pairs. Keep the numbers.",
        learned: "Count with a dict, then select. Sorting the counts costs O(n log n). A heap of size k costs O(n log k), and a bucket sort by count gets O(n).",
        quiz: { question: "To find the k largest counts you need to...", options: ["Count first, then select", "Sort the original numbers only", "Guess"], answer: 0 },
        starter: `def top_k_frequent(nums, k):
    return []
`,
        check: `f = ns["top_k_frequent"]
for nums, k, want in [([1, 1, 1, 2, 2, 3], 2, [1, 2]), ([1], 1, [1]), ([4, 4, 4, 5, 5, 6, 7, 7, 7, 7], 2, [4, 7]), ([-1, -1, 2], 1, [-1]), ([5, 3, 3, 5, 5, 9, 9, 9, 9], 3, [3, 5, 9])]:
    got = f(nums, k)
    assert sorted(got) == want, f"top_k_frequent({nums}, {k}) should give {want} (any order), not {got}."`,
        solution: `from collections import Counter


def top_k_frequent(nums, k):
    return [x for x, _ in Counter(nums).most_common(k)]
`,
    },
    {
        id: "product-except-self",
        world: 0,
        icon: "✖️",
        title: "Product of the others",
        story: "For each position, multiply all the other numbers. Dividing the total by the number breaks when there is a zero, and a loop inside a loop is slow. Think of what is to the LEFT and what is to the RIGHT.",
        goal: "Write product_except_self(nums): result[i] is the product of every number except nums[i]. Do not use division. Read the list only a few times.",
        hint: "First pass left to right: result[i] = product of everything before i. Second pass right to left: multiply result[i] by the product of everything after i.",
        learned: "Prefix and suffix products turn a loop inside a loop into two passes. 'What is before me, what is after me' is a very common pattern.",
        quiz: { question: "Why is dividing the total by nums[i] a bad idea?", options: ["It breaks when a number is zero", "Division is not allowed in Python", "It is always slower"], answer: 0 },
        starter: `def product_except_self(nums):
    return []
`,
        check: `${READS}f = ns["product_except_self"]
for nums, want in [([1, 2, 3, 4], [24, 12, 8, 6]), ([-1, 1, 0, -3, 3], [0, 0, 9, 0, 0]), ([0, 0], [0, 0]), ([5], [1]), ([2, 3], [3, 2])]:
    got = f(list(nums))
    assert list(got) == want, f"product_except_self({nums}) should be {want}, not {got}."
n = 2000
big = Reads([1] * (n - 1) + [2], limit=6 * n)
got = f(big)
assert list(got) == [2] * (n - 1) + [1], "The big list gives 2 everywhere except the last place."`,
        solution: `def product_except_self(nums):
    n = len(nums)
    result = [1] * n
    left = 1
    for i in range(n):
        result[i] = left
        left *= nums[i]
    right = 1
    for i in range(n - 1, -1, -1):
        result[i] *= right
        right *= nums[i]
    return result
`,
    },
    {
        id: "longest-consecutive",
        world: 0,
        icon: "🪜",
        title: "Longest run of consecutive numbers",
        story: "In [100, 4, 200, 1, 3, 2] the numbers 1, 2, 3, 4 form a run of length 4. The list is not sorted and you should not need to sort it. Which numbers START a run?",
        goal: "Write longest_consecutive(nums): the length of the longest run of consecutive integers (like 5, 6, 7). Order in the list does not matter. Duplicates count once.",
        hint: "Put the numbers in a set. A number x starts a run if x - 1 is NOT in the set. From each start, count up while x + 1 is in the set.",
        learned: "A set makes 'is the next number here?' O(1). Only starting from run starts means every number is visited about once: O(n) overall.",
        quiz: { question: "Which numbers should start counting a run?", options: ["Those whose x - 1 is missing", "Every number", "Only the biggest"], answer: 0 },
        starter: `def longest_consecutive(nums):
    return 0
`,
        check: `${READS}import random
f = ns["longest_consecutive"]
for nums, want in [([100, 4, 200, 1, 3, 2], 4), ([0, 3, 7, 2, 5, 8, 4, 6, 0, 1], 9), ([], 0), ([1, 1, 1], 1), ([-2, -1, 0, 10], 3), ([9], 1)]:
    got = f(list(nums))
    assert got == want, f"longest_consecutive({nums}) should be {want}, not {got}."
random.seed(3)
n = 30000
vals = list(range(n))
random.shuffle(vals)
big = Reads(vals, limit=6 * n)
assert f(big) == n, "The big list holds 0..29999 in a shuffled order, so the run is 30000 long."`,
        solution: `def longest_consecutive(nums):
    s = set(nums)
    best = 0
    for x in s:
        if x - 1 not in s:
            y = x
            while y + 1 in s:
                y += 1
            best = max(best, y - x + 1)
    return best
`,
    },

    // ---------- 1: Two pointers ----------
    {
        id: "valid-palindrome",
        world: 1,
        icon: "🪞",
        title: "Valid palindrome",
        story: "A palindrome reads the same backwards, like 'racecar'. In a sentence we ignore spaces, punctuation and capital letters. Two pointers walk in from both ends.",
        goal: "Write is_palindrome(s): True if s reads the same forwards and backwards, looking only at letters and digits and ignoring case.",
        hint: "Keep a left and a right index. Skip anything that is not s[i].isalnum(). Compare the lowercase letters. Move both inwards.",
        learned: "Two pointers moving towards each other solve many problems on sorted data or symmetric data, in O(n) time and O(1) extra space.",
        quiz: { question: "How many passes do two pointers from both ends need?", options: ["One pass in total", "Two passes per letter", "n passes"], answer: 0 },
        starter: `def is_palindrome(s):
    return False
`,
        check: `f = ns["is_palindrome"]
for s, want in [("A man, a plan, a canal: Panama", True), ("race a car", False), (" ", True), ("0P", False), (".,", True), ("abba", True), ("ab", False), ("No 'x' in Nixon", True)]:
    assert f(s) is want, f"is_palindrome({s!r}) should be {want}."`,
        solution: `def is_palindrome(s):
    i, j = 0, len(s) - 1
    while i < j:
        if not s[i].isalnum():
            i += 1
        elif not s[j].isalnum():
            j -= 1
        else:
            if s[i].lower() != s[j].lower():
                return False
            i += 1
            j -= 1
    return True
`,
    },
    {
        id: "two-sum-sorted",
        world: 1,
        icon: "↔️",
        title: "Two sum in a sorted list",
        story: "The list is already sorted, which gives you a better tool than a dict. Put one pointer at each end. If the sum is too small, move the left one up. If too big, move the right one down.",
        goal: "Write two_sum_sorted(numbers, target) for a sorted list: return (i, j) with i < j and numbers[i] + numbers[j] == target, or None.",
        hint: "i = 0, j = len - 1. While i < j: total = numbers[i] + numbers[j]. If equal, return. If total < target, i += 1. Else j -= 1.",
        learned: "On sorted data, two pointers find a pair in O(n) time with no extra memory. Each step throws away one candidate for good.",
        quiz: { question: "The sum of the two pointers is too big. What moves?", options: ["The right pointer moves down", "The left pointer moves up", "Both stay"], answer: 0 },
        starter: `def two_sum_sorted(numbers, target):
    return None
`,
        check: `${READS}f = ns["two_sum_sorted"]
for nums, target, want in [([2, 7, 11, 15], 9, (0, 1)), ([2, 3, 4], 6, (0, 2)), ([-1, 0], -1, (0, 1)), ([1, 2, 3, 4, 4, 9], 8, (3, 4))]:
    got = f(list(nums), target)
    assert got is not None and tuple(got) == want, f"two_sum_sorted({nums}, {target}) should be {want}, not {got}."
assert f([1, 2, 3], 100) is None, "No pair adds up, so return None."
n = 3000
big = Reads(list(range(n)), limit=15 * n)
got = f(big, 2 * n - 3)
assert got is not None and tuple(got) == (n - 2, n - 1), "The big sorted list should give its last two positions."`,
        solution: `def two_sum_sorted(numbers, target):
    i, j = 0, len(numbers) - 1
    while i < j:
        total = numbers[i] + numbers[j]
        if total == target:
            return (i, j)
        if total < target:
            i += 1
        else:
            j -= 1
    return None
`,
    },
    {
        id: "three-sum",
        world: 1,
        icon: "3️⃣",
        title: "Three sum",
        story: "Find all different triples that add up to zero. Sort the list, fix the first number, then solve a two-sum with two pointers on the rest. Be careful not to report the same triple twice.",
        goal: "Write three_sum(nums): return a list of all unique triples [a, b, c] with a + b + c == 0. A triple is the same as another if it has the same numbers, in any order.",
        hint: "Sort. For each i (skip a value equal to the previous one), set l = i + 1, r = len - 1 and move them like two_sum_sorted. After finding a triple, skip repeated values on both sides.",
        learned: "Sorting + a fixed element + two pointers turns O(n³) into O(n²). Sorting also makes duplicates sit next to each other, so they are easy to skip.",
        quiz: { question: "How does sorting help find unique triples?", options: ["Equal values sit next to each other, so you can skip them", "It makes the list shorter", "It removes the zeros"], answer: 0 },
        starter: `def three_sum(nums):
    return []
`,
        check: `import random, itertools
f = ns["three_sum"]
def norm(r):
    return sorted(tuple(sorted(t)) for t in r)
for nums, want in [([-1, 0, 1, 2, -1, -4], [(-1, -1, 2), (-1, 0, 1)]), ([0, 1, 1], []), ([0, 0, 0], [(0, 0, 0)]), ([0, 0, 0, 0], [(0, 0, 0)]), ([], [])]:
    got = f(list(nums))
    assert norm(got) == want, f"three_sum({nums}) should give {want}, not {norm(got)}. (Each triple once.)"
random.seed(5)
for _ in range(60):
    nums = [random.randint(-5, 5) for _ in range(random.randint(0, 12))]
    want = sorted(set(tuple(sorted(t)) for t in itertools.combinations(nums, 3) if sum(t) == 0))
    got = norm(f(list(nums)))
    assert got == want, f"three_sum({nums}) should give {want}, not {got}."`,
        solution: `def three_sum(nums):
    nums = sorted(nums)
    out = []
    for i in range(len(nums) - 2):
        if i > 0 and nums[i] == nums[i - 1]:
            continue
        l, r = i + 1, len(nums) - 1
        while l < r:
            s = nums[i] + nums[l] + nums[r]
            if s < 0:
                l += 1
            elif s > 0:
                r -= 1
            else:
                out.append([nums[i], nums[l], nums[r]])
                l += 1
                while l < r and nums[l] == nums[l - 1]:
                    l += 1
    return out
`,
    },
    {
        id: "container-water",
        world: 1,
        icon: "🪣",
        title: "Container with most water",
        story: "Vertical lines stand on a flat floor. Pick two lines as the walls of a bucket: the water area is the distance between them times the SHORTER wall. Which pair holds the most?",
        goal: "Write max_water(heights): the largest area of water two lines can hold. Read the list only about once.",
        hint: "Start with the widest bucket (both ends). Then move the pointer at the SHORTER wall inwards, because moving the taller one can never help.",
        learned: "The shorter wall limits the area. Moving the taller wall only makes it narrower, so the shorter one is the only useful move. That greedy argument gives O(n).",
        quiz: { question: "Which pointer do you move?", options: ["The one at the shorter wall", "The one at the taller wall", "Always the left one"], answer: 0 },
        starter: `def max_water(heights):
    return 0
`,
        check: `${READS}import random
f = ns["max_water"]
def brute(h):
    return max((min(h[i], h[j]) * (j - i) for i in range(len(h)) for j in range(i + 1, len(h))), default=0)
for h, want in [([1, 8, 6, 2, 5, 4, 8, 3, 7], 49), ([1, 1], 1), ([4, 3, 2, 1, 4], 16), ([1, 2, 1], 2), ([5], 0), ([], 0)]:
    got = f(list(h))
    assert got == want, f"max_water({h}) should be {want}, not {got}."
random.seed(9)
for _ in range(40):
    h = [random.randint(0, 20) for _ in range(random.randint(0, 15))]
    assert f(list(h)) == brute(h), f"max_water({h}) should be {brute(h)}."
n = 3000
big = Reads([random.randint(1, 1000) for _ in range(n)], limit=10 * n)
f(big)`,
        solution: `def max_water(heights):
    i, j = 0, len(heights) - 1
    best = 0
    while i < j:
        best = max(best, min(heights[i], heights[j]) * (j - i))
        if heights[i] < heights[j]:
            i += 1
        else:
            j -= 1
    return best
`,
    },

    // ---------- 2: Sliding window ----------
    {
        id: "buy-sell-stock",
        world: 2,
        icon: "📈",
        title: "Best time to buy and sell",
        story: "You get the price of a stock each day. Buy on one day and sell on a LATER day. What is the biggest profit? Walk through the days and remember the cheapest price so far.",
        goal: "Write max_profit(prices): the biggest profit from one buy then one later sell, or 0 if every trade loses money. Read the list only about once.",
        hint: "Keep lowest = the smallest price seen so far. For each price, profit = price - lowest. Keep the best profit.",
        learned: "You do not need to try every pair. Track the best 'buy' seen so far while you walk, and the answer for each day is one subtraction. O(n) time, O(1) memory.",
        quiz: { question: "What do you remember while walking through the days?", options: ["The lowest price so far", "The highest price so far", "Every price"], answer: 0 },
        starter: `def max_profit(prices):
    return 0
`,
        check: `${READS}import random
f = ns["max_profit"]
def brute(p):
    return max([0] + [p[j] - p[i] for i in range(len(p)) for j in range(i + 1, len(p))])
for p, want in [([7, 1, 5, 3, 6, 4], 5), ([7, 6, 4, 3, 1], 0), ([], 0), ([2, 4, 1], 2), ([3], 0)]:
    got = f(list(p))
    assert got == want, f"max_profit({p}) should be {want}, not {got}."
random.seed(2)
for _ in range(40):
    p = [random.randint(1, 30) for _ in range(random.randint(0, 12))]
    assert f(list(p)) == brute(p), f"max_profit({p}) should be {brute(p)}."
n = 3000
big = Reads([random.randint(1, 1000) for _ in range(n)], limit=5 * n)
f(big)`,
        solution: `def max_profit(prices):
    lowest = None
    best = 0
    for p in prices:
        if lowest is None or p < lowest:
            lowest = p
        best = max(best, p - lowest)
    return best
`,
    },
    {
        id: "longest-unique-substring",
        world: 2,
        icon: "🔠",
        title: "Longest substring without repeats",
        story: "A window slides over the text. It grows to the right, and when a letter repeats, the left side moves forward until the repeat is gone. The window always holds only different letters.",
        goal: "Write longest_unique(s): the length of the longest part of s (a substring: letters next to each other) with no repeated letter.",
        hint: "Keep last = {} (letter → last position) and left = 0. For each right, if s[right] is in last and last[...] >= left, set left = last[...] + 1. Update the best length right - left + 1.",
        learned: "A sliding window never moves left backwards, so each letter is handled about twice: O(n). The window is valid at every step, you only have to repair it when it breaks.",
        quiz: { question: "A letter repeats inside the window. What do you do?", options: ["Move the left edge past the earlier copy", "Restart from the beginning", "Remove the new letter"], answer: 0 },
        starter: `def longest_unique(s):
    return 0
`,
        check: `import random
f = ns["longest_unique"]
def brute(s):
    best = 0
    for i in range(len(s)):
        for j in range(i, len(s)):
            if len(set(s[i:j + 1])) == j - i + 1:
                best = max(best, j - i + 1)
    return best
for s, want in [("abcabcbb", 3), ("bbbbb", 1), ("pwwkew", 3), ("", 0), ("dvdf", 3), ("abba", 2), ("tmmzuxt", 5)]:
    got = f(s)
    assert got == want, f"longest_unique({s!r}) should be {want}, not {got}."
random.seed(4)
for _ in range(60):
    s = "".join(random.choice("abcd") for _ in range(random.randint(0, 14)))
    assert f(s) == brute(s), f"longest_unique({s!r}) should be {brute(s)}."`,
        solution: `def longest_unique(s):
    last = {}
    left = 0
    best = 0
    for right, ch in enumerate(s):
        if ch in last and last[ch] >= left:
            left = last[ch] + 1
        last[ch] = right
        best = max(best, right - left + 1)
    return best
`,
    },
    {
        id: "repeating-replacement",
        world: 2,
        icon: "🔁",
        title: "Longest run after k changes",
        story: "You may change at most k letters in a string. After the changes, how long can a run of one single repeated letter be? A window works when (its length - the count of its most common letter) is at most k.",
        goal: "Write longest_after_replace(s, k): the length of the longest substring that can become all one letter by changing at most k letters.",
        hint: "Slide a window. Keep counts of letters in it. If window length - max count > k, move the left edge (and reduce its count). The best answer is the largest window seen.",
        learned: "The cost of a window is (length - most common letter count). A window is fine while that cost is at most k. You can even keep a stale 'max count', because only a bigger one can raise the answer.",
        quiz: { question: "How many changes does a window need?", options: ["Its length minus its most common letter's count", "Its length", "The number of different letters"], answer: 0 },
        starter: `def longest_after_replace(s, k):
    return 0
`,
        check: `import random
from collections import Counter
f = ns["longest_after_replace"]
def brute(s, k):
    best = 0
    for i in range(len(s)):
        for j in range(i, len(s)):
            w = s[i:j + 1]
            if len(w) - max(Counter(w).values()) <= k:
                best = max(best, len(w))
    return best
for s, k, want in [("ABAB", 2, 4), ("AABABBA", 1, 4), ("AAAA", 0, 4), ("", 3, 0), ("ABC", 0, 1)]:
    got = f(s, k)
    assert got == want, f"longest_after_replace({s!r}, {k}) should be {want}, not {got}."
random.seed(6)
for _ in range(60):
    s = "".join(random.choice("ABC") for _ in range(random.randint(0, 14)))
    k = random.randint(0, 3)
    assert f(s, k) == brute(s, k), f"longest_after_replace({s!r}, {k}) should be {brute(s, k)}."`,
        solution: `def longest_after_replace(s, k):
    counts = {}
    left = 0
    best = 0
    top = 0
    for right, ch in enumerate(s):
        counts[ch] = counts.get(ch, 0) + 1
        top = max(top, counts[ch])
        while (right - left + 1) - top > k:
            counts[s[left]] -= 1
            left += 1
        best = max(best, right - left + 1)
    return best
`,
    },

    // ---------- 3: Stack ----------
    {
        id: "valid-parentheses",
        world: 3,
        icon: "🧩",
        title: "Valid parentheses",
        story: "Brackets must close in the right order: ([]) is fine, ([)] is not. The last bracket opened must be the first one closed, which is exactly how a stack works.",
        goal: "Write is_valid(s) for a string of ( ) [ ] { }: True when every bracket is closed by the right kind, in the right order.",
        hint: "Push each opening bracket. For a closing bracket, the stack must not be empty and its top must be the matching opening one: pop it. At the end the stack must be empty.",
        learned: "A stack remembers 'what is still open' with the newest on top. Anything nested, like brackets, tags or function calls, is a stack problem.",
        quiz: { question: "Which bracket must be closed first?", options: ["The one opened last", "The one opened first", "Any of them"], answer: 0 },
        starter: `def is_valid(s):
    return False
`,
        check: `f = ns["is_valid"]
for s, want in [("()", True), ("()[]{}", True), ("(]", False), ("([)]", False), ("{[]}", True), ("(", False), (")", False), ("", True), ("((()))", True), ("(()", False)]:
    assert f(s) is want, f"is_valid({s!r}) should be {want}."`,
        solution: `def is_valid(s):
    pairs = {")": "(", "]": "[", "}": "{"}
    stack = []
    for ch in s:
        if ch in pairs:
            if not stack or stack.pop() != pairs[ch]:
                return False
        else:
            stack.append(ch)
    return not stack
`,
    },
    {
        id: "daily-temperatures",
        world: 3,
        icon: "🌡",
        title: "Daily temperatures",
        story: "For each day, how many days until a WARMER day? Keep a stack of days that are still waiting for a warmer one. When a warm day arrives, it answers all the colder days on top of the stack.",
        goal: "Write daily_temperatures(temps): result[i] is the number of days after day i until a warmer temperature, or 0 if there is none. Read the list only a few times.",
        hint: "Keep a stack of indexes with falling temperatures. For each day i: while the stack is not empty and temps[stack[-1]] < temps[i], pop j and set result[i - j]... that is, result[j] = i - j. Then push i.",
        learned: "A monotonic stack keeps items in sorted order and pops the ones that are answered. Every index is pushed and popped once, so it is O(n).",
        quiz: { question: "When a warmer day arrives, what happens to the stack?", options: ["Colder days on top are popped and answered", "It is cleared", "The new day is ignored"], answer: 0 },
        starter: `def daily_temperatures(temps):
    return []
`,
        check: `${READS}import random
f = ns["daily_temperatures"]
def brute(t):
    out = []
    for i in range(len(t)):
        d = 0
        for j in range(i + 1, len(t)):
            if t[j] > t[i]:
                d = j - i
                break
        out.append(d)
    return out
for t, want in [([73, 74, 75, 71, 69, 72, 76, 73], [1, 1, 4, 2, 1, 1, 0, 0]), ([30, 40, 50, 60], [1, 1, 1, 0]), ([30, 60, 90], [1, 1, 0]), ([], []), ([50], [0])]:
    got = f(list(t))
    assert list(got) == want, f"daily_temperatures({t}) should be {want}, not {list(got)}."
random.seed(8)
for _ in range(40):
    t = [random.randint(30, 40) for _ in range(random.randint(0, 14))]
    assert list(f(list(t))) == brute(t), f"daily_temperatures({t}) should be {brute(t)}."
n = 3000
big = Reads(list(range(n, 0, -1)), limit=6 * n)
assert list(f(big)) == [0] * n, "A list that only gets colder has no warmer day."`,
        solution: `def daily_temperatures(temps):
    result = [0] * len(temps)
    stack = []
    for i, t in enumerate(temps):
        while stack and temps[stack[-1]] < t:
            j = stack.pop()
            result[j] = i - j
        stack.append(i)
    return result
`,
    },
    {
        id: "min-stack",
        world: 3,
        icon: "📉",
        title: "A stack that knows its minimum",
        story: "Design a stack with push, pop, top and get_min, where get_min answers in O(1): instantly, however many items there are. The trick: next to each item, remember what the minimum was at that moment.",
        goal: "Write class MinStack with push(x), pop(), top(), get_min(). All must be O(1).",
        hint: "Keep a second list, or store pairs (value, minimum so far). When you push x, the new minimum is min(x, previous minimum).",
        learned: "You can trade a little memory for speed: store extra information with each item so a question that looks slow becomes a lookup.",
        quiz: { question: "How can get_min be O(1)?", options: ["Store the minimum-so-far with every item", "Search the stack each time", "Sort the stack"], answer: 0 },
        starter: `class MinStack:
    def __init__(self):
        pass

    def push(self, x):
        pass

    def pop(self):
        pass

    def top(self):
        pass

    def get_min(self):
        pass
`,
        check: `import random
S = ns["MinStack"]
s = S()
s.push(-2); s.push(0); s.push(-3)
assert s.get_min() == -3, "After pushing -2, 0, -3 the minimum is -3."
s.pop()
assert s.top() == 0 and s.get_min() == -2, "After popping -3, the top is 0 and the minimum is back to -2."
s = S()
random.seed(1)
ref = []
for _ in range(500):
    if ref and random.random() < 0.4:
        s.pop(); ref.pop()
    else:
        x = random.randint(-20, 20)
        s.push(x); ref.append(x)
    if ref:
        assert s.top() == ref[-1] and s.get_min() == min(ref), f"Stack {ref}: top should be {ref[-1]} and minimum {min(ref)}."
s = S()
for i in range(100000):
    s.push(i)
total = 0
for _ in range(100000):
    total += s.get_min()
assert total == 0, "get_min is too slow: it should not look at every item."`,
        solution: `class MinStack:
    def __init__(self):
        self.items = []

    def push(self, x):
        low = x if not self.items else min(x, self.items[-1][1])
        self.items.append((x, low))

    def pop(self):
        return self.items.pop()[0]

    def top(self):
        return self.items[-1][0]

    def get_min(self):
        return self.items[-1][1]
`,
    },
    {
        id: "eval-rpn",
        world: 3,
        icon: "🧮",
        title: "Reverse Polish notation",
        story: "In this notation the operator comes AFTER its numbers: 2 1 + means 2 + 1. A calculator needs only a stack: push numbers, and on an operator pop two, calculate, and push the result.",
        goal: "Write eval_rpn(tokens): tokens is a list of strings, numbers or one of + - * /. Return the result as an int. Division rounds towards zero (7 / -2 is -3, not -4).",
        hint: "For an operator: b = stack.pop(), then a = stack.pop() (the order matters for - and /). Push a + b, a - b, a * b or int(a / b).",
        learned: "Stacks evaluate expressions without brackets or rules about which operator goes first. int(a / b) truncates towards zero, while a // b rounds down, which differs for negatives.",
        quiz: { question: "For '-', which number is popped first?", options: ["The right number b", "The left number a", "It does not matter"], answer: 0 },
        starter: `def eval_rpn(tokens):
    return 0
`,
        check: `f = ns["eval_rpn"]
for tokens, want in [(["2", "1", "+", "3", "*"], 9), (["4", "13", "5", "/", "+"], 6), (["10", "6", "9", "3", "+", "-11", "*", "/", "*", "17", "+", "5", "+"], 22), (["7", "-2", "/"], -3), (["-7", "2", "/"], -3), (["3", "4", "-"], -1), (["5"], 5)]:
    got = f(list(tokens))
    assert got == want and isinstance(got, int), f"eval_rpn({tokens}) should be {want}, not {got!r}."`,
        solution: `def eval_rpn(tokens):
    stack = []
    for t in tokens:
        if t in ("+", "-", "*", "/"):
            b = stack.pop()
            a = stack.pop()
            if t == "+":
                stack.append(a + b)
            elif t == "-":
                stack.append(a - b)
            elif t == "*":
                stack.append(a * b)
            else:
                stack.append(int(a / b))
        else:
            stack.append(int(t))
    return stack[0]
`,
    },

    // ---------- 4: Binary search ----------
    {
        id: "binary-search",
        world: 4,
        icon: "🎯",
        title: "Binary search",
        story: "Looking up a name in a phone book, you open the middle and decide which half to keep. Every step halves the problem: a list of a million needs only 20 steps. This needs the list to be SORTED.",
        goal: "Write search(nums, target) for a sorted list: return the index of target, or -1. Look at only a handful of items, even in a huge list.",
        hint: "lo = 0, hi = len - 1. While lo <= hi: mid = (lo + hi) // 2. If nums[mid] is the target, return mid. If it is smaller than the target, lo = mid + 1. Otherwise hi = mid - 1.",
        learned: "Binary search is O(log n). The invariant: if the target exists, it is inside lo..hi. Each step keeps that true and shrinks the range. Off-by-one errors (+1, -1, <=) are the classic bugs.",
        quiz: { question: "About how many steps for a sorted list of 1,000,000?", options: ["20", "1,000", "500,000"], answer: 0 },
        starter: `def search(nums, target):
    return -1
`,
        check: `${READS}f = ns["search"]
for nums, t, want in [([-1, 0, 3, 5, 9, 12], 9, 4), ([-1, 0, 3, 5, 9, 12], 2, -1), ([5], 5, 0), ([5], 4, -1), ([], 1, -1), ([1, 3], 3, 1), ([1, 3], 1, 0)]:
    got = f(list(nums), t)
    assert got == want, f"search({nums}, {t}) should be {want}, not {got}."
big = Reads(list(range(0, 200000, 2)), limit=60)
assert f(big, 123456) == 61728, "123456 sits at position 61728 of the even numbers."
big = Reads(list(range(0, 200000, 2)), limit=60)
assert f(big, 7) == -1, "7 is odd, so it is not in the list."`,
        solution: `def search(nums, target):
    lo, hi = 0, len(nums) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if nums[mid] == target:
            return mid
        if nums[mid] < target:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1
`,
    },
    {
        id: "search-rotated",
        world: 4,
        icon: "🔄",
        title: "Search in a rotated list",
        story: "A sorted list was cut and its ends swapped: [4, 5, 6, 7, 0, 1, 2]. It is no longer sorted, but at every step ONE half is still sorted. Check which half, then decide if the target is inside it.",
        goal: "Write search_rotated(nums, target): the index of target in a rotated sorted list of different numbers, or -1. Still O(log n).",
        hint: "Compute mid. If nums[lo] <= nums[mid], the left half is sorted: if nums[lo] <= target < nums[mid] go left, else right. Otherwise the right half is sorted: do the same check there.",
        learned: "Binary search works whenever you can throw away half of the range with a test. Here the test is 'which half is sorted, and could the target be in it?'.",
        quiz: { question: "In a rotated sorted list, at each step...", options: ["At least one half is sorted", "Both halves are unsorted", "Neither half is sorted"], answer: 0 },
        starter: `def search_rotated(nums, target):
    return -1
`,
        check: `${READS}import random
f = ns["search_rotated"]
for nums, t, want in [([4, 5, 6, 7, 0, 1, 2], 0, 4), ([4, 5, 6, 7, 0, 1, 2], 3, -1), ([1], 0, -1), ([1], 1, 0), ([3, 1], 1, 1), ([5, 1, 3], 5, 0)]:
    got = f(list(nums), t)
    assert got == want, f"search_rotated({nums}, {t}) should be {want}, not {got}."
random.seed(12)
for _ in range(80):
    n = random.randint(1, 12)
    base = sorted(random.sample(range(40), n))
    k = random.randint(0, n - 1)
    nums = base[k:] + base[:k]
    t = random.randint(0, 40)
    want = nums.index(t) if t in nums else -1
    assert f(list(nums), t) == want, f"search_rotated({nums}, {t}) should be {want}."
base = list(range(0, 200000, 2))
big = Reads(base[70000:] + base[:70000], limit=120)
assert f(big, base[1234]) == 100000 - 70000 + 1234, "Found the wrong position in the big list."`,
        solution: `def search_rotated(nums, target):
    lo, hi = 0, len(nums) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if nums[mid] == target:
            return mid
        if nums[lo] <= nums[mid]:
            if nums[lo] <= target < nums[mid]:
                hi = mid - 1
            else:
                lo = mid + 1
        else:
            if nums[mid] < target <= nums[hi]:
                lo = mid + 1
            else:
                hi = mid - 1
    return -1
`,
    },
    {
        id: "find-min-rotated",
        world: 4,
        icon: "🔎",
        title: "Smallest in a rotated list",
        story: "Where did the rotation happen? The smallest number sits right after the 'cliff'. Compare the middle to the LAST number to learn which side the minimum is on.",
        goal: "Write find_min(nums): the smallest number in a rotated sorted list of different numbers. O(log n).",
        hint: "While lo < hi: mid = (lo + hi) // 2. If nums[mid] > nums[hi], the minimum is to the right: lo = mid + 1. Otherwise hi = mid. Return nums[lo].",
        learned: "Binary search can find a position, not only a value: the point where a yes/no question changes. Here: 'is this number bigger than the last one?'.",
        quiz: { question: "nums[mid] > nums[hi]. Where is the minimum?", options: ["Right of mid", "Left of mid", "At mid"], answer: 0 },
        starter: `def find_min(nums):
    return None
`,
        check: `${READS}import random
f = ns["find_min"]
for nums, want in [([3, 4, 5, 1, 2], 1), ([4, 5, 6, 7, 0, 1, 2], 0), ([11, 13, 15, 17], 11), ([2, 1], 1), ([7], 7)]:
    got = f(list(nums))
    assert got == want, f"find_min({nums}) should be {want}, not {got}."
random.seed(13)
for _ in range(60):
    n = random.randint(1, 12)
    base = sorted(random.sample(range(50), n))
    k = random.randint(0, n - 1)
    nums = base[k:] + base[:k]
    assert f(list(nums)) == base[0], f"find_min({nums}) should be {base[0]}."
base = list(range(5, 200005, 2))
big = Reads(base[33333:] + base[:33333], limit=80)
assert f(big) == 5, "The smallest number is 5."`,
        solution: `def find_min(nums):
    lo, hi = 0, len(nums) - 1
    while lo < hi:
        mid = (lo + hi) // 2
        if nums[mid] > nums[hi]:
            lo = mid + 1
        else:
            hi = mid
    return nums[lo]
`,
    },
    {
        id: "koko-bananas",
        world: 4,
        icon: "🍌",
        title: "Eating bananas",
        story: "Koko has piles of bananas and h hours. Each hour she eats up to k bananas from ONE pile. What is the slowest speed k that still finishes in time? You are not searching a list. You are searching the ANSWERS 1, 2, 3, ... and 'fast enough' is yes or no.",
        goal: "Write min_speed(piles, h): the smallest whole number k so that eating k bananas an hour (one pile at a time, rounding up) finishes within h hours.",
        hint: "Hours at speed k = sum of ceil(pile / k) = sum((p + k - 1) // k). Binary search k from 1 to max(piles) for the first k where hours <= h.",
        learned: "'Binary search on the answer': when a bigger answer never hurts (monotonic), search the range of possible answers with a yes/no test. It turns a billion tries into 30.",
        quiz: { question: "Why can you binary search the speed?", options: ["If speed k works, any faster speed works too", "The piles are sorted", "The hours are sorted"], answer: 0 },
        starter: `def min_speed(piles, h):
    return 0
`,
        check: `import random, math
f = ns["min_speed"]
def brute(piles, h):
    k = 1
    while sum(math.ceil(p / k) for p in piles) > h:
        k += 1
    return k
for piles, h, want in [([3, 6, 7, 11], 8, 4), ([30, 11, 23, 4, 20], 5, 30), ([30, 11, 23, 4, 20], 6, 23), ([5], 5, 1), ([10], 3, 4)]:
    got = f(list(piles), h)
    assert got == want, f"min_speed({piles}, {h}) should be {want}, not {got}."
random.seed(14)
for _ in range(60):
    piles = [random.randint(1, 30) for _ in range(random.randint(1, 6))]
    h = random.randint(len(piles), len(piles) + 20)
    assert f(list(piles), h) == brute(piles, h), f"min_speed({piles}, {h}) should be {brute(piles, h)}."
r = f([10**9, 5 * 10**8, 7 * 10**8], 10)
assert sum((p + r - 1) // r for p in [10**9, 5 * 10**8, 7 * 10**8]) <= 10 and sum((p + r - 2) // (r - 1) for p in [10**9, 5 * 10**8, 7 * 10**8]) > 10, "With huge piles the answer must still be the smallest speed that works."`,
        solution: `def min_speed(piles, h):
    lo, hi = 1, max(piles)
    while lo < hi:
        mid = (lo + hi) // 2
        hours = sum((p + mid - 1) // mid for p in piles)
        if hours <= h:
            hi = mid
        else:
            lo = mid + 1
    return lo
`,
    },
];
