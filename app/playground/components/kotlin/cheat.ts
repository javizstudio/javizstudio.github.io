// Kotlin Quest: the cheat sheet and the "coming from Java" table.
export type CheatSection = { icon: string; title: string; rows: { code: string; note: string }[] };

export const CHEAT: CheatSection[] = [
    {
        icon: "🌱",
        title: "Basics",
        rows: [
            { code: "val x = 5  /  var y = 5", note: "val never changes. var can. The type is inferred." },
            { code: "7 / 2  →  3     7 / 2.0  →  3.5", note: "Int / Int drops the fraction. Doubles print as 3.0." },
            { code: "\"Hi $name, ${a + b}\"", note: "String templates." },
            { code: "val s = if (a > b) a else b", note: "if is an expression. No ternary operator." },
            { code: "when (x) { 1 -> … ; in 2..5 -> … ; else -> … }", note: "when replaces switch. No break." },
        ],
    },
    {
        icon: "🧰",
        title: "Functions",
        rows: [
            { code: "fun sq(n: Int): Int = n * n", note: "Single-expression function." },
            { code: "fun f(a: Int, b: Int = 1)  →  f(5, b = 2)", note: "Default and named arguments." },
            { code: "fun String.shout() = uppercase() + \"!\"", note: "Extension function." },
            { code: "for (i in 1..5) / 1 until 5 / 5 downTo 1 / 1..10 step 2", note: "Ranges and loops." },
            { code: "fun sum(vararg n: Int) = n.sum()", note: "Any number of arguments." },
        ],
    },
    {
        icon: "🛟",
        title: "Null safety",
        rows: [
            { code: "var s: String? = null", note: "A ? makes a type nullable." },
            { code: "s?.length", note: "Safe call: null if s is null." },
            { code: "s?.length ?: 0", note: "Elvis: a default for null." },
            { code: "s?.let { println(it) }", note: "Run only when not null." },
            { code: "s!!.length", note: "Assert not null (can crash). Avoid." },
            { code: "if (x is String) x.length", note: "Smart cast after a check." },
        ],
    },
    {
        icon: "🏗",
        title: "Classes",
        rows: [
            { code: "class P(val name: String, var age: Int)", note: "Primary constructor creates properties." },
            { code: "data class Pt(val x: Int, val y: Int)", note: "toString, equals, copy, destructuring." },
            { code: "object Config { … }", note: "A singleton." },
            { code: "companion object { fun make() = … }", note: "Replaces static." },
            { code: "enum class Dir { N, S; fun f() = … }", note: "entries, name, ordinal." },
            { code: "sealed interface S  +  when (s) { is A -> … }", note: "Closed hierarchy, exhaustive when." },
            { code: "var x = 0\n    private set", note: "Read from outside, change inside." },
        ],
    },
    {
        icon: "🧬",
        title: "Inheritance",
        rows: [
            { code: "open class A  /  abstract class B", note: "Classes are final by default." },
            { code: "class C : A(args), Iface", note: "Parent constructor call in the header." },
            { code: "override fun f() = super.f() + 1", note: "override is required." },
            { code: "interface I { fun f() = \"default\" }", note: "Interfaces can have code." },
        ],
    },
    {
        icon: "📚",
        title: "Collections",
        rows: [
            { code: "listOf / mutableListOf / setOf / mapOf", note: "Read-only and mutable versions." },
            { code: "xs.filter { }.map { }.sum()", note: "Chains. Each step returns a new list." },
            { code: "xs.fold(0) { acc, x -> acc + x }", note: "Combine into one value." },
            { code: "xs.groupBy { it.length }", note: "Map of key to list." },
            { code: "xs.associateBy { it.id }", note: "Map of key to item." },
            { code: "xs.sortedBy { } / sortedWith(compareBy({ }, { }))", note: "Sorting. Stable." },
            { code: "xs.any { } / all { } / none { } / partition { }", note: "Questions about a list." },
            { code: "xs.asSequence().map { }.first { }", note: "Lazy pipeline, one item at a time." },
            { code: "map[\"k\"] = 1  /  map[\"k\"] ?: 0", note: "Map access returns V?." },
        ],
    },
    {
        icon: "λ",
        title: "Lambdas and scope functions",
        rows: [
            { code: "{ x: Int -> x * 2 }  /  { it * 2 }", note: "A lambda. it is the single parameter." },
            { code: "run(3) { println(it) }", note: "Trailing lambda goes outside ()." },
            { code: "x.let { it + 1 }", note: "Result: the block's value. Object is it." },
            { code: "x.apply { a = 1 }", note: "Result: x. Object is this. For setup." },
            { code: "x.also { log(it) }", note: "Result: x. Object is it. Side effects." },
            { code: "x.run { a + b }  /  with(x) { a + b }", note: "Result: the block's value. Object is this." },
            { code: "::isOdd", note: "A reference to a function." },
        ],
    },
    {
        icon: "📦",
        title: "Generics",
        rows: [
            { code: "class Box<T>(val v: T)", note: "Type parameter." },
            { code: "fun <T : Comparable<T>> max(xs: List<T>): T?", note: "Bound: T can be compared." },
        ],
    },
    {
        icon: "🧯",
        title: "Exceptions",
        rows: [
            { code: "try { … } catch (e: Exception) { … } finally { … }", note: "try is an expression." },
            { code: "require(x > 0) { \"msg\" }", note: "Bad argument: IllegalArgumentException." },
            { code: "check(ok)  /  error(\"msg\")", note: "Bad state: IllegalStateException." },
            { code: "runCatching { … }.getOrNull()", note: "Success(value) or Failure(error)." },
            { code: "class MyEx(val n: Int) : Exception(\"msg\")", note: "Custom exception." },
        ],
    },
    {
        icon: "⏱",
        title: "Coroutines (simplified here)",
        rows: [
            { code: "suspend fun f() { delay(100) }", note: "Can pause without blocking a thread." },
            { code: "runBlocking { … }", note: "Starts a coroutine from normal code." },
            { code: "coroutineScope { launch { … }; launch { … } }", note: "Waits for all children." },
            { code: "val a = async { … }; a.await()", note: "A job with a result." },
        ],
    },
];

export const JAVA_TABLE: { java: string; kotlin: string }[] = [
    { java: "public static void main(String[] args)", kotlin: "fun main()" },
    { java: "final int x = 5;  /  int x = 5;", kotlin: "val x = 5  /  var x = 5" },
    { java: "cond ? a : b", kotlin: "if (cond) a else b" },
    { java: "switch (x) { case 1: … break; }", kotlin: "when (x) { 1 -> … }" },
    { java: "for (int i = 0; i < n; i++)", kotlin: "for (i in 0 until n)" },
    { java: "new Person(\"Ann\", 30)", kotlin: "Person(\"Ann\", 30)" },
    { java: "record Point(int x, int y) {}", kotlin: "data class Point(val x: Int, val y: Int)" },
    { java: "static method / constant", kotlin: "companion object { … }" },
    { java: "Optional<String>, if (s != null)", kotlin: "String?  with ?. and ?:" },
    { java: "list.stream().filter(…).map(…).collect(…)", kotlin: "list.filter { }.map { }" },
    { java: "instanceof + cast", kotlin: "is with a smart cast" },
    { java: "class is open by default", kotlin: "class is final unless open" },
    { java: "throws IOException (checked)", kotlin: "no checked exceptions" },
    { java: "StringUtils.isBlank(s)", kotlin: "s.isBlank()  (or an extension function)" },
];
