// Exposed Quest: the practice database. "main" is the small town the player sees, "hidden" has the same tables with
// other rows. Every answer is checked on both, so code that types the answer in by hand does not pass.
// The tables are also written as Kotlin (TABLES_KT): that file is part of the player's project from World 2 on.

export type Dataset = "main" | "hidden";
export type Start = "empty" | "town";

/** Tables.kt: what the Exposed table objects of the town look like. */
export const TABLES_KT = `import org.jetbrains.exposed.v1.core.dao.id.IntIdTable

object Cities : IntIdTable("cities") {
    val name = varchar("name", 50)
    val country = varchar("country", 50)
}

object Users : IntIdTable("users") {
    val name = varchar("name", 50)
    val age = integer("age")
    val city = reference("city_id", Cities)
    val email = varchar("email", 100).nullable()
}

object Orders : IntIdTable("orders") {
    val user = reference("user_id", Users)
    val item = varchar("item", 50)
    val amount = double("amount")
    val status = varchar("status", 20)
}
`;

/** The CREATE TABLE statements Exposed writes for those objects on SQLite (checked against the engine in the tests) */
export const TOWN_DDL = [
    "CREATE TABLE IF NOT EXISTS cities (id INTEGER PRIMARY KEY AUTOINCREMENT, name VARCHAR(50) NOT NULL, country VARCHAR(50) NOT NULL)",
    "CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, name VARCHAR(50) NOT NULL, age INT NOT NULL, city_id INT NOT NULL, email VARCHAR(100) NULL, CONSTRAINT fk_users_city_id__id FOREIGN KEY (city_id) REFERENCES cities(id) ON DELETE RESTRICT ON UPDATE RESTRICT)",
    "CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INT NOT NULL, item VARCHAR(50) NOT NULL, amount DOUBLE PRECISION NOT NULL, status VARCHAR(20) NOT NULL, CONSTRAINT fk_orders_user_id__id FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE RESTRICT)",
];

type Row = (string | number | null)[];
const q = (v: string | number | null) => (v === null ? "NULL" : typeof v === "number" ? String(v) : `'${v.replace(/'/g, "''")}'`);
const insert = (table: string, rows: Row[]) => `INSERT INTO ${table} VALUES ${rows.map((r) => `(${r.map(q).join(", ")})`).join(", ")}`;

export const MAIN = {
    cities: [[1, "Oslo", "NO"], [2, "Bergen", "NO"], [3, "Lyon", "FR"], [4, "Porto", "PT"], [5, "Kyoto", "JP"]],
    users: [
        [1, "Ada Lim", 34, 1, "ada@mail.com"], [2, "Ben Tan", 28, 1, "ben@mail.com"], [3, "Chloe Ng", 19, 2, null], [4, "Dev Kumar", 45, 3, "dev@mail.com"], [5, "Emma Wong", 23, 2, null],
        [6, "Farid Aziz", 30, 3, "farid@mail.com"], [7, "Grace Lee", 52, 1, "grace@mail.com"], [8, "Hiro Sato", 17, 4, null], [9, "Aisha Rahman", 38, 4, "aisha@mail.com"], [10, "Anna Berg", 26, 2, "anna@mail.com"],
    ],
    orders: [
        [1, 1, "Keyboard", 49.5, "paid"], [2, 1, "Mouse", 19.0, "paid"], [3, 2, "Monitor", 199.0, "shipped"], [4, 2, "Cable", 5.5, "cancelled"], [5, 4, "Laptop", 899.0, "paid"], [6, 4, "Mouse", 19.0, "shipped"],
        [7, 4, "Cable", 5.5, "paid"], [8, 6, "Keyboard", 49.5, "cancelled"], [9, 7, "Monitor", 199.0, "paid"], [10, 9, "Cable", 5.5, "paid"], [11, 9, "Mouse", 19.0, "cancelled"], [12, 1, "Cable", 5.5, "shipped"],
    ],
};

export const HIDDEN = {
    cities: [[1, "Rome", "IT"], [2, "Lima", "PE"], [3, "Nairobi", "KE"], [4, "Hanoi", "VN"], [5, "Quito", "EC"], [6, "Oslo", "NO"]],
    users: [
        [1, "Maria Rossi", 41, 1, "maria@mail.com"], [2, "Luca Bianchi", 22, 1, null], [3, "Sofia Quispe", 36, 2, "sofia@mail.com"], [4, "Juma Otieno", 29, 3, null], [5, "Linh Tran", 18, 4, "linh@mail.com"],
        [6, "Ana Torres", 57, 2, "ana@mail.com"], [7, "Peter Njoroge", 30, 3, "peter@mail.com"], [8, "Mai Pham", 24, 4, null], [9, "Marco Verdi", 61, 1, "marco@mail.com"], [10, "Ali Hassan", 15, 5, null],
        [11, "Aino Virtanen", 44, 5, "aino@mail.com"], [12, "Ayo Bello", 27, 3, "ayo@mail.com"],
    ],
    orders: [
        [1, 1, "Laptop", 1200.0, "paid"], [2, 1, "Mouse", 25.0, "shipped"], [3, 3, "Keyboard", 60.0, "paid"], [4, 3, "Cable", 8.0, "cancelled"], [5, 3, "Monitor", 240.0, "paid"], [6, 6, "Mouse", 25.0, "paid"],
        [7, 7, "Cable", 8.0, "shipped"], [8, 7, "Keyboard", 60.0, "cancelled"], [9, 9, "Laptop", 1200.0, "paid"], [10, 9, "Cable", 8.0, "paid"], [11, 11, "Monitor", 240.0, "shipped"], [12, 12, "Mouse", 25.0, "paid"], [13, 12, "Cable", 8.0, "paid"],
    ],
};

/** The SQL that builds a starting database: nothing, or the town with its rows. */
export function seedSql(start: Start, dataset: Dataset): string {
    if (start === "empty") return "";
    const d = dataset === "main" ? MAIN : HIDDEN;
    return [...TOWN_DDL, insert("cities", d.cities), insert("users", d.users), insert("orders", d.orders)].join(";\n") + ";";
}

/** What the Tables tab shows */
export const TABLE_INFO: { name: string; about: string; columns: [string, string][] }[] = [
    { name: "cities", about: "Cities where people live", columns: [["id", "number, the key"], ["name", "text"], ["country", "text"]] },
    { name: "users", about: "People", columns: [["id", "number, the key"], ["name", "text"], ["age", "number"], ["city_id", "→ cities.id"], ["email", "text, may be NULL"]] },
    { name: "orders", about: "What people bought", columns: [["id", "number, the key"], ["user_id", "→ users.id"], ["item", "text"], ["amount", "decimal number"], ["status", "paid, shipped or cancelled"]] },
];
