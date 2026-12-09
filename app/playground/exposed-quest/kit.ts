// Exposed Quest: small helpers for writing missions: the Mission type, the code that every starter shares, and the
// probes that read the database after a program ran.

import type { SimMission } from "../components/sim";
import type { Runnable } from "./check";
import { TABLES_KT } from "./data";

export type Mission = SimMission & Runnable & { hint: string; starter: string };

/** Join Kotlin lines. Missions are written as lists of lines so that ${...} in Kotlin needs no escaping. */
export const kt = (lines: string[]) => lines.join("\n") + "\n";
const indent = (lines: string[], n: number) => lines.map((l) => (l ? " ".repeat(n) + l : l));

export const CONNECT = 'Database.connect("jdbc:sqlite:file:town?mode=memory&cache=shared", "org.sqlite.JDBC")';

/** Wildcard imports: everything the DSL needs. The first worlds use explicit imports to teach where things live. */
export const WILD = ["import org.jetbrains.exposed.v1.core.*", "import org.jetbrains.exposed.v1.jdbc.*", "import org.jetbrains.exposed.v1.jdbc.transactions.transaction", ""];

export const DAO_IMPORTS = [
    "import org.jetbrains.exposed.v1.core.StdOutSqlLogger",
    "import org.jetbrains.exposed.v1.core.dao.id.EntityID",
    "import org.jetbrains.exposed.v1.dao.IntEntity",
    "import org.jetbrains.exposed.v1.dao.IntEntityClass",
    "import org.jetbrains.exposed.v1.jdbc.Database",
    "import org.jetbrains.exposed.v1.jdbc.transactions.transaction",
    "",
];

/** A whole file: imports, optional declarations, and a main that connects, opens a transaction and runs `body` */
export function prog(body: string[], o: { imports?: string[]; pre?: string[] } = {}): string {
    return kt([...(o.imports ?? WILD), ...(o.pre ? [...o.pre, ""] : []), "fun main() {", `    ${CONNECT}`, "    transaction {", "        addLogger(StdOutSqlLogger)", ...indent(body, 8), "    }", "}"]);
}

/** A whole file whose main has no transaction around the body, for missions about transactions */
export function progRaw(body: string[], o: { imports?: string[]; pre?: string[] } = {}): string {
    return kt([...(o.imports ?? WILD), ...(o.pre ? [...o.pre, ""] : []), "fun main() {", `    ${CONNECT}`, ...indent(body, 4), "}"]);
}

export const CITY_ENTITY = ["class City(id: EntityID<Int>) : IntEntity(id) {", "    companion object : IntEntityClass<City>(Cities)", "    var name by Cities.name", "    var country by Cities.country", "}"];
export const USER_ENTITY = ["class User(id: EntityID<Int>) : IntEntity(id) {", "    companion object : IntEntityClass<User>(Users)", "    var name by Users.name", "    var age by Users.age", "    var city by City referencedOn Users.city", "}"];

/** Missions that read or change the town start with the tables already written (Tables.kt) */
export const TOWN = { start: "town" as const, prelude: TABLES_KT };
export const EMPTY = { start: "empty" as const, prelude: "" };

// ---------- probes: SQL that reads the database after the program ran ----------
export const PROBE = {
    cities: "SELECT name, country FROM cities",
    users: "SELECT id, name, age, city_id, email FROM users",
    orders: "SELECT id, user_id, item, amount, status FROM orders",
    columns: (t: string) => `SELECT name, type, "notnull", dflt_value, pk FROM pragma_table_info('${t}')`,
    foreignKeys: (t: string) => `SELECT "table", "from", "to", on_delete FROM pragma_foreign_key_list('${t}')`,
    indexes: (t: string) => `SELECT name, "unique" FROM pragma_index_list('${t}')`,
    tables: "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
};
