// Sheet School missions. Every mission builds its sheet from a seed. The player sees seed 1.
// A formula answer is checked on seeds 1, 2 and 3: the player's formulas stay in the sheet, the data cells are swapped
// for the hidden data, the sheet is recalculated, and the results are compared with values computed by plain TypeScript.
// So a typed number, or a reference that only works for the numbers on screen, fails.

import type { SimMission } from "../components/sim";
import { Book, buildPivot, cfColor, dvAllows, dvList, type Agg } from "./book";
import { col, head, HIDDEN, ITEMS, merge, NAMES, pct, REGIONS, rng, salesCells, salesRows, VISIBLE, type Cells, type SaleRow } from "./data";
import type { NumFmt } from "./format";
import { addr, parseRange, rectStr } from "./refs";
import { sameVal, XErr, type Val } from "./value";

export type Data = {
    /** the data cells: swapped for hidden data when checking */
    data: Cells;
    /** only in the starter sheet (for example a formula that is wrong on purpose) */
    prefill?: Cells;
    formats?: Record<string, NumFmt>;
    /** cells that must hold a formula giving this value */
    expect?: Record<string, Val>;
    /** expected cells that may be spilled by another formula, so they do not need their own formula */
    spilled?: string[];
};

export type SheetMission = SimMission & {
    hint: string;
    build: (seed: number) => Data;
    uses?: RegExp;
    usesWhy?: string;
    extra?: (b: Book) => string | null;
    solve: (b: Book) => void;
};

export const WORLDS = [
    { icon: "🧱", title: "First cells", summary: "Type data, write formulas, SUM, and fill formulas down with relative, absolute and mixed references." },
    { icon: "🔀", title: "Decisions", summary: "IF, nested IF, IFS, AND, OR and IFERROR." },
    { icon: "🎯", title: "Count and sum with conditions", summary: "COUNTIF, SUMIF, SUMIFS, AVERAGEIF, criteria from a cell, and wildcards." },
    { icon: "🔎", title: "Lookups", summary: "VLOOKUP (and its traps), INDEX and MATCH, XLOOKUP, and dynamic arrays that spill." },
    { icon: "✂", title: "Text and dates", summary: "TRIM, PROPER, LEFT, MID, FIND, DATE, TEXT, NETWORKDAYS and TODAY." },
    { icon: "💰", title: "Money", summary: "PMT for a loan, FV for savings, and a budget with shares." },
    { icon: "🗂", title: "Tables", summary: "Number formats, sorting, filtering, conditional formatting and data validation." },
    { icon: "📊", title: "Pivot tables and charts", summary: "Summarise a table with a pivot, and draw column and line charts." },
    { icon: "🏆", title: "Final project", summary: "A small sales dashboard with formulas, a share and a chart." },
] as const;

export const RANKS = [
    { from: 0, icon: "🐣", title: "Newbie" },
    { from: 6, icon: "➕", title: "Formula Writer" },
    { from: 17, icon: "🔎", title: "Lookup Pro" },
    { from: 27, icon: "🗂", title: "Table Tamer" },
    { from: 35, icon: "📊", title: "Pivot Master" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Sheet Master" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

const q = (question: string, right: string, w1: string, w2: string) => ({ question, options: [right, w1, w2], answer: 0 });
const set = (b: Book, cells: Cells) => void b.sheet.setMany(cells);
const rows = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

// ---------- helpers for the checks ----------

function close(a: Val, b: Val): boolean {
    if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(b));
    if (typeof a === "string" && typeof b === "string") return a === b;
    return sameVal(a, b);
}
const show = (v: Val) => (v instanceof XErr ? v.code : v === null ? "(blank)" : typeof v === "string" ? `"${v}"` : String(Math.round((v as number) * 1e6) / 1e6));

export type Verdict = { passed: boolean; message: string };

/** The starter sheet of a mission */
export function starterBook(m: SheetMission): Book {
    const d = m.build(VISIBLE);
    const b = new Book();
    b.sheet.setMany(merge(d.data, d.prefill ?? {}));
    for (const [a, f] of Object.entries(d.formats ?? {})) b.sheet.setFormat(a, f);
    return b;
}

export function checkMission(m: SheetMission, book: Book): Verdict {
    const vis = m.build(VISIBLE);
    const targets = Object.keys(vis.expect ?? {});
    if (book.sheet.circular.size) return { passed: false, message: `There is a circular reference (${[...book.sheet.circular].slice(0, 3).join(", ")}). A formula points at itself, so it can never finish. Check which cells it uses.` };
    for (const a of targets) {
        if (vis.spilled?.includes(a)) continue;
        if (!book.sheet.isFormula(a)) return { passed: false, message: `${a} must hold a formula (it starts with =). A typed value would not change when the numbers change.` };
        if (m.uses && !m.uses.test(book.sheet.raw(a))) return { passed: false, message: m.usesWhy ?? `${a} does not use the function this mission is about.` };
    }
    for (const seed of [VISIBLE, ...HIDDEN]) {
        const d = m.build(seed);
        const s = book.sheet.clone();
        s.setMany(d.data);
        for (const [a, want] of Object.entries(d.expect ?? {})) {
            const got = s.value(a);
            if (close(got, want)) continue;
            if (seed === VISIBLE) return { passed: false, message: `${a} shows ${show(got)}, but it should show ${show(want)}.${targets.length > 2 ? " If you filled a formula down or across, check which parts need a $ to stay fixed." : ""}` };
            return { passed: false, message: `${a} is right for the numbers you see, but I tried other numbers and it gave ${show(got)} instead of ${show(want)}. Use cell references (not typed numbers), and check which references must stay fixed with $.` };
        }
    }
    const x = m.extra?.(book);
    if (x) return { passed: false, message: x };
    return { passed: true, message: "✅ Correct. I also tried it on different data, and it still works." };
}

// ---------- independent helpers ----------

const unixDay = (y: number, mo: number, d: number) => Date.UTC(y, mo - 1, d) / 86400000;
/** Excel serial of a real date after March 1900, worked out from the Unix day number */
const serial = (y: number, mo: number, d: number) => unixDay(y, mo, d) + 25569;
const dow = (ser: number) => (((ser - 25569 + 4) % 7) + 7) % 7; // 0 = Sunday
const DAYNAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function pivotExpect(data: SaleRow[], rowKey: keyof SaleRow, colKey: keyof SaleRow | null, valKey: keyof SaleRow, agg: Agg) {
    const rk = [...new Set(data.map((x) => String(x[rowKey])))].sort();
    const ck = colKey ? [...new Set(data.map((x) => String(x[colKey])))].sort() : [""];
    const calc = (xs: SaleRow[]) => (agg === "count" ? xs.length : agg === "sum" ? xs.reduce((s, x) => s + (x[valKey] as number), 0) : xs.length ? xs.reduce((s, x) => s + (x[valKey] as number), 0) / xs.length : 0);
    return rk.map((r) => [r, ...ck.map((c) => calc(data.filter((x) => String(x[rowKey]) === r && (!colKey || String(x[colKey]) === c)))), ...(colKey ? [calc(data.filter((x) => String(x[rowKey]) === r))] : [])]);
}

function pivotCheck(b: Book, rowKey: keyof SaleRow, colKey: keyof SaleRow | null, valKey: keyof SaleRow, agg: Agg, label: (k: string) => string): string | null {
    const p = b.pivot;
    if (!p) return "Build the pivot table in the 🧮 Pivot tab (under the grid), then press Check again.";
    if (p.source.replace(/\$/g, "") !== "A1:D17") return "The source range should be the whole table, A1:D17, with its header row.";
    if (p.row !== label(String(rowKey))) return `Put ${label(String(rowKey))} in Rows.`;
    if (colKey && p.col !== label(String(colKey))) return `Put ${label(String(colKey))} in Columns.`;
    if (!colKey && p.col) return "This pivot needs no Columns field. Set Columns to (none).";
    if (p.value !== label(String(valKey))) return `Use ${label(String(valKey))} for Values.`;
    if (p.agg !== agg) return `Summarise the values with ${agg === "sum" ? "Sum" : agg === "count" ? "Count" : "Average"}.`;
    const got = buildPivot(b.sheet, p);
    const want = pivotExpect(salesRows(VISIBLE), rowKey, colKey, valKey, agg);
    if (got.error) return got.error;
    if (JSON.stringify(got.rows.map((r) => r.map((x) => (typeof x === "number" ? Math.round(x * 1e6) / 1e6 : x)))) !== JSON.stringify(want.map((r) => r.map((x) => (typeof x === "number" ? Math.round(x * 1e6) / 1e6 : x))))) return "The pivot table does not match the table. Check the fields and the Sum / Count / Average choice.";
    return null;
}

const FIELD = (k: string) => ({ region: "Region", product: "Product", units: "Units", sales: "Sales" })[k] ?? k;

// ---------- data builders used by more than one mission ----------

const GRADE_CUTS: [number, string][] = [
    [80, "A"],
    [65, "B"],
    [50, "C"],
    [0, "D"],
];
const gradeOf = (n: number) => GRADE_CUTS.find(([c]) => n >= c)![1];

function gradeData(seed: number, k: number): Data {
    const r = rng(seed * 17 + k);
    const scores = [80, 65, 50, 79, 64, 49, r.int(0, 100), r.int(0, 100)];
    const order = seed === VISIBLE ? [0, 3, 1, 4, 2, 5, 6, 7] : r.shuffle([0, 1, 2, 3, 4, 5, 6, 7]);
    const list = order.map((i) => scores[i]);
    const expect: Record<string, Val> = {};
    list.forEach((s, i) => (expect[`C${i + 2}`] = gradeOf(s)));
    return { data: merge(head(1, ["Student", "Score", "Grade"]), col("A", 2, NAMES.slice(0, 8)), col("B", 2, list)), expect };
}

// ---------- the missions ----------

type Raw = Omit<SheetMission, "quiz"> & { quiz: ReturnType<typeof q> };

const RAW: Raw[] = [
    // ===== World 0: first cells =====
    {
        id: "type-data", world: 0, icon: "⌨", title: "Type into a cell",
        story: "Welcome to Sheet School! A sheet is a grid. Each box is a cell, named by its column letter and row number, like A2.",
        goal: "Click A2 and type Apples. Then click B2 and type 12. Press Enter after each one.",
        hint: "Click the cell, type, press Enter. Text goes to the left of the cell, numbers go to the right.",
        learned: "A cell has an address like B2. Text sits on the left, numbers on the right.",
        quiz: q("What is the address of the cell in column C, row 5?", "C5", "5C", "R5C"),
        build: () => ({ data: head(1, ["Fruit", "Qty"]) }),
        extra: (b) => {
            const a = b.sheet.value("A2");
            const n = b.sheet.value("B2");
            if (typeof a !== "string" || a.trim().toLowerCase() !== "apples") return "A2 should say Apples.";
            if (typeof n !== "number" || n !== 12) return "B2 should be the number 12. If it sits on the left, it is text. Check for extra characters.";
            return null;
        },
        solve: (b) => set(b, { A2: "Apples", B2: "12" }),
    },
    {
        id: "first-formula", world: 0, icon: "✖", title: "Your first formula",
        story: "A formula always starts with =. It can use other cells, so the answer updates when the data changes.",
        goal: "In D2, multiply the quantity (B2) by the price (C2).",
        hint: "Click D2 and type =B2*C2 then press Enter. Try changing B2 afterwards and watch D2.",
        learned: "A formula starts with =. Use cell addresses instead of typing the numbers, so it updates.",
        quiz: q("Why write =B2*C2 and not =3*5?", "The answer updates when B2 or C2 change", "It is shorter to type", "Typed numbers are not allowed"),
        build: (seed) => {
            const r = rng(seed * 11 + 2);
            const qty = r.int(2, 9);
            const price = r.int(4, 40) / 2;
            return { data: merge(head(1, ["Item", "Qty", "Price", "Total"]), col("A", 2, ["Pens"]), col("B", 2, [qty]), col("C", 2, [price])), expect: { D2: qty * price } };
        },
        solve: (b) => set(b, { D2: "=B2*C2" }),
    },
    {
        id: "sum", world: 0, icon: "∑", title: "Add it up with SUM",
        story: "A shop wrote down its sales for six days. The boss wants the total.",
        goal: "In B8, add up the sales in B2:B7 with a formula.",
        hint: "Type =SUM(B2:B7). B2:B7 means every cell from B2 down to B7.",
        learned: "SUM(B2:B7) adds a whole range. A range is two corners with a colon between them.",
        quiz: q("What does B2:B7 mean?", "Every cell from B2 to B7", "Only B2 and B7", "B2 divided by B7"),
        build: (seed) => {
            const r = rng(seed * 11 + 3);
            const v = rows(0, 5).map(() => r.int(20, 200));
            return { data: merge(head(1, ["Day", "Sales"]), col("A", 2, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Total"]), col("B", 2, v)), expect: { B8: v.reduce((s, x) => s + x, 0) } };
        },
        solve: (b) => set(b, { B8: "=SUM(B2:B7)" }),
    },
    {
        id: "fill-down", world: 0, icon: "⬇", title: "Fill a formula down",
        story: "You do not need to retype a formula for every row. Copy it down and the references move with it. That is called a relative reference.",
        goal: "Write the total (qty × price) in D2, then fill it down to D8.",
        hint: "Type =B2*C2 in D2. Select D2, then drag the little square in its corner down to D8. (Or select D2:D8 and press Ctrl+D.)",
        learned: "When a formula moves down one row, relative references like B2 become B3, B4, and so on.",
        quiz: q("D2 holds =B2*C2. You fill it down. What does D3 hold?", "=B3*C3", "=B2*C2", "=B3*C2"),
        build: (seed) => {
            const r = rng(seed * 11 + 4);
            const qty = rows(0, 6).map(() => r.int(1, 9));
            const price = rows(0, 6).map(() => r.int(2, 30) / 2);
            const expect: Record<string, Val> = {};
            qty.forEach((x, i) => (expect[`D${i + 2}`] = x * price[i]));
            return { data: merge(head(1, ["Item", "Qty", "Price", "Total"]), col("A", 2, ITEMS.slice(0, 7)), col("B", 2, qty), col("C", 2, price)), expect };
        },
        solve: (b) => {
            b.sheet.set("D2", "=B2*C2");
            b.fill("D2", "D2:D8");
        },
    },
    {
        id: "absolute", world: 0, icon: "📌", title: "Pin a cell with $",
        story: "The tax rate lives in one cell, E1. When you fill a formula down, E1 would slide to E2, E3... You must pin it.",
        goal: "In C2 write the price including tax: price × (1 + rate). Fill it down to C7. The rate in E1 must stay fixed.",
        hint: "Type =B2*(1+$E$1) in C2, then fill down. The $ signs pin the column and the row. (Press F4 while editing to add them.)",
        learned: "$E$1 is an absolute reference: it does not move when you fill or copy. B2 is relative: it does.",
        quiz: q("You fill =B2*E1 down. In row 3 the formula says B3*E2. Why?", "E1 was not pinned with $", "Excel made a mistake", "Fill can only copy numbers"),
        build: (seed) => {
            const r = rng(seed * 11 + 5);
            const rate = r.pick([0.05, 0.07, 0.1, 0.15, 0.2]);
            const price = rows(0, 5).map(() => r.int(10, 90));
            const expect: Record<string, Val> = {};
            price.forEach((p, i) => (expect[`C${i + 2}`] = p * (1 + rate)));
            return { data: merge(head(1, ["Item", "Price", "With tax"]), { D1: "Tax rate", E1: String(rate) }, col("A", 2, ITEMS.slice(0, 6)), col("B", 2, price)), expect };
        },
        solve: (b) => {
            b.sheet.set("C2", "=B2*(1+$E$1)");
            b.fill("C2", "C2:C7");
        },
    },
    {
        id: "mixed", world: 0, icon: "✚", title: "Pin only the column or the row",
        story: "A bonus table: sales down the side, bonus rates across the top. One formula should fill the whole grid.",
        goal: "Fill B2:E5 with sales × rate, using one formula copied down and across.",
        hint: "In B2 type =$A2*B$1. The $ before A pins the column. The $ before 1 pins the row. Fill down, then fill right.",
        learned: "A mixed reference pins only one part: $A2 keeps the column, B$1 keeps the row.",
        quiz: q("In =$A2*B$1, what stays fixed when you fill right?", "Column A (and row 1 for the second part)", "Nothing", "Row 2"),
        build: (seed) => {
            const r = rng(seed * 11 + 6);
            const rates = r.pick([[0.05, 0.1, 0.15, 0.2], [0.02, 0.04, 0.06, 0.08], [0.03, 0.06, 0.09, 0.12]]);
            const sales = rows(0, 3).map(() => r.int(2, 20) * 100);
            const expect: Record<string, Val> = {};
            sales.forEach((s, i) => rates.forEach((rt, j) => (expect[addr(j + 1, i + 1)] = s * rt)));
            return { data: merge({ A1: "Sales" }, col("A", 2, sales), Object.fromEntries(rates.map((x, j) => [addr(j + 1, 0), String(x)]))), formats: Object.fromEntries(rates.map((_, j) => [addr(j + 1, 0), pct(0)])), expect };
        },
        solve: (b) => {
            b.sheet.set("B2", "=$A2*B$1");
            b.fill("B2", "B2:B5");
            b.fill("B2:B5", "B2:E5");
        },
    },

    // ===== World 1: decisions =====
    {
        id: "if", world: 1, icon: "🔀", title: "IF: pass or fail",
        story: "A teacher has a list of scores. 50 or more is a pass.",
        goal: "In C2 write Pass or Fail with IF, and fill it down to C9.",
        hint: 'Type =IF(B2>=50,"Pass","Fail"). The first part is the test, then what to show if true, then if false. Text goes in quotes.',
        learned: 'IF(test, if_true, if_false). Use >= for "50 or more". Text answers need quotes.',
        quiz: q("A score of exactly 50 and the test B2>50. What happens?", "It fails: 50 is not more than 50", "It passes", "You get an error"),
        uses: /IF\(/i,
        build: (seed) => {
            const r = rng(seed * 17 + 8);
            const scores = [50, ...rows(1, 7).map(() => r.int(20, 95))];
            const expect: Record<string, Val> = {};
            scores.forEach((s, i) => (expect[`C${i + 2}`] = s >= 50 ? "Pass" : "Fail"));
            return { data: merge(head(1, ["Student", "Score", "Result"]), col("A", 2, NAMES.slice(0, 8)), col("B", 2, scores)), expect };
        },
        solve: (b) => {
            b.sheet.set("C2", '=IF(B2>=50,"Pass","Fail")');
            b.fill("C2", "C2:C9");
        },
    },
    {
        id: "nested-if", world: 1, icon: "🪆", title: "Nested IF: grades",
        story: "Now four grades: 80+ is A, 65+ is B, 50+ is C, below 50 is D. You put an IF inside an IF.",
        goal: "In C2 write the grade with nested IF, and fill down to C9.",
        hint: 'Type =IF(B2>=80,"A",IF(B2>=65,"B",IF(B2>=50,"C","D"))). Check the biggest limit first.',
        learned: "Nested IF checks one test after another. Start with the strictest test.",
        quiz: q("Why test B2>=80 before B2>=50?", "A score of 90 would match >=50 first and get a C", "Excel needs it in numeric order", "It does not matter"),
        uses: /IF\(.*IF\(/i,
        build: (seed) => gradeData(seed, 9),
        solve: (b) => {
            b.sheet.set("C2", '=IF(B2>=80,"A",IF(B2>=65,"B",IF(B2>=50,"C","D")))');
            b.fill("C2", "C2:C9");
        },
    },
    {
        id: "ifs", world: 1, icon: "🧾", title: "IFS: the tidy way",
        story: "Long nested IFs get hard to read. IFS lists the tests and answers side by side.",
        goal: "Do the grades again, but with IFS. Fill C2 down to C9.",
        hint: 'Type =IFS(B2>=80,"A",B2>=65,"B",B2>=50,"C",TRUE,"D"). The last test TRUE catches everything else.',
        learned: "IFS(test1, answer1, test2, answer2, ...) uses the first test that is true. End with TRUE for \"anything else\".",
        quiz: q("What does IFS return if no test is true?", "#N/A", "0", "An empty cell"),
        uses: /IFS\(/i, usesWhy: "Use the IFS function in this one.",
        build: (seed) => gradeData(seed + 40, 10),
        solve: (b) => {
            b.sheet.set("C2", '=IFS(B2>=80,"A",B2>=65,"B",B2>=50,"C",TRUE,"D")');
            b.fill("C2", "C2:C9");
        },
    },
    {
        id: "and-or", world: 1, icon: "🔗", title: "AND and OR",
        story: "A bonus needs two things at once. A review needs just one of two problems.",
        goal: 'D: "Yes" if sales >= 100 AND rating >= 4, else "No". E: "Review" if sales < 50 OR rating < 3, else "OK". Fill both down to row 7.',
        hint: 'D2: =IF(AND(B2>=100,C2>=4),"Yes","No")   E2: =IF(OR(B2<50,C2<3),"Review","OK")',
        learned: "AND is true when all tests are true. OR is true when at least one is true. Put them inside IF.",
        quiz: q("AND(5>3, 2>9) gives…", "FALSE", "TRUE", "#VALUE!"),
        build: (seed) => {
            const r = rng(seed * 17 + 11);
            let sales = [100, 100, 99, 50, 49, r.int(2, 16) * 10];
            let rating = [4, 3, 5, 3, 5, r.int(1, 5)];
            if (seed !== VISIBLE) {
                const o = r.shuffle([0, 1, 2, 3, 4, 5]);
                sales = o.map((i) => sales[i]);
                rating = o.map((i) => rating[i]);
            }
            const expect: Record<string, Val> = {};
            sales.forEach((s, i) => {
                expect[`D${i + 2}`] = s >= 100 && rating[i] >= 4 ? "Yes" : "No";
                expect[`E${i + 2}`] = s < 50 || rating[i] < 3 ? "Review" : "OK";
            });
            return { data: merge(head(1, ["Rep", "Sales", "Rating", "Bonus", "Check"]), col("A", 2, NAMES.slice(0, 6)), col("B", 2, sales), col("C", 2, rating)), expect };
        },
        solve: (b) => {
            set(b, { D2: '=IF(AND(B2>=100,C2>=4),"Yes","No")', E2: '=IF(OR(B2<50,C2<3),"Review","OK")' });
            b.fill("D2:E2", "D2:E7");
        },
    },
    {
        id: "iferror", world: 1, icon: "🛟", title: "IFERROR: catch the mistakes",
        story: "Dividing by zero gives #DIV/0!. A report full of errors looks bad. IFERROR shows something friendly instead.",
        goal: 'D2:D7: price each = revenue ÷ units. When it fails, show "n/a". Fill down.',
        hint: 'Type =IFERROR(B2/C2,"n/a") in D2 and fill down.',
        learned: "IFERROR(formula, backup) shows the backup when the formula gives any error. Use it carefully: it can also hide real mistakes.",
        quiz: q("=IFERROR(10/0,\"x\") shows…", "x", "#DIV/0!", "0"),
        uses: /IFERROR\(/i,
        build: (seed) => {
            const r = rng(seed * 17 + 12);
            const units = [r.int(1, 9), 0, r.int(1, 9), r.int(1, 9), 0, r.int(1, 9)];
            const rev = units.map(() => r.int(2, 30) * 10);
            const expect: Record<string, Val> = {};
            units.forEach((u, i) => (expect[`D${i + 2}`] = u === 0 ? "n/a" : rev[i] / u));
            return { data: merge(head(1, ["Product", "Revenue", "Units", "Price each"]), col("A", 2, ITEMS.slice(0, 6)), col("B", 2, rev), col("C", 2, units)), expect };
        },
        solve: (b) => {
            b.sheet.set("D2", '=IFERROR(B2/C2,"n/a")');
            b.fill("D2", "D2:D7");
        },
    },

    // ===== World 2: counting and summing =====
    {
        id: "countif", world: 2, icon: "🔢", title: "COUNTIF",
        story: "A sales table with 16 orders from four regions. How many orders came from the North?",
        goal: "In G2 count the rows where the region is North.",
        hint: 'Type =COUNTIF(A2:A17,"North"). First the range to look at, then the criteria.',
        learned: "COUNTIF(range, criteria) counts the cells that match. It ignores upper and lower case.",
        quiz: q("What does COUNTIF count?", "Cells that match a condition", "All cells in the range", "Only numbers"),
        build: (seed) => {
            const t = salesRows(seed);
            return { data: merge(salesCells(t), { F2: "Orders in North" }), expect: { G2: t.filter((x) => x.region === "North").length } };
        },
        solve: (b) => set(b, { G2: '=COUNTIF(A2:A17,"North")' }),
    },
    {
        id: "sumif", world: 2, icon: "➕", title: "SUMIF",
        story: "Now the money. How much did the South sell in total?",
        goal: "In G2 add up Sales (column D) for the rows where the region is South.",
        hint: 'Type =SUMIF(A2:A17,"South",D2:D17): the range to test, the criteria, then the numbers to add.',
        learned: "SUMIF(test_range, criteria, sum_range). The numbers to add come last.",
        quiz: q("In SUMIF(A2:A17,\"South\",D2:D17) which range is added up?", "D2:D17", "A2:A17", "Both"),
        build: (seed) => {
            const t = salesRows(seed);
            return { data: merge(salesCells(t), { F2: "Sales in South" }), expect: { G2: t.filter((x) => x.region === "South").reduce((s, x) => s + x.sales, 0) } };
        },
        solve: (b) => set(b, { G2: '=SUMIF(A2:A17,"South",D2:D17)' }),
    },
    {
        id: "sumifs", world: 2, icon: "🎛", title: "SUMIFS: two conditions",
        story: "How much did the North make from Books only? Two conditions must both be true.",
        goal: "In G2 add the Sales where Region is North and Product is Book.",
        hint: 'Type =SUMIFS(D2:D17,A2:A17,"North",B2:B17,"Book"). In SUMIFS the numbers to add come FIRST.',
        learned: "SUMIFS(sum_range, range1, criteria1, range2, criteria2…). Careful: sum_range is first here, but third in SUMIF.",
        quiz: q("Where is the sum range in SUMIFS?", "First", "Last", "In the middle"),
        uses: /SUMIFS\(/i,
        build: (seed) => {
            const t = salesRows(seed);
            return { data: merge(salesCells(t), { F2: "North books" }), expect: { G2: t.filter((x) => x.region === "North" && x.product === "Book").reduce((s, x) => s + x.sales, 0) } };
        },
        solve: (b) => set(b, { G2: '=SUMIFS(D2:D17,A2:A17,"North",B2:B17,"Book")' }),
    },
    {
        id: "crit-cell", world: 2, icon: "🧩", title: "Criteria from a cell",
        story: "The boss keeps changing the limit in G1. Your formulas should follow it, so the limit must not be typed inside them.",
        goal: "G2: how many orders have Sales above the number in G1? G3: the average Sales of the North.",
        hint: 'G2: =COUNTIF(D2:D17,">"&G1)   G3: =AVERAGEIF(A2:A17,"North",D2:D17). The & joins the sign and the cell.',
        learned: 'To use a cell in a criteria, join it with &: ">"&G1. AVERAGEIF works like SUMIF but averages.',
        quiz: q("How do you write \"greater than the value in G1\" as a criteria?", '">"&G1', '">G1"', "> G1"),
        build: (seed) => {
            const t = salesRows(seed);
            const limit = rng(seed * 3 + 1).pick([100, 150, 200, 250]);
            const north = t.filter((x) => x.region === "North");
            return { data: merge(salesCells(t), { F1: "Limit", G1: String(limit), F2: "Orders above the limit", F3: "Average North sale" }), expect: { G2: t.filter((x) => x.sales > limit).length, G3: north.reduce((s, x) => s + x.sales, 0) / north.length } };
        },
        solve: (b) => set(b, { G2: '=COUNTIF(D2:D17,">"&G1)', G3: '=AVERAGEIF(A2:A17,"North",D2:D17)' }),
    },
    {
        id: "wildcards", world: 2, icon: "✨", title: "Wildcards: * and ?",
        story: "The product names are Red pen, Blue pen, Blue book… You want all the pens, whatever the colour.",
        goal: 'G2: total Units of every product that ends with "pen". G3: how many rows start with "Blue".',
        hint: 'G2: =SUMIF(A2:A13,"*pen",B2:B13)   G3: =COUNTIF(A2:A13,"Blue*"). The * stands for any text.',
        learned: "* matches any text, ? matches one character. Use ~* to search for a real star.",
        quiz: q('Which text does "?at" match?', "cat", "chat", "at"),
        build: (seed) => {
            const r = rng(seed * 5 + 3);
            const names = ["Red pen", "Blue pen", "Blue book", "Green book", "Red lamp", "Green pen"];
            const prod = r.shuffle([...names, ...names]);
            const units = prod.map(() => r.int(1, 20));
            return {
                data: merge(head(1, ["Product", "Units"]), col("A", 2, prod), col("B", 2, units), { F2: "Pens sold", F3: "Blue rows" }),
                expect: { G2: prod.reduce((s, p, i) => s + (p.endsWith("pen") ? units[i] : 0), 0), G3: prod.filter((p) => p.startsWith("Blue")).length },
            };
        },
        solve: (b) => set(b, { G2: '=SUMIF(A2:A13,"*pen",B2:B13)', G3: '=COUNTIF(A2:A13,"Blue*")' }),
    },

    // ===== World 3: lookups =====
    {
        id: "vlookup", world: 3, icon: "🔎", title: "VLOOKUP, exact match",
        story: "A price list with a code, a name and a price. A customer gives you a code. What does it cost?",
        goal: "In F2 look up the code in E2 in the table A2:C7 and return the price (column 3).",
        hint: "Type =VLOOKUP(E2,A2:C7,3,FALSE). The FALSE at the end means: exact match only.",
        learned: "VLOOKUP(what, table, column_number, FALSE). The code must be in the FIRST column of the table. FALSE (or 0) means exact match.",
        quiz: q("What does the 3 in VLOOKUP(E2,A2:C7,3,FALSE) mean?", "Return the value from the third column of the table", "Look in row 3", "Find the third match"),
        uses: /VLOOKUP\(/i,
        build: (seed) => {
            const r = rng(seed * 13 + 18);
            const codes = r.shuffle(["P101", "P115", "P207", "P230", "P318", "P402"]);
            const prices = codes.map(() => r.int(2, 40) * 5);
            const k = seed === VISIBLE ? 3 : r.int(0, 5);
            return { data: merge(head(1, ["Code", "Item", "Price"]), col("A", 2, codes), col("B", 2, ITEMS.slice(0, 6)), col("C", 2, prices), { E1: "Code", E2: codes[k], F1: "Price" }), expect: { F2: prices[k] } };
        },
        solve: (b) => set(b, { F2: "=VLOOKUP(E2,A2:C7,3,FALSE)" }),
    },
    {
        id: "vlookup-trap", world: 3, icon: "🪤", title: "The VLOOKUP trap",
        story: "Someone left out the last part of the formula in F2, and the price it shows is wrong. When you leave it out, VLOOKUP assumes the list is sorted and guesses.",
        goal: "Fix F2 so it shows the price of the code in E2, and still works for any code.",
        hint: "Add ,FALSE at the end: =VLOOKUP(E2,A2:C7,3,FALSE). The code list is not sorted, so only an exact match is safe.",
        learned: "If you leave out the last argument, VLOOKUP does an approximate match, which only works on a list sorted from small to large. For exact lookups always type FALSE.",
        quiz: q("VLOOKUP without the last argument does…", "An approximate match that expects a sorted list", "An exact match", "Nothing"),
        build: (seed) => {
            const r = rng(seed * 13 + 19);
            const codes = [305, 101, 240, 418, 150, 372];
            const prices = codes.map(() => r.int(2, 40) * 5);
            const k = seed === VISIBLE ? 2 : r.int(0, 5);
            return {
                data: merge(head(1, ["Code", "Item", "Price"]), col("A", 2, codes), col("B", 2, ITEMS.slice(0, 6)), col("C", 2, prices), { E1: "Code", E2: String(codes[k]), F1: "Price" }),
                prefill: { F2: "=VLOOKUP(E2,A2:C7,3)" },
                expect: { F2: prices[k] },
            };
        },
        solve: (b) => set(b, { F2: "=VLOOKUP(E2,A2:C7,3,FALSE)" }),
    },
    {
        id: "vlookup-approx", world: 3, icon: "🪜", title: "Approximate match: brackets",
        story: "A bonus rate depends on the sales bracket: 0, 1000, 5000, 10000 and 20000 and up. Here an approximate match is exactly what you want, because the brackets are sorted.",
        goal: "Fill E2:E7 with the bonus rate of each sale in column D, using the bracket table A2:B6.",
        hint: "In E2: =VLOOKUP(D2,$A$2:$B$6,2,TRUE). TRUE finds the biggest bracket that is not above the sale. Pin the table with $ before you fill down.",
        learned: "With TRUE, VLOOKUP finds the largest value that is less than or equal to what you look up. The first column must be sorted. A value below the first bracket gives #N/A.",
        quiz: q("VLOOKUP(5000,A2:B6,2,TRUE) and a bracket starts at 5000. Which row?", "The 5000 row", "The 1000 row", "#N/A"),
        build: (seed) => {
            const r = rng(seed * 13 + 20);
            const rates = r.pick([[0, 0.02, 0.05, 0.08, 0.1], [0, 0.01, 0.03, 0.06, 0.09], [0, 0.015, 0.04, 0.07, 0.12]]);
            const from = [0, 1000, 5000, 10000, 20000];
            const sales = [5000, 999, ...rows(0, 3).map(() => r.int(100, 30000))];
            const expect: Record<string, Val> = {};
            sales.forEach((s, i) => (expect[`E${i + 2}`] = rates[from.filter((f) => f <= s).length - 1]));
            return { data: merge(head(1, ["From", "Rate"]), col("A", 2, from), col("B", 2, rates), { D1: "Sales", E1: "Bonus rate" }, col("D", 2, sales)), formats: Object.fromEntries(rows(2, 6).map((n) => [`B${n}`, pct(1)])), expect };
        },
        solve: (b) => {
            b.sheet.set("E2", "=VLOOKUP(D2,$A$2:$B$6,2,TRUE)");
            b.fill("E2", "E2:E7");
        },
    },
    {
        id: "index-match", world: 3, icon: "🧭", title: "INDEX and MATCH",
        story: "VLOOKUP only looks to the right of the first column. Here the ID is on the left of the name, and you know the name.",
        goal: "In F2 find the ID of the person named in E2.",
        hint: "Type =INDEX(A2:A7,MATCH(E2,B2:B7,0)). MATCH finds the position of the name. INDEX returns the ID at that position.",
        learned: "MATCH(what, list, 0) gives the position. INDEX(list, position) gives the value at that position. Together they can look in any direction.",
        quiz: q("MATCH(\"Eli\",B2:B7,0) returns…", "The position of Eli in the list", "The text Eli", "The row of the sheet"),
        uses: /INDEX\(.*MATCH\(/i, usesWhy: "Use INDEX together with MATCH here.",
        build: (seed) => {
            const r = rng(seed * 13 + 21);
            const names = r.shuffle(NAMES).slice(0, 6);
            const ids = r.shuffle([1001, 1002, 1003, 1004, 1005, 1006]);
            const k = r.int(0, 5);
            return { data: merge(head(1, ["ID", "Name", "City"]), col("A", 2, ids), col("B", 2, names), col("C", 2, ["Oslo", "Rome", "Paris", "Lima", "Cairo", "Kyoto"]), { E1: "Name", E2: names[k], F1: "ID" }), expect: { F2: ids[k] } };
        },
        solve: (b) => set(b, { F2: "=INDEX(A2:A7,MATCH(E2,B2:B7,0))" }),
    },
    {
        id: "xlookup", world: 3, icon: "🆕", title: "XLOOKUP",
        story: "XLOOKUP is the newer, friendlier lookup. It is exact by default, and it can show your own message when nothing is found.",
        goal: 'F2: the item for the code in E2. F3: the item for the code in E3, or "Unknown" when the code is not in the list.',
        hint: 'F2: =XLOOKUP(E2,A2:A7,B2:B7,"Unknown")   then fill down to F3.',
        learned: "XLOOKUP(what, look_in, return_from, [if_not_found]). No column numbers to count, and it is exact by default.",
        quiz: q("What is the 4th argument of XLOOKUP for?", "What to show when nothing is found", "Which column to return", "Sorting"),
        uses: /XLOOKUP\(/i,
        build: (seed) => {
            const r = rng(seed * 13 + 22);
            const codes = r.shuffle(["K1", "K2", "K3", "K4", "K5", "K6"]);
            const k = r.int(0, 5);
            return { data: merge(head(1, ["Code", "Item"]), col("A", 2, codes), col("B", 2, ITEMS.slice(0, 6)), { E1: "Code", E2: codes[k], E3: "ZZ9", F1: "Item" }), expect: { F2: ITEMS[k], F3: "Unknown" } };
        },
        solve: (b) => {
            b.sheet.set("F2", '=XLOOKUP(E2,A2:A7,B2:B7,"Unknown")');
            b.fill("F2", "F2:F3");
        },
    },
    {
        id: "spill", world: 3, icon: "🌊", title: "Formulas that spill",
        story: "Some newer functions return many values. They spill into the cells below, as long as those cells are empty.",
        goal: "In D2 list each region once, sorted A to Z, with one formula.",
        hint: "Type =SORT(UNIQUE(A2:A13)) in D2. UNIQUE removes repeats. SORT puts them in order. Keep D3:D5 empty.",
        learned: "UNIQUE, SORT and FILTER return a whole list that spills down. If something is in the way you get #SPILL!.",
        quiz: q("Why do you see #SPILL!?", "Something is in the way of the result", "The list is too long to sort", "The formula is typed in lower case"),
        uses: /UNIQUE\(/i,
        build: (seed) => {
            const r = rng(seed * 13 + 23);
            const names = r.shuffle(["East", "North", "South", "West", "Central", "Coast"]).slice(0, 4);
            const list = rows(0, 11).map((i) => names[i % 4]);
            const shuffled = seed === VISIBLE ? [2, 0, 3, 1, 0, 2, 1, 3, 3, 1, 0, 2].map((i) => names[i]) : r.shuffle(list);
            const sorted = [...names].sort();
            return { data: merge(head(1, ["Region"]), col("A", 2, shuffled), { D1: "Regions" }), expect: Object.fromEntries(sorted.map((n, i) => [`D${i + 2}`, n])), spilled: ["D3", "D4", "D5"] };
        },
        solve: (b) => set(b, { D2: "=SORT(UNIQUE(A2:A13))" }),
    },

    // ===== World 4: text and dates =====
    {
        id: "clean-names", world: 4, icon: "🧹", title: "Clean messy names",
        story: "Names were typed with extra spaces and odd capitals: \"  aNNa   SMITH \". Clean them.",
        goal: "In B2:B7 write each name with single spaces and a capital letter on each word.",
        hint: "Type =PROPER(TRIM(A2)) in B2 and fill down. TRIM fixes spaces. PROPER fixes capitals.",
        learned: "TRIM removes extra spaces (also between words). PROPER, UPPER and LOWER change capitals. You can put one function inside another.",
        quiz: q("What does TRIM(\"  a   b \") return?", '"a b"', '"a   b"', '"ab"'),
        build: (seed) => {
            const r = rng(seed * 7 + 24);
            const first = ["ana", "ben", "chen", "dina", "eli", "farah", "gus", "hana"];
            const last = ["smith", "jones", "lee", "khan", "garcia", "novak", "brown"];
            const clean: string[] = [];
            const messy: string[] = [];
            for (let i = 0; i < 6; i++) {
                const f = r.pick(first);
                const l = r.pick(last);
                clean.push(`${f[0].toUpperCase()}${f.slice(1)} ${l[0].toUpperCase()}${l.slice(1)}`);
                const sp = (n: number) => " ".repeat(r.int(1, n));
                const odd = (s: string) => r.pick([s.toUpperCase(), s.toLowerCase(), s[0] + s.slice(1).toUpperCase()]);
                messy.push(`${sp(2)}${odd(f)}${sp(3)}${odd(l)}${sp(2)}`);
            }
            return { data: merge(head(1, ["Messy", "Clean"]), col("A", 2, messy)), expect: Object.fromEntries(clean.map((c, i) => [`B${i + 2}`, c])) };
        },
        solve: (b) => {
            b.sheet.set("B2", "=PROPER(TRIM(A2))");
            b.fill("B2", "B2:B7");
        },
    },
    {
        id: "split-code", world: 4, icon: "✂", title: "Split a code",
        story: "Codes look like PARIS-305: a city, a dash, and a number. The city names have different lengths, so LEFT(A2,3) is not enough.",
        goal: "B2:B7: the city part. C2:C7: the number part, as a real number. Fill both down.",
        hint: 'B2: =LEFT(A2,FIND("-",A2)-1)   C2: =VALUE(MID(A2,FIND("-",A2)+1,10)). FIND tells you where the dash is.',
        learned: "FIND(text, in_text) gives the position. LEFT and MID cut the text. VALUE turns text that looks like a number into a number.",
        quiz: q('FIND("-","NY-12") returns…', "3", "2", "-"),
        build: (seed) => {
            const r = rng(seed * 7 + 25);
            const cities = r.shuffle(["NY", "LON", "PARIS", "ROME", "OSLO", "BERN", "LIMA"]).slice(0, 6);
            const nums = cities.map(() => r.int(100, 9999));
            const expect: Record<string, Val> = {};
            cities.forEach((c, i) => {
                expect[`B${i + 2}`] = c;
                expect[`C${i + 2}`] = nums[i];
            });
            return { data: merge(head(1, ["Code", "City", "Number"]), col("A", 2, cities.map((c, i) => `${c}-${nums[i]}`)), {}), expect };
        },
        solve: (b) => {
            set(b, { B2: '=LEFT(A2,FIND("-",A2)-1)', C2: '=VALUE(MID(A2,FIND("-",A2)+1,10))' });
            b.fill("B2:C2", "B2:C7");
        },
    },
    {
        id: "make-dates", world: 4, icon: "📅", title: "Dates are numbers",
        story: "Year, month and day sit in three columns. A date in a sheet is really a counting number (days since 1 Jan 1900), shown nicely. For example 1 Jan 2024 is 45292.",
        goal: "D2:D6: build the date with DATE. E2:E6: the weekday name (like Monday) with TEXT. Fill down.",
        hint: 'D2: =DATE(A2,B2,C2)   E2: =TEXT(D2,"dddd"). The format code "dddd" means the full weekday name.',
        learned: "DATE(year, month, day) builds a date number. TEXT(date, \"dddd\") shows the weekday, \"mmm\" the month name, \"yyyy-mm-dd\" a full date. (Excel even counts a 29 February 1900 that never existed, so serial 60 is that day. It is kept for old files.)",
        quiz: q("What is a date inside a sheet?", "A number of days since 1 Jan 1900", "A piece of text", "Three separate numbers"),
        build: (seed) => {
            const r = rng(seed * 7 + 26);
            const ds = rows(0, 4).map(() => ({ y: r.int(2023, 2025), m: r.int(1, 12), d: r.int(1, 28) }));
            const expect: Record<string, Val> = {};
            ds.forEach((x, i) => {
                const s = serial(x.y, x.m, x.d);
                expect[`D${i + 2}`] = s;
                expect[`E${i + 2}`] = DAYNAMES[dow(s)];
            });
            return { data: merge(head(1, ["Year", "Month", "Day", "Date", "Weekday"]), col("A", 2, ds.map((x) => x.y)), col("B", 2, ds.map((x) => x.m)), col("C", 2, ds.map((x) => x.d))), expect };
        },
        solve: (b) => {
            set(b, { D2: "=DATE(A2,B2,C2)", E2: '=TEXT(D2,"dddd")' });
            b.fill("D2:E2", "D2:E6");
            b.format("D2:D6", { kind: "date" });
        },
    },
    {
        id: "date-diff", world: 4, icon: "⏳", title: "Days, work days and TODAY",
        story: "Because dates are numbers, you can subtract them. The sheet's TODAY() is set to 15 June 2024 in this lesson so the answers stay the same.",
        goal: "D: days from start to deadline. E: work days (Mon to Fri) between them, both included. F: days left from today. Fill down to row 5.",
        hint: "D2: =C2-B2   E2: =NETWORKDAYS(B2,C2)   F2: =C2-TODAY()",
        learned: "Subtract dates to get days. NETWORKDAYS counts Monday to Friday. TODAY() is today's date and changes every day.",
        quiz: q("What does =C2-TODAY() give when the deadline is in the future?", "A positive number of days left", "A date", "#VALUE!"),
        build: (seed) => {
            const r = rng(seed * 7 + 27);
            const rowsD = rows(0, 3).map(() => {
                const start = serial(2024, 6, 1) + r.int(0, 20);
                return { start, end: start + r.int(5, 40) };
            });
            const expect: Record<string, Val> = {};
            rowsD.forEach((x, i) => {
                let n = 0;
                for (let s = x.start; s <= x.end; s++) if (dow(s) >= 1 && dow(s) <= 5) n++;
                expect[`D${i + 2}`] = x.end - x.start;
                expect[`E${i + 2}`] = n;
                expect[`F${i + 2}`] = x.end - 45458;
            });
            const formats = Object.fromEntries(rows(2, 5).flatMap((n) => [[`B${n}`, { kind: "date" } as NumFmt], [`C${n}`, { kind: "date" } as NumFmt]]));
            return { data: merge(head(1, ["Task", "Start", "Deadline", "Days", "Work days", "Days left"]), col("A", 2, ["Plan", "Build", "Test", "Ship"]), col("B", 2, rowsD.map((x) => x.start)), col("C", 2, rowsD.map((x) => x.end))), formats, expect };
        },
        solve: (b) => {
            set(b, { D2: "=C2-B2", E2: "=NETWORKDAYS(B2,C2)", F2: "=C2-TODAY()" });
            b.fill("D2:F2", "D2:F5");
        },
    },

    // ===== World 5: money =====
    {
        id: "pmt", world: 5, icon: "🏦", title: "PMT: the monthly loan payment",
        story: "You borrow money and pay it back every month. The bank gives a yearly rate and a number of years.",
        goal: "In B4 show the monthly payment as a positive number.",
        hint: "Type =-PMT(B2/12,B3*12,B1). Divide the yearly rate by 12 and multiply the years by 12. PMT is negative (money you pay out), so put a minus in front.",
        learned: "PMT(rate_per_period, number_of_periods, loan). Use the same period for both: monthly means rate/12 and years*12. Money you pay out is negative.",
        quiz: q("PMT(5%/12,60,10000) is about -188.71. Why negative?", "It is money you pay out", "The rate is too low", "It is an error"),
        uses: /PMT\(/i,
        build: (seed) => {
            const r = rng(seed * 9 + 28);
            const loan = r.int(5, 30) * 1000;
            const rate = r.pick([0.04, 0.05, 0.06, 0.075, 0.09]);
            const years = r.int(2, 6);
            const i = rate / 12;
            const n = years * 12;
            return { data: { A1: "Loan", B1: String(loan), A2: "Yearly rate", B2: String(rate), A3: "Years", B3: String(years), A4: "Monthly payment" }, formats: { B1: { kind: "currency", dp: 0 }, B2: pct(1) }, expect: { B4: (loan * i) / (1 - (1 + i) ** -n) } };
        },
        solve: (b) => set(b, { B4: "=-PMT(B2/12,B3*12,B1)" }),
    },
    {
        id: "fv", world: 5, icon: "🐷", title: "FV: saving every month",
        story: "You put the same amount in a savings account each month. How much do you have at the end?",
        goal: "In B4 show the savings at the end as a positive number.",
        hint: "Type =FV(B2/12,B3*12,-B1). The deposit is money you pay out, so it is negative inside FV. Then FV returns a positive amount.",
        learned: "FV(rate_per_period, periods, payment). Payments you make are negative, and the money you get back is positive.",
        quiz: q("In FV, what sign should a monthly deposit have?", "Negative (money going out)", "Positive", "It does not matter"),
        uses: /FV\(/i,
        build: (seed) => {
            const r = rng(seed * 9 + 29);
            const pay = r.int(2, 10) * 50;
            const rate = r.pick([0.03, 0.04, 0.05, 0.06]);
            const years = r.int(2, 10);
            const i = rate / 12;
            const n = years * 12;
            return { data: { A1: "Saved each month", B1: String(pay), A2: "Yearly rate", B2: String(rate), A3: "Years", B3: String(years), A4: "At the end" }, formats: { B2: pct(0) }, expect: { B4: (pay * ((1 + i) ** n - 1)) / i } };
        },
        solve: (b) => set(b, { B4: "=FV(B2/12,B3*12,-B1)" }),
    },
    {
        id: "budget", world: 5, icon: "🧾", title: "A monthly budget",
        story: "Income is in B1. Six costs sit below it. How much is left, and how big is each cost as a share of the total?",
        goal: "B9: total spent. B10: money left. C3:C8: each cost ÷ the total, shown as a percent.",
        hint: "B9: =SUM(B3:B8)   B10: =B1-B9   C3: =B3/$B$9, fill down, then choose the % format for C3:C8 (select them and pick Percent in the toolbar).",
        learned: "Pin the total with $B$9 so every share divides by the same number. Percent format shows 0.25 as 25%. The value is still 0.25.",
        quiz: q("A cell holds 0.25 and has the Percent format. It shows…", "25%", "0.25%", "2500%"),
        build: (seed) => {
            const r = rng(seed * 9 + 30);
            const costs = [r.int(8, 15) * 100, r.int(3, 8) * 100, r.int(1, 4) * 100, r.int(1, 4) * 100, r.int(1, 3) * 100, r.int(1, 3) * 100];
            const total = costs.reduce((s, x) => s + x, 0);
            const income = total + r.int(3, 12) * 100;
            const expect: Record<string, Val> = { B9: total, B10: income - total };
            costs.forEach((c, i) => (expect[`C${i + 3}`] = c / total));
            return { data: merge({ A1: "Income", B1: String(income), A2: "Item", B2: "Cost", C2: "Share", A9: "Total spent", A10: "Left" }, col("A", 3, ["Rent", "Food", "Transport", "Phone", "Fun", "Other"]), col("B", 3, costs)), expect };
        },
        extra: (b) => {
            for (let n = 3; n <= 8; n++) if (b.sheet.fmt(`C${n}`)?.kind !== "percent") return "Format C3:C8 as Percent: select them and press the % button in the toolbar.";
            return null;
        },
        solve: (b) => {
            set(b, { B9: "=SUM(B3:B8)", B10: "=B1-B9", C3: "=B3/$B$9" });
            b.fill("C3", "C3:C8");
            b.format("C3:C8", pct(0));
        },
    },

    // ===== World 6: tables =====
    {
        id: "formats", world: 6, icon: "💲", title: "Number formats",
        story: "A number is just a number. The format decides how it looks: currency, percent, date.",
        goal: "Format B2:B6 as Currency, C2:C6 as Percent and D2:D6 as Date.",
        hint: "Select the cells, then pick the format in the toolbar menu (General / Number / Currency / Percent / Date).",
        learned: "Formats change how a cell looks, not what it holds. 0.15 with Percent shows 15%. A date is a number with the Date format.",
        quiz: q("Does the Percent format change the number inside the cell?", "No, only how it is shown", "Yes, it multiplies by 100", "Yes, it turns it into text"),
        build: (seed) => {
            const r = rng(seed * 3 + 31);
            return { data: merge(head(1, ["Item", "Price", "Discount", "Added"]), col("A", 2, ITEMS.slice(0, 5)), col("B", 2, rows(0, 4).map(() => r.int(5, 99) + 0.5)), col("C", 2, rows(0, 4).map(() => r.int(1, 8) / 20)), col("D", 2, rows(0, 4).map(() => serial(2024, r.int(1, 6), r.int(1, 28))))) };
        },
        extra: (b) => {
            const bad = (cells: string, kind: string, name: string) => {
                const g = parseRange(cells)!;
                for (let n = g.r1; n <= g.r2; n++) if (b.sheet.fmt(addr(g.c1, n))?.kind !== kind) return `${cells} should be ${name}. Cell ${addr(g.c1, n)} is not.`;
                return null;
            };
            return bad("B2:B6", "currency", "Currency") ?? bad("C2:C6", "percent", "Percent") ?? bad("D2:D6", "date", "Date");
        },
        solve: (b) => {
            b.format("B2:B6", { kind: "currency", dp: 2 });
            b.format("C2:C6", { kind: "percent", dp: 0 });
            b.format("D2:D6", { kind: "date" });
        },
    },
    {
        id: "sort", world: 6, icon: "↕", title: "Sort a table",
        story: "Who sold the most? A sorted table tells you at a glance. Sorting moves whole rows, so every name stays with its sales.",
        goal: "Sort the table so the highest Sales come first.",
        hint: "Click any cell in the Sales column, then press the Z→A sort button in the toolbar.",
        learned: "Sorting moves whole rows together. Click a cell in the column you want to sort by. Keep the header row on top.",
        quiz: q("What happens to the names when you sort the Sales column?", "They move with their sales", "They stay where they are", "They are deleted"),
        build: (seed) => {
            const r = rng(seed * 3 + 32);
            const sales = r.shuffle([120, 340, 95, 410, 280, 60, 505, 199]);
            return { data: merge(head(1, ["Name", "Sales"]), col("A", 2, NAMES.slice(0, 8)), col("B", 2, sales)) };
        },
        extra: (b) => {
            const orig = new Map(NAMES.slice(0, 8).map((n, i) => [n, i]));
            const want = new Map<string, number>();
            const d = RAW.find((x) => x.id === "sort")!.build(VISIBLE).data;
            NAMES.slice(0, 8).forEach((n, i) => want.set(n, Number(d[`B${i + 2}`])));
            const got: [string, number][] = rows(2, 9).map((n) => [String(b.sheet.value(`A${n}`)), Number(b.sheet.value(`B${n}`))]);
            if (got.some(([n, s]) => !orig.has(n) || want.get(n) !== s)) return "A name has lost its sales. Sort with the Sort buttons so whole rows move together.";
            for (let i = 1; i < got.length; i++) if (got[i][1] > got[i - 1][1]) return "The sales are not in order from biggest to smallest yet.";
            return null;
        },
        solve: (b) => void b.sort("B2", false),
    },
    {
        id: "filter", world: 6, icon: "🔍", title: "Filter a table",
        story: "A filter hides the rows you do not need. The data is still there.",
        goal: "Show only the rows where Region is North.",
        hint: "Open the 🔍 Filter tab under the grid: pick the Region column, type North, and press Apply.",
        learned: "A filter hides rows that do not match. Clear it to see everything again. You can type criteria like North or >300.",
        quiz: q("Does a filter delete the hidden rows?", "No, it only hides them", "Yes", "Only if you save"),
        build: (seed) => {
            const r = rng(seed * 3 + 33);
            const reg = ["North", "South", "North", "East", "West", "North", "South", "East", "North"];
            return { data: merge(head(1, ["Region", "Rep", "Sales"]), col("A", 2, reg), col("B", 2, NAMES.slice(0, 9)), col("C", 2, reg.map(() => r.int(5, 60) * 10))) };
        },
        extra: (b) => {
            if (!b.filters.length) return "Set a filter first: pick Region, type North, press Apply.";
            const hid = b.hidden();
            const d = RAW.find((x) => x.id === "filter")!.build(VISIBLE).data;
            for (let n = 2; n <= 10; n++) {
                const north = d[`A${n}`] === "North";
                if (north && hid.has(n - 1)) return `The row for ${d[`B${n}`]} (North) is hidden, but it should be visible.`;
                if (!north && !hid.has(n - 1)) return `The row for ${d[`B${n}`]} (${d[`A${n}`]}) is still visible. Only North should show.`;
            }
            return null;
        },
        solve: (b) => b.filter("A1:C10", 0, "North"),
    },
    {
        id: "cf", world: 6, icon: "🎨", title: "Conditional formatting",
        story: "Colour makes big numbers jump out. A rule colours cells for you, and updates when the numbers change.",
        goal: "Colour every Sales cell (B2:B11) that is greater than 500. Cells that are 500 or less stay plain.",
        hint: "Open the 🎨 Rules tab under the grid, choose Greater than, type 500, pick a colour, and press Add rule. Use the range B2:B11.",
        learned: "A conditional formatting rule colours cells that match a test. Greater than 500 does not include 500 itself.",
        quiz: q("A rule says greater than 500. What happens to a cell with 500?", "It is not coloured", "It is coloured", "It is deleted"),
        build: (seed) => {
            const r = rng(seed * 3 + 34);
            const v = r.shuffle([500, 120, 640, 480, 910, 355, 505, 250, 700, 90]);
            return { data: merge(head(1, ["Rep", "Sales"]), col("A", 2, NAMES.slice(0, 10)), col("B", 2, v)) };
        },
        extra: (b) => {
            if (!b.cf.length) return "Add a rule in the 🎨 Rules tab.";
            for (let n = 2; n <= 11; n++) {
                const v = Number(b.sheet.value(`B${n}`));
                const c = cfColor(b.sheet, b.cf, `B${n}`, 1, n - 1);
                if (v > 500 && !c) return `B${n} (${v}) should be coloured.`;
                if (v <= 500 && c) return `B${n} (${v}) should stay plain.`;
                if (cfColor(b.sheet, b.cf, `A${n}`, 0, n - 1)) return "Only the Sales column should be coloured, not the names.";
            }
            return null;
        },
        solve: (b) => void b.cf.push({ kind: "gt", range: "B2:B11", value: 500, color: "#fecaca" }),
    },
    {
        id: "validation", world: 6, icon: "🔒", title: "Data validation: a drop-down list",
        story: "People type \"done\", \"Done \" and \"finished\" in the same column. A list rule only lets them pick from allowed words.",
        goal: "Allow only Open, Done or Waiting in B2:B9.",
        hint: "Open the 🎨 Rules tab, find Data validation, type Open, Done, Waiting (with commas), set the range B2:B9, and press Add list.",
        learned: "A validation list limits what can be typed. Then counts and filters work, because every value is spelled the same.",
        quiz: q("Why use a list for a Status column?", "Everyone spells values the same way", "It makes the sheet faster", "It hides the column"),
        build: (seed) => {
            const r = rng(seed * 3 + 35);
            return { data: merge(head(1, ["Task", "Status"]), col("A", 2, ["Plan", "Design", "Build", "Test", "Docs", "Ship", "Review", "Party"]), col("B", 2, rows(0, 7).map(() => r.pick(["Open", "Done", "Waiting"])))) };
        },
        extra: (b) => {
            for (let n = 2; n <= 9; n++) {
                const l = dvList(b.dv, 1, n - 1);
                if (!l) return `B${n} has no list rule yet. The range should be B2:B9.`;
                if ([...l].map((x) => x.toLowerCase()).sort().join() !== "done,open,waiting") return "The list should be exactly Open, Done, Waiting.";
            }
            if (dvAllows(b.dv, 1, 1, "Maybe") || !dvAllows(b.dv, 1, 1, "Done")) return "The rule should accept Done and refuse Maybe.";
            return null;
        },
        solve: (b) => void b.dv.push({ range: "B2:B9", list: ["Open", "Done", "Waiting"] }),
    },

    // ===== World 7: pivot tables and charts =====
    {
        id: "pivot-sum", world: 7, icon: "🧮", title: "Your first pivot table",
        story: "A pivot table summarises a long table in a few clicks, with no formulas.",
        goal: "Build a pivot from A1:D17: Regions down the side, the Sum of Sales as the value.",
        hint: "Open the 🧮 Pivot tab. Source A1:D17, Rows: Region, Columns: (none), Values: Sales, Sum.",
        learned: "A pivot table groups rows by a field and adds up (or counts, or averages) another field. Change the fields and it regroups.",
        quiz: q("What does a pivot table do?", "Groups a table and summarises it", "Sorts a column", "Draws a chart"),
        build: (seed) => ({ data: salesCells(salesRows(seed)) }),
        extra: (b) => pivotCheck(b, "region", null, "sales", "sum", FIELD),
        solve: (b) => void (b.pivot = { source: "A1:D17", row: "Region", value: "Sales", agg: "sum" }),
    },
    {
        id: "pivot-cols", world: 7, icon: "🧩", title: "Pivot: rows and columns",
        story: "Put one field down the side and another across the top. Now you see every region and product at once.",
        goal: "Regions in Rows, Products in Columns, and the Sum of Units as the value.",
        hint: "In the 🧮 Pivot tab: Rows: Region, Columns: Product, Values: Units, Sum.",
        learned: "Rows and Columns make a grid. Each cell adds up the rows that match both. The totals sit on the edge.",
        quiz: q("In a pivot with Region rows and Product columns, one cell shows…", "Units for one region and one product", "All regions together", "The average price"),
        build: (seed) => ({ data: salesCells(salesRows(seed)) }),
        extra: (b) => pivotCheck(b, "region", "product", "units", "sum", FIELD),
        solve: (b) => void (b.pivot = { source: "A1:D17", row: "Region", col: "Product", value: "Units", agg: "sum" }),
    },
    {
        id: "pivot-avg", world: 7, icon: "📐", title: "Pivot: average and count",
        story: "Sum is not the only answer. Sometimes you want the average, or just how many rows.",
        goal: "Products in Rows, and the Average of Sales as the value.",
        hint: "In the 🧮 Pivot tab: Rows: Product, Columns: (none), Values: Sales, Average.",
        learned: "The value can be a Sum, a Count or an Average. Pick the one that answers your question.",
        quiz: q("Which one tells you how many orders each product had?", "Count", "Sum of Sales", "Average of Sales"),
        build: (seed) => ({ data: salesCells(salesRows(seed)) }),
        extra: (b) => pivotCheck(b, "product", null, "sales", "average", FIELD),
        solve: (b) => void (b.pivot = { source: "A1:D17", row: "Product", value: "Sales", agg: "average" }),
    },
    {
        id: "chart-column", world: 7, icon: "📊", title: "A column chart",
        story: "Numbers are good. A picture is faster. Compare six months of sales as columns.",
        goal: "Make a column chart from the month names and the sales, including the header row: A1:B7.",
        hint: "Select A1:B7, open the 📈 Chart tab, pick Column, and press Make chart.",
        learned: "Select the labels and the numbers together, with the header, then insert a chart. The header becomes the name.",
        quiz: q("Which chart is best to compare amounts in different months?", "Column", "Pie", "Table"),
        build: (seed) => {
            const r = rng(seed * 3 + 36);
            return { data: merge(head(1, ["Month", "Sales"]), col("A", 2, ["Jan", "Feb", "Mar", "Apr", "May", "Jun"]), col("B", 2, rows(0, 5).map(() => r.int(20, 90) * 10))) };
        },
        extra: (b) => (!b.chart ? "Make the chart in the 📈 Chart tab." : b.chart.type !== "column" ? "Choose the Column type." : rectStr(parseRange(b.chart.range)!) !== "A1:B7" ? "The range should be A1:B7: the header, the six months and their sales." : null),
        solve: (b) => void b.setChart("column", "A1:B7"),
    },
    {
        id: "chart-line", world: 7, icon: "📈", title: "A line chart",
        story: "A line shows how things change over time. Two lines let you compare visitors and orders.",
        goal: "Make a line chart of both columns of numbers over the months: A1:C7.",
        hint: "Select A1:C7, open the 📈 Chart tab, pick Line, and press Make chart.",
        learned: "Use a line chart for change over time. Every extra column of numbers becomes another line.",
        quiz: q("When is a line chart a good choice?", "To show a change over time", "To show parts of a whole", "To list names"),
        build: (seed) => {
            const r = rng(seed * 3 + 37);
            return { data: merge(head(1, ["Month", "Visitors", "Orders"]), col("A", 2, ["Jan", "Feb", "Mar", "Apr", "May", "Jun"]), col("B", 2, rows(0, 5).map(() => r.int(50, 200) * 10)), col("C", 2, rows(0, 5).map(() => r.int(10, 80) * 10))) };
        },
        extra: (b) => (!b.chart ? "Make the chart in the 📈 Chart tab." : b.chart.type !== "line" ? "Choose the Line type." : rectStr(parseRange(b.chart.range)!) !== "A1:C7" ? "The range should be A1:C7 so both lines are drawn." : null),
        solve: (b) => void b.setChart("line", "A1:C7"),
    },

    // ===== World 8: final project =====
    {
        id: "dashboard", world: 8, icon: "🏆", title: "The sales dashboard",
        story: "The final job: a small dashboard on top of the sales table. Use everything you learned.",
        goal: "G2:G5: total Sales per region (F2:F5 lists the regions). G7: the name of the region with the most sales. G8: the share of North in all sales, shown as a percent. Then add a column chart of F1:G5.",
        hint: 'G2: =SUMIF($A$2:$A$17,F2,$D$2:$D$17) and fill down. G7: =INDEX(F2:F5,MATCH(MAX(G2:G5),G2:G5,0)). G8: =G2/SUM(G2:G5) with the Percent format. Chart: F1:G5, Column.',
        learned: "You combined SUMIF with pinned ranges, INDEX with MATCH, a share with a percent format, and a chart. Change any number in the table and everything updates.",
        quiz: q("Why does the dashboard use formulas and not typed totals?", "It updates when the data changes", "Formulas are faster to type", "Typed numbers are not allowed in a sheet"),
        build: (seed) => {
            const t = salesRows(seed);
            const tot = REGIONS.map((rg) => t.filter((x) => x.region === rg).reduce((s, x) => s + x.sales, 0));
            const best = tot.indexOf(Math.max(...tot));
            const expect: Record<string, Val> = { G7: REGIONS[best], G8: tot[0] / tot.reduce((s, x) => s + x, 0) };
            tot.forEach((x, i) => (expect[`G${i + 2}`] = x));
            return { data: merge(salesCells(t), { F1: "Region", G1: "Sales" }, col("F", 2, REGIONS), { F7: "Best region", F8: "North share" }), expect };
        },
        extra: (b) => {
            if (b.sheet.fmt("G8")?.kind !== "percent") return "Show G8 as a Percent.";
            if (!b.chart || b.chart.type !== "column" || rectStr(parseRange(b.chart.range)!) !== "F1:G5") return "Add a Column chart of F1:G5 in the 📈 Chart tab.";
            return null;
        },
        solve: (b) => {
            b.sheet.set("G2", "=SUMIF($A$2:$A$17,F2,$D$2:$D$17)");
            b.fill("G2", "G2:G5");
            set(b, { G7: "=INDEX(F2:F5,MATCH(MAX(G2:G5),G2:G5,0))", G8: "=G2/SUM(G2:G5)" });
            b.format("G8", pct(0));
            b.setChart("column", "F1:G5");
        },
    },
];

// The right answer is written first. Rotate it so it is not always the first button.
export const missions: SheetMission[] = RAW.map((m, i) => {
    const n = m.quiz.options.length;
    const k = i % n;
    const options = m.quiz.options.map((_, j) => m.quiz.options[(j - k + n) % n]);
    return { ...m, quiz: { question: m.quiz.question, options, answer: (m.quiz.answer + k) % n } };
});

export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);
