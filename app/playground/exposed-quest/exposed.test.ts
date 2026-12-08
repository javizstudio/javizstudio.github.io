// Exposed Quest tests. Run with: npx tsx app/playground/exposed-quest/exposed.test.ts
// They check, with real SQLite (node:sqlite):
//   1. the Kotlin parser on good and bad code,
//   2. the SQL that every supported construct generates, against hand-written text from the Exposed docs,
//   3. every mission: the solution passes on both datasets, the starter does not, the quiz is valid,
//   4. plausible wrong answers are rejected, and different correct answers are accepted,
//   5. the Kotlin compiler errors the game reports, and the answers against facts computed in plain JavaScript.
import { checkMission } from "./check";
import { HIDDEN, MAIN, TABLES_KT, TOWN_DDL, seedSql, type Dataset, type Start } from "./data";
import { nodeDb } from "./db-node";
import { runProgram, type RunResult } from "./engine";
import { KError, parseProgram } from "./kotlin-parse";
import { kt, prog, DAO_IMPORTS, CITY_ENTITY, USER_ENTITY } from "./kit";
import { WORLDS, missions } from "./missions";
import { printed } from "./check";
import { wrongAnswers, alternatives, sub } from "./exposed.cases";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const has = (name: string, text: string | undefined, part: string | RegExp) => {
    if (!(typeof part === "string" ? (text ?? "").includes(part) : part.test(text ?? ""))) fail(`${name}: "${text}" should contain ${part}`);
};

const run = (code: string, start: Start = "town", dataset: Dataset = "main", prelude = start === "town" ? TABLES_KT : ""): RunResult => {
    const db = nodeDb(seedSql(start, dataset));
    const r = runProgram(code, db, prelude);
    db.close();
    return r;
};
async function main() {
    // ---------- 1. the parser ----------
    let parsed = 0;
    for (const m of missions) {
        for (const [what, code] of [["starter", m.starter], ["solution", m.solution]]) {
            try {
                parseProgram(code);
                parsed++;
            } catch (e) {
                fail(`${m.id} ${what} does not parse: ${(e as Error).message}`);
            }
        }
    }
    const bad: [string, string, string][] = [
        ["when", "fun main() { when (1) { } }", "unsupported"],
        ["while", "fun main() { while (true) { } }", "unsupported"],
        ["top-level statement", "println(1)", "unsupported"],
        ["data class", "data class A(val x: Int)", "unsupported"],
        ["unclosed string", 'fun main() { println("abc) }', "syntax"],
        ["unclosed brace", "fun main() { println(1)", "syntax"],
        ["missing comma", "fun main() { f(1 2) }", "syntax"],
        ["raw string", 'fun main() { val s = """x""" }', "unsupported"],
        ["destructuring", "fun main() { val (a, b) = p }", "unsupported"],
        ["lambda destructuring", "fun main() { l.map { (a, b) -> a } }", "unsupported"],
        ["init block", 'object T : Table("t") { init { } }', "unsupported"],
        ["!! operator", "fun main() { val x = y!! }", "unsupported"],
    ];
    for (const [name, code, kind] of bad) {
        try {
            parseProgram(code);
            fail(`parser accepted bad code: ${name}`);
        } catch (e) {
            if (!(e instanceof KError) || e.kind !== kind) fail(`parser, ${name}: wanted ${kind}, got ${(e as Error).message}`);
        }
    }
    const goodSnippets = ["fun main() { val x = a.b(1).c { it + 1 }\n    .d() }", "fun main() { if (a) { b() } else if (c) { d() } else { e() } }", 'fun main() { println("a ${x[1]} b $y") }', "fun main() { val p = 1 to 2; for (i in 1..3) { println(i) } }", "fun main() { val q: Int? = null; q?.let { x -> x } }"];
    for (const g of goodSnippets) {
        try {
            parseProgram(g);
            parsed++;
        } catch (e) {
            fail(`parser rejected good code: ${g}: ${(e as Error).message}`);
        }
    }

    // ---------- 2. the SQL Exposed generates ----------
    const U = "users.id, users.name, users.age, users.city_id, users.email";
    const sqlCases: [string, string[], string[], { start?: Start; dao?: boolean; pre?: string[] }?][] = [
        ["selectAll", ["Users.selectAll().toList()"], [`SELECT ${U} FROM users`]],
        ["where eq", ["Users.selectAll().where { Users.age eq 30 }.toList()"], [`SELECT ${U} FROM users WHERE users.age = 30`]],
        ["where neq", ["Users.selectAll().where { Users.age neq 30 }.toList()"], [`SELECT ${U} FROM users WHERE users.age <> 30`]],
        ["where less", ["Users.selectAll().where { Users.age less 30 }.toList()"], [`SELECT ${U} FROM users WHERE users.age < 30`]],
        ["where lessEq", ["Users.selectAll().where { Users.age lessEq 30 }.toList()"], [`SELECT ${U} FROM users WHERE users.age <= 30`]],
        ["where greater", ["Users.selectAll().where { Users.age greater 30 }.toList()"], [`SELECT ${U} FROM users WHERE users.age > 30`]],
        ["where greaterEq", ["Users.selectAll().where { Users.age greaterEq 30 }.toList()"], [`SELECT ${U} FROM users WHERE users.age >= 30`]],
        ["and", ["Users.selectAll().where { (Users.age greater 20) and (Users.city eq 1) }.toList()"], [`SELECT ${U} FROM users WHERE (users.age > 20) AND (users.city_id = 1)`]],
        ["or", ["Users.selectAll().where { (Users.age greater 20) or (Users.city eq 1) }.toList()"], [`SELECT ${U} FROM users WHERE (users.age > 20) OR (users.city_id = 1)`]],
        ["three ands are flat", ["Users.selectAll().where { (Users.age greater 20) and (Users.city eq 1) and (Users.age less 50) }.toList()"], [`SELECT ${U} FROM users WHERE (users.age > 20) AND (users.city_id = 1) AND (users.age < 50)`]],
        ["nested or inside and", ["Users.selectAll().where { ((Users.city eq 1) or (Users.city eq 2)) and (Users.age less 30) }.toList()"], [`SELECT ${U} FROM users WHERE ((users.city_id = 1) OR (users.city_id = 2)) AND (users.age < 30)`]],
        ["andWhere", ["Users.selectAll().where { Users.age greater 20 }.andWhere { Users.city eq 1 }.toList()"], [`SELECT ${U} FROM users WHERE (users.age > 20) AND (users.city_id = 1)`]],
        ["orWhere", ["Users.selectAll().where { Users.age greater 20 }.orWhere { Users.city eq 1 }.toList()"], [`SELECT ${U} FROM users WHERE (users.age > 20) OR (users.city_id = 1)`]],
        ["like", ['Users.selectAll().where { Users.name like "A%" }.toList()'], [`SELECT ${U} FROM users WHERE users.name LIKE 'A%'`]],
        ["notLike", ['Users.selectAll().where { Users.name notLike "A%" }.toList()'], [`SELECT ${U} FROM users WHERE users.name NOT LIKE 'A%'`]],
        ["inList", ["Users.selectAll().where { Users.city inList listOf(1, 3) }.toList()"], [`SELECT ${U} FROM users WHERE users.city_id IN (1, 3)`]],
        ["notInList", ["Users.selectAll().where { Users.city notInList listOf(1, 3) }.toList()"], [`SELECT ${U} FROM users WHERE users.city_id NOT IN (1, 3)`]],
        ["isNull", ["Users.selectAll().where { Users.email.isNull() }.toList()"], [`SELECT ${U} FROM users WHERE users.email IS NULL`]],
        ["isNotNull", ["Users.selectAll().where { Users.email.isNotNull() }.toList()"], [`SELECT ${U} FROM users WHERE users.email IS NOT NULL`]],
        ["eq null is IS NULL", ["Users.selectAll().where { Users.email eq null }.toList()"], [`SELECT ${U} FROM users WHERE users.email IS NULL`]],
        ["between", ["Users.selectAll().where { Users.age.between(20, 30) }.toList()"], [`SELECT ${U} FROM users WHERE users.age BETWEEN 20 AND 30`]],
        ["double literal", ["Orders.selectAll().where { Orders.amount greater 10.0 }.toList()"], ["SELECT orders.id, orders.user_id, orders.item, orders.amount, orders.status FROM orders WHERE orders.amount > 10.0"]],
        ["string with a quote", ['Users.selectAll().where { Users.name eq "O\'Brien" }.toList()'], [`SELECT ${U} FROM users WHERE users.name = 'O''Brien'`]],
        ["select columns", ["Users.select(Users.name, Users.age).toList()"], ["SELECT users.name, users.age FROM users"]],
        ["select a list of columns", ["Users.select(Users.columns).toList()"], [`SELECT ${U} FROM users`]],
        ["withDistinct", ["Users.select(Users.city).withDistinct().toList()"], ["SELECT DISTINCT users.city_id FROM users"]],
        ["orderBy ASC is the default", ["Users.selectAll().orderBy(Users.age).toList()"], [`SELECT ${U} FROM users ORDER BY users.age ASC`]],
        ["orderBy two columns", ["Users.selectAll().orderBy(Users.city to SortOrder.ASC, Users.age to SortOrder.DESC).toList()"], [`SELECT ${U} FROM users ORDER BY users.city_id ASC, users.age DESC`]],
        ["orderBy column, order", ["Users.selectAll().orderBy(Users.age, SortOrder.DESC).toList()"], [`SELECT ${U} FROM users ORDER BY users.age DESC`]],
        ["limit", ["Users.selectAll().limit(2).toList()"], [`SELECT ${U} FROM users LIMIT 2`]],
        ["limit and offset", ["Users.selectAll().limit(2).offset(1).toList()"], [`SELECT ${U} FROM users LIMIT 2 OFFSET 1`]],
        ["count", ["Users.selectAll().where { Users.age greater 20 }.count()"], ["SELECT COUNT(*) FROM users WHERE users.age > 20"]],
        ["count with limit uses a subquery", ["Users.selectAll().limit(3).count()"], [`SELECT COUNT(*) FROM (SELECT ${U} FROM users LIMIT 3) subquery`]],
        ["innerJoin on the foreign key", ["(Users innerJoin Cities).select(Users.name, Cities.name).toList()"], ["SELECT users.name, cities.name FROM users INNER JOIN cities ON cities.id = users.city_id"]],
        ["leftJoin", ["(Cities leftJoin Users).select(Cities.name).toList()"], ["SELECT cities.name FROM cities LEFT JOIN users ON cities.id = users.city_id"]],
        ["innerJoin selectAll has all columns", ["(Users innerJoin Cities).selectAll().toList()"], [`SELECT ${U}, cities.id, cities.name, cities.country FROM users INNER JOIN cities ON cities.id = users.city_id`]],
        ["join with onColumn and otherColumn", ["Users.join(Orders, JoinType.INNER, onColumn = Users.id, otherColumn = Orders.user).select(Users.name).toList()"], ["SELECT users.name FROM users INNER JOIN orders ON users.id = orders.user_id"]],
        ["three tables", ["(Cities innerJoin Users innerJoin Orders).select(Cities.name, Orders.item).toList()"], ["SELECT cities.name, orders.item FROM cities INNER JOIN users ON cities.id = users.city_id INNER JOIN orders ON users.id = orders.user_id"]],
        ["groupBy and count", ["(Cities innerJoin Users).select(Cities.name, Users.id.count()).groupBy(Cities.name).toList()"], ["SELECT cities.name, COUNT(users.id) FROM cities INNER JOIN users ON cities.id = users.city_id GROUP BY cities.name"]],
        ["having", ["Orders.select(Orders.user, Orders.id.count()).groupBy(Orders.user).having { Orders.id.count() greater 1 }.toList()"], ["SELECT orders.user_id, COUNT(orders.id) FROM orders GROUP BY orders.user_id HAVING COUNT(orders.id) > 1"]],
        ["sum with alias", ['Orders.select(Orders.user, Orders.amount.sum().alias("total")).groupBy(Orders.user).toList()'], ["SELECT orders.user_id, SUM(orders.amount) total FROM orders GROUP BY orders.user_id"]],
        ["avg max min", ["Orders.select(Orders.amount.avg(), Orders.amount.max(), Orders.amount.min()).toList()"], ["SELECT AVG(orders.amount), MAX(orders.amount), MIN(orders.amount) FROM orders"]],
        ["table alias", ['val c = Cities.alias("c")', "Users.join(c, JoinType.INNER, onColumn = Users.city, otherColumn = c[Cities.id]).select(Users.name, c[Cities.name]).toList()"], ["SELECT users.name, c.name FROM users INNER JOIN cities c ON users.city_id = c.id"]],
        ["inSubQuery", ['Users.selectAll().where { Users.id inSubQuery Orders.select(Orders.user).where { Orders.status eq "paid" } }.toList()'], [`SELECT ${U} FROM users WHERE users.id IN (SELECT orders.user_id FROM orders WHERE orders.status = 'paid')`]],
        ["wrapAsExpression", ["val n = wrapAsExpression<Int>(Users.select(Users.id.count()).where { Cities.id eq Users.city })", "Cities.selectAll().orderBy(n, SortOrder.DESC).toList()"], ["SELECT cities.id, cities.name, cities.country FROM cities ORDER BY (SELECT COUNT(users.id) FROM users WHERE cities.id = users.city_id) DESC"]],
        ["insert", ['Cities.insert { it[name] = "Madrid"; it[country] = "ES" }'], ["INSERT INTO cities (name, country) VALUES ('Madrid', 'ES')"]],
        ["insert follows table column order", ['Cities.insert { it[country] = "ES"; it[name] = "Madrid" }'], ["INSERT INTO cities (name, country) VALUES ('Madrid', 'ES')"]],
        ["insert with a null column", ['Users.insert { it[name] = "Zoe"; it[age] = 29; it[city] = 1; it[email] = null }'], ["INSERT INTO users (name, age, city_id, email) VALUES ('Zoe', 29, 1, NULL)"]],
        ["insertAndGetId", ['val id = Users.insertAndGetId { it[name] = "Zoe"; it[age] = 29; it[city] = 1 }', "println(id)"], ["INSERT INTO users (name, age, city_id) VALUES ('Zoe', 29, 1)"]],
        ["batchInsert is one statement per row", ['Cities.batchInsert(listOf("A", "B")) { n -> this[Cities.name] = n; this[Cities.country] = "X" }'], ["INSERT INTO cities (name, country) VALUES ('A', 'X')", "INSERT INTO cities (name, country) VALUES ('B', 'X')"]],
        ["batchInsert with useMultiRowValues", ['Cities.batchInsert(listOf("A", "B"), useMultiRowValues = true) { n -> this[Cities.name] = n; this[Cities.country] = "X" }'], ["INSERT INTO cities (name, country) VALUES ('A', 'X'), ('B', 'X')"]],
        ["update with a where", ["Users.update({ Users.id eq 1 }) { it[age] = 40 }"], ["UPDATE users SET age=40 WHERE users.id = 1"]],
        ["update with two columns", ['Users.update({ Users.id eq 1 }) { it[age] = 40; it[name] = "Ada" }'], ["UPDATE users SET age=40, name='Ada' WHERE users.id = 1"]],
        ["update with an expression", ["Users.update({ Users.city eq 1 }) { it[age] = age + 1 }"], ["UPDATE users SET age=(users.age + 1) WHERE users.city_id = 1"]],
        ["update without a where", ["Users.update { it[age] = 0 }"], ["UPDATE users SET age=0"]],
        ["deleteWhere", ['Orders.deleteWhere { Orders.status eq "cancelled" }'], ["DELETE FROM orders WHERE orders.status = 'cancelled'"]],
        ["deleteWhere with bare column names", ['Orders.deleteWhere { status eq "cancelled" }'], ["DELETE FROM orders WHERE orders.status = 'cancelled'"]],
        ["upsert", ['Users.upsert { it[Users.id] = 1; it[name] = "Ada"; it[age] = 35; it[city] = 1 }'], ["INSERT INTO users (id, name, age, city_id) VALUES (1, 'Ada', 35, 1) ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, age=EXCLUDED.age, city_id=EXCLUDED.city_id"]],
        ["DAO findById", ["User.findById(1)"], [`SELECT ${U} FROM users WHERE users.id = 1`], { dao: true, pre: [...CITY_ENTITY, "", ...USER_ENTITY] }],
        ["DAO find", ["User.find { Users.age greater 30 }.toList()"], [`SELECT ${U} FROM users WHERE users.age > 30`], { dao: true, pre: [...CITY_ENTITY, "", ...USER_ENTITY] }],
        ["DAO all", ["User.all().toList()"], [`SELECT ${U} FROM users`], { dao: true, pre: [...CITY_ENTITY, "", ...USER_ENTITY] }],
        ["DAO new then change: one INSERT with the final values", ['val c = City.findById(1) ?: error("x")', 'val u = User.new { name = "Zoe"; age = 29; city = c }', "u.age = 30"], ["SELECT cities.id, cities.name, cities.country FROM cities WHERE cities.id = 1", "INSERT INTO users (name, age, city_id) VALUES ('Zoe', 30, 1)"], { dao: true, pre: [...CITY_ENTITY, "", ...USER_ENTITY] }],
        ["DAO change a loaded entity: UPDATE at the end", ["val u = User.findById(1) ?: error(\"x\")", "u.age = 50"], [`SELECT ${U} FROM users WHERE users.id = 1`, "UPDATE users SET age=50 WHERE users.id = 1"], { dao: true, pre: [...CITY_ENTITY, "", ...USER_ENTITY] }],
        ["DAO delete", ["val u = User.findById(3) ?: error(\"x\")", "u.delete()"], [`SELECT ${U} FROM users WHERE users.id = 3`, "DELETE FROM users WHERE users.id = 3"], { dao: true, pre: [...CITY_ENTITY, "", ...USER_ENTITY] }],
        ["DAO referencedOn loads the city once per id", ["val u = User.findById(1) ?: error(\"x\")", "println(u.city.name)", "println(u.city.name)"], [`SELECT ${U} FROM users WHERE users.id = 1`, "SELECT cities.id, cities.name, cities.country FROM cities WHERE cities.id = 1"], { dao: true, pre: [...CITY_ENTITY, "", ...USER_ENTITY] }],
        ["DAO with() loads the references together", ["User.all().with(User::city).forEach { println(it.city.name) }"], [`SELECT ${U} FROM users`, "SELECT cities.id, cities.name, cities.country FROM cities WHERE cities.id IN (1, 2, 3, 4)"], { dao: true, pre: [...CITY_ENTITY, "", ...USER_ENTITY] }],
        ["DAO load() on one entity", ["val c = City.findById(1) ?: error(\"x\")", "c.load(City::users)", "println(c.users.count())"], ["SELECT cities.id, cities.name, cities.country FROM cities WHERE cities.id = 1", `SELECT ${U} FROM users WHERE users.city_id IN (1)`], { dao: true, pre: [...CITY_ENTITY.slice(0, -1), "    val users by User referrersOn Users.city", "}", "", ...USER_ENTITY] }],
        ["DAO with() on referrersOn loads all the users in one query", ["City.all().with(City::users).forEach { println(it.users.count()) }"], ["SELECT cities.id, cities.name, cities.country FROM cities", `SELECT ${U} FROM users WHERE users.city_id IN (1, 2, 3, 4, 5)`], { dao: true, pre: [...CITY_ENTITY.slice(0, -1), "    val users by User referrersOn Users.city", "}", "", ...USER_ENTITY] }],
        ["DAO referrersOn without with() runs a query per city", ["val c = City.findById(1) ?: error(\"x\")", "println(c.users.count())"], ["SELECT cities.id, cities.name, cities.country FROM cities WHERE cities.id = 1", "SELECT COUNT(*) FROM users WHERE users.city_id = 1"], { dao: true, pre: [...CITY_ENTITY.slice(0, -1), "    val users by User referrersOn Users.city", "}", "", ...USER_ENTITY] }],
    ];
    for (const [name, body, want, o] of sqlCases) {
        const bodyFixed = name === "DAO with() loads the references together" ? ["User.all().with(User::city).forEach { println(it.city.name) }"] : body;
        const extra = ["import org.jetbrains.exposed.v1.core.greater", "import org.jetbrains.exposed.v1.dao.with", "import org.jetbrains.exposed.v1.dao.load"];
        const imports = o?.dao ? [...DAO_IMPORTS.slice(0, 4), ...extra, ...DAO_IMPORTS.slice(4)] : undefined;
        const code = imports ? prog(bodyFixed, { imports, pre: o?.pre }) : prog(bodyFixed, o?.dao ? { imports: DAO_IMPORTS, pre: o.pre } : { pre: o?.pre });
        const r = run(code);
        if (r.error) fail(`sql case "${name}" failed to run: ${r.error.message}`);
        else eq(`sql: ${name}`, r.sql.map((s) => s.sql), want);
    }

    // DDL: Exposed's CREATE TABLE for SQLite
    const ddl = (objs: string[], create: string) => {
        const r = run(kt(["import org.jetbrains.exposed.v1.core.*", "import org.jetbrains.exposed.v1.core.dao.id.IntIdTable", "import org.jetbrains.exposed.v1.jdbc.*", "import org.jetbrains.exposed.v1.jdbc.transactions.transaction", "", ...objs, "fun main() {", '    Database.connect("jdbc:sqlite:file:x", "org.sqlite.JDBC")', `    transaction { SchemaUtils.create(${create}) }`, "}"]), "empty");
        if (r.error) fail(`ddl failed: ${r.error.message}`);
        return r.sql.map((s) => s.sql);
    };
    eq("ddl: the town tables, in dependency order", ddl(TABLES_KT.split("\n").slice(2), "Orders, Users, Cities"), TOWN_DDL);
    eq("ddl: plain Table with a composite primary key", ddl(['object A : IntIdTable("a") { val x = varchar("x", 5) }', 'object T : Table("t") {', '    val a = reference("a_id", A)', '    val tag = varchar("tag", 20)', "    override val primaryKey = PrimaryKey(a, tag)", "}"], "A, T"), [
        "CREATE TABLE IF NOT EXISTS a (id INTEGER PRIMARY KEY AUTOINCREMENT, x VARCHAR(5) NOT NULL)",
        "CREATE TABLE IF NOT EXISTS t (a_id INT NOT NULL, tag VARCHAR(20) NOT NULL, CONSTRAINT pk_t PRIMARY KEY (a_id, tag), CONSTRAINT fk_t_a_id__id FOREIGN KEY (a_id) REFERENCES a(id) ON DELETE RESTRICT ON UPDATE RESTRICT)",
    ]);
    eq("ddl: nullable, default and uniqueIndex", ddl(['object P : IntIdTable("p") { val n = varchar("n", 9).nullable().uniqueIndex(); val a = integer("a").default(18); val r = double("r"); val b = bool("b"); val t = text("t"); val l = long("l") }'], "P"), [
        "CREATE TABLE IF NOT EXISTS p (id INTEGER PRIMARY KEY AUTOINCREMENT, n VARCHAR(9) NULL, a INT DEFAULT 18 NOT NULL, r DOUBLE PRECISION NOT NULL, b BOOLEAN NOT NULL, t TEXT NOT NULL, l BIGINT NOT NULL)",
        "CREATE UNIQUE INDEX p_n_unique ON p (n)",
    ]);
    eq("ddl: the table name comes from the object when none is given", ddl(["object CityTable : IntIdTable() { val n = varchar(\"n\", 9) }"], "CityTable")[0], "CREATE TABLE IF NOT EXISTS City (id INTEGER PRIMARY KEY AUTOINCREMENT, n VARCHAR(9) NOT NULL)");
    eq("SchemaUtils.create skips a table that exists", run(prog(["SchemaUtils.create(Cities)"], { imports: [...DAO_IMPORTS, "import org.jetbrains.exposed.v1.jdbc.SchemaUtils"] })).sql.length, 0);
    const sqlCaseCount = sqlCases.length + 5;

    // ---------- 3. the missions ----------
    const ids = new Set<string>();
    let quizOk = 0;
    for (const m of missions) {
        if (ids.has(m.id)) fail(`duplicate mission id ${m.id}`);
        ids.add(m.id);
        if (new Set(m.quiz.options).size !== 3 || m.quiz.answer < 0 || m.quiz.answer > 2) fail(`${m.id}: the quiz needs 3 different options and a valid answer`);
        else quizOk++;
        if (!m.story || !m.goal || !m.hint || !m.learned) fail(`${m.id}: story, goal, hint and learned must be filled in`);
        if (m.world < 0 || m.world >= WORLDS.length) fail(`${m.id}: bad world ${m.world}`);
        if (m.solution === m.starter) fail(`${m.id}: the starter is the solution`);
    }
    for (let w = 0; w < WORLDS.length; w++) if (!missions.some((m) => m.world === w)) fail(`world ${w} has no missions`);
    const answerPositions = new Set(missions.map((m) => m.quiz.answer));
    if (answerPositions.size < 3) fail("the right quiz answer should move around");

    let solved = 0;
    let startersFail = 0;
    for (const m of missions) {
        const sol = await checkMission(m, m.solution, nodeDb).catch((e) => ({ passed: false, message: (e as Error).message }));
        if (sol.passed) solved++;
        else fail(`${m.id}: the solution does not pass: ${sol.message}`);
        const st = await checkMission(m, m.starter, nodeDb);
        if (!st.passed) startersFail++;
        else fail(`${m.id}: the starting code already passes`);
        const empty = await checkMission(m, "   ", nodeDb);
        if (empty.passed) fail(`${m.id}: empty code passes`);
    }

    // ---------- 4. wrong answers and other correct answers ----------
    let rejected = 0;
    for (const w of wrongAnswers) {
        const m = missions.find((x) => x.id === w.id);
        if (!m) {
            fail(`wrong answer for unknown mission ${w.id}`);
            continue;
        }
        let code: string;
        try {
            code = w.code ?? sub(m.solution, w.from!, w.to!);
        } catch (e) {
            fail(`wrong answer "${w.why}" (${w.id}): ${(e as Error).message}`);
            continue;
        }
        const v = await checkMission(m, code, nodeDb);
        if (v.passed) fail(`${w.id}: accepted a wrong answer: ${w.why}`);
        else {
            rejected++;
            if (w.says && !(v.message.includes(w.says))) fail(`${w.id}: "${w.why}" was rejected, but the message was "${v.message}" (wanted: ${w.says})`);
        }
    }
    let accepted = 0;
    for (const a of alternatives) {
        const m = missions.find((x) => x.id === a.id)!;
        const v = await checkMission(m, a.code ?? sub(m.solution, a.from!, a.to!), nodeDb);
        if (v.passed) accepted++;
        else fail(`${a.id}: a correct answer was rejected: ${a.why}: ${v.message}`);
    }

    // ---------- 5. compiler errors, and truth computed in plain JavaScript ----------
    const compile: [string, string[], string][] = [
        ["Int column compared with a String", ['Users.selectAll().where { Users.age eq "30" }.toList()'], "Type mismatch: inferred type is String but Int was expected"],
        ["String column compared with an Int", ["Users.selectAll().where { Users.name eq 30 }.toList()"], "Type mismatch: inferred type is Int but String was expected"],
        ["Double column compared with an Int literal", ["Orders.selectAll().where { Orders.amount greater 10 }.toList()"], "does not conform to the expected type Double"],
        ["null for a non-null column", ["Users.selectAll().where { Users.age eq null }.toList()"], "Null can not be a value of a non-null type Int"],
        ["== between a column and a number", ["Users.selectAll().where { Users.age == 30 }.toList()"], "cannot be applied"],
        ["> between a column and a number", ["val x = Users.age > 30"], "greater"],
        ["like on an Int column", ['Users.selectAll().where { Users.age like "3%" }.toList()'], "only works on String columns"],
        ["missing brackets in and", ['Users.selectAll().where { Users.age greater 3 and Users.city eq 1 }.toList()'], "Put each condition in brackets"],
        ["the old select { } API", ["Users.select { Users.age greater 30 }.toList()"], "select { ... } was removed"],
        ["limit with two numbers", ["Users.selectAll().limit(3, 3).toList()"], "Too many arguments"],
        ["a name that does not exist", ["Users.selectAll().where { Users.agee eq 3 }.toList()"], "Unresolved reference 'agee'"],
        ["bare column name in where", ["Users.selectAll().where { age eq 3 }.toList()"], "Unresolved reference 'age'"],
        ["a String where an Int goes in insert", ['Cities.insert { it[name] = 5; it[country] = "x" }'], "Type mismatch: inferred type is Int but String was expected"],
        ["join without a foreign key", ["(Cities innerJoin Orders).selectAll().toList()"], "no matching primary key/foreign key pair"],
        ["where twice", ["Users.selectAll().where { Users.age greater 3 }.where { Users.city eq 1 }.toList()"], "WHERE clause is specified twice"],
        ["a column that was not selected", ["Users.select(Users.name).map { it[Users.age] }"], "users.age is not in record set"],
        ["val cannot be reassigned", ['val c = City.findById(1) ?: error("x")', 'c.name = "y"'], "Val cannot be reassigned"],
    ];
    for (const [name, body, part] of compile) {
        const dao = name.includes("reassigned");
        const r = run(prog(body, dao ? { imports: DAO_IMPORTS, pre: [...CITY_ENTITY.map((l) => l.replace("var name", "val name")), "", ...USER_ENTITY] } : {}));
        if (!r.error) fail(`compile error "${name}": no error`);
        else {
            has(`compile error "${name}"`, r.error.message, part);
            if (/Something went wrong inside the game/.test(r.error.message)) fail(`internal error for "${name}"`);
        }
    }
    const noTx = run(kt(["import org.jetbrains.exposed.v1.core.*", "import org.jetbrains.exposed.v1.jdbc.*", "", "fun main() {", `    Database.connect("jdbc:sqlite:file:x", "org.sqlite.JDBC")`, "    Users.selectAll().toList()", "}"]));
    has("no transaction", noTx.error?.message, "No transaction in context");
    const noConnect = run(kt(["import org.jetbrains.exposed.v1.jdbc.transactions.transaction", "", "fun main() {", "    transaction { }", "}"]));
    has("no Database.connect", noConnect.error?.message, "Database.connect()");
    const noMain = run("val x = 1\n");
    has("no main", noMain.error?.message, "fun main()");
    const oldPkg = run(kt(["import org.jetbrains.exposed.sql.*", "fun main() { }"]));
    has("old package", oldPkg.error?.message, "org.jetbrains.exposed.v1");
    const noImport = run(kt(["import org.jetbrains.exposed.v1.jdbc.transactions.transaction", "import org.jetbrains.exposed.v1.jdbc.Database", "import org.jetbrains.exposed.v1.jdbc.selectAll", "", "fun main() {", `    Database.connect("jdbc:sqlite:file:x", "org.sqlite.JDBC")`, "    transaction { Users.selectAll().where { Users.age greater 3 }.toList() }", "}"]));
    has("missing import for greater", noImport.error?.message, "import org.jetbrains.exposed.v1.core.greater");
    const noTxImport = run(kt(["import org.jetbrains.exposed.v1.jdbc.*", "fun main() {", `    Database.connect("jdbc:sqlite:file:x", "org.sqlite.JDBC")`, "    transaction { }", "}"]));
    has("jdbc.* does not cover transaction", noTxImport.error?.message, "jdbc.transactions.transaction");
    const stray = run("println(1)\n");
    has("loose statement", stray.error?.message, "fun main()");
    const loop = run(prog(["val l = (1..1000000).toList()", "l.forEach { x -> l.forEach { y -> println(x) } }"]));
    has("a very long program is stopped", loop.error?.message, "too long");

    // truth computed from the data in plain JavaScript
    let truth = 0;
    for (const [dataset, data] of [["main", MAIN], ["hidden", HIDDEN]] as const) {
        const users = data.users as (string | number | null)[][];
        const orders = data.orders as (string | number | null)[][];
        const names = (xs: (string | number | null)[][]) => xs.map((u) => u[1]);
        const ask = (body: string[]) => {
            const r = run(prog(body), "town", dataset);
            if (r.error) fail(`truth (${dataset}): ${r.error.message}`);
            return printed(r);
        };
        eq(`truth ${dataset}: older than 30`, ask(["println(Users.selectAll().where { Users.age greater 30 }.map { it[Users.name] })"]), [`[${names(users.filter((u) => (u[2] as number) > 30)).join(", ")}]`]);
        eq(`truth ${dataset}: city 1 and at least 30`, ask(["println(Users.selectAll().where { (Users.city eq 1) and (Users.age greaterEq 30) }.map { it[Users.name] })"]), [`[${names(users.filter((u) => u[3] === 1 && (u[2] as number) >= 30)).join(", ")}]`]);
        eq(`truth ${dataset}: page 2 by age`, ask(["println(Users.selectAll().orderBy(Users.age to SortOrder.DESC).limit(3).offset(3).map { it[Users.name] })"]), [`[${names([...users].sort((a, b) => (b[2] as number) - (a[2] as number)).slice(3, 6)).join(", ")}]`]);
        eq(`truth ${dataset}: count adults`, ask(["println(Users.selectAll().where { Users.age greaterEq 18 }.count())"]), [String(users.filter((u) => (u[2] as number) >= 18).length)]);
        eq(`truth ${dataset}: no email`, ask(["println(Users.selectAll().where { Users.email.isNull() }.map { it[Users.name] })"]), [`[${names(users.filter((u) => u[4] === null)).join(", ")}]`]);
        const paid = (u: (string | number | null)[]) => orders.filter((o) => o[1] === u[0] && o[4] === "paid").reduce((s, o) => s + (o[3] as number), 0);
        const buyers = users.filter((u) => orders.some((o) => o[1] === u[0] && o[4] === "paid"));
        eq(`truth ${dataset}: users with a paid order (subquery)`, ask(["println(Users.selectAll().where { Users.id inSubQuery Orders.select(Orders.user).where { Orders.status eq \"paid\" } }.map { it[Users.name] })"]), [`[${names(buyers).join(", ")}]`]);
        const sums = ask(['val t = Orders.amount.sum().alias("t")', 'Orders.select(Orders.user, t).where { Orders.status eq "paid" }.groupBy(Orders.user).forEach { println("${it[Orders.user]}=${it[t]}") }']);
        eq(`truth ${dataset}: paid total per user`, [...sums].sort(), buyers.map((u) => `${u[0]}=${paid(u).toFixed(1)}`).sort());
        const cityCount = ask(["(Cities innerJoin Users).select(Cities.name, Users.id.count()).groupBy(Cities.name).forEach { println(\"${it[Cities.name]}=${it[Users.id.count()]}\") }"]);
        const cities = data.cities as (string | number | null)[][];
        eq(`truth ${dataset}: users per city`, [...cityCount].sort(), cities.filter((c) => users.some((u) => u[3] === c[0])).map((c) => `${c[1]}=${users.filter((u) => u[3] === c[0]).length}`).sort());
        const daoPre = [...CITY_ENTITY.slice(0, -1), "    val users by User referrersOn Users.city", "}", "", ...USER_ENTITY];
        const daoImports = [...DAO_IMPORTS.slice(0, 4), "import org.jetbrains.exposed.v1.dao.with", ...DAO_IMPORTS.slice(4)];
        const dao = run(prog(['City.all().with(City::users).forEach { c -> println("${c.name}=${c.users.map { u -> u.name }}") }', "User.all().with(User::city).forEach { u -> println(\"${u.name}@${u.city.name}\") }"], { imports: daoImports, pre: daoPre }), "town", dataset);
        if (dao.error) fail(`truth (${dataset}) DAO: ${dao.error.message}`);
        const wantDao = [
            ...cities.map((c) => `${c[1]}=[${users.filter((u) => u[3] === c[0]).map((u) => u[1]).join(", ")}]`),
            ...users.map((u) => `${u[1]}@${cities.find((c) => c[0] === u[3])![1]}`),
        ];
        eq(`truth ${dataset}: DAO eager loading prints the right users and cities`, printed(dao), wantDao);
        eq(`truth ${dataset}: DAO eager loading sends 3 SELECTs (the cities are already in the cache for the second loop)`, dao.sql.filter((q) => q.kind === "select").length, 3);
        truth += 9;
    }

    if (failed) {
        console.log(`\n${failed} check${failed === 1 ? "" : "s"} failed`);
        process.exit(1);
    }
    console.log(
        `all good: ${missions.length} missions in ${WORLDS.length} worlds, all ${solved} solutions pass on the town and the hidden data, ${startersFail} starters do not pass, ${quizOk} quizzes valid; ${rejected} wrong answers rejected and ${accepted} other correct answers accepted; ${sqlCaseCount} SQL cases and ${bad.length + goodSnippets.length + parsed} parser checks match, ${compile.length + 8} compile and runtime errors reported, ${truth} facts checked against plain JavaScript`,
    );
}
main();
