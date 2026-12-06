// Bug hunt: short programs with a classic Python bug. The player fixes them against the same hidden-test harness as the missions.
import type { SimIncident } from "../components/sim";

export type Bug = SimIncident & {
    /** The buggy code the player starts with */
    starter: string;
    stdin?: string[];
    /** Hidden Python test (uses out, ns, src) */
    check: string;
    solution: string;
};

export const BUGS: Bug[] = [
    {
        id: "off-by-one",
        severity: "SEV3",
        alert: "sum_to(4) returns 6, but it should add 1 + 2 + 3 + 4 = 10.",
        hint: "Look at the second number in range(). Does it include n?",
        cause: "range(1, n) stops before n, so the last number was never added. Use range(1, n + 1).",
        starter: `def sum_to(n):\n    total = 0\n    for i in range(1, n):\n        total += i\n    return total\n`,
        check: `f = ns["sum_to"]
assert f(4) == 10, f"sum_to(4) should be 10 but gave {f(4)!r}."
assert f(1) == 1 and f(0) == 0, "sum_to(1) is 1 and sum_to(0) is 0."`,
        solution: `def sum_to(n):\n    total = 0\n    for i in range(1, n + 1):\n        total += i\n    return total`,
    },
    {
        id: "mutable-default",
        severity: "SEV2",
        alert: "add_item keeps the items from earlier calls. add_item('b') returns ['a', 'b'] after add_item('a').",
        hint: "A default value like [] is created once, when the function is defined, and then shared by every call.",
        cause: "Mutable default arguments are shared between calls. Default to None and create the list inside the function.",
        starter: `def add_item(item, items=[]):\n    items.append(item)\n    return items\n`,
        check: `f = ns["add_item"]
assert f("a") == ["a"], "add_item('a') should be ['a']."
assert f("b") == ["b"], f"A second call add_item('b') should give ['b'] but gave {f('b')!r}."
assert f("c", ["x"]) == ["x", "c"], "Passing your own list should still work."`,
        solution: `def add_item(item, items=None):\n    if items is None:\n        items = []\n    items.append(item)\n    return items`,
    },
    {
        id: "input-is-text",
        severity: "SEV3",
        alert: "The adder prints 34 when the user types 3 and then 4. It should print 7.",
        hint: "input() always returns text. What does + do to two pieces of text?",
        cause: 'input() returns str, and "3" + "4" glues text into "34". Convert each answer with int() first.',
        stdin: ["3", "4"],
        starter: `a = input("a? ")\nb = input("b? ")\nprint(a + b)\n`,
        check: `assert out.strip().splitlines()[-1] == "7", f"The last line should be 7 but is {out.strip().splitlines()[-1]!r}."`,
        solution: `a = int(input("a? "))\nb = int(input("b? "))\nprint(a + b)`,
    },
    {
        id: "remove-while-iterating",
        severity: "SEV2",
        alert: "remove_negatives([-1, -2, 3, -4]) returns [-2, 3]. Some negatives survive.",
        hint: "Removing items from a list while looping over it makes the loop skip the next item.",
        cause: "Changing a list during iteration shifts the items under the loop. Build a new list with a comprehension instead.",
        starter: `def remove_negatives(nums):\n    for n in nums:\n        if n < 0:\n            nums.remove(n)\n    return nums\n`,
        check: `f = ns["remove_negatives"]
assert f([-1, -2, 3, -4]) == [3], f"remove_negatives([-1, -2, 3, -4]) should be [3] but gave {f([-1, -2, 3, -4])!r}."
assert f([1, 2]) == [1, 2] and f([]) == [], "Lists without negatives stay the same."`,
        solution: `def remove_negatives(nums):\n    return [n for n in nums if n >= 0]`,
    },
    {
        id: "shared-rows",
        severity: "SEV2",
        alert: "After grid[0][0] = 1, every row of the grid changed, not just the first.",
        hint: "[row] * 3 does not copy the row. It repeats the same list three times.",
        cause: "[[0] * cols] * rows makes rows references to one list. Build each row separately with a comprehension.",
        starter: `def make_grid(rows, cols):\n    return [[0] * cols] * rows\n`,
        check: `g = ns["make_grid"](2, 3)
assert g == [[0, 0, 0], [0, 0, 0]], "make_grid(2, 3) should be two rows of three zeros."
g[0][0] = 1
assert g == [[1, 0, 0], [0, 0, 0]], f"Changing one cell must not change other rows, but the grid is {g!r}."`,
        solution: `def make_grid(rows, cols):\n    return [[0] * cols for _ in range(rows)]`,
    },
    {
        id: "or-always-true",
        severity: "SEV3",
        alert: 'is_weekend("mon") returns "sun", which is truthy, so every day counts as weekend.',
        hint: 'day == "sat" or "sun" is read as (day == "sat") or "sun". A non-empty string is always true.',
        cause: 'Each side of or is its own expression. Write day in ("sat", "sun") or compare day twice.',
        starter: `def is_weekend(day):\n    return day == "sat" or "sun"\n`,
        check: `f = ns["is_weekend"]
assert f("sat") is True and f("sun") is True, "Saturday and Sunday are weekend. Return True."
assert f("mon") is False, f'is_weekend("mon") should be False but gave {f("mon")!r}.'`,
        solution: `def is_weekend(day):\n    return day in ("sat", "sun")`,
    },
    {
        id: "keyerror",
        severity: "SEV2",
        alert: 'count_letters("aab") crashes with KeyError: \'a\'.',
        hint: "counts[ch] += 1 reads the old value first. What if the letter has not been seen yet?",
        cause: "A new key does not exist yet. Use counts.get(ch, 0) + 1, or a collections.Counter or defaultdict(int).",
        starter: `def count_letters(word):\n    counts = {}\n    for ch in word:\n        counts[ch] += 1\n    return counts\n`,
        check: `assert ns["count_letters"]("aab") == {"a": 2, "b": 1}, f"count_letters('aab') gave {ns['count_letters']('aab')!r}."
assert ns["count_letters"]("") == {}, "An empty word gives {}."`,
        solution: `def count_letters(word):\n    counts = {}\n    for ch in word:\n        counts[ch] = counts.get(ch, 0) + 1\n    return counts`,
    },
    {
        id: "strings-immutable",
        severity: "SEV3",
        alert: 'clean("  Hello ") returns "  Hello " unchanged. It should be "hello".',
        hint: "Strings cannot be changed. Methods like strip() return a new string.",
        cause: "text.strip() and text.lower() build new strings and the result was thrown away. Use the returned value: text.strip().lower().",
        starter: `def clean(text):\n    text.strip()\n    text.lower()\n    return text\n`,
        check: `assert ns["clean"]("  Hello ") == "hello", f'clean("  Hello ") should be "hello" but gave {ns["clean"]("  Hello ")!r}.'`,
        solution: `def clean(text):\n    return text.strip().lower()`,
    },
    {
        id: "late-binding",
        severity: "SEV1",
        alert: "make_adders() should give three functions adding 0, 1 and 2. They all add 2.",
        hint: "A lambda looks up i when it is called, not when it is created. By then the loop has ended with i = 2.",
        cause: "Closures capture the variable, not its value. Bind the current value with a default argument: lambda x, i=i: x + i.",
        starter: `def make_adders():\n    return [lambda x: x + i for i in range(3)]\n`,
        check: `got = [f(10) for f in ns["make_adders"]()]
assert got == [10, 11, 12], f"Adding to 10 should give [10, 11, 12] but gave {got!r}."`,
        solution: `def make_adders():\n    return [lambda x, i=i: x + i for i in range(3)]`,
    },
    {
        id: "sort-returns-none",
        severity: "SEV2",
        alert: "top3([5, 1, 9, 7, 3]) crashes with TypeError: 'NoneType' object is not subscriptable.",
        hint: "list.sort() changes the list and returns None. Is there a version that returns a new list?",
        cause: "sort() sorts in place and returns None. sorted(nums, reverse=True) returns a new list and leaves nums alone.",
        starter: `def top3(nums):\n    return nums.sort(reverse=True)[:3]\n`,
        check: `nums = [5, 1, 9, 7, 3]
assert ns["top3"](nums) == [9, 7, 5], f"top3([5, 1, 9, 7, 3]) should be [9, 7, 5] but gave {ns['top3']([5, 1, 9, 7, 3])!r}."
assert nums == [5, 1, 9, 7, 3], "top3 should not reorder the list it was given."`,
        solution: `def top3(nums):\n    return sorted(nums, reverse=True)[:3]`,
    },
    {
        id: "palindrome",
        severity: "SEV3",
        alert: 'is_palindrome("A man, a plan, a canal: Panama") returns False. It should be True.',
        hint: "Compare only the letters and digits, all in the same case.",
        cause: "Spaces, punctuation and capitals made the text differ from its reverse. Keep c.lower() for each c that is c.isalnum(), then compare.",
        starter: `def is_palindrome(text):\n    return text == text[::-1]\n`,
        check: `f = ns["is_palindrome"]
assert f("A man, a plan, a canal: Panama") is True, "Ignore spaces, punctuation and case: this one is a palindrome."
assert f("Racecar") is True, "Racecar is a palindrome."
assert f("hello") is False, "hello is not."`,
        solution: `def is_palindrome(text):\n    letters = [c.lower() for c in text if c.isalnum()]\n    return letters == letters[::-1]`,
    },
];

/** Points for one bug: faster is better, a hint costs 30. */
export const scoreFor = (seconds: number, hint: boolean) => Math.max(20, 100 - Math.floor(seconds / 6)) - (hint ? 30 : 0);

export function pickBugs(n: number, rand = Math.random): Bug[] {
    const pool = [...BUGS];
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, n);
}
