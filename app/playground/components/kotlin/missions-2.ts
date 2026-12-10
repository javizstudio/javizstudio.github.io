// Kotlin Quest missions, part 2: classes, interfaces and inheritance, collections.
import { k, m, out, type KMission } from "./kit";

export const part2: KMission[] = [
    // ---------- World 3: classes ----------
    {
        id: "class-basics",
        world: 3,
        icon: "🏗",
        title: "Classes and properties",
        story: "A class header can list its constructor parameters. Put val or var before one and it becomes a property too. A property can also be computed with a getter, so there is no getArea() method to write.",
        goal: "Write class Rectangle(val width: Int, val height: Int) with a computed property area and a function perimeter().",
        hint: "class Rectangle(val width: Int, val height: Int) { val area: Int get() = width * height  fun perimeter() = 2 * (width + height) }",
        learned: "The primary constructor lives in the class header. val/var in it creates properties. A getter (get() = …) computes a value each time it is read. You create objects without new: Rectangle(3, 4).",
        java: "No new, no getters and setters to write by hand, no constructor body that copies parameters. One line replaces a field, a getter and the constructor assignment.",
        quiz: { question: "How do you create a Rectangle in Kotlin?", options: ["Rectangle(3, 4)", "new Rectangle(3, 4)", "Rectangle.new(3, 4)"], answer: 0 },
        kind: "fn",
        starter: k`
class Rectangle(val width: Int, val height: Int) {
    // TODO: add a computed property area and a function perimeter()
}
`,
        solution: k`
class Rectangle(val width: Int, val height: Int) {
    val area: Int
        get() = width * height

    fun perimeter(): Int = 2 * (width + height)
}
`,
        cases: [
            { main: m('val r = Rectangle(3, 4)\nprintln(r.area)\nprintln(r.perimeter())\nprintln(r.width)\nprintln(Rectangle(5, 5).area)'), out: out("12", "14", "3", "25") },
            { main: m('println(Rectangle(1, 1).perimeter())\nprintln(Rectangle(0, 9).area)'), out: out("4", "0") },
        ],
        wrong: ['class Rectangle(val width: Int, val height: Int) {\n    val area: Int = width + height\n    fun perimeter(): Int = 2 * (width + height)\n}\n'],
    },
    {
        id: "data-class",
        world: 3,
        icon: "📇",
        title: "Data classes",
        story: "Put data before class and Kotlin writes toString, equals, hashCode and copy for you. It also lets you take an object apart with val (a, b) = point. Use data classes for plain information.",
        goal: "Make Point a data class with x and y. Then write mirror(p: Point): Point that returns a copy with x negated, using copy.",
        hint: "data class Point(val x: Int, val y: Int)   fun mirror(p: Point) = p.copy(x = -p.x)",
        learned: "A data class prints as Point(x=1, y=2), compares by value (==) and has copy(). Destructuring: val (a, b) = point. Only constructor properties take part.",
        java: "Replaces a Java record or a class with Lombok @Data. == compares values, like equals(). Use === to compare references.",
        quiz: { question: "What does Point(1, 2) == Point(1, 2) give for a data class?", options: ["true", "false", "A compile error"], answer: 0 },
        kind: "fn",
        starter: k`
class Point(val x: Int, val y: Int)

fun mirror(p: Point): Point {
    return p // TODO
}
`,
        solution: k`
data class Point(val x: Int, val y: Int)

fun mirror(p: Point): Point = p.copy(x = -p.x)
`,
        cases: [
            { main: m('println(Point(1, 2))\nprintln(mirror(Point(3, 4)))\nprintln(Point(1, 2) == Point(1, 2))\nval (a, b) = Point(5, 6)\nprintln(a + b)'), out: out("Point(x=1, y=2)", "Point(x=-3, y=4)", "true", "11") },
            { main: m('val p = Point(0, 7)\nprintln(mirror(p) == p)\nprintln(p.copy(y = 1))\nprintln(Point(1, 2) == Point(2, 1))'), out: out("true", "Point(x=0, y=1)", "false") },
        ],
        wrong: ['data class Point(val x: Int, val y: Int)\nfun mirror(p: Point): Point = Point(p.y, p.x)\n', 'class Point(val x: Int, val y: Int)\nfun mirror(p: Point): Point = Point(-p.x, p.y)\n'],
        need: [{ re: /\bdata\s+class\b/, why: "Make Point a data class." }],
    },
    {
        id: "object-companion",
        world: 3,
        icon: "🏠",
        title: "object and companion object",
        story: "An object declaration makes a single instance (a singleton) with no class to instantiate. A companion object holds what Java would make static: factory functions and constants. Kotlin has no static keyword.",
        goal: "Write object Logger with a var count and log(msg: String): String that adds 1 to count and returns \"[1] msg\" (the number is the new count). Then give class User a companion object with create(name) that trims the name and makes the first letter upper case.",
        hint: "object Logger { var count = 0  fun log(msg: String): String { count++ …} }   companion object { fun create(name: String) = User(…) }",
        learned: "object is a ready-made singleton, created the first time it is used. companion object members are called on the class: User.create(\"ann\"). It is the place for factories.",
        java: "No static keyword and no getInstance(). object replaces the singleton pattern and companion object replaces static members.",
        quiz: { question: "How does Kotlin replace static methods?", options: ["A companion object", "The static keyword", "The final keyword"], answer: 0 },
        kind: "fn",
        starter: k`
object Logger {
    // TODO: var count and fun log(msg: String): String
}

class User(val name: String) {
    // TODO: companion object with create(name: String): User
}
`,
        solution: k`
object Logger {
    var count = 0

    fun log(msg: String): String {
        count++
        return "[§count] §msg"
    }
}

class User(val name: String) {
    companion object {
        fun create(name: String): User = User(name.trim().replaceFirstChar { it.uppercase() })
    }
}
`,
        cases: [
            { main: m('println(Logger.log("a"))\nprintln(Logger.log("b"))\nprintln(Logger.count)\nprintln(User.create("  ann ").name)\nprintln(User.create("bob").name)'), out: out("[1] a", "[2] b", "2", "Ann", "Bob") },
            { main: m('println(Logger.log("x"))\nprintln(User.create("zed").name)'), out: out("[1] x", "Zed") },
        ],
        wrong: ['class Logger {\n    var count = 0\n    fun log(msg: String): String { count++; return "[$count] $msg" }\n}\nclass User(val name: String) {\n    companion object { fun create(name: String) = User(name) }\n}\n'],
        need: [{ re: /companion\s+object/, why: "Use a companion object for create." }],
    },
    {
        id: "enum",
        world: 3,
        icon: "🧭",
        title: "enum class",
        story: "An enum class lists a fixed set of values. Each entry is an object, so it can have properties and functions. entries gives the list of all values, and ordinal is the position of an entry.",
        goal: "Write enum class Direction with NORTH, EAST, SOUTH, WEST (in that order) and a function turnRight() that returns the next direction. After WEST comes NORTH.",
        hint: "enum class Direction { NORTH, EAST, SOUTH, WEST; fun turnRight() = entries[(ordinal + 1) % entries.size] }",
        learned: "An enum entry has name and ordinal. entries lists them. Enums can have constructors, properties and functions. A semicolon ends the entry list when members follow.",
        java: "Same idea as a Java enum. values() is now the property entries, which is safer and faster.",
        quiz: { question: "What goes after the last enum entry when functions follow?", options: ["A semicolon", "A colon", "Nothing"], answer: 0 },
        kind: "fn",
        starter: k`
enum class Direction {
    NORTH, EAST, SOUTH, WEST
    // TODO: add turnRight()
}
`,
        solution: k`
enum class Direction {
    NORTH, EAST, SOUTH, WEST;

    fun turnRight(): Direction = entries[(ordinal + 1) % entries.size]
}
`,
        cases: [
            { main: m('println(Direction.NORTH.turnRight())\nprintln(Direction.WEST.turnRight())\nprintln(Direction.entries.map { it.name.lowercase() })\nprintln(Direction.valueOf("SOUTH").ordinal)'), out: out("EAST", "NORTH", "[north, east, south, west]", "2") },
            { main: m('var d = Direction.NORTH\nrepeat(5) { d = d.turnRight() }\nprintln(d)'), out: "EAST" },
        ],
        wrong: ['enum class Direction {\n    NORTH, EAST, SOUTH, WEST;\n    fun turnRight(): Direction = entries[(ordinal + 1) % 3]\n}\n'],
        need: [{ re: /enum\s+class/, why: "Use an enum class." }],
    },
    {
        id: "sealed",
        world: 3,
        icon: "🔒",
        title: "sealed classes and exhaustive when",
        story: "A sealed type has a closed list of subtypes. When you use when on it, the compiler checks that every subtype is handled. If you add a new subtype later, every when that forgets it stops compiling.",
        goal: "Add the missing Rect branch to area(). Do not use else, so the compiler keeps checking you. Square(3) has area 9, Rect(2, 5) has area 10, Dot has area 0.",
        hint: "is Rect -> s.w * s.h",
        learned: "A sealed type plus when without else is checked by the compiler. The message 'when' expression must be exhaustive tells you which branch is missing.",
        java: "Like Java 17 sealed interfaces with pattern matching in switch. Kotlin has had it for years, and a data class is a one-line record.",
        quiz: { question: "Why avoid else in a when over a sealed type?", options: ["So the compiler tells you about new subtypes", "Because else is not allowed", "Because it is slower"], answer: 0 },
        kind: "fn",
        starter: k`
sealed interface Shape
data class Square(val side: Int) : Shape
data class Rect(val w: Int, val h: Int) : Shape
object Dot : Shape

fun area(s: Shape): Int = when (s) {
    is Square -> s.side * s.side
    Dot -> 0
}
`,
        solution: k`
sealed interface Shape
data class Square(val side: Int) : Shape
data class Rect(val w: Int, val h: Int) : Shape
object Dot : Shape

fun area(s: Shape): Int = when (s) {
    is Square -> s.side * s.side
    is Rect -> s.w * s.h
    Dot -> 0
}
`,
        cases: [
            { main: m('println(area(Square(3)))\nprintln(area(Rect(2, 5)))\nprintln(area(Dot))'), out: out("9", "10", "0") },
            { main: m('println(area(Rect(0, 4)))\nprintln(listOf(Square(1), Rect(2, 2), Dot).sumOf { area(it) })'), out: out("0", "5") },
        ],
        wrong: ['sealed interface Shape\ndata class Square(val side: Int) : Shape\ndata class Rect(val w: Int, val h: Int) : Shape\nobject Dot : Shape\n\nfun area(s: Shape): Int = when (s) {\n    is Square -> s.side * s.side\n    is Rect -> s.w + s.h\n    Dot -> 0\n}\n'],
        ban: [{ re: /\belse\b\s*->/, why: "Do not use else. List every subtype, so the compiler can check you." }],
    },
    {
        id: "property-rules",
        world: 3,
        icon: "🛡",
        title: "init, private set and require",
        story: "Hide how a value changes. A property can have a private setter: anyone can read it, only the class can change it. require(condition) { message } stops bad input by throwing IllegalArgumentException.",
        goal: "In class Player, make score settable only inside the class (private set). Make addPoints(p) reject p <= 0 with require and the message \"points must be positive\", then add p to score.",
        hint: "var score = 0\n    private set       require(p > 0) { \"points must be positive\" }",
        learned: "private set keeps a property read-only for outsiders. require checks arguments (IllegalArgumentException), check checks state (IllegalStateException). Together they protect an object's rules.",
        java: "private set replaces a private field plus a public getter and no setter. require replaces if (x) throw new IllegalArgumentException(...).",
        quiz: { question: "What does require(p > 0) throw when p is -1?", options: ["IllegalArgumentException", "NullPointerException", "Nothing"], answer: 0 },
        kind: "fn",
        starter: k`
class Player(val name: String) {
    var score = 0

    fun addPoints(p: Int) {
        score += p
    }
}
`,
        solution: k`
class Player(val name: String) {
    var score = 0
        private set

    fun addPoints(p: Int) {
        require(p > 0) { "points must be positive" }
        score += p
    }
}
`,
        cases: [
            { main: m('val p = Player("A")\np.addPoints(5)\np.addPoints(3)\nprintln(p.score)\ntry {\n    p.addPoints(-1)\n} catch (e: IllegalArgumentException) {\n    println(e.message)\n}\nprintln(p.score)'), out: out("8", "points must be positive", "8") },
            { main: m('val p = Player("B")\ntry { p.addPoints(0) } catch (e: IllegalArgumentException) { println("no: " + e.message) }\nprintln(p.name + " " + p.score)'), out: out("no: points must be positive", "B 0") },
        ],
        wrong: ['class Player(val name: String) {\n    var score = 0\n        private set\n    fun addPoints(p: Int) { score += p }\n}\n'],
        need: [{ re: /private\s+set/, why: "Add private set under the score property." }],
    },

    // ---------- World 4: interfaces and inheritance ----------
    {
        id: "interfaces",
        world: 4,
        icon: "🔌",
        title: "Interfaces with default methods",
        story: "An interface lists what a type can do. It can have default code, and a class takes it with a colon. A class can implement many interfaces. override marks every member that replaces one from a parent.",
        goal: "Write class Robot(override val name: String) that uses the default greet(). Write class Pirate(override val name: String) that overrides greet() to return \"Arr, NAME\".",
        hint: "class Pirate(override val name: String) : Greeter { override fun greet() = \"Arr, $name\" }",
        learned: "A class lists interfaces after a colon. override is required, so you never replace something by accident. Interface functions can have bodies.",
        java: "Like a Java interface with default methods. override is a real keyword, not an annotation, and the compiler insists on it.",
        quiz: { question: "What marks a member that replaces a parent's member?", options: ["override", "@Override annotation only", "super"], answer: 0 },
        kind: "fn",
        starter: k`
interface Greeter {
    val name: String
    fun greet(): String = "Hello, §name"
}

// TODO: class Robot and class Pirate
`,
        solution: k`
interface Greeter {
    val name: String
    fun greet(): String = "Hello, §name"
}

class Robot(override val name: String) : Greeter

class Pirate(override val name: String) : Greeter {
    override fun greet(): String = "Arr, §name"
}
`,
        cases: [
            { main: m('println(Robot("R2").greet())\nprintln(Pirate("Jack").greet())\nval all: List<Greeter> = listOf(Robot("A"), Pirate("B"))\nprintln(all.map { it.greet() })'), out: out("Hello, R2", "Arr, Jack", "[Hello, A, Arr, B]") },
            { main: m('println(Pirate("Eve").name)'), out: "Eve" },
        ],
        wrong: ['interface Greeter {\n    val name: String\n    fun greet(): String = "Hello, $name"\n}\nclass Robot(override val name: String) : Greeter\nclass Pirate(override val name: String) : Greeter\n'],
    },
    {
        id: "abstract-open",
        world: 4,
        icon: "🧬",
        title: "abstract, open and override",
        story: "In Kotlin, classes are final by default. A class must be open or abstract before another class can extend it, and a function must be open to be overridden. An abstract function has no body, and the child must provide one.",
        goal: "Write class Square(side: Int) and class Rect(w: Int, h: Int) that both extend the abstract class Shape and implement area(). describe() is already written.",
        hint: "class Square(val side: Int) : Shape(\"Square\") { override fun area() = side * side }",
        learned: "final by default: you choose what can be extended with open or abstract. Forgetting is caught early: This type is final, so it cannot be inherited from. A child calls the parent constructor in the header: Shape(\"Square\").",
        java: "Opposite default from Java: classes and methods are final unless marked open. This avoids the fragile base class problem.",
        quiz: { question: "What is the default for a Kotlin class?", options: ["final (cannot be extended)", "open", "abstract"], answer: 0 },
        kind: "fn",
        starter: k`
abstract class Shape(val name: String) {
    abstract fun area(): Int
    fun describe(): String = "§name with area §{area()}"
}

// TODO: class Square(val side: Int) and class Rect(val w: Int, val h: Int)
`,
        solution: k`
abstract class Shape(val name: String) {
    abstract fun area(): Int
    fun describe(): String = "§name with area §{area()}"
}

class Square(val side: Int) : Shape("Square") {
    override fun area(): Int = side * side
}

class Rect(val w: Int, val h: Int) : Shape("Rect") {
    override fun area(): Int = w * h
}
`,
        cases: [
            { main: m('println(Square(3).describe())\nprintln(Rect(2, 5).describe())'), out: out("Square with area 9", "Rect with area 10") },
            { main: m('val shapes: List<Shape> = listOf(Square(1), Rect(3, 3))\nprintln(shapes.sumOf { it.area() })'), out: "10" },
        ],
        wrong: ['abstract class Shape(val name: String) {\n    abstract fun area(): Int\n    fun describe(): String = "$name with area ${area()}"\n}\nclass Square(val side: Int) : Shape("Square") {\n    override fun area(): Int = side\n}\nclass Rect(val w: Int, val h: Int) : Shape("Rect") {\n    override fun area(): Int = w * h\n}\n'],
    },
    {
        id: "super-polymorphism",
        world: 4,
        icon: "👔",
        title: "super and polymorphism",
        story: "A child can call the parent's version with super. A variable of the parent type can hold any child, and calls go to the child's version. toString can be overridden to control how an object prints.",
        goal: "Write class Manager(name, base, bonus) extending Employee. Its pay() is the parent's pay plus the bonus. Printing an employee already shows NAME earns PAY.",
        hint: "class Manager(name: String, base: Int, val bonus: Int) : Employee(name, base) { override fun pay() = super.pay() + bonus }",
        learned: "super.pay() calls the parent's code. The right pay() runs for each object, even through a parent-typed variable. That is polymorphism.",
        java: "super works as in Java. The parent's constructor call is part of the class header instead of the first line of the constructor.",
        quiz: { question: "A List<Employee> holds a Manager. Which pay() runs?", options: ["The Manager's", "The Employee's", "Neither"], answer: 0 },
        kind: "fn",
        starter: k`
open class Employee(val name: String, val base: Int) {
    open fun pay(): Int = base
    override fun toString(): String = "§name earns §{pay()}"
}

// TODO: class Manager
`,
        solution: k`
open class Employee(val name: String, val base: Int) {
    open fun pay(): Int = base
    override fun toString(): String = "§name earns §{pay()}"
}

class Manager(name: String, base: Int, val bonus: Int) : Employee(name, base) {
    override fun pay(): Int = super.pay() + bonus
}
`,
        cases: [
            { main: m('println(Manager("Mia", 100, 50))\nprintln(Employee("Bob", 80))\nval team = listOf(Employee("Bob", 80), Manager("Mia", 100, 50))\nprintln(team.sumOf { it.pay() })'), out: out("Mia earns 150", "Bob earns 80", "230") },
            { main: m('println(Manager("Zed", 10, 0).pay())'), out: "10" },
        ],
        wrong: ['open class Employee(val name: String, val base: Int) {\n    open fun pay(): Int = base\n    override fun toString(): String = "$name earns ${pay()}"\n}\nclass Manager(name: String, base: Int, val bonus: Int) : Employee(name, base) {\n    override fun pay(): Int = bonus\n}\n'],
        need: [{ re: /super\.pay\(\)/, why: "Call super.pay() to reuse the parent's pay." }],
    },

    // ---------- World 5: collections ----------
    {
        id: "list-basics",
        world: 5,
        icon: "📋",
        title: "Lists: map and filter",
        story: "listOf makes a read-only list and mutableListOf one you can change. filter keeps the items that match. map changes every item. They return new lists and leave the original alone.",
        goal: "Write evenSquares(nums: List<Int>): List<Int> that keeps the even numbers and squares them.",
        hint: "nums.filter { it % 2 == 0 }.map { it * it }",
        learned: "filter and map take a lambda (it is the item). Chains read left to right. A List cannot be changed; a MutableList can.",
        java: "No stream() and collect(Collectors.toList()). The functions are on the list itself, and they are eager.",
        quiz: { question: "What does listOf(1, 2).map { it * 10 } give?", options: ["[10, 20]", "[1, 2]", "[11, 12]"], answer: 0 },
        kind: "fn",
        starter: k`
fun evenSquares(nums: List<Int>): List<Int> {
    return nums // TODO
}
`,
        solution: k`
fun evenSquares(nums: List<Int>): List<Int> = nums.filter { it % 2 == 0 }.map { it * it }
`,
        cases: [
            { main: m('println(evenSquares(listOf(1, 2, 3, 4)))\nprintln(evenSquares(emptyList()))\nprintln(evenSquares(listOf(5, 6)))'), out: out("[4, 16]", "[]", "[36]") },
            { main: m('println(evenSquares(listOf(-2, 0, 7)))'), out: "[4, 0]" },
        ],
        wrong: ['fun evenSquares(nums: List<Int>): List<Int> = nums.map { it * it }.filter { it % 2 == 1 }\n', 'fun evenSquares(nums: List<Int>): List<Int> = nums.filter { it % 2 == 0 }\n'],
        need: [{ re: /filter/, why: "Use filter." }, { re: /map/, why: "Use map." }],
    },
    {
        id: "fold-sum",
        world: 5,
        icon: "➕",
        title: "sum, max, average, fold",
        story: "Many lists need one answer: a total, a biggest value, an average. sum(), max() and average() do the usual ones. fold(start) { acc, x -> … } is the general tool. It starts with a value and combines each item.",
        goal: "Write stats(nums: List<Int>): String giving \"sum=S max=M avg=A\" (A is a Double). Write product(nums: List<Int>): Int using fold. The product of an empty list is 1.",
        hint: "\"sum=${nums.sum()} max=${nums.max()} avg=${nums.average()}\"     nums.fold(1) { acc, n -> acc * n }",
        learned: "average() returns a Double (2.5, or 5.0). fold needs a start value, so it works on empty lists. reduce has no start value and fails on an empty list.",
        java: "These replace IntStream.sum(), max() and reduce. max() returns a value (and throws on an empty list). maxOrNull() returns null instead.",
        quiz: { question: "What does emptyList<Int>().fold(1) { a, b -> a * b } give?", options: ["1", "0", "An exception"], answer: 0 },
        kind: "fn",
        starter: k`
fun stats(nums: List<Int>): String {
    return "" // TODO
}

fun product(nums: List<Int>): Int {
    return 0 // TODO
}
`,
        solution: k`
fun stats(nums: List<Int>): String = "sum=§{nums.sum()} max=§{nums.max()} avg=§{nums.average()}"

fun product(nums: List<Int>): Int = nums.fold(1) { acc, n -> acc * n }
`,
        cases: [
            { main: m('println(stats(listOf(1, 2, 3, 4)))\nprintln(stats(listOf(5)))\nprintln(stats(listOf(2, 4, 9)))\nprintln(product(listOf(2, 3, 4)))\nprintln(product(emptyList()))'), out: out("sum=10 max=4 avg=2.5", "sum=5 max=5 avg=5.0", "sum=15 max=9 avg=5.0", "24", "1") },
            { main: m('println(stats(listOf(-1, -5)))\nprintln(product(listOf(7)))'), out: out("sum=-6 max=-1 avg=-3.0", "7") },
        ],
        wrong: ['fun stats(nums: List<Int>): String = "sum=${nums.sum()} max=${nums.max()} avg=${nums.sum() / nums.size}"\nfun product(nums: List<Int>): Int = nums.fold(1) { acc, n -> acc * n }\n', 'fun stats(nums: List<Int>): String = "sum=${nums.sum()} max=${nums.max()} avg=${nums.average()}"\nfun product(nums: List<Int>): Int = nums.fold(0) { acc, n -> acc * n }\n'],
        need: [{ re: /fold/, why: "Use fold for product." }],
    },
    {
        id: "group-associate",
        world: 5,
        icon: "🗂",
        title: "groupBy and associateBy",
        story: "groupBy sorts items into a Map of key to list. associateBy makes a Map of key to one item (the last one wins when keys repeat). A Map prints as {key=value, …}.",
        goal: "Write wordLengths(words: List<String>): Map<Int, List<String>> that groups words by length. Write byFirstLetter(words: List<String>): Map<Char, String> that maps the first letter to the word.",
        hint: "words.groupBy { it.length }      words.associateBy { it.first() }",
        learned: "groupBy gives Map<Key, List<Item>>. associateBy gives Map<Key, Item>. Maps keep insertion order and are read-only unless you ask for mutableMapOf.",
        java: "Replaces Collectors.groupingBy and Collectors.toMap in one short call.",
        quiz: { question: "associateBy with a repeated key keeps…", options: ["The last item", "The first item", "Both items"], answer: 0 },
        kind: "fn",
        starter: k`
fun wordLengths(words: List<String>): Map<Int, List<String>> {
    return emptyMap() // TODO
}

fun byFirstLetter(words: List<String>): Map<Char, String> {
    return emptyMap() // TODO
}
`,
        solution: k`
fun wordLengths(words: List<String>): Map<Int, List<String>> = words.groupBy { it.length }

fun byFirstLetter(words: List<String>): Map<Char, String> = words.associateBy { it.first() }
`,
        cases: [
            { main: m('println(wordLengths(listOf("a", "bb", "cc", "d")))\nprintln(byFirstLetter(listOf("apple", "bob", "cat")))\nprintln(byFirstLetter(listOf("ant", "ape")))'), out: out("{1=[a, d], 2=[bb, cc]}", "{a=apple, b=bob, c=cat}", "{a=ape}") },
            { main: m('println(wordLengths(emptyList()))\nprintln(wordLengths(listOf("xyz", "abc")))'), out: out("{}", "{3=[xyz, abc]}") },
        ],
        wrong: ['fun wordLengths(words: List<String>): Map<Int, List<String>> = words.groupBy { it.length }\nfun byFirstLetter(words: List<String>): Map<Char, String> = words.reversed().associateBy { it.first() }\n'],
    },
    {
        id: "sorting",
        world: 5,
        icon: "🔢",
        title: "Sorting with sortedBy",
        story: "sorted() sorts by natural order. sortedBy { key } sorts by a key, sortedByDescending goes the other way. For two keys use sortedWith(compareBy({ first }, { second })). Sorting is stable: equal items keep their order.",
        goal: "Write oldestFirst(people: List<Person>) (older first) and byAgeThenName(people: List<Person>) (younger first, ties by name).",
        hint: "people.sortedByDescending { it.age }      people.sortedWith(compareBy({ it.age }, { it.name }))",
        learned: "The sorted functions return a new list. compareBy takes one or more key lambdas. Stable sorting means ties keep their original order.",
        java: "Replaces list.sort(Comparator.comparing(...).thenComparing(...)) and works without changing the original list.",
        quiz: { question: "Does sortedBy change the original list?", options: ["No, it returns a new list", "Yes", "Only for MutableList"], answer: 0 },
        kind: "fn",
        starter: k`
data class Person(val name: String, val age: Int)

fun oldestFirst(people: List<Person>): List<Person> {
    return people // TODO
}

fun byAgeThenName(people: List<Person>): List<Person> {
    return people // TODO
}
`,
        solution: k`
data class Person(val name: String, val age: Int)

fun oldestFirst(people: List<Person>): List<Person> = people.sortedByDescending { it.age }

fun byAgeThenName(people: List<Person>): List<Person> = people.sortedWith(compareBy({ it.age }, { it.name }))
`,
        cases: [
            { main: m('val ps = listOf(Person("Ann", 30), Person("Cy", 30), Person("Bob", 25))\nprintln(oldestFirst(ps).map { it.name })\nprintln(byAgeThenName(ps).map { it.name })'), out: out("[Ann, Cy, Bob]", "[Bob, Ann, Cy]") },
            { main: m('val ps = listOf(Person("Zed", 5), Person("Amy", 5))\nprintln(byAgeThenName(ps).map { it.name })\nprintln(oldestFirst(ps).map { it.name })'), out: out("[Amy, Zed]", "[Zed, Amy]") },
        ],
        wrong: ['data class Person(val name: String, val age: Int)\nfun oldestFirst(people: List<Person>) = people.sortedBy { it.age }\nfun byAgeThenName(people: List<Person>) = people.sortedWith(compareBy({ it.age }, { it.name }))\n', 'data class Person(val name: String, val age: Int)\nfun oldestFirst(people: List<Person>) = people.sortedByDescending { it.age }\nfun byAgeThenName(people: List<Person>) = people.sortedBy { it.age }\n'],
    },
    {
        id: "maps-sets",
        world: 5,
        icon: "🗺",
        title: "Maps and sets",
        story: "A mutableMapOf lets you add with map[key] = value and read with map[key], which is null when the key is missing. A Set holds each value once.",
        goal: "Write frequencies(items: List<String>): Map<String, Int> using a mutable map and a loop. Write duplicates(items: List<String>): Set<String> with the items that appear more than once.",
        hint: "val m = mutableMapOf<String, Int>()   for (x in items) m[x] = (m[x] ?: 0) + 1",
        learned: "map[key] returns V? (null if missing), so ?: gives a default. A Set removes repeats. toSet() turns a list into a set.",
        java: "map[key] = value replaces put(key, value). map[key] returns null when missing, but the type says so: V?.",
        quiz: { question: "What is the type of map[\"x\"] for a Map<String, Int>?", options: ["Int?", "Int", "Any"], answer: 0 },
        kind: "fn",
        starter: k`
fun frequencies(items: List<String>): Map<String, Int> {
    val counts = mutableMapOf<String, Int>()
    // TODO
    return counts
}

fun duplicates(items: List<String>): Set<String> {
    return emptySet() // TODO
}
`,
        solution: k`
fun frequencies(items: List<String>): Map<String, Int> {
    val counts = mutableMapOf<String, Int>()
    for (x in items) {
        counts[x] = (counts[x] ?: 0) + 1
    }
    return counts
}

fun duplicates(items: List<String>): Set<String> =
    items.filter { x -> items.count { it == x } > 1 }.toSet()
`,
        cases: [
            { main: m('println(frequencies(listOf("a", "b", "a")))\nprintln(duplicates(listOf("x", "y", "x", "z", "y")))\nprintln(duplicates(listOf("p", "q")))'), out: out("{a=2, b=1}", "[x, y]", "[]") },
            { main: m('println(frequencies(emptyList()))\nprintln(frequencies(listOf("z", "z", "z")))'), out: out("{}", "{z=3}") },
        ],
        wrong: ['fun frequencies(items: List<String>): Map<String, Int> = items.associateWith { 1 }\nfun duplicates(items: List<String>): Set<String> = items.toSet()\n'],
    },
    {
        id: "predicates",
        world: 5,
        icon: "❔",
        title: "any, all, none, partition, zip",
        story: "any, all and none answer yes or no questions about a list. partition splits a list in two with one test. zip pairs two lists, item by item.",
        goal: "Write check(nums) → \"any=… all=… none=…\" for: any number over 10, all numbers positive, none negative. Write splitEvenOdd(nums) using partition. Write pairUp(a, b) using zip.",
        hint: "nums.any { it > 10 }   nums.partition { it % 2 == 0 }   a.zip(b)",
        learned: "any/all/none take a test. partition returns a Pair of two lists. zip stops at the shorter list. A Pair prints as (a, b).",
        java: "any/all/none are anyMatch/allMatch/noneMatch without the stream. partition and zip have no short Java equivalent.",
        quiz: { question: "What does listOf<Int>().all { it > 0 } give?", options: ["true", "false", "An exception"], answer: 0 },
        kind: "fn",
        starter: k`
fun check(nums: List<Int>): String {
    return "" // TODO: "any=... all=... none=..."
}

fun splitEvenOdd(nums: List<Int>): Pair<List<Int>, List<Int>> {
    return Pair(emptyList(), emptyList()) // TODO
}

fun pairUp(a: List<String>, b: List<Int>): List<Pair<String, Int>> {
    return emptyList() // TODO
}
`,
        solution: k`
fun check(nums: List<Int>): String =
    "any=§{nums.any { it > 10 }} all=§{nums.all { it > 0 }} none=§{nums.none { it < 0 }}"

fun splitEvenOdd(nums: List<Int>): Pair<List<Int>, List<Int>> = nums.partition { it % 2 == 0 }

fun pairUp(a: List<String>, b: List<Int>): List<Pair<String, Int>> = a.zip(b)
`,
        cases: [
            { main: m('println(check(listOf(1, 20, 3)))\nprintln(check(listOf(-1, 5)))\nprintln(splitEvenOdd(listOf(1, 2, 3, 4, 5)))\nprintln(pairUp(listOf("a", "b", "c"), listOf(1, 2)))'), out: out("any=true all=true none=true", "any=false all=false none=false", "([2, 4], [1, 3, 5])", "[(a, 1), (b, 2)]") },
            { main: m('println(check(emptyList()))\nprintln(splitEvenOdd(emptyList()))'), out: out("any=false all=true none=true", "([], [])") },
        ],
        wrong: ['fun check(nums: List<Int>) = "any=${nums.any { it > 10 }} all=${nums.any { it > 0 }} none=${nums.none { it < 0 }}"\nfun splitEvenOdd(nums: List<Int>) = nums.partition { it % 2 == 0 }\nfun pairUp(a: List<String>, b: List<Int>) = a.zip(b)\n'],
    },
    {
        id: "sequences",
        world: 5,
        icon: "🐢",
        title: "Sequences are lazy",
        story: "A list pipeline does each step on the whole list before the next step. A sequence (asSequence()) does all steps for one item, then the next item, and it stops as soon as the answer is known. For big data or early exits, this does less work.",
        goal: "firstLong prints a trace line for each map and filter step. Change the pipeline to a sequence, so it stops at the first long word and does not touch the rest.",
        hint: "words.asSequence().map { … }.filter { … }.firstOrNull()",
        learned: "Sequences are lazy: items flow through all steps one at a time. With lists, 1000 words are mapped before filter starts. Use sequences for long pipelines that end with first, take or find. For small lists, plain lists are fine.",
        java: "Kotlin's Sequence is like a Java Stream: lazy, one item through the whole pipeline. A List is not lazy, unlike stream().",
        quiz: { question: "With a sequence, when does map run?", options: ["When the result is asked for, one item at a time", "Immediately for all items", "Never"], answer: 0 },
        kind: "fn",
        starter: k`
fun firstLong(words: List<String>): String? {
    return words
        .map { println("map §it"); it.uppercase() }
        .filter { println("filter §it"); it.length > 3 }
        .firstOrNull()
}
`,
        solution: k`
fun firstLong(words: List<String>): String? {
    return words
        .asSequence()
        .map { println("map §it"); it.uppercase() }
        .filter { println("filter §it"); it.length > 3 }
        .firstOrNull()
}
`,
        cases: [
            { main: m('println(firstLong(listOf("hi", "kotlin", "java")))'), out: out("map hi", "filter HI", "map kotlin", "filter KOTLIN", "KOTLIN") },
            { main: m('println(firstLong(listOf("abcd", "x")))\nprintln(firstLong(listOf("no")))'), out: out("map abcd", "filter ABCD", "ABCD", "map no", "filter NO", "null") },
        ],
        wrong: ['fun firstLong(words: List<String>): String? {\n    return words\n        .map { println("map $it"); it.uppercase() }\n        .filter { println("filter $it"); it.length > 3 }\n        .firstOrNull()\n}\n'],
        need: [{ re: /asSequence/, why: "Add asSequence() before the map." }],
    },
];
