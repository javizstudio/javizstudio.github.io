// jOOQ Quest tests. Run with: npx tsx app/playground/jooq-quest/jooq.test.ts
//
// What is checked, and against what truth:
//   - the Java reader on good and bad snippets (javac wording, line and column)
//   - the SQL that jOOQ renders for every construct, against hand-written SQL (with ? markers and bind values)
//   - query results on real SQLite (node:sqlite) against JavaScript array code and against plain SQL run directly
//   - javac and runtime messages for the mistakes the missions teach
//   - every mission: the solution passes on the shop data and on hidden data, the starter does not, the quiz is valid
//   - wrong answers that must be rejected, and other correct answers that must be accepted

import { compareTables } from "../sql-quest/check";
import { checkMission } from "./check";
import { MAIN, HIDDEN, seedSql } from "./data";
import { nodeDb } from "./db-node";
import { describeError, runProgram, type RunResult } from "./engine";
import { parseJava, JError } from "./java-parse";
import { prog } from "./kit";
import { WORLDS, missions } from "./missions";
import { CUSTOMER, ORDERS, camel, pascal } from "./schema";

let failures = 0;
const fail = (msg: string) => {
    failures++;
    console.log(`✗ ${msg}`);
};
let checkCount = 0;
const check = (cond: boolean, msg: string) => {
    checkCount++;
    if (!cond) fail(msg);
};
const eq = (got: unknown, want: unknown, msg: string) => {
    checkCount++;
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${msg}\n    got:  ${JSON.stringify(got)}\n    want: ${JSON.stringify(want)}`);
};

const ALL_IMPORTS = ["com.example.db.tables.records.CustomerRecord", "com.example.db.tables.Customer", "com.example.db.tables.Orders", "java.math.BigDecimal", "org.jooq.conf.ParamType", "org.jooq.Field", "org.jooq.Record1", "org.jooq.Record2", "org.jooq.exception.DataAccessException", "org.jooq.exception.TooManyRowsException", "java.util.List", "java.util.ArrayList"];
function run(body: string[], dataset: "main" | "hidden" = "main", pre?: string[]) {
    const db = nodeDb(seedSql(dataset));
    const code = prog(body, { imports: ALL_IMPORTS, pre });
    const r = runProgram(code, db);
    return { r, db, code };
}
const lastSql = (r: RunResult) => r.log[r.log.length - 1];
/** the line of the first body statement in a file made by prog() */
const bodyLine = (code: string) => code.split("\n").findIndex((l) => l.includes("DSLContext ctx = DSL.using")) + 2;

// ---------- 1. the reader ----------
let readerCases = 0;
{
    const good = [
        "int x = 1; long y = 2L; double z = 3.5; boolean b = !true && (1 < 2 || 3 >= 4); String s = \"a\" + x + y;",
        "var list = new ArrayList<String>(); list.add(\"a\"); for (String s : list) { System.out.println(s); }",
        "int i = 0; while (i < 3) { i++; if (i == 2) continue; } for (int k = 0; k < 2; k++) { i += k; }",
        "try { throw new IllegalStateException(\"x\"); } catch (IllegalStateException | IllegalArgumentException e) { System.out.println(e.getMessage()); } finally { System.out.println(\"f\"); }",
        "java.util.function.Function<Integer, Integer> unused = null; int c = (int) 3.7; double d = (double) c; String t = c > 1 ? \"big\" : \"small\";",
    ];
    for (const g of good) {
        readerCases++;
        try {
            parseJava(prog([g], { imports: ALL_IMPORTS }));
        } catch (e) {
            fail(`reader rejects good code: ${g}\n    ${(e as Error).message}`);
        }
    }
    // [body, kind, message, line offset from the start of the body, column]
    const bad: [string, string, string, number, number][] = [
        ["int x = 1", "syntax", "';' expected", 0, 22],
        ['String s = "abc;', "syntax", "unclosed string literal", 0, 24],
        ["int y = ;", "syntax", "illegal start of expression", 0, 21],
        ["foo(1, 2;", "syntax", "')' expected", 0, 21],
        ["switch (1) { }", "syntax", "switch is not supported here. Use if / else.", 0, 13],
        ["Object o = String::valueOf;", "syntax", "method references (::) are not supported here. Use a lambda: x -> ...", 0, 30],
        ["char c = 'ab';", "syntax", "unclosed character literal", 0, 22],
        ["int[] a = new int[3];", "syntax", "arrays are not supported here. Use a List.", 0, 23],
        ["int x = 3000000000;", "syntax", "integer number too large", 0, 21],
        ["x + 1;", "syntax", "not a statement", 0, 15],
    ];
    for (const [body, kind, msg, dl, col] of bad) {
        readerCases++;
        const { r, code } = run([body]);
        const e = r.error;
        if (!e) {
            fail(`bad code was accepted: ${body}`);
            continue;
        }
        const line = bodyLine(code) + dl;
        if (e.kind !== kind || e.message !== msg) fail(`reader: for "${body}" expected ${kind}: ${msg}, got ${e.kind}: ${e.message}`);
        else if (e.line !== line || e.col !== col) fail(`reader: for "${body}" expected line ${line} col ${col}, got line ${e.line} col ${e.col}`);
        check(r.stdout.length === 0 && r.log.length === 0, `reader: nothing may run when the code does not compile (${body})`);
    }
    // whole-file errors
    const files: [string, string][] = [
        ["System.out.println(1);", "class, interface, enum, or record expected"],
        ["public class Main { public static void main(String[] args) { ", "reached end of file while parsing"],
        ["public class Main { public static void main(String[] args) { /* open", "unclosed comment"],
    ];
    for (const [src, msg] of files) {
        readerCases++;
        try {
            parseJava(src);
            fail(`accepted: ${src}`);
        } catch (e) {
            check(e instanceof JError && e.message === msg, `reader: "${src}" should say "${msg}", said "${(e as Error).message}"`);
        }
    }
    // describeError draws the source line and a caret under the column, like javac
    const { r, code } = run(["int x = 1"]);
    const text = describeError(r.error!, code);
    check(new RegExp(`^Main\\.java:${bodyLine(code)}: error: ';' expected\\n {12}int x = 1\\n {21}\\^\\n1 error$`).test(text), `describeError layout:\n${text}`);
}

// ---------- 2. SQL rendering ----------
const SEL_ALL = '"CUSTOMER"."ID", "CUSTOMER"."NAME", "CUSTOMER"."EMAIL", "CUSTOMER"."CITY", "CUSTOMER"."AGE"';
// [name, java statements, expected SQL, expected bind values as SQL literals]
const RENDER: [string, string, string, string[]][] = [
    ["selectFrom", "ctx.selectFrom(CUSTOMER).fetch();", `select ${SEL_ALL} from "CUSTOMER"`, []],
    ["select()", "ctx.select().from(CUSTOMER).fetch();", `select ${SEL_ALL} from "CUSTOMER"`, []],
    ["select columns", "ctx.select(CUSTOMER.NAME, CUSTOMER.AGE).from(CUSTOMER).fetch();", 'select "CUSTOMER"."NAME", "CUSTOMER"."AGE" from "CUSTOMER"', []],
    ["eq", 'ctx.selectFrom(CUSTOMER).where(CUSTOMER.CITY.eq("Oslo")).fetch();', `select ${SEL_ALL} from "CUSTOMER" where "CUSTOMER"."CITY" = ?`, ["'Oslo'"]],
    ["eq(null) is null", "ctx.selectFrom(CUSTOMER).where(CUSTOMER.EMAIL.eq((String) null)).fetch();", `select ${SEL_ALL} from "CUSTOMER" where "CUSTOMER"."EMAIL" is null`, []],
    ["ne", 'ctx.selectFrom(CUSTOMER).where(CUSTOMER.CITY.ne("Oslo")).fetch();', `select ${SEL_ALL} from "CUSTOMER" where "CUSTOMER"."CITY" <> ?`, ["'Oslo'"]],
    ["gt", "ctx.selectFrom(CUSTOMER).where(CUSTOMER.AGE.gt(30)).fetch();", `select ${SEL_ALL} from "CUSTOMER" where "CUSTOMER"."AGE" > ?`, ["30"]],
    ["ge", "ctx.selectFrom(CUSTOMER).where(CUSTOMER.AGE.ge(30)).fetch();", `select ${SEL_ALL} from "CUSTOMER" where "CUSTOMER"."AGE" >= ?`, ["30"]],
    ["lt", "ctx.selectFrom(CUSTOMER).where(CUSTOMER.AGE.lt(30)).fetch();", `select ${SEL_ALL} from "CUSTOMER" where "CUSTOMER"."AGE" < ?`, ["30"]],
    ["le", "ctx.selectFrom(CUSTOMER).where(CUSTOMER.AGE.le(30)).fetch();", `select ${SEL_ALL} from "CUSTOMER" where "CUSTOMER"."AGE" <= ?`, ["30"]],
    ["double bind", "ctx.selectFrom(ORDERS).where(ORDERS.AMOUNT.gt(10.5)).fetch();", 'select "ORDERS"."ID", "ORDERS"."CUSTOMER_ID", "ORDERS"."PRODUCT", "ORDERS"."AMOUNT", "ORDERS"."STATUS" from "ORDERS" where "ORDERS"."AMOUNT" > ?', ["10.5"]],
    ["like", 'ctx.selectFrom(CUSTOMER).where(CUSTOMER.NAME.like("A%")).fetch();', `select ${SEL_ALL} from "CUSTOMER" where "CUSTOMER"."NAME" like ?`, ["'A%'"]],
    ["notLike", 'ctx.selectFrom(CUSTOMER).where(CUSTOMER.NAME.notLike("A%")).fetch();', `select ${SEL_ALL} from "CUSTOMER" where "CUSTOMER"."NAME" not like ?`, ["'A%'"]],
    ["in", 'ctx.selectFrom(CUSTOMER).where(CUSTOMER.CITY.in("Oslo", "Lyon")).fetch();', `select ${SEL_ALL} from "CUSTOMER" where "CUSTOMER"."CITY" in (?, ?)`, ["'Oslo'", "'Lyon'"]],
    ["notIn", 'ctx.selectFrom(CUSTOMER).where(CUSTOMER.CITY.notIn("Oslo", "Lyon")).fetch();', `select ${SEL_ALL} from "CUSTOMER" where "CUSTOMER"."CITY" not in (?, ?)`, ["'Oslo'", "'Lyon'"]],
    ["in list", 'ctx.selectFrom(CUSTOMER).where(CUSTOMER.CITY.in(List.of("Oslo", "Lyon"))).fetch();', `select ${SEL_ALL} from "CUSTOMER" where "CUSTOMER"."CITY" in (?, ?)`, ["'Oslo'", "'Lyon'"]],
    ["between", "ctx.selectFrom(CUSTOMER).where(CUSTOMER.AGE.between(18).and(30)).fetch();", `select ${SEL_ALL} from "CUSTOMER" where "CUSTOMER"."AGE" between ? and ?`, ["18", "30"]],
    ["isNull", "ctx.selectFrom(CUSTOMER).where(CUSTOMER.EMAIL.isNull()).fetch();", `select ${SEL_ALL} from "CUSTOMER" where "CUSTOMER"."EMAIL" is null`, []],
    ["isNotNull", "ctx.selectFrom(CUSTOMER).where(CUSTOMER.EMAIL.isNotNull()).fetch();", `select ${SEL_ALL} from "CUSTOMER" where "CUSTOMER"."EMAIL" is not null`, []],
    ["where and", 'ctx.selectFrom(CUSTOMER).where(CUSTOMER.AGE.gt(30)).and(CUSTOMER.CITY.eq("Oslo")).fetch();', `select ${SEL_ALL} from "CUSTOMER" where ("CUSTOMER"."AGE" > ? and "CUSTOMER"."CITY" = ?)`, ["30", "'Oslo'"]],
    ["three conditions are flat", 'ctx.selectFrom(CUSTOMER).where(CUSTOMER.AGE.gt(30)).and(CUSTOMER.CITY.eq("Oslo")).and(CUSTOMER.EMAIL.isNotNull()).fetch();', `select ${SEL_ALL} from "CUSTOMER" where ("CUSTOMER"."AGE" > ? and "CUSTOMER"."CITY" = ? and "CUSTOMER"."EMAIL" is not null)`, ["30", "'Oslo'"]],
    ["where with two arguments", 'ctx.selectFrom(CUSTOMER).where(CUSTOMER.AGE.gt(30), CUSTOMER.CITY.eq("Oslo")).fetch();', `select ${SEL_ALL} from "CUSTOMER" where ("CUSTOMER"."AGE" > ? and "CUSTOMER"."CITY" = ?)`, ["30", "'Oslo'"]],
    ["or in and", 'ctx.selectFrom(CUSTOMER).where(CUSTOMER.AGE.ge(30)).and(CUSTOMER.CITY.eq("Oslo").or(CUSTOMER.CITY.eq("Lyon"))).fetch();', `select ${SEL_ALL} from "CUSTOMER" where ("CUSTOMER"."AGE" >= ? and ("CUSTOMER"."CITY" = ? or "CUSTOMER"."CITY" = ?))`, ["30", "'Oslo'", "'Lyon'"]],
    ["and then or", 'ctx.selectFrom(CUSTOMER).where(CUSTOMER.AGE.ge(30)).and(CUSTOMER.CITY.eq("Oslo")).or(CUSTOMER.CITY.eq("Lyon")).fetch();', `select ${SEL_ALL} from "CUSTOMER" where (("CUSTOMER"."AGE" >= ? and "CUSTOMER"."CITY" = ?) or "CUSTOMER"."CITY" = ?)`, ["30", "'Oslo'", "'Lyon'"]],
    ["not", "ctx.selectFrom(CUSTOMER).where(not(CUSTOMER.AGE.gt(30))).fetch();", `select ${SEL_ALL} from "CUSTOMER" where not ("CUSTOMER"."AGE" > ?)`, ["30"]],
    ["trueCondition", "ctx.selectFrom(CUSTOMER).where(trueCondition()).fetch();", `select ${SEL_ALL} from "CUSTOMER" where 1 = 1`, []],
    ["noCondition", "ctx.selectFrom(CUSTOMER).where(noCondition()).fetch();", `select ${SEL_ALL} from "CUSTOMER"`, []],
    ["orderBy asc desc", "ctx.selectFrom(CUSTOMER).orderBy(CUSTOMER.NAME.asc(), CUSTOMER.AGE.desc()).fetch();", `select ${SEL_ALL} from "CUSTOMER" order by "CUSTOMER"."NAME" asc, "CUSTOMER"."AGE" desc`, []],
    ["orderBy field", "ctx.selectFrom(CUSTOMER).orderBy(CUSTOMER.NAME).fetch();", `select ${SEL_ALL} from "CUSTOMER" order by "CUSTOMER"."NAME"`, []],
    ["limit", "ctx.selectFrom(CUSTOMER).limit(3).fetch();", `select ${SEL_ALL} from "CUSTOMER" limit ?`, ["3"]],
    ["limit offset", "ctx.selectFrom(CUSTOMER).orderBy(CUSTOMER.ID).limit(3).offset(6).fetch();", `select ${SEL_ALL} from "CUSTOMER" order by "CUSTOMER"."ID" limit ? offset ?`, ["3", "6"]],
    ["distinct", "ctx.selectDistinct(CUSTOMER.CITY).from(CUSTOMER).fetch();", 'select distinct "CUSTOMER"."CITY" from "CUSTOMER"', []],
    ["join", "ctx.select(CUSTOMER.NAME, ORDERS.PRODUCT).from(CUSTOMER).join(ORDERS).on(CUSTOMER.ID.eq(ORDERS.CUSTOMER_ID)).fetch();", 'select "CUSTOMER"."NAME", "ORDERS"."PRODUCT" from "CUSTOMER" join "ORDERS" on "CUSTOMER"."ID" = "ORDERS"."CUSTOMER_ID"', []],
    ["innerJoin", "ctx.select(CUSTOMER.NAME).from(CUSTOMER).innerJoin(ORDERS).on(CUSTOMER.ID.eq(ORDERS.CUSTOMER_ID)).fetch();", 'select "CUSTOMER"."NAME" from "CUSTOMER" join "ORDERS" on "CUSTOMER"."ID" = "ORDERS"."CUSTOMER_ID"', []],
    ["leftJoin", "ctx.select(CUSTOMER.NAME).from(CUSTOMER).leftJoin(ORDERS).on(CUSTOMER.ID.eq(ORDERS.CUSTOMER_ID)).where(ORDERS.ID.isNull()).fetch();", 'select "CUSTOMER"."NAME" from "CUSTOMER" left outer join "ORDERS" on "CUSTOMER"."ID" = "ORDERS"."CUSTOMER_ID" where "ORDERS"."ID" is null', []],
    ["table alias", 'Customer c = CUSTOMER.as("c"); ctx.select(c.NAME).from(c).where(c.AGE.gt(30)).fetch();', 'select "c"."NAME" from "CUSTOMER" "c" where "c"."AGE" > ?', ["30"]],
    ["field alias", 'ctx.select(CUSTOMER.NAME.as("n")).from(CUSTOMER).fetch();', 'select "CUSTOMER"."NAME" as "n" from "CUSTOMER"', []],
    ["order by alias", 'Field<String> n = CUSTOMER.NAME.as("n"); ctx.select(n).from(CUSTOMER).orderBy(n.desc()).fetch();', 'select "CUSTOMER"."NAME" as "n" from "CUSTOMER" order by "n" desc', []],
    ["count()", "ctx.select(count()).from(ORDERS).fetch();", 'select count(*) from "ORDERS"', []],
    ["count(field)", "ctx.select(count(ORDERS.ID)).from(ORDERS).fetch();", 'select count("ORDERS"."ID") from "ORDERS"', []],
    ["countDistinct", "ctx.select(countDistinct(ORDERS.CUSTOMER_ID)).from(ORDERS).fetch();", 'select count(distinct "ORDERS"."CUSTOMER_ID") from "ORDERS"', []],
    ["selectCount", "ctx.selectCount().from(ORDERS).fetch();", 'select count(*) from "ORDERS"', []],
    ["sum avg max min", "ctx.select(sum(ORDERS.AMOUNT), avg(ORDERS.AMOUNT), max(ORDERS.AMOUNT), min(ORDERS.AMOUNT)).from(ORDERS).fetch();", 'select sum("ORDERS"."AMOUNT"), avg("ORDERS"."AMOUNT"), max("ORDERS"."AMOUNT"), min("ORDERS"."AMOUNT") from "ORDERS"', []],
    ["groupBy having", "ctx.select(ORDERS.CUSTOMER_ID, count()).from(ORDERS).groupBy(ORDERS.CUSTOMER_ID).having(count().ge(2)).fetch();", 'select "ORDERS"."CUSTOMER_ID", count(*) from "ORDERS" group by "ORDERS"."CUSTOMER_ID" having count(*) >= ?', ["2"]],
    ["having with BigDecimal", "ctx.select(ORDERS.CUSTOMER_ID).from(ORDERS).groupBy(ORDERS.CUSTOMER_ID).having(sum(ORDERS.AMOUNT).gt(BigDecimal.valueOf(100))).fetch();", 'select "ORDERS"."CUSTOMER_ID" from "ORDERS" group by "ORDERS"."CUSTOMER_ID" having sum("ORDERS"."AMOUNT") > ?', ["100"]],
    ["upper lower length", "ctx.select(upper(CUSTOMER.NAME), lower(CUSTOMER.NAME), length(CUSTOMER.NAME)).from(CUSTOMER).fetch();", 'select upper("CUSTOMER"."NAME"), lower("CUSTOMER"."NAME"), length("CUSTOMER"."NAME") from "CUSTOMER"', []],
    ["coalesce", 'ctx.select(coalesce(CUSTOMER.EMAIL, "none")).from(CUSTOMER).fetch();', 'select coalesce("CUSTOMER"."EMAIL", ?) from "CUSTOMER"', ["'none'"]],
    ["arithmetic", "ctx.select(CUSTOMER.AGE.plus(1), CUSTOMER.AGE.minus(2), CUSTOMER.AGE.times(3), CUSTOMER.AGE.div(4)).from(CUSTOMER).fetch();", 'select ("CUSTOMER"."AGE" + ?), ("CUSTOMER"."AGE" - ?), ("CUSTOMER"."AGE" * ?), ("CUSTOMER"."AGE" / ?) from "CUSTOMER"', ["1", "2", "3", "4"]],
    ["in subquery", 'ctx.select(CUSTOMER.NAME).from(CUSTOMER).where(CUSTOMER.ID.in(select(ORDERS.CUSTOMER_ID).from(ORDERS).where(ORDERS.STATUS.eq("paid")))).fetch();', 'select "CUSTOMER"."NAME" from "CUSTOMER" where "CUSTOMER"."ID" in (select "ORDERS"."CUSTOMER_ID" from "ORDERS" where "ORDERS"."STATUS" = ?)', ["'paid'"]],
    ["notIn subquery", "ctx.select(CUSTOMER.NAME).from(CUSTOMER).where(CUSTOMER.ID.notIn(select(ORDERS.CUSTOMER_ID).from(ORDERS))).fetch();", 'select "CUSTOMER"."NAME" from "CUSTOMER" where "CUSTOMER"."ID" not in (select "ORDERS"."CUSTOMER_ID" from "ORDERS")', []],
    ["exists", "ctx.select(CUSTOMER.NAME).from(CUSTOMER).where(exists(selectOne().from(ORDERS).where(ORDERS.CUSTOMER_ID.eq(CUSTOMER.ID)))).fetch();", 'select "CUSTOMER"."NAME" from "CUSTOMER" where exists (select 1 from "ORDERS" where "ORDERS"."CUSTOMER_ID" = "CUSTOMER"."ID")', []],
    ["notExists", "ctx.select(CUSTOMER.NAME).from(CUSTOMER).where(notExists(selectOne().from(ORDERS).where(ORDERS.CUSTOMER_ID.eq(CUSTOMER.ID)))).fetch();", 'select "CUSTOMER"."NAME" from "CUSTOMER" where not exists (select 1 from "ORDERS" where "ORDERS"."CUSTOMER_ID" = "CUSTOMER"."ID")', []],
    ["insert set", 'ctx.insertInto(CUSTOMER).set(CUSTOMER.NAME, "Zed").set(CUSTOMER.CITY, "Rome").set(CUSTOMER.AGE, 30).execute();', 'insert into "CUSTOMER" ("NAME", "CITY", "AGE") values (?, ?, ?)', ["'Zed'", "'Rome'", "30"]],
    ["insert values twice", 'ctx.insertInto(CUSTOMER, CUSTOMER.NAME, CUSTOMER.CITY, CUSTOMER.AGE).values("A", "B", 1).values("C", "D", 2).execute();', 'insert into "CUSTOMER" ("NAME", "CITY", "AGE") values (?, ?, ?), (?, ?, ?)', ["'A'", "'B'", "1", "'C'", "'D'", "2"]],
    ["insert set newRecord", 'ctx.insertInto(CUSTOMER).set(CUSTOMER.NAME, "A").set(CUSTOMER.CITY, "B").set(CUSTOMER.AGE, 1).newRecord().set(CUSTOMER.NAME, "C").set(CUSTOMER.CITY, "D").set(CUSTOMER.AGE, 2).execute();', 'insert into "CUSTOMER" ("NAME", "CITY", "AGE") values (?, ?, ?), (?, ?, ?)', ["'A'", "'B'", "1", "'C'", "'D'", "2"]],
    ["insert columns values", 'ctx.insertInto(CUSTOMER).columns(CUSTOMER.NAME, CUSTOMER.CITY, CUSTOMER.AGE).values("A", "B", 1).execute();', 'insert into "CUSTOMER" ("NAME", "CITY", "AGE") values (?, ?, ?)', ["'A'", "'B'", "1"]],
    ["insert returningResult", 'ctx.insertInto(CUSTOMER).set(CUSTOMER.NAME, "A").set(CUSTOMER.CITY, "B").set(CUSTOMER.AGE, 1).returningResult(CUSTOMER.ID).fetchOne();', 'insert into "CUSTOMER" ("NAME", "CITY", "AGE") values (?, ?, ?) returning "CUSTOMER"."ID"', ["'A'", "'B'", "1"]],
    ["insert returning()", 'ctx.insertInto(CUSTOMER).set(CUSTOMER.NAME, "A").set(CUSTOMER.CITY, "B").set(CUSTOMER.AGE, 1).returning().fetchOne();', `insert into "CUSTOMER" ("NAME", "CITY", "AGE") values (?, ?, ?) returning ${SEL_ALL}`, ["'A'", "'B'", "1"]],
    ["update", 'ctx.update(CUSTOMER).set(CUSTOMER.CITY, "Rome").where(CUSTOMER.ID.eq(1)).execute();', 'update "CUSTOMER" set "CITY" = ? where "CUSTOMER"."ID" = ?', ["'Rome'", "1"]],
    ["update expression", "ctx.update(CUSTOMER).set(CUSTOMER.AGE, CUSTOMER.AGE.plus(1)).where(CUSTOMER.ID.eq(1)).execute();", 'update "CUSTOMER" set "AGE" = ("CUSTOMER"."AGE" + ?) where "CUSTOMER"."ID" = ?', ["1", "1"]],
    ["update two columns and", 'ctx.update(CUSTOMER).set(CUSTOMER.CITY, "Rome").set(CUSTOMER.AGE, 40).where(CUSTOMER.ID.eq(1)).and(CUSTOMER.AGE.gt(1)).execute();', 'update "CUSTOMER" set "CITY" = ?, "AGE" = ? where ("CUSTOMER"."ID" = ? and "CUSTOMER"."AGE" > ?)', ["'Rome'", "40", "1", "1"]],
    ["delete", 'ctx.deleteFrom(ORDERS).where(ORDERS.STATUS.eq("cancelled")).execute();', 'delete from "ORDERS" where "ORDERS"."STATUS" = ?', ["'cancelled'"]],
    ["delete without where", "ctx.deleteFrom(ORDERS).execute();", 'delete from "ORDERS"', []],
    ["plain fetch", 'ctx.fetch("select * from CUSTOMER where AGE > ?", 30);', "select * from CUSTOMER where AGE > ?", ["30"]],
    ["plain condition", 'ctx.selectFrom(CUSTOMER).where(condition("AGE > ?", 30)).fetch();', `select ${SEL_ALL} from "CUSTOMER" where AGE > ?`, ["30"]],
    ["plain where string", 'ctx.selectFrom(CUSTOMER).where("AGE > 30").fetch();', `select ${SEL_ALL} from "CUSTOMER" where AGE > 30`, []],
    ["plain field template", 'ctx.select(field("lower({0})", String.class, CUSTOMER.NAME)).from(CUSTOMER).fetch();', 'select lower("CUSTOMER"."NAME") from "CUSTOMER"', []],
    ["plain quotes are kept", `ctx.fetch("select '?' as q, '{0}' as r from CUSTOMER where AGE > ?", 30);`, `select '?' as q, '{0}' as r from CUSTOMER where AGE > ?`, ["30"]],
    ["record store (insert)", 'CustomerRecord r = ctx.newRecord(CUSTOMER); r.setName("A"); r.setCity("B"); r.setAge(1); r.store();', 'insert into "CUSTOMER" ("NAME", "CITY", "AGE") values (?, ?, ?) returning "CUSTOMER"."ID"', ["'A'", "'B'", "1"]],
    ["record store (update)", "CustomerRecord r = ctx.fetchOne(CUSTOMER, CUSTOMER.ID.eq(1)); r.setAge(77); r.store();", 'update "CUSTOMER" set "AGE" = ? where "CUSTOMER"."ID" = ?', ["77", "1"]],
    ["record delete", "CustomerRecord r = ctx.fetchOne(CUSTOMER, CUSTOMER.ID.eq(8)); r.delete();", 'delete from "CUSTOMER" where "CUSTOMER"."ID" = ?', ["8"]],
    ["record refresh", "CustomerRecord r = ctx.fetchOne(CUSTOMER, CUSTOMER.ID.eq(1)); r.refresh();", `select ${SEL_ALL} from "CUSTOMER" where "CUSTOMER"."ID" = ?`, ["1"]],
    ["fetchCount", 'ctx.fetchCount(ORDERS, ORDERS.STATUS.eq("paid"));', 'select count(*) from "ORDERS" where "ORDERS"."STATUS" = ?', ["'paid'"]],
    ["fetchOne(table, condition)", "ctx.fetchOne(CUSTOMER, CUSTOMER.ID.eq(2));", `select ${SEL_ALL} from "CUSTOMER" where "CUSTOMER"."ID" = ?`, ["2"]],
    ["batchInsert", 'CustomerRecord a = ctx.newRecord(CUSTOMER); a.setName("A"); a.setCity("B"); a.setAge(1); CustomerRecord b = ctx.newRecord(CUSTOMER); b.setName("C"); b.setCity("D"); b.setAge(2); ctx.batchInsert(a, b).execute();', 'insert into "CUSTOMER" ("NAME", "CITY", "AGE") values (?, ?, ?)', ["'A'", "'B'", "1"]],
];
let renderCount = 0;
for (const [name, stmt, sql, binds] of RENDER) {
    renderCount++;
    // casts are not part of the subset, so the typed null is written without one
    const { r } = run([stmt.replace("(String) null", "null")]);
    if (r.error) {
        fail(`render "${name}" failed to run: ${describeError(r.error, "")}`);
        continue;
    }
    const e = lastSql(r);
    if (e.sql !== sql) fail(`render "${name}":\n    got:  ${e.sql}\n    want: ${sql}`);
    else if (JSON.stringify(e.binds) !== JSON.stringify(binds)) fail(`render "${name}" binds: got ${JSON.stringify(e.binds)} want ${JSON.stringify(binds)}`);
}
// the inlined SQL is the same text with the values filled in, and getSQL / getBindValues agree with the log
{
    const { r } = run(['var q = ctx.selectFrom(CUSTOMER).where(CUSTOMER.NAME.eq("O\'Neil")).and(CUSTOMER.AGE.gt(3));', "System.out.println(q.getSQL());", "System.out.println(q.getBindValues());", "System.out.println(q.getSQL(ParamType.INLINED));"]);
    eq(r.stdout, [`select ${SEL_ALL} from "CUSTOMER" where ("CUSTOMER"."NAME" = ? and "CUSTOMER"."AGE" > ?)`, "[O'Neil, 3]", `select ${SEL_ALL} from "CUSTOMER" where ("CUSTOMER"."NAME" = 'O''Neil' and "CUSTOMER"."AGE" > 3)`], "getSQL, getBindValues and the inlined SQL");
    renderCount += 3;
}

// ---------- 3. results on SQLite against JavaScript and against plain SQL ----------
let resultCount = 0;
const names = (rows: (string | number | null)[][]) => rows.map((r) => r[0]);
{
    const customers = (d: typeof MAIN) => d.customer;
    for (const [label, d] of [["main", MAIN], ["hidden", HIDDEN]] as const) {
        const ds = label;
        const readRows = (body: string[]) => run(body, ds).r.lastRows!;
        // JS truth: array code on the same constants
        const jsOslo = customers(d).filter((c) => c[3] === "Oslo").map((c) => c[1]);
        eq(names(readRows(['ctx.select(CUSTOMER.NAME).from(CUSTOMER).where(CUSTOMER.CITY.eq("Oslo")).orderBy(CUSTOMER.ID).fetch();']).rows), jsOslo, `${label}: customers in Oslo`);
        const jsOldest = [...customers(d)].sort((a, b) => (b[4] as number) - (a[4] as number)).slice(0, 3).map((c) => c[1]);
        eq(names(readRows(["ctx.select(CUSTOMER.NAME).from(CUSTOMER).orderBy(CUSTOMER.AGE.desc()).limit(3).fetch();"]).rows), jsOldest, `${label}: three oldest`);
        const jsPage = [...customers(d)].sort((a, b) => (a[1] as string).localeCompare(b[1] as string)).slice(2, 4).map((c) => c[1]);
        eq(names(readRows(["ctx.select(CUSTOMER.NAME).from(CUSTOMER).orderBy(CUSTOMER.NAME.asc()).limit(2).offset(2).fetch();"]).rows), jsPage, `${label}: page by limit and offset`);
        const jsNoEmail = customers(d).filter((c) => c[2] === null && (c[4] as number) >= 18 && (c[4] as number) <= 30).map((c) => c[1]);
        eq(names(readRows(["ctx.select(CUSTOMER.NAME).from(CUSTOMER).where(CUSTOMER.EMAIL.isNull().and(CUSTOMER.AGE.between(18).and(30))).orderBy(CUSTOMER.ID).fetch();"]).rows), jsNoEmail, `${label}: null and between`);
        const paid = d.orders.filter((o) => o[4] === "paid");
        const jsPaidSum = paid.reduce((s, o) => s + (o[3] as number), 0);
        const out = run(['Record2<BigDecimal, Double> r = ctx.select(sum(ORDERS.AMOUNT), max(ORDERS.AMOUNT)).from(ORDERS).where(ORDERS.STATUS.eq("paid")).fetchOne();', 'System.out.println(r.value1() + " " + r.value2());'], ds).r;
        eq(out.stdout, [`${Number.isInteger(jsPaidSum) ? jsPaidSum.toFixed(1) : jsPaidSum} ${Math.max(...paid.map((o) => o[3] as number)).toFixed(1)}`], `${label}: sum and max of paid orders`);
        const perCustomer = new Map<number, number>();
        for (const o of d.orders) perCustomer.set(o[1] as number, (perCustomer.get(o[1] as number) ?? 0) + 1);
        const got = readRows(["ctx.select(ORDERS.CUSTOMER_ID, count()).from(ORDERS).groupBy(ORDERS.CUSTOMER_ID).orderBy(ORDERS.CUSTOMER_ID).fetch();"]).rows;
        eq(got, [...perCustomer.entries()].sort((a, b) => a[0] - b[0]).map(([k, v]) => [k, v]), `${label}: orders per customer`);
        const noOrders = customers(d).filter((c) => !perCustomer.has(c[0] as number)).map((c) => c[1]);
        eq(names(readRows(["ctx.select(CUSTOMER.NAME).from(CUSTOMER).leftJoin(ORDERS).on(CUSTOMER.ID.eq(ORDERS.CUSTOMER_ID)).where(ORDERS.ID.isNull()).orderBy(CUSTOMER.ID).fetch();"]).rows), noOrders, `${label}: left join finds customers without orders`);
        const joinCount = d.orders.length;
        eq(readRows(["ctx.select(count()).from(CUSTOMER).join(ORDERS).on(CUSTOMER.ID.eq(ORDERS.CUSTOMER_ID)).fetch();"]).rows, [[joinCount]], `${label}: inner join keeps one row per order`);
        const jsLike = customers(d).filter((c) => /^A/.test(c[1] as string) && ["Bergen", "Porto"].includes(c[3] as string)).map((c) => c[1]);
        eq(names(readRows(['ctx.select(CUSTOMER.NAME).from(CUSTOMER).where(CUSTOMER.NAME.like("A%")).and(CUSTOMER.CITY.in("Bergen", "Porto")).orderBy(CUSTOMER.ID).fetch();']).rows), jsLike, `${label}: like and in`);
        resultCount += 9;
        // plain SQL run directly on SQLite, next to the jOOQ version
        const pairs: [string, string][] = [
            ['ctx.select(CUSTOMER.CITY, count(), max(CUSTOMER.AGE)).from(CUSTOMER).groupBy(CUSTOMER.CITY).having(count().ge(2)).orderBy(CUSTOMER.CITY).fetch();', "SELECT CITY, count(*), max(AGE) FROM CUSTOMER GROUP BY CITY HAVING count(*) >= 2 ORDER BY CITY"],
            ['ctx.select(CUSTOMER.NAME, ORDERS.PRODUCT).from(CUSTOMER).join(ORDERS).on(CUSTOMER.ID.eq(ORDERS.CUSTOMER_ID)).where(ORDERS.AMOUNT.gt(10.0)).orderBy(ORDERS.ID).fetch();', "SELECT c.NAME, o.PRODUCT FROM CUSTOMER c JOIN ORDERS o ON c.ID = o.CUSTOMER_ID WHERE o.AMOUNT > 10.0 ORDER BY o.ID"],
            ['ctx.select(CUSTOMER.NAME).from(CUSTOMER).where(CUSTOMER.ID.in(select(ORDERS.CUSTOMER_ID).from(ORDERS).where(ORDERS.STATUS.eq("paid")))).orderBy(CUSTOMER.ID).fetch();', "SELECT NAME FROM CUSTOMER WHERE ID IN (SELECT CUSTOMER_ID FROM ORDERS WHERE STATUS = 'paid') ORDER BY ID"],
            ["ctx.select(CUSTOMER.NAME).from(CUSTOMER).where(exists(selectOne().from(ORDERS).where(ORDERS.CUSTOMER_ID.eq(CUSTOMER.ID)))).orderBy(CUSTOMER.ID).fetch();", "SELECT NAME FROM CUSTOMER c WHERE EXISTS (SELECT 1 FROM ORDERS o WHERE o.CUSTOMER_ID = c.ID) ORDER BY ID"],
            ['ctx.select(CUSTOMER.AGE.plus(1), upper(CUSTOMER.NAME)).from(CUSTOMER).where(CUSTOMER.AGE.gt(20).or(CUSTOMER.CITY.eq("Lyon"))).orderBy(CUSTOMER.ID).fetch();', "SELECT AGE + 1, upper(NAME) FROM CUSTOMER WHERE (AGE > 20 OR CITY = 'Lyon') ORDER BY ID"],
        ];
        for (const [java, sql] of pairs) {
            const { r, db } = run([java], ds);
            const want = nodeDb(seedSql(ds)).query(sql, []);
            if (r.error) fail(`${label}: ${java}\n    ${describeError(r.error, "")}`);
            else {
                const diff = compareTables({ columns: r.lastRows!.columns.map(() => ""), rows: r.lastRows!.rows }, { columns: want.columns.map(() => ""), rows: want.rows }, { ordered: true });
                if (diff) fail(`${label}: jOOQ result differs from plain SQL (${sql}): ${diff}`);
            }
            db.close?.();
            resultCount++;
        }
    }
}

// ---------- 4. messages that the missions rely on ----------
const msg = (body: string[], pre?: string[], dataset: "main" | "hidden" = "main") => {
    const { r, code } = run(body, dataset, pre);
    return { r, text: r.error ? describeError(r.error, code) : "" };
};
{
    const lines = (t: string) => t.split("\n");
    // javac: the type of a value must match the type of the field
    let m = msg(['ctx.select(CUSTOMER.NAME).from(CUSTOMER).where(CUSTOMER.AGE.eq("30")).fetch();']);
    const L = m.r.error!.line;
    eq(lines(m.text).slice(0, 2), [`Main.java:${L}: error: no suitable method found for eq(String)`, '            ctx.select(CUSTOMER.NAME).from(CUSTOMER).where(CUSTOMER.AGE.eq("30")).fetch();'], "javac message for eq(String) on an Integer field");
    check(lines(m.text)[2].indexOf("^") === 12 + 'ctx.select(CUSTOMER.NAME).from(CUSTOMER).where(CUSTOMER.AGE'.length, "the caret is under the dot before eq");
    check(m.text.includes("method Field.eq(Integer) is not applicable\n      (argument mismatch; String cannot be converted to Integer)") && m.text.includes("method Field.eq(Field<Integer>) is not applicable"), "javac lists the candidates of eq");
    m = msg(["ctx.fetchCount(ORDERS, ORDERS.AMOUNT.gt(10));"]);
    check(m.text.includes("no suitable method found for gt(int)") && m.text.includes("int cannot be converted to Double"), "int is not a Double");
    m = msg(['ctx.selectFrom(CUSTOMER).where(CUSTOMER.NAME.eq(42)).fetch();']);
    check(m.text.includes("no suitable method found for eq(int)") && m.text.includes("int cannot be converted to String"), "int is not a String");
    m = msg(['String s = ctx.select(CUSTOMER.AGE).from(CUSTOMER).where(CUSTOMER.ID.eq(1)).fetchOne(CUSTOMER.AGE);']);
    check(m.text.includes("incompatible types: Integer cannot be converted to String"), "Integer to String");
    m = msg(["int x = 2.5;"]);
    check(m.text.includes("incompatible types: possible lossy conversion from double to int"), "lossy conversion");
    m = msg(["Integer x = 5L;"]);
    check(m.text.includes("incompatible types: long cannot be converted to Integer"), "long to Integer");
    m = msg(["ctx.update(CUSTOMER).set(CUSTOMER.AGE, \"x\").execute();"]);
    check(m.text.includes("no suitable method found for set(") && m.text.includes("equality constraints: Integer") && m.text.includes("lower bounds: String"), "set with the wrong type");
    m = msg(['ctx.insertInto(CUSTOMER, CUSTOMER.NAME, CUSTOMER.CITY, CUSTOMER.AGE).values("A", 3, "B").execute();']);
    check(m.text.includes("no suitable method found for values(String,int,String)") && m.text.includes("int cannot be converted to String"), "values with the wrong types");
    m = msg(['ctx.insertInto(CUSTOMER, CUSTOMER.NAME, CUSTOMER.CITY, CUSTOMER.AGE).values("A", "B").execute();']);
    check(m.text.includes("actual and formal argument lists differ in length"), "values with too few arguments");
    m = msg(['CustomerRecord c = ctx.newRecord(CUSTOMER); c.setAge("x");']);
    check(m.text.includes("incompatible types: String cannot be converted to Integer"), "setter with the wrong type");
    // javac: steps of the fluent API
    m = msg(["ctx.select(CUSTOMER.NAME).from(CUSTOMER).join(ORDERS).fetch();"]);
    check(m.text.includes("cannot find symbol") && m.text.includes("symbol:   method fetch()") && m.text.includes("location: interface SelectOnStep<Record1<String>>"), "join without on");
    m = msg(["ctx.select(CUSTOMER.NAME).where(CUSTOMER.AGE.gt(3)).fetch();"]);
    check(m.text.includes("symbol:   method where(Condition)") && m.text.includes("location: interface SelectSelectStep<Record1<String>>"), "where before from");
    m = msg(["ctx.selectFrom(CUSTOMER).where(CUSTOMER.AGE.gt(3)).where(CUSTOMER.AGE.lt(9)).fetch();"]);
    check(m.text.includes("symbol:   method where(Condition)") && m.text.includes("SelectConditionStep<CustomerRecord>"), "where twice");
    m = msg(["ctx.selectFrom(CUSTOMER).orderBy(CUSTOMER.ID).where(CUSTOMER.AGE.gt(3)).fetch();"]);
    check(m.text.includes("symbol:   method where(Condition)"), "where after orderBy");
    m = msg(["ctx.selectFrom(CUSTOMER).limit(2).orderBy(CUSTOMER.ID).fetch();"]);
    check(m.text.includes("symbol:   method orderBy(TableField<CustomerRecord,Integer>)"), "orderBy after limit");
    m = msg(["ctx.selectFrom(CUSTOMER).wher(CUSTOMER.AGE.gt(3)).fetch();"]);
    check(m.text.includes("symbol:   method wher(Condition)"), "misspelled method");
    m = msg(["ctx.selectFrom(CUSTOMER).join(ORDERS).on(CUSTOMER.ID.eq(ORDERS.CUSTOMER_ID)).fetch();"]);
    check(m.text.includes("cannot find symbol") && m.text.includes("method join(Orders)"), "selectFrom has no join step");
    m = msg(["ctx.selectFrom(CUSTOMER).where(CUSTOMER.AGE.gt(3)).fetch().get(0).getAgee();"]);
    check(m.text.includes("method getAgee()") && m.text.includes("CustomerRecord"), "misspelled getter");
    m = msg(["Object x = CUSTOMER.NAMEE;"]);
    check(m.text.includes("symbol:   variable NAMEE"), "misspelled column");
    m = msg(["ctx.select(CUSTOMER.NAME, \"x\").from(CUSTOMER);"]);
    check(m.text.includes("no suitable method found for select(TableField<CustomerRecord,String>,String)"), "select with a String");
    m = msg(["Integer x = ctx.select(sum(CUSTOMER.NAME)).from(CUSTOMER).fetchOne(0, Integer.class);"]);
    check(m.text.includes("cannot be converted to Field<? extends Number>"), "sum of a String field");
    // javac: imports
    let r0 = runProgram(prog(["System.out.println(1);"]).replace("import org.jooq.Record;\n", "import org.jooq.*;\n"), nodeDb(""));
    r0 = runProgram(prog(["Record r = null;"]).replace("import org.jooq.Record;\n", "import org.jooq.*;\n"), nodeDb(""));
    check(!!r0.error && r0.error.message === "reference to Record is ambiguous", "wildcard org.jooq.* makes Record ambiguous");
    r0 = runProgram(prog(["Customer c = null;"]), nodeDb(""));
    check(!!r0.error && r0.error.message === "cannot find symbol" && r0.error.detail[0] === "  symbol:   class Customer", "a class without an import");
    r0 = runProgram(prog(["System.out.println(count());"]).replace("import static org.jooq.impl.DSL.*;\n", ""), nodeDb(""));
    check(!!r0.error && r0.error.message === "cannot find symbol" && r0.error.detail[0] === "  symbol:   method count()", "count() needs the static import of DSL");
    r0 = runProgram(prog(["System.out.println(CUSTOMER.NAME);"]).replace("import static com.example.db.Tables.*;\n", ""), nodeDb(""));
    check(!!r0.error && r0.error.detail[0] === "  symbol:   variable CUSTOMER", "CUSTOMER needs the static import of Tables");
    r0 = runProgram(prog(["Object t = Tables.CUSTOMER;"]), nodeDb(""));
    check(!!r0.error && r0.error.detail[0] === "  symbol:   class Tables", "Tables.CUSTOMER needs the import of Tables");
    r0 = runProgram(prog(["System.out.println(1);"]).replace("import org.jooq.SQLDialect;", "import org.jooq.SQLDialekt;"), nodeDb(""));
    check(!!r0.error && r0.error.message === "cannot find symbol" && r0.error.detail[0] === "  symbol:   class SQLDialekt", "import of a class that does not exist");
    r0 = runProgram(prog(["System.out.println(1);"]).replace("import org.jooq.SQLDialect;", "import org.jooq.nothing.SQLDialect;"), nodeDb(""));
    check(!!r0.error && r0.error.message === "package org.jooq.nothing does not exist", "import from a package that does not exist");
    r0 = runProgram(prog(["System.out.println(1);"]).replace("import static com.example.db.Tables.*;", "import static com.example.db.Tables.CUSTOMERS;"), nodeDb(""));
    check(!!r0.error && r0.error.message === "cannot find symbol", "static import of a table that does not exist");
    r0 = runProgram(prog(["DSLContext other = DSL.using(connection, SQLDialect.POSTGRES);"]), nodeDb(""));
    check(!!r0.error && r0.error.kind === "unsupported" && r0.error.message.includes("SQLite"), "other dialects are explained");
    r0 = runProgram(prog(["var x = multiset(select(CUSTOMER.NAME).from(CUSTOMER));"]), nodeDb(seedSql("main")));
    check(!!r0.error && r0.error.kind === "unsupported" && r0.error.message.includes("json_group_array"), "MULTISET is explained as a concept");
    r0 = runProgram(prog(["int x = 1;", "int x = 2;"]), nodeDb(""));
    check(!!r0.error && r0.error.message.startsWith("variable x is already defined"), "a variable cannot be declared twice");
    // exceptions
    m = msg(['CustomerRecord c = ctx.selectFrom(CUSTOMER).where(CUSTOMER.CITY.eq("Oslo")).fetchOne();']);
    check(m.text.startsWith("Exception in thread \"main\" org.jooq.exception.TooManyRowsException: Cursor returned more than one result"), "fetchOne on many rows");
    m = msg(['CustomerRecord c = ctx.selectFrom(CUSTOMER).where(CUSTOMER.CITY.eq("Nowhere")).fetchOne(); System.out.println(c);']);
    check(!m.r.error && m.r.stdout[0] === "null", "fetchOne with no row gives null");
    m = msg(['CustomerRecord c = ctx.selectFrom(CUSTOMER).where(CUSTOMER.CITY.eq("Nowhere")).fetchOne(); System.out.println(c.getName());']);
    check(m.text.includes("java.lang.NullPointerException") && m.text.includes('"c"'), "using the null of fetchOne is a NullPointerException");
    m = msg(['ctx.selectFrom(CUSTOMER).where(CUSTOMER.CITY.eq("Nowhere")).fetchSingle();']);
    check(m.text.includes("org.jooq.exception.NoDataFoundException: Cursor returned no rows"), "fetchSingle on no rows");
    m = msg(['Record r = ctx.select(CUSTOMER.NAME).from(CUSTOMER).fetchAny(); r.get(CUSTOMER.AGE);']);
    check(m.text.includes('java.lang.IllegalArgumentException: Field ("CUSTOMER"."AGE") is not contained in Row ("CUSTOMER"."NAME")'), "get of a field that was not selected");
    m = msg(['ctx.insertInto(ORDERS, ORDERS.CUSTOMER_ID, ORDERS.PRODUCT, ORDERS.AMOUNT, ORDERS.STATUS).values(999, "x", 1.0, "paid").execute();']);
    check(m.text.includes('org.jooq.exception.DataAccessException: SQL [insert into "ORDERS" ("CUSTOMER_ID", "PRODUCT", "AMOUNT", "STATUS") values (?, ?, ?, ?)]; [SQLITE_CONSTRAINT_FOREIGNKEY]'), "foreign key violation");
    m = msg(['ctx.insertInto(CUSTOMER).set(CUSTOMER.NAME, "x").execute();']);
    check(m.text.includes("[SQLITE_CONSTRAINT_NOTNULL]") && m.text.includes("NOT NULL constraint failed: CUSTOMER.CITY"), "not null violation");
    m = msg(['ctx.insertInto(CUSTOMER).set(CUSTOMER.ID, 1).set(CUSTOMER.NAME, "x").set(CUSTOMER.CITY, "y").set(CUSTOMER.AGE, 1).execute();']);
    check(m.text.includes("[SQLITE_CONSTRAINT_PRIMARYKEY]"), "primary key violation");
    m = msg(["int x = 1 / 0;"]);
    check(m.text.includes("java.lang.ArithmeticException: / by zero"), "division by zero");
    m = msg(["throw new IllegalStateException(\"boom\");"]);
    check(m.text.includes("java.lang.IllegalStateException: boom"), "throw new");
    m = msg(["while (true) { }"]);
    check(m.text.includes("The game stopped your program"), "endless loops are stopped");
    // catch rules
    m = msg(['try { ctx.selectFrom(CUSTOMER).where(CUSTOMER.CITY.eq("Oslo")).fetchOne(); } catch (DataAccessException e) { System.out.println("caught " + e.getClass().getSimpleName()); }']);
    eq(m.r.stdout, ["caught TooManyRowsException"], "TooManyRowsException is a DataAccessException");
    m = msg(['try { ctx.selectFrom(CUSTOMER).where(CUSTOMER.CITY.eq("Oslo")).fetchOne(); } catch (IllegalStateException e) { System.out.println("wrong"); }']);
    check(m.text.includes("TooManyRowsException"), "a catch for another exception class does not catch it");
    m = msg(['try { throw new RuntimeException("a"); } catch (RuntimeException e) { System.out.println(e.getMessage()); } finally { System.out.println("done"); }']);
    eq(m.r.stdout, ["a", "done"], "finally runs after catch");
    // forgetting execute()
    m = msg(['ctx.deleteFrom(ORDERS).where(ORDERS.ID.eq(1));', "ctx.selectFrom(CUSTOMER).where(CUSTOMER.ID.eq(1));"]);
    check(m.r.notes.length === 2 && m.r.log.length === 0, "queries that are built and never executed are reported, and send nothing");
    m = msg(['var q = ctx.selectFrom(CUSTOMER); System.out.println(q.getSQL().length() > 0);']);
    check(m.r.notes.length === 0, "getSQL counts as using the query");
    // update and delete without where run on every row
    m = msg(["int n = ctx.update(CUSTOMER).set(CUSTOMER.AGE, 99).execute(); System.out.println(n);"]);
    check(m.r.stdout[0] === "10" && !!lastSql(m.r).note && lastSql(m.r).note!.includes("No where clause"), "update without where changes every row and says so");
    // plain output
    m = msg(['System.out.print("a"); System.out.print(1); System.out.println(); System.out.printf("%s-%d-%.2f%n", "x", 5, 2.5); System.out.println(String.format("%5s|%-5s|", "ab", "cd"));']);
    eq(m.r.stdout, ["a1", "x-5-2.50", "   ab|cd   |"], "print, println, printf and String.format");
    m = msg(["System.out.println(1.0); System.out.println(19.0 + 0.5); System.out.println(7 / 2); System.out.println(7 / 2.0); System.out.println(\"x\" + null); System.out.println(1L + 2);"]);
    eq(m.r.stdout, ["1.0", "19.5", "3", "3.5", "xnull", "3"], "numbers print like Java");
}

// Result.format() against the layout of AbstractResult.format in the jOOQ sources: minimum width 4, numbers right
// aligned with equal decimals, strings left aligned, {null}, every line ends with a newline, a bottom line only with rows.
{
    const { r } = run(["System.out.print(ctx.select(ORDERS.ID, ORDERS.PRODUCT, ORDERS.AMOUNT, ORDERS.CUSTOMER_ID).from(ORDERS).where(ORDERS.ID.le(2)).fetch());"]);
    const want = ["+----+--------+------+-----------+", "|  ID|PRODUCT |AMOUNT|CUSTOMER_ID|", "+----+--------+------+-----------+", "|   1|Keyboard|  49.5|          1|", "|   2|Mouse   |  19.0|          1|", "+----+--------+------+-----------+", ""].join("\n");
    eq(r.stdout.join("\n"), want, "Result.format layout");
    const e = run(["System.out.print(ctx.selectFrom(CUSTOMER).where(CUSTOMER.ID.gt(100)).fetch());"]).r;
    eq(e.stdout.join("\n"), ["+----+----+-----+----+----+", "|  ID|NAME|EMAIL|CITY| AGE|", "+----+----+-----+----+----+", ""].join("\n"), "format of an empty result: no bottom line");
    const n = run(["System.out.print(ctx.select(CUSTOMER.EMAIL).from(CUSTOMER).where(CUSTOMER.ID.eq(3)).fetch());"]).r;
    check(n.stdout.join("").includes("|{null}|"), "NULL is {null}");
}

// ---------- 5. transactions, records and plain SQL ----------
{
    // commit: both rows are there afterwards
    const t1 = run(["ctx.transaction(cfg -> { DSLContext tx = DSL.using(cfg); tx.insertInto(CUSTOMER, CUSTOMER.NAME, CUSTOMER.CITY, CUSTOMER.AGE).values(\"T\", \"Oslo\", 1).execute(); });"]);
    eq(t1.r.log.map((l) => l.kind), ["tx", "insert", "tx"], "a transaction logs begin, the statement and commit");
    eq(t1.db.query("select count(*) from CUSTOMER", []).rows, [[11]], "commit keeps the row");
    // rollback by exception, the exception goes on
    const t2 = run(["ctx.transaction(cfg -> { DSLContext tx = DSL.using(cfg); tx.insertInto(CUSTOMER, CUSTOMER.NAME, CUSTOMER.CITY, CUSTOMER.AGE).values(\"T\", \"Oslo\", 1).execute(); throw new IllegalStateException(\"stop\"); });"]);
    check(!!t2.r.error && t2.r.error.exception === "java.lang.IllegalStateException", "an exception in the lambda goes on");
    eq(t2.db.query("select count(*) from CUSTOMER", []).rows, [[10]], "an exception rolls the transaction back");
    check(t2.r.log[t2.r.log.length - 1].sql.startsWith("rollback"), "the log shows a rollback");
    // nested: only the inner part is rolled back when its exception is caught
    const t3 = run(["ctx.transaction(outer -> { DSLContext o = DSL.using(outer); o.insertInto(CUSTOMER, CUSTOMER.NAME, CUSTOMER.CITY, CUSTOMER.AGE).values(\"Outer\", \"Oslo\", 1).execute(); try { o.transaction(inner -> { DSL.using(inner).insertInto(CUSTOMER, CUSTOMER.NAME, CUSTOMER.CITY, CUSTOMER.AGE).values(\"Inner\", \"Oslo\", 2).execute(); throw new RuntimeException(\"oops\"); }); } catch (RuntimeException e) { System.out.println(\"inner failed\"); } });"]);
    eq(t3.db.query("select NAME from CUSTOMER where ID > 10", []).rows, [["Outer"]], "a nested transaction (savepoint) rolls back alone");
    eq(t3.r.stdout, ["inner failed"], "the caught exception of the nested transaction");
    // transactionResult returns the lambda's value
    const t4 = run(["int n = ctx.transactionResult(cfg -> { return DSL.using(cfg).fetchCount(CUSTOMER); }); System.out.println(n);"]);
    eq(t4.r.stdout, ["10"], "transactionResult returns the value");
    // outside a transaction a failing second statement leaves the first one in place
    const t5 = run(["ctx.insertInto(CUSTOMER, CUSTOMER.NAME, CUSTOMER.CITY, CUSTOMER.AGE).values(\"Ghost\", \"Oslo\", 1).execute(); try { ctx.insertInto(ORDERS, ORDERS.CUSTOMER_ID, ORDERS.PRODUCT, ORDERS.AMOUNT, ORDERS.STATUS).values(999, \"x\", 1.0, \"paid\").execute(); } catch (DataAccessException e) { }"]);
    eq(t5.db.query("select count(*) from CUSTOMER", []).rows, [[11]], "without a transaction the first insert stays");
    // updatable records
    const t6 = run(['CustomerRecord c = ctx.newRecord(CUSTOMER); c.setName("Lena"); c.setCity("Bergen"); c.setAge(40); System.out.println(c.getId()); c.store(); System.out.println(c.getId()); c.setAge(41); System.out.println(c.changed()); c.store(); System.out.println(c.changed()); c.store(); CustomerRecord d = ctx.fetchOne(CUSTOMER, CUSTOMER.ID.eq(c.getId())); System.out.println(d.getAge()); d.setAge(50); d.store(); c.refresh(); System.out.println(c.getAge()); System.out.println(c.delete()); System.out.println(c.delete());']);
    eq(t6.r.stdout, ["null", "11", "true", "false", "41", "50", "1", "0"], "newRecord, store, changed, refresh and delete");
    eq(t6.r.log.map((l) => l.kind), ["insert", "update", "select", "update", "select", "delete"], "store inserts once, updates only when something changed");
    // a record keeps only changed columns in the insert
    check(t6.r.log[0].sql === 'insert into "CUSTOMER" ("NAME", "CITY", "AGE") values (?, ?, ?) returning "CUSTOMER"."ID"', "insert of a new record lists the changed columns");
    // fetchInto and into
    const t7 = run(['List<CustomerDto> l = ctx.select(CUSTOMER.AGE, CUSTOMER.NAME, CUSTOMER.EMAIL).from(CUSTOMER).where(CUSTOMER.ID.le(3)).orderBy(CUSTOMER.ID).fetchInto(CustomerDto.class); for (CustomerDto d : l) { System.out.println(d); } Record r = ctx.select(CUSTOMER.NAME).from(CUSTOMER).where(CUSTOMER.ID.eq(1)).fetchOne(); System.out.println(r.into(String.class)); System.out.println(ctx.select(CUSTOMER.NAME).from(CUSTOMER).where(CUSTOMER.ID.le(2)).orderBy(CUSTOMER.ID).fetchInto(String.class)); CustomerRecord cr = ctx.select().from(CUSTOMER).where(CUSTOMER.ID.eq(1)).fetchOne().into(CustomerRecord.class); System.out.println(cr.getName());'], "main", ["record CustomerDto(String name, Integer age, String email) {}"]);
    eq(t7.r.stdout, ["CustomerDto[name=Ada Lim, age=34, email=ada@mail.com]", "CustomerDto[name=Ben Tan, age=28, email=ben@mail.com]", "CustomerDto[name=Chloe Ng, age=19, email=null]", "Ada Lim", "[Ada Lim, Ben Tan]", "Ada Lim"], "fetchInto a record, a String and a generated record");
    // plain SQL: concatenation is injectable, binds and the DSL are not
    const inj = "x' OR '1'='1";
    const t8 = run([`String name = "${inj}";`, 'System.out.println(ctx.fetch("select * from CUSTOMER where NAME = \'" + name + "\'").size());', 'System.out.println(ctx.fetch("select * from CUSTOMER where NAME = ?", name).size());', "System.out.println(ctx.selectFrom(CUSTOMER).where(CUSTOMER.NAME.eq(name)).fetch().size());", 'System.out.println(ctx.selectFrom(CUSTOMER).where("NAME = \'" + name + "\'").fetch().size());']);
    eq(t8.r.stdout, ["10", "0", "0", "10"], "string concatenation is injectable, bind values are not");
    check(t8.r.log[0].sql.includes("'1'='1'") && !t8.r.log[1].sql.includes("OR") && t8.r.log[1].binds[0].includes("OR"), "the log shows the injected text, and the bound value");
    // a drop-table attack through plain SQL reaches the database only when the SQL is built by hand
    const t9 = run([`String name = "x'; DROP TABLE ORDERS; --";`, 'try { ctx.fetch("select * from CUSTOMER where NAME = \'" + name + "\'"); } catch (DataAccessException e) { System.out.println("rejected"); }', "ctx.selectFrom(CUSTOMER).where(CUSTOMER.NAME.eq(name)).fetch();"]);
    check(t9.r.stdout.length <= 1 && t9.db.query("select count(*) from ORDERS", []).rows[0][0] === 12, "SQLite runs only one statement per call, and the bound version is harmless");
    // typed values and conversions
    const t10 = run(['Record r = ctx.select(CUSTOMER.AGE, sum(ORDERS.AMOUNT)).from(CUSTOMER).join(ORDERS).on(CUSTOMER.ID.eq(ORDERS.CUSTOMER_ID)).where(CUSTOMER.ID.eq(1)).groupBy(CUSTOMER.AGE).fetchOne(); int age = r.get(CUSTOMER.AGE); Double total = r.get(1, Double.class); System.out.println(age + " " + total + " " + r.get("AGE") + " " + r.get(0)); System.out.println(r.size());']);
    eq(t10.r.stdout, ["34 74.0 34 34", "2"], "get by field, by index, by name, and with a class");
    // lambdas: forEach and map on a Result
    const t11 = run(['ctx.select(CUSTOMER.NAME).from(CUSTOMER).where(CUSTOMER.ID.le(2)).orderBy(CUSTOMER.ID).fetch().forEach(r -> System.out.println(r.get(CUSTOMER.NAME))); List<String> up = ctx.select(CUSTOMER.NAME).from(CUSTOMER).where(CUSTOMER.ID.le(2)).orderBy(CUSTOMER.ID).fetch().map(r -> r.get(CUSTOMER.NAME).toUpperCase()); System.out.println(up);']);
    eq(t11.r.stdout, ["Ada Lim", "Ben Tan", "[ADA LIM, BEN TAN]"], "lambdas on a Result");
    // user methods, static fields, records
    const t12 = run(["System.out.println(1);"], "main", ["record Pair(String name, int n) { String label() { return name; } }"]);
    check(t12.r.error?.kind === "syntax" && t12.r.error.message.startsWith("only static methods are supported here"), "an instance method in a record is outside the subset");
    const t13 = run(['System.out.println(twice(3) + " " + LIMIT + " " + new Pair("a", 2) + " " + new Pair("a", 2).n());'], "main", ["static final int LIMIT = 5;", "static int twice(int x) { return x * 2; }", "record Pair(String name, int n) {}"]);
    eq(t13.r.stdout, ["6 5 Pair[name=a, n=2] 2"], "static methods, static fields and records");
}

// ---------- 6. the missions ----------
const verdicts = new Map<string, Awaited<ReturnType<typeof checkMission>>>();
async function verdict(id: string, code: string) {
    const m = missions.find((x) => x.id === id)!;
    return checkMission(m, code, nodeDb);
}
const sol = (id: string) => missions.find((x) => x.id === id)!.solution;
/** Replace text in the solution of a mission. The text must be there, or the test itself is wrong. */
function edit(id: string, from: string | RegExp, to: string): string {
    const s = sol(id);
    let out = s.replace(from, to);
    if (out.includes("CustomerRecord") && !out.includes("tables.records.CustomerRecord")) out = out.replace("import org.jooq.DSLContext;", "import org.jooq.DSLContext;\nimport com.example.db.tables.records.CustomerRecord;");
    if (out === s) {
        fail(`test bug: "${from}" is not in the solution of ${id}`);
    }
    return out;
}

async function main() {
    // ----- every mission -----
    const ids = new Set<string>();
    for (const m of missions) {
        check(!ids.has(m.id), `duplicate mission id ${m.id}`);
        ids.add(m.id);
        check(m.world >= 0 && m.world < WORLDS.length, `${m.id}: world out of range`);
        check(m.story.length > 40 && m.goal.length > 15 && m.hint.length > 5 && m.learned.length > 15 && m.title.length > 2, `${m.id}: story, goal, hint, learned and title are all needed`);
        const o = m.quiz.options;
        check(o.length === 3 && new Set(o).size === 3 && o.every((x) => x.length > 0), `${m.id}: the quiz needs 3 different options`);
        check(Number.isInteger(m.quiz.answer) && m.quiz.answer >= 0 && m.quiz.answer < 3, `${m.id}: the quiz answer must point at an option`);
        check(m.quiz.question.endsWith("?"), `${m.id}: the quiz question should end with ?`);
        check(m.solution !== m.starter, `${m.id}: the solution must differ from the starter`);
        check(!/\r/.test(m.starter + m.solution), `${m.id}: LF line endings`);
        const v = await verdict(m.id, m.solution);
        verdicts.set(m.id, v);
        check(v.passed, `${m.id}: the solution does not pass: ${v.message.split("\n").slice(0, 3).join(" | ")}`);
        const s = await verdict(m.id, m.starter);
        check(!s.passed, `${m.id}: the starter must not pass`);
        const empty = await verdict(m.id, "   ");
        check(!empty.passed, `${m.id}: empty code must not pass`);
        const keep = await verdict(m.id, m.starter.replace(/\/\/ TODO[^\n]*\n/g, ""));
        check(!keep.passed, `${m.id}: the starter without its TODO comment must not pass`);
    }
    // each world has missions, in order
    WORLDS.forEach((w, i) => check(missions.some((m) => m.world === i), `world ${i + 1} (${w.title}) has no missions`));
    const worldsInOrder = missions.every((m, i) => i === 0 || m.world >= missions[i - 1].world);
    check(worldsInOrder, "missions must be sorted by world");
    // the quiz answers are spread over the three positions
    const spread = [0, 1, 2].map((k) => missions.filter((m) => m.quiz.answer === k).length);
    check(spread.every((n) => n >= missions.length / 5), `the right quiz answer should not always sit at the same place: ${spread}`);
    // the solution of every mission runs on the main data without a javac-style error or a note about unexecuted queries
    for (const m of missions) {
        const r = runProgram(m.solution, nodeDb(seedSql("main")));
        check(!r.error, `${m.id}: the solution fails: ${r.error ? describeError(r.error, m.solution).split("\n")[0] : ""}`);
        check(r.notes.length === 0, `${m.id}: the solution builds a query that it never executes`);
    }
    // the shared header: names that the file imports exist
    check(missions.every((m) => m.starter.includes("import static com.example.db.Tables.*;")), "every starter has the static import of Tables");

    // ----- wrong answers -----
    type Wrong = [string, string, string | RegExp, string];
    // [mission, why it is wrong, from, to]
    const WRONG: Wrong[] = [
        ["connect", "fewer customers", "ctx.selectFrom(CUSTOMER).fetch()", "ctx.selectFrom(CUSTOMER).where(CUSTOMER.AGE.gt(30)).fetch()"],
        ["connect", "nothing printed", "System.out.println(customers);", ""],
        ["columns", "columns swapped", "CUSTOMER.NAME, CUSTOMER.CITY", "CUSTOMER.CITY, CUSTOMER.NAME"],
        ["columns", "wrong column", "CUSTOMER.NAME, CUSTOMER.CITY", "CUSTOMER.NAME, CUSTOMER.EMAIL"],
        ["records", "id instead of age", 'c.getName() + " is " + c.getAge()', 'c.getName() + " is " + c.getId()'],
        ["records", "wrong separator", '" is "', '": "'],
        ["order-limit", "youngest first", "CUSTOMER.AGE.desc()", "CUSTOMER.AGE.asc()"],
        ["order-limit", "two rows", ".limit(3)", ".limit(2)"],
        ["paging", "skips two pages", ".offset((page - 1) * pageSize)", ".offset(page * pageSize)"],
        ["paging", "wrong order", "CUSTOMER.NAME.asc()", "CUSTOMER.NAME.desc()"],
        ["where", "case sensitive", 'eq("Oslo")', 'eq("oslo")'],
        ["where", "ne instead of eq", 'CITY.eq("Oslo")', 'CITY.ne("Oslo")'],
        ["and-or", "the or belongs inside the and (hidden data shows it)", '.and(CUSTOMER.CITY.eq("Oslo").or(CUSTOMER.CITY.eq("Lyon")))', '.and(CUSTOMER.CITY.eq("Oslo")).or(CUSTOMER.CITY.eq("Lyon"))'],
        ["and-or", "gt instead of ge", "AGE.ge(30)", "AGE.gt(30)"],
        ["like-in", "pattern too wide", 'like("A%")', 'like("%A%")'],
        ["like-in", "or instead of and", '.and(CUSTOMER.CITY.in("Bergen", "Porto"))', '.or(CUSTOMER.CITY.in("Bergen", "Porto"))'],
        ["null-between", "range without the ends", "between(18).and(30)", "between(19).and(29)"],
        ["null-between", "isNotNull", "EMAIL.isNull()", "EMAIL.isNotNull()"],
        ["types", "String still compares with the Integer field", "eq(30)", 'eq("30")'],
        ["types", "int still compares with the Double field", "gt(10.0)", "gt(10)"],
        ["types", "wrong age", "eq(30)", "eq(31)"],
        ["join", "left join brings in customers without orders", ".join(ORDERS)", ".leftJoin(ORDERS)"],
        ["join", "wrong join condition", "CUSTOMER.ID.eq(ORDERS.CUSTOMER_ID)", "CUSTOMER.ID.eq(ORDERS.ID)"],
        ["left-join", "inner join finds nobody", ".leftJoin(ORDERS)", ".join(ORDERS)"],
        ["left-join", "isNotNull", "ORDERS.ID.isNull()", "ORDERS.ID.isNotNull()"],
        ["alias", "wrong column name", 'as("customer")', 'as("name")'],
        ["alias", "wrong status", 'eq("shipped")', 'eq("paid")'],
        ["in-subquery", "wrong status", 'eq("paid")', 'eq("shipped")'],
        ["in-subquery", "a join repeats customers", /\.where\(CUSTOMER\.ID\.in\(.*\n/, '.join(ORDERS).on(CUSTOMER.ID.eq(ORDERS.CUSTOMER_ID)).where(ORDERS.STATUS.eq("paid"))\n'],
        ["exists", "notExists", ".where(exists(", ".where(notExists("],
        ["exists", "a join repeats customers", /\.where\(exists.*\n/, ".join(ORDERS).on(CUSTOMER.ID.eq(ORDERS.CUSTOMER_ID))\n"],
        ["count", "another status", 'eq("paid")', 'eq("shipped")'],
        ["count", "sum is a BigDecimal, not an Integer", "count()", "sum(ORDERS.AMOUNT)"],
        ["count", "counts all orders", /Integer paid = .*\n/, "Integer paid = ctx.fetchCount(ORDERS);\n"],
        ["sum-max", "avg instead of sum", "sum(ORDERS.AMOUNT)", "avg(ORDERS.AMOUNT)"],
        ["sum-max", "min instead of max", "max(ORDERS.AMOUNT)", "min(ORDERS.AMOUNT)"],
        ["group-by", "grouped by status", "groupBy(ORDERS.CUSTOMER_ID)", "groupBy(ORDERS.STATUS)"],
        ["having", "an int does not compile against a BigDecimal", "gt(BigDecimal.valueOf(100))", "gt(100)"],
        ["having", "ascending", "total.desc()", "total.asc()"],
        ["having", "threshold too high", "BigDecimal.valueOf(100)", "BigDecimal.valueOf(500)"],
        ["insert-set", "execute() forgotten", /\n\s*\.execute\(\);/, ";"],
        ["insert-set", "wrong age", ".set(CUSTOMER.AGE, 31)", ".set(CUSTOMER.AGE, 32)"],
        ["insert-values", "wrong city", '"Ivo Dal", "Lyon", 27', '"Ivo Dal", "Oslo", 27'],
        ["insert-values", "only one row", /\n\s*\.values\("Jun Mori", "Kyoto", 33\)/, ""],
        ["update", "plus 2", "plus(1)", "plus(2)"],
        ["update", "wrong city", 'eq("Oslo")', 'eq("Lyon")'],
        ["update", "no where: every row", /\n\s*\.where\(CUSTOMER\.CITY\.eq\("Oslo"\)\)/, ""],
        ["delete", "wrong status", 'eq("cancelled")', 'eq("paid")'],
        ["delete", "no where: every order", /\n\s*\.where\(ORDERS\.STATUS\.eq\("cancelled"\)\)/, ""],
        ["returning", "wrong name saved", '"Noor Aziz"', '"Nora Aziz"'],
        ["returning", "wrong id printed", '"New id: " + id', '"New id: " + (id + 1)'],
        ["batch", "only two records", "ctx.batchInsert(a, b, c).execute();", "ctx.batchInsert(a, b).execute();"],
        ["batch", "three single stores, not a batch", "ctx.batchInsert(a, b, c).execute();", "a.store(); b.store(); c.store();"],
        ["tx-commit", "wrong amount", "120.0", "99.0"],
        ["tx-commit", "wrong name", '"Kim Lee"', '"Kim Li"'],
        ["tx-rollback", "wrong text", '"Rolled back"', '"Failed"'],
        ["tx-rollback", "no transaction: the ghost stays", /ctx\.transaction\(cfg -> \{/, "{ DSLContext tx = ctx; Runnable unused = null; {"],
        ["updatable-record", "wrong age", "c.setAge(41);", "c.setAge(42);"],
        ["updatable-record", "age never changed", "c.setAge(41);", ""],
        ["fetch-one", "youngest", "CUSTOMER.AGE.desc()", "CUSTOMER.AGE.asc()"],
        ["fetch-one", "no sorting: the first row, not the oldest", /\n\s*\.orderBy\(CUSTOMER\.AGE\.desc\(\)\)/, ""],
        ["fetch-into", "ge 30 finds more", "CUSTOMER.AGE.gt(40)", "CUSTOMER.AGE.gt(30)"],
        ["fetch-into", "prints only the name", "System.out.println(d);", "System.out.println(d.name());"],
        ["injection", "quotes removed, still glued into the SQL text", "    return ctx.selectFrom(CUSTOMER).where(CUSTOMER.NAME.eq(name)).fetch().size();", "    return ctx.fetch(\"select * from CUSTOMER where NAME = '\" + name.replace(\"'\", \"\") + \"'\").size();"],
        ["injection", "the original code", "    return ctx.selectFrom(CUSTOMER).where(CUSTOMER.NAME.eq(name)).fetch().size();", "    return ctx.fetch(\"select * from CUSTOMER where NAME = '\" + name + \"'\").size();"],
        ["plain-sql", "age 30 is included", "AGE > ?", "AGE >= ?"],
        ["plain-sql", "the value is glued into the SQL", 'condition("AGE > ?", minAge)', 'condition("AGE > " + minAge)'],
        ["bind-vs-inline", "bind values not printed", "System.out.println(query.getBindValues());", ""],
        ["bind-vs-inline", "indexed instead of inlined", "ParamType.INLINED", "ParamType.INDEXED"],
        ["n-plus-one", "join drops customers without orders", ".leftJoin(ORDERS)", ".join(ORDERS)"],
        ["n-plus-one", "count() counts the empty row too", "count(ORDERS.ID)", "count()"],
        ["n-plus-one", "two queries, not one", /Result<Record2<String, Integer>> rows = [\s\S]*$/, 'Result<CustomerRecord> customers = ctx.selectFrom(CUSTOMER).orderBy(CUSTOMER.ID).fetch();\nResult<Record2<Integer, Integer>> counts = ctx.select(ORDERS.CUSTOMER_ID, count()).from(ORDERS).groupBy(ORDERS.CUSTOMER_ID).fetch();\nfor (CustomerRecord c : customers) {\n    int n = 0;\n    for (Record2<Integer, Integer> r : counts) { if (r.value1().equals(c.getId())) { n = r.value2(); } }\n    System.out.println(c.getName() + ": " + n);\n}\n        }\n    }\n}\n'],
    ];
    let rejected = 0;
    for (const [id, why, from, to] of WRONG) {
        const code = edit(id, from, to);
        const v = await verdict(id, code);
        if (v.passed) fail(`wrong answer was accepted (${id}: ${why})`);
        else rejected++;
    }
    // a few wrong answers whose message must name the problem
    const reasons: [string, string, string | RegExp, string, RegExp][] = [
        ["types", "compile error", "eq(30)", 'eq("30")', /no suitable method found for eq\(String\)/],
        ["having", "int vs BigDecimal", "gt(BigDecimal.valueOf(100))", "gt(100)", /no suitable method found for gt\(int\)/],
        ["insert-set", "execute forgotten", /\n\s*\.execute\(\);/, ";", /never executed/],
        ["batch", "single stores", "ctx.batchInsert(a, b, c).execute();", "a.store(); b.store(); c.store();", /batchInsert/],
        ["and-or", "hidden data", '.and(CUSTOMER.CITY.eq("Oslo").or(CUSTOMER.CITY.eq("Lyon")))', '.and(CUSTOMER.CITY.eq("Oslo")).or(CUSTOMER.CITY.eq("Lyon"))', /other data with the same tables/],
        ["injection", "glued", "    return ctx.selectFrom(CUSTOMER).where(CUSTOMER.NAME.eq(name)).fetch().size();", "    return ctx.fetch(\"select * from CUSTOMER where NAME = '\" + name.replace(\"'\", \"\") + \"'\").size();", /bind value/],
        ["fetch-one", "too many rows", /\n\s*\.orderBy\(CUSTOMER\.AGE\.desc\(\)\)\n\s*\.limit\(1\)/, "", /TooManyRowsException/],
        ["n-plus-one", "too many selects", /Result<Record2<String, Integer>> rows = [\s\S]*$/, 'Result<CustomerRecord> customers = ctx.selectFrom(CUSTOMER).orderBy(CUSTOMER.ID).fetch();\nfor (CustomerRecord c : customers) {\n    System.out.println(c.getName() + ": " + ctx.fetchCount(ORDERS, ORDERS.CUSTOMER_ID.eq(c.getId())));\n}\n        }\n    }\n}\n', /SELECT statements/],
        ["delete", "no where", /\n\s*\.where\(ORDERS\.STATUS\.eq\("cancelled"\)\)/, "", /Deleted 12 orders/],
    ];
    for (const [id, label, from, to, re] of reasons) {
        const v = await verdict(id, edit(id, from, to));
        check(!v.passed && re.test(v.message), `${id} (${label}): the message should match ${re}, it says: ${v.message.split("\n")[0].slice(0, 160)}`);
    }

    // ----- other correct answers -----
    const ALT: [string, string, string | RegExp, string][] = [
        ["connect", "select().from instead of selectFrom", "ctx.selectFrom(CUSTOMER).fetch()", "ctx.select().from(CUSTOMER).fetch()"],
        ["where", "equal() is a name for eq()", 'eq("Oslo")', 'equal("Oslo")'],
        ["paging", "offset(pageSize) is the same for page 2", ".offset((page - 1) * pageSize)", ".offset(pageSize)"],
        ["and-or", "in() instead of or", '.and(CUSTOMER.CITY.eq("Oslo").or(CUSTOMER.CITY.eq("Lyon")))', '.and(CUSTOMER.CITY.in("Oslo", "Lyon"))'],
        ["like-in", "two conditions in one where", /\.where\(CUSTOMER\.NAME\.like\("A%"\)\)\n\s*\.and\(CUSTOMER\.CITY\.in\("Bergen", "Porto"\)\)/, '.where(CUSTOMER.NAME.like("A%"), CUSTOMER.CITY.in("Bergen", "Porto"))'],
        ["null-between", "two comparisons instead of between", ".and(CUSTOMER.AGE.between(18).and(30))", ".and(CUSTOMER.AGE.ge(18)).and(CUSTOMER.AGE.le(30))"],
        ["left-join", "notExists", /\.leftJoin\(ORDERS\)[^\n]*\n[^\n]*isNull\(\)\)/, ".where(notExists(selectOne().from(ORDERS).where(ORDERS.CUSTOMER_ID.eq(CUSTOMER.ID))))"],
        ["left-join", "notIn", /\.leftJoin\(ORDERS\)[^\n]*\n[^\n]*isNull\(\)\)/, ".where(CUSTOMER.ID.notIn(select(ORDERS.CUSTOMER_ID).from(ORDERS)))"],
        ["in-subquery", "selectDistinct with a join", /ctx\.select\(CUSTOMER\.NAME\)\n(\s*)\.from\(CUSTOMER\)\n[^\n]*\n/, 'ctx.selectDistinct(CUSTOMER.NAME)\n        .from(CUSTOMER)\n        .join(ORDERS).on(CUSTOMER.ID.eq(ORDERS.CUSTOMER_ID))\n        .where(ORDERS.STATUS.eq("paid"))\n'],
        ["exists", "in(select ...)", /\.where\(exists.*\n/, ".where(CUSTOMER.ID.in(select(ORDERS.CUSTOMER_ID).from(ORDERS)))\n"],
        ["count", "fetchCount with a condition", /Integer paid = .*\n/, 'Integer paid = ctx.fetchCount(ORDERS, ORDERS.STATUS.eq("paid"));\n'],
        ["insert-values", "set(...).newRecord() builds one multi-row insert", /\.values\("Ivo Dal", "Lyon", 27\)\n\s*\.values\("Jun Mori", "Kyoto", 33\)/, '.values("Ivo Dal", "Lyon", 27).values("Jun Mori", "Kyoto", 33)'],
        ["returning", "returning() and getId()", /Integer id = ctx\.insertInto\(CUSTOMER\)([\s\S]*?)\.returningResult\(CUSTOMER\.ID\)\n\s*\.fetchOne\(CUSTOMER\.ID\);/, "Integer id = ctx.insertInto(CUSTOMER)$1.returning()\n        .fetchOne().getId();"],
        ["tx-rollback", "catching RuntimeException", "catch (DataAccessException e)", "catch (RuntimeException e)"],
        ["tx-rollback", "catching Exception", "catch (DataAccessException e)", "catch (Exception e)"],
        ["fetch-one", "fetchAny after sorting", /\.limit\(1\)\n\s*\.fetchOne\(\)/, ".fetchAny()"],
        ["injection", "plain SQL with a bind value", "    return ctx.selectFrom(CUSTOMER).where(CUSTOMER.NAME.eq(name)).fetch().size();", '    return ctx.fetch("select * from CUSTOMER where NAME = ?", name).size();'],
        ["plain-sql", "the DSL function lower() instead of the template", 'field("lower({0})", String.class, CUSTOMER.NAME)', "lower(CUSTOMER.NAME)"],
        ["n-plus-one", "grouping by the id alone is enough", "groupBy(CUSTOMER.ID, CUSTOMER.NAME)", "groupBy(CUSTOMER.ID)"],
        ["order-limit", "an offset of 0 changes nothing", ".limit(3)", ".limit(3).offset(0)"],
    ];
    let accepted = 0;
    for (const [id, why, from, to] of ALT) {
        const code = edit(id, from, to);
        const v = await verdict(id, code);
        if (!v.passed) fail(`correct answer was rejected (${id}: ${why}): ${v.message.split("\n").slice(0, 3).join(" | ")}`);
        else accepted++;
    }

    // ----- mutation guard: the checker itself must notice a changed solution -----
    const mutated = (await verdict("where", edit("where", 'eq("Oslo")', 'eq("Bergen")'))).passed;
    check(!mutated, "mutation: a changed condition must be noticed");

    // ----- summary -----
    const total = missions.length;
    if (failures > 0) {
        console.log(`\n${failures} failure${failures === 1 ? "" : "s"}`);
        process.exit(1);
    }
    console.log(
        `all good: ${total} missions in ${WORLDS.length} worlds are solvable on 2 datasets, none is solved by its starter, ${rejected + reasons.length} wrong answers rejected (${reasons.length} with the right message), ${accepted} other correct answers accepted, ` +
            `${renderCount} SQL renderings and ${resultCount} result checks match, ${readerCases} reader cases, ${checkCount} individual checks in all`,
    );
}

void CUSTOMER;
void ORDERS;
void camel;
void pascal;
void verdicts;

main().catch((e) => {
    console.log(`✗ the test crashed: ${(e as Error).stack}`);
    process.exit(1);
});
