// Plays every SQL Quest mission with real SQLite (Node's built-in one): the solution must pass on both datasets, an
// empty answer must not, and plausible wrong answers must be turned away, including answers copied from the shop data.
// Run with: npm run test:sql
import { checkMission, compareTables, splitStatements, type Table } from "./check";
import { SEEDS } from "./data";
import { WORLDS, missions } from "./missions";
import { nodeRunner } from "./node-runner";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    console.log(`✗ ${msg}`);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};

async function main() {
    // ---------- the statement splitter and the comparison ----------
    eq("split", splitStatements("SELECT 1; SELECT 'a;b'; -- x;y\nSELECT \"c;\" /* ; */; "), ["SELECT 1", "SELECT 'a;b'", 'SELECT "c;"']);
    eq("split a trigger", splitStatements("CREATE TRIGGER t AFTER INSERT ON a BEGIN UPDATE b SET x = 1; END; SELECT 2").length, 2);
    eq("split quotes with doubled quotes", splitStatements("SELECT 'it''s; fine'; SELECT 2").length, 2);
    const T = (rows: Table["rows"], columns = ["a", "b"]): Table => ({ columns, rows });
    eq("same rows any order", compareTables(T([[1, "x"], [2, "y"]]), T([[2, "y"], [1, "x"]])), null);
    eq("order matters when asked", /order/.test(compareTables(T([[1, "x"], [2, "y"]]), T([[2, "y"], [1, "x"]]), { ordered: true }) ?? ""), true);
    eq("float noise is ignored", compareTables(T([[0.1 + 0.2, "x"]]), T([[0.3, "x"]])), null);
    eq("duplicates count", compareTables(T([[1, "x"]]), T([[1, "x"], [1, "x"]])) !== null, true);
    eq("column names checked when asked", /called/.test(compareTables(T([[1, 2]], ["x", "y"]), T([[1, 2]], ["a", "y"]), { names: true }) ?? ""), true);
    eq("column count", /column/.test(compareTables(T([[1]], ["a"]), T([[1, 2]])) ?? ""), true);

    // ---------- the data ----------
    const counts = await nodeRunner("main", undefined, ["SELECT (SELECT COUNT(*) FROM customers), (SELECT COUNT(*) FROM products), (SELECT COUNT(*) FROM orders), (SELECT COUNT(*) FROM order_items), (SELECT COUNT(*) FROM employees), (SELECT COUNT(*) FROM events)"]);
    eq("main data sizes", counts[0].tables[0].rows[0], [10, 14, 17, 31, 8, 50000]);
    const hc = await nodeRunner("hidden", undefined, ["SELECT (SELECT COUNT(*) FROM customers), (SELECT COUNT(*) FROM orders), (SELECT COUNT(*) FROM events), (SELECT COUNT(*) FROM order_items WHERE order_id NOT IN (SELECT id FROM orders)), (SELECT COUNT(*) FROM customers WHERE id NOT IN (SELECT customer_id FROM orders)), (SELECT COUNT(*) FROM products WHERE id NOT IN (SELECT product_id FROM order_items)), (SELECT COUNT(*) FROM customers WHERE email IS NULL), (SELECT COUNT(*) FROM customers WHERE name LIKE 'A%'), (SELECT COUNT(*) FROM orders WHERE status = 'cancelled')"]);
    const [hcust, hord, hev, orphans, idle, unsold, noEmail, aNames, cancelled] = hc[0].tables[0].rows[0] as number[];
    eq("hidden data is complete and consistent", [hcust, hord, hev, orphans], [12, 20, 50000, 0]);
    eq("hidden data has the cases the missions need", [idle >= 2, unsold >= 2, noEmail >= 2, aNames >= 2, cancelled >= 2], [true, true, true, true, true]);
    eq("the seeds differ", SEEDS.main === SEEDS.hidden, false);

    // ---------- every mission ----------
    eq("ids are unique", new Set(missions.map((m) => m.id)).size, missions.length);
    for (let w = 0; w < WORLDS.length; w++) if (missions.filter((m) => m.world === w).length < 4) fail(`world ${w} has fewer than 4 missions`);
    const answers = new Set<number>();
    for (const [i, m] of missions.entries()) {
        const label = `mission ${i + 1} ${m.id}`;
        if (m.quiz.options.length !== 3 || new Set(m.quiz.options).size !== 3) fail(`${label}: bad quiz`);
        answers.add(m.quiz.answer);
        if (!m.story || !m.goal || !m.hint || !m.learned) fail(`${label}: missing text`);
        const ok = await checkMission(m, m.solution, nodeRunner);
        if (!ok.passed) fail(`${label}: the solution fails: ${ok.message}`);
        const empty = await checkMission(m, m.starter, nodeRunner);
        if (empty.passed) fail(`${label}: the starter passes`);
        // the answer must depend on the data: on the hidden shop it must be different, so typing it in by hand fails
        if (m.check.kind === "result") {
            const [a] = await nodeRunner("main", m.setup, [m.solution]);
            const [b] = await nodeRunner("hidden", m.setup, [m.solution]);
            const ta = a.tables.at(-1)!;
            if (!ta.rows.length) fail(`${label}: the answer is empty on the shop data`);
            if (!compareTables(ta, b.tables.at(-1)!)) fail(`${label}: the answer is the same on both datasets, so a typed-in answer would pass`);
            // typed in by hand: SELECT the expected values as literals
            const literal = ta.rows.map((r) => `SELECT ${r.map((v, k) => `${v === null ? "NULL" : typeof v === "number" ? v : `'${String(v).replace(/'/g, "''")}'`} AS "${ta.columns[k]}"`).join(", ")}`).join(" UNION ALL ");
            if (ta.rows.length && ta.rows.length < 60 && (await checkMission(m, literal + ";", nodeRunner)).passed) fail(`${label}: typing the answer in by hand passes`);
        }
    }
    if (answers.size !== 3) fail("quiz answers are not spread over the three positions");

    // ---------- plausible wrong answers ----------
    const wrong: [id: string, why: string, sql: string][] = [
        ["select-columns", "columns in the wrong order", "SELECT price, name FROM products;"],
        ["alias", "no aliases", "SELECT name, city FROM customers;"],
        ["distinct", "GROUP BY instead of DISTINCT", "SELECT city FROM customers GROUP BY city;"],
        ["distinct", "duplicates left in", "SELECT city FROM customers;"],
        ["where-equal", "double quotes make a column name, not text", 'SELECT name, price FROM products WHERE category = "books";'],
        ["where-compare", "<= instead of <", "SELECT name, price FROM products WHERE price <= 20;"],
        ["and-or", "no brackets", "SELECT name, category, price FROM products WHERE category = 'Books' OR category = 'Games' AND price < 20;"],
        ["in-between", "forgot the status", "SELECT id, ordered_at, status FROM orders WHERE ordered_at BETWEEN '2024-02-01' AND '2024-03-31';"],
        ["in-between", "end of March left out", "SELECT id, ordered_at, status FROM orders WHERE ordered_at > '2024-02-01' AND ordered_at < '2024-03-31' AND status IN ('paid', 'shipped');"],
        ["like", "contains A anywhere", "SELECT name FROM customers WHERE name LIKE '%A%';"],
        ["is-null", "= NULL", "SELECT name FROM customers WHERE email = NULL;"],
        ["is-null", "empty text instead of NULL", "SELECT name FROM customers WHERE email = '';"],
        ["order-by", "ascending", "SELECT name, price FROM products ORDER BY price;"],
        ["order-by", "no ORDER BY", "SELECT name, price FROM products;"],
        ["limit", "cheapest three", "SELECT name, price FROM products ORDER BY price LIMIT 3;"],
        ["multi-sort", "only by city", "SELECT name, city FROM customers ORDER BY city;"],
        ["multi-sort", "name first", "SELECT name, city FROM customers ORDER BY name, city;"],
        ["computed", "qty + unit_price", "SELECT order_id, product_id, qty + unit_price AS line_total FROM order_items;"],
        ["case", "wrong order of WHENs", "SELECT name, CASE WHEN price < 50 THEN 'mid' WHEN price < 10 THEN 'cheap' ELSE 'premium' END AS price_band FROM products;"],
        ["count", "COUNT(email) skips NULLs", "SELECT COUNT(email) AS customers FROM customers;"],
        ["average", "not rounded", "SELECT AVG(price) AS avg_price FROM products;"],
        ["having", "WHERE on the rows instead of HAVING", "SELECT category, COUNT(*) AS products FROM products WHERE price > 3 GROUP BY category;"],
        ["having", ">= 3", "SELECT category, COUNT(*) AS products FROM products GROUP BY category HAVING COUNT(*) >= 3;"],
        ["order-totals", "SUM(qty) only", "SELECT order_id, SUM(qty) AS total FROM order_items GROUP BY order_id;"],
        ["per-month", "cancelled counted", "SELECT strftime('%Y-%m', ordered_at) AS month, COUNT(*) AS orders FROM orders GROUP BY month ORDER BY month;"],
        ["count-distinct", "COUNT without DISTINCT", "SELECT strftime('%Y-%m', ordered_at) AS month, COUNT(customer_id) AS buyers FROM orders GROUP BY month ORDER BY month;"],
        ["inner-join", "joined on the wrong column", "SELECT o.id, c.name, o.ordered_at FROM orders o JOIN customers c ON c.id = o.id;"],
        ["three-joins", "product joined by order id", "SELECT c.name AS customer, p.name AS product, oi.qty FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN customers c ON c.id = o.customer_id JOIN products p ON p.id = oi.order_id;"],
        ["left-join", "inner join", "SELECT c.name FROM customers c JOIN orders o ON o.customer_id = c.id WHERE o.id IS NULL;"],
        ["left-join", "the customers who did order", "SELECT DISTINCT c.name FROM customers c JOIN orders o ON o.customer_id = c.id;"],
        ["zero-counts", "COUNT(*) gives 1 for no orders", "SELECT c.name, COUNT(*) AS orders FROM customers c LEFT JOIN orders o ON o.customer_id = c.id GROUP BY c.id;"],
        ["zero-counts", "inner join loses the zeros", "SELECT c.name, COUNT(o.id) AS orders FROM customers c JOIN orders o ON o.customer_id = c.id GROUP BY c.id;"],
        ["spent", "cancelled orders counted", "SELECT c.name, SUM(oi.qty * oi.unit_price) AS spent FROM customers c JOIN orders o ON o.customer_id = c.id JOIN order_items oi ON oi.order_id = o.id GROUP BY c.id ORDER BY spent DESC, c.name;"],
        ["spent", "not sorted", "SELECT c.name, SUM(oi.qty * oi.unit_price) AS spent FROM customers c JOIN orders o ON o.customer_id = c.id JOIN order_items oi ON oi.order_id = o.id WHERE o.status <> 'cancelled' GROUP BY c.id;"],
        ["self-join", "inner join loses the boss", "SELECT e.name AS employee, m.name AS manager FROM employees e JOIN employees m ON m.id = e.manager_id;"],
        ["self-join", "joined the wrong way round", "SELECT e.name AS employee, m.name AS manager FROM employees e LEFT JOIN employees m ON e.id = m.manager_id;"],
        ["in-subquery", "a join gives duplicates", "SELECT c.name FROM customers c JOIN orders o ON o.customer_id = c.id JOIN order_items oi ON oi.order_id = o.id JOIN products p ON p.id = oi.product_id WHERE p.category = 'Books';"],
        ["not-exists", "NOT IN instead of NOT EXISTS", "SELECT name FROM products WHERE id NOT IN (SELECT product_id FROM order_items);"],
        ["not-exists", "EXISTS instead of NOT EXISTS", "SELECT name FROM products p WHERE EXISTS (SELECT 1 FROM order_items oi WHERE oi.product_id = p.id);"],
        ["scalar-subquery", "above the maximum", "SELECT name, price FROM products WHERE price > (SELECT MAX(price) FROM products) - 50;"],
        ["cte", "no CTE", "SELECT c.name, ROUND(SUM(oi.qty * oi.unit_price), 2) AS total FROM customers c JOIN orders o ON o.customer_id = c.id JOIN order_items oi ON oi.order_id = o.id WHERE o.status <> 'cancelled' GROUP BY c.id HAVING SUM(oi.qty * oi.unit_price) > 100;"],
        ["recursive", "only one level", "SELECT name, CASE WHEN manager_id IS NULL THEN 1 ELSE 2 END AS level FROM employees;"],
        ["row-number", "ascending positions", "SELECT name, price, ROW_NUMBER() OVER (ORDER BY price) AS position FROM products;"],
        ["partition", "no PARTITION BY", "SELECT category, name, price, RANK() OVER (ORDER BY price DESC) AS rank_in_category FROM products;"],
        ["top-per-group", "the cheapest in each category", "WITH r AS (SELECT category, name, price, ROW_NUMBER() OVER (PARTITION BY category ORDER BY price) AS rn FROM products) SELECT category, name, price FROM r WHERE rn = 1;"],
        ["running-total", "one total per customer, not running", "WITH t AS (SELECT o.customer_id, o.ordered_at, SUM(oi.qty * oi.unit_price) AS total FROM orders o JOIN order_items oi ON oi.order_id = o.id GROUP BY o.id) SELECT customer_id, ordered_at, total, SUM(total) OVER (PARTITION BY customer_id) AS running_total FROM t;"],
        ["running-total", "no PARTITION BY", "WITH t AS (SELECT o.customer_id, o.ordered_at, SUM(oi.qty * oi.unit_price) AS total FROM orders o JOIN order_items oi ON oi.order_id = o.id GROUP BY o.id) SELECT customer_id, ordered_at, total, SUM(total) OVER (ORDER BY ordered_at) AS running_total FROM t;"],
        ["lag", "LEAD instead of LAG", "SELECT customer_id, ordered_at, julianday(LEAD(ordered_at) OVER (PARTITION BY customer_id ORDER BY ordered_at)) - julianday(ordered_at) AS days_since_last FROM orders;"],
        ["share", "share of all revenue", "WITH rev AS (SELECT p.category, p.name, SUM(oi.qty * oi.unit_price) AS revenue FROM products p JOIN order_items oi ON oi.product_id = p.id GROUP BY p.id) SELECT category, name, revenue, ROUND(100.0 * revenue / SUM(revenue) OVER (), 1) AS pct FROM rev;"],
        ["insert", "wrong price", "INSERT INTO products (id, name, category, price, stock) VALUES (100, 'Board Game Night', 'Games', 53, 10);"],
        ["update", "every product", "UPDATE products SET price = ROUND(price * 1.1, 2);"],
        ["delete", "the items are left behind", "DELETE FROM orders WHERE status = 'cancelled';"],
        ["create-table", "no CHECK", "CREATE TABLE reviews (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id), stars INTEGER NOT NULL, comment TEXT);"],
        ["create-table", "product_id may be NULL", "CREATE TABLE reviews (id INTEGER PRIMARY KEY, product_id INTEGER REFERENCES products(id), stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5), comment TEXT);"],
        ["transaction", "price typed in by hand", "BEGIN; UPDATE products SET stock = stock - 3 WHERE id = 7; INSERT INTO orders (id, customer_id, ordered_at, status) VALUES (500, 2, '2024-05-01', 'paid'); INSERT INTO order_items (order_id, product_id, qty, unit_price) VALUES (500, 7, 3, 8); COMMIT;"],
        ["transaction", "rolled back", "BEGIN; UPDATE products SET stock = stock - 3 WHERE id = 7; INSERT INTO orders (id, customer_id, ordered_at, status) VALUES (500, 2, '2024-05-01', 'paid'); INSERT INTO order_items (order_id, product_id, qty, unit_price) SELECT 500, 7, 3, price FROM products WHERE id = 7; ROLLBACK;"],
        ["transaction", "stock not lowered", "BEGIN; INSERT INTO orders (id, customer_id, ordered_at, status) VALUES (500, 2, '2024-05-01', 'paid'); INSERT INTO order_items (order_id, product_id, qty, unit_price) SELECT 500, 7, 3, price FROM products WHERE id = 7; COMMIT;"],
        ["explain", "the query without EXPLAIN", "SELECT * FROM events WHERE customer_id = 42;"],
        ["index", "index on the wrong column", "CREATE INDEX idx_kind ON events(kind);"],
        ["composite-index", "only customer_id", "CREATE INDEX idx_c ON events(customer_id);"],
        ["composite-index", "sort column first", "CREATE INDEX idx_c ON events(created_at, customer_id, kind);"],
        ["composite-index", "no sort column", "CREATE INDEX idx_c ON events(customer_id, kind);"],
        ["sargable", "the slow query", "SELECT COUNT(*) FROM events WHERE strftime('%Y-%m', created_at) = '2024-03';"],
        ["sargable", "a range that misses 31 March", "SELECT COUNT(*) FROM events WHERE created_at >= '2024-03-01' AND created_at < '2024-03-31';"],
        ["sargable", "LIKE on the date", "SELECT COUNT(*) FROM events WHERE created_at LIKE '2024-03%';"],
        ["covering-index", "index without amount", "CREATE INDEX idx_k ON events(kind, customer_id);"],
        ["covering-index", "customer first", "CREATE INDEX idx_k ON events(customer_id, kind, amount);"],
        ["decorrelate", "the slow query", "SELECT c.id, (SELECT COUNT(*) FROM events e WHERE e.customer_id = c.id AND e.kind = 'refund') AS refunds FROM customers c;"],
        ["decorrelate", "filter in WHERE loses the zeros", "SELECT c.id, COUNT(e.id) AS refunds FROM customers c LEFT JOIN events e ON e.customer_id = c.id WHERE e.kind = 'refund' GROUP BY c.id;"],
    ];
    for (const [id, why, sql] of wrong) {
        const m = missions.find((x) => x.id === id);
        if (!m) {
            fail(`no mission ${id}`);
            continue;
        }
        const v = await checkMission(m, sql, nodeRunner);
        if (v.passed) fail(`${id}: a wrong answer was accepted (${why})`);
        else if (!v.message) fail(`${id}: a wrong answer gave no explanation (${why})`);
    }
    // a syntax error explains itself
    const err = await checkMission(missions[0], "SELEC * FROM products;", nodeRunner);
    eq("a syntax error is reported", [err.passed, !!err.error], [false, true]);
    const col = await checkMission(missions[1], "SELECT nam, price FROM products;", nodeRunner);
    eq("an unknown column is explained", /no column called nam/.test(col.message), true);

    console.log(failed ? `${failed} failure(s)` : `all good: ${missions.length} missions in ${WORLDS.length} worlds pass with their solutions on both datasets, and ${wrong.length} wrong answers are turned away (plus a hand-typed answer for every query mission)`);
    process.exit(failed ? 1 : 0);
}
void main();
