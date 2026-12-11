// Kotlin Quest: a corpus of Kotlin programs with the output that real Kotlin prints.
// Every expected output was worked out by hand from the Kotlin language rules and the Java toString formats
// (data classes, lists, maps, Doubles like 1.0 and 1.0E7, integer division, string templates). kotlinc is not installed here.
import { k } from "../components/kotlin/kit";

export type Case = { name: string; code: string; out: string; stdin?: string };
export type ErrCase = { name: string; code: string; kind: "compile" | "syntax" | "runtime"; msg: string };

const P = (body: string) => `fun main() {\n${body.replace(/^\n/, "").replace(/§/g, "$")}\n}\n`;
const L = (...lines: string[]) => lines.join("\n");

export const CASES: Case[] = [
    // ---------- numbers ----------
    { name: "int division and remainder", code: P(k`println(7 / 2); println(-7 / 2); println(7 % 3); println(-7 % 3); println(7 % -3)`), out: L("3", "-3", "1", "-1", "1") },
    { name: "double division", code: P(k`println(7.0 / 2); println(1 / 3.0); println(2.0 * 3); println(10 / 4 * 2.0)`), out: L("3.5", "0.3333333333333333", "6.0", "4.0") },
    { name: "double printing", code: P(k`println(0.1 + 0.2); println(100.0 / 3); println(1e3); println(1.0E-4); println(0.001); println(123456789.0); println(1e7); println(1.5e-5)`), out: L("0.30000000000000004", "33.333333333333336", "1000.0", "1.0E-4", "0.001", "1.23456789E8", "1.0E7", "1.5E-5") },
    { name: "int overflow wraps", code: P(k`println(Int.MAX_VALUE + 1); println(Int.MIN_VALUE - 1); println(Long.MAX_VALUE); println(Int.MAX_VALUE.toLong() + 1); println(46341 * 46341)`), out: L("-2147483648", "2147483647", "9223372036854775807", "2147483648", "-2147479015") },
    { name: "conversions", code: P(k`println(3.99.toInt()); println((-3.99).toInt()); println(5.toDouble()); println(65.toChar()); println('a'.code); println("42".toInt() + 1); println("3.5".toDouble() * 2)`), out: L("3", "-3", "5.0", "A", "97", "43", "7.0") },
    { name: "infinity and NaN", code: P(k`println(1.0 / 0); println(-1.0 / 0); println(0.0 / 0.0)`), out: L("Infinity", "-Infinity", "NaN") },
    { name: "bit operations", code: P(k`println(5 and 3); println(5 or 3); println(5 xor 3); println(1 shl 4); println(-16 shr 2); println(16.inv())`), out: L("1", "7", "6", "16", "-4", "-17") },
    {
        name: "kotlin.math",
        code: k`
import kotlin.math.*

fun main() {
    println(sqrt(16.0)); println(abs(-5)); println(max(3, 7)); println(2.0.pow(10)); println(floor(2.7)); println(ceil(2.1))
    println(round(2.5)); println(round(3.5)); println(PI > 3.14); println(3.5.roundToInt()); println(2.5.roundToInt()); println((-2.5).roundToInt())
}
`,
        out: L("4.0", "5", "7", "1024.0", "2.0", "3.0", "2.0", "4.0", "true", "4", "3", "-2"),
    },
    { name: "long arithmetic", code: P(k`println(1L shl 40); println(Long.MAX_VALUE + 1); println(10L / 3); println(10L % 3); println(2147483647 * 2L); println(3L * 4)`), out: L("1099511627776", "-9223372036854775808", "3", "1", "4294967294", "12") },
    { name: "char arithmetic", code: P(k`println('a' + 1); println('z' - 'a'); println(('a'..'e').toList()); println('x'.uppercaseChar()); println('7'.digitToInt() + 1); println('a' < 'b'); println('5'.isDigit())`), out: L("b", "25", "[a, b, c, d, e]", "X", "8", "true", "true") },

    // ---------- strings ----------
    {
        name: "string basics",
        code: P(k`
val s = "Hello, World"
println(s.length); println(s.uppercase()); println(s.lowercase()); println(s.substring(7)); println(s.substring(0, 5)); println(s.indexOf("World"))
println(s.replace("l", "L")); println(s.contains("lo, W")); println(s.startsWith("Hell")); println(s.reversed()); println(s[4]); println(s.first()); println(s.last())
`),
        out: L("12", "HELLO, WORLD", "hello, world", "World", "Hello", "7", "HeLLo, WorLd", "true", "true", "dlroW ,olleH", "o", "H", "d"),
    },
    { name: "split, trim, pad, take", code: P(k`println("a,b,c".split(",")); println(" hi ".trim() + "|"); println("ab".repeat(3)); println("5".padStart(3, '0')); println("x".padEnd(3, '.')); println("kotlin".take(3)); println("kotlin".drop(3)); println(listOf("a", "b").joinToString("-")); println("a b  c".split(" "))`), out: L("[a, b, c]", "hi|", "ababab", "005", "x..", "kot", "lin", "a-b", "[a, b, , c]") },
    { name: "string templates", code: P(k`val n = 3; val name = "Kai"; println("n=§n, next=§{n + 1}, upper=§{name.uppercase()}, \§5, §{"nested §{n * 2}"}")`), out: "n=3, next=4, upper=KAI, $5, nested 6" },
    { name: "format specifiers", code: P(k`println("%.2f".format(3.14159)); println("%5.1f|".format(3.14159)); println("%05d".format(42)); println("%-5s|".format("ab")); println("%d%%".format(50)); println("%,d".format(1234567)); println("%s is %d".format("x", 3)); println("%x".format(255)); println("%.1f".format(0.25)); println("%08.3f".format(-3.14159)); println("%+d".format(5))`), out: L("3.14", "  3.1|", "00042", "ab   |", "50%", "1,234,567", "x is 3", "ff", "0.3", "-003.142", "+5") },
    { name: "trimIndent raw string", code: P(k`
val t = """
    line1
      line2
""".trimIndent()
println(t)
`), out: L("line1", "  line2") },
    { name: "string comparison", code: P(k`println("a" == "a"); println("a" < "b"); println("apple".compareTo("banana") < 0); println("Kotlin".equals("kotlin", ignoreCase = true))`), out: L("true", "true", "true", "true") },
    { name: "buildString", code: P(k`println(buildString { append("a"); append(1); appendLine("!"); append("end") })`), out: L("a1!", "end") },
    { name: "string iteration", code: P(k`for (c in "abc") print(c.uppercaseChar()); println(); println("hello".count { it == 'l' }); println("a-b".map { it.code }); println("abc".map { it + 1 })`), out: L("ABC", "2", "[97, 45, 98]", "[b, c, d]") },
    { name: "StringBuilder", code: P(k`val sb = StringBuilder(); for (i in 1..3) sb.append(i).append(','); println(sb); sb.deleteCharAt(sb.length - 1); println(sb); println(sb.reversed())`), out: L("1,2,3,", "1,2,3", "3,2,1") },

    // ---------- collections ----------
    { name: "collection toString", code: P(k`println(listOf(1, 2, 3)); println(setOf(1, 2, 2, 3)); println(mapOf("a" to 1, "b" to 2)); println(listOf("a", null)); println(emptyList<Int>()); println(Pair(1, "a")); println(Triple(1, 2, 3)); println(listOf(1.0, 2.5)); println(listOf('a', 'b')); println(listOf(listOf(1), listOf(2, 3))); println(mapOf(1 to listOf(2))); println(1..5); println(5 downTo 1)`), out: L("[1, 2, 3]", "[1, 2, 3]", "{a=1, b=2}", "[a, null]", "[]", "(1, a)", "(1, 2, 3)", "[1.0, 2.5]", "[a, b]", "[[1], [2, 3]]", "{1=[2]}", "1..5", "5 downTo 1") },
    { name: "ranges", code: P(k`println((1..5).toList()); println((1 until 5).toList()); println((5 downTo 1).toList()); println((1..10 step 3).toList()); println((1..5).sum()); println((10 downTo 1 step 4).toList()); println(('a'..'c').toList()); println(3 in 1..5); println(7 !in 1..5); println((1..0).toList())`), out: L("[1, 2, 3, 4, 5]", "[1, 2, 3, 4]", "[5, 4, 3, 2, 1]", "[1, 4, 7, 10]", "15", "[10, 6, 2]", "[a, b, c]", "true", "true", "[]") },
    {
        name: "list queries",
        code: P(k`
val xs = listOf(3, 1, 4, 1, 5)
println(xs.sorted()); println(xs.reversed()); println(xs.distinct()); println(xs.max()); println(xs.min()); println(xs.sum()); println(xs.average())
println(xs.count { it > 2 }); println(xs.first()); println(xs.last()); println(xs.indexOf(4)); println(xs.take(2)); println(xs.drop(3)); println(xs.contains(5)); println(xs.sortedDescending())
`),
        out: L("[1, 1, 3, 4, 5]", "[5, 1, 4, 1, 3]", "[3, 1, 4, 5]", "5", "1", "14", "2.8", "3", "3", "5", "2", "[3, 1]", "[1, 5]", "true", "[5, 4, 3, 1, 1]"),
    },
    {
        name: "list transforms",
        code: P(k`
val xs = listOf(3, 1, 4, 1, 5)
println(xs.filter { it > 2 }); println(xs.map { it * 2 }); println(xs.zip(xs.drop(1))); println(xs.windowed(2)); println(xs.chunked(2))
println(xs.joinToString(", ", "[", "]")); println(xs.joinToString("|"))
`),
        out: L("[3, 4, 5]", "[6, 2, 8, 2, 10]", "[(3, 1), (1, 4), (4, 1), (1, 5)]", "[[3, 1], [1, 4], [4, 1], [1, 5]]", "[[3, 1], [4, 1], [5]]", "[3, 1, 4, 1, 5]", "3|1|4|1|5"),
    },
    {
        name: "mutable list",
        code: P(k`
val m = mutableListOf(1, 2, 3)
m.add(4); m.remove(2); m.removeAt(0); m[0] = 9; m += 7; m.addAll(listOf(5, 6)); println(m)
m.sort(); println(m); m.reverse(); println(m); println(m.size); m.clear(); println(m.isEmpty())
`),
        out: L("[9, 4, 7, 5, 6]", "[4, 5, 6, 7, 9]", "[9, 7, 6, 5, 4]", "5", "true"),
    },
    { name: "flatMap, fold, reduce", code: P(k`println(listOf(listOf(1, 2), listOf(3)).flatten()); println(listOf(1, 2).flatMap { listOf(it, it * 10) }); println(listOf("a", "bb").map { it.length }); println(listOf(1, 2, 3, 4).partition { it % 2 == 0 }); println(listOf(1, 2, 3).fold(10) { a, b -> a - b }); println(listOf(1, 2, 3, 4).reduce { a, b -> a * b }); println(listOf(1, 2, 3).runningFold(0) { a, b -> a + b }); println(listOf(1, 2, 3).mapIndexed { i, x -> i * x }); println(listOf(5, 6).withIndex().map { "§{it.index}:§{it.value}" })`), out: L("[1, 2, 3]", "[1, 10, 2, 20]", "[1, 2]", "([2, 4], [1, 3])", "4", "24", "[0, 1, 3, 6]", "[0, 2, 6]", "[0:5, 1:6]") },
    {
        name: "groupBy and associate",
        code: P(k`
val w = listOf("apple", "avocado", "banana", "blueberry", "cherry")
println(w.groupBy { it.first() }); println(w.associateBy { it.length }); println(w.associateWith { it.length }); println(w.groupBy({ it.first() }, { it.length }))
println(w.sortedBy { it.length }); println(w.maxByOrNull { it.length }); println(w.minByOrNull { it.length }); println(w.sumOf { it.length }); println(w.map { it.length }.average())
`),
        out: L("{a=[apple, avocado], b=[banana, blueberry], c=[cherry]}", "{5=apple, 7=avocado, 6=cherry, 9=blueberry}", "{apple=5, avocado=7, banana=6, blueberry=9, cherry=6}", "{a=[5, 7], b=[6, 9], c=[6]}", "[apple, banana, cherry, avocado, blueberry]", "blueberry", "apple", "33", "6.6"),
    },
    {
        name: "maps",
        code: P(k`
val m = mutableMapOf("a" to 1, "b" to 2)
m["c"] = 3; m["a"] = 10; m.remove("b")
println(m); println(m["z"]); println(m.getOrDefault("z", 0)); println(m.containsKey("a")); println(m.keys); println(m.values); println(m.size)
println(m.map { "§{it.key}=§{it.value * 2}" }); println(m.filter { it.value > 5 }); println(m.mapValues { it.value + 1 }); println(m.toList()); println(m.entries.first().key)
for ((k, v) in m) println("§k->§v")
`),
        out: L("{a=10, c=3}", "null", "0", "true", "[a, c]", "[10, 3]", "2", "[a=20, c=6]", "{a=10}", "{a=11, c=4}", "[(a, 10), (c, 3)]", "a", "a->10", "c->3"),
    },
    { name: "sets", code: P(k`val s = mutableSetOf(1, 2); println(s.add(2)); println(s.add(3)); println(s); println(setOf(1, 2, 3).intersect(setOf(2, 3, 4))); println(setOf(1, 2).union(setOf(2, 5))); println(setOf(1, 2, 3) - setOf(2)); println(listOf(1, 1, 2).toSet()); println(2 in s)`), out: L("false", "true", "[1, 2, 3]", "[2, 3]", "[1, 2, 5]", "[1, 3]", "[1, 2]", "true") },
    { name: "sequences are lazy", code: P(k`
val r = (1..20).asSequence().map { println("m§it"); it * 2 }.filter { it % 3 == 0 }.first()
println(r)
println(generateSequence(1) { it * 2 }.take(6).toList())
println(sequenceOf(1, 2, 3).map { it + 1 }.toList())
println((1..Int.MAX_VALUE).asSequence().filter { it % 7 == 0 }.take(3).toList())
`), out: L("m1", "m2", "m3", "6", "[1, 2, 4, 8, 16, 32]", "[2, 3, 4]", "[7, 14, 21]") },
    {
        name: "sorting with comparators",
        code: k`
data class P(val n: String, val a: Int)

fun main() {
    val ps = listOf(P("A", 30), P("B", 25), P("C", 30))
    println(ps.sortedBy { it.a }.map { it.n })
    println(ps.sortedByDescending { it.a }.map { it.n })
    println(ps.sortedWith(compareBy({ -it.a }, { it.n })).map { it.n })
    println(ps.sortedWith(compareByDescending<P> { it.a }.thenBy { it.n }).map { it.n })
}
`,
        out: L("[B, A, C]", "[A, C, B]", "[A, C, B]", "[A, C, B]"),
    },
    { name: "any, all, none, find", code: P(k`val x = listOf(1, 2, 3); println(x.any { it > 2 }); println(x.all { it > 0 }); println(x.none { it > 5 }); println(x.find { it > 1 }); println(x.firstOrNull { it > 5 }); println(x.count()); println(x.take(10)); println(emptyList<Int>().maxOrNull()); println(x.getOrNull(7)); println(x.lastIndex); println(x.sumOf { it * 2 })`), out: L("true", "true", "true", "2", "null", "3", "[1, 2, 3]", "null", "null", "2", "12") },
    {
        name: "destructuring",
        code: P(k`
val (a, b) = Pair(1, "x"); println("§a§b")
val (q, r) = 17 / 5 to 17 % 5; println("§q §r")
val (x, y, z) = Triple(1, 2, 3); println(x + y + z)
val list = listOf(10, 20, 30); val (f, s) = list; println(f + s)
for ((i, v) in list.withIndex()) print("§i=§v "); println()
println(1 to 2 to 3)
mapOf(1 to "a").forEach { (k, v) -> println("§k§v") }
mapOf(2 to "b").forEach { k, v -> println("§k§v") }
`),
        out: L("1x", "3 2", "6", "30", "0=10 1=20 2=30", "((1, 2), 3)", "1a", "2b"),
    },
    { name: "array types", code: P(k`val a = intArrayOf(3, 1, 2); a[0] = 9; println(a.sum()); println(a.size); println(a.toList()); val b = Array(3) { it * it }; println(b.toList()); val c = IntArray(2); println(c.toList())`), out: L("12", "3", "[9, 1, 2]", "[0, 1, 4]", "[0, 0]") },

    // ---------- control flow ----------
    {
        name: "when forms",
        code: k`
fun digit(x: Int) = when (x) {
    0 -> "zero"
    in 1..9 -> "digit"
    else -> "big"
}

fun kind(x: Any): String = when (x) {
    is Int -> "int"
    "hi", "hello" -> "greeting"
    is String -> "str"
    else -> "other"
}

fun main() {
    println(digit(0)); println(digit(5)); println(digit(50))
    println(kind(3)); println(kind("hi")); println(kind("zzz")); println(kind(2.5))
    val n = 15
    val s = when {
        n % 15 == 0 -> "fb"
        n % 3 == 0 -> "f"
        else -> "n"
    }
    println(s)
    when (val y = n * 2) {
        30 -> println("thirty")
        else -> println(y)
    }
}
`,
        out: L("zero", "digit", "big", "int", "greeting", "str", "other", "fb", "thirty"),
    },
    {
        name: "loops, labels, break and continue",
        code: P(k`
outer@ for (i in 1..3) {
    for (j in 1..3) {
        if (j == 2) continue@outer
        if (i == 3) break@outer
        println("§i§j")
    }
}
var k = 0
while (k < 3) { k++; if (k == 2) continue; print(k) }
println()
do { k-- } while (k > 0)
println(k)
for (i in 10 downTo 1 step 4) print("§i ")
println()
repeat(3) { print(it) }
println()
`),
        out: L("11", "21", "13", "0", "10 6 2", "012"),
    },
    { name: "recursion and local functions", code: k`
fun fib(n: Int): Int = if (n < 2) n else fib(n - 1) + fib(n - 2)

fun main() {
    println(fib(15))
    fun sq(x: Int) = x * x
    println(sq(7))
    println((1..5).map(::sq))
}
`, out: L("610", "49", "[1, 4, 9, 16, 25]") },
    { name: "tailrec and vararg", code: k`
tailrec fun gcd(a: Int, b: Int): Int = if (b == 0) a else gcd(b, a % b)
fun sum(vararg n: Int) = n.sum()
fun tag(label: String, vararg v: Int) = "§label:§{v.joinToString("+")}"

fun main() {
    println(gcd(48, 18)); println(sum()); println(sum(1, 2, 3)); println(sum(*intArrayOf(4, 5))); println(tag("t", 1, 2))
}
`, out: L("6", "0", "6", "9", "t:1+2") },
    { name: "default and named arguments", code: k`
fun box(w: Int = 1, h: Int = w * 2, c: Char = '#') = "§w§h§c"

fun main() {
    println(box()); println(box(3)); println(box(h = 5)); println(box(2, 2, '*')); println(box(c = '@', w = 9))
}
`, out: L("12#", "36#", "15#", "22*", "918@") },
    { name: "if as expression", code: P(k`val a = 4; val b = 9; val m = if (a > b) a else b; println(m); val s = if (a % 2 == 0) { val t = "even"; t.uppercase() } else "odd"; println(s)`), out: L("9", "EVEN") },
    { name: "reading input lines", code: k`
fun main() {
    var line = readLine()
    var sum = 0
    while (line != null) {
        sum += line.toInt()
        line = readLine()
    }
    println(sum)
}
`, stdin: "1\n2\n3", out: "6" },

    // ---------- null safety ----------
    {
        name: "null safety operators",
        code: P(k`
val a: String? = null
val b: String? = "hey"
println(a?.length); println(b?.length); println(a ?: "none"); println(b?.uppercase() ?: "none")
println(a.toString()); println(a == null); println(b != null)
val n: Int? = b?.length
println(n?.plus(1))
println(listOf("a", null, "b").filterNotNull()); println(listOf("a", null).map { it?.uppercase() })
println(b?.let { it + "!" }); println(a?.let { it + "!" })
`),
        out: L("null", "3", "none", "HEY", "null", "true", "true", "4", "[a, b]", "[A, null]", "hey!", "null"),
    },
    {
        name: "standard exceptions and messages",
        code: P(k`
val s: String? = null
try { println(s!!.length) } catch (e: NullPointerException) { println("npe caught") }
try { "abc".toInt() } catch (e: NumberFormatException) { println(e.message) }
try { 1 / 0 } catch (e: ArithmeticException) { println(e.message) }
try { emptyList<Int>().first() } catch (e: NoSuchElementException) { println(e.message) }
try { listOf(1).first { it > 5 } } catch (e: NoSuchElementException) { println(e.message) }
try { error("boom") } catch (e: IllegalStateException) { println(e) }
try { require(false) } catch (e: IllegalArgumentException) { println(e.message) }
try { check(1 > 2) { "bad state" } } catch (e: Exception) { println(e) }
try { throw UnsupportedOperationException("nope") } catch (e: RuntimeException) { println(e::class.simpleName) }
println(try { 10 / 2 } catch (e: Exception) { -1 })
try { listOf(1, 2).get(5) } catch (e: IndexOutOfBoundsException) { println("oob") }
try { mapOf("a" to 1).getValue("z") } catch (e: NoSuchElementException) { println(e.message) }
`),
        out: L("npe caught", 'For input string: "abc"', "/ by zero", "List is empty.", "Collection contains no element matching the predicate.", "java.lang.IllegalStateException: boom", "Failed requirement.", "java.lang.IllegalStateException: bad state", "UnsupportedOperationException", "5", "oob", "Key z is missing in the map."),
    },
    { name: "finally runs and order", code: k`
fun f(): Int {
    try {
        return 1
    } finally {
        println("cleanup")
    }
}

fun main() {
    println(f())
    try {
        try { throw RuntimeException("inner") } finally { println("f1") }
    } catch (e: Exception) {
        println("outer §{e.message}")
    }
}
`, out: L("cleanup", "1", "f1", "outer inner") },
    {
        name: "custom exceptions and Result",
        code: k`
class AppError(val code: Int, msg: String) : Exception(msg)
class Sub : Exception()

fun risky(n: Int) {
    if (n > 1) throw AppError(n, "too big: §n")
}

fun main() {
    try { risky(5) } catch (e: AppError) { println("§{e.code} §{e.message}") }
    try { throw Sub() } catch (e: Exception) { println(e.message); println(e) }
    try { risky(9) } catch (e: Exception) { println(e) }
    val r = runCatching { risky(3) }
    println(r.isFailure); println(r.exceptionOrNull() is AppError)
    println(runCatching { 5 }.getOrNull()); println(runCatching { error("x") }.getOrElse { -1 }); println(Result.success(2)); println(runCatching { 1 / 0 }.recover { 0 }.getOrNull())
}
`,
        out: L("5 too big: 5", "null", "Sub", "AppError: too big: 9", "true", "true", "5", "-1", "Success(2)", "0"),
    },
    { name: "type checks and casts", code: P(k`val o: Any = "s"; println(o as String); println(o as? Int); try { o as Int } catch (e: ClassCastException) { println("cce") }; println(o is String); println(o !is Int)`), out: L("s", "null", "cce", "true", "true") },

    // ---------- classes ----------
    {
        name: "init order and secondary constructor",
        code: k`
class A(val x: Int) {
    val y = x * 2
    init { println("init x=§x y=§y") }
    val z: Int get() = x + y
    fun show() = "A(§x,§y,§z)"
    constructor() : this(7) { println("secondary") }
}

fun main() {
    println(A(1).show())
    println(A().show())
}
`,
        out: L("init x=1 y=2", "A(1,2,3)", "init x=7 y=14", "secondary", "A(7,14,21)"),
    },
    {
        name: "property setter with field",
        code: k`
class T {
    var c: Int = 0
        set(v) { field = v.coerceIn(0, 100) }
    val f: Int get() = c * 9 / 5 + 32
}

fun main() {
    val t = T()
    t.c = 150; println(t.c)
    t.c = -5; println(t.c)
    t.c = 100; println(t.f)
}
`,
        out: L("100", "0", "212"),
    },
    {
        name: "data class behaviour",
        code: k`
data class U(val id: Int, var name: String, val tags: List<String> = emptyList())

fun main() {
    val u = U(1, "a")
    val v = u.copy(name = "b", tags = listOf("x"))
    println(u); println(v); println(u == U(1, "a")); println(u == v); println(u.hashCode() == U(1, "a").hashCode())
    val (id, nm) = v
    println("§id §nm"); println(u.component1()); println(setOf(u, U(1, "a")).size)
    v.name = "c"; println(v.name)
    println(listOf(U(2, "z"), U(1, "y")).sortedBy { it.id }.map { it.name })
}
`,
        out: L("U(id=1, name=a, tags=[])", "U(id=1, name=b, tags=[x])", "true", "false", "true", "1 b", "1", "1", "c", "[y, z]"),
    },
    {
        name: "object and companion object",
        code: k`
object Reg {
    private val items = mutableListOf<String>()
    fun add(s: String): Int { items.add(s); return items.size }
    val count get() = items.size
}

class Cfg {
    companion object {
        const val MAX = 3
        var made = 0
        fun create(): Cfg { made++; return Cfg() }
    }
}

fun main() {
    println(Reg.add("a")); println(Reg.add("b")); println(Reg.count)
    Cfg.create(); Cfg.create()
    println(Cfg.made); println(Cfg.MAX)
}
`,
        out: L("1", "2", "2", "2", "3"),
    },
    {
        name: "enum with abstract member",
        code: k`
enum class Op(val sym: String) {
    ADD("+") { override fun apply(a: Int, b: Int) = a + b },
    MUL("*") { override fun apply(a: Int, b: Int) = a * b };

    abstract fun apply(a: Int, b: Int): Int
}

enum class Lv { LOW, HIGH }

fun f(l: Lv) = when (l) {
    Lv.LOW -> "l"
    Lv.HIGH -> "h"
}

fun main() {
    for (o in Op.entries) println("§{o.name} §{o.sym} §{o.apply(3, 4)} §{o.ordinal}")
    println(Op.valueOf("MUL").sym); println(Op.ADD); println(Op.values().map { it.sym })
    println(Op.ADD == Op.ADD); println(Op.ADD.compareTo(Op.MUL) < 0)
    println(f(Lv.HIGH))
}
`,
        out: L("ADD + 7 0", "MUL * 12 1", "*", "ADD", "[+, *]", "true", "true", "h"),
    },
    {
        name: "sealed class expression tree",
        code: k`
sealed class Expr
data class Num(val v: Int) : Expr()
data class Add(val l: Expr, val r: Expr) : Expr()
data class Mul(val l: Expr, val r: Expr) : Expr()
object Zero : Expr()

fun ev(e: Expr): Int = when (e) {
    is Num -> e.v
    is Add -> ev(e.l) + ev(e.r)
    is Mul -> ev(e.l) * ev(e.r)
    Zero -> 0
}

fun main() {
    println(ev(Add(Num(2), Mul(Num(3), Num(4)))))
    println(ev(Zero))
    println(Add(Num(1), Num(2)))
}
`,
        out: L("14", "0", "Add(l=Num(v=1), r=Num(v=2))"),
    },
    {
        name: "interfaces, abstract classes, super, anonymous object",
        code: k`
interface Named { val name: String; fun hello() = "hi §name" }
interface Aged { val age: Int }
abstract class Base(override val name: String) : Named {
    abstract fun kind(): String
    override fun toString() = "§{kind()}:§name"
}
class Kid(name: String, override val age: Int) : Base(name), Aged {
    override fun kind() = "kid"
    override fun hello() = super.hello() + "!"
}

fun main() {
    val k = Kid("Zo", 5)
    println(k); println(k.hello()); println(k.age); println(k is Named); println(k is Aged); println(k is Base)
    val xs: List<Named> = listOf(k, object : Named { override val name = "anon" })
    println(xs.map { it.hello() })
}
`,
        out: L("kid:Zo", "hi Zo!", "5", "true", "true", "true", "[hi Zo!, hi anon]"),
    },
    {
        name: "operator overloading, infix, extensions",
        code: k`
data class V(val x: Int, val y: Int) {
    operator fun plus(o: V) = V(x + o.x, y + o.y)
    operator fun times(k: Int) = V(x * k, y * k)
    operator fun unaryMinus() = V(-x, -y)
    operator fun get(i: Int) = if (i == 0) x else y
    operator fun compareTo(o: V) = (x + y) - (o.x + o.y)
}

infix fun Int.pow2(e: Int): Int { var r = 1; repeat(e) { r *= this }; return r }
fun String.vowels() = count { it in "aeiou" }

fun main() {
    val a = V(1, 2); val b = V(3, 4)
    println(a + b); println(a * 3); println(-a); println(a[1]); println(a < b); println(2 pow2 5); println("education".vowels())
}
`,
        out: L("V(x=4, y=6)", "V(x=3, y=6)", "V(x=-1, y=-2)", "2", "true", "32", "5"),
    },
    {
        name: "generic class and functions",
        code: k`
class Stack<T> {
    private val items = mutableListOf<T>()
    fun push(x: T) { items.add(x) }
    fun pop(): T? = if (items.isEmpty()) null else items.removeAt(items.size - 1)
    val size get() = items.size
}
fun <T> swap(p: Pair<T, T>) = Pair(p.second, p.first)
fun <T : Comparable<T>> biggest(a: T, b: T) = if (a > b) a else b

fun main() {
    val s = Stack<Int>()
    s.push(1); s.push(2)
    println(s.pop()); println(s.size); println(s.pop()); println(s.pop())
    println(swap(1 to 2)); println(biggest("a", "b")); println(biggest(3, 2))
}
`,
        out: L("2", "1", "1", "null", "(2, 1)", "b", "3"),
    },
    { name: "extension properties", code: k`
val String.lastChar: Char get() = this[length - 1]
val <T> List<T>.second get() = this[1]

fun main() {
    println("abc".lastChar)
    println(listOf(1, 2, 3).second)
}
`, out: L("c", "2") },
    {
        name: "lateinit and lazy",
        code: k`
class S {
    lateinit var name: String
    val v: Int by lazy { println("computed"); 42 }
}

fun main() {
    val s = S()
    try { println(s.name) } catch (e: UninitializedPropertyAccessException) { println("not set") }
    s.name = "n"; println(s.name)
    println("before"); println(s.v); println(s.v)
}
`,
        out: L("not set", "n", "before", "computed", "42", "42"),
    },
    { name: "top-level lazy property", code: k`
val x by lazy { println("computing"); 42 }

fun main() {
    println("start")
    println(x)
    println(x)
}
`, out: L("start", "computing", "42", "42") },
    { name: "identity and equality", code: k`
class Q
fun main() {
    val q = Q()
    println(q === q); println(Q() == Q()); println(Q() === Q())
    val a = "x"; val b = "x"; println(a == b)
}
`, out: L("true", "false", "false", "true") },
    { name: "init blocks and property order", code: k`
class A {
    init { println("init1") }
    val x = run { println("prop"); 1 }
    init { println("init2 x=§x") }
}
fun main() { A() }
`, out: L("init1", "prop", "init2 x=1") },
    { name: "inheritance constructors order", code: k`
open class Base(val n: Int) { init { println("Base §n") }; open fun who() = "base" }
class Child : Base(5) { init { println("Child") }; override fun who() = "child+" + super.who() }
fun main() { println(Child().who()) }
`, out: L("Base 5", "Child", "child+base") },
    { name: "nested and inner class names", code: k`
class Outer { class Nested(val v: Int) { fun twice() = v * 2 } }
fun main() { println(Outer.Nested(4).twice()) }
`, out: "8" },
    { name: "interface delegation", code: k`
interface Sound { fun make(): String }
class Dog : Sound { override fun make() = "woof" }
class Loud(private val s: Sound) : Sound by s
fun main() { println(Loud(Dog()).make()) }
`, out: "woof" },

    // ---------- lambdas ----------
    {
        name: "lambdas and function types",
        code: k`
fun twice(f: (Int) -> Int, x: Int) = f(f(x))
fun run3(block: () -> Unit) { repeat(3) { block() } }

fun main() {
    val add = { a: Int, b: Int -> a + b }
    val sq: (Int) -> Int = { it * it }
    println(add(2, 3)); println(sq(4)); println(listOf(1, 2, 3).map(sq))
    println(twice({ it + 3 }, 1)); println(twice(sq, 3))
    var c = 0
    run3 { c++ }
    println(c)
}
`,
        out: L("5", "16", "[1, 4, 9]", "7", "81", "3"),
    },
    {
        name: "scope functions",
        code: P(k`
val s = StringBuilder().apply { append("x"); append(1) }.toString(); println(s)
println("abc".let { it.length }); println(5.also { println("also §it") }); println("hi".run { length + 1 }); println(with("abc") { uppercase() }); println(10.takeIf { it > 5 }); println(10.takeUnless { it > 5 })
val l = mutableListOf(1).also { it.add(2) }; println(l)
`),
        out: L("x1", "3", "also 5", "5", "3", "ABC", "10", "null", "[1, 2]"),
    },
    {
        name: "closures and returned functions",
        code: k`
fun adder(n: Int): (Int) -> Int = { it + n }
fun compose(f: (Int) -> Int, g: (Int) -> Int): (Int) -> Int = { g(f(it)) }
fun counter(): () -> Int { var c = 0; return { c += 1; c } }

fun main() {
    val a5 = adder(5)
    println(a5(1)); println(listOf(1, 2).map(adder(10))); println(compose({ it + 1 }, { it * 2 })(5))
    val fs = listOf<(Int) -> Int>({ it + 1 }, { it * 2 })
    println(fs.map { f -> f(10) })
    val c1 = counter(); val c2 = counter()
    println(c1()); println(c1()); println(c2())
}
`,
        out: L("6", "[11, 12]", "12", "[11, 20]", "1", "2", "1"),
    },
    { name: "function references", code: P(k`println(listOf("a", "bb").map(String::length)); println(listOf(3, 1, 2).sortedBy(Int::unaryMinus)); listOf(1, 2, 3).forEach(::println); val up = String::uppercase; println(up("x"))`), out: L("[1, 2]", "[3, 2, 1]", "1", "2", "3", "X") },
    { name: "receiver lambda parameter", code: k`
class Cfg { var name = ""; var size = 0 }
fun build(block: Cfg.() -> Unit): Cfg { val c = Cfg(); c.block(); return c }
fun main() {
    val c = build { name = "n"; size = 3 }
    println("§{c.name} §{c.size}")
}
`, out: "n 3" },
    { name: "buildList and generics HOF", code: k`
fun <T> List<T>.myFilter(p: (T) -> Boolean): List<T> { val r = mutableListOf<T>(); for (x in this) if (p(x)) r.add(x); return r }
fun main() {
    println(buildList { add(1); add(2); addAll(listOf(3, 4)) }.myFilter { it % 2 == 0 })
    println(listOf("x", "yy").myFilter { it.length > 1 })
}
`, out: L("[2, 4]", "[yy]") },

    // ---------- coroutines (simplified, virtual clock) ----------
    {
        name: "launch order follows the clock",
        code: k`
import kotlinx.coroutines.*

fun main() = runBlocking {
    launch { delay(200); println("A") }
    launch { delay(100); println("B") }
    println("main")
}
`,
        out: L("main", "B", "A"),
    },
    {
        name: "async runs in parallel",
        code: k`
import kotlinx.coroutines.*
import kotlin.system.measureTimeMillis

fun main() = runBlocking {
    val t = measureTimeMillis {
        coroutineScope {
            val a = async { delay(300); 1 }
            val b = async { delay(200); 2 }
            println(a.await() + b.await())
        }
    }
    println("took §t")
    val t2 = measureTimeMillis { delay(100); delay(100); delay(100) }
    println("seq §t2")
}
`,
        out: L("3", "took 300", "seq 300"),
    },
    {
        name: "join waits for a job",
        code: k`
import kotlinx.coroutines.*

fun main() = runBlocking {
    val j = launch { delay(50); println("job") }
    println("before")
    j.join()
    println("after")
}
`,
        out: L("before", "job", "after"),
    },
    {
        name: "launch loop and interleaving",
        code: k`
import kotlinx.coroutines.*

fun main() = runBlocking {
    launch { repeat(3) { delay(100); println("A§it") } }
    launch { repeat(2) { delay(130); println("B§it") } }
    println("start")
}
`,
        out: L("start", "A0", "B0", "A1", "B1", "A2"),
    },
    {
        name: "failure at await",
        code: k`
import kotlinx.coroutines.*

suspend fun bad(): Int { delay(10); throw IllegalStateException("oops") }

fun main() = runBlocking {
    try {
        coroutineScope {
            val d = async { bad() }
            println(d.await())
        }
    } catch (e: IllegalStateException) {
        println("caught §{e.message}")
    }
    println("done")
}
`,
        out: L("caught oops", "done"),
    },
    {
        name: "structured scope waits for children",
        code: k`
import kotlinx.coroutines.*

fun main() = runBlocking {
    coroutineScope {
        launch { delay(300); println("slow") }
        launch { delay(100); println("fast") }
        println("waiting")
    }
    println("all done")
}
`,
        out: L("waiting", "fast", "slow", "all done"),
    },
    {
        name: "suspend functions in sequence",
        code: k`
import kotlinx.coroutines.*

suspend fun f(n: Int): Int { delay(100L * n); return n * 10 }

fun main() = runBlocking {
    println(f(1) + f(2))
    println(System.currentTimeMillis() % 1000 >= 0)
}
`,
        out: L("30", "true"),
    },
];

export const ERRORS: ErrCase[] = [
    { name: "type mismatch String to Int", code: P(k`val x: Int = "a"`), kind: "compile", msg: "Type mismatch: inferred type is String but Int was expected" },
    { name: "null into non-null", code: P(k`val s: String = null`), kind: "compile", msg: "Null can not be a value of a non-null type String" },
    { name: "val reassigned", code: P(k`
val v = 1
v = 2
`), kind: "compile", msg: "Val cannot be reassigned" },
    { name: "var type is fixed", code: P(k`
var n = 1
n = "text"
`), kind: "compile", msg: "Type mismatch: inferred type is String but Int was expected" },
    { name: "nullable receiver", code: P(k`
val s: String? = readLine()
println(s.length)
`), kind: "compile", msg: "Only safe (?.) or non-null asserted (!!.) calls are allowed on a nullable receiver of type String?" },
    { name: "non-exhaustive when on sealed", code: k`
sealed class S
class A : S()
class B : S()
fun f(s: S): String = when (s) { is A -> "a" }
fun main() { println(f(A())) }
`, kind: "compile", msg: "'when' expression must be exhaustive, add necessary 'is B' branch or 'else' branch instead" },
    { name: "non-exhaustive when on enum", code: k`
enum class C { R, G, B }
fun f(c: C) = when (c) { C.R -> 1; C.G -> 2 }
fun main() { println(f(C.R)) }
`, kind: "compile", msg: "'when' expression must be exhaustive, add necessary 'B' branch or 'else' branch instead" },
    { name: "when expression needs else", code: P(k`
val x = 3
val s = when (x) { 1 -> "a"; 2 -> "b" }
println(s)
`), kind: "compile", msg: "'when' expression must be exhaustive, add necessary 'else' branch" },
    { name: "unresolved reference", code: P(k`println(foo)`), kind: "compile", msg: "Unresolved reference: foo" },
    { name: "unresolved function", code: P(k`println(5.nothing())`), kind: "compile", msg: "Unresolved reference: nothing" },
    { name: "final class cannot be inherited", code: k`
class A
class B : A()
fun main() { println(B()) }
`, kind: "compile", msg: "This type is final, so it cannot be inherited from" },
    { name: "override needs the keyword", code: k`
open class A { open fun f() = 1 }
class B : A() { fun f() = 2 }
fun main() { println(B().f()) }
`, kind: "compile", msg: "'f' hides member of supertype 'A' and needs 'override' modifier" },
    { name: "override of a final member", code: k`
open class A { fun f() = 1 }
class B : A() { override fun f() = 2 }
fun main() { println(B().f()) }
`, kind: "compile", msg: "'f' in 'A' is final and cannot be overridden" },
    { name: "abstract member not implemented", code: k`
abstract class A { abstract fun f(): Int }
class B : A()
fun main() { println(B().f()) }
`, kind: "compile", msg: "Class 'B' is not abstract and does not implement abstract member 'f'" },
    { name: "abstract class cannot be created", code: k`
abstract class A { abstract fun f(): Int }
fun main() { println(A().f()) }
`, kind: "compile", msg: "Cannot create an instance of an abstract class" },
    { name: "missing return", code: k`
fun f(x: Int): Int {
    if (x > 0) return 1
}
fun main() { println(f(1)) }
`, kind: "compile", msg: "A 'return' expression required in a function with a block body ('{...}')" },
    { name: "suspend call outside a coroutine", code: k`
import kotlinx.coroutines.*

fun main() {
    delay(10)
}
`, kind: "compile", msg: "Suspend function 'delay' should be called only from a coroutine or another suspend function" },
    { name: "integer literal for Double", code: P(k`
val d: Double = 5
println(d)
`), kind: "compile", msg: "The integer literal does not conform to the expected type Double" },
    { name: "private member", code: k`
class A(private val secret: Int)
fun main() { println(A(1).secret) }
`, kind: "compile", msg: "Cannot access 'secret': it is private in 'A'" },
    { name: "private setter", code: k`
class P { var s = 0
    private set }
fun main() { val p = P(); p.s = 2 }
`, kind: "compile", msg: "Cannot assign to 's': the setter is private in 'P'" },
    { name: "missing argument", code: k`
fun f(a: Int, b: Int) = a + b
fun main() { println(f(1)) }
`, kind: "compile", msg: "No value passed for parameter 'b'" },
    { name: "List has no add", code: P(k`
val l = listOf(1)
l.add(2)
`), kind: "compile", msg: "Unresolved reference: add" },
    { name: "missing import", code: P(k`println(sqrt(4.0))`), kind: "compile", msg: "Unresolved reference: sqrt" },
    { name: "wrong argument type", code: k`
fun f(a: Int) = a
fun main() { println(f("x")) }
`, kind: "compile", msg: "Type mismatch: inferred type is String but Int was expected" },
    { name: "overrides nothing", code: k`
open class A
class B : A() { override fun g() = 1 }
fun main() { println(B()) }
`, kind: "compile", msg: "'g' overrides nothing" },
    { name: "Float is not supported", code: P(k`val f = 1.5f`), kind: "syntax", msg: "Float" },
    { name: "missing closing paren", code: P(k`println("a"`), kind: "syntax", msg: "Expecting ')'" },
    { name: "unclosed string", code: P(k`println("abc)`), kind: "syntax", msg: "Unclosed string literal" },
    { name: "runtime uncaught exception", code: P(k`println("before"); error("boom")`), kind: "runtime", msg: 'Exception in thread "main" java.lang.IllegalStateException: boom' },
    { name: "runtime uncaught custom exception", code: k`
class MyEx(m: String) : Exception(m)
fun main() { throw MyEx("bad") }
`, kind: "runtime", msg: 'Exception in thread "main" MyEx: bad' },
    { name: "infinite loop is stopped", code: P(k`while (true) { }`), kind: "runtime", msg: "ran for too long" },
    { name: "integer division by zero", code: P(k`println(1 / 0)`), kind: "runtime", msg: 'Exception in thread "main" java.lang.ArithmeticException: / by zero' },
    { name: "stack overflow", code: k`
fun f(n: Int): Int = f(n + 1) + 1
fun main() { println(f(0)) }
`, kind: "runtime", msg: "StackOverflowError" },
];
