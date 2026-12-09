// jOOQ Quest: the practice data. "main" is the shop the player sees. "hidden" has the same tables with other rows.
// Every answer is checked on both, so code that types the answer in by hand does not pass.

import { SHOP_DDL } from "./schema";

export type Dataset = "main" | "hidden";

type Row = (string | number | null)[];
const q = (v: string | number | null) => (v === null ? "NULL" : typeof v === "number" ? String(v) : `'${v.replace(/'/g, "''")}'`);
const insert = (table: string, rows: Row[]) => `INSERT INTO ${table} VALUES ${rows.map((r) => `(${r.map(q).join(", ")})`).join(", ")}`;

export const MAIN = {
    customer: [
        [1, "Ada Lim", "ada@mail.com", "Oslo", 34],
        [2, "Ben Tan", "ben@mail.com", "Oslo", 28],
        [3, "Chloe Ng", null, "Bergen", 19],
        [4, "Dev Kumar", "dev@mail.com", "Lyon", 45],
        [5, "Emma Wong", null, "Bergen", 23],
        [6, "Farid Aziz", "farid@mail.com", "Lyon", 30],
        [7, "Grace Lee", "grace@mail.com", "Oslo", 52],
        [8, "Hiro Sato", null, "Porto", 17],
        [9, "Aisha Rahman", "aisha@mail.com", "Porto", 38],
        [10, "Anna Berg", "anna@mail.com", "Bergen", 26],
    ] as Row[],
    orders: [
        [1, 1, "Keyboard", 49.5, "paid"],
        [2, 1, "Mouse", 19.0, "paid"],
        [3, 2, "Monitor", 199.0, "shipped"],
        [4, 2, "Cable", 5.5, "cancelled"],
        [5, 4, "Laptop", 899.0, "paid"],
        [6, 4, "Mouse", 19.0, "shipped"],
        [7, 4, "Cable", 5.5, "paid"],
        [8, 6, "Keyboard", 49.5, "cancelled"],
        [9, 7, "Monitor", 199.0, "paid"],
        [10, 9, "Cable", 5.5, "paid"],
        [11, 9, "Mouse", 19.0, "cancelled"],
        [12, 1, "Cable", 5.5, "shipped"],
    ] as Row[],
};

export const HIDDEN = {
    customer: [
        [1, "Alba Reyes", "alba@mail.com", "Oslo", 41],
        [2, "Bo Chen", null, "Lyon", 22],
        [3, "Cora Diaz", "cora@mail.com", "Oslo", 29],
        [4, "Dan Ek", "dan@mail.com", "Porto", 60],
        [5, "Eli Fox", null, "Bergen", 33],
        [6, "Fay Gu", null, "Lyon", 18],
        [7, "Gus Hall", "gus@mail.com", "Oslo", 47],
        [8, "Ana Ito", null, "Porto", 35],
    ] as Row[],
    orders: [
        [1, 1, "Desk", 120.0, "paid"],
        [2, 1, "Lamp", 15.5, "paid"],
        [3, 3, "Chair", 80.0, "shipped"],
        [4, 3, "Lamp", 15.5, "cancelled"],
        [5, 4, "Desk", 120.0, "shipped"],
        [6, 4, "Pen", 2.5, "paid"],
        [7, 4, "Pen", 2.5, "paid"],
        [8, 7, "Chair", 80.0, "paid"],
        [9, 7, "Lamp", 15.5, "paid"],
        [10, 2, "Pen", 2.5, "cancelled"],
    ] as Row[],
};

/** One script: the tables and the rows of a dataset */
export function seedSql(dataset: Dataset): string {
    const d = dataset === "main" ? MAIN : HIDDEN;
    return [...SHOP_DDL, insert("CUSTOMER", d.customer), insert("ORDERS", d.orders)].join(";\n");
}
