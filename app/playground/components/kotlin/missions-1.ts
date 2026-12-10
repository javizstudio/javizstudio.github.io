// Kotlin Quest missions, part 1: basics, functions, null safety.
import { k, m, out, type KMission } from "./kit";

const fizz = (n: number) =>
    Array.from({ length: n }, (_, i) => {
        const x = i + 1;
        return x % 15 === 0 ? "FizzBuzz" : x % 3 === 0 ? "Fizz" : x % 5 === 0 ? "Buzz" : String(x);
    }).join("\n");

export const part1: KMission[] = [
    // ---------- World 0: basics ----------
    {
        id: "hello",
        world: 0,
        icon: "👋",
        title: "Hello, Kotlin",
        story: "Every Kotlin program starts in fun main(). There is no class around it and no semicolon at the end of a line. println prints a line. readln() reads a line that the user typed.",
        goal: "Read a name with readln() and print Hello, NAME! (for the name Ana: Hello, Ana!)",
        hint: "val name = readln()  then  println(\"Hello, $name!\")",
        learned: "fun main() is the entry point. println prints a line. readln() reads a line. A dollar sign puts a value inside a string.",
        java: "No class, no public static void main(String[] args), no semicolons. println is System.out.println.",
        quiz: { question: "What does a Kotlin program need to start running?", options: ["A fun main()", "A class with a static main", "A semicolon after each line"], answer: 0 },
        kind: "prog",
        starter: k`
fun main() {
    // Read a name, then greet it.
}
`,
        solution: k`
fun main() {
    val name = readln()
    println("Hello, §name!")
}
`,
        cases: [
            { stdin: "Ana", out: "Hello, Ana!" },
            { stdin: "Sam", out: "Hello, Sam!" },
        ],
        wrong: ['fun main() {\n    println("Hello, Ana!")\n}\n', 'fun main() {\n    val name = readln()\n    println("Hello, name!")\n}\n'],
        need: [{ re: /readln|readLine/, why: "Read the name with readln() instead of writing it in the code." }],
    },
    {
        id: "val-var",
        world: 0,
        icon: "📦",
        title: "val, var and numbers",
        story: "val makes a name that never changes. var makes one that can change. Kotlin works out the type for you (type inference). Int is a whole number, Double has a decimal point. Dividing two Ints gives a whole number.",
        goal: "Read two whole numbers a and b (one per line). Print three lines: sum=…, div=… (a / b as whole-number division) and exact=… (the exact answer as a Double).",
        hint: "val a = readln().toInt()  …  println(\"exact=${a.toDouble() / b}\")",
        learned: "Prefer val. Int / Int drops the fraction (7 / 2 is 3). Use toDouble() to get 3.5. Doubles always print with a decimal point (3.0).",
        java: "Same whole-number division as Java. There are no primitive types to choose from: Int is used like int and works like Integer. There is no automatic widening: val d: Double = 5 is an error, write 5.0.",
        quiz: { question: "What does println(7 / 2) print?", options: ["3", "3.5", "4"], answer: 0 },
        kind: "prog",
        starter: k`
fun main() {
    val a = readln().toInt()
    val b = readln().toInt()
    // print sum=..., div=..., exact=...
}
`,
        solution: k`
fun main() {
    val a = readln().toInt()
    val b = readln().toInt()
    println("sum=§{a + b}")
    println("div=§{a / b}")
    println("exact=§{a.toDouble() / b}")
}
`,
        cases: [
            { stdin: "7\n2", out: out("sum=9", "div=3", "exact=3.5") },
            { stdin: "10\n4", out: out("sum=14", "div=2", "exact=2.5") },
            { stdin: "9\n3", out: out("sum=12", "div=3", "exact=3.0") },
        ],
        wrong: ['fun main() {\n    val a = readln().toInt()\n    val b = readln().toInt()\n    println("sum=${a + b}")\n    println("div=${a / b}")\n    println("exact=${a / b}")\n}\n'],
        need: [{ re: /toDouble/, why: "Use toDouble() on one number to get the exact division." }],
    },
    {
        id: "templates",
        world: 0,
        icon: "🔤",
        title: "String templates and var",
        story: "Put $name or ${expression} inside a string and Kotlin fills it in. A var can be given a new value later with = or +=.",
        goal: "Read a name and an age. Print NAME is AGE. Then add 1 to the age (use a var) and print NAME will be AGE next year.",
        hint: "var age = readln().toInt()   age += 1   println(\"$name will be $age next year\")",
        learned: "Strings can hold $name and ${a + b}. A var can change; a val cannot. Trying to change a val is a compile error: Val cannot be reassigned.",
        java: "No String.format or + chains needed for simple text. A val is like a final variable.",
        quiz: { question: "What is ${2 + 3} inside a string?", options: ["A template that gives 5", "The text ${2 + 3}", "A syntax error"], answer: 0 },
        kind: "prog",
        starter: k`
fun main() {
    val name = readln()
    val age = readln().toInt()
    // print the two lines
}
`,
        solution: k`
fun main() {
    val name = readln()
    var age = readln().toInt()
    println("§name is §age")
    age += 1
    println("§name will be §age next year")
}
`,
        cases: [
            { stdin: "Ana\n30", out: out("Ana is 30", "Ana will be 31 next year") },
            { stdin: "Li\n9", out: out("Li is 9", "Li will be 10 next year") },
        ],
        wrong: ['fun main() {\n    val name = readln()\n    val age = readln().toInt()\n    println("$name is $age")\n    println("$name will be $age next year")\n}\n'],
        need: [{ re: /\bvar\b/, why: "Use a var for the age, so it can change." }],
    },
    {
        id: "if-expr",
        world: 0,
        icon: "🔀",
        title: "if is an expression",
        story: "In Kotlin, if gives back a value. You can put it right after = or after a function's =. There is no ?: ternary operator, because if already does that job.",
        goal: "Write grade(score: Int): String. 90 or more is \"A\", 50 or more is \"pass\", anything else is \"fail\". Write it as one expression with if … else if … else.",
        hint: "fun grade(score: Int) = if (score >= 90) \"A\" else if (score >= 50) \"pass\" else \"fail\"",
        learned: "if … else is an expression, so val x = if (a > b) a else b works. When if is used as an expression, it needs an else.",
        java: "Replaces the ternary operator (a ? b : c). Kotlin has no ?: ternary, but it has the elvis operator ?: for null (see World 3).",
        quiz: { question: "How do you write a ? b : c in Kotlin?", options: ["if (a) b else c", "a ? b : c", "a then b else c"], answer: 0 },
        kind: "fn",
        starter: k`
fun grade(score: Int): String {
    return "fail" // TODO use if / else if / else
}
`,
        solution: k`
fun grade(score: Int): String = if (score >= 90) "A" else if (score >= 50) "pass" else "fail"
`,
        cases: [
            { main: m('println(grade(95))\nprintln(grade(50))\nprintln(grade(49))\nprintln(grade(90))'), out: out("A", "pass", "fail", "A") },
            { main: m('println(grade(0))\nprintln(grade(89))'), out: out("fail", "pass") },
        ],
        wrong: ['fun grade(score: Int) = if (score >= 90) "A" else "pass"\n', 'fun grade(score: Int) = if (score > 90) "A" else if (score > 50) "pass" else "fail"\n'],
        need: [{ re: /\bif\b/, why: "Use if … else as an expression." }],
    },
    {
        id: "when-expr",
        world: 0,
        icon: "🎛",
        title: "when: a better switch",
        story: "when checks a value against many cases, top to bottom. A case can be a value, several values with commas, a range with in, or a type with is. It is an expression too, and it needs an else if it is used as one.",
        goal: "Write dayType(day: Int): String. 1 to 5 is \"weekday\", 6 and 7 are \"weekend\", anything else is \"invalid\".",
        hint: "when (day) { in 1..5 -> \"weekday\"  6, 7 -> \"weekend\"  else -> \"invalid\" }",
        learned: "when replaces switch and long if chains. Cases can be ranges (in 1..5) and lists (6, 7). No break is needed.",
        java: "No break and no fall-through. when works with ranges, types and any expression, not just constants.",
        quiz: { question: "Does a when branch need break?", options: ["No, only the matching branch runs", "Yes, always", "Only inside loops"], answer: 0 },
        kind: "fn",
        starter: k`
fun dayType(day: Int): String {
    return "invalid" // TODO use when
}
`,
        solution: k`
fun dayType(day: Int): String = when (day) {
    in 1..5 -> "weekday"
    6, 7 -> "weekend"
    else -> "invalid"
}
`,
        cases: [
            { main: m('println(dayType(1))\nprintln(dayType(5))\nprintln(dayType(6))\nprintln(dayType(7))'), out: out("weekday", "weekday", "weekend", "weekend") },
            { main: m('println(dayType(0))\nprintln(dayType(8))\nprintln(dayType(3))'), out: out("invalid", "invalid", "weekday") },
        ],
        wrong: ['fun dayType(day: Int): String = when (day) {\n    in 1..5 -> "weekday"\n    else -> "weekend"\n}\n', 'fun dayType(day: Int): String = when (day) {\n    in 1..4 -> "weekday"\n    6, 7 -> "weekend"\n    else -> "invalid"\n}\n'],
        need: [{ re: /\bwhen\b/, why: "Use when." }],
    },

    // ---------- World 1: functions ----------
    {
        id: "fun-basics",
        world: 1,
        icon: "🧰",
        title: "Functions with one expression",
        story: "A function starts with fun. Parameters have a name, then a colon, then a type. If the body is one expression, write = and skip the braces and return. The result type can be inferred, but a public function should say it.",
        goal: "Write square(n: Int): Int and average(a: Int, b: Int): Double. The average of 3 and 4 is 3.5.",
        hint: "fun square(n: Int) = n * n   and   fun average(a: Int, b: Int): Double = (a + b) / 2.0",
        learned: "fun name(param: Type): Result = expression. Types come after names. (a + b) / 2 would be a whole-number division; / 2.0 gives a Double.",
        java: "Types go after the name. A function does not need a class (a top-level function is like a static method). Unit replaces void.",
        quiz: { question: "What is the result type of (3 + 4) / 2.0?", options: ["Double", "Int", "Float"], answer: 0 },
        kind: "fn",
        starter: k`
fun square(n: Int): Int {
    return 0 // TODO
}

fun average(a: Int, b: Int): Double {
    return 0.0 // TODO
}
`,
        solution: k`
fun square(n: Int): Int = n * n

fun average(a: Int, b: Int): Double = (a + b) / 2.0
`,
        cases: [
            { main: m('println(square(5))\nprintln(average(3, 4))\nprintln(average(2, 4))\nprintln(square(-3))'), out: out("25", "3.5", "3.0", "9") },
            { main: m('println(square(0))\nprintln(average(10, 11))'), out: out("0", "10.5") },
        ],
        wrong: ['fun square(n: Int): Int = n * n\nfun average(a: Int, b: Int): Double = ((a + b) / 2).toDouble()\n'],
    },
    {
        id: "defaults",
        world: 1,
        icon: "🎚",
        title: "Default and named arguments",
        story: "A parameter can have a default value. Callers can skip it, and they can name the arguments they pass, in any order. This replaces most overloads and builders.",
        goal: "Change total(price, qty, discount) so qty defaults to 1 and discount defaults to 0. It returns price * qty - discount.",
        hint: "fun total(price: Int, qty: Int = 1, discount: Int = 0): Int = price * qty - discount",
        learned: "Defaults remove the need for many overloads. Named arguments (discount = 2) make calls easy to read and let you skip the middle ones.",
        java: "Java needs overloads or a builder for this. In Kotlin, one function does it.",
        quiz: { question: "How do you pass only the discount?", options: ["total(10, discount = 2)", "total(10, , 2)", "total(10, null, 2)"], answer: 0 },
        kind: "fn",
        starter: k`
fun total(price: Int, qty: Int, discount: Int): Int {
    return price * qty - discount
}
`,
        solution: k`
fun total(price: Int, qty: Int = 1, discount: Int = 0): Int = price * qty - discount
`,
        cases: [
            { main: m('println(total(10))\nprintln(total(10, 3))\nprintln(total(10, discount = 2))\nprintln(total(price = 5, qty = 4, discount = 1))'), out: out("10", "30", "8", "19") },
            { main: m('println(total(qty = 2, price = 7))'), out: "14" },
        ],
        wrong: ['fun total(price: Int, qty: Int = 1, discount: Int): Int = price * qty - discount\n', 'fun total(price: Int, qty: Int = 0, discount: Int = 0): Int = price * qty - discount\n'],
        need: [{ re: /qty:\s*Int\s*=\s*1/, why: "Give qty a default value of 1." }],
    },
    {
        id: "extensions",
        world: 1,
        icon: "🧩",
        title: "Extension functions",
        story: "You can add a function to a type you did not write, like String or Int. Write the type before the name: fun String.shout(). Inside, this is the value. It looks like a method, but it is a plain function.",
        goal: "Write String.isPalindrome(): Boolean (ignore upper and lower case) and Int.isEven(): Boolean.",
        hint: "fun String.isPalindrome(): Boolean = lowercase() == lowercase().reversed()",
        learned: "fun Type.name() adds a function to any type. It cannot reach private members, and a real member of the same name always wins.",
        java: "Replaces static utility classes like StringUtils. You call s.isPalindrome() instead of StringUtils.isPalindrome(s).",
        quiz: { question: "Inside fun String.shout(), what is this?", options: ["The string it is called on", "The shout function", "null"], answer: 0 },
        kind: "fn",
        starter: k`
fun String.isPalindrome(): Boolean {
    return false // TODO
}

fun Int.isEven(): Boolean {
    return false // TODO
}
`,
        solution: k`
fun String.isPalindrome(): Boolean = lowercase() == lowercase().reversed()

fun Int.isEven(): Boolean = this % 2 == 0
`,
        cases: [
            { main: m('println("level".isPalindrome())\nprintln("Level".isPalindrome())\nprintln("kotlin".isPalindrome())\nprintln(4.isEven())\nprintln(7.isEven())'), out: out("true", "true", "false", "true", "false") },
            { main: m('println("".isPalindrome())\nprintln((-2).isEven())\nprintln(0.isEven())\nprintln("ab".isPalindrome())'), out: out("true", "true", "true", "false") },
        ],
        wrong: ['fun String.isPalindrome(): Boolean = this == this.reversed()\nfun Int.isEven(): Boolean = this % 2 == 0\n', 'fun String.isPalindrome(): Boolean = lowercase() == lowercase().reversed()\nfun Int.isEven(): Boolean = this % 2 == 1\n'],
    },
    {
        id: "loops",
        world: 1,
        icon: "🔁",
        title: "Loops and ranges",
        story: "for loops go over ranges: 1..5 includes 5, 1 until 5 stops before 5, 5 downTo 1 counts down, and step skips. while works like in Java.",
        goal: "Read n. Print the numbers 1 to n, one per line. Print Fizz for multiples of 3, Buzz for multiples of 5 and FizzBuzz for both.",
        hint: "for (i in 1..n) { println(when { i % 15 == 0 -> \"FizzBuzz\" … else -> i }) }",
        learned: "for (i in 1..n) loops over a range. when without a subject works like an if-else chain. Ranges also have until, downTo and step.",
        java: "No C-style for (int i = 0; i < n; i++). Use for (i in 0 until n). There is no ++ in the loop header.",
        quiz: { question: "Which range stops before 5?", options: ["1 until 5", "1..5", "1 downTo 5"], answer: 0 },
        kind: "prog",
        starter: k`
fun main() {
    val n = readln().toInt()
    // print 1..n with Fizz, Buzz and FizzBuzz
}
`,
        solution: k`
fun main() {
    val n = readln().toInt()
    for (i in 1..n) {
        println(when {
            i % 15 == 0 -> "FizzBuzz"
            i % 3 == 0 -> "Fizz"
            i % 5 == 0 -> "Buzz"
            else -> i
        })
    }
}
`,
        cases: [
            { stdin: "5", out: fizz(5) },
            { stdin: "15", out: fizz(15) },
            { stdin: "1", out: "1" },
        ],
        wrong: ['fun main() {\n    val n = readln().toInt()\n    for (i in 1..n) {\n        if (i % 3 == 0) println("Fizz") else if (i % 5 == 0) println("Buzz") else println(i)\n    }\n}\n'],
        need: [{ re: /readln|readLine/, why: "Read n from the input." }],
    },
    {
        id: "vararg-long",
        world: 1,
        icon: "🧮",
        title: "vararg, recursion and Long",
        story: "vararg takes any number of values and gives you an array. A function can call itself. Int stops at about 2 billion, so big results need Long (write 1L or use toLong()).",
        goal: "Write sumAll(vararg nums: Int): Int and factorial(n: Int): Long. factorial(20) is 2432902008176640000.",
        hint: "fun factorial(n: Int): Long = if (n <= 1) 1L else n * factorial(n - 1)",
        learned: "vararg collects arguments. Long holds 64-bit whole numbers. Int * Long gives a Long, so the recursion above works. Int overflow wraps around silently.",
        java: "Same as Java's int and long. Int.MAX_VALUE + 1 wraps to a negative number, just like in Java. vararg is like Java's T... args.",
        quiz: { question: "Which type holds 2432902008176640000?", options: ["Long", "Int", "Double"], answer: 0 },
        kind: "fn",
        starter: k`
fun sumAll(vararg nums: Int): Int {
    return 0 // TODO
}

fun factorial(n: Int): Long {
    return 1L // TODO
}
`,
        solution: k`
fun sumAll(vararg nums: Int): Int = nums.sum()

fun factorial(n: Int): Long = if (n <= 1) 1L else n * factorial(n - 1)
`,
        cases: [
            { main: m('println(sumAll())\nprintln(sumAll(1, 2, 3))\nprintln(factorial(5))\nprintln(factorial(20))'), out: out("0", "6", "120", "2432902008176640000") },
            { main: m('println(sumAll(10))\nprintln(factorial(0))\nprintln(factorial(13))'), out: out("10", "1", "6227020800") },
        ],
        wrong: ['fun sumAll(vararg nums: Int): Int = nums.sum()\nfun factorial(n: Int): Int = if (n <= 1) 1 else n * factorial(n - 1)\n'],
    },

    // ---------- World 2: null safety ----------
    {
        id: "nullable",
        world: 2,
        icon: "❓",
        title: "Nullable types and ?.",
        story: "In Kotlin, String can never be null. String? can. The compiler will not let you call s.length on a String? because it might crash. Use s?.length: it gives null if s is null.",
        goal: "Write shout(s: String?): String? that returns the text in upper case, or null if the text is null.",
        hint: "fun shout(s: String?): String? = s?.uppercase()",
        learned: "T? means the value may be null. ?. is a safe call: it returns null instead of crashing. This removes most NullPointerExceptions at compile time.",
        java: "Java's billion-dollar mistake is checked by the compiler here. String and String? are different types. There is no need for Optional.",
        quiz: { question: "What does null?.length give?", options: ["null", "0", "A NullPointerException"], answer: 0 },
        kind: "fn",
        starter: k`
fun shout(s: String?): String? {
    return s.uppercase() // this does not compile yet
}
`,
        solution: k`
fun shout(s: String?): String? = s?.uppercase()
`,
        cases: [
            { main: m('println(shout("hi"))\nprintln(shout(null))\nprintln(shout(""))'), out: out("HI", "null", "") },
            { main: m('println(shout("Kotlin") ?: "none")'), out: "KOTLIN" },
        ],
        wrong: ['fun shout(s: String?): String? = s!!.uppercase()\n', 'fun shout(s: String?): String? = s?.lowercase()\n'],
        need: [{ re: /\?\./, why: "Use the safe call ?." }],
    },
    {
        id: "elvis",
        world: 2,
        icon: "🎸",
        title: "The elvis operator ?:",
        story: "a ?: b means: use a, but if a is null, use b. It is the quickest way to give a default to a nullable value. The right side can even be return or throw.",
        goal: "Write nameLength(s: String?): Int that returns the length, or 0 when s is null.",
        hint: "fun nameLength(s: String?): Int = s?.length ?: 0",
        learned: "?: gives a default for null. It combines well with ?.: s?.length ?: 0. The right side runs only when the left is null.",
        java: "Replaces s != null ? s.length() : 0 and Optional.orElse.",
        quiz: { question: "What is null ?: \"x\"?", options: ["\"x\"", "null", "A compile error"], answer: 0 },
        kind: "fn",
        starter: k`
fun nameLength(s: String?): Int {
    return 0 // TODO
}
`,
        solution: k`
fun nameLength(s: String?): Int = s?.length ?: 0
`,
        cases: [
            { main: m('println(nameLength("kotlin"))\nprintln(nameLength(null))\nprintln(nameLength(""))'), out: out("6", "0", "0") },
            { main: m('println(nameLength("ab"))'), out: "2" },
        ],
        wrong: ['fun nameLength(s: String?): Int = s?.length ?: 1\n', 'fun nameLength(s: String?): Int = s!!.length\n'],
        need: [{ re: /\?:/, why: "Use the elvis operator ?:" }],
    },
    {
        id: "let-bangbang",
        world: 2,
        icon: "🔓",
        title: "let and !!",
        story: "x?.let { … } runs the block only when x is not null, and inside it is the non-null value. !! says \"I am sure this is not null\" and throws a NullPointerException if you are wrong. Avoid !!.",
        goal: "Write describeAge(text: String): String. If text is a whole number, return \"Age in 10 years: N\" (N is the age plus 10). Otherwise return \"Not a number\". Use toIntOrNull().",
        hint: "text.toIntOrNull()?.let { \"Age in 10 years: ${it + 10}\" } ?: \"Not a number\"",
        learned: "toIntOrNull() returns Int? instead of throwing. ?.let { } handles the non-null case. !! turns a null into a crash, so use ?., ?: and let first.",
        java: "No Optional.ifPresent chain needed. Parsing with toIntOrNull() replaces try { Integer.parseInt } catch (NumberFormatException).",
        quiz: { question: "What happens with null!! ?", options: ["It throws a NullPointerException", "It returns 0", "It returns null"], answer: 0 },
        kind: "fn",
        starter: k`
fun describeAge(text: String): String {
    val age = text.toIntOrNull()
    return "Not a number" // TODO handle the number case
}
`,
        solution: k`
fun describeAge(text: String): String =
    text.toIntOrNull()?.let { "Age in 10 years: §{it + 10}" } ?: "Not a number"
`,
        cases: [
            { main: m('println(describeAge("25"))\nprintln(describeAge("abc"))\nprintln(describeAge(""))'), out: out("Age in 10 years: 35", "Not a number", "Not a number") },
            { main: m('println(describeAge("-5"))\nprintln(describeAge("3.5"))'), out: out("Age in 10 years: 5", "Not a number") },
        ],
        wrong: ['fun describeAge(text: String): String = "Age in 10 years: ${text.toInt() + 10}"\n'],
        need: [{ re: /toIntOrNull/, why: "Use toIntOrNull() so bad text does not crash." }],
    },
    {
        id: "smart-cast",
        world: 2,
        icon: "🧠",
        title: "is checks and smart casts",
        story: "After if (x is String), Kotlin knows x is a String inside that branch. You do not need a cast. This is a smart cast. It works in when too, and after a null check.",
        goal: "Write describe(x: Any): String. An Int gives \"Int N\" with N plus one. A String gives \"String of length L\". A List gives \"List of S\". Anything else gives \"Other\".",
        hint: "when (x) { is Int -> \"Int ${x + 1}\"  is String -> \"String of length ${x.length}\"  is List<*> -> … }",
        learned: "is checks a type and smart-casts the value. Any is the root of all non-null types. In when, is branches are the safe way to branch on type.",
        java: "No instanceof followed by a cast: x is String already lets you use x.length. Any is like Object.",
        quiz: { question: "After if (x is String), what is x inside the if?", options: ["A String, without a cast", "Still Any", "A compile error"], answer: 0 },
        kind: "fn",
        starter: k`
fun describe(x: Any): String {
    return "Other" // TODO
}
`,
        solution: k`
fun describe(x: Any): String = when (x) {
    is Int -> "Int §{x + 1}"
    is String -> "String of length §{x.length}"
    is List<*> -> "List of §{x.size}"
    else -> "Other"
}
`,
        cases: [
            { main: m('println(describe(41))\nprintln(describe("hey"))\nprintln(describe(listOf(1, 2)))\nprintln(describe(2.5))'), out: out("Int 42", "String of length 3", "List of 2", "Other") },
            { main: m('println(describe(""))\nprintln(describe(emptyList<Int>()))\nprintln(describe(true))'), out: out("String of length 0", "List of 0", "Other") },
        ],
        wrong: ['fun describe(x: Any): String = when (x) {\n    is Int -> "Int ${x}"\n    is String -> "String of length ${x.length}"\n    is List<*> -> "List of ${x.size}"\n    else -> "Other"\n}\n'],
        need: [{ re: /\bis\b/, why: "Use is to check the type." }],
    },
];
