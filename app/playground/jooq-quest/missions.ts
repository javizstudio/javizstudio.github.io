// jOOQ Quest: 34 missions in 7 worlds that teach jOOQ, the type-safe SQL library for Java (version 3.19 to 3.21 API).
//
// Checked against (the official manual, read in November 2026; jOOQ 3.21 is "Latest", pages say "Generated with jOOQ 3.21"):
//   https://www.jooq.org/doc/latest/manual/sql-building/dsl-context/                                  (DSL.using(connection, dialect), DSL.using(configuration))
//   https://www.jooq.org/doc/latest/manual/sql-building/sql-statements/select-statement/limit-clause/ (limit(n).offset(m), LIMIT .. OFFSET on SQLite)
//   https://www.jooq.org/doc/latest/manual/sql-building/sql-statements/select-statement/from-clause/join-clause/ (join(..).on(..))
//   https://www.jooq.org/doc/latest/manual/sql-building/sql-statements/select-statement/having-clause/ (groupBy, having)
//   https://www.jooq.org/doc/latest/manual/sql-building/sql-statements/select-statement/order-by-clause/ (asc(), desc())
//   https://www.jooq.org/doc/latest/manual/sql-building/sql-statements/select-statement/select-clause/select-clause-convenience/ (selectOne, selectCount)
//   https://www.jooq.org/doc/latest/manual/sql-building/sql-statements/insert-statement/insert-values/ (values(..) several times, typed InsertValuesStepN)
//   https://www.jooq.org/doc/latest/manual/sql-building/sql-statements/insert-statement/insert-set/    (set(field, value))
//   https://www.jooq.org/doc/latest/manual/sql-building/sql-statements/insert-statement/insert-returning/ (returning, returningResult; SQLite 3.38+ renders RETURNING)
//   https://www.jooq.org/doc/latest/manual/sql-building/sql-statements/delete-statement/delete-returning/
//   https://www.jooq.org/doc/latest/manual/sql-building/dsl-context/custom-settings/settings-execute-without-where/ (update or delete without where: default LOG_DEBUG, still runs)
//   https://www.jooq.org/doc/latest/manual/sql-building/column-expressions/aliased-columns/            (field.as("name"))
//   https://www.jooq.org/doc/latest/manual/sql-building/table-expressions/aliased-tables/aliased-generated-tables/ (Author a = AUTHOR.as("a"); a.ID)
//   https://www.jooq.org/doc/latest/manual/sql-building/column-expressions/aggregate-functions/count-function/ (count(), count(field))
//   https://www.jooq.org/doc/latest/manual/sql-building/conditional-expressions/boolean-operators/     (and, or, not, brackets around combined conditions)
//   https://www.jooq.org/doc/latest/manual/sql-building/conditional-expressions/in-predicate/           (in(T...), in(Select))
//   https://www.jooq.org/doc/latest/manual/sql-building/conditional-expressions/exists-predicate/       (exists(select..), selectOne())
//   https://www.jooq.org/doc/latest/manual/sql-building/bind-values/ and .../bind-values/indexed-parameters/ (getSQL(), getBindValues())
//   https://www.jooq.org/doc/latest/manual/sql-building/bind-values/sql-injection/                      (plain SQL strings can inject; the DSL cannot)
//   https://www.jooq.org/doc/latest/manual/sql-building/queryparts/plain-sql-queryparts/                (? bind placeholders and {0} QueryPart placeholders)
//   https://www.jooq.org/doc/latest/manual/sql-execution/fetching/                                       (fetch, fetchOne, fetchSingle, fetchAny, fetch(field), fetchInto)
//   https://www.jooq.org/doc/latest/manual/sql-execution/fetching/pojos/                                 (fetchInto(Class), mapping to records and POJOs)
//   https://www.jooq.org/doc/latest/manual/sql-execution/crud-with-updatablerecords/simple-crud/         (store, refresh, delete) and .../crud-store/, .../crud-refresh/
//   https://www.jooq.org/doc/latest/manual/sql-execution/crud-with-updatablerecords/batch-execution-for-crud/ (batchStore; batchInsert is its insert-only sibling)
//   https://www.jooq.org/doc/latest/manual/sql-execution/batch-execution/                               (batches: one statement, many bind sets)
//   https://www.jooq.org/doc/latest/manual/sql-execution/transaction-management/                        (transaction(configuration -> ...), nested savepoints, rollback on exception)
//   https://www.jooq.org/doc/latest/manual/sql-execution/in-memory-results/in-memory-text/              (Result.format(): the text table that println(result) shows)
//   https://www.jooq.org/doc/latest/manual/sql-building/column-expressions/multiset-value-constructor/  (MULTISET; the SQLite emulation uses json_group_array)
//   https://www.jooq.org/javadoc/latest/org.jooq/org/jooq/conf/RenderOptionalKeyword.html               (the AS keyword for aliases is a setting)
// Not confirmed on a page: whether jOOQ 3.19 renders table aliases without AS and field aliases with AS exactly like this game. The manual shows
// "FROM AUTHOR a" for tables. The AS for fields follows jOOQ's default as I know it.
//
// What this game understands (the "subset"):
//   Java: class with static main, static methods and static fields, records, local variables (var too), int long double boolean String,
//     if / else, for, for-each, while, break, continue, return, try / catch / finally, try-with-resources, throw, lambdas, casts, + - * / %,
//     comparisons, && || !, ?:, string concatenation, List / ArrayList, System.out.println / print / printf, String.format, Math.
//   jOOQ: DSL.using, select, selectFrom, selectDistinct, selectOne, selectCount, from, join, leftJoin, on, where, and, or, andNot, groupBy,
//     having, orderBy, limit, offset, fetch, fetchOne, fetchSingle, fetchAny, fetch(field), fetchInto, fetchCount, getSQL, getBindValues,
//     eq ne gt ge lt le like notLike in notIn between isNull isNotNull asc desc as plus minus times div, count countDistinct sum avg max min upper lower
//     length coalesce val inline field condition exists notExists not trueCondition, insertInto (set, values, columns, newRecord, returning,
//     returningResult), update, deleteFrom, execute, transaction, transactionResult, newRecord, store, insert, update, delete, refresh,
//     batchInsert, plain SQL (fetch(String, args), where(String), field(String), condition(String)), Record.get / into / value1..5 / getX / setX.
//   Not understood: streams, generics you declare, interfaces, inheritance, arrays, switch, MULTISET, window functions, unions, CTEs, other dialects.
//
// The lab runs on SQLite. Other databases render some SQL differently (for example limit syntax, RETURNING, quoting). The game says so in the UI.

import type { SimWorld } from "../components/sim";
import { rotateQuiz } from "../python-course/kit";
import { missionsA } from "./missions-a";
import { missionsB } from "./missions-b";
import type { Mission } from "./kit";

export type { Mission } from "./kit";

export const WORLDS: SimWorld[] = [
    { icon: "🔌", title: "Select basics", summary: "DSL.using, select, selectFrom, fetch, records, orderBy, limit and offset." },
    { icon: "🔎", title: "Filtering", summary: "where with eq, and / or, like, in, isNull, between. Typed fields and the compiler." },
    { icon: "🔗", title: "Joins", summary: "join, leftJoin, aliases, subqueries with in(select ...) and exists." },
    { icon: "📊", title: "Aggregation", summary: "count, sum, max, groupBy, having and as(...)." },
    { icon: "✏", title: "Writes", summary: "insertInto, values, update, deleteFrom, returning and batchInsert." },
    { icon: "🧬", title: "Transactions and records", summary: "ctx.transaction, rollback, UpdatableRecord store and refresh, fetchOne, fetchInto." },
    { icon: "🛡", title: "Safety and advanced", summary: "SQL injection, plain SQL, bind values vs inlined SQL, the N+1 problem, MULTISET as a concept." },
];

export const RANKS = [
    { from: 0, icon: "🐣", title: "Newbie" },
    { from: 5, icon: "🔎", title: "Query Writer" },
    { from: 10, icon: "🔗", title: "Join Master" },
    { from: 15, icon: "📊", title: "Aggregator" },
    { from: 19, icon: "✏", title: "Data Changer" },
    { from: 25, icon: "🧬", title: "Record Keeper" },
    { from: 30, icon: "🛡", title: "Injection Fighter" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "jOOQ Expert" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export const missions: Mission[] = rotateQuiz([...missionsA, ...missionsB]);
export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);
