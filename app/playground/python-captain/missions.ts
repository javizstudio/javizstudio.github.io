// Missions for Python Captain. The player writes real Python; `check` is hidden Python that runs after it.
// In a check, `out` is what the program printed, `ns` is the player's variables and functions, and `src` is their code.
// A failed assert shows its message to the player. `solution` is used by the tests and by "show me the code".

import type { SimMission } from "../components/sim";
import { proMissions, proWorlds } from "./missions-pro";

export const WORLDS = [
    { icon: "👋", title: "Hello, Python", summary: "print, variables, text and f-strings. Your first programs." },
    { icon: "🔢", title: "Numbers & choices", summary: "Arithmetic, input(), if / elif / else, comparisons and True / False." },
    { icon: "📋", title: "Lists & loops", summary: "Lists, for loops, FizzBuzz and list comprehensions." },
    { icon: "🧰", title: "Functions", summary: "def and return, default and keyword arguments, while loops." },
    { icon: "🗂", title: "Dicts, sets & tuples", summary: "Key/value pairs, counting words, unique values and tuples." },
    { icon: "🏗", title: "Errors & classes", summary: "try / except, classes, state, and inheritance." },
    ...proWorlds,
] as const;

export const RANKS = [
    { from: 0, icon: "🐣", title: "Hatchling" },
    { from: 5, icon: "🐍", title: "Snake Charmer" },
    { from: 10, icon: "📜", title: "Scripter" },
    { from: 15, icon: "🛠", title: "Builder" },
    { from: 21, icon: "🧙", title: "Pythonista" },
    { from: 26, icon: "🎨", title: "Idiom Artist" },
    { from: 30, icon: "🪄", title: "Function Wizard" },
    { from: 34, icon: "🏛", title: "Class Architect" },
    { from: 38, icon: "🧭", title: "Library Explorer" },
    { from: 42, icon: "🏆", title: "Algorithm Ace" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Python Hero" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export type Mission = SimMission & {
    hint: string;
    /** Code in the editor when the mission starts */
    starter: string;
    /** Answers the game types for input() */
    stdin?: string[];
    /** Hidden Python test. Uses out, ns and src. */
    check: string;
    solution: string;
};

const basics: Mission[] = [
    // ---------- World 1: Hello, Python ----------
    {
        id: "hello",
        world: 0,
        icon: "👋",
        title: "Say hello",
        story: "Every programmer starts the same way: make the computer say something.",
        goal: 'Write a program that prints exactly: Hello, Python!',
        hint: 'print("Hello, Python!") — text goes inside quotes, inside the brackets.',
        learned: "print() shows text on the screen. Text (a string) goes in quotes.",
        quiz: { question: "What does print(\"hi\") do?", options: ["Shows hi on the screen", "Saves hi in a file", "Deletes hi"], answer: 0 },
        starter: `# Print: Hello, Python!\n`,
        check: `assert out.strip() == "Hello, Python!", f"I expected Hello, Python! but your program printed {out.strip()!r}."`,
        solution: `print("Hello, Python!")`,
    },
    {
        id: "variables",
        world: 0,
        icon: "📦",
        title: "Variables",
        story: "A variable is a labelled box that holds a value so you can use it later.",
        goal: 'Make a variable hero that holds the text "Ada" and a variable lives that holds the number 3. Then print them together with print(hero, lives).',
        hint: 'hero = "Ada" then lives = 3 then print(hero, lives). print puts a space between the values.',
        learned: "name = value stores a value. Text needs quotes, numbers do not.",
        quiz: { question: "Which line stores the text hi in x?", options: ['x = "hi"', "x = hi", '"hi" = x'], answer: 0 },
        starter: `# Make hero and lives, then print them\n`,
        check: `assert ns["hero"] == "Ada", "hero should be the text \\"Ada\\"."
assert ns["lives"] == 3, "lives should be the number 3 (no quotes)."
assert out.strip() == "Ada 3", f"Print them with print(hero, lives). I saw {out.strip()!r}."`,
        solution: `hero = "Ada"\nlives = 3\nprint(hero, lives)`,
    },
    {
        id: "fstrings",
        world: 0,
        icon: "✨",
        title: "f-strings",
        story: "Gluing text and variables together with + gets messy. An f-string is the clean way.",
        goal: "name and score are already set. Print: Hello, ADA! Score: 7 — use an f-string and name.upper().",
        hint: 'print(f"Hello, {name.upper()}! Score: {score}") — put f before the quote and put variables in {curly braces}.',
        learned: 'f"...{variable}..." drops values into text. Methods like .upper() change text.',
        quiz: { question: 'If x = 5, what does f"x is {x}" give?', options: ["x is 5", "x is {x}", "x is x"], answer: 0 },
        starter: `name = "ada"\nscore = 7\n# Print: Hello, ADA! Score: 7\n`,
        check: `assert out.strip() == "Hello, ADA! Score: 7", f"I expected Hello, ADA! Score: 7 but saw {out.strip()!r}."
assert 'f"' in src or "f'" in src, "Use an f-string: put an f right before the opening quote."`,
        solution: `name = "ada"\nscore = 7\nprint(f"Hello, {name.upper()}! Score: {score}")`,
    },

    // ---------- World 2: Numbers & choices ----------
    {
        id: "arithmetic",
        world: 1,
        icon: "🧮",
        title: "Arithmetic",
        story: "Python is a very good calculator. * multiplies, // divides and drops the fraction, % gives the remainder.",
        goal: "Set area to width * height. Then print area, then 17 // 5, then 17 % 5, each on its own line.",
        hint: "area = width * height, then print(area), print(17 // 5), print(17 % 5).",
        learned: "+ - * / do maths. // is whole-number division, % is the remainder, ** is a power.",
        quiz: { question: "What is 17 % 5?", options: ["2", "3", "3.4"], answer: 0 },
        starter: `width = 8\nheight = 5\n# area, then 17 // 5, then 17 % 5, one per line\n`,
        check: `assert ns["area"] == 40, "area should be width * height, which is 40."
assert out.split() == ["40", "3", "2"], f"Print 40, 3 and 2 on separate lines. I saw {out.split()}."`,
        solution: `width = 8\nheight = 5\narea = width * height\nprint(area)\nprint(17 // 5)\nprint(17 % 5)`,
    },
    {
        id: "input",
        world: 1,
        icon: "⌨",
        title: "Ask a question",
        story: "Programs get more fun when they talk back. input() waits for the player to type something.",
        goal: 'Ask for a name with input("Name? ") and print: Welcome, <name>! (The game types Ada for you.)',
        hint: 'name = input("Name? ") then print(f"Welcome, {name}!")',
        learned: "input(prompt) pauses and returns what the user typed, always as text.",
        quiz: { question: 'type(input()) is always...', options: ["str (text)", "int (number)", "It depends on what you type"], answer: 0 },
        stdin: ["Ada"],
        starter: `# Ask for a name, then print: Welcome, <name>!\n`,
        check: `assert "input(" in src, "Use input() to ask for the name."
assert out.strip().splitlines()[-1] == "Welcome, Ada!", f"The last line should be Welcome, Ada! I saw {out.strip().splitlines()[-1:]}."`,
        solution: `name = input("Name? ")\nprint(f"Welcome, {name}!")`,
    },
    {
        id: "if-elif",
        world: 1,
        icon: "🚦",
        title: "Make decisions",
        story: "if lets a program choose. Python checks each branch from the top and runs the first one that is true.",
        goal: 'Finish grade(score): return "A" for 90 or more, "B" for 80 or more, "C" for 70 or more, otherwise "F".',
        hint: 'if score >= 90: return "A" then elif score >= 80: return "B" and so on, with else: return "F" last. Indent each body 4 spaces.',
        learned: "if / elif / else picks one branch. Indentation shows what belongs inside.",
        quiz: { question: "In if / elif / else, how many branches run?", options: ["At most one", "All that are true", "Always two"], answer: 0 },
        starter: `def grade(score):\n    # return "A", "B", "C" or "F"\n    return None\n`,
        check: `cases = {100: "A", 90: "A", 89: "B", 80: "B", 79: "C", 70: "C", 69: "F", 0: "F"}
for score, want in cases.items():
    got = ns["grade"](score)
    assert got == want, f"grade({score}) should be {want!r} but gave {got!r}."`,
        solution: `def grade(score):\n    if score >= 90:\n        return "A"\n    elif score >= 80:\n        return "B"\n    elif score >= 70:\n        return "C"\n    else:\n        return "F"`,
    },
    {
        id: "booleans",
        world: 1,
        icon: "📅",
        title: "True or False",
        story: "Comparisons give True or False, and and / or / not combine them. Leap years are a classic puzzle.",
        goal: "Finish is_leap(year): True if divisible by 4, except years divisible by 100 are not leap, unless also divisible by 400.",
        hint: "return (year % 4 == 0 and year % 100 != 0) or year % 400 == 0",
        learned: "== compares, and / or / not combine conditions. A function can return a True/False value directly.",
        quiz: { question: "What is True and False?", options: ["False", "True", "An error"], answer: 0 },
        starter: `def is_leap(year):\n    return False\n`,
        check: `for year, want in {2024: True, 2023: False, 1900: False, 2000: True, 2100: False, 1996: True}.items():
    got = ns["is_leap"](year)
    assert got is want, f"is_leap({year}) should be {want} but gave {got!r}."`,
        solution: `def is_leap(year):\n    return (year % 4 == 0 and year % 100 != 0) or year % 400 == 0`,
    },

    // ---------- World 3: Lists & loops ----------
    {
        id: "lists",
        world: 2,
        icon: "📋",
        title: "Lists",
        story: "A list holds many values in order. You can add to it, remove from it and ask how long it is.",
        goal: 'Add "cherry" to the end of fruits, remove "apple", then print how many fruits are left.',
        hint: 'fruits.append("cherry"), fruits.remove("apple"), print(len(fruits)).',
        learned: "append adds to the end, remove deletes a value, len() counts items.",
        quiz: { question: "After x = [1, 2] and x.append(3), what is x?", options: ["[1, 2, 3]", "[3, 1, 2]", "[1, 2]"], answer: 0 },
        starter: `fruits = ["apple", "banana"]\n# add "cherry", remove "apple", print how many are left\n`,
        check: `assert ns["fruits"] == ["banana", "cherry"], f"fruits should be ['banana', 'cherry'] but is {ns['fruits']}."
assert out.strip() == "2", f"Print len(fruits), which is 2. I saw {out.strip()!r}."`,
        solution: `fruits = ["apple", "banana"]\nfruits.append("cherry")\nfruits.remove("apple")\nprint(len(fruits))`,
    },
    {
        id: "for-loop",
        world: 2,
        icon: "🔁",
        title: "for loops",
        story: "A loop repeats work so you do not have to. Young Gauss added 1 to 100 in seconds. Let the computer do it.",
        goal: "Use a for loop over range(1, 101) to add the numbers into total, then print total.",
        hint: "total = 0, then: for n in range(1, 101): total = total + n  (range stops before 101). Then print(total).",
        learned: "for item in something repeats once per item. range(a, b) counts from a up to b - 1.",
        quiz: { question: "How many numbers are in range(1, 6)?", options: ["5 (1 to 5)", "6 (1 to 6)", "4"], answer: 0 },
        starter: `total = 0\n# loop from 1 to 100, add each number to total\n`,
        check: `assert "for" in src, "Use a for loop."
assert ns["total"] == 5050, f"total should be 5050 but is {ns['total']}."
assert out.strip() == "5050", "Print total at the end."`,
        solution: `total = 0\nfor n in range(1, 101):\n    total = total + n\nprint(total)`,
    },
    {
        id: "fizzbuzz",
        world: 2,
        icon: "🎲",
        title: "FizzBuzz",
        story: "The famous interview question. Count from 1 to 15, but swap some numbers for words.",
        goal: "Print 1 to 15, one per line. Print Fizz for multiples of 3, Buzz for multiples of 5, and FizzBuzz for both.",
        hint: "Check the both-case first: if n % 15 == 0 … elif n % 3 == 0 … elif n % 5 == 0 … else print(n).",
        learned: "Loops and ifs combine. Order matters: test the most specific case first.",
        quiz: { question: "Why test n % 15 before n % 3?", options: ["Otherwise 15 would print Fizz only", "It runs faster", "Python requires it"], answer: 0 },
        starter: `for n in range(1, 16):\n    pass\n`,
        check: `want = ["1","2","Fizz","4","Buzz","Fizz","7","8","Fizz","Buzz","11","Fizz","13","14","FizzBuzz"]
got = out.split()
assert got == want, f"Expected {' '.join(want)} but saw {' '.join(got)}."`,
        solution: `for n in range(1, 16):\n    if n % 15 == 0:\n        print("FizzBuzz")\n    elif n % 3 == 0:\n        print("Fizz")\n    elif n % 5 == 0:\n        print("Buzz")\n    else:\n        print(n)`,
    },
    {
        id: "comprehension",
        world: 2,
        icon: "⚡",
        title: "List comprehensions",
        story: "Pythonistas build lists in one line. [expression for item in items if condition].",
        goal: "Make evens_squared: the squares of the even numbers in numbers, using a list comprehension.",
        hint: "evens_squared = [n * n for n in numbers if n % 2 == 0]",
        learned: "[f(x) for x in items if test] builds a new list in one readable line.",
        quiz: { question: "What is [x * 2 for x in [1, 2, 3]]?", options: ["[2, 4, 6]", "[1, 2, 3, 1, 2, 3]", "[1, 4, 9]"], answer: 0 },
        starter: `numbers = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]\n# evens_squared = ...\n`,
        check: `assert ns["evens_squared"] == [4, 16, 36, 64, 100], f"evens_squared should be [4, 16, 36, 64, 100] but is {ns['evens_squared']}."
assert "[" in src.split("evens_squared", 1)[1] and "for" in src.split("evens_squared", 1)[1], "Use a list comprehension: [... for n in numbers if ...]."`,
        solution: `numbers = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]\nevens_squared = [n * n for n in numbers if n % 2 == 0]`,
    },

    // ---------- World 4: Functions ----------
    {
        id: "def-return",
        world: 3,
        icon: "🧰",
        title: "Write a function",
        story: "A function is a named recipe you can reuse. def names it, return hands back the answer.",
        goal: "Finish average(numbers): return the sum of the list divided by how many numbers it has.",
        hint: "return sum(numbers) / len(numbers)",
        learned: "def name(inputs): … return value. The caller gets the returned value back.",
        quiz: { question: "What does a function with no return give back?", options: ["None", "0", "An error"], answer: 0 },
        starter: `def average(numbers):\n    return None\n`,
        check: `assert ns["average"]([1, 2, 3, 4]) == 2.5, f"average([1, 2, 3, 4]) should be 2.5 but gave {ns['average']([1, 2, 3, 4])!r}."
assert ns["average"]([10]) == 10, "average([10]) should be 10."
assert ns["average"]([0, 0, 6]) == 2, "average([0, 0, 6]) should be 2."`,
        solution: `def average(numbers):\n    return sum(numbers) / len(numbers)`,
    },
    {
        id: "defaults",
        world: 3,
        icon: "🎚",
        title: "Default arguments",
        story: "Some inputs have a sensible default. Callers can skip them, or pass them by name.",
        goal: 'Write greet(name, greeting="Hello") that returns text like Hello, Ada! using the greeting and name.',
        hint: 'def greet(name, greeting="Hello"): return f"{greeting}, {name}!"',
        learned: "parameter=value sets a default. Callers can use greet(name, greeting=...) with a keyword.",
        quiz: { question: 'With def f(a, b=2), what does f(1) use for b?', options: ["2", "None", "It is an error"], answer: 0 },
        starter: `# def greet(name, greeting="Hello"): ...\n`,
        check: `g = ns["greet"]
assert g("Ada") == "Hello, Ada!", f'greet("Ada") should be "Hello, Ada!" but gave {g("Ada")!r}.'
assert g("Ada", greeting="Hi") == "Hi, Ada!", 'greet("Ada", greeting="Hi") should be "Hi, Ada!".'
assert g("Bo", "Hey") == "Hey, Bo!", 'greet("Bo", "Hey") should be "Hey, Bo!".'`,
        solution: `def greet(name, greeting="Hello"):\n    return f"{greeting}, {name}!"`,
    },
    {
        id: "while-prime",
        world: 3,
        icon: "🔍",
        title: "while loops: primes",
        story: "A while loop repeats as long as a condition is true. Use one to hunt for a number's divisors.",
        goal: "Write is_prime(n) using a while loop. A prime is a number above 1 with no divisors other than 1 and itself.",
        hint: "Return False if n < 2. Start d = 2 and while d * d <= n: if n % d == 0 return False, then d += 1. After the loop return True.",
        learned: "while condition: repeats until the condition is False. Always change something inside, or it never ends.",
        quiz: { question: "What happens if a while condition never becomes False?", options: ["It loops forever", "Python stops it after 100 times", "It runs once"], answer: 0 },
        starter: `def is_prime(n):\n    return False\n`,
        check: `assert "while" in src, "Use a while loop."
for n in range(-1, 60):
    want = n > 1 and all(n % d for d in range(2, n))
    got = ns["is_prime"](n)
    assert got is want, f"is_prime({n}) should be {want} but gave {got!r}."`,
        solution: `def is_prime(n):\n    if n < 2:\n        return False\n    d = 2\n    while d * d <= n:\n        if n % d == 0:\n            return False\n        d += 1\n    return True`,
    },

    // ---------- World 5: Dicts, sets & tuples ----------
    {
        id: "dicts",
        world: 4,
        icon: "🗂",
        title: "Dictionaries",
        story: "A dict looks things up by key, like a phone book. It stores key: value pairs.",
        goal: "Set apples to 10, add plums: 5, delete pears, then loop over stock.items() and print lines like apples: 10.",
        hint: 'stock["apples"] = 10, stock["plums"] = 5, del stock["pears"], then for key, value in stock.items(): print(f"{key}: {value}")',
        learned: "d[key] = value adds or changes, del d[key] removes, d.items() gives (key, value) pairs.",
        quiz: { question: 'With d = {"a": 1}, what is d["a"]?', options: ["1", '"a"', "An error"], answer: 0 },
        starter: `stock = {"apples": 3, "pears": 0}\n# change apples, add plums, delete pears, print each pair\n`,
        check: `assert ns["stock"] == {"apples": 10, "plums": 5}, f"stock should be {{'apples': 10, 'plums': 5}} but is {ns['stock']}."
assert out.strip().splitlines() == ["apples: 10", "plums: 5"], f"Print one line per item like apples: 10. I saw {out.strip().splitlines()}."`,
        solution: `stock = {"apples": 3, "pears": 0}\nstock["apples"] = 10\nstock["plums"] = 5\ndel stock["pears"]\nfor key, value in stock.items():\n    print(f"{key}: {value}")`,
    },
    {
        id: "word-count",
        world: 4,
        icon: "🔤",
        title: "Count words",
        story: "Counting things is the dictionary's best trick. Each word becomes a key, its count the value.",
        goal: "Write count_words(text): return a dict of how many times each lowercase word appears. Words are separated by spaces.",
        hint: "counts = {}, then for word in text.lower().split(): counts[word] = counts.get(word, 0) + 1. Return counts.",
        learned: "d.get(key, default) reads safely. Counting = get the old count (or 0) plus one.",
        quiz: { question: 'What does {"a": 1}.get("b", 0) give?', options: ["0", "None", "An error"], answer: 0 },
        starter: `def count_words(text):\n    counts = {}\n    return counts\n`,
        check: `f = ns["count_words"]
assert f("the cat and the hat") == {"the": 2, "cat": 1, "and": 1, "hat": 1}, f"Wrong counts for 'the cat and the hat': {f('the cat and the hat')}."
assert f("A a A") == {"a": 3}, "Words should be lowercased: 'A a A' gives {'a': 3}."
assert f("") == {}, "An empty text should give {}."`,
        solution: `def count_words(text):\n    counts = {}\n    for word in text.lower().split():\n        counts[word] = counts.get(word, 0) + 1\n    return counts`,
    },
    {
        id: "sets-tuples",
        world: 4,
        icon: "🎯",
        title: "Sets & tuples",
        story: "A set keeps each value once. A tuple is a fixed group you can unpack into several variables.",
        goal: "Write summary(items): return a tuple of (sorted list of the unique items, how many unique items there are).",
        hint: "unique = sorted(set(items)) then return unique, len(unique)  (a comma makes a tuple).",
        learned: "set(items) removes duplicates, sorted() orders them, and return a, b gives back a tuple.",
        quiz: { question: "What is len(set([1, 1, 2]))?", options: ["2", "3", "1"], answer: 0 },
        starter: `def summary(items):\n    return None\n`,
        check: `s = ns["summary"]
assert s([3, 1, 3, 2, 1]) == ([1, 2, 3], 3), f"summary([3, 1, 3, 2, 1]) should be ([1, 2, 3], 3) but gave {s([3, 1, 3, 2, 1])!r}."
assert s([]) == ([], 0), "summary([]) should be ([], 0)."
assert isinstance(s([1]), tuple), "Return a tuple, like return unique, count."`,
        solution: `def summary(items):\n    unique = sorted(set(items))\n    return unique, len(unique)`,
    },

    // ---------- World 6: Errors & classes ----------
    {
        id: "try-except",
        world: 5,
        icon: "🛟",
        title: "Handle errors",
        story: "Bad input should not crash your program. try runs risky code, except catches the failure.",
        goal: "Write to_int(text): return int(text), or 0 if text is not a whole number. Write safe_divide(a, b): return a / b, or None when b is 0.",
        hint: "try: return int(text) then except ValueError: return 0. For safe_divide catch ZeroDivisionError.",
        learned: "try / except ErrorName: keeps the program alive. Catch the specific error you expect.",
        quiz: { question: 'What does int("abc") raise?', options: ["ValueError", "ZeroDivisionError", "KeyError"], answer: 0 },
        starter: `def to_int(text):\n    return int(text)\n\ndef safe_divide(a, b):\n    return a / b\n`,
        check: `t, d = ns["to_int"], ns["safe_divide"]
assert t("42") == 42, 'to_int("42") should be 42.'
assert t("abc") == 0, 'to_int("abc") should be 0 instead of crashing.'
assert t("") == 0, 'to_int("") should be 0.'
assert d(6, 3) == 2, "safe_divide(6, 3) should be 2."
assert d(1, 0) is None, "safe_divide(1, 0) should be None."`,
        solution: `def to_int(text):\n    try:\n        return int(text)\n    except ValueError:\n        return 0\n\ndef safe_divide(a, b):\n    try:\n        return a / b\n    except ZeroDivisionError:\n        return None`,
    },
    {
        id: "class-basics",
        world: 5,
        icon: "🐶",
        title: "Your first class",
        story: "A class is a blueprint for objects that bundle data (attributes) and actions (methods).",
        goal: 'Write class Dog. Dog("Rex") stores name, and its speak() method returns "Rex says Woof!".',
        hint: 'def __init__(self, name): self.name = name — and def speak(self): return f"{self.name} says Woof!"',
        learned: "__init__ sets up a new object. self is the object itself. Methods are functions inside the class.",
        quiz: { question: "What is self inside a method?", options: ["The object the method was called on", "The class name", "A keyword that does nothing"], answer: 0 },
        starter: `class Dog:\n    pass\n`,
        check: `D = ns["Dog"]
rex = D("Rex")
assert rex.name == "Rex", "Store the name in self.name."
assert rex.speak() == "Rex says Woof!", f"speak() should return 'Rex says Woof!' but gave {rex.speak()!r}."
assert D("Fido").speak() == "Fido says Woof!", "Each dog should use its own name."`,
        solution: `class Dog:\n    def __init__(self, name):\n        self.name = name\n\n    def speak(self):\n        return f"{self.name} says Woof!"`,
    },
    {
        id: "bank-account",
        world: 5,
        icon: "🏦",
        title: "Objects remember",
        story: "Objects keep their own state, and methods can raise errors to refuse bad requests.",
        goal: "Write class Account that starts at balance 0. deposit(n) adds n, withdraw(n) subtracts n but raises ValueError if there is not enough money.",
        hint: 'In __init__ set self.balance = 0. In withdraw: if n > self.balance: raise ValueError("not enough money"), else subtract.',
        learned: "Attributes hold state between method calls. raise signals an error to the caller.",
        quiz: { question: "What does raise ValueError(...) do?", options: ["Stops the code and signals an error", "Prints a message and continues", "Returns None"], answer: 0 },
        starter: `class Account:\n    pass\n`,
        check: `A = ns["Account"]
a = A()
assert a.balance == 0, "A new account should start with balance 0."
a.deposit(50)
a.withdraw(20)
assert a.balance == 30, f"After deposit 50 and withdraw 20 the balance should be 30, not {a.balance}."
try:
    a.withdraw(100)
except ValueError:
    pass
else:
    raise AssertionError("withdraw(100) with only 30 should raise ValueError.")
assert a.balance == 30, "A refused withdrawal must not change the balance."
b = A()
assert b.balance == 0, "Each account needs its own balance."`,
        solution: `class Account:\n    def __init__(self):\n        self.balance = 0\n\n    def deposit(self, n):\n        self.balance += n\n\n    def withdraw(self, n):\n        if n > self.balance:\n            raise ValueError("not enough money")\n        self.balance -= n`,
    },
    {
        id: "inheritance",
        world: 5,
        icon: "🧬",
        title: "Inheritance",
        story: "A new class can build on an old one: it gets everything for free and changes only what differs.",
        goal: 'Write class Cat(Animal) that overrides speak() to return "Meow". It should keep the name and the printing from Animal.',
        hint: 'class Cat(Animal): then def speak(self): return "Meow". You do not need __init__ or __str__, Cat inherits them.',
        learned: "class Child(Parent) inherits everything. Define a method with the same name to override it.",
        quiz: { question: "What does class Cat(Animal) mean?", options: ["Cat inherits from Animal", "Animal inherits from Cat", "Cat is a copy of Animal's name"], answer: 0 },
        starter: `class Animal:\n    def __init__(self, name):\n        self.name = name\n\n    def speak(self):\n        return "..."\n\n    def __str__(self):\n        return f"{self.name} the {type(self).__name__}"\n\n# write class Cat(Animal) below\n`,
        check: `A, C = ns["Animal"], ns["Cat"]
assert issubclass(C, A), "Write class Cat(Animal) so it inherits from Animal."
assert C("Tom").speak() == "Meow", f"Cat.speak() should return 'Meow' but gave {C('Tom').speak()!r}."
assert A("X").speak() == "...", "Do not change Animal.speak()."
assert str(C("Tom")) == "Tom the Cat", f"str(Cat('Tom')) should be 'Tom the Cat' but gave {str(C('Tom'))!r}."`,
        solution: `class Animal:\n    def __init__(self, name):\n        self.name = name\n\n    def speak(self):\n        return "..."\n\n    def __str__(self):\n        return f"{self.name} the {type(self).__name__}"\n\nclass Cat(Animal):\n    def speak(self):\n        return "Meow"`,
    },
];

// In the source the right answer is always the first option. Rotate the options so it moves around.
export const missions: Mission[] = [...basics, ...proMissions].map((m, i) => {
    const n = m.quiz.options.length;
    const k = i % n;
    const options = m.quiz.options.map((_, j) => m.quiz.options[(j - k + n) % n]);
    return { ...m, quiz: { ...m.quiz, options, answer: (m.quiz.answer + k) % n } };
});

export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);
