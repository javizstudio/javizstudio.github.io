// Exposed Quest test cases: plausible WRONG answers that the game must reject, and other CORRECT answers it must accept.
// Each case is either a change to the mission's solution (from -> to) or a whole program (code).
import { DAO_IMPORTS, CITY_ENTITY, USER_ENTITY, prog } from "./kit";

export type Case = { id: string; why: string; from?: string; to?: string; code?: string; says?: string };

/** replace `from` with `to` in the solution (spaces and line breaks in `from` match any whitespace), and fail loudly if `from` is not there */
export function sub(code: string, from: string, to: string): string {
    const pattern = from.trim().split(/\s+/).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
    const re = new RegExp(pattern);
    if (!re.test(code)) throw new Error(`"${from.trim()}" is not in the solution`);
    return code.replace(re, () => to.trim());
}

const USERS_BODY = (decl: string[]) => ['import org.jetbrains.exposed.v1.core.StdOutSqlLogger', 'import org.jetbrains.exposed.v1.core.dao.id.IntIdTable', 'import org.jetbrains.exposed.v1.jdbc.Database', 'import org.jetbrains.exposed.v1.jdbc.SchemaUtils', 'import org.jetbrains.exposed.v1.jdbc.transactions.transaction', "", ...decl, "", "fun main() {", '    Database.connect("jdbc:sqlite:file:town?mode=memory&cache=shared", "org.sqlite.JDBC")', "    transaction {", "        addLogger(StdOutSqlLogger)", "        SchemaUtils.create(Users)", "    }", "}", ""].join("\n");

export const wrongAnswers: Case[] = [
    // tables
    { id: "transaction", why: "create is still outside a transaction", from: "transaction {\n        addLogger(StdOutSqlLogger)\n        SchemaUtils.create(Cities)\n    }", to: "SchemaUtils.create(Cities)", says: "No transaction in context" },
    { id: "transaction", why: "the transaction creates nothing", from: "SchemaUtils.create(Cities)", to: "" },
    { id: "first-table", why: "varchar is too long", from: 'varchar("name", 50)', to: 'varchar("name", 100)' },
    { id: "first-table", why: "age is text", from: 'integer("age")', to: 'varchar("age", 3)' },
    { id: "first-table", why: "wrong SQL table name", from: 'IntIdTable("users")', to: 'IntIdTable("user")' },
    { id: "first-table", why: "a plain Table has no id column", code: USERS_BODY(['object Users : Table("users") {', '    val name = varchar("name", 50)', '    val age = integer("age")', "}"]).replace("import org.jetbrains.exposed.v1.core.dao.id.IntIdTable", "import org.jetbrains.exposed.v1.core.Table") },
    { id: "reference", why: "a plain integer is not a foreign key", from: 'reference("city_id", Cities)', to: 'integer("city_id")' },
    { id: "reference", why: "the column has the wrong name", from: 'reference("city_id", Cities)', to: 'reference("city", Cities)' },
    { id: "plain-table", why: "no primary key", from: "    override val primaryKey = PrimaryKey(user, tag)\n", to: "" },
    { id: "plain-table", why: "the key is only the user", from: "PrimaryKey(user, tag)", to: "PrimaryKey(user)" },
    { id: "nullable-default", why: "email is not unique", from: ".nullable().uniqueIndex()", to: ".nullable()" },
    { id: "nullable-default", why: "wrong default", from: ".default(18)", to: ".default(21)" },
    // adding rows
    { id: "insert", why: "country is missing (NOT NULL)", from: '    it[country] = "ES"\n', to: "", says: "NOT NULL" },
    { id: "insert", why: "wrong country", from: '"ES"', to: '"ESP"' },
    { id: "insert", why: "a number for the name", from: 'it[name] = "Madrid"', to: "it[name] = 5", says: "Type mismatch" },
    { id: "insert-get-id", why: "insert returns a statement, not the id", from: "Users.insertAndGetId {", to: "Users.insert {" },
    { id: "insert-get-id", why: "wrong age", from: "it[age] = 29", to: "it[age] = 30" },
    { id: "batch-insert", why: "it does not exist in batchInsert", from: "this[Cities.name] = c.first", to: "it[Cities.name] = c.first", says: "Unresolved reference" },
    { id: "batch-insert", why: "only two of the three cities", from: "Cities.batchInsert(newCities)", to: "Cities.batchInsert(newCities.take(2))" },
    // reading
    { id: "select-all", why: "reads the cities", from: "Users.selectAll().map { it[Users.name] }", to: "Cities.selectAll().map { it[Cities.name] }" },
    { id: "select-all", why: "prints the ages", from: "it[Users.name]", to: "it[Users.age]" },
    { id: "select-columns", why: "the old slice API", from: "Users.select(Users.name, Users.age)", to: "Users.slice(Users.name, Users.age).selectAll()", says: "Unresolved reference 'slice'" },
    { id: "select-columns", why: "reads a column it did not select", from: "it[Users.name] to it[Users.age]", to: "it[Users.name] to it[Users.email]", says: "not in record set" },
    { id: "where-compare", why: "Kotlin > on a column", from: "Users.age greater 30", to: "Users.age > 30" },
    { id: "where-compare", why: "greaterEq includes age 30", from: "greater 30", to: "greaterEq 30" },
    { id: "where-compare", why: "the old select { } API", from: "Users.selectAll().where { Users.age greater 30 }", to: "Users.select { Users.age greater 30 }", says: "select { ... } was removed" },
    { id: "where-compare", why: "a string for an Int column", from: "greater 30", to: 'greater "30"', says: "Type mismatch" },
    { id: "where-compare", why: "eq instead of greater", from: "greater 30", to: "eq 30" },
    { id: "where-and", why: "or instead of and", from: ") and (", to: ") or (" },
    { id: "where-and", why: "no brackets", from: "(Users.city eq 1) and (Users.age greaterEq 30)", to: "Users.city eq 1 and Users.age greaterEq 30" },
    { id: "and-where", why: "where twice instead of andWhere", from: "query.andWhere { Users.city eq c }", to: "query.where { Users.city eq c }", says: "specified twice" },
    { id: "and-where", why: "only the age filter", from: "cityId?.let { c -> query.andWhere { Users.city eq c } }", to: "" },
    { id: "like", why: "ends with A", from: '"A%"', to: '"%A"' },
    { id: "like", why: "eq with a pattern", from: 'Users.name like "A%"', to: 'Users.name eq "A%"' },
    { id: "in-list", why: "city 4 is missing", from: "listOf(1, 3, 4)", to: "listOf(1, 3)" },
    { id: "in-list", why: "notInList", from: "inList", to: "notInList" },
    { id: "is-null", why: "isNotNull", from: "isNull()", to: "isNotNull()" },
    // sort, count, change
    { id: "order-limit", why: "ascending", from: "SortOrder.DESC", to: "SortOrder.ASC" },
    { id: "order-limit", why: "limit with two numbers (old API)", from: ".limit(3)\n    .offset(3)", to: ".limit(3, 3)", says: "Too many arguments" },
    { id: "order-limit", why: "page 1, no offset", from: "    .offset(3)\n", to: "" },
    { id: "count", why: "age greater than 18 (an 18 year old exists in the hidden data)", from: "greaterEq 18", to: "greater 18" },
    { id: "count", why: "counts in Kotlin, not in the database", from: "Users.selectAll().where { Users.age greaterEq 18 }.count()", to: "Users.selectAll().where { Users.age greaterEq 18 }.toList().size" },
    { id: "update", why: "no condition: everybody", from: "Users.update({ Users.city eq 1 }) {", to: "Users.update {" },
    { id: "update", why: "age is set to 1 instead of added", from: "age + 1", to: "1" },
    { id: "update", why: "the wrong city", from: "Users.city eq 1", to: "Users.city eq 2" },
    { id: "delete", why: "deletes the paid orders", from: '"cancelled"', to: '"paid"' },
    { id: "delete", why: "deletes everything but cancelled", from: "Orders.status eq", to: "Orders.status neq" },
    { id: "upsert", why: "the first one is still an insert, and user 1 exists", from: "Users.upsert {\n    it[Users.id] = 1", to: "Users.insert {\n    it[Users.id] = 1", says: "UNIQUE constraint failed" },
    { id: "upsert", why: "user 1 gets the wrong age", from: "it[age] = 35", to: "it[age] = 36" },
    // joins and groups
    { id: "inner-join", why: "joins Orders instead of Cities", from: "(Users innerJoin Cities)", to: "(Users innerJoin Orders)", says: "" },
    { id: "inner-join", why: "joins two tables without a foreign key", from: "(Users innerJoin Cities)", to: "(Cities innerJoin Orders)", says: "no matching primary key/foreign key pair" },
    { id: "join-explicit", why: "joins on the wrong columns", from: "otherColumn = Orders.user", to: "otherColumn = Orders.id" },
    { id: "join-explicit", why: "all orders, not only the paid ones", from: '    .where { Orders.status eq "paid" }\n', to: "" },
    { id: "left-join", why: "still an inner join", from: "(Cities leftJoin Users)", to: "(Cities innerJoin Users)" },
    { id: "left-join", why: "isNotNull finds the cities WITH users", from: "isNull()", to: "isNotNull()" },
    { id: "group-count", why: "groups by user id", from: ".groupBy(Cities.name)", to: ".groupBy(Users.id)" },
    { id: "group-count", why: "forgot groupBy", from: "    .groupBy(Cities.name)\n", to: "" },
    { id: "sum-alias", why: "no alias", from: '.sum().alias("total")', to: ".sum()" },
    { id: "sum-alias", why: "shipped orders instead of paid", from: '"paid"', to: '"shipped"' },
    { id: "sum-alias", why: "avg instead of sum", from: ".sum()", to: ".avg()" },
    { id: "having", why: "an aggregate in where", from: '.where { Orders.status eq "paid" }\n    .groupBy(Orders.user)\n    .having { Orders.id.count() greater 1 }', to: '.where { Orders.id.count() greater 1 }\n    .groupBy(Orders.user)', says: "misuse of aggregate" },
    { id: "having", why: "greater 0 keeps everybody", from: "greater 1", to: "greater 0" },
    { id: "max-avg", why: "only the max", from: ", Orders.amount.avg())", to: ")", says: "" },
    { id: "subquery", why: "all orders, not only paid", from: '.where { Orders.status eq "paid" }', to: "" },
    { id: "subquery", why: "a subquery with two columns", from: "Orders.select(Orders.user)", to: "Orders.selectAll()", says: "exactly one column" },
    // DAO
    { id: "dao-entity", why: "no companion object", from: "    companion object : IntEntityClass<User>(Users)\n", to: "", says: "companion object" },
    { id: "dao-entity", why: "the companion points at the wrong table", from: "IntEntityClass<User>(Users)", to: "IntEntityClass<User>(Cities)", says: "reads columns of Cities" },
    { id: "dao-entity", why: "the property reads a column of another table", from: "var age by Users.age", to: "var age by Cities.country", says: "reads columns of Users" },
    { id: "dao-new", why: "the city is not set", from: "    city = home\n", to: "", says: "NOT NULL" },
    { id: "dao-new", why: "no birthday", from: "zoe.age = 30", to: "" },
    { id: "dao-referenced-on", why: "referencedOn on a column that is not a reference", from: "City referencedOn Users.city", to: "City referencedOn Users.name", code: prog(['User.all().forEach { println("${it.name} lives in ${it.city.name}") }'], { imports: DAO_IMPORTS, pre: [...CITY_ENTITY, "", ...USER_ENTITY.map((l) => l.replace("City referencedOn Users.city", "City referencedOn Users.name"))] }), says: "reference column" },
    { id: "dao-referrers-on", why: "referencedOn where referrersOn is needed", code: prog(["City.all().forEach { c ->", '    println("${c.name}: ${c.users.map { u -> u.name }}")', "}"], { imports: DAO_IMPORTS, pre: [...CITY_ENTITY.slice(0, -1), "    val users by City referencedOn Users.city", "}", "", "class User(id: EntityID<Int>) : IntEntity(id) {", "    companion object : IntEntityClass<User>(Users)", "    var name by Users.name", "}"] }) },
    { id: "n-plus-one", why: "with() without its import", from: "import org.jetbrains.exposed.v1.dao.with\n", to: "", says: "import org.jetbrains.exposed.v1.dao.with" },
    { id: "n-plus-one", why: "with() on a property that is not a reference", from: "with(City::users)", to: "with(City::name)", says: "is not a reference" },
    { id: "n-plus-one-ref", why: "with() on a normal column", from: "with(User::city)", to: "with(User::name)", says: "is not a reference" },
    // transactions
    { id: "rollback-exception", why: "the error is gone, both saved", from: '        error("Payment failed")\n', to: "" },
    { id: "rollback-exception", why: "still two separate transactions", from: 'Cities.insert { it[name] = "Atlantis"; it[country] = "??" } Cities.insert { it[name] = "Lemuria"; it[country] = "??" }', to: 'Cities.insert { it[name] = "Atlantis"; it[country] = "??" }\n    }\n    transaction {\n        Cities.insert { it[name] = "Lemuria"; it[country] = "??" }' },
    { id: "isolation", why: "READ_UNCOMMITTED is not SERIALIZABLE", from: "TRANSACTION_SERIALIZABLE", to: "TRANSACTION_READ_UNCOMMITTED" },
    { id: "isolation", why: "the Connection import is missing", from: "import java.sql.Connection\n", to: "", says: "Unresolved reference 'Connection'" },
    { id: "rollback-call", why: "commit() keeps the row", from: "rollback()", to: "commit()" },
    // imports and old packages
    { id: "where-compare", why: "the old package names", from: "import org.jetbrains.exposed.v1.core.*", to: "import org.jetbrains.exposed.sql.*", says: "org.jetbrains.exposed.v1" },
];

export const alternatives: Case[] = [
    { id: "select-columns", why: "select with a list of columns", from: "Users.select(Users.name, Users.age)", to: "Users.select(listOf(Users.name, Users.age))" },
    { id: "like", why: "lower case pattern: SQLite LIKE ignores case for plain letters", from: '"A%"', to: '"a%"' },
    { id: "is-null", why: "eq null is the same as isNull()", from: "Users.email.isNull()", to: "Users.email eq null" },
    { id: "join-explicit", why: "the two columns of the ON are swapped", from: "onColumn = Users.id, otherColumn = Orders.user", to: "onColumn = Orders.user, otherColumn = Users.id" },
    { id: "join-explicit", why: "a left join gives the same rows when the where drops the NULL side", from: "JoinType.INNER", to: "JoinType.LEFT" },
    { id: "where-compare", why: "not(lessEq) means greater", from: "Users.age greater 30", to: "not(Users.age lessEq 30)" },
    { id: "and-where", why: "both filters in one where with and", from: "val query = Users.selectAll()\nminAge?.let { a -> query.andWhere { Users.age greaterEq a } }\ncityId?.let { c -> query.andWhere { Users.city eq c } }", to: "val query = Users.selectAll().where { (Users.age greaterEq 30) and (Users.city eq 1) }" },
    { id: "n-plus-one", why: "toList() first, then with() on the list", from: "City.all().with(City::users)", to: "City.all().toList().with(City::users)" },
    { id: "count", why: "greater 17 is the same as at least 18", from: "greaterEq 18", to: "greater 17" },
    { id: "order-limit", why: "orderBy(column, order) instead of column to order", from: "Users.age to SortOrder.DESC", to: "Users.age, SortOrder.DESC" },
    { id: "update", why: "the column with its table name", from: "it[age] = age + 1", to: "it[Users.age] = Users.age + 1" },
    { id: "delete", why: "a bare column name inside deleteWhere", from: 'Orders.status eq "cancelled"', to: 'status eq "cancelled"' },
    { id: "where-and", why: "the same conditions in the other order", from: "(Users.city eq 1) and (Users.age greaterEq 30)", to: "(Users.age greaterEq 30) and (Users.city eq 1)" },
];
