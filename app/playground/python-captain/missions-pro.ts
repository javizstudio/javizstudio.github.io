// Worlds 7 to 12 of Python Captain: idiomatic, professional Python.
// Same format as missions.ts. Backslashes are doubled because these strings are TypeScript template literals.
import type { Mission } from "./missions";

export const proWorlds = [
    { icon: "✨", title: "Pythonic style", summary: "Slicing, unpacking, enumerate and zip, sorting with key, dict and set comprehensions." },
    { icon: "🧙", title: "Advanced functions", summary: "*args and **kwargs, closures, decorators and generators." },
    { icon: "🏛", title: "Classes like a pro", summary: "Dunder methods, properties, classmethod and staticmethod, dataclasses." },
    { icon: "📚", title: "Standard library", summary: "Counter and defaultdict, itertools, json and regular expressions." },
    { icon: "🛡", title: "Safer code", summary: "Context managers, custom exceptions, type hints." },
    { icon: "🧠", title: "Algorithms", summary: "Recursion, memoization, binary search and breadth-first search." },
] as const;

export const proMissions: Mission[] = [
    // ---------- World 7: Pythonic style ----------
    {
        id: "slicing",
        world: 6,
        icon: "🔪",
        title: "Slicing",
        story: "seq[start:stop:step] cuts strings and lists. It works the same way on both, and negative numbers count from the end.",
        goal: "Using only slices of letters, set head (first 3 letters), tail (last 3), every_other (every second letter, starting at a) and backwards (reversed).",
        hint: "letters[:3], letters[-3:], letters[::2], letters[::-1]",
        learned: "Slices are start:stop:step. stop is not included, a negative step walks backwards, and [::-1] reverses.",
        quiz: { question: 'What is "python"[1:4]?', options: ["yth", "pyth", "ytho"], answer: 0 },
        starter: `letters = "abcdefghij"\n# head, tail, every_other, backwards\n`,
        check: `assert ns["head"] == "abc", f"head should be 'abc' but is {ns['head']!r}."
assert ns["tail"] == "hij", f"tail should be 'hij' but is {ns['tail']!r}."
assert ns["every_other"] == "acegi", f"every_other should be 'acegi' but is {ns['every_other']!r}."
assert ns["backwards"] == "jihgfedcba", f"backwards should be 'jihgfedcba' but is {ns['backwards']!r}."`,
        solution: `letters = "abcdefghij"\nhead = letters[:3]\ntail = letters[-3:]\nevery_other = letters[::2]\nbackwards = letters[::-1]`,
    },
    {
        id: "unpacking",
        world: 6,
        icon: "📤",
        title: "Unpacking",
        story: "Python can split a sequence into names in one line. A starred name collects whatever is left over.",
        goal: "Write edges(items): return (first, last, middle) where middle is a list of everything between. Use first, *middle, last = items.",
        hint: "first, *middle, last = items then return first, last, middle",
        learned: "a, b = pair unpacks. A starred name (*rest) takes the leftovers as a list.",
        quiz: { question: "After a, *b = [1, 2, 3], what is b?", options: ["[2, 3]", "2", "[1, 2]"], answer: 0 },
        starter: `def edges(items):\n    return None\n`,
        check: `e = ns["edges"]
assert e([1, 2, 3, 4]) == (1, 4, [2, 3]), f"edges([1, 2, 3, 4]) should be (1, 4, [2, 3]) but gave {e([1, 2, 3, 4])!r}."
assert e([5, 6]) == (5, 6, []), "edges([5, 6]) should be (5, 6, [])."
assert "*" in src, "Use a starred name: first, *middle, last = items."`,
        solution: `def edges(items):\n    first, *middle, last = items\n    return first, last, middle`,
    },
    {
        id: "enumerate-zip",
        world: 6,
        icon: "🤝",
        title: "enumerate and zip",
        story: "Never write range(len(x)) when you can ask Python for the index, or walk two lists together.",
        goal: 'Write numbered(names, scores): return lines like "1. Ada: 90", counting from 1. Use enumerate and zip.',
        hint: 'for i, (name, score) in enumerate(zip(names, scores), start=1): result.append(f"{i}. {name}: {score}")',
        learned: "enumerate(items, start=1) gives (index, item). zip(a, b) walks two sequences together.",
        quiz: { question: "What does list(zip([1, 2], [\"a\", \"b\"])) give?", options: ['[(1, "a"), (2, "b")]', '[1, 2, "a", "b"]', '[[1, 2], ["a", "b"]]'], answer: 0 },
        starter: `def numbered(names, scores):\n    return []\n`,
        check: `assert ns["numbered"](["Ada", "Bo"], [90, 85]) == ["1. Ada: 90", "2. Bo: 85"], f"Got {ns['numbered'](['Ada', 'Bo'], [90, 85])!r}."
assert ns["numbered"]([], []) == [], "Empty lists give an empty list."
assert "enumerate" in src and "zip" in src, "Use both enumerate and zip."`,
        solution: `def numbered(names, scores):\n    return [f"{i}. {name}: {score}" for i, (name, score) in enumerate(zip(names, scores), start=1)]`,
    },
    {
        id: "sort-key",
        world: 6,
        icon: "🏅",
        title: "Sorting with key",
        story: "sorted() takes a key function that says what to sort by. A tuple key sorts by several things in order.",
        goal: "Write rank_players(scores): scores maps name to points. Return the names, highest points first. Break ties by name A to Z.",
        hint: "return sorted(scores, key=lambda name: (-scores[name], name)) — a minus sign flips the order for numbers.",
        learned: "sorted(items, key=...) sorts by the key. A tuple key compares item by item, and -x reverses numbers.",
        quiz: { question: 'sorted(["bb", "a", "ccc"], key=len) gives...', options: ['["a", "bb", "ccc"]', '["bb", "a", "ccc"]', '["ccc", "bb", "a"]'], answer: 0 },
        starter: `def rank_players(scores):\n    return list(scores)\n`,
        check: `r = ns["rank_players"]
assert r({"bo": 5, "ada": 9, "cy": 5}) == ["ada", "bo", "cy"], f"Got {r({'bo': 5, 'ada': 9, 'cy': 5})!r}. Highest first, ties A to Z."
assert r({"z": 1, "y": 2, "x": 3}) == ["x", "y", "z"], "Highest points should come first."
assert "key" in src, "Use sorted(..., key=...)."`,
        solution: `def rank_players(scores):\n    return sorted(scores, key=lambda name: (-scores[name], name))`,
    },
    {
        id: "dict-set-comp",
        world: 6,
        icon: "🧩",
        title: "Dict and set comprehensions",
        story: "Comprehensions are not only for lists. Curly braces build dicts and sets the same way.",
        goal: "Write lengths(words) returning {word: its length}, and first_letters(words) returning the set of lowercase first letters. Use comprehensions.",
        hint: "{w: len(w) for w in words} and {w[0].lower() for w in words}",
        learned: "{k: v for ...} builds a dict, {x for ...} builds a set (so duplicates vanish).",
        quiz: { question: "What does {x % 3 for x in range(6)} give?", options: ["{0, 1, 2}", "[0, 1, 2, 0, 1, 2]", "{0, 1, 2, 0, 1, 2}"], answer: 0 },
        starter: `def lengths(words):\n    return {}\n\ndef first_letters(words):\n    return set()\n`,
        check: `assert ns["lengths"](["a", "bcd"]) == {"a": 1, "bcd": 3}, f"lengths(['a', 'bcd']) gave {ns['lengths'](['a', 'bcd'])!r}."
assert ns["first_letters"](["Apple", "avocado", "Banana"]) == {"a", "b"}, f"first_letters gave {ns['first_letters'](['Apple', 'avocado', 'Banana'])!r}."
assert " for " in src, "Use comprehensions with for."`,
        solution: `def lengths(words):\n    return {w: len(w) for w in words}\n\ndef first_letters(words):\n    return {w[0].lower() for w in words}`,
    },

    // ---------- World 8: Advanced functions ----------
    {
        id: "args-kwargs",
        world: 7,
        icon: "🎁",
        title: "*args and **kwargs",
        story: "Some functions accept any number of arguments. *args collects extra positional ones, **kwargs collects keyword ones.",
        goal: 'Write total(*numbers) that sums any count of numbers, and build_tag(name, **attrs) that returns an HTML tag like <a href="/x" id="1"> (attributes sorted by name; no attributes gives <br>).',
        hint: 'total: return sum(numbers). build_tag: attributes = "".join(f\' {k}="{v}"\' for k, v in sorted(attrs.items())) then return f"<{name}{attributes}>"',
        learned: "*args is a tuple of extra positional arguments. **kwargs is a dict of extra keyword arguments.",
        quiz: { question: "Inside def f(*args, **kwargs), what type is kwargs?", options: ["dict", "tuple", "list"], answer: 0 },
        starter: `def total(*numbers):\n    return 0\n\ndef build_tag(name, **attrs):\n    return ""\n`,
        check: `assert ns["total"]() == 0 and ns["total"](1, 2, 3) == 6, "total() should be 0 and total(1, 2, 3) should be 6."
b = ns["build_tag"]
assert b("br") == "<br>", f'build_tag("br") should be "<br>" but gave {b("br")!r}.'
assert b("a", id="1", href="/x") == '<a href="/x" id="1">', f"Got {b('a', id='1', href='/x')!r}. Attributes go in alphabetical order."`,
        solution: `def total(*numbers):\n    return sum(numbers)\n\ndef build_tag(name, **attrs):\n    attributes = "".join(f' {k}="{v}"' for k, v in sorted(attrs.items()))\n    return f"<{name}{attributes}>"`,
    },
    {
        id: "closures",
        world: 7,
        icon: "🔒",
        title: "Closures",
        story: "A function defined inside another function remembers the outer function's variables, even after the outer one has returned.",
        goal: "Write make_counter(): it returns a function that returns 1, then 2, then 3 on each call. Each counter has its own count. Use nonlocal.",
        hint: "def make_counter(): count = 0, then an inner def counter(): nonlocal count; count += 1; return count. Return counter (without brackets).",
        learned: "An inner function keeps access to the variables around it. nonlocal lets it change them.",
        quiz: { question: "What does nonlocal count do?", options: ["Lets the inner function assign to the outer count", "Makes count a global variable", "Copies count"], answer: 0 },
        starter: `def make_counter():\n    return None\n`,
        check: `a, b = ns["make_counter"](), ns["make_counter"]()
assert [a(), a(), a()] == [1, 2, 3], "One counter should return 1, 2, 3 on three calls."
assert b() == 1, "Each counter needs its own count. The second one should start at 1."
assert "nonlocal" in src, "Use nonlocal."`,
        solution: `def make_counter():\n    count = 0\n    def counter():\n        nonlocal count\n        count += 1\n        return count\n    return counter`,
    },
    {
        id: "decorators",
        world: 7,
        icon: "🎀",
        title: "Decorators",
        story: "A decorator wraps a function to add behaviour without touching its code. @name above a def applies it.",
        goal: "Write the decorator count_calls(func). The wrapped function must still work, keep its name and docstring (use functools.wraps), and have a .calls attribute counting how often it ran.",
        hint: "Define def wrapper(*args, **kwargs): wrapper.calls += 1; return func(*args, **kwargs). Put @functools.wraps(func) above it, set wrapper.calls = 0, return wrapper.",
        learned: "@decorator means f = decorator(f). Use *args, **kwargs to pass everything through and functools.wraps to keep the name.",
        quiz: { question: "What does @functools.wraps(func) preserve?", options: ["The original name and docstring", "The speed of the function", "The arguments' types"], answer: 0 },
        starter: `import functools\n\ndef count_calls(func):\n    return func\n`,
        check: `cc = ns["count_calls"]

@cc
def hello(name):
    "says hello"
    return "hi " + name

assert hello("a") == "hi a", "The decorated function must still return its result."
hello("b")
assert hello("c") == "hi c"
assert hello.calls == 3, f"After 3 calls, .calls should be 3 but is {getattr(hello, 'calls', None)!r}."
assert hello.__name__ == "hello" and hello.__doc__ == "says hello", "Use functools.wraps(func) so the name and docstring survive."`,
        solution: `import functools\n\ndef count_calls(func):\n    @functools.wraps(func)\n    def wrapper(*args, **kwargs):\n        wrapper.calls += 1\n        return func(*args, **kwargs)\n    wrapper.calls = 0\n    return wrapper`,
    },
    {
        id: "generators",
        world: 7,
        icon: "🏭",
        title: "Generators",
        story: "A generator makes values one at a time, only when asked. It can describe huge or endless sequences with almost no memory.",
        goal: "Write the generator fibonacci(n) that yields the first n Fibonacci numbers: 0, 1, 1, 2, 3, 5… It must be lazy: next(fibonacci(10**12)) has to answer at once.",
        hint: "a, b = 0, 1 then for _ in range(n): yield a, then a, b = b, a + b. Use yield, do not build a list.",
        learned: "yield turns a function into a generator. Values are computed on demand, so it works for huge sequences.",
        quiz: { question: "How is yield different from return?", options: ["The function pauses and can continue later", "It ends the program", "It prints the value"], answer: 0 },
        starter: `def fibonacci(n):\n    return []\n`,
        check: `import inspect
f = ns["fibonacci"]
assert inspect.isgeneratorfunction(f), "Use yield inside fibonacci."
assert list(f(8)) == [0, 1, 1, 2, 3, 5, 8, 13], f"list(fibonacci(8)) gave {list(f(8))!r}."
assert list(f(0)) == [], "fibonacci(0) yields nothing."
assert next(f(10**12)) == 0, "The first value must come out without computing the rest."`,
        solution: `def fibonacci(n):\n    a, b = 0, 1\n    for _ in range(n):\n        yield a\n        a, b = b, a + b`,
    },

    // ---------- World 9: Classes like a pro ----------
    {
        id: "dunder",
        world: 8,
        icon: "➕",
        title: "Dunder methods",
        story: "Methods with double underscores let your objects work with Python's own syntax: +, ==, print and more.",
        goal: "Finish Vector: __repr__ gives Vector(1, 2), __eq__ compares x and y, __add__ adds two vectors, and __mul__ multiplies by a number (Vector(1, 2) * 3).",
        hint: 'def __add__(self, other): return Vector(self.x + other.x, self.y + other.y). __repr__ returns f"Vector({self.x}, {self.y})".',
        learned: "__repr__, __eq__, __add__, __mul__ and friends make your class feel built-in.",
        quiz: { question: "Which method runs for a + b?", options: ["a.__add__(b)", "a.add(b)", "a.__plus__(b)"], answer: 0 },
        starter: `class Vector:\n    def __init__(self, x, y):\n        self.x = x\n        self.y = y\n\n    # add __repr__, __eq__, __add__ and __mul__\n`,
        check: `V = ns["Vector"]
v = V(1, 2) + V(3, 4)
assert repr(v) == "Vector(4, 6)", f"repr(Vector(1, 2) + Vector(3, 4)) should be 'Vector(4, 6)' but is {v!r}."
assert v == V(4, 6), "Two vectors with the same x and y should be equal."
assert V(1, 2) != V(1, 3), "Vectors with different values should not be equal."
assert V(1, 2) * 3 == V(3, 6), "Vector(1, 2) * 3 should be Vector(3, 6)."`,
        solution: `class Vector:\n    def __init__(self, x, y):\n        self.x = x\n        self.y = y\n\n    def __repr__(self):\n        return f"Vector({self.x}, {self.y})"\n\n    def __eq__(self, other):\n        return self.x == other.x and self.y == other.y\n\n    def __add__(self, other):\n        return Vector(self.x + other.x, self.y + other.y)\n\n    def __mul__(self, k):\n        return Vector(self.x * k, self.y * k)`,
    },
    {
        id: "property",
        world: 8,
        icon: "🎛",
        title: "Properties",
        story: "A property looks like a plain attribute but runs code. Use it to compute values and to validate input.",
        goal: "Turn Temperature into a class with a celsius property (setting it below -273.15 raises ValueError) and a read-only fahrenheit property (celsius * 9 / 5 + 32).",
        hint: "Store the value in self._celsius. Put @property above def celsius(self) and @celsius.setter above a second def celsius(self, value). In __init__ set self.celsius = celsius so the setter runs.",
        learned: "@property makes a method read like an attribute. @name.setter validates assignments. No setter means read-only.",
        quiz: { question: "What happens when you assign to a property that has no setter?", options: ["AttributeError", "It silently works", "It becomes a normal attribute"], answer: 0 },
        starter: `class Temperature:\n    def __init__(self, celsius):\n        self.celsius = celsius\n`,
        check: `T = ns["Temperature"]
t = T(100)
assert t.fahrenheit == 212, f"Temperature(100).fahrenheit should be 212 but is {getattr(t, 'fahrenheit', None)!r}."
t.celsius = 0
assert t.fahrenheit == 32, "fahrenheit must follow celsius."
for bad in (lambda: T(-300), lambda: setattr(t, "celsius", -500)):
    try:
        bad()
    except ValueError:
        pass
    else:
        raise AssertionError("Celsius below -273.15 should raise ValueError, in __init__ and when assigned.")
try:
    t.fahrenheit = 5
except AttributeError:
    pass
else:
    raise AssertionError("fahrenheit should be read-only.")
assert isinstance(T.__dict__["celsius"], property) and isinstance(T.__dict__["fahrenheit"], property), "Use @property."`,
        solution: `class Temperature:\n    def __init__(self, celsius):\n        self.celsius = celsius\n\n    @property\n    def celsius(self):\n        return self._celsius\n\n    @celsius.setter\n    def celsius(self, value):\n        if value < -273.15:\n            raise ValueError("below absolute zero")\n        self._celsius = value\n\n    @property\n    def fahrenheit(self):\n        return self.celsius * 9 / 5 + 32`,
    },
    {
        id: "classmethod",
        world: 8,
        icon: "🏭",
        title: "classmethod & staticmethod",
        story: "A classmethod is an alternative constructor. A staticmethod is a plain function that lives inside the class for tidiness.",
        goal: 'Add Person.from_string("Ada Lovelace,36") (a classmethod that returns a Person with an int age) and Person.is_adult(age) (a staticmethod: True for 18 or more).',
        hint: "@classmethod def from_string(cls, text): name, age = text.split(','), then return cls(name, int(age)). @staticmethod def is_adult(age): return age >= 18.",
        learned: "@classmethod gets the class (cls), so subclasses work too. @staticmethod gets nothing extra.",
        quiz: { question: "What is the first parameter of a classmethod?", options: ["cls, the class", "self, the instance", "Nothing"], answer: 0 },
        starter: `class Person:\n    def __init__(self, name, age):\n        self.name = name\n        self.age = age\n\n    # add from_string and is_adult\n`,
        check: `P = ns["Person"]
p = P.from_string("Ada Lovelace,36")
assert (p.name, p.age) == ("Ada Lovelace", 36), f"from_string gave name={p.name!r}, age={p.age!r}. The age must be an int."
assert P.is_adult(18) is True and P.is_adult(17) is False, "is_adult(18) is True and is_adult(17) is False."
class Kid(P):
    pass
assert type(Kid.from_string("Bo,9")) is Kid, "Build the object with cls(...), not Person(...), so subclasses get their own type."
assert isinstance(P.__dict__["from_string"], classmethod) and isinstance(P.__dict__["is_adult"], staticmethod), "Use @classmethod and @staticmethod."`,
        solution: `class Person:\n    def __init__(self, name, age):\n        self.name = name\n        self.age = age\n\n    @classmethod\n    def from_string(cls, text):\n        name, age = text.split(",")\n        return cls(name, int(age))\n\n    @staticmethod\n    def is_adult(age):\n        return age >= 18`,
    },
    {
        id: "dataclass",
        world: 8,
        icon: "📇",
        title: "Dataclasses",
        story: "Most classes just hold data. A dataclass writes __init__, __repr__ and __eq__ for you from a list of typed fields.",
        goal: "Write a dataclass Item with name: str, price: float and qty: int = 1, plus a method total() that returns price * qty.",
        hint: "@dataclass above class Item:, then the three typed fields (one per line, the default goes last), then def total(self): return self.price * self.qty",
        learned: "@dataclass generates __init__, __repr__ and __eq__ from annotated fields. Fields with defaults go last.",
        quiz: { question: "What does @dataclass generate for you?", options: ["__init__, __repr__ and __eq__", "Only __init__", "A database table"], answer: 0 },
        starter: `from dataclasses import dataclass\n\n# write the Item dataclass\n`,
        check: `import dataclasses
I = ns["Item"]
assert dataclasses.is_dataclass(I), "Put @dataclass above class Item."
i = I("pen", 2.5, 2)
assert i.total() == 5.0, f"Item('pen', 2.5, 2).total() should be 5.0 but gave {i.total()!r}."
assert I("pen", 1.0).qty == 1, "qty should default to 1."
assert I("pen", 1.0) == I("pen", 1.0), "Dataclasses compare by their fields."
assert repr(I("a", 1.0)) == "Item(name='a', price=1.0, qty=1)", f"repr gave {I('a', 1.0)!r}. Keep the field names and order: name, price, qty."`,
        solution: `from dataclasses import dataclass\n\n@dataclass\nclass Item:\n    name: str\n    price: float\n    qty: int = 1\n\n    def total(self):\n        return self.price * self.qty`,
    },

    // ---------- World 10: Standard library ----------
    {
        id: "collections",
        world: 9,
        icon: "🧮",
        title: "Counter & defaultdict",
        story: "The collections module has tools that replace several lines of loop code.",
        goal: "Write top_words(text, n): the n most common lowercase words as (word, count) pairs. Write group_by_length(words): a dict from length to the list of words with that length. Use Counter and defaultdict.",
        hint: "Counter(text.lower().split()).most_common(n). For grouping: groups = defaultdict(list); for w in words: groups[len(w)].append(w); return dict(groups).",
        learned: "Counter(items).most_common(n) counts for you. defaultdict(list) creates the missing list on first use.",
        quiz: { question: "What does defaultdict(list)[\"x\"] give for a new key?", options: ["[] (an empty list)", "A KeyError", "None"], answer: 0 },
        starter: `from collections import Counter, defaultdict\n\ndef top_words(text, n):\n    return []\n\ndef group_by_length(words):\n    return {}\n`,
        check: `assert ns["top_words"]("a b a c b a", 2) == [("a", 3), ("b", 2)], f"top_words gave {ns['top_words']('a b a c b a', 2)!r}."
assert ns["top_words"]("Go go GO", 1) == [("go", 3)], "Words should be lowercased."
assert ns["group_by_length"](["a", "bb", "c"]) == {1: ["a", "c"], 2: ["bb"]}, f"group_by_length gave {ns['group_by_length'](['a', 'bb', 'c'])!r}."
assert "Counter(" in src and "defaultdict(" in src, "Use Counter and defaultdict."`,
        solution: `from collections import Counter, defaultdict\n\ndef top_words(text, n):\n    return Counter(text.lower().split()).most_common(n)\n\ndef group_by_length(words):\n    groups = defaultdict(list)\n    for w in words:\n        groups[len(w)].append(w)\n    return dict(groups)`,
    },
    {
        id: "itertools",
        world: 9,
        icon: "🔗",
        title: "itertools",
        story: "itertools builds loops over combinations, permutations, chains and more, without nested for loops.",
        goal: "Write pairs_with_sum(nums, target): every pair (a, b) from nums, taken in order and each pair once, whose sum is target. Use itertools.combinations.",
        hint: "return [(a, b) for a, b in combinations(nums, 2) if a + b == target]",
        learned: "combinations(items, 2) yields each pair once. itertools also has permutations, product, chain and groupby.",
        quiz: { question: "How many pairs does combinations([1, 2, 3, 4], 2) give?", options: ["6", "12", "8"], answer: 0 },
        starter: `from itertools import combinations\n\ndef pairs_with_sum(nums, target):\n    return []\n`,
        check: `f = ns["pairs_with_sum"]
assert f([1, 2, 3, 4, 5], 6) == [(1, 5), (2, 4)], f"pairs_with_sum([1, 2, 3, 4, 5], 6) gave {f([1, 2, 3, 4, 5], 6)!r}."
assert f([1, 1, 1], 2) == [(1, 1)] * 3, "Equal numbers at different positions are different pairs."
assert f([1, 2], 99) == [], "No match gives an empty list."
assert "combinations(" in src.split("def pairs_with_sum", 1)[1], "Use combinations(...) inside the function."`,
        solution: `from itertools import combinations\n\ndef pairs_with_sum(nums, target):\n    return [(a, b) for a, b in combinations(nums, 2) if a + b == target]`,
    },
    {
        id: "json",
        world: 9,
        icon: "🧾",
        title: "json",
        story: "JSON is how programs talk to each other. json.loads turns text into Python data and json.dumps goes the other way.",
        goal: 'Write adult_names(text): text is JSON for a list of {"name", "age"} objects. Return the names of people aged 18 or more. Write pretty(data): JSON text with 2-space indent and sorted keys.',
        hint: "adult_names: people = json.loads(text), then a list comprehension. pretty: return json.dumps(data, indent=2, sort_keys=True).",
        learned: "json.loads(text) parses, json.dumps(data, indent=2, sort_keys=True) writes readable JSON.",
        quiz: { question: "What does json.loads('[1, 2]') return?", options: ["[1, 2] (a Python list)", '"[1, 2]" (text)', "A file"], answer: 0 },
        starter: `import json\n\ndef adult_names(text):\n    return []\n\ndef pretty(data):\n    return ""\n`,
        check: `text = '[{"name": "Ada", "age": 36}, {"name": "Bo", "age": 10}, {"name": "Cy", "age": 18}]'
assert ns["adult_names"](text) == ["Ada", "Cy"], f"adult_names gave {ns['adult_names'](text)!r}."
assert ns["pretty"]({"b": 1, "a": [2]}) == '{\\n  "a": [\\n    2\\n  ],\\n  "b": 1\\n}', f"pretty gave {ns['pretty']({'b': 1, 'a': [2]})!r}."`,
        solution: `import json\n\ndef adult_names(text):\n    return [p["name"] for p in json.loads(text) if p["age"] >= 18]\n\ndef pretty(data):\n    return json.dumps(data, indent=2, sort_keys=True)`,
    },
    {
        id: "regex",
        world: 9,
        icon: "🔎",
        title: "Regular expressions",
        story: "A regular expression describes a pattern of text. Use raw strings (r\"...\") so backslashes stay as you type them.",
        goal: 'Write extract_emails(text): the list of email addresses in the text (re.findall). Write is_iso_date(s): True only if the whole string looks like 2024-05-17 (re.fullmatch).',
        hint: 'emails: re.findall(r"[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+", text). date: re.fullmatch(r"\\d{4}-\\d{2}-\\d{2}", s) is not None.',
        learned: "re.findall finds every match, re.fullmatch demands the whole string match. \\d is a digit, \\w a word character, + means one or more.",
        quiz: { question: "What does \\d{4} match?", options: ["Exactly four digits", "The letter d four times", "Any four characters"], answer: 0 },
        starter: `import re\n\ndef extract_emails(text):\n    return []\n\ndef is_iso_date(s):\n    return False\n`,
        check: `e, d = ns["extract_emails"], ns["is_iso_date"]
assert e("mail ada@x.com, bo.b@mail.co.uk now") == ["ada@x.com", "bo.b@mail.co.uk"], f"extract_emails gave {e('mail ada@x.com, bo.b@mail.co.uk now')!r}."
assert e("no addresses here") == [], "No emails should give []."
assert d("2024-05-17") is True, "2024-05-17 is a valid date shape. Return True, not a match object."
assert d("2024-5-17") is False and d("x2024-05-17") is False and d("2024-05-17!") is False, "The whole string must match: use re.fullmatch."`,
        solution: `import re\n\ndef extract_emails(text):\n    return re.findall(r"[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+", text)\n\ndef is_iso_date(s):\n    return re.fullmatch(r"\\d{4}-\\d{2}-\\d{2}", s) is not None`,
    },

    // ---------- World 11: Safer code ----------
    {
        id: "context-manager",
        world: 10,
        icon: "🚪",
        title: "Context managers",
        story: "with guarantees cleanup, even when an error happens inside. You write your own with a generator and @contextmanager.",
        goal: 'Write collecting(log): a context manager that appends "enter" to log on the way in and "exit" on the way out, even if the block raises an error (the error must still reach the caller).',
        hint: 'log.append("enter") then try: yield, then finally: log.append("exit"). The finally part runs even after an error.',
        learned: "@contextmanager turns a generator into a with-block. Code after yield (in finally) is the cleanup.",
        quiz: { question: "When does the finally block run?", options: ["Always, even after an error", "Only if there is no error", "Only if there is an error"], answer: 0 },
        starter: `from contextlib import contextmanager\n\n@contextmanager\ndef collecting(log):\n    yield\n`,
        check: `log = []
with ns["collecting"](log):
    log.append("work")
assert log == ["enter", "work", "exit"], f"Log should be ['enter', 'work', 'exit'] but is {log!r}."
log2 = []
try:
    with ns["collecting"](log2):
        raise RuntimeError("boom")
except RuntimeError:
    pass
else:
    raise AssertionError("The error inside the block must still propagate.")
assert log2 == ["enter", "exit"], f"After an error the log should be ['enter', 'exit'] but is {log2!r}. Use try / finally."`,
        solution: `from contextlib import contextmanager\n\n@contextmanager\ndef collecting(log):\n    log.append("enter")\n    try:\n        yield\n    finally:\n        log.append("exit")`,
    },
    {
        id: "custom-exception",
        world: 10,
        icon: "🚨",
        title: "Custom exceptions",
        story: "Your own exception types make failures clear, and let callers catch exactly what they mean to.",
        goal: "Make InsufficientFunds (an Exception) carry a needed attribute. Write withdraw(balance, amount): return the new balance, or raise InsufficientFunds(needed) where needed is how much more is required.",
        hint: "class InsufficientFunds(Exception): def __init__(self, needed): super().__init__(f\"need {needed} more\"); self.needed = needed. In withdraw, if amount > balance: raise InsufficientFunds(amount - balance).",
        learned: "Subclass Exception for your own errors. Extra attributes give the handler the details it needs.",
        quiz: { question: "Which class should custom exceptions normally inherit from?", options: ["Exception", "object only", "BaseException"], answer: 0 },
        starter: `class InsufficientFunds(Exception):\n    pass\n\ndef withdraw(balance, amount):\n    return balance - amount\n`,
        check: `E, w = ns["InsufficientFunds"], ns["withdraw"]
assert issubclass(E, Exception), "InsufficientFunds should inherit from Exception."
assert w(100, 30) == 70, "withdraw(100, 30) should be 70."
try:
    w(10, 40)
except E as err:
    assert err.needed == 30, f"withdraw(10, 40) should need 30 more, not {getattr(err, 'needed', None)!r}."
else:
    raise AssertionError("withdraw(10, 40) should raise InsufficientFunds.")`,
        solution: `class InsufficientFunds(Exception):\n    def __init__(self, needed):\n        super().__init__(f"need {needed} more")\n        self.needed = needed\n\ndef withdraw(balance, amount):\n    if amount > balance:\n        raise InsufficientFunds(amount - balance)\n    return balance - amount`,
    },
    {
        id: "type-hints",
        world: 10,
        icon: "🏷",
        title: "Type hints",
        story: "Hints do not change how code runs, but they document it, and tools like mypy and your editor use them to catch bugs early.",
        goal: "Write first_index(items: list[str], target: str) -> int | None. It returns the position of target in items, or None if it is not there. Use the exact hints.",
        hint: "def first_index(items: list[str], target: str) -> int | None: then for i, item in enumerate(items): if item == target: return i, and return None at the end.",
        learned: "name: type annotates a parameter, -> type the result. X | None means 'X or nothing'.",
        quiz: { question: "What does int | None mean?", options: ["An int, or None", "An int and None together", "A number between int and None"], answer: 0 },
        starter: `def first_index(items, target):\n    return None\n`,
        check: `f = ns["first_index"]
a = f.__annotations__
assert a.get("items") == list[str], f"items should be annotated as list[str], not {a.get('items')!r}."
assert a.get("target") is str, "target should be annotated as str."
assert a.get("return") == (int | None), "The return type should be int | None."
assert f(["a", "b"], "b") == 1 and f(["a"], "z") is None, 'first_index(["a", "b"], "b") is 1, and a missing target gives None.'`,
        solution: `def first_index(items: list[str], target: str) -> int | None:\n    for i, item in enumerate(items):\n        if item == target:\n            return i\n    return None`,
    },

    // ---------- World 12: Algorithms ----------
    {
        id: "recursion",
        world: 11,
        icon: "🪆",
        title: "Recursion",
        story: "A recursive function solves a problem by calling itself on a smaller piece. Like nesting dolls: open one, find another.",
        goal: "Write flatten(nested): turn lists nested to any depth into one flat list. flatten([1, [2, [3, [4]], 5]]) is [1, 2, 3, 4, 5]. The function must call itself.",
        hint: "result = [], then for item in nested: if isinstance(item, list): result.extend(flatten(item)) else: result.append(item). Return result.",
        learned: "A recursive function needs a base case (stop) and a recursive case (call itself on something smaller).",
        quiz: { question: "What does every recursive function need?", options: ["A base case that stops it", "A while loop", "A global variable"], answer: 0 },
        starter: `def flatten(nested):\n    return []\n`,
        check: `f = ns["flatten"]
assert f([1, [2, [3, [4]], 5]]) == [1, 2, 3, 4, 5], f"flatten([1, [2, [3, [4]], 5]]) gave {f([1, [2, [3, [4]], 5]])!r}."
assert f([]) == [] and f([[], [[]]]) == [], "Empty lists flatten to []."
assert f([1, 2]) == [1, 2], "A flat list stays the same."
assert src.count("flatten(") >= 2, "flatten should call itself."`,
        solution: `def flatten(nested):\n    result = []\n    for item in nested:\n        if isinstance(item, list):\n            result.extend(flatten(item))\n        else:\n            result.append(item)\n    return result`,
    },
    {
        id: "memoization",
        world: 11,
        icon: "🧠",
        title: "Memoization",
        story: "Naive recursive Fibonacci recomputes the same values billions of times. Remember each answer once and it becomes instant.",
        goal: "Write the recursive fib(n) (fib(0) = 0, fib(1) = 1) and make it fast enough for fib(80) with @cache from functools.",
        hint: "Put @cache above def fib(n):. Then: if n < 2: return n, otherwise return fib(n - 1) + fib(n - 2).",
        learned: "@functools.cache stores results by arguments. Repeated calls become lookups, which turns exponential work into linear.",
        quiz: { question: "What does @cache remember?", options: ["The return value for each set of arguments", "Only the last call", "The function's source code"], answer: 0 },
        starter: `from functools import cache\n\ndef fib(n):\n    return 0\n`,
        check: `f = ns["fib"]
assert f(10) == 55, f"fib(10) should be 55 but is {f(10)!r}."
assert f(80) == 23416728348467685, "fib(80) should be 23416728348467685."
assert hasattr(f, "cache_info"), "Put @cache above the function."`,
        solution: `from functools import cache\n\n@cache\ndef fib(n):\n    if n < 2:\n        return n\n    return fib(n - 1) + fib(n - 2)`,
    },
    {
        id: "binary-search",
        world: 11,
        icon: "🎯",
        title: "Binary search",
        story: "To find a name in a phone book you do not read every page. You open the middle and throw away half. That is binary search.",
        goal: "Write binary_search(items, target) for a sorted sequence: return its index, or -1. Reading all items is not allowed: with a million of them you may read 45 or fewer.",
        hint: "lo, hi = 0, len(items) - 1. While lo <= hi: mid = (lo + hi) // 2. If items[mid] == target return mid. If it is smaller, lo = mid + 1, else hi = mid - 1. Return -1.",
        learned: "On sorted data, halve the search range each step. That is O(log n): a million items need about 20 looks.",
        quiz: { question: "About how many steps does binary search need for 1,000,000 sorted items?", options: ["About 20", "About 1,000", "About 500,000"], answer: 0 },
        starter: `def binary_search(items, target):\n    return -1\n`,
        check: `class Seq:
    def __init__(self, n):
        self.n, self.reads = n, 0
    def __len__(self):
        return self.n
    def __getitem__(self, i):
        if not 0 <= i < self.n:
            raise IndexError(i)
        self.reads += 1
        return i * 2

bs = ns["binary_search"]
s = Seq(1_000_000)
assert bs(s, 777776) == 388888, "binary_search should find 777776 at index 388888."
assert s.reads <= 45, f"You read {s.reads} items. Halve the range each step instead of scanning."
assert bs(Seq(1_000_000), 7) == -1, "7 is not in the sequence, so the answer is -1."
assert bs([1, 3, 5], 5) == 2 and bs([1, 3, 5], 1) == 0 and bs([], 1) == -1, "Check the edges: first, last and empty."`,
        solution: `def binary_search(items, target):\n    lo, hi = 0, len(items) - 1\n    while lo <= hi:\n        mid = (lo + hi) // 2\n        if items[mid] == target:\n            return mid\n        if items[mid] < target:\n            lo = mid + 1\n        else:\n            hi = mid - 1\n    return -1`,
    },
    {
        id: "bfs",
        world: 11,
        icon: "🗺",
        title: "Shortest path (BFS)",
        story: "Breadth-first search explores a graph one step at a time, so the first time it reaches a place is by the shortest route.",
        goal: "Write shortest_path(graph, start, goal): graph maps a node to a list of neighbours. Return the number of steps on the shortest path, or -1 if there is none. Use a deque.",
        hint: "queue = deque([(start, 0)]), seen = {start}. Pop from the left; if the node is the goal return its distance; add unseen neighbours with distance + 1.",
        learned: "BFS uses a queue and a seen set. Because it goes level by level, the first hit is the shortest path.",
        quiz: { question: "Why does BFS need a seen set?", options: ["To avoid visiting a node twice (and looping forever)", "To sort the nodes", "To make the path longer"], answer: 0 },
        starter: `from collections import deque\n\ndef shortest_path(graph, start, goal):\n    return -1\n`,
        check: `g = {"a": ["b", "c"], "b": ["d"], "c": ["d"], "d": ["e", "a"], "e": [], "x": []}
sp = ns["shortest_path"]
assert sp(g, "a", "e") == 3, f"a to e takes 3 steps, but you returned {sp(g, 'a', 'e')!r}."
assert sp(g, "a", "a") == 0, "Start equals goal is 0 steps."
assert sp(g, "a", "x") == -1 and sp(g, "e", "a") == -1, "No path should give -1. (Careful with cycles: use a seen set.)"
assert sp({"s": ["t"], "t": []}, "s", "t") == 1, "One edge is one step."`,
        solution: `from collections import deque\n\ndef shortest_path(graph, start, goal):\n    queue = deque([(start, 0)])\n    seen = {start}\n    while queue:\n        node, dist = queue.popleft()\n        if node == goal:\n            return dist\n        for nxt in graph[node]:\n            if nxt not in seen:\n                seen.add(nxt)\n                queue.append((nxt, dist + 1))\n    return -1`,
    },
];
