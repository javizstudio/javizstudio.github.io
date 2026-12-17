// SQL Quest: the practice databases. "main" is the small online shop the player sees. "hidden" has the same tables but
// different, generated rows: answers are checked on both, so a query that types the answer in by hand does not pass.
// Both have an `events` table of 50,000 rows for the performance missions.

export type Dataset = "main" | "hidden";

export const SCHEMA = `
CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL, email TEXT, joined TEXT NOT NULL);
CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, price REAL NOT NULL, stock INTEGER NOT NULL);
CREATE TABLE orders (id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers(id), ordered_at TEXT NOT NULL, status TEXT NOT NULL);
CREATE TABLE order_items (order_id INTEGER NOT NULL REFERENCES orders(id), product_id INTEGER NOT NULL REFERENCES products(id), qty INTEGER NOT NULL, unit_price REAL NOT NULL);
CREATE TABLE employees (id INTEGER PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, manager_id INTEGER REFERENCES employees(id), salary INTEGER NOT NULL);
CREATE TABLE events (id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL, kind TEXT NOT NULL, created_at TEXT NOT NULL, amount REAL NOT NULL);
`;

/** What the player can look at in the Tables tab */
export const TABLE_INFO: { name: string; about: string; columns: [string, string][] }[] = [
    { name: "customers", about: "People who shop with us", columns: [["id", "number, the key"], ["name", "text"], ["city", "text"], ["email", "text, may be NULL"], ["joined", "date as text, like 2024-01-31"]] },
    { name: "products", about: "What we sell", columns: [["id", "number, the key"], ["name", "text"], ["category", "Books, Games, Tech or Stationery"], ["price", "number"], ["stock", "how many we have"]] },
    { name: "orders", about: "One row per order", columns: [["id", "number, the key"], ["customer_id", "→ customers.id"], ["ordered_at", "date as text"], ["status", "paid, shipped or cancelled"]] },
    { name: "order_items", about: "The products in each order", columns: [["order_id", "→ orders.id"], ["product_id", "→ products.id"], ["qty", "how many"], ["unit_price", "price paid for one"]] },
    { name: "employees", about: "Our staff, and who manages whom", columns: [["id", "number, the key"], ["name", "text"], ["role", "text"], ["manager_id", "→ employees.id, NULL for the boss"], ["salary", "per month"]] },
    { name: "events", about: "50,000 website events, for the performance missions", columns: [["id", "number, the key"], ["customer_id", "1 to 2000"], ["kind", "view, cart, purchase or refund"], ["created_at", "date and time as text"], ["amount", "money, 0 for views"]] },
];

const q = (v: string | number | null) => (v === null ? "NULL" : typeof v === "number" ? String(v) : `'${v.replace(/'/g, "''")}'`);
const rows = (table: string, data: (string | number | null)[][]) => (data.length ? `INSERT INTO ${table} VALUES ${data.map((r) => `(${r.map(q).join(", ")})`).join(",\n")};\n` : "");

// ---------- the shop the player sees ----------
const MAIN = {
    customers: [
        [1, "Ada Lim", "Singapore", "ada@mail.com", "2023-01-15"],
        [2, "Ben Tan", "Singapore", "ben@mail.com", "2023-02-03"],
        [3, "Chloe Ng", "Kuala Lumpur", null, "2023-03-21"],
        [4, "Dev Kumar", "Bangkok", "dev@mail.com", "2023-05-09"],
        [5, "Emma Wong", "Singapore", null, "2023-06-30"],
        [6, "Farid Aziz", "Kuala Lumpur", "farid@mail.com", "2023-08-12"],
        [7, "Grace Lee", "Jakarta", "grace@mail.com", "2023-09-01"],
        [8, "Hiro Sato", "Tokyo", "hiro@mail.com", "2024-01-20"],
        [9, "Aisha Rahman", "Jakarta", null, "2024-02-14"],
        [10, "Ivan Petrov", "Bangkok", "ivan@mail.com", "2024-03-05"],
    ],
    products: [
        [1, "SQL for Kids", "Books", 18.5, 40],
        [2, "Space Atlas", "Books", 32, 12],
        [3, "Mystery Box", "Games", 25, 30],
        [4, "Chess Set", "Games", 45, 8],
        [5, "Puzzle 1000", "Games", 15, 25],
        [6, "Wireless Mouse", "Tech", 22, 50],
        [7, "USB-C Cable", "Tech", 8, 120],
        [8, "Headphones", "Tech", 89, 15],
        [9, "Notebook", "Stationery", 4.5, 300],
        [10, "Gel Pens", "Stationery", 6, 200],
        [11, "Comic Pack", "Books", 9.5, 60],
        [12, "Drawing Kit", "Stationery", 28, 0],
        [13, "Robot Kit", "Tech", 120, 5],
        [14, "Card Game", "Games", 20, 18],
    ],
    orders: [
        [1, 1, "2024-01-05", "shipped"],
        [2, 1, "2024-01-20", "paid"],
        [3, 2, "2024-01-22", "shipped"],
        [4, 3, "2024-02-02", "cancelled"],
        [5, 4, "2024-02-10", "shipped"],
        [6, 2, "2024-02-15", "paid"],
        [7, 5, "2024-02-28", "shipped"],
        [8, 6, "2024-03-03", "shipped"],
        [9, 7, "2024-03-10", "paid"],
        [10, 1, "2024-03-15", "shipped"],
        [11, 8, "2024-03-18", "cancelled"],
        [12, 3, "2024-03-25", "paid"],
        [13, 4, "2024-04-01", "shipped"],
        [14, 6, "2024-04-02", "paid"],
        [15, 7, "2024-04-08", "shipped"],
        [16, 2, "2024-04-15", "shipped"],
        [17, 5, "2024-03-31", "shipped"],
    ],
    order_items: [
        [1, 1, 2, 18.5], [1, 7, 1, 8],
        [2, 4, 1, 45],
        [3, 6, 1, 22], [3, 9, 5, 4.5], [3, 10, 2, 6],
        [4, 8, 1, 89],
        [5, 2, 1, 32], [5, 11, 3, 9.5],
        [6, 3, 2, 25],
        [7, 5, 1, 15], [7, 9, 10, 4.5],
        [8, 8, 1, 85], [8, 7, 2, 8],
        [9, 1, 1, 18.5], [9, 2, 1, 32], [9, 11, 2, 9.5],
        [10, 6, 2, 22],
        [11, 4, 1, 45],
        [12, 10, 4, 6], [12, 5, 2, 15],
        [13, 3, 1, 25], [13, 7, 3, 8],
        [14, 1, 1, 18.5],
        [15, 8, 1, 89], [15, 9, 4, 4.5],
        [16, 2, 2, 30], [16, 4, 1, 45], [16, 11, 1, 9.5],
        [17, 14, 1, 20], [17, 10, 3, 6],
    ],
    employees: [
        [1, "Mei Chen", "CEO", null, 15000],
        [2, "Raj Patel", "Head of Sales", 1, 9000],
        [3, "Lina Ong", "Head of Tech", 1, 9500],
        [4, "Tom Goh", "Sales", 2, 5000],
        [5, "Siti Nur", "Sales", 2, 5200],
        [6, "Ken Wu", "Developer", 3, 7000],
        [7, "Joy Lim", "Developer", 3, 7200],
        [8, "Ali Hassan", "Support", 6, 4200],
    ],
};

// ---------- the hidden shop: same tables, other rows ----------
function rng(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function hidden() {
    const r = rng(2024);
    const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
    const first = ["Arjun", "Bella", "Carlos", "Dina", "Eli", "Fatima", "Gus", "Hana", "Amir", "Jun", "Kira", "Leo"];
    const last = ["Ong", "Reyes", "Smith", "Bakar", "Ito", "Khan", "Moreno", "Park", "Lopez", "Yap", "Nair", "Cruz"];
    const cities = ["Singapore", "Kuala Lumpur", "Bangkok", "Jakarta", "Tokyo", "Manila"];
    const customers = first.map((f, i) => [i + 1, `${f} ${last[(i * 5) % last.length]}`, cities[(i * 7 + 2) % cities.length], i % 4 === 1 ? null : `${f.toLowerCase()}@shop.test`, `2023-${String(1 + (i % 12)).padStart(2, "0")}-${String(3 + i * 2).padStart(2, "0")}`]);
    const products: (string | number)[][] = [];
    const cats: [string, string[]][] = [
        ["Books", ["Data Stories", "Ocean Life", "Code Quest", "Star Maps"]],
        ["Games", ["Dragon Dice", "Word Race"]],
        ["Tech", ["Smart Lamp", "Keyboard", "Webcam", "Power Bank", "Earbuds"]],
        ["Stationery", ["Sketch Pad", "Marker Set", "Planner"]],
    ];
    const used = new Set<number>();
    for (const [cat, names] of cats)
        for (const n of names) {
            let price = Math.round((5 + r() * 140) * 2) / 2;
            while (used.has(price)) price += 0.5;
            used.add(price);
            products.push([products.length + 1, n, cat, price, Math.floor(r() * 90)]);
        }
    products[3][4] = 0;
    if (!used.has(20)) products[6][3] = 20; // a price exactly on the edge of "less than 20"
    const never = new Set([5, 12]); // product ids nobody orders
    const buyers = customers.map((c) => c[0] as number).filter((id) => id !== 4 && id !== 10); // two customers never order
    const orders: (string | number)[][] = [];
    const items: (string | number)[][] = [];
    const days = new Set<number>();
    for (let i = 1; i <= 20; i++) {
        // orders on 1 February and 31 March: the edges of the BETWEEN mission
        let day = i === 4 ? 32 : i === 9 ? 91 : 1 + Math.floor(r() * 150);
        while (days.has(day) && i !== 4 && i !== 9) day++;
        days.add(day);
        const date = new Date(Date.UTC(2024, 0, day)).toISOString().slice(0, 10);
        orders.push([i, i <= buyers.length ? buyers[i - 1] : pick(buyers), date, i === 4 || i === 9 ? "shipped" : i % 7 === 3 ? "cancelled" : i % 2 ? "shipped" : "paid"]);
        const n = 1 + Math.floor(r() * 3);
        const chosen = new Set<number>();
        while (chosen.size < n) {
            const p = 1 + Math.floor(r() * products.length);
            if (!never.has(p)) chosen.add(p);
        }
        for (const p of chosen) items.push([i, p, 1 + Math.floor(r() * 4), (products[p - 1][3] as number) * (r() < 0.2 ? 0.9 : 1)]);
    }
    orders.sort((a, b) => String(a[2]).localeCompare(String(b[2])));
    orders.forEach((o, i) => {
        const old = o[0];
        o[0] = 100 + i;
        for (const it of items) if (it[0] === old) it[0] = -(100 + i);
    });
    for (const it of items) it[0] = -it[0];
    const employees = [
        [1, "Noor Ali", "CEO", null, 16000],
        [2, "Paul Kim", "Head of Tech", 1, 9800],
        [3, "Rina Sato", "Head of Sales", 1, 9100],
        [4, "Sam Lee", "Developer", 2, 7600],
        [5, "Tara Bose", "Developer", 2, 7100],
        [6, "Umar Faiz", "Sales", 3, 5300],
        [7, "Vera Lim", "Support", 4, 4300],
        [8, "Wei Tan", "Support", 7, 3900],
        [9, "Xia Chen", "Sales", 3, 5600],
    ];
    return { customers, products, orders, order_items: items.map((x) => [x[0], x[1], x[2], Math.round((x[3] as number) * 100) / 100]), employees };
}

/** 50,000 events made by SQL itself (so the browser does not have to download them) */
const events = (mult: number, shift: number) => `
WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n WHERE x < 50000)
INSERT INTO events (id, customer_id, kind, created_at, amount)
SELECT x,
       1 + (x * ${mult} + ${shift}) % 2000,
       CASE (x * 7 + ${shift}) % 10 WHEN 0 THEN 'refund' WHEN 1 THEN 'purchase' WHEN 2 THEN 'purchase' WHEN 3 THEN 'cart' WHEN 4 THEN 'cart' ELSE 'view' END,
       datetime('2024-01-01', '+' || ((x * 13 + ${shift}) % 366) || ' days', '+' || ((x * 37) % 1440) || ' minutes'),
       CASE WHEN (x * 7 + ${shift}) % 10 < 3 THEN round(5 + ((x * 31 + ${shift}) % 9500) / 100.0, 2) ELSE 0 END
FROM n;`;

const build = (d: ReturnType<typeof hidden> | typeof MAIN, ev: string) => SCHEMA + rows("customers", d.customers) + rows("products", d.products) + rows("orders", d.orders) + rows("order_items", d.order_items) + rows("employees", d.employees) + ev;

export const SEEDS: Record<Dataset, string> = {
    main: build(MAIN, events(97, 0)),
    hidden: build(hidden(), events(89, 17)),
};
