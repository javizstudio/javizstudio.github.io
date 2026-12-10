// Rust Ownership missions. Each mission gives some Rust code that does not compile. The player fixes it,
// and the checker (check.ts) must say there are no errors. `keep` stops fixes that delete the point of the program.

import type { SimMission } from "../components/sim";
import { checkProgram, type CheckResult } from "./check";

export const WORLDS = [
    { icon: "🚚", title: "Moves", summary: "A value has one owner. Assigning it or passing it to a function moves it." },
    { icon: "📋", title: "Copy or move", summary: "Small simple types are copied. Others move. Clone makes a real copy." },
    { icon: "👀", title: "Borrowing", summary: "Use & to look at a value without taking it. A borrow ends at its last use." },
    { icon: "✏", title: "Mutable borrows", summary: "&mut lets you change a value. Only one at a time, and no readers meanwhile." },
    { icon: "🔪", title: "Slices", summary: "A slice is a borrow of part of a String or Vec." },
    { icon: "🏗", title: "Structs", summary: "Fields, methods, and what &self, &mut self and self mean for ownership." },
    { icon: "⏳", title: "Lifetimes", summary: "A reference must never outlive the value it points to." },
    { icon: "📦", title: "Smart pointers", summary: "Box owns one heap value. Rc shares ownership between owners." },
] as const;

export const RANKS = [
    { from: 0, icon: "🐣", title: "Newbie" },
    { from: 5, icon: "🚚", title: "Mover" },
    { from: 13, icon: "👀", title: "Borrower" },
    { from: 18, icon: "✏", title: "Mut Master" },
    { from: 31, icon: "⏳", title: "Lifetime Learner" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🦀", title: "Rustacean" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export type Keep = { re: RegExp; why: string };
export type Mission = SimMission & {
    hint: string;
    starter: string;
    solution: string;
    /** other correct answers */
    alts: string[];
    /** the error code the starter gives */
    expect: string;
    keep: Keep[];
    forbid?: Keep[];
    /** plausible wrong fixes, each must be turned away */
    wrong: string[];
    /** a short reason the first fix works, shown after the mission */
    why: string;
};

const println = (re: string, why = "Keep the println! lines. They show that the program still does its job.") => ({ re: new RegExp(re), why });

type Raw = Omit<Mission, "quiz"> & { quiz: { question: string; options: [string, string, string]; answer: 0 } };

// In the source the right quiz answer is always the first option. rotate() moves it around.
const raw: Raw[] = [
    // ======================================================== World 0: Moves
    {
        id: "move-let",
        world: 0,
        icon: "🚚",
        title: "One owner",
        story: "A String owns its text on the heap. When you write `let s2 = s1;` the ownership moves to s2. Then s1 is empty-handed.",
        goal: "Make the program compile and print both words.",
        hint: "Make a real copy with s1.clone(). Or borrow with &s1.",
        why: "clone() builds a second String, so both names own a value. You can also borrow with &s1.",
        learned: "Assigning a String moves it. The old name cannot be used any more. Use .clone() when you need two owners.",
        quiz: { question: "After `let s2 = s1;` (both Strings), what can you do with s1?", options: ["Nothing. It was moved.", "Read it. Only writing is blocked.", "Use it, but only inside println!"], answer: 0 },
        expect: "E0382",
        starter: `fn main() {
    let s1 = String::from("hello");
    let s2 = s1;
    println!("{} and {}", s1, s2);
}
`,
        solution: `fn main() {
    let s1 = String::from("hello");
    let s2 = s1.clone();
    println!("{} and {}", s1, s2);
}
`,
        alts: [`fn main() {\n    let s1 = String::from("hello");\n    let s2 = &s1;\n    println!("{} and {}", s1, s2);\n}\n`],
        keep: [println('println!\\("\\{\\} and \\{\\}", s1, s2\\)'), { re: /String::from\("hello"\)/, why: "Keep the String." }],
        wrong: [`fn main() {\n    let s1 = String::from("hello");\n    let s2 = s1;\n    println!("{} and {}", s2, s2);\n}\n`, `fn main() {\n    let s1 = String::from("hello");\n    let s2 = s1;\n    println!("{}", s2);\n}\n`],
    },
    {
        id: "move-fn",
        world: 0,
        icon: "📬",
        title: "Passing it away",
        story: "Passing a String to a function moves it into the function. When the function ends, the String is dropped.",
        goal: "Keep using `name` after calling print_it.",
        hint: "Let print_it borrow: change its parameter to &String and call print_it(&name).",
        why: "A function that only reads a value should take a reference. The caller keeps the ownership.",
        learned: "Passing a value by value gives it away. A function that only reads should take a reference (&String).",
        quiz: { question: "A function only needs to read a String. What should its parameter be?", options: ["&String", "String", "&mut String"], answer: 0 },
        expect: "E0382",
        starter: `fn print_it(s: String) {
    println!("{}", s);
}

fn main() {
    let name = String::from("Ferris");
    print_it(name);
    println!("{} is still here", name);
}
`,
        solution: `fn print_it(s: &String) {
    println!("{}", s);
}

fn main() {
    let name = String::from("Ferris");
    print_it(&name);
    println!("{} is still here", name);
}
`,
        alts: [`fn print_it(s: String) {\n    println!("{}", s);\n}\n\nfn main() {\n    let name = String::from("Ferris");\n    print_it(name.clone());\n    println!("{} is still here", name);\n}\n`, `fn print_it(s: &str) {\n    println!("{}", s);\n}\n\nfn main() {\n    let name = String::from("Ferris");\n    print_it(&name);\n    println!("{} is still here", name);\n}\n`],
        keep: [println('println!\\("\\{\\} is still here", name\\)'), { re: /print_it\(/, why: "Keep calling print_it." }],
        wrong: [`fn print_it(s: String) {\n    println!("{}", s);\n}\n\nfn main() {\n    let name = String::from("Ferris");\n    print_it(&name);\n    println!("{} is still here", name);\n}\n`, `fn print_it(s: &String) {\n    println!("{}", s);\n}\n\nfn main() {\n    let name = String::from("Ferris");\n    print_it(name);\n    println!("{} is still here", name);\n}\n`],
    },
    {
        id: "move-return",
        world: 0,
        icon: "↩",
        title: "Giving it back",
        story: "A function can take ownership and hand it back as its return value. Or it can borrow mutably. Here shout() takes the word and then it is gone.",
        goal: "After shout, main must still print the shouted word.",
        hint: "Return the String from shout and write `let word = shout(word);`. Or take &mut String.",
        why: "Returning the value passes ownership back to the caller. A &mut String parameter is the other way.",
        learned: "A function can return what it was given, so the ownership comes back to the caller.",
        quiz: { question: "How does a function give ownership back to its caller?", options: ["It returns the value.", "It calls drop().", "It prints the value."], answer: 0 },
        expect: "E0382",
        starter: `fn shout(mut s: String) {
    s.push_str("!");
    println!("{}", s);
}

fn main() {
    let word = String::from("hey");
    shout(word);
    println!("{}", word);
}
`,
        solution: `fn shout(mut s: String) -> String {
    s.push_str("!");
    s
}

fn main() {
    let word = String::from("hey");
    let word = shout(word);
    println!("{}", word);
}
`,
        alts: [`fn shout(s: &mut String) {\n    s.push_str("!");\n}\n\nfn main() {\n    let mut word = String::from("hey");\n    shout(&mut word);\n    println!("{}", word);\n}\n`],
        keep: [println('println!\\("\\{\\}", word\\)'), { re: /push_str\("!"\)/, why: "Keep adding the exclamation mark." }, { re: /let word = shout\(word\)|shout\(&mut word\)/, why: "main must print the shouted word. Take the result back, or lend the word with &mut." }],
        wrong: [`fn shout(mut s: String) {\n    s.push_str("!");\n    println!("{}", s);\n}\n\nfn main() {\n    let word = String::from("hey");\n    shout(word.clone());\n    println!("{}", word);\n}\n`],
    },
    {
        id: "move-loop",
        world: 0,
        icon: "🔁",
        title: "Moved in a loop",
        story: "A loop runs its body again and again. If the body moves a value, the second round has nothing left to move.",
        goal: "Call consume three times without moving `msg` away.",
        hint: "Pass a clone each time, or change consume to take &String.",
        why: "Each round needs its own value, or a borrow. A move in a loop is a move on every round.",
        learned: "A move inside a loop happens on every round. Borrow or clone instead.",
        quiz: { question: "Why does Rust reject a move inside a loop?", options: ["The second round would use a moved value.", "Loops are slow.", "Loops can only hold numbers."], answer: 0 },
        expect: "E0382",
        starter: `fn consume(s: String) {
    println!("{}", s);
}

fn main() {
    let msg = String::from("hi");
    for i in 0..3 {
        consume(msg);
        println!("round {}", i);
    }
}
`,
        solution: `fn consume(s: &String) {
    println!("{}", s);
}

fn main() {
    let msg = String::from("hi");
    for i in 0..3 {
        consume(&msg);
        println!("round {}", i);
    }
}
`,
        alts: [`fn consume(s: String) {\n    println!("{}", s);\n}\n\nfn main() {\n    let msg = String::from("hi");\n    for i in 0..3 {\n        consume(msg.clone());\n        println!("round {}", i);\n    }\n}\n`],
        keep: [{ re: /for i in 0\.\.3/, why: "Keep the loop." }, println('println!\\("round \\{\\}", i\\)'), { re: /consume\(/, why: "Keep calling consume." }],
        wrong: [`fn consume(s: String) {\n    println!("{}", s);\n}\n\nfn main() {\n    let msg = String::from("hi");\n    consume(msg);\n    println!("round {}", 0);\n}\n`],
    },
    {
        id: "move-vec",
        world: 0,
        icon: "📜",
        title: "A loop that eats the Vec",
        story: "`for n in names` uses the Vec up. It takes each item out and gives it to you. The Vec itself is moved into the loop.",
        goal: "Print every name, then print how many names there are.",
        hint: "Loop over a reference: for n in &names.",
        why: "`&names` lends the Vec to the loop. The loop reads the items and gives the Vec back.",
        learned: "`for x in v` consumes v. `for x in &v` only looks at it.",
        quiz: { question: "Which loop leaves the Vec usable afterwards?", options: ["for n in &names", "for n in names", "for n in names.into_iter()"], answer: 0 },
        expect: "E0382",
        starter: `fn main() {
    let names = vec![String::from("Ann"), String::from("Bo")];
    for n in names {
        println!("hello {}", n);
    }
    println!("{} names", names.len());
}
`,
        solution: `fn main() {
    let names = vec![String::from("Ann"), String::from("Bo")];
    for n in &names {
        println!("hello {}", n);
    }
    println!("{} names", names.len());
}
`,
        alts: [],
        keep: [println('println!\\("hello \\{\\}", n\\)'), println('println!\\("\\{\\} names", names\\.len\\(\\)\\)')],
        wrong: [`fn main() {\n    let names = vec![String::from("Ann"), String::from("Bo")];\n    for n in names {\n        println!("hello {}", n);\n    }\n}\n`],
    },

    // ======================================================== World 1: Copy or move
    {
        id: "copy-derive",
        world: 1,
        icon: "🔢",
        title: "A Copy type",
        story: "Numbers are copied, not moved. A struct made only of numbers can be copied too, if you say so with #[derive(Clone, Copy)].",
        goal: "Use `a` after `let b = a;`.",
        hint: "Put #[derive(Clone, Copy)] on top of the struct.",
        why: "Copy means a bitwise copy is a complete copy. So the old variable stays valid.",
        learned: "A type is Copy when a plain copy of its bytes is a full copy. Derive Copy for small structs of numbers.",
        quiz: { question: "Which struct can be Copy?", options: ["struct P { x: i32, y: i32 }", "struct P { name: String }", "struct P { items: Vec<i32> }"], answer: 0 },
        expect: "E0382",
        starter: `struct Point {
    x: i32,
    y: i32,
}

fn main() {
    let a = Point { x: 1, y: 2 };
    let b = a;
    println!("{} {}", a.x, b.y);
}
`,
        solution: `#[derive(Clone, Copy)]
struct Point {
    x: i32,
    y: i32,
}

fn main() {
    let a = Point { x: 1, y: 2 };
    let b = a;
    println!("{} {}", a.x, b.y);
}
`,
        alts: [`struct Point {\n    x: i32,\n    y: i32,\n}\n\nfn main() {\n    let a = Point { x: 1, y: 2 };\n    let b = &a;\n    println!("{} {}", a.x, b.y);\n}\n`],
        keep: [println('println!\\("\\{\\} \\{\\}", a\\.x, b\\.y\\)')],
        wrong: [`struct Point {\n    x: i32,\n    y: i32,\n}\n\nfn main() {\n    let a = Point { x: 1, y: 2 };\n    let b = a;\n    println!("{} {}", b.x, b.y);\n}\n`],
    },
    {
        id: "copy-string-field",
        world: 1,
        icon: "🚫",
        title: "Copy has limits",
        story: "This struct says it is Copy, but it holds a String. A String owns heap memory, so a plain copy would give two owners of the same text.",
        goal: "Make the program compile. The user keeps its String name.",
        hint: "Remove Copy from the derive list. Keep Clone.",
        why: "A struct can only be Copy if every field is Copy. A String is not, so use Clone.",
        learned: "A struct is Copy only when all its fields are Copy. Types with heap data can only be cloned.",
        quiz: { question: "Why is String not Copy?", options: ["It owns heap memory, so copying bits would make two owners.", "It is too short.", "It is immutable."], answer: 0 },
        expect: "E0204",
        starter: `#[derive(Clone, Copy)]
struct User {
    name: String,
    id: i32,
}

fn main() {
    let a = User { name: String::from("ann"), id: 1 };
    println!("{} {}", a.name, a.id);
}
`,
        solution: `#[derive(Clone)]
struct User {
    name: String,
    id: i32,
}

fn main() {
    let a = User { name: String::from("ann"), id: 1 };
    println!("{} {}", a.name, a.id);
}
`,
        alts: [],
        keep: [{ re: /name: String/, why: "The user keeps a String name." }, println('println!\\("\\{\\} \\{\\}", a\\.name, a\\.id\\)')],
        wrong: [`#[derive(Clone, Copy)]\nstruct User {\n    name: i32,\n    id: i32,\n}\n\nfn main() {\n    let a = User { name: 5, id: 1 };\n    println!("{} {}", a.name, a.id);\n}\n`],
    },
    {
        id: "partial-move",
        world: 1,
        icon: "✂",
        title: "Moving one field",
        story: "You can move a single field out of a struct. Then the struct is only partly there, and you cannot lend the whole thing.",
        goal: "Print the title, then call show(&b).",
        hint: "Borrow the title instead: let t = &b.title; or clone it.",
        why: "Borrowing the field leaves the struct whole, so show(&b) works.",
        learned: "Moving a field out leaves a partially moved struct. Borrow the field, or clone it.",
        quiz: { question: "After `let t = b.title;` (a String field), what still works?", options: ["Reading b.pages (an i32)", "show(&b)", "Printing b.title"], answer: 0 },
        expect: "E0382",
        starter: `struct Book {
    title: String,
    pages: i32,
}

fn show(b: &Book) {
    println!("{} has {} pages", b.title, b.pages);
}

fn main() {
    let b = Book { title: String::from("Rust"), pages: 300 };
    let t = b.title;
    println!("{}", t);
    show(&b);
}
`,
        solution: `struct Book {
    title: String,
    pages: i32,
}

fn show(b: &Book) {
    println!("{} has {} pages", b.title, b.pages);
}

fn main() {
    let b = Book { title: String::from("Rust"), pages: 300 };
    let t = &b.title;
    println!("{}", t);
    show(&b);
}
`,
        alts: [`struct Book {\n    title: String,\n    pages: i32,\n}\n\nfn show(b: &Book) {\n    println!("{} has {} pages", b.title, b.pages);\n}\n\nfn main() {\n    let b = Book { title: String::from("Rust"), pages: 300 };\n    let t = b.title.clone();\n    println!("{}", t);\n    show(&b);\n}\n`],
        keep: [{ re: /show\(&b\)/, why: "Keep calling show(&b)." }, println('println!\\("\\{\\}", t\\)')],
        wrong: [`struct Book {\n    title: String,\n    pages: i32,\n}\n\nfn show(b: &Book) {\n    println!("{} has {} pages", b.title, b.pages);\n}\n\nfn main() {\n    let b = Book { title: String::from("Rust"), pages: 300 };\n    let t = b.title;\n    println!("{}", t);\n}\n`],
    },
    {
        id: "clone-vec",
        world: 1,
        icon: "🐑",
        title: "A true copy",
        story: "Sometimes you want two separate Vecs: change one and the other stays the same. That needs .clone(), which copies all the items.",
        goal: "Add a 4 to the copy. The original must keep its three numbers.",
        hint: "Use original.clone() to make the copy.",
        why: "clone() allocates a new Vec and copies the items. The two Vecs are independent.",
        learned: ".clone() makes a deep copy. It costs time and memory, so use it when you really need two values.",
        quiz: { question: "What does v.clone() do for a Vec<i32>?", options: ["Makes a new Vec with the same items", "Makes a second name for the same Vec", "Moves the Vec"], answer: 0 },
        expect: "E0382",
        starter: `fn main() {
    let original = vec![1, 2, 3];
    let mut copy = original;
    copy.push(4);
    println!("{:?} {:?}", original, copy);
}
`,
        solution: `fn main() {
    let original = vec![1, 2, 3];
    let mut copy = original.clone();
    copy.push(4);
    println!("{:?} {:?}", original, copy);
}
`,
        alts: [],
        keep: [{ re: /copy\.push\(4\)/, why: "Keep pushing the 4." }, println('println!\\("\\{:\\?\\} \\{:\\?\\}", original, copy\\)')],
        wrong: [`fn main() {\n    let original = vec![1, 2, 3];\n    let mut copy = original;\n    copy.push(4);\n    println!("{:?}", copy);\n}\n`],
    },

    // ======================================================== World 2: Borrowing
    {
        id: "borrow-arg",
        world: 2,
        icon: "👀",
        title: "Lend it with &",
        story: "`&s` makes a reference: you look at the String without owning it. The function wants a &String, but main gives it a String.",
        goal: "Make the call match the function.",
        hint: "Write length(&s).",
        why: "&s creates a reference to s. The function gets a view and s keeps its owner.",
        learned: "A & in front of a value borrows it. The type changes from String to &String.",
        quiz: { question: "What does `&s` give you?", options: ["A reference. s keeps its value.", "A copy of s", "s with a new owner"], answer: 0 },
        expect: "E0308",
        starter: `fn length(s: &String) -> usize {
    s.len()
}

fn main() {
    let s = String::from("hello");
    let n = length(s);
    println!("{} has {} letters", s, n);
}
`,
        solution: `fn length(s: &String) -> usize {
    s.len()
}

fn main() {
    let s = String::from("hello");
    let n = length(&s);
    println!("{} has {} letters", s, n);
}
`,
        alts: [],
        keep: [println('println!\\("\\{\\} has \\{\\} letters", s, n\\)'), { re: /fn length\(s: &/, why: "Keep length taking a reference." }],
        wrong: [`fn length(s: String) -> usize {\n    s.len()\n}\n\nfn main() {\n    let s = String::from("hello");\n    let n = length(s);\n    println!("{} has {} letters", s, n);\n}\n`],
    },
    {
        id: "borrow-then-write",
        world: 2,
        icon: "⏱",
        title: "A borrow ends at its last use",
        story: "Rust does not keep a borrow alive until the end of the block. It ends at the last place the reference is used. Here r1 is used after the String changes.",
        goal: "Print r1 and the changed score without an error.",
        hint: "Use r1 before score.push_str, then print score at the end.",
        why: "Once r1 is no longer used, the borrow is over and score may change. This is called a non-lexical lifetime.",
        learned: "A borrow lasts from its creation to its last use, not to the end of the block.",
        quiz: { question: "When does a borrow end?", options: ["At the last use of the reference", "At the end of the function", "At the next blank line"], answer: 0 },
        expect: "E0502",
        starter: `fn main() {
    let mut score = String::from("10");
    let r1 = &score;
    score.push_str("0");
    println!("{} {}", r1, score);
}
`,
        solution: `fn main() {
    let mut score = String::from("10");
    let r1 = &score;
    println!("{}", r1);
    score.push_str("0");
    println!("{}", score);
}
`,
        alts: [],
        keep: [{ re: /let r1 = &score;/, why: "Keep the borrow r1." }, { re: /score\.push_str\("0"\)/, why: "Keep changing the score." }, println("println!\\([^)]*r1"), println("println!\\([^)]*score")],
        wrong: [`fn main() {\n    let mut score = String::from("10");\n    score.push_str("0");\n    println!("{}", score);\n}\n`],
    },
    {
        id: "move-borrowed",
        world: 2,
        icon: "🔒",
        title: "Cannot move what is borrowed",
        story: "While someone is looking at a value through a reference, you may not move the value away. The reference would point at nothing.",
        goal: "Print r and t without an error.",
        hint: "Print r first. After that the borrow is over and you can move s.",
        why: "Moving s while r is still needed would leave r dangling. Finish with r, then move.",
        learned: "You cannot move or drop a value while a reference to it is still going to be used.",
        quiz: { question: "Why is `let t = s;` an error while r is used later?", options: ["r would point to a moved value", "t is a bad name", "Strings cannot be moved"], answer: 0 },
        expect: "E0505",
        starter: `fn main() {
    let s = String::from("book");
    let r = &s;
    let t = s;
    println!("{} {}", r, t);
}
`,
        solution: `fn main() {
    let s = String::from("book");
    let r = &s;
    println!("{}", r);
    let t = s;
    println!("{}", t);
}
`,
        alts: [`fn main() {\n    let s = String::from("book");\n    let r = &s;\n    let t = r.clone();\n    println!("{} {}", r, t);\n}\n`],
        keep: [{ re: /let r = &s;/, why: "Keep the reference r." }, println("println!\\([^)]*\\br\\b"), println("println!\\([^)]*\\bt\\b")],
        wrong: [`fn main() {\n    let s = String::from("book");\n    let t = s;\n    println!("{}", t);\n}\n`],
    },
    {
        id: "assign-borrowed",
        world: 2,
        icon: "📝",
        title: "No overwriting a borrowed value",
        story: "Changing a variable while a reference to it is alive is not allowed either. The reader would see the value change under its feet.",
        goal: "Show the old level through r, then set level to 2.",
        hint: "Print r before the assignment.",
        why: "r is only needed before the assignment, so its borrow ends first.",
        learned: "You cannot assign to a value while a live borrow exists. End the borrow first.",
        quiz: { question: "What is the problem with `level = 2;` here?", options: ["r is still borrowing level", "level is not a number", "2 is too small"], answer: 0 },
        expect: "E0506",
        starter: `fn main() {
    let mut level = 1;
    let r = &level;
    level = 2;
    println!("{} {}", r, level);
}
`,
        solution: `fn main() {
    let mut level = 1;
    let r = &level;
    println!("{}", r);
    level = 2;
    println!("{}", level);
}
`,
        alts: [],
        keep: [{ re: /level = 2;/, why: "Keep setting the level to 2." }, { re: /let r = &level;/, why: "Keep the borrow r." }, println("println!\\([^)]*\\br\\b")],
        wrong: [`fn main() {\n    let mut level = 1;\n    level = 2;\n    println!("{}", level);\n}\n`],
    },

    // ======================================================== World 3: Mutable borrows
    {
        id: "need-mut",
        world: 3,
        icon: "🔧",
        title: "mut means you may change it",
        story: "Variables are read-only unless you write `mut`. Pushing onto a Vec changes it, so the variable must be mut.",
        goal: "Push 3 onto the Vec and print it.",
        hint: "Write let mut v.",
        why: "`mut` is the permission slip for changing a value.",
        learned: "Bindings are immutable by default. Add `mut` to change a value.",
        quiz: { question: "How do you let a variable change?", options: ["let mut v = ...", "let v! = ...", "mut let v = ..."], answer: 0 },
        expect: "E0596",
        starter: `fn main() {
    let v = vec![1, 2];
    v.push(3);
    println!("{:?}", v);
}
`,
        solution: `fn main() {
    let mut v = vec![1, 2];
    v.push(3);
    println!("{:?}", v);
}
`,
        alts: [],
        keep: [{ re: /v\.push\(3\)/, why: "Keep pushing the 3." }, println('println!\\("\\{:\\?\\}", v\\)')],
        wrong: [`fn main() {\n    let v = vec![1, 2, 3];\n    println!("{:?}", v);\n}\n`],
    },
    {
        id: "mut-param",
        world: 3,
        icon: "🖊",
        title: "Lend it for changes",
        story: "A &Vec is read-only. To let a function change your Vec you lend it with &mut. Both the function and the call must say so.",
        goal: "Make add_one change the caller's Vec.",
        hint: "Change the parameter to &mut Vec<i32> and call add_one(&mut v).",
        why: "&mut is a mutable borrow. It lets the function push to your Vec, and it ends when the function returns.",
        learned: "&T is a read-only view. &mut T is a view you may change through.",
        quiz: { question: "A function must push onto your Vec. What do you pass?", options: ["&mut v", "&v", "v.clone()"], answer: 0 },
        expect: "E0596",
        starter: `fn add_one(list: &Vec<i32>) {
    list.push(1);
}

fn main() {
    let mut v = vec![0];
    add_one(&v);
    println!("{:?}", v);
}
`,
        solution: `fn add_one(list: &mut Vec<i32>) {
    list.push(1);
}

fn main() {
    let mut v = vec![0];
    add_one(&mut v);
    println!("{:?}", v);
}
`,
        alts: [],
        keep: [{ re: /list\.push\(1\)/, why: "Keep pushing inside add_one." }, println('println!\\("\\{:\\?\\}", v\\)'), { re: /add_one\(&/, why: "Keep calling add_one with a reference." }],
        wrong: [`fn add_one(list: &Vec<i32>) {\n    println!("{}", list.len());\n}\n\nfn main() {\n    let mut v = vec![0];\n    add_one(&v);\n    println!("{:?}", v);\n}\n`],
    },
    {
        id: "two-mut",
        world: 3,
        icon: "✌",
        title: "One writer at a time",
        story: "Two &mut borrows of the same value at once would let two writers fight. Rust allows only one.",
        goal: "Add \"b\" and \"c\" to the String and print it.",
        hint: "Finish with r1 before you create r2.",
        why: "r1 is done after its push_str, so its borrow ends and r2 may start.",
        learned: "Only one &mut borrow of a value can be alive at a time.",
        quiz: { question: "How many live &mut borrows of one value are allowed?", options: ["One", "Two", "As many as you like"], answer: 0 },
        expect: "E0499",
        starter: `fn main() {
    let mut s = String::from("a");
    let r1 = &mut s;
    let r2 = &mut s;
    r1.push_str("b");
    r2.push_str("c");
    println!("{}", s);
}
`,
        solution: `fn main() {
    let mut s = String::from("a");
    let r1 = &mut s;
    r1.push_str("b");
    let r2 = &mut s;
    r2.push_str("c");
    println!("{}", s);
}
`,
        alts: [],
        keep: [{ re: /r1\.push_str\("b"\)/, why: "Keep r1.push_str(\"b\")." }, { re: /r2\.push_str\("c"\)/, why: "Keep r2.push_str(\"c\")." }, println('println!\\("\\{\\}", s\\)')],
        wrong: [`fn main() {\n    let mut s = String::from("a");\n    s.push_str("b");\n    s.push_str("c");\n    println!("{}", s);\n}\n`],
    },
    {
        id: "loop-push",
        world: 3,
        icon: "♻",
        title: "Changing a Vec while looping",
        story: "A loop over &nums holds a shared borrow until the loop ends. Pushing to nums inside needs &mut. A Vec could move its memory and break the loop.",
        goal: "Push the double of every number onto nums, then print nums.",
        hint: "Loop over the indexes: for i in 0..nums.len(), and read nums[i] first.",
        why: "`0..nums.len()` is computed once and holds no borrow. Reading nums[i] into a number ends its borrow at once.",
        learned: "You cannot change a collection while you loop over a reference to it.",
        quiz: { question: "Why can't you push to a Vec inside `for n in &nums`?", options: ["The loop still borrows it", "push is slow", "n is a String"], answer: 0 },
        expect: "E0502",
        starter: `fn main() {
    let mut nums = vec![1, 2, 3];
    for n in &nums {
        nums.push(*n * 2);
    }
    println!("{:?}", nums);
}
`,
        solution: `fn main() {
    let mut nums = vec![1, 2, 3];
    for i in 0..nums.len() {
        let n = nums[i];
        nums.push(n * 2);
    }
    println!("{:?}", nums);
}
`,
        alts: [`fn main() {\n    let mut nums = vec![1, 2, 3];\n    let mut more = Vec::new();\n    for n in &nums {\n        more.push(*n * 2);\n    }\n    for m in more {\n        nums.push(m);\n    }\n    println!("{:?}", nums);\n}\n`],
        keep: [{ re: /nums\.push\(/, why: "Keep pushing onto nums." }, println('println!\\("\\{:\\?\\}", nums\\)'), { re: /for /, why: "Keep a loop." }],
        wrong: [`fn main() {\n    let mut nums = vec![1, 2, 3];\n    nums.push(2);\n    println!("{:?}", nums);\n}\n`],
    },
    {
        id: "first-elem",
        world: 3,
        icon: "🥇",
        title: "A reference into a Vec",
        story: "`&v[0]` is a reference into the Vec's memory. Pushing may move that memory to a bigger place, so Rust blocks the push while the reference is alive.",
        goal: "Print the first element and push 40.",
        hint: "Copy the number out with `let first = v[0];` or print before the push.",
        why: "An i32 is Copy. `v[0]` copies it, and the copy does not depend on the Vec any more.",
        learned: "A reference into a Vec stops you from changing the Vec. Copy the value out when you can.",
        quiz: { question: "Why is `v.push(40)` rejected while `first = &v[0]` is used later?", options: ["push may move the Vec's memory", "40 is too big", "v is empty"], answer: 0 },
        expect: "E0502",
        starter: `fn main() {
    let mut v = vec![10, 20, 30];
    let first = &v[0];
    v.push(40);
    println!("first is {}", first);
}
`,
        solution: `fn main() {
    let mut v = vec![10, 20, 30];
    let first = v[0];
    v.push(40);
    println!("first is {}", first);
}
`,
        alts: [`fn main() {\n    let mut v = vec![10, 20, 30];\n    let first = &v[0];\n    println!("first is {}", first);\n    v.push(40);\n}\n`],
        keep: [{ re: /v\.push\(40\)/, why: "Keep pushing 40." }, println('println!\\("first is \\{\\}", first\\)')],
        wrong: [`fn main() {\n    let mut v = vec![10, 20, 30];\n    v.push(40);\n    println!("first is {}", 10);\n}\n`],
    },

    // ======================================================== World 4: Slices
    {
        id: "slice-clear",
        world: 4,
        icon: "🔪",
        title: "A slice borrows the String",
        story: "prefix() returns &str: a view into the String. As long as you still use that view, the String must not change.",
        goal: "Print the prefix, then clear the String.",
        hint: "Print p before s.clear().",
        why: "The slice p points into s. clear() would empty s under it, so Rust makes you finish with p first.",
        learned: "A slice (&str) is a borrow of part of a String. The String cannot change while the slice is in use.",
        quiz: { question: "What is a &str slice of a String?", options: ["A borrowed view of part of it", "A new String", "A number"], answer: 0 },
        expect: "E0502",
        starter: `fn prefix(s: &String) -> &str {
    &s[0..2]
}

fn main() {
    let mut s = String::from("hello world");
    let p = prefix(&s);
    s.clear();
    println!("{}", p);
}
`,
        solution: `fn prefix(s: &String) -> &str {
    &s[0..2]
}

fn main() {
    let mut s = String::from("hello world");
    let p = prefix(&s);
    println!("{}", p);
    s.clear();
}
`,
        alts: [`fn prefix(s: &String) -> String {\n    s[0..2].to_string()\n}\n\nfn main() {\n    let mut s = String::from("hello world");\n    let p = prefix(&s);\n    s.clear();\n    println!("{}", p);\n}\n`],
        keep: [{ re: /s\.clear\(\)/, why: "Keep clearing the String." }, println('println!\\("\\{\\}", p\\)')],
        wrong: [`fn prefix(s: &String) -> &str {\n    &s[0..2]\n}\n\nfn main() {\n    let mut s = String::from("hello world");\n    s.clear();\n    println!("{}", s);\n}\n`],
    },
    {
        id: "slice-type",
        world: 4,
        icon: "🏷",
        title: "The type of a slice",
        story: "Slicing a String with &s[0..2] gives a &str, not a &String. The annotation on `part` says the wrong thing.",
        goal: "Make the type of `part` match what the slice really is.",
        hint: "A slice of a String is &str.",
        why: "&str is the type of text views. &String is a view of a whole String.",
        learned: "&s[a..b] on a String has type &str. Use &str for function parameters that only read text.",
        quiz: { question: "What is the type of &s[0..2] when s is a String?", options: ["&str", "&String", "String"], answer: 0 },
        expect: "E0308",
        starter: `fn main() {
    let s = String::from("hello");
    let part: &String = &s[0..2];
    println!("{}", part);
}
`,
        solution: `fn main() {
    let s = String::from("hello");
    let part: &str = &s[0..2];
    println!("{}", part);
}
`,
        alts: [`fn main() {\n    let s = String::from("hello");\n    let part = &s[0..2];\n    println!("{}", part);\n}\n`],
        keep: [{ re: /&s\[0\.\.2\]/, why: "Keep slicing s[0..2]." }, println('println!\\("\\{\\}", part\\)')],
        wrong: [`fn main() {\n    let s = String::from("hello");\n    let part: &String = &s;\n    println!("{}", part);\n}\n`],
    },
    {
        id: "slice-param",
        world: 4,
        icon: "🧵",
        title: "Take &str, accept both",
        story: "A function that takes &String only accepts Strings. A function that takes &str accepts a String (as &s) and also plain text like \"hi\".",
        goal: "Make shout_len work for the String and for the literal.",
        hint: "Change the parameter type to &str.",
        why: "Text in quotes is a &str already. &String turns into &str automatically, so &str takes both.",
        learned: "Prefer &str over &String in parameters. It accepts more callers.",
        quiz: { question: "Which parameter accepts both a String and \"hi\"?", options: ["&str", "&String", "String"], answer: 0 },
        expect: "E0308",
        starter: `fn shout_len(s: &String) -> usize {
    s.len()
}

fn main() {
    let owned = String::from("hello");
    println!("{}", shout_len(&owned));
    println!("{}", shout_len("hi"));
}
`,
        solution: `fn shout_len(s: &str) -> usize {
    s.len()
}

fn main() {
    let owned = String::from("hello");
    println!("{}", shout_len(&owned));
    println!("{}", shout_len("hi"));
}
`,
        alts: [],
        keep: [{ re: /shout_len\(&owned\)/, why: "Keep both calls." }, { re: /shout_len\("hi"\)/, why: "Keep both calls." }],
        wrong: [`fn shout_len(s: &String) -> usize {\n    s.len()\n}\n\nfn main() {\n    let owned = String::from("hello");\n    println!("{}", shout_len(&owned));\n    println!("{}", shout_len(&String::from("hi")));\n}\n`],
    },

    // ======================================================== World 5: Structs
    {
        id: "self-ref-mut",
        world: 5,
        icon: "🔨",
        title: "&self cannot change fields",
        story: "A method with &self borrows the struct read-only. Changing a field needs &mut self.",
        goal: "Let bump change the counter.",
        hint: "Write fn bump(&mut self). Then main needs `let mut c`, and it has it.",
        why: "&mut self gives the method the right to change the struct, for the duration of the call.",
        learned: "&self reads, &mut self changes, self consumes.",
        quiz: { question: "A method must change a field. Which receiver?", options: ["&mut self", "&self", "self: &str"], answer: 0 },
        expect: "E0594",
        starter: `struct Counter {
    n: i32,
}

impl Counter {
    fn bump(&self) {
        self.n += 1;
    }
}

fn main() {
    let mut c = Counter { n: 0 };
    c.bump();
    println!("{}", c.n);
}
`,
        solution: `struct Counter {
    n: i32,
}

impl Counter {
    fn bump(&mut self) {
        self.n += 1;
    }
}

fn main() {
    let mut c = Counter { n: 0 };
    c.bump();
    println!("{}", c.n);
}
`,
        alts: [],
        keep: [{ re: /self\.n \+= 1/, why: "Keep changing self.n." }, println('println!\\("\\{\\}", c\\.n\\)'), { re: /c\.bump\(\)/, why: "Keep calling bump." }],
        wrong: [`struct Counter {\n    n: i32,\n}\n\nimpl Counter {\n    fn bump(&self) {\n        println!("{}", self.n);\n    }\n}\n\nfn main() {\n    let mut c = Counter { n: 0 };\n    c.bump();\n    println!("{}", c.n);\n}\n`],
    },
    {
        id: "call-needs-mut",
        world: 5,
        icon: "🔑",
        title: "The caller needs mut too",
        story: "bump takes &mut self. To lend a variable mutably, the variable itself must be declared mut.",
        goal: "Call bump on the counter.",
        hint: "Write let mut c.",
        why: "You can only take a &mut of something that is mut.",
        learned: "To call a &mut self method, the variable must be mut.",
        quiz: { question: "What does calling a &mut self method need from the variable?", options: ["It must be declared mut", "It must be Copy", "It must be static"], answer: 0 },
        expect: "E0596",
        starter: `struct Counter {
    n: i32,
}

impl Counter {
    fn bump(&mut self) {
        self.n += 1;
    }
}

fn main() {
    let c = Counter { n: 0 };
    c.bump();
    println!("{}", c.n);
}
`,
        solution: `struct Counter {
    n: i32,
}

impl Counter {
    fn bump(&mut self) {
        self.n += 1;
    }
}

fn main() {
    let mut c = Counter { n: 0 };
    c.bump();
    println!("{}", c.n);
}
`,
        alts: [],
        keep: [{ re: /c\.bump\(\)/, why: "Keep calling bump." }, println('println!\\("\\{\\}", c\\.n\\)'), { re: /&mut self/, why: "Keep bump taking &mut self." }],
        wrong: [`struct Counter {\n    n: i32,\n}\n\nimpl Counter {\n    fn bump(&mut self) {\n        self.n += 1;\n    }\n}\n\nfn main() {\n    let c = Counter { n: 0 };\n    println!("{}", c.n);\n}\n`],
    },
    {
        id: "self-consume",
        world: 5,
        icon: "🍽",
        title: "A method that eats self",
        story: "A method with plain `self` takes ownership of the struct. After the call, the struct is gone.",
        goal: "Get the name and still print u.name.",
        hint: "Make into_name take &self and return a clone of the name.",
        why: "&self lends the struct to the method. The clone gives the caller its own String.",
        learned: "A method that takes `self` consumes the value. Use &self when the caller still needs it.",
        quiz: { question: "After calling a method with `self`, can you use the struct again?", options: ["No. It was moved.", "Yes, always", "Only its numbers"], answer: 0 },
        expect: "E0382",
        starter: `struct User {
    name: String,
}

impl User {
    fn into_name(self) -> String {
        self.name
    }
}

fn main() {
    let u = User { name: String::from("Ann") };
    let n = u.into_name();
    println!("{} {}", n, u.name);
}
`,
        solution: `struct User {
    name: String,
}

impl User {
    fn into_name(&self) -> String {
        self.name.clone()
    }
}

fn main() {
    let u = User { name: String::from("Ann") };
    let n = u.into_name();
    println!("{} {}", n, u.name);
}
`,
        alts: [],
        keep: [println('println!\\("\\{\\} \\{\\}", n, u\\.name\\)'), { re: /u\.into_name\(\)/, why: "Keep calling into_name." }],
        wrong: [`struct User {\n    name: String,\n}\n\nimpl User {\n    fn into_name(self) -> String {\n        self.name\n    }\n}\n\nfn main() {\n    let u = User { name: String::from("Ann") };\n    let n = u.into_name();\n    println!("{}", n);\n}\n`],
    },
    {
        id: "disjoint-fields",
        world: 5,
        icon: "🧩",
        title: "Borrow the fields, not the whole",
        story: "Rust can see that p.name and p.score are different places. Borrowing two fields mutably is fine. Borrowing a field and then the whole struct is not.",
        goal: "Grow the name and raise the score.",
        hint: "Borrow only the field you need: let s = &mut p.score;",
        why: "Two borrows of different fields do not overlap, so they can both be alive.",
        learned: "Borrowing separate fields is fine. Borrowing the whole struct overlaps all of its fields.",
        quiz: { question: "Can you hold &mut p.name and &mut p.score at once?", options: ["Yes, they are different places", "No, never", "Only if both are Strings"], answer: 0 },
        expect: "E0499",
        starter: `struct Player {
    name: String,
    score: i32,
}

fn main() {
    let mut p = Player { name: String::from("Ann"), score: 0 };
    let n = &mut p.name;
    let all = &mut p;
    all.score += 1;
    n.push_str("!");
    println!("{} {}", p.name, p.score);
}
`,
        solution: `struct Player {
    name: String,
    score: i32,
}

fn main() {
    let mut p = Player { name: String::from("Ann"), score: 0 };
    let n = &mut p.name;
    let s = &mut p.score;
    *s += 1;
    n.push_str("!");
    println!("{} {}", p.name, p.score);
}
`,
        alts: [],
        keep: [{ re: /n\.push_str\("!"\)/, why: "Keep growing the name." }, println('println!\\("\\{\\} \\{\\}", p\\.name, p\\.score\\)'), { re: /\+= 1/, why: "Keep raising the score." }],
        wrong: [`struct Player {\n    name: String,\n    score: i32,\n}\n\nfn main() {\n    let mut p = Player { name: String::from("Ann"), score: 0 };\n    p.score += 1;\n    println!("{} {}", p.name, p.score);\n}\n`],
    },

    // ======================================================== World 6: Lifetimes
    {
        id: "dangling",
        world: 6,
        icon: "💨",
        title: "Does not live long enough",
        story: "x lives only inside the inner braces. r is used after them, but it points to x, which is already gone.",
        goal: "Print the number without a dangling reference.",
        hint: "Declare x in the outer scope, or print r inside the braces.",
        why: "A reference must not outlive the value. Giving x a longer life fixes it.",
        learned: "A reference cannot outlive the value it points to. The value must live at least as long as every use.",
        quiz: { question: "Where does x die in this program?", options: ["At the inner closing brace", "At the end of main", "At println!"], answer: 0 },
        expect: "E0597",
        starter: `fn main() {
    let r;
    {
        let x = 5;
        r = &x;
    }
    println!("r is {}", r);
}
`,
        solution: `fn main() {
    let x = 5;
    let r;
    {
        r = &x;
    }
    println!("r is {}", r);
}
`,
        alts: [`fn main() {\n    let r;\n    {\n        let x = 5;\n        r = &x;\n        println!("r is {}", r);\n    }\n}\n`],
        keep: [println('println!\\("r is \\{\\}", r\\)'), { re: /r = &x/, why: "Keep making r point at x." }],
        wrong: [`fn main() {\n    let r;\n    {\n        let x = 5;\n        r = x;\n    }\n    println!("r is {}", r);\n}\n`],
    },
    {
        id: "longest-lifetime",
        world: 6,
        icon: "🏷",
        title: "Which one does it come from?",
        story: "longest returns one of its two inputs. The compiler cannot tell which, so you must say how long the result is good for with a lifetime name like 'a.",
        goal: "Give longest the lifetime it needs.",
        hint: "Write fn longest<'a>(x: &'a str, y: &'a str) -> &'a str.",
        why: "The 'a says: the result lives as long as both inputs. The caller then knows how long it may use it.",
        learned: "A lifetime name ties the lifetimes of inputs and output together. It does not change how long anything lives.",
        quiz: { question: "What does <'a> in `fn f<'a>(x: &'a str) -> &'a str` do?", options: ["Names a lifetime that links input and output", "Makes x live longer", "Makes x mutable"], answer: 0 },
        expect: "E0106",
        starter: `fn longest(x: &str, y: &str) -> &str {
    if x.len() > y.len() {
        x
    } else {
        y
    }
}

fn main() {
    let a = String::from("long string");
    let b = String::from("short");
    println!("{}", longest(&a, &b));
}
`,
        solution: `fn longest<'a>(x: &'a str, y: &'a str) -> &'a str {
    if x.len() > y.len() {
        x
    } else {
        y
    }
}

fn main() {
    let a = String::from("long string");
    let b = String::from("short");
    println!("{}", longest(&a, &b));
}
`,
        alts: [],
        keep: [{ re: /fn longest/, why: "Keep the function longest." }, println('println!\\("\\{\\}", longest\\(&a, &b\\)\\)'), { re: /x\.len\(\) > y\.len\(\)/, why: "Keep comparing the lengths." }],
        wrong: [`fn longest(x: &str, y: &str) -> String {\n    String::from("none")\n}\n\nfn main() {\n    let a = String::from("long string");\n    let b = String::from("short");\n    println!("{}", longest(&a, &b));\n}\n`],
    },
    {
        id: "longest-scope",
        world: 6,
        icon: "🧪",
        title: "The shorter life wins",
        story: "With one 'a on both inputs, the result is only good while both inputs are alive. b dies at the inner brace, but the result is used after it.",
        goal: "Print the longest word without using a dead String.",
        hint: "Print the result inside the braces, before b dies.",
        why: "The result may live only as long as the shorter-lived input.",
        learned: "With one lifetime 'a on two inputs, the result lasts as long as the shorter-lived input.",
        quiz: { question: "fn longest<'a>(x: &'a str, y: &'a str) -> &'a str. How long can you use the result?", options: ["While both inputs are alive", "As long as x", "Forever"], answer: 0 },
        expect: "E0597",
        starter: `fn longest<'a>(x: &'a str, y: &'a str) -> &'a str {
    if x.len() > y.len() {
        x
    } else {
        y
    }
}

fn main() {
    let a = String::from("long string");
    let result;
    {
        let b = String::from("short");
        result = longest(a.as_str(), b.as_str());
    }
    println!("{}", result);
}
`,
        solution: `fn longest<'a>(x: &'a str, y: &'a str) -> &'a str {
    if x.len() > y.len() {
        x
    } else {
        y
    }
}

fn main() {
    let a = String::from("long string");
    let result;
    {
        let b = String::from("short");
        result = longest(a.as_str(), b.as_str());
        println!("{}", result);
    }
}
`,
        alts: [`fn longest<'a>(x: &'a str, y: &'a str) -> &'a str {\n    if x.len() > y.len() {\n        x\n    } else {\n        y\n    }\n}\n\nfn main() {\n    let a = String::from("long string");\n    let b = String::from("short");\n    let result;\n    {\n        result = longest(a.as_str(), b.as_str());\n    }\n    println!("{}", result);\n}\n`],
        keep: [println('println!\\("\\{\\}", result\\)'), { re: /longest\(a\.as_str\(\), b\.as_str\(\)\)/, why: "Keep calling longest on a and b." }],
        wrong: [`fn longest<'a>(x: &'a str, y: &'a str) -> &'a str {\n    if x.len() > y.len() {\n        x\n    } else {\n        y\n    }\n}\n\nfn main() {\n    let a = String::from("long string");\n    let result;\n    {\n        result = a.as_str();\n    }\n    println!("{}", result);\n}\n`],
    },
    {
        id: "dangle",
        world: 6,
        icon: "🪂",
        title: "Returning a reference to a local",
        story: "dangle makes a String inside and returns a reference to it. But the String is dropped when the function ends. There is nothing for the reference to point to.",
        goal: "Make dangle give the caller a String that exists.",
        hint: "Return the String itself, not a reference to it.",
        why: "Returning the String moves ownership to the caller. Nothing is dropped.",
        learned: "Never return a reference to a local variable. Return the owned value instead.",
        quiz: { question: "What should dangle() return instead of &String?", options: ["String", "&mut String", "&&String"], answer: 0 },
        expect: "E0106",
        starter: `fn dangle() -> &String {
    let s = String::from("hi");
    &s
}

fn main() {
    let r = dangle();
    println!("{}", r);
}
`,
        solution: `fn dangle() -> String {
    let s = String::from("hi");
    s
}

fn main() {
    let r = dangle();
    println!("{}", r);
}
`,
        alts: [],
        keep: [{ re: /fn dangle\(\)/, why: "Keep the function dangle." }, println('println!\\("\\{\\}", r\\)'), { re: /String::from\("hi"\)/, why: "Keep making the String inside." }],
        wrong: [`fn dangle() -> &'static String {\n    let s = String::from("hi");\n    &s\n}\n\nfn main() {\n    let r = dangle();\n    println!("{}", r);\n}\n`],
    },
    {
        id: "struct-lifetime",
        world: 6,
        icon: "📌",
        title: "A struct that holds a reference",
        story: "A struct field of type &str borrows text owned by someone else. The struct needs a lifetime name so Rust knows it cannot outlive that text.",
        goal: "Make the struct Excerpt compile.",
        hint: "Write struct Excerpt<'a> { part: &'a str }.",
        why: "The 'a says: an Excerpt lives no longer than the text it borrows.",
        learned: "A struct that holds a reference needs a lifetime parameter, e.g. struct Excerpt<'a> { part: &'a str }.",
        quiz: { question: "Why does `struct Excerpt { part: &str }` fail?", options: ["The reference has no lifetime name", "&str is too long", "Structs cannot have text"], answer: 0 },
        expect: "E0106",
        starter: `struct Excerpt {
    part: &str,
}

fn main() {
    let novel = String::from("Call me. Some years ago");
    let e = Excerpt { part: novel.as_str() };
    println!("{}", e.part);
}
`,
        solution: `struct Excerpt<'a> {
    part: &'a str,
}

fn main() {
    let novel = String::from("Call me. Some years ago");
    let e = Excerpt { part: novel.as_str() };
    println!("{}", e.part);
}
`,
        alts: [],
        keep: [{ re: /struct Excerpt/, why: "Keep the struct Excerpt." }, { re: /part: &/, why: "Keep the field as a reference." }, println('println!\\("\\{\\}", e\\.part\\)')],
        wrong: [`struct Excerpt {\n    part: String,\n}\n\nfn main() {\n    let novel = String::from("Call me. Some years ago");\n    let e = Excerpt { part: novel };\n    println!("{}", e.part);\n}\n`],
    },
    {
        id: "explicit-lifetime",
        world: 6,
        icon: "🔗",
        title: "Both inputs need the name",
        story: "pick returns y in one case. Only x has the lifetime 'a, so y might not live as long as the result needs.",
        goal: "Make pick compile and keep returning x or y.",
        hint: "Give y the same lifetime: y: &'a str.",
        why: "Now both inputs promise to live as long as 'a, so returning either one is safe.",
        learned: "Every input that can flow into the result needs the result's lifetime.",
        quiz: { question: "If the result may be x or y, what must be true?", options: ["Both have the result's lifetime", "Only x has it", "Neither needs one"], answer: 0 },
        expect: "E0621",
        starter: `fn pick<'a>(x: &'a str, y: &str) -> &'a str {
    if x.len() > 3 {
        x
    } else {
        y
    }
}

fn main() {
    let a = String::from("abcd");
    let b = String::from("xy");
    println!("{}", pick(&a, &b));
}
`,
        solution: `fn pick<'a>(x: &'a str, y: &'a str) -> &'a str {
    if x.len() > 3 {
        x
    } else {
        y
    }
}

fn main() {
    let a = String::from("abcd");
    let b = String::from("xy");
    println!("{}", pick(&a, &b));
}
`,
        alts: [],
        keep: [{ re: /y/, why: "Keep y." }, println('println!\\("\\{\\}", pick\\(&a, &b\\)\\)'), { re: /\{\s*x\s*\}\s*else\s*\{\s*y\s*\}/, why: "Keep returning x or y." }],
        wrong: [`fn pick<'a>(x: &'a str, y: &str) -> &'a str {\n    x\n}\n\nfn main() {\n    let a = String::from("abcd");\n    let b = String::from("xy");\n    println!("{}", pick(&a, &b));\n}\n`],
    },

    // ======================================================== World 7: Smart pointers
    {
        id: "box-move",
        world: 7,
        icon: "📦",
        title: "A Box has one owner",
        story: "Box::new puts a value on the heap. The Box owns it, and ownership moves with the Box, just like a String.",
        goal: "Use the number through both c and b.",
        hint: "Borrow the Box: let c = &b; or clone it.",
        why: "A Box is an owner. `let c = b;` moves it. A reference just looks.",
        learned: "A Box owns one heap value and moves like any owner. * reads through it.",
        quiz: { question: "How many owners does a Box<T> have?", options: ["One", "Two", "As many as clones of the pointer"], answer: 0 },
        expect: "E0382",
        starter: `fn main() {
    let b = Box::new(5);
    let c = b;
    println!("{} {}", b, c);
}
`,
        solution: `fn main() {
    let b = Box::new(5);
    let c = &b;
    println!("{} {}", b, c);
}
`,
        alts: [`fn main() {\n    let b = Box::new(5);\n    let c = b.clone();\n    println!("{} {}", b, c);\n}\n`],
        keep: [{ re: /Box::new\(5\)/, why: "Keep the Box." }, println('println!\\("\\{\\} \\{\\}", b, c\\)')],
        wrong: [`fn main() {\n    let b = Box::new(5);\n    let c = b;\n    println!("{}", c);\n}\n`],
    },
    {
        id: "box-deref",
        world: 7,
        icon: "⭐",
        title: "Reach inside with *",
        story: "A Box<i32> is not an i32. To get the number inside you dereference with *.",
        goal: "Put the number inside the Box into n.",
        hint: "Write let n: i32 = *b;",
        why: "*b reads the value the Box points to. i32 is Copy, so b stays usable.",
        learned: "* follows a pointer to the value behind it. It works on &T, &mut T, Box and Rc.",
        quiz: { question: "What does *b give for b: Box<i32>?", options: ["The i32 inside", "The address", "A new Box"], answer: 0 },
        expect: "E0308",
        starter: `fn main() {
    let b = Box::new(41);
    let n: i32 = b;
    println!("{}", n + 1);
}
`,
        solution: `fn main() {
    let b = Box::new(41);
    let n: i32 = *b;
    println!("{}", n + 1);
}
`,
        alts: [],
        keep: [{ re: /Box::new\(41\)/, why: "Keep the Box." }, { re: /\*b/, why: "Read the number through the Box with *b." }, println('println!\\("\\{\\}", n \\+ 1\\)')],
        wrong: [`fn main() {\n    let b = Box::new(41);\n    let n: i32 = 41;\n    println!("{}", n + 1);\n}\n`],
    },
    {
        id: "rc-share",
        world: 7,
        icon: "🤝",
        title: "Rc: many owners",
        story: "Rc is a reference-counted pointer. Rc::clone does not copy the data. It adds an owner and bumps a counter. The data is freed when the last owner goes away.",
        goal: "Make a and b share one value, and print the owner count.",
        hint: "Write let b = Rc::clone(&a); then Rc::strong_count(&a) is 2.",
        why: "Rc::clone is cheap. It only adds one to the count, and both names point at one String.",
        learned: "Rc::clone adds an owner. Plain assignment of an Rc moves it like any other value.",
        quiz: { question: "What does Rc::clone(&a) copy?", options: ["Only the pointer and the count goes up", "The whole String", "Nothing, it moves a"], answer: 0 },
        expect: "E0382",
        starter: `use std::rc::Rc;

fn main() {
    let a = Rc::new(String::from("shared"));
    let b = a;
    println!("{} {}", a, b);
    println!("owners: {}", Rc::strong_count(&a));
}
`,
        solution: `use std::rc::Rc;

fn main() {
    let a = Rc::new(String::from("shared"));
    let b = Rc::clone(&a);
    println!("{} {}", a, b);
    println!("owners: {}", Rc::strong_count(&a));
}
`,
        alts: [],
        keep: [{ re: /Rc::new\(String::from\("shared"\)\)/, why: "Keep the Rc." }, println('println!\\("\\{\\} \\{\\}", a, b\\)'), println('Rc::strong_count\\(&a\\)')],
        wrong: [`use std::rc::Rc;\n\nfn main() {\n    let a = Rc::new(String::from("shared"));\n    println!("{}", a);\n    println!("owners: {}", Rc::strong_count(&a));\n}\n`],
    },
    {
        id: "rc-readonly",
        world: 7,
        icon: "🔐",
        title: "Rc is read-only",
        story: "Many owners could change the data at the same time, so Rc only gives read access. Real programs use RefCell for shared changes. This game does not cover it.",
        goal: "Get a number that is one more than a, without changing a.",
        hint: "Build a new Rc: let b = Rc::new(*a + 1);",
        why: "Reading through an Rc is fine. Writing is not, so make a new value instead.",
        learned: "An Rc only gives shared read access. To change shared data you need RefCell inside the Rc.",
        quiz: { question: "Why can't you write `*a += 1` on an Rc?", options: ["Other owners may be reading", "Rc is too small", "Numbers are Copy"], answer: 0 },
        expect: "E0594",
        starter: `use std::rc::Rc;

fn main() {
    let a = Rc::new(5);
    *a += 1;
    println!("{}", a);
}
`,
        solution: `use std::rc::Rc;

fn main() {
    let a = Rc::new(5);
    let b = Rc::new(*a + 1);
    println!("{} {}", a, b);
}
`,
        alts: [],
        keep: [{ re: /Rc::new\(5\)/, why: "Keep the Rc." }, println("println!\\([^)]*\\ba\\b")],
        wrong: [`use std::rc::Rc;\n\nfn main() {\n    let a = Rc::new(6);\n    println!("{}", a);\n}\n`],
    },
];

export const missions: Mission[] = raw.map((m, i) => {
    const n = m.quiz.options.length;
    const k = i % n;
    const options = m.quiz.options.map((_, j) => m.quiz.options[(j - k + n) % n]);
    return { ...m, quiz: { question: m.quiz.question, options: [...options], answer: (m.quiz.answer + k) % n } };
});

export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);

export type MissionResult = { passed: boolean; res: CheckResult; message: string };

const stripComments = (code: string) => code.replace(/\/\/[^\n]*/g, "");

/** Does this code solve the mission? It must compile, and still do what the mission is about. */
export function checkMission(m: Mission, code: string): MissionResult {
    const res = checkProgram(code);
    if (!res.ok) {
        const n = res.diags.length;
        return { passed: false, res, message: res.unsupported ? "The checker does not know this part of Rust. Try a simpler way." : `The compiler found ${n} error${n === 1 ? "" : "s"}. Read the message and fix the code.` };
    }
    const plain = stripComments(code);
    for (const k of m.keep) if (!k.re.test(plain)) return { passed: false, res, message: `It compiles, but the program changed too much. ${k.why}` };
    for (const f of m.forbid ?? []) if (f.re.test(plain)) return { passed: false, res, message: `It compiles, but ${f.why}` };
    return { passed: true, res, message: "It compiles. No errors." };
}
