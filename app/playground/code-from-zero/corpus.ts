// Programs that the test runs both in this course's interpreter and in real JavaScript (Node). The printed output must be identical.
// They cover every feature the course teaches. None of them depend on the clock or on random numbers.

export const CORPUS: string[] = [
    // ---------- printing, values ----------
    `console.log("Hello, world!");`,
    `console.log(1, 2, 3);
console.log("a", "b");
console.log();`,
    `console.log(42);
console.log(3.14);
console.log(-7);
console.log(true, false, null, undefined);`,
    `console.log(0.1 + 0.2);
console.log(10 / 3);
console.log(1 / 0, -1 / 0);
console.log(0 / 0);`,
    `console.log("5" + 3, "5" - 3, "5" * "2");
console.log(1 + 2 + "3", "1" + 2 + 3);`,
    `console.log(typeof 5, typeof "a", typeof true, typeof undefined, typeof null, typeof [], typeof {}, typeof console.log);`,
    `console.log("it's", 'say "hi"', "back\\\\slash", "tab\\there");`,
    `console.log("line1\\nline2");
console.log(["a\\nb"]);`,
    `const a = 5
const b = 7
console.log(a + b)
console.log(a * b)`,
    `let x = 1;
let y = 2;
const t = x;
x = y;
y = t;
console.log(x, y);`,
    // ---------- variables ----------
    `let score = 0;
score = score + 10;
score += 5;
score -= 3;
score *= 2;
score /= 4;
console.log(score);`,
    `let n = 10;
n++;
n++;
n--;
console.log(n);
console.log(n++, n, ++n, n);`,
    `const price = 4.5;
const qty = 3;
const total = price * qty;
console.log("Total:", total);`,
    `let name = "Sam";
name = name + "!";
console.log(name);`,
    `let a;
console.log(a);
a = 3;
console.log(a);`,
    `let big = 2 ** 10;
console.log(big, 2 ** 0.5, (-2) ** 3);`,
    // ---------- text ----------
    `const word = "Banana";
console.log(word.length, word.toUpperCase(), word.toLowerCase());
console.log(word[0], word[5], word[6], word.at(-1));`,
    `const s = "  hello  ";
console.log("[" + s.trim() + "]", "[" + s.trimStart() + "]", "[" + s.trimEnd() + "]");`,
    `const s = "the quick brown fox";
console.log(s.includes("quick"), s.includes("slow"), s.startsWith("the"), s.endsWith("fox"));
console.log(s.indexOf("quick"), s.indexOf("zzz"), s.lastIndexOf("o"));`,
    `const s = "abcdefgh";
console.log(s.slice(2), s.slice(2, 5), s.slice(-3), s.slice(-3, -1), s.substring(1, 3));`,
    `const parts = "red,green,blue".split(",");
console.log(parts, parts.length);
console.log("a b  c".split(" "));
console.log("abc".split(""));`,
    `console.log("ha".repeat(3), "5".padStart(3, "0"), "5".padEnd(3, "*"), "abc".padStart(2));`,
    `const t = "one two two three";
console.log(t.replace("two", "2"), t.replaceAll("two", "2"));`,
    `const first = "Ada";
const last = "Lovelace";
console.log(\`Hello, \${first} \${last}! You have \${1 + 2} messages.\`);
console.log(\`line one
line two\`);`,
    `const w = "level";
let rev = "";
for (let i = w.length - 1; i >= 0; i--) {
    rev += w[i];
}
console.log(rev, rev === w);`,
    `console.log("apple" < "banana", "a" < "B", "10" < "9", 10 < 9, "abc" === "abc");`,
    `let count = 0;
for (const ch of "mississippi") {
    if (ch === "s") count++;
}
console.log(count);`,
    `console.log("Hello".charAt(1), "Hello".concat(" ", "there"), "x".toString());`,
    // ---------- maths ----------
    `console.log(7 + 3, 7 - 3, 7 * 3, 7 / 3, 7 % 3, -7 % 3, 2 ** 5);`,
    `console.log(Math.round(2.5), Math.round(2.4), Math.round(-2.5), Math.floor(-2.5), Math.ceil(2.1), Math.trunc(-2.7));`,
    `console.log(Math.max(3, 9, 4), Math.min(3, 9, 4), Math.abs(-5), Math.sqrt(144), Math.pow(2, 8));
console.log(Math.max(), Math.min(), Math.sign(-3));`,
    `const price = 19.99;
console.log(price.toFixed(1), price.toFixed(0), (5).toFixed(2), (1.005).toFixed(2), (2.675).toFixed(2));`,
    `console.log(Math.PI.toFixed(4), Math.round(Math.PI * 100) / 100);`,
    `const bill = 84.5;
const tip = bill * 0.15;
console.log(tip, Math.round(tip * 100) / 100, (bill + tip).toFixed(2));`,
    `console.log(Number("42"), Number("3.5"), Number(""), Number("abc"), Number(true), Number(null), Number(undefined));`,
    `console.log(parseInt("42px"), parseFloat("3.14abc"), parseInt("abc"), isNaN("abc"), isNaN(5), Number.isInteger(5), Number.isInteger(5.5));`,
    `console.log(String(123) + 1, String(true), String(null), String([1, 2]), String({}));`,
    `const eggs = 29;
const perBox = 6;
console.log(Math.floor(eggs / perBox), eggs % perBox);`,
    `console.log(1e21, 1e-7, 123456789012345680000, 0.000001, 100 * 1.1, 0.1 * 3);`,
    `console.log(-0, 0 * -1, [-0], 5 % 0, 2 ** -1);`,
    // ---------- decisions ----------
    `const age = 20;
if (age >= 18) {
    console.log("adult");
} else {
    console.log("child");
}`,
    `const n = 15;
if (n % 15 === 0) console.log("FizzBuzz");
else if (n % 5 === 0) console.log("Buzz");
else if (n % 3 === 0) console.log("Fizz");
else console.log(n);`,
    `const score = 73;
let grade;
if (score >= 90) {
    grade = "A";
} else if (score >= 80) {
    grade = "B";
} else if (score >= 70) {
    grade = "C";
} else {
    grade = "F";
}
console.log("Grade:", grade);`,
    `const sunny = true;
const free = false;
console.log(sunny && free, sunny || free, !sunny, !free, sunny && !free);`,
    `console.log(0 || "default", "" || "empty", "x" || "y", 5 && 6, 0 && 6, null ?? "none", 0 ?? "none", undefined ?? 1);`,
    `const n = 7;
console.log(n > 5 ? "big" : "small", n % 2 === 0 ? "even" : "odd");`,
    `console.log(!!0, !!"", !!"0", !![], !!{}, !!NaN, !!null, Boolean("false"));`,
    `console.log(1 === 1, 1 === "1", 1 !== 2, null === undefined, NaN === NaN, [] === [], "a" !== "b");`,
    `const day = "Sat";
const weekend = day === "Sat" || day === "Sun";
if (weekend) {
    console.log("Rest day");
}
if (!weekend) {
    console.log("Work day");
}`,
    `let temp = 30;
if (temp > 25) {
    if (temp > 35) {
        console.log("scorching");
    } else {
        console.log("warm");
    }
}`,
    // ---------- lists ----------
    `const list = ["milk", "eggs", "bread"];
console.log(list, list.length, list[0], list[2], list[3], list[list.length - 1]);`,
    `const list = [];
list.push("a");
list.push("b", "c");
console.log(list, list.pop(), list, list.shift(), list);
list.unshift("z");
console.log(list);`,
    `const nums = [5, 3, 8, 1];
console.log(nums.includes(8), nums.indexOf(3), nums.indexOf(99), nums.join("-"), nums.join(), nums.join(""));`,
    `const nums = [5, 3, 8, 1, 10];
console.log(nums.slice(1, 3), nums.slice(-2), nums.concat([1, 2], 3), nums.reverse(), nums);`,
    `const a = [10, 1, 5, 100];
console.log(a.sort());
console.log(a.sort((x, y) => x - y));
console.log(a.sort((x, y) => y - x));`,
    `const names = ["bob", "Alice", "carol", "Dave"];
console.log(names.sort());
console.log([...names].map((n) => n.toLowerCase()).sort());`,
    `const list = [1, 2, 3, 4, 5, 6];
const copy = list;
copy.push(7);
console.log(list.length, list === copy);
const other = [...list, 8];
console.log(other.length, list.length);`,
    `const m = [[1, 2], [3, 4], [5, 6]];
console.log(m, m[1][0], m.length);
m[0][1] = 99;
console.log(m);`,
    `const list = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
console.log(list);
console.log(list.map((n) => n * n));`,
    `const words = ["one", "two", "three", "four", "five", "six", "seven", "eight"];
console.log(words);`,
    `const nums = [];
for (let i = 1; i <= 30; i++) nums.push(i * 3);
console.log(nums);`,
    `const l = [1, 2, 3, 4];
l.splice(1, 2);
console.log(l);
l.splice(1, 0, "a", "b");
console.log(l);
l[7] = "x";
console.log(l.length);`,
    `const l = [3, 1, 2];
l.length = 1;
console.log(l, [].length, [undefined, null]);`,
    `console.log([1, [2, [3, [4]]]], [[]], [{}], {a: []}, [null, undefined, NaN]);`,
    `console.log(["a", "b"].toString(), String([1, [2, 3]]), [] + [], [1, 2] + "");`,
    // ---------- loops ----------
    `for (let i = 1; i <= 5; i++) {
    console.log(i);
}`,
    `let sum = 0;
for (let i = 1; i <= 100; i++) {
    sum += i;
}
console.log(sum);`,
    `let money = 100;
let years = 0;
while (money < 150) {
    money = money * 1.1;
    years++;
}
console.log(years, Math.round(money * 100) / 100);`,
    `const prices = [2.5, 4, 1.25, 8];
let total = 0;
for (const p of prices) {
    total += p;
}
console.log(total, total / prices.length);`,
    `for (let i = 0; i < 10; i++) {
    if (i === 3) continue;
    if (i === 7) break;
    console.log(i);
}`,
    `let i = 0;
while (true) {
    i++;
    if (i * i > 50) break;
}
console.log(i);`,
    `for (let row = 1; row <= 4; row++) {
    let line = "";
    for (let col = 1; col <= row; col++) {
        line += "*";
    }
    console.log(line);
}`,
    `for (let i = 1; i <= 3; i++) {
    for (let j = 1; j <= 3; j++) {
        console.log(i + " x " + j + " = " + i * j);
    }
}`,
    `const fns = [];
for (let i = 0; i < 3; i++) {
    fns.push(() => i * 10);
}
console.log(fns.map((f) => f()));`,
    `for (let i = 10; i > 0; i -= 3) console.log(i);`,
    `const obj = { a: 1, b: 2, c: 3 };
let total = 0;
for (const key in obj) {
    total += obj[key];
    console.log(key, obj[key]);
}
console.log(total);`,
    `const arr = ["x", "y", "z"];
for (const i in arr) console.log(i, typeof i);`,
    `let n = 27;
let steps = 0;
while (n !== 1) {
    n = n % 2 === 0 ? n / 2 : 3 * n + 1;
    steps++;
}
console.log(steps);`,
    `const primes = [];
for (let n = 2; primes.length < 10; n++) {
    let isPrime = true;
    for (let d = 2; d * d <= n; d++) {
        if (n % d === 0) {
            isPrime = false;
            break;
        }
    }
    if (isPrime) primes.push(n);
}
console.log(primes);`,
    // ---------- functions ----------
    `function greet(name) {
    return "Hello, " + name + "!";
}
console.log(greet("Ann"), greet("Bo"));`,
    `function add(a, b) {
    return a + b;
}
console.log(add(2, 3), add("a", "b"), add(1), add());`,
    `function noReturn() {
    const x = 5;
}
console.log(noReturn());`,
    `console.log(square(4));
function square(n) {
    return n * n;
}`,
    `const double = (n) => n * 2;
const add = (a, b) => {
    const s = a + b;
    return s;
};
const one = () => 1;
console.log(double(4), add(1, 2), one());`,
    `function fact(n) {
    if (n <= 1) return 1;
    return n * fact(n - 1);
}
console.log(fact(5), fact(10), fact(20));`,
    `function fib(n) {
    return n < 2 ? n : fib(n - 1) + fib(n - 2);
}
const out = [];
for (let i = 0; i < 15; i++) out.push(fib(i));
console.log(out);`,
    `function tip(bill, percent = 15) {
    return Math.round(bill * percent) / 100;
}
console.log(tip(50), tip(50, 20), tip(80.4, 10));`,
    `function makeCounter() {
    let count = 0;
    return function () {
        count++;
        return count;
    };
}
const c = makeCounter();
c();
c();
console.log(c());
const d = makeCounter();
console.log(d());`,
    `function apply(f, x) {
    return f(f(x));
}
console.log(apply((n) => n + 3, 10), apply((s) => s + "!", "hey"));`,
    `let total = 0;
function addToTotal(n) {
    total += n;
}
addToTotal(5);
addToTotal(7);
console.log(total);`,
    `function max(list) {
    let best = list[0];
    for (const n of list) {
        if (n > best) best = n;
    }
    return best;
}
console.log(max([3, 9, 2]), max([-5, -2, -9]));`,
    `function isEven(n) { return n % 2 === 0; }
function describe(n) {
    return n + " is " + (isEven(n) ? "even" : "odd");
}
console.log(describe(3), describe(10));`,
    `const x = 10;
function shadow() {
    const x = 20;
    return x;
}
console.log(shadow(), x);
{
    const x = 30;
    console.log(x);
}
console.log(x);`,
    `function early(n) {
    if (n < 0) {
        return "negative";
    }
    if (n === 0) {
        return "zero";
    }
    return "positive";
}
console.log(early(-1), early(0), early(5));`,
    `console.log(Math.max(...[4, 8, 1]), [..."hi"]);`,
    // ---------- callbacks ----------
    `const nums = [1, 2, 3, 4, 5, 6];
console.log(nums.map((n) => n * 2), nums.filter((n) => n % 2 === 0), nums.reduce((a, b) => a + b, 0));`,
    `const nums = [4, 8, 15, 16, 23, 42];
console.log(nums.find((n) => n > 10), nums.findIndex((n) => n > 10), nums.find((n) => n > 100), nums.some((n) => n > 40), nums.every((n) => n > 4));`,
    `const names = ["ann", "bob"];
names.forEach((n, i) => console.log(i, n.toUpperCase()));`,
    `console.log([3, 1, 2].reduce((a, b) => Math.max(a, b)), ["a", "b"].map((x, i) => x + i), [1, 2, 3].map(String));`,
    `const people = [{ name: "Ann", age: 31 }, { name: "Bo", age: 25 }, { name: "Cy", age: 40 }];
console.log(people.map((p) => p.name));
console.log(people.filter((p) => p.age > 30).length);
console.log(people.sort((a, b) => a.age - b.age).map((p) => p.name));
console.log(people.reduce((s, p) => s + p.age, 0) / people.length);`,
    // ---------- objects ----------
    `const person = { name: "Sam", age: 30, city: "Oslo" };
console.log(person, person.name, person["age"], person.zip);
person.age = 31;
person.email = "sam@example.com";
console.log(person);`,
    `const o = {};
console.log(o, Object.keys(o));
o.a = 1;
o["b c"] = 2;
console.log(o, Object.keys(o), Object.values(o), Object.entries(o));`,
    `const name = "Kim";
const age = 9;
const kid = { name, age, toys: ["car", "ball"] };
console.log(kid, kid.toys.length, kid.toys[1]);`,
    `const shop = { apples: 3, pears: 0, plums: 12 };
for (const e of Object.entries(shop)) {
    console.log(e[0] + ": " + e[1]);
}`,
    `const stock = { milk: 2 };
stock.milk -= 1;
stock.milk++;
console.log(stock.milk);`,
    `const a = { x: 1 };
const b = a;
b.x = 2;
const c = { ...a, y: 3 };
c.x = 100;
console.log(a, b, c, a === b);`,
    `const cart = [
    { item: "pen", price: 1.5, qty: 4 },
    { item: "book", price: 12, qty: 1 },
    { item: "bag", price: 30, qty: 2 },
];
let total = 0;
for (const line of cart) {
    total += line.price * line.qty;
}
console.log(cart);
console.log("total", total);`,
    `const deep = { a: { b: { c: { d: 1 } } }, list: [[1, [2, [3]]]] };
console.log(deep);
console.log(deep.a.b.c.d);`,
    `const user = { name: "Zed", address: { city: "Paris" } };
console.log(user.address.city, user?.address?.zip, user.job?.title, user.job?.["x"]);`,
    `const o = { "first name": "A", 2: "two", ok: true };
console.log(o, o["first name"], o[2]);`,
    `console.log(JSON.stringify({ a: 1, b: [1, 2, { c: "x" }], d: null }));
console.log(JSON.stringify([1, "a", true]), JSON.stringify("hi"), JSON.stringify(5));
console.log(JSON.stringify({ a: 1, b: { c: 2 } }, null, 2));
const back = JSON.parse('{"name":"Sam","tags":["a","b"],"n":1.5}');
console.log(back, back.tags.length, back.n + 1);`,
    `const inventory = { apples: 5, bananas: 0 };
function restock(item, n) {
    inventory[item] = (inventory[item] ?? 0) + n;
}
restock("apples", 3);
restock("kiwis", 2);
console.log(inventory);`,
    `console.log({ a: 1, f() { return 1; } }.f(), { name: "x", greet: () => "hi" }.greet());`,
    // ---------- little projects ----------
    `const todos = [];
function addTodo(text) {
    todos.push({ text, done: false });
}
function finish(i) {
    todos[i].done = true;
}
addTodo("buy milk");
addTodo("call mum");
addTodo("pay bill");
finish(1);
for (let i = 0; i < todos.length; i++) {
    console.log((todos[i].done ? "[x] " : "[ ] ") + todos[i].text);
}
console.log(todos.filter((t) => !t.done).length + " left");`,
    `const expenses = [
    { cat: "food", amount: 45.5 },
    { cat: "rent", amount: 800 },
    { cat: "food", amount: 22.25 },
    { cat: "fun", amount: 30 },
];
const totals = {};
for (const e of expenses) {
    totals[e.cat] = (totals[e.cat] || 0) + e.amount;
}
console.log(totals);
let biggest = "";
for (const k of Object.keys(totals)) {
    if (biggest === "" || totals[k] > totals[biggest]) biggest = k;
}
console.log("biggest:", biggest);`,
    `function grade(score) {
    if (score >= 90) return "A";
    if (score >= 80) return "B";
    if (score >= 70) return "C";
    return "F";
}
const scores = [95, 82, 71, 40];
console.log(scores.map(grade).join(" "));
console.log(scores.map((s) => s + ":" + grade(s)));`,
    `const questions = [
    { q: "2 + 2", a: "4" },
    { q: "capital of France", a: "paris" },
    { q: "3 * 3", a: "9" },
];
const answers = ["4", "Paris", "8"];
let right = 0;
for (let i = 0; i < questions.length; i++) {
    if (answers[i].toLowerCase() === questions[i].a) {
        right++;
    }
}
console.log(\`You got \${right} of \${questions.length}\`);`,
    `function change(cents) {
    const coins = [25, 10, 5, 1];
    const result = {};
    for (const c of coins) {
        const n = Math.floor(cents / c);
        if (n > 0) result[c] = n;
        cents = cents % c;
    }
    return result;
}
console.log(change(68), change(5), change(0));`,
    `const text = "to be or not to be";
const counts = {};
for (const w of text.split(" ")) {
    counts[w] = (counts[w] || 0) + 1;
}
console.log(counts);`,
    `const url = "https://example.com/shop/item?id=42";
const afterScheme = url.split("://")[1];
const host = afterScheme.split("/")[0];
console.log(host, url.startsWith("https"), afterScheme.indexOf("?") > 0);`,
    `const files = ["a.txt", "b.png", "notes.txt", "c.jpg", "d.png"];
const txt = files.filter((f) => f.endsWith(".txt"));
const ext = files.map((f) => f.split(".")[1]);
console.log(txt, ext);`,
    `console.log(Array.from({ length: 5 }, (_, i) => i * 2), Array.isArray([]), Array.isArray({}), Array.from("abc"));`,
    `console.log([1, 2, 3].at(-1), [0, 1, 2].lastIndexOf(2), ["b", "a"].concat("c"), [1, 2, 3].every(Number.isInteger));`,
    `console.log("a-b-c".split("-").reverse().join("+"), "Hello World".split(" ").map((w) => w[0]).join(""));`,
];
