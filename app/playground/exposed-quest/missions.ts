// Exposed Quest: 38 missions in 7 worlds that teach Kotlin Exposed (JetBrains' SQL library), version 1.x.
//
// Checked against (the docs as of November 2026, and the sources on GitHub main):
//   https://www.jetbrains.com/help/exposed/dsl-querying-data.html         (where, andWhere, orderBy, limit, offset, groupBy, aliases, count)
//   https://www.jetbrains.com/help/exposed/dsl-crud-operations.html       (insert, insertAndGetId, batchInsert, update, upsert, deleteWhere)
//   https://www.jetbrains.com/help/exposed/dsl-joining-tables.html        (join, innerJoin)
//   https://www.jetbrains.com/help/exposed/dsl-table-types.html           (Table)
//   https://www.jetbrains.com/help/exposed/working-with-tables.html       (reference, PrimaryKey, SchemaUtils.create)
//   https://www.jetbrains.com/help/exposed/dao-crud-operations.html       (new, find, findById, wrapAsExpression)
//   https://www.jetbrains.com/help/exposed/dao-relationships.html         (referencedOn, referrersOn, with, load)
//   https://www.jetbrains.com/help/exposed/transactions.html              (transaction, isolation levels, rollback)
//   https://www.jetbrains.com/help/exposed/dsl-statement-builder.html     (SQL text with ? or literal values)
//   https://github.com/JetBrains/Exposed (CHANGELOG: current release 1.6.1; Migration-Guide-1-0-0.md: org.jetbrains.exposed.v1.* packages,
//       addLogger(StdOutSqlLogger) from org.jetbrains.exposed.v1.core, select/selectAll/andWhere in org.jetbrains.exposed.v1.jdbc)
//   Sources on GitHub (main): exposed-core SQLLog.kt (StdOutSqlLogger prints "SQL: ..."), FunctionBuilder.kt (avg(), sum(), count(), max(), min()),
//       SQLExpressionBuilder.kt (eq on ExpressionWithColumnType<T>), Op.kt (AND / OR put each side in brackets), Alias.kt (alias after the expression, no AS),
//       Table.kt (JOIN ... ON), exposed-jdbc Query.kt (where twice throws, limit(count), offset(start: Long), andWhere), Queries.kt (deleteWhere, upsert, batchInsert),
//       exposed-dao References.kt (with / load).
//   https://github.com/xerial/sqlite-jdbc SQLiteConnection.setTransactionIsolation (READ_COMMITTED and REPEATABLE_READ are upgraded to SERIALIZABLE)
// The docs page "Querying data" calls the average function average(); the source says avg(). This game uses avg().
//
// What this game understands (the "subset"):
//   Tables: object X : IntIdTable("name") and object X : Table("name"); varchar, text, integer, long, double, bool, reference, optReference,
//     .nullable(), .default(v), .uniqueIndex(), override val primaryKey = PrimaryKey(...); SchemaUtils.create / drop; Database.connect.
//   DSL: transaction { } (with transactionIsolation), addLogger(StdOutSqlLogger), rollback(), selectAll(), select(columns), where { }, andWhere { }, orWhere { },
//     eq neq less lessEq greater greaterEq like notLike inList notInList isNull isNotNull between and or not inSubQuery, orderBy, limit, offset, groupBy, having,
//     withDistinct, count / sum / avg / min / max, alias (column expressions and tables), wrapAsExpression, innerJoin / leftJoin / join(onColumn, otherColumn),
//     map { it[col] }, insert, insertAndGetId, batchInsert, update, deleteWhere, upsert.
//   DAO: IntEntity / IntEntityClass, var x by Table.col, referencedOn, optionalReferencedOn, referrersOn, new { }, findById, find { }, all(), count(), delete(),
//     the entity cache, with(...) and load(...) eager loading.
//   Kotlin: val / var, if, for, try / catch / throw, lambdas, string templates, lists, pairs, ranges, ?., ?:, fun main(), simple functions.
//   Not understood: when, while, coroutines, R2DBC, composite id tables, enumerations, dates, joins on subqueries, window functions, Kotlin generics, classes other than entities.
//
// SQL text follows what Exposed prints for SQLite as far as the docs and sources show. Identifiers are not quoted (Exposed quotes only keywords and special names).

import type { SimWorld } from "../components/sim";
import { rotateQuiz } from "../python-course/kit";
import { missionsA } from "./missions-a";
import { missionsB } from "./missions-b";
import type { Mission } from "./kit";

export type { Mission } from "./kit";

export const WORLDS: SimWorld[] = [
    { icon: "🏗", title: "Tables", summary: "Table objects: IntIdTable, Table with a primaryKey, references, nullable, default, and SchemaUtils.create inside transaction { }." },
    { icon: "➕", title: "Adding rows", summary: "insert, insertAndGetId and batchInsert." },
    { icon: "🔎", title: "Reading rows", summary: "selectAll, select, where with eq, greater, like, inList, isNull, and, andWhere." },
    { icon: "✏", title: "Sort, count and change", summary: "orderBy, limit, offset, count, update, deleteWhere and upsert." },
    { icon: "🔗", title: "Joins and groups", summary: "innerJoin, join, leftJoin, groupBy with count, sum, avg, max, having, alias and subqueries." },
    { icon: "🧱", title: "The DAO", summary: "Entities: by, new, findById, referencedOn, referrersOn, the N+1 problem and eager loading with with(...)." },
    { icon: "🔒", title: "Transactions", summary: "Rollback when something fails, isolation levels, and rollback() by hand." },
];

export const RANKS = [
    { from: 0, icon: "🐣", title: "Newbie" },
    { from: 5, icon: "🧱", title: "Table Builder" },
    { from: 13, icon: "🔎", title: "Query Writer" },
    { from: 21, icon: "🔗", title: "Join Master" },
    { from: 29, icon: "🧬", title: "DAO Wizard" },
    { from: 35, icon: "🔒", title: "Transaction Guard" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Exposed Expert" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export const missions: Mission[] = rotateQuiz([...missionsA, ...missionsB]);
export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);
