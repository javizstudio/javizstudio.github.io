// Kotlin Quest missions, part 3: lambdas, generics, exceptions, coroutines (simplified) and small projects.
import { k, m, mr, out, type KMission } from "./kit";

export const part3: KMission[] = [
    // ---------- World 6: lambdas and higher-order functions ----------
    {
        id: "lambdas",
        world: 6,
        icon: "λ",
        title: "Lambdas and trailing lambdas",
        story: "A lambda is a small function in braces: { x -> x * 2 }. With one parameter you can write it. A function can take a function as a parameter, with a type like (Int) -> Int. When the lambda is the last argument, it goes outside the parentheses.",
        goal: "Write applyTwice(x, f) that calls f two times on x. Write repeatAction(times, action) that calls action(0), action(1), … for the given number of times.",
        hint: "fun applyTwice(x: Int, f: (Int) -> Int): Int = f(f(x))",
        learned: "(Int) -> Int is a function type. A lambda's single parameter is called it. A last-parameter lambda goes after the parentheses: repeatAction(3) { println(it) }.",
        java: "Like a Java lambda and a functional interface, without needing the interface. Function types are built in, so no Function<Integer, Integer> or Runnable.",
        quiz: { question: "Where does a lambda go if it is the last argument?", options: ["Outside the parentheses", "Before the function name", "It cannot be the last argument"], answer: 0 },
        kind: "fn",
        starter: k`
fun applyTwice(x: Int, f: (Int) -> Int): Int {
    return x // TODO
}

fun repeatAction(times: Int, action: (Int) -> Unit) {
    // TODO
}
`,
        solution: k`
fun applyTwice(x: Int, f: (Int) -> Int): Int = f(f(x))

fun repeatAction(times: Int, action: (Int) -> Unit) {
    for (i in 0 until times) {
        action(i)
    }
}
`,
        cases: [
            { main: m('println(applyTwice(3) { it * 2 })\nprintln(applyTwice(5) { it + 1 })\nrepeatAction(3) { println("step §it") }'), out: out("12", "7", "step 0", "step 1", "step 2") },
            { main: m('println(applyTwice(2) { x -> x * x })\nrepeatAction(0) { println("never") }\nrepeatAction(1) { println("once §it") }'), out: out("16", "once 0") },
        ],
        wrong: ['fun applyTwice(x: Int, f: (Int) -> Int): Int = f(x)\nfun repeatAction(times: Int, action: (Int) -> Unit) { for (i in 0 until times) action(i) }\n', 'fun applyTwice(x: Int, f: (Int) -> Int): Int = f(f(x))\nfun repeatAction(times: Int, action: (Int) -> Unit) { for (i in 1..times) action(i) }\n'],
    },
    {
        id: "closures",
        world: 6,
        icon: "🏭",
        title: "Functions that return functions",
        story: "A function can return a lambda. The lambda remembers the variables around it, even a var. That is called a closure. Each call creates a new set of remembered variables.",
        goal: "Write multiplier(k: Int): (Int) -> Int that returns a function multiplying by k. Write counter(): () -> Int that returns a function giving 1, then 2, then 3, … on each call.",
        hint: "fun counter(): () -> Int { var c = 0; return { c += 1; c } }",
        learned: "A lambda captures the variables it uses. Two counters from two calls do not share their count. The last expression of a lambda is its result.",
        java: "In Java a lambda can only capture effectively final variables. In Kotlin a lambda can change a captured var.",
        quiz: { question: "Do two counters made by counter() share one number?", options: ["No, each has its own var", "Yes", "Only if they are val"], answer: 0 },
        kind: "fn",
        starter: k`
fun multiplier(k: Int): (Int) -> Int {
    return { it } // TODO
}

fun counter(): () -> Int {
    return { 0 } // TODO
}
`,
        solution: k`
fun multiplier(k: Int): (Int) -> Int = { it * k }

fun counter(): () -> Int {
    var c = 0
    return {
        c += 1
        c
    }
}
`,
        cases: [
            { main: m('val triple = multiplier(3)\nprintln(triple(4))\nprintln(multiplier(10)(2))\nval a = counter()\nval b = counter()\nprintln(a())\nprintln(a())\nprintln(b())\nprintln(a())'), out: out("12", "20", "1", "2", "1", "3") },
            { main: m('println(listOf(1, 2, 3).map(multiplier(5)))'), out: "[5, 10, 15]" },
        ],
        wrong: ['fun multiplier(k: Int): (Int) -> Int = { it * k }\nfun counter(): () -> Int = { 1 }\n', 'fun multiplier(k: Int): (Int) -> Int = { it + k }\nfun counter(): () -> Int { var c = 0; return { c += 1; c } }\n'],
    },
    {
        id: "scope-functions",
        world: 6,
        icon: "🔭",
        title: "let, run, apply, also, with",
        story: "Five helpers run a block with an object. Inside the block the object is it (let, also) or this (run, apply, with). apply and also give back the object; let, run and with give back the last value of the block. Use apply to set up an object, let for a nullable value, with to use an object many times, also for a side effect such as logging.",
        goal: "Use the right helper: makeUser (apply), label (with), domain (let), register (also).",
        hint: "User().apply { this.name = name; this.email = email }     u.email?.let { it.substringAfter(\"@\") } ?: \"none\"",
        learned: "apply: configure and return the object. also: do something on the side and return the object. let: transform a value (great with ?.). run/with: compute a result using this. Choose by what you need back.",
        java: "These replace builder chains and temporary variables. They are ordinary functions, not syntax.",
        quiz: { question: "Which one returns the object itself?", options: ["apply", "let", "with"], answer: 0 },
        kind: "fn",
        starter: k`
data class User(var name: String = "", var email: String? = null)

fun makeUser(name: String, email: String?): User {
    return User() // TODO use apply
}

fun label(u: User): String {
    return "" // TODO use with: NAME <EMAIL> (or none)
}

fun domain(u: User): String {
    return "none" // TODO use ?.let: the part after @
}

fun register(u: User): User {
    return u // TODO use also: print "registered NAME"
}
`,
        solution: k`
data class User(var name: String = "", var email: String? = null)

fun makeUser(name: String, email: String?): User = User().apply {
    this.name = name
    this.email = email
}

fun label(u: User): String = with(u) { "§name <§{email ?: "none"}>" }

fun domain(u: User): String = u.email?.let { it.substringAfter("@") } ?: "none"

fun register(u: User): User = u.also { println("registered §{it.name}") }
`,
        cases: [
            { main: m('val u = makeUser("Ann", "a@x.org")\nprintln(label(u))\nprintln(domain(u))\nprintln(register(u))\nval v = makeUser("Bob", null)\nprintln(label(v))\nprintln(domain(v))'), out: out("Ann <a@x.org>", "x.org", "registered Ann", "User(name=Ann, email=a@x.org)", "Bob <none>", "none") },
            { main: m('println(domain(makeUser("Cy", "cy@mail.net")))'), out: "mail.net" },
        ],
        wrong: ['data class User(var name: String = "", var email: String? = null)\nfun makeUser(name: String, email: String?) = User(name, email)\nfun label(u: User) = u.name + " <" + (u.email ?: "none") + ">"\nfun domain(u: User): String = u.email ?: "none"\nfun register(u: User): User { println("registered ${u.name}"); return u }\n'],
        need: [{ re: /\.apply\s*\{/, why: "Use apply in makeUser." }, { re: /with\s*\(/, why: "Use with in label." }, { re: /\?\.let/, why: "Use ?.let in domain." }, { re: /\.also\s*\{/, why: "Use also in register." }],
    },
    {
        id: "hof-generic",
        world: 6,
        icon: "🪄",
        title: "Your own filter, and function references",
        story: "You can write your own higher-order extension, such as a filter. A <T> before the name makes the function generic. ::name is a reference to a function, so you can pass a function you already have instead of writing a lambda.",
        goal: "Write fun <T> List<T>.myFilter(pred: (T) -> Boolean): List<T> using a loop and a mutable list. Then check it works with a lambda and with ::isOdd.",
        hint: "val result = mutableListOf<T>()   for (x in this) if (pred(x)) result.add(x)   return result",
        learned: "<T> makes a function work for any item type. A function reference (::isOdd) can be passed where a lambda is expected. map, filter and friends are written in just this way.",
        java: "Like a generic method with a Predicate<T> parameter, but with less ceremony. ::isOdd is like a method reference, Main::isOdd.",
        quiz: { question: "What does ::isOdd give?", options: ["A reference to the function", "The result of calling isOdd", "A String"], answer: 0 },
        kind: "fn",
        starter: k`
fun isOdd(n: Int): Boolean = n % 2 == 1

fun <T> List<T>.myFilter(pred: (T) -> Boolean): List<T> {
    return this // TODO keep only the items where pred is true
}
`,
        solution: k`
fun isOdd(n: Int): Boolean = n % 2 == 1

fun <T> List<T>.myFilter(pred: (T) -> Boolean): List<T> {
    val result = mutableListOf<T>()
    for (x in this) {
        if (pred(x)) result.add(x)
    }
    return result
}
`,
        cases: [
            { main: m('println(listOf(1, 2, 3, 4, 5).myFilter(::isOdd))\nprintln(listOf("a", "bb", "ccc").myFilter { it.length > 1 })\nprintln(emptyList<Int>().myFilter { true })'), out: out("[1, 3, 5]", "[bb, ccc]", "[]") },
            { main: m('println(listOf(2, 4).myFilter(::isOdd))'), out: "[]" },
        ],
        wrong: ['fun isOdd(n: Int): Boolean = n % 2 == 1\nfun <T> List<T>.myFilter(pred: (T) -> Boolean): List<T> = this.take(2)\n', 'fun isOdd(n: Int): Boolean = n % 2 == 1\nfun <T> List<T>.myFilter(pred: (T) -> Boolean): List<T> {\n    val r = mutableListOf<T>()\n    for (x in this) if (!pred(x)) r.add(x)\n    return r\n}\n'],
        ban: [{ re: /\.filter\s*[{(]/, why: "Write the loop yourself, without calling the built-in filter." }],
    },

    // ---------- World 7: generics ----------
    {
        id: "generic-class",
        world: 7,
        icon: "📦",
        title: "A generic class",
        story: "class Box<T> works with any type T that you choose when you use it: Box<Int>, Box<String>. Kotlin can usually work out T from the value. A generic function can change T into another type R.",
        goal: "In class Box<T>, write map(f: (T) -> R): Box<R> that returns a new Box holding f(value).",
        hint: "fun <R> map(f: (T) -> R): Box<R> = Box(f(value))",
        learned: "Type parameters go in angle brackets. The compiler checks them: a Box<Int> can never hold a String by accident. At run time the type is erased, like in Java.",
        java: "Same generics as Java, but no raw types and no wildcard ? extends. Kotlin has out and in on the declaration instead.",
        quiz: { question: "What is the type of Box(5).map { it.toString() }?", options: ["Box<String>", "Box<Int>", "Box<Any>"], answer: 0 },
        kind: "fn",
        starter: k`
class Box<T>(val value: T) {
    fun <R> map(f: (T) -> R): Box<R> {
        TODO("write map")
    }

    override fun toString(): String = "Box(§value)"
}
`,
        solution: k`
class Box<T>(val value: T) {
    fun <R> map(f: (T) -> R): Box<R> = Box(f(value))

    override fun toString(): String = "Box(§value)"
}
`,
        cases: [
            { main: m('println(Box(5).map { it * 2 })\nprintln(Box("hi").map { it.length })\nprintln(Box(3).map { "n=§it" }.value)'), out: out("Box(10)", "Box(2)", "n=3") },
            { main: m('println(Box(1).map { it + 1 }.map { it * 10 })'), out: "Box(20)" },
        ],
        wrong: ['class Box<T>(val value: T) {\n    fun <R> map(f: (T) -> R): Box<R> = Box(f(value))\n    override fun toString(): String = "Box($value!)"\n}\n'],
    },
    {
        id: "generic-bounds",
        world: 7,
        icon: "📏",
        title: "Generic functions with bounds",
        story: "A bound limits T. <T : Comparable<T>> means T can be compared with > and <, so it works for Int, String and any Comparable type. Without the bound, the compiler would not allow >.",
        goal: "Write fun <T : Comparable<T>> maxOfList(items: List<T>): T? that returns the biggest item, or null for an empty list. Use a loop, not max().",
        hint: "var best = items.first()   for (x in items) if (x > best) best = x",
        learned: "T : Comparable<T> is an upper bound. Strings, numbers and your own classes with compareTo can be used. The result is T? because the list may be empty.",
        java: "Like <T extends Comparable<T>>.",
        quiz: { question: "What does <T : Comparable<T>> allow inside the function?", options: ["Comparing values with > and <", "Adding values with +", "Calling any method"], answer: 0 },
        kind: "fn",
        starter: k`
fun <T : Comparable<T>> maxOfList(items: List<T>): T? {
    return null // TODO
}
`,
        solution: k`
fun <T : Comparable<T>> maxOfList(items: List<T>): T? {
    if (items.isEmpty()) return null
    var best = items.first()
    for (x in items) {
        if (x > best) best = x
    }
    return best
}
`,
        cases: [
            { main: m('println(maxOfList(listOf(3, 9, 2)))\nprintln(maxOfList(listOf("pear", "apple")))\nprintln(maxOfList(emptyList<Int>()))'), out: out("9", "pear", "null") },
            { main: m('println(maxOfList(listOf(-5, -1, -9)))\nprintln(maxOfList(listOf(2.5, 1.5)))'), out: out("-1", "2.5") },
        ],
        wrong: ['fun <T : Comparable<T>> maxOfList(items: List<T>): T? = items.firstOrNull()\n', 'fun <T : Comparable<T>> maxOfList(items: List<T>): T? {\n    if (items.isEmpty()) return null\n    var best = items.first()\n    for (x in items) if (x < best) best = x\n    return best\n}\n'],
        ban: [{ re: /\.max(OrNull)?\(/, why: "Write the loop yourself, without max()." }],
    },

    // ---------- World 8: exceptions ----------
    {
        id: "try-catch",
        world: 8,
        icon: "🧯",
        title: "try, catch and require",
        story: "try { … } catch (e: Type) { … } handles an error, and try is an expression, so it can give a value. throw raises an error. require(condition) { message } checks an argument. Kotlin has no checked exceptions: you are never forced to catch.",
        goal: "Write safeDivide(a, b): String giving \"a/b=RESULT\", or \"cannot divide by zero\" when b is 0 (catch ArithmeticException). Write parseAge(text): Int that parses the text with toInt() and uses require so the age is between 0 and 150 (message \"age out of range: N\").",
        hint: "try { \"$a/$b=${a / b}\" } catch (e: ArithmeticException) { \"cannot divide by zero\" }",
        learned: "try is an expression. catch picks the error by type, top to bottom. require (bad argument) and check (bad state) throw for you. e.message holds the text.",
        java: "No checked exceptions and no throws clause. try-with-resources becomes .use { }. A catch block is not required just because a function can throw.",
        quiz: { question: "Does Kotlin force you to catch exceptions?", options: ["No, there are no checked exceptions", "Yes, like Java", "Only for IOException"], answer: 0 },
        kind: "fn",
        starter: k`
fun safeDivide(a: Int, b: Int): String {
    return "§a/§b=§{a / b}" // crashes when b is 0
}

fun parseAge(text: String): Int {
    return text.toInt() // TODO also check the range
}
`,
        solution: k`
fun safeDivide(a: Int, b: Int): String =
    try {
        "§a/§b=§{a / b}"
    } catch (e: ArithmeticException) {
        "cannot divide by zero"
    }

fun parseAge(text: String): Int {
    val age = text.toInt()
    require(age in 0..150) { "age out of range: §age" }
    return age
}
`,
        cases: [
            { main: m('println(safeDivide(7, 2))\nprintln(safeDivide(1, 0))\nfor (t in listOf("30", "abc", "200")) {\n    try {\n        println(parseAge(t))\n    } catch (e: Exception) {\n        println("error: §{e.message}")\n    }\n}'), out: out("7/2=3", "cannot divide by zero", "30", 'error: For input string: "abc"', "error: age out of range: 200") },
            { main: m('println(safeDivide(0, 5))\ntry { parseAge("-1") } catch (e: IllegalArgumentException) { println(e.message) }'), out: out("0/5=0", "age out of range: -1") },
        ],
        wrong: ['fun safeDivide(a: Int, b: Int): String = if (b == 0) "cannot divide by zero" else "$a/$b=${a / b}"\nfun parseAge(text: String): Int = text.toInt()\n'],
        need: [{ re: /\bcatch\b/, why: "Catch the ArithmeticException with try / catch." }, { re: /\brequire\b/, why: "Use require to check the range." }],
    },
    {
        id: "result",
        world: 8,
        icon: "🎁",
        title: "Custom exceptions and Result",
        story: "Make your own error by extending Exception. runCatching { … } runs code and wraps the outcome in a Result: Success(value) or Failure(exception). A Result can be asked: getOrNull, getOrDefault, exceptionOrNull, fold. This is handy when an error is an expected outcome.",
        goal: "Write class InsufficientFunds(val missing: Int) : Exception(\"need N more\") (N is missing). Write withdraw(balance, amount): Int that throws it when amount > balance. Write safeWithdraw(balance, amount): Result<Int> with runCatching.",
        hint: "class InsufficientFunds(val missing: Int) : Exception(\"need $missing more\")",
        learned: "A custom exception is an ordinary class that extends Exception. Result turns thrown errors into values you can pass around. Use it when failure is normal; use plain exceptions for real bugs.",
        java: "Result replaces try/catch around one call and the Optional or Either you may have written. Exception classes are written with a short header instead of a constructor.",
        quiz: { question: "What does runCatching { error(\"x\") } return?", options: ["A Result holding the failure", "It throws the error", "null"], answer: 0 },
        kind: "fn",
        starter: k`
// TODO: class InsufficientFunds(val missing: Int) : Exception(...)

fun withdraw(balance: Int, amount: Int): Int {
    return balance - amount // TODO throw InsufficientFunds when the balance is too small
}

fun safeWithdraw(balance: Int, amount: Int): Result<Int> {
    return Result.success(balance - amount) // TODO use runCatching
}
`,
        solution: k`
class InsufficientFunds(val missing: Int) : Exception("need §missing more")

fun withdraw(balance: Int, amount: Int): Int {
    if (amount > balance) throw InsufficientFunds(amount - balance)
    return balance - amount
}

fun safeWithdraw(balance: Int, amount: Int): Result<Int> = runCatching { withdraw(balance, amount) }
`,
        cases: [
            { main: m('val ok = safeWithdraw(100, 30)\nprintln(ok.getOrNull())\nprintln(ok.isSuccess)\nprintln(ok)\nval bad = safeWithdraw(10, 25)\nprintln(bad.isFailure)\nprintln(bad.exceptionOrNull()?.message)\nprintln(bad.getOrDefault(-1))\nprintln(bad.exceptionOrNull() is InsufficientFunds)\nprintln(bad.fold({ "ok §it" }, { "failed: §{it.message}" }))\nprintln(bad)'), out: out("70", "true", "Success(70)", "true", "need 15 more", "-1", "true", "failed: need 15 more", "Failure(InsufficientFunds: need 15 more)") },
            { main: m('println(safeWithdraw(5, 5).getOrNull())\nprintln((safeWithdraw(0, 3).exceptionOrNull() as InsufficientFunds).missing)'), out: out("0", "3") },
        ],
        wrong: ['class InsufficientFunds(val missing: Int) : Exception("need $missing more")\nfun withdraw(balance: Int, amount: Int): Int = balance - amount\nfun safeWithdraw(balance: Int, amount: Int): Result<Int> = runCatching { withdraw(balance, amount) }\n'],
        need: [{ re: /runCatching/, why: "Use runCatching in safeWithdraw." }],
    },

    // ---------- World 9: coroutines (simplified) ----------
    {
        id: "suspend-delay",
        world: 9,
        icon: "😴",
        title: "suspend and delay",
        story: "A coroutine is a task that can pause without blocking a thread. suspend marks a function that can pause. delay(ms) pauses the coroutine. Here, time is a virtual clock: delay(100) adds 100 ms instantly, so runs are exact and repeatable. (This course shows a simplified model of coroutines.)",
        goal: "Write suspend fun fetchUser(id: Int): String that waits 100 ms (delay) and returns \"user\" followed by the id. Two calls one after another should take 200 ms.",
        hint: "suspend fun fetchUser(id: Int): String { delay(100); return \"user$id\" }",
        learned: "suspend functions can only be called from other suspend functions or a coroutine builder such as runBlocking. Calls one after another add up: 100 + 100 = 200 ms. Unlike Thread.sleep, delay does not block the thread.",
        java: "Looks like synchronous code but never blocks a thread, so you do not need callbacks or CompletableFuture. runBlocking is the bridge from normal code. It is mostly used in main and in tests.",
        quiz: { question: "What does delay do to the thread?", options: ["Nothing. It pauses only the coroutine", "It blocks the thread", "It stops the program"], answer: 0 },
        kind: "fn",
        clock: true,
        starter: k`
import kotlinx.coroutines.*
import kotlin.system.measureTimeMillis

suspend fun fetchUser(id: Int): String {
    return "user§id" // TODO wait 100 ms first
}
`,
        solution: k`
import kotlinx.coroutines.*
import kotlin.system.measureTimeMillis

suspend fun fetchUser(id: Int): String {
    delay(100)
    return "user§id"
}
`,
        cases: [
            { main: mr('val t = measureTimeMillis {\n    println(fetchUser(1))\n    println(fetchUser(2))\n}\nprintln("took §t ms")'), out: out("user1", "user2", "took 200 ms") },
            { main: mr('println(fetchUser(7))\nprintln(measureTimeMillis { fetchUser(1) })'), out: out("user7", "100") },
        ],
        wrong: ['import kotlinx.coroutines.*\nimport kotlin.system.measureTimeMillis\n\nsuspend fun fetchUser(id: Int): String {\n    delay(50)\n    return "user$id"\n}\n'],
        need: [{ re: /delay\(\s*100/, why: "Call delay(100) inside fetchUser." }],
    },
    {
        id: "launch-structured",
        world: 9,
        icon: "🌳",
        title: "launch and structured concurrency",
        story: "launch starts a coroutine that runs next to the current one. Structured concurrency means a coroutineScope { } does not finish until every coroutine started inside it has finished. So nothing is left running by accident. In this model, coroutines run one after another and the virtual clock orders the output.",
        goal: "The program prints all done too early. Put the two launches and the waiting line inside coroutineScope { }, so all done is printed after both jobs finish. The expected output is: waiting, fast done, slow done, all done.",
        hint: "coroutineScope { launch { … } launch { … } println(\"waiting\") }   println(\"all done\")",
        learned: "coroutineScope waits for its children. A child that fails cancels its siblings and the failure goes up to the parent. Prefer a scope over loose launches, so no job is forgotten.",
        java: "Replaces ExecutorService plus awaiting every Future by hand. The scope does the waiting and the clean-up for you.",
        quiz: { question: "When does coroutineScope { } return?", options: ["When all its children are done", "Immediately", "After one second"], answer: 0 },
        kind: "prog",
        clock: true,
        starter: k`
import kotlinx.coroutines.*

fun main() = runBlocking {
    launch {
        delay(300)
        println("slow done")
    }
    launch {
        delay(100)
        println("fast done")
    }
    println("waiting")
    println("all done")
}
`,
        solution: k`
import kotlinx.coroutines.*

fun main() = runBlocking {
    coroutineScope {
        launch {
            delay(300)
            println("slow done")
        }
        launch {
            delay(100)
            println("fast done")
        }
        println("waiting")
    }
    println("all done")
}
`,
        cases: [{ out: out("waiting", "fast done", "slow done", "all done") }],
        wrong: ['import kotlinx.coroutines.*\n\nfun main() = runBlocking {\n    launch { delay(300); println("slow done") }\n    launch { delay(100); println("fast done") }\n    println("waiting")\n    println("all done")\n}\n'],
        need: [{ re: /coroutineScope|\.join\(\)|joinAll/, why: "Wait for the jobs: wrap them in coroutineScope { } (or join them)." }],
    },
    {
        id: "async-await",
        world: 9,
        icon: "⚡",
        title: "async and await",
        story: "async starts a coroutine that returns a value. await() waits for that value. Start all the async jobs first and await later: they run at the same time, so three 1-second jobs take 1 second, not 3.",
        goal: "sumOfSquares calls slowSquare three times one after another (3000 ms). Make the three calls run together with async inside coroutineScope, then add the awaited results. Expected: 14 in 1000 ms.",
        hint: "coroutineScope { val x = async { slowSquare(a) } … x.await() + y.await() + z.await() }",
        learned: "async + await gives results from parallel work. Start the jobs before you await any. await() on a failed job throws its exception. In this simplified model, time is the virtual clock, so the numbers are exact.",
        java: "Like CompletableFuture.supplyAsync and join, but with the structure and cancellation built in.",
        quiz: { question: "Three 1-second async jobs, started together, take about…", options: ["1 second", "3 seconds", "0 seconds"], answer: 0 },
        kind: "fn",
        clock: true,
        starter: k`
import kotlinx.coroutines.*
import kotlin.system.measureTimeMillis

suspend fun slowSquare(n: Int): Int {
    delay(1000)
    return n * n
}

suspend fun sumOfSquares(a: Int, b: Int, c: Int): Int {
    return slowSquare(a) + slowSquare(b) + slowSquare(c)
}
`,
        solution: k`
import kotlinx.coroutines.*
import kotlin.system.measureTimeMillis

suspend fun slowSquare(n: Int): Int {
    delay(1000)
    return n * n
}

suspend fun sumOfSquares(a: Int, b: Int, c: Int): Int = coroutineScope {
    val x = async { slowSquare(a) }
    val y = async { slowSquare(b) }
    val z = async { slowSquare(c) }
    x.await() + y.await() + z.await()
}
`,
        cases: [
            { main: mr('var r = 0\nval t = measureTimeMillis { r = sumOfSquares(1, 2, 3) }\nprintln("§r in §t ms")'), out: "14 in 1000 ms" },
            { main: mr('var r = 0\nval t = measureTimeMillis { r = sumOfSquares(4, 0, 5) }\nprintln("§r in §t ms")'), out: "41 in 1000 ms" },
        ],
        wrong: ['import kotlinx.coroutines.*\nimport kotlin.system.measureTimeMillis\n\nsuspend fun slowSquare(n: Int): Int { delay(1000); return n * n }\nsuspend fun sumOfSquares(a: Int, b: Int, c: Int): Int = coroutineScope {\n    val x = async { slowSquare(a) }.await()\n    val y = async { slowSquare(b) }.await()\n    val z = async { slowSquare(c) }.await()\n    x + y + z\n}\n'],
        need: [{ re: /async/, why: "Use async." }, { re: /await/, why: "Use await to get the results." }],
    },

    // ---------- World 10: small projects ----------
    {
        id: "shopping-cart",
        world: 10,
        icon: "🛒",
        title: "Project: shopping cart",
        story: "Put classes, lists and maps together. A Cart keeps items. It can list its lines and give a total. If the sum is 100 or more, the shop takes off one tenth (whole-number division).",
        goal: "Finish class Cart: add(name, price, qty = 1), lines(): List<String> (like \"Pen x2 = 6\") and total(): Int (with 10% off when the sum is 100 or more).",
        hint: "private val items = mutableListOf<Item>()    total: val sum = items.sumOf { it.price * it.qty }; if (sum >= 100) sum - sum / 10 else sum",
        learned: "A private val list hides how items are stored. sumOf adds up a calculation. Default arguments (qty = 1) keep calls short.",
        java: "No getters and setters, no explicit loops, no StringBuilder: the whole class is about 12 lines.",
        quiz: { question: "What does items.sumOf { it.price * it.qty } give for an empty list?", options: ["0", "null", "An exception"], answer: 0 },
        kind: "fn",
        starter: k`
data class Item(val name: String, val price: Int, val qty: Int)

class Cart {
    private val items = mutableListOf<Item>()

    fun add(name: String, price: Int, qty: Int = 1) {
        // TODO
    }

    fun lines(): List<String> {
        return emptyList() // TODO
    }

    fun total(): Int {
        return 0 // TODO
    }
}
`,
        solution: k`
data class Item(val name: String, val price: Int, val qty: Int)

class Cart {
    private val items = mutableListOf<Item>()

    fun add(name: String, price: Int, qty: Int = 1) {
        items.add(Item(name, price, qty))
    }

    fun lines(): List<String> = items.map { "§{it.name} x§{it.qty} = §{it.price * it.qty}" }

    fun total(): Int {
        val sum = items.sumOf { it.price * it.qty }
        return if (sum >= 100) sum - sum / 10 else sum
    }
}
`,
        cases: [
            { main: m('val c = Cart()\nc.add("Pen", 3, 2)\nc.add("Book", 40)\nprintln(c.lines())\nprintln(c.total())\nc.add("Lamp", 60)\nprintln(c.total())'), out: out("[Pen x2 = 6, Book x1 = 40]", "46", "96") },
            { main: m('val c = Cart()\nprintln(c.total())\nprintln(c.lines())\nc.add("A", 100)\nprintln(c.total())\nprintln(c.lines())'), out: out("0", "[]", "90", "[A x1 = 100]") },
        ],
        wrong: ['data class Item(val name: String, val price: Int, val qty: Int)\nclass Cart {\n    private val items = mutableListOf<Item>()\n    fun add(name: String, price: Int, qty: Int = 1) { items.add(Item(name, price, qty)) }\n    fun lines(): List<String> = items.map { "${it.name} x${it.qty} = ${it.price * it.qty}" }\n    fun total(): Int = items.sumOf { it.price * it.qty }\n}\n'],
    },
    {
        id: "grade-report",
        world: 10,
        icon: "📝",
        title: "Project: grade report",
        story: "A teacher has a Map of student name to marks. Make a report: one line per student, best average first (ties by name), with a letter grade: 90+ is A, 80+ is B, 70+ is C, else F. Format the average with one decimal.",
        goal: "Write report(grades: Map<String, List<Int>>): List<String> with lines like \"Bob: avg 95.0 grade A\".",
        hint: "grades.map { (name, marks) -> name to marks.average() }.sortedWith(compareBy({ -it.second }, { it.first })).map { … }",
        learned: "A pipeline of map, sortedWith and map reads like a recipe. \"%.1f\".format(x) rounds for display. when without a subject picks the first true branch.",
        java: "In Java this is a Stream with a Collector and a Comparator chain. Here every step is a plain list function.",
        quiz: { question: "What does \"%.1f\".format(95.0) give?", options: ["95.0", "95", "95.00"], answer: 0 },
        kind: "fn",
        starter: k`
fun report(grades: Map<String, List<Int>>): List<String> {
    return emptyList() // TODO
}
`,
        solution: k`
fun report(grades: Map<String, List<Int>>): List<String> =
    grades.map { (name, marks) -> name to marks.average() }
        .sortedWith(compareBy({ -it.second }, { it.first }))
        .map { (name, avg) ->
            val letter = when {
                avg >= 90 -> "A"
                avg >= 80 -> "B"
                avg >= 70 -> "C"
                else -> "F"
            }
            "§name: avg §{"%.1f".format(avg)} grade §letter"
        }
`,
        cases: [
            { main: m('val g = mapOf("Ann" to listOf(90, 80, 85), "Bob" to listOf(95, 92, 98), "Cy" to listOf(60, 70))\nreport(g).forEach { println(it) }'), out: out("Bob: avg 95.0 grade A", "Ann: avg 85.0 grade B", "Cy: avg 65.0 grade F") },
            { main: m('val g = mapOf("Bo" to listOf(80), "Al" to listOf(80), "Dee" to listOf(89, 90), "Eli" to listOf(70, 71))\nprintln(report(g))'), out: "[Dee: avg 89.5 grade B, Al: avg 80.0 grade B, Bo: avg 80.0 grade B, Eli: avg 70.5 grade C]" },
        ],
        wrong: ['fun report(grades: Map<String, List<Int>>): List<String> = grades.map { (name, marks) ->\n    val avg = marks.average()\n    val letter = if (avg >= 90) "A" else if (avg >= 80) "B" else if (avg >= 70) "C" else "F"\n    "$name: avg ${"%.1f".format(avg)} grade $letter"\n}\n'],
    },
    {
        id: "word-counter",
        world: 10,
        icon: "🔤",
        title: "Project: word counter",
        story: "Read one line of text and print its three most common words, most common first. Words that appear equally often are sorted alphabetically. Ignore upper and lower case.",
        goal: "Print the top three words as word=count, one per line.",
        hint: "text.split(\" \").groupBy { it }.mapValues { it.value.size }   then   entries.sortedWith(compareBy({ -it.value }, { it.key })).take(3)",
        learned: "groupBy + mapValues counts items. entries gives key/value pairs you can sort. for ((word, n) in list) takes each pair apart.",
        java: "No Collectors.groupingBy(Function.identity(), Collectors.counting()) and no manual comparator class.",
        quiz: { question: "What does for ((k, v) in map) do?", options: ["Splits each entry into key and value", "Loops over keys only", "Is a syntax error"], answer: 0 },
        kind: "prog",
        starter: k`
fun main() {
    val text = readln().lowercase()
    // print the top 3 words as word=count
}
`,
        solution: k`
fun main() {
    val text = readln().lowercase()
    val counts = text.split(" ").filter { it.isNotEmpty() }.groupBy { it }.mapValues { it.value.size }
    val top = counts.entries.sortedWith(compareBy({ -it.value }, { it.key })).take(3)
    for ((word, n) in top) {
        println("§word=§n")
    }
}
`,
        cases: [
            { stdin: "the cat the dog the end", out: out("the=3", "cat=1", "dog=1") },
            { stdin: "b a b a c", out: out("a=2", "b=2", "c=1") },
            { stdin: "Hello hello HELLO world", out: out("hello=3", "world=1") },
        ],
        wrong: ['fun main() {\n    val text = readln()\n    val counts = text.split(" ").groupBy { it }.mapValues { it.value.size }\n    for ((w, n) in counts.entries.take(3)) println("$w=$n")\n}\n'],
    },
    {
        id: "bank-account",
        world: 10,
        icon: "🏦",
        title: "Project: bank account",
        story: "Model transactions as a sealed interface: Deposit, Withdraw and Fee. process(tx) handles each kind with an exhaustive when and returns a message. A withdrawal that is too big is denied and changes nothing.",
        goal: "Finish Account.process(tx). Deposit: \"deposited A, balance B\". Withdraw: \"withdrew A, balance B\", or \"denied: need N more\" if it is too much. Fee: \"fee A, balance B\" (a fee may leave a negative balance). No else.",
        hint: "when (tx) { is Deposit -> { balance += tx.amount … } is Withdraw -> if (tx.amount > balance) … }",
        learned: "Sealed types make the compiler check every case. Add a new transaction type and process() will not compile until you handle it. private set protects the balance.",
        java: "A sealed interface with records and a pattern-matching switch is the Java 21 version of the same design. Kotlin got there years earlier.",
        quiz: { question: "You add class Refund : Tx. What happens to a when without else?", options: ["It stops compiling until you handle Refund", "It silently ignores Refund", "It throws at run time"], answer: 0 },
        kind: "fn",
        starter: k`
sealed interface Tx
data class Deposit(val amount: Int) : Tx
data class Withdraw(val amount: Int) : Tx
data class Fee(val amount: Int) : Tx

class Account {
    var balance = 0
        private set

    fun process(tx: Tx): String {
        return "" // TODO use an exhaustive when
    }
}
`,
        solution: k`
sealed interface Tx
data class Deposit(val amount: Int) : Tx
data class Withdraw(val amount: Int) : Tx
data class Fee(val amount: Int) : Tx

class Account {
    var balance = 0
        private set

    fun process(tx: Tx): String = when (tx) {
        is Deposit -> {
            balance += tx.amount
            "deposited §{tx.amount}, balance §balance"
        }
        is Withdraw -> {
            if (tx.amount > balance) {
                "denied: need §{tx.amount - balance} more"
            } else {
                balance -= tx.amount
                "withdrew §{tx.amount}, balance §balance"
            }
        }
        is Fee -> {
            balance -= tx.amount
            "fee §{tx.amount}, balance §balance"
        }
    }
}
`,
        cases: [
            { main: m('val a = Account()\nprintln(a.process(Deposit(50)))\nprintln(a.process(Withdraw(80)))\nprintln(a.process(Withdraw(20)))\nprintln(a.process(Fee(5)))\nprintln(a.balance)'), out: out("deposited 50, balance 50", "denied: need 30 more", "withdrew 20, balance 30", "fee 5, balance 25", "25") },
            { main: m('val a = Account()\nprintln(a.process(Deposit(10)))\nprintln(a.process(Fee(15)))\nprintln(a.balance)'), out: out("deposited 10, balance 10", "fee 15, balance -5", "-5") },
        ],
        wrong: ['sealed interface Tx\ndata class Deposit(val amount: Int) : Tx\ndata class Withdraw(val amount: Int) : Tx\ndata class Fee(val amount: Int) : Tx\nclass Account {\n    var balance = 0\n        private set\n    fun process(tx: Tx): String = when (tx) {\n        is Deposit -> { balance += tx.amount; "deposited ${tx.amount}, balance $balance" }\n        is Withdraw -> { balance -= tx.amount; "withdrew ${tx.amount}, balance $balance" }\n        is Fee -> { balance -= tx.amount; "fee ${tx.amount}, balance $balance" }\n    }\n}\n'],
        ban: [{ re: /\belse\b\s*->/, why: "Do not use else in the when over Tx. Let the compiler check every case." }],
    },
];
