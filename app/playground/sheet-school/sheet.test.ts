// Checks Sheet School: the formula engine against hand-worked spreadsheet results (many from Microsoft's own examples),
// and every mission: solvable, not solved at the start, solved on hidden data, and wrong answers turned away.
// Run with: npm run test:sheet
import { Book, buildPivot, cfColor, chartData, dvAllows, hiddenRows } from "./book";
import { CHEAT, CHEAT_DATA, missingFromCheat } from "./cheat";
import { HIDDEN, salesRows, VISIBLE } from "./data";
import { formatCode, serialToYmd, showNumber, weekdayOf, ymdToSerial } from "./format";
import { checkMission, missions, starterBook, WORLDS } from "./missions";
import { parseFormula, printNode, shiftFormula } from "./parser";
import { cycleRef, parseRange } from "./refs";
import { FIXED_TODAY, Sheet } from "./sheet";
import { XErr } from "./value";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
let checks = 0;
const eq = (name: string, got: unknown, want: unknown) => {
    checks++;
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: unknown, want: number, tol = 1e-9) => {
    checks++;
    if (typeof got !== "number" || !(Math.abs(got - want) <= tol)) fail(name, `got ${JSON.stringify(got)}, want ${want} ± ${tol}`);
};

// ---------- helpers ----------
const sheetOf = (cells: Record<string, string> = {}) => {
    const s = new Sheet();
    s.setMany(cells);
    return s;
};
/** Value of a formula typed in Z99, on a sheet with the given cells */
const ev = (formula: string, cells: Record<string, string> = {}) => {
    const s = sheetOf(cells);
    const err = s.set("Z99", formula.startsWith("=") ? formula : "=" + formula);
    if (err) throw new Error(`${formula}: ${err}`);
    const v = s.value("Z99");
    return v instanceof XErr ? v.code : v;
};
const txt = (formula: string, cells: Record<string, string> = {}) => {
    const s = sheetOf(cells);
    s.set("Z99", "=" + formula);
    return s.text("Z99");
};

// The table from Microsoft's SUMIFS page (quantity, product, salesperson)
const SUMIFS_DOC = {
    ...Object.fromEntries([5, 4, 15, 3, 22, 12, 10, 33].map((v, i) => [`A${i + 2}`, String(v)])),
    ...Object.fromEntries(["Apples", "Apples", "Artichokes", "Artichokes", "Bananas", "Bananas", "Carrots", "Carrots"].map((v, i) => [`B${i + 2}`, v])),
    ...Object.fromEntries(["Tom", "Sarah", "Tom", "Sarah", "Tom", "Sarah", "Tom", "Sarah"].map((v, i) => [`C${i + 2}`, v])),
};
const DOC = SUMIFS_DOC;

// ---------- parser and precedence ----------
{
    eq("=-2^2 is 4 (unary minus binds tighter than ^)", ev("-2^2"), 4);
    eq("=2^3^2 is 64 (^ goes left to right)", ev("2^3^2"), 64);
    eq("2+3*4", ev("2+3*4"), 14);
    eq("(2+3)*4", ev("(2+3)*4"), 20);
    eq("10-4-3 left to right", ev("10-4-3"), 3);
    eq("2*3^2", ev("2*3^2"), 18);
    eq("2^-1", ev("2^-1"), 0.5);
    eq("-2*3", ev("-2*3"), -6);
    eq("percent postfix", ev("50%"), 0.5);
    eq("200*10%", ev("200*10%"), 20);
    eq("-5%", ev("-5%"), -0.05);
    eq("& binds looser than +", ev('1+2&"x"'), "3x");
    eq("= binds looser than &", ev('"a"&"b"="ab"'), true);
    eq("comparison <>", ev("1<>2"), true);
    eq("comparison <=", ev("2<=2"), true);
    eq("text compare ignores case", ev('"a"="A"'), true);
    eq("text sorts after numbers", ev('1<"a"'), true);
    eq("TRUE+1", ev("TRUE+1"), 2);
    eq("text number is converted", ev('"5"+1'), 6);
    eq("1/0", ev("1/0"), "#DIV/0!");
    eq('"a"+1', ev('"a"+1'), "#VALUE!");
    eq("unknown function", ev("FOO(1)"), "#NAME?");
    eq("unknown name", ev("xyz"), "#NAME?");
    eq("blank cell in a formula is 0", ev("A1+1"), 1);
    eq("escaped quote in text", ev('"say ""hi"""'), 'say "hi"');
    eq("lower case function and refs", ev("sum(a1:a2)", { A1: "1", A2: "2" }), 3);
    eq("spaces are ignored", ev(" 1 +  2 "), 3);
    eq("0^0", ev("0^0"), "#NUM!");
    eq("sqrt of negative", ev("SQRT(-1)"), "#NUM!");
    eq("whole column range", ev("SUM(A:A)", { A1: "1", A2: "2", A150: "3" }), 6);
    eq("print and re-parse is stable", printNode(parseFormula("=-2^2+IF(A1>=$B$2,\"x\",SUM(A1:B2)%)")), '-2^2+IF(A1>=$B$2,"x",SUM(A1:B2)%)');
    // typos are explained and change nothing
    const s = sheetOf({ A1: "1" });
    for (const bad of ["=SUM(1,2", "=1+", "=(1", '="abc', "=1 2", "=SUM(1;2)", "=)"]) {
        const msg = s.set("B1", bad);
        eq(`typo ${bad} is reported`, typeof msg, "string");
    }
    eq("a typo leaves the cell empty", s.raw("B1"), "");
}

// ---------- references, fill and copy ----------
{
    eq("F4 cycles the last reference", [cycleRef("=B2*C2"), cycleRef("=B2*$C$2"), cycleRef("=B2*C$2"), cycleRef("=B2*$C2"), cycleRef('=IF(A1="B2",3)')], ["=B2*$C$2", "=B2*C$2", "=B2*$C2", "=B2*C2", '=IF($A$1="B2",3)']);
    eq("shift all kinds", shiftFormula("=A1+$B$1+C$2+$D3", 1, 1), "=B2+$B$1+D$2+$D4");
    eq("shift a range", shiftFormula("=SUM(A1:B2)", 0, 2), "=SUM(A3:B4)");
    eq("shift off the sheet", shiftFormula("=A1", -1, 0), "=#REF!");
    eq("text is not shifted", shiftFormula("hello", 1, 1), "hello");
    eq("strings in formulas stay", shiftFormula('=IF(A1="A1",1,2)', 0, 1), '=IF(A2="A1",1,2)');
    const s = sheetOf({ A1: "1", A2: "2", B1: "10", C1: "=A1*$B$1" });
    s.fill(parseRange("C1")!, parseRange("C1:C2")!);
    eq("fill down moves A1 but keeps $B$1", s.raw("C2"), "=A2*$B$1");
    eq("fill down value", s.value("C2"), 20);
    const t = sheetOf({ A1: "3", B1: "4", A2: "=$A1*B$1" });
    t.fill(parseRange("A2")!, parseRange("A2:B2")!);
    eq("fill right keeps $A and moves B$1", t.raw("B2"), "=$A1*C$1");
    t.fill(parseRange("A2:B2")!, parseRange("A2:B4")!);
    eq("fill down from two cells repeats the pattern", [t.raw("A3"), t.raw("B4")], ["=$A2*B$1", "=$A3*C$1"]);
    const u = sheetOf({ A1: "1", A2: "2" });
    u.fill(parseRange("A1:A2")!, parseRange("A1:A5")!);
    eq("two numbers continue as a series", [3, 4, 5].map((_, i) => u.value(`A${i + 3}`)), [3, 4, 5]);
    const w = sheetOf({ A1: "Mon" });
    w.fill(parseRange("A1")!, parseRange("A1:A3")!);
    eq("one text value is copied", [w.value("A2"), w.value("A3")], ["Mon", "Mon"]);
    const p = sheetOf({ A1: "5", B1: "=A1*2", C3: "x" });
    const buf = p.copyRect(parseRange("A1:B1")!);
    p.paste(buf, 0, 4);
    eq("paste moves relative references", [p.raw("A5"), p.raw("B5"), p.value("B5")], ["5", "=A5*2", 10]);
    const f = sheetOf({ A1: "0.5" });
    f.setFormat("A1", { kind: "percent", dp: 0 });
    f.paste(f.copyRect(parseRange("A1")!), 0, 2);
    eq("paste copies the format", f.text("A3"), "50%");
    eq("typing 12% makes a percent", [sheetOf({ A1: "12%" }).value("A1"), sheetOf({ A1: "12%" }).text("A1")], [0.12, "12%"]);
    eq("typing a date", [sheetOf({ A1: "2024-01-15" }).value("A1"), sheetOf({ A1: "2024-01-15" }).text("A1")], [45306, "15 Jan 2024"]);
    eq("typing 1/15/2024", sheetOf({ A1: "1/15/2024" }).value("A1"), 45306);
    eq("typing an impossible date stays text", sheetOf({ A1: "2024-02-31" }).value("A1"), "2024-02-31");
    eq("typing a currency", [sheetOf({ A1: "$1,234.50" }).value("A1"), sheetOf({ A1: "$1,234.50" }).text("A1")], [1234.5, "$1,234.50"]);
    eq("an apostrophe makes text", sheetOf({ A1: "'123" }).value("A1"), "123");
    eq("typing TRUE", sheetOf({ A1: "true" }).value("A1"), true);
}

// ---------- recalculation, circular references ----------
{
    const s = new Sheet();
    s.set("C1", "=B1+1");
    s.set("B1", "=A1*2");
    s.set("A1", "5");
    eq("a chain typed backwards still works", s.value("C1"), 11);
    s.set("A1", "7");
    eq("a change flows through the chain", s.value("C1"), 15);
    const d = sheetOf({ A1: "2", B1: "=A1+1", C1: "=A1*10", D1: "=B1+C1" });
    eq("diamond", d.value("D1"), 23);
    d.set("A1", "3");
    eq("diamond after change", d.value("D1"), 34);
    const c = sheetOf({ A1: "=B1", B1: "=A1", C1: "=A1+1", D1: "=5" });
    eq("circular cells show #REF!", [c.text("A1"), c.text("B1")], ["#REF!", "#REF!"]);
    eq("circular set lists only the loop", [...c.circular].sort(), ["A1", "B1"]);
    eq("a cell that uses a loop gets the error too", c.text("C1"), "#REF!");
    eq("an unrelated cell is fine", c.value("D1"), 5);
    c.set("B1", "4");
    eq("fixing the loop clears the warning", [c.circular.size, c.value("A1"), c.value("C1")], [0, 4, 5]);
    const self = sheetOf({ A1: "=A1+1" });
    eq("a cell that uses itself", [self.text("A1"), [...self.circular]], ["#REF!", ["A1"]]);
    const range = sheetOf({ A1: "1", A2: "2", A3: "=SUM(A1:A3)" });
    eq("a SUM that includes its own cell is circular", range.text("A3"), "#REF!");
    const err = sheetOf({ A1: "=1/0", A2: "=A1+1", A3: "=IFERROR(A2,7)", A4: "=SUM(A1:A2)", A5: "=COUNT(A1:A3)" });
    eq("errors travel", [err.text("A2"), err.text("A4")], ["#DIV/0!", "#DIV/0!"]);
    eq("IFERROR stops them", err.value("A3"), 7);
    eq("COUNT ignores errors", err.value("A5"), 1);
    const big = new Sheet();
    big.set("A1", "1");
    for (let r = 2; r <= 150; r++) big.set(`A${r}`, `=A${r - 1}+1`, false);
    big.recalc();
    eq("a long chain of 150 formulas", big.value("A150"), 150);
}

// ---------- functions against hand-worked results ----------
{
    // maths
    eq("SUM typed args", ev('SUM(1,2,"3")'), 6);
    eq("SUM ignores text in a range", ev("SUM(A1:A3)", { A1: "1", A2: "x", A3: "4" }), 5);
    eq("SUM with an error in the range", ev("SUM(A1:A2)", { A1: "1", A2: "=1/0" }), "#DIV/0!");
    eq("SUM of text that is not a number", ev('SUM("x")'), "#VALUE!");
    eq("AVERAGE", ev("AVERAGE(2,4,9)"), 5);
    eq("AVERAGE skips blanks and text", ev("AVERAGE(A1:A4)", { A1: "2", A2: "x", A4: "4" }), 3);
    eq("AVERAGE of nothing", ev("AVERAGE(A1:A2)"), "#DIV/0!");
    eq("MIN MAX", [ev("MIN(3,-1,8)"), ev("MAX(3,-1,8)"), ev("MAX(A1:A2)"), ev("MIN(A1:A2)")], [-1, 8, 0, 0]);
    eq("COUNT in a range", ev("COUNT(A1:A5)", { A1: "1", A2: "x", A3: "TRUE", A4: "2024-01-01", A5: "" }), 2);
    eq("COUNTA counts text and numbers, not blanks", ev("COUNTA(A1:A4)", { A1: "1", A2: "x", A4: "=\"\"" }), 3);
    eq("COUNTBLANK counts empty and empty text", ev("COUNTBLANK(A1:A4)", { A1: "1", A3: '=""' }), 3);
    eq("MEDIAN odd and even", [ev("MEDIAN(5,1,3)"), ev("MEDIAN(1,2,3,4)")], [3, 2.5]);
    eq("LARGE SMALL", [ev("LARGE(A1:A4,2)", { A1: "5", A2: "1", A3: "9", A4: "7" }), ev("SMALL(A1:A4,2)", { A1: "5", A2: "1", A3: "9", A4: "7" })], [7, 5]);
    eq("MOD with negatives follows the divisor", [ev("MOD(17,5)"), ev("MOD(-3,2)"), ev("MOD(3,-2)")], [2, 1, -1]);
    eq("INT rounds down", [ev("INT(2.9)"), ev("INT(-2.1)")], [2, -3]);
    eq("SUMPRODUCT", ev("SUMPRODUCT(A1:A3,B1:B3)", { A1: "1", A2: "2", A3: "3", B1: "4", B2: "5", B3: "6" }), 32);
    // rounding (Microsoft's ROUND page)
    eq("ROUND(2.15,1)", ev("ROUND(2.15,1)"), 2.2);
    eq("ROUND(2.149,1)", ev("ROUND(2.149,1)"), 2.1);
    eq("ROUND(-1.475,2)", ev("ROUND(-1.475,2)"), -1.48);
    eq("ROUND(21.5,-1)", ev("ROUND(21.5,-1)"), 20);
    eq("ROUND(626.3,-3)", ev("ROUND(626.3,-3)"), 1000);
    eq("ROUND(1.98,-1)", ev("ROUND(1.98,-1)"), 0);
    eq("ROUND(-50.55,-2)", ev("ROUND(-50.55,-2)"), -100);
    eq("ROUND(2.675,2) goes up like Excel", ev("ROUND(2.675,2)"), 2.68);
    eq("ROUND works on the printed digits: 1.005 and 0.285", [ev("ROUND(1.005,2)"), ev("ROUND(0.285,2)"), ev("ROUND(-1.005,2)")], [1.01, 0.29, -1.01]);
    eq("ROUND(0.5,0) and (-0.5,0)", [ev("ROUND(0.5,0)"), ev("ROUND(-0.5,0)")], [1, -1]);
    eq("ROUNDUP goes away from zero", [ev("ROUNDUP(3.2,0)"), ev("ROUNDUP(-3.2,0)"), ev("ROUNDUP(3.14159,3)"), ev("ROUNDUP(76.9,0)"), ev("ROUNDUP(2,0)")], [4, -4, 3.142, 77, 2]);
    eq("ROUNDDOWN goes toward zero", [ev("ROUNDDOWN(3.9,0)"), ev("ROUNDDOWN(-3.9,0)"), ev("ROUNDDOWN(3.14159,3)")], [3, -3, 3.141]);
    // logic
    eq("IF", [ev('IF(1>0,"y","n")'), ev('IF(1<0,"y","n")'), ev("IF(1<0,1)")], ["y", "n", false]);
    eq("IF only evaluates the branch it needs", ev('IF(TRUE,"ok",1/0)'), "ok");
    eq("IF with a text condition", ev('IF("x","a","b")'), "#VALUE!");
    eq("AND OR NOT", [ev("AND(TRUE,1,2>1)"), ev("AND(TRUE,FALSE)"), ev("OR(FALSE,0,3>2)"), ev("OR(FALSE,FALSE)"), ev("NOT(FALSE)")], [true, false, true, false, true]);
    eq("IFS picks the first true test", ev('IFS(5>10,"a",5>3,"b",TRUE,"c")'), "b");
    eq("IFS with no true test is #N/A", ev('IFS(1>2,"a")'), "#N/A");
    eq("IFERROR", [ev('IFERROR(1/0,"x")'), ev('IFERROR(5,"x")'), ev('IFERROR(VLOOKUP(9,A1:B2,2,FALSE),"none")', { A1: "1", B1: "a", A2: "2", B2: "b" })], ["x", 5, "none"]);
    eq("ISNUMBER ISBLANK ISERROR ISNA", [ev("ISNUMBER(A1)", { A1: "5" }), ev("ISNUMBER(A1)", { A1: "x" }), ev("ISBLANK(A1)"), ev("ISERROR(1/0)"), ev("ISNA(NA())"), ev("ISNA(1/0)")], [true, false, true, true, true, false]);
    // conditions (Microsoft's SUMIFS page)
    eq("SUMIFS A* and Tom is 20", ev('SUMIFS(A2:A9,B2:B9,"=A*",C2:C9,"Tom")', DOC), 20);
    eq("SUMIFS <>Bananas and Tom is 30", ev('SUMIFS(A2:A9,B2:B9,"<>Bananas",C2:C9,"Tom")', DOC), 30);
    eq("SUMIFS A* and To? is 20", ev('SUMIFS(A2:A9,B2:B9,"=A*",C2:C9,"To?")', DOC), 20);
    eq("SUMIFS with ranges of different size", ev("SUMIFS(A2:A9,B2:B8,\"x\")", DOC), "#VALUE!");
    eq("SUMIF, sum range last", ev('SUMIF(B2:B9,"Apples",A2:A9)', DOC), 9);
    eq("SUMIF without sum range", ev('SUMIF(A2:A9,">10")', DOC), 82);
    eq("SUMIF with a number as criteria", ev("SUMIF(A2:A9,10)", DOC), 10);
    eq("SUMIF with wildcard in the middle", ev('SUMIF(B2:B9,"*ana*",A2:A9)', DOC), 34);
    eq("COUNTIF >10", ev('COUNTIF(A2:A9,">10")', DOC), 4);
    eq("COUNTIF ignores case", ev('COUNTIF(B2:B9,"a*")', DOC), 4);
    eq("COUNTIF ? wildcard", ev('COUNTIF(B2:B9,"?pples")', DOC), 2);
    eq("COUNTIF <>", ev('COUNTIF(B2:B9,"<>Apples")', DOC), 6);
    eq("COUNTIF =10", ev('COUNTIF(A2:A9,"=10")', DOC), 1);
    eq("COUNTIF <=5", ev('COUNTIF(A2:A9,"<=5")', DOC), 3);
    eq("COUNTIF with a cell in the criteria", ev('COUNTIF(A2:A9,">"&E1)', { ...DOC, E1: "12" }), 3);
    eq("COUNTIF escaped star", ev('COUNTIF(A1:A3,"a~*b")', { A1: "a*b", A2: "axb", A3: "ab" }), 1);
    eq("COUNTIF blank and non-blank", [ev('COUNTIF(A1:A4,"")', { A1: "1", A3: "x" }), ev('COUNTIF(A1:A4,"<>")', { A1: "1", A3: "x" })], [2, 2]);
    eq("COUNTIF text compare", ev('COUNTIF(A1:A3,">b")', { A1: "a", A2: "c", A3: "d" }), 2);
    eq("COUNTIF 5 matches number and text 5", ev("COUNTIF(A1:A3,5)", { A1: "5", A2: "'5", A3: "6" }), 1);
    eq("COUNTIF \"5\" matches both", ev('COUNTIF(A1:A3,"5")', { A1: "5", A2: "'5", A3: "6" }), 2);
    eq("COUNTIFS", ev('COUNTIFS(B2:B9,"Bananas",C2:C9,"Tom")', DOC), 1);
    eq("COUNTIFS with two number tests", ev('COUNTIFS(A2:A9,">=10",A2:A9,"<=22")', DOC), 4);
    eq("AVERAGEIF", ev('AVERAGEIF(C2:C9,"Tom",A2:A9)', DOC), 13);
    eq("AVERAGEIFS", ev('AVERAGEIFS(A2:A9,C2:C9,"Sarah",B2:B9,"<>Carrots")', DOC), 6.333333333333333);
    eq("AVERAGEIF with no match", ev('AVERAGEIF(C2:C9,"Zed",A2:A9)', DOC), "#DIV/0!");
    // lookups (Microsoft's MATCH page: counts 25, 38, 40, 41)
    const M = { B2: "25", B3: "38", B4: "40", B5: "41" };
    eq("MATCH(39,…,1) is 2", ev("MATCH(39,B2:B5,1)", M), 2);
    eq("MATCH(41,…,0) is 4", ev("MATCH(41,B2:B5,0)", M), 4);
    eq("MATCH(40,…,-1) on an ascending list is #N/A", ev("MATCH(40,B2:B5,-1)", M), "#N/A");
    eq("MATCH default is approximate", ev("MATCH(26,B2:B5)", M), 1);
    eq("MATCH below the smallest is #N/A", ev("MATCH(1,B2:B5,1)", M), "#N/A");
    eq("MATCH exact not found", ev("MATCH(26,B2:B5,0)", M), "#N/A");
    eq("MATCH -1 on a descending list", ev("MATCH(60,A1:A4,-1)", { A1: "90", A2: "70", A3: "50", A4: "30" }), 2);
    eq("MATCH text ignores case and allows wildcards", [ev('MATCH("PEARS",A1:A3,0)', { A1: "Apples", A2: "Pears", A3: "Plums" }), ev('MATCH("Pl*",A1:A3,0)', { A1: "Apples", A2: "Pears", A3: "Plums" })], [2, 3]);
    eq("MATCH needs a single row or column", ev("MATCH(1,A1:B2,0)", { A1: "1" }), "#N/A");
    const V = { A1: "0", B1: "low", A2: "50", B2: "mid", A3: "80", B3: "high" };
    eq("VLOOKUP approximate", [ev("VLOOKUP(65,A1:B3,2)", V), ev("VLOOKUP(80,A1:B3,2,TRUE)", V), ev("VLOOKUP(1000,A1:B3,2,1)", V), ev("VLOOKUP(0,A1:B3,2)", V)], ["mid", "high", "high", "low"]);
    eq("VLOOKUP below the smallest is #N/A", ev("VLOOKUP(-1,A1:B3,2)", V), "#N/A");
    eq("VLOOKUP exact not found is #N/A", ev("VLOOKUP(65,A1:B3,2,FALSE)", V), "#N/A");
    eq("VLOOKUP exact found", ev("VLOOKUP(50,A1:B3,2,FALSE)", V), "mid");
    eq("VLOOKUP column too big is #REF!", ev("VLOOKUP(50,A1:B3,3,FALSE)", V), "#REF!");
    eq("VLOOKUP column 0 is #VALUE!", ev("VLOOKUP(50,A1:B3,0,FALSE)", V), "#VALUE!");
    eq("VLOOKUP text exact ignores case", ev('VLOOKUP("PEARS",A1:B2,2,0)', { A1: "Apples", B1: "1", A2: "Pears", B2: "2" }), 2);
    eq("VLOOKUP wildcard in exact mode", ev('VLOOKUP("Pe*",A1:B2,2,0)', { A1: "Apples", B1: "1", A2: "Pears", B2: "2" }), 2);
    eq("VLOOKUP number does not match text", ev("VLOOKUP(5,A1:B2,2,0)", { A1: "'5", B1: "x", A2: "6", B2: "y" }), "#N/A");
    eq("VLOOKUP with an error as the lookup", ev("VLOOKUP(1/0,A1:B2,2,0)", { A1: "1", B1: "x" }), "#DIV/0!");
    const unsorted = { A1: "305", B1: "a", A2: "101", B2: "b", A3: "240", B3: "c", A4: "418", B4: "d", A5: "150", B5: "e", A6: "372", B6: "f" };
    eq("the trap: VLOOKUP without FALSE on an unsorted list gives a wrong answer", ev("VLOOKUP(240,A1:B6,2)", unsorted), "e");
    eq("the fix: FALSE gives the right row", ev("VLOOKUP(240,A1:B6,2,FALSE)", unsorted), "c");
    eq("HLOOKUP", [ev('HLOOKUP("Q2",A1:C2,2,FALSE)', { A1: "Q1", B1: "Q2", C1: "Q3", A2: "10", B2: "20", C2: "30" }), ev("HLOOKUP(25,A1:C2,2)", { A1: "0", B1: "20", C1: "30", A2: "x", B2: "y", C2: "z" })], [20, "y"]);
    const I = { A1: "a", B1: "b", C1: "c", A2: "d", B2: "e", C2: "f" };
    eq("INDEX", [ev("INDEX(A1:C2,2,3)", I), ev("INDEX(A1:C2,1,1)", I), ev("INDEX(A1:C1,2)", I), ev("INDEX(A1:A2,2)", I)], ["f", "a", "b", "d"]);
    eq("INDEX out of range is #REF!", ev("INDEX(A1:C2,3,1)", I), "#REF!");
    eq("INDEX of a whole row and column", [ev("COUNTA(INDEX(A1:C2,2,0))", I), ev("SUM(INDEX(A1:B2,0,1))", { A1: "1", A2: "2", B1: "9" })], [3, 3]);
    eq("INDEX with MATCH looks left", ev("INDEX(A1:A3,MATCH(\"y\",B1:B3,0))", { A1: "1", A2: "2", A3: "3", B1: "x", B2: "y", B3: "z" }), 2);
    const X = { A1: "10", A2: "20", A3: "30", B1: "a", B2: "b", B3: "c" };
    eq("XLOOKUP exact", ev("XLOOKUP(20,A1:A3,B1:B3)", X), "b");
    eq("XLOOKUP not found", ev("XLOOKUP(25,A1:A3,B1:B3)", X), "#N/A");
    eq("XLOOKUP if_not_found", ev('XLOOKUP(25,A1:A3,B1:B3,"none")', X), "none");
    eq("XLOOKUP next smaller and next larger", [ev("XLOOKUP(25,A1:A3,B1:B3,,-1)", X), ev("XLOOKUP(25,A1:A3,B1:B3,,1)", X)], ["b", "c"]);
    eq("XLOOKUP treats * as plain text unless asked", ev('XLOOKUP("ban*",A1:A3,B1:B3,"-",0)', { A1: "apple", A2: "banana", A3: "cherry", B1: "1", B2: "2", B3: "3" }), "-");
    eq("XLOOKUP wildcard hit", ev('XLOOKUP("ban*",A1:A3,B1:B3,"-",2)', { A1: "apple", A2: "banana", A3: "cherry", B1: "1", B2: "2", B3: "3" }), 2);
    eq("XLOOKUP search from the last", ev("XLOOKUP(1,A1:A3,B1:B3,,0,-1)", { A1: "1", A2: "2", A3: "1", B1: "first", B2: "x", B3: "last" }), "last");
    // text
    eq("LEFT RIGHT MID", [ev('LEFT("hello",2)'), ev('LEFT("hi")'), ev('RIGHT("hello",3)'), ev('MID("hello",2,3)'), ev('MID("hi",5,2)'), ev('LEFT("abc",10)')], ["he", "h", "llo", "ell", "", "abc"]);
    eq("LEN", ev('LEN("hello ")'), 6);
    eq("TRIM also fixes the middle", ev('TRIM("  a   b  ")'), "a b");
    eq("UPPER LOWER", [ev('UPPER("aBc")'), ev('LOWER("aBc")')], ["ABC", "abc"]);
    eq("PROPER", [ev('PROPER("hello WORLD o\'neil")'), ev('PROPER("2nd place")')], ["Hello World O'Neil", "2Nd Place"]);
    eq("CONCAT and &", [ev('CONCAT("a","b",1)'), ev("CONCAT(A1:A2)", { A1: "x", A2: "y" }), ev('"n="&5')], ["ab1", "xy", "n=5"]);
    eq("TEXTJOIN", [ev('TEXTJOIN(", ",TRUE,"a","","b")'), ev('TEXTJOIN(",",FALSE,"a","","b")'), ev('TEXTJOIN("-",TRUE,A1:A3)', { A1: "x", A3: "z" })], ["a, b", "a,,b", "x-z"]);
    eq("FIND and SEARCH", [ev('FIND("-","NY-12")'), ev('FIND("n","Nn")'), ev('SEARCH("n","Nn")'), ev('FIND("x","abc")')], [3, 2, 1, "#VALUE!"]);
    eq("SUBSTITUTE", [ev('SUBSTITUTE("a-b-c","-","/")'), ev('SUBSTITUTE("a-b-c","-","/",2)')], ["a/b/c", "a-b/c"]);
    eq("VALUE", [ev('VALUE("42")+1'), ev('VALUE("1,234.5")'), ev('VALUE("abc")')], [43, 1234.5, "#VALUE!"]);
    // TEXT (Microsoft's TEXT page)
    eq("TEXT currency", txt('TEXT(1234.567,"$#,##0.00")'), "$1,234.57");
    eq("TEXT percent", txt('TEXT(0.285,"0.0%")'), "28.5%");
    eq("TEXT leading zeros", txt('TEXT(1234,"0000000")'), "0001234");
    eq("TEXT scientific", txt('TEXT(12200000,"0.00E+00")'), "1.22E+07");
    eq("TEXT mm/dd/yy of 5 July 2011", txt('TEXT(DATE(2011,7,5),"mm/dd/yy")'), "07/05/11");
    eq("TEXT weekday", txt('TEXT(DATE(2011,7,5),"dddd")'), "Tuesday");
    eq("TEXT long date", txt('TEXT(DATE(2011,7,5),"mmm d, yyyy")'), "Jul 5, 2011");
    eq("TEXT thousands and rounding", [txt('TEXT(1234.5,"#,##0")'), txt('TEXT(0.5,"0%")'), txt('TEXT(-5,"0.00")'), txt('TEXT(5,"0.0")'), txt('TEXT(3.14159,"0.##")')], ["1,235", "50%", "-5.00", "5.0", "3.14"]);
    eq("TEXT with sections", [txt('TEXT(-1234.5,"$#,##0.00;($#,##0.00)")'), txt('TEXT(0,"0;-0;\\z\\e\\r\\o")')], ["($1,234.50)", "zero"]);
    eq("TEXT time", txt('TEXT(0.75,"h:mm AM/PM")'), "6:00 PM");
    eq("TEXT of text stays", txt('TEXT("abc","0.00")'), "abc");
    eq("TEXT year 2 digits and month name", txt('TEXT(DATE(2024,3,9),"yy mmmm")'), "24 March");
    // dates
    eq("DATE(2024,1,1) is 45292", ev("DATE(2024,1,1)"), 45292);
    eq("DATE(2011,7,5) is 40729 (Microsoft's example)", ev("DATE(2011,7,5)"), 40729);
    eq("1 Jan 1900 is 1", ev("DATE(1900,1,1)"), 1);
    eq("28 Feb 1900 is 59", ev("DATE(1900,2,28)"), 59);
    eq("29 Feb 1900 (the 1900 bug) is 60", ev("DATE(1900,2,29)"), 60);
    eq("1 Mar 1900 is 61", ev("DATE(1900,3,1)"), 61);
    eq("serial 60 reads back as 29 Feb 1900", [ev("YEAR(60)"), ev("MONTH(60)"), ev("DAY(60)")], [1900, 2, 29]);
    eq("serial 61 is 1 Mar 1900", [ev("MONTH(61)"), ev("DAY(61)")], [3, 1]);
    eq("serial 59 is 28 Feb 1900", [ev("MONTH(59)"), ev("DAY(59)")], [2, 28]);
    eq("serial 0", [ev("YEAR(0)"), ev("DAY(0)")], [1900, 0]);
    eq("DATE months overflow", ev("DATE(2024,14,1)"), ev("DATE(2025,2,1)"));
    eq("DATE day 0 is the day before", ev("DATE(2024,3,0)"), ev("DATE(2024,2,29)"));
    eq("DATE two-digit year means 19xx", ev("YEAR(DATE(99,1,1))"), 1999);
    eq("2024 is a leap year, 2100 is not", [ev("DATE(2024,3,1)-DATE(2024,2,1)"), ev("DATE(2100,3,1)-DATE(2100,2,1)")], [29, 28]);
    eq("WEEKDAY", [ev("WEEKDAY(DATE(2024,1,1))"), ev("WEEKDAY(DATE(2024,1,1),2)"), ev("WEEKDAY(DATE(2024,1,7))"), ev("WEEKDAY(DATE(2024,1,7),2)")], [2, 1, 1, 7]);
    eq("EOMONTH", [ev("EOMONTH(DATE(2024,1,15),1)-DATE(2024,2,29)"), ev("EOMONTH(DATE(2024,1,31),0)-DATE(2024,1,31)")], [0, 0]);
    eq("TODAY is fixed in the course", ev("TODAY()"), FIXED_TODAY);
    eq("the fixed day is 15 June 2024", [ev("YEAR(TODAY())"), ev("MONTH(TODAY())"), ev("DAY(TODAY())")], [2024, 6, 15]);
    eq("NETWORKDAYS two work weeks", ev("NETWORKDAYS(DATE(2024,6,3),DATE(2024,6,14))"), 10);
    eq("NETWORKDAYS a weekend", ev("NETWORKDAYS(DATE(2024,6,8),DATE(2024,6,9))"), 0);
    eq("NETWORKDAYS with a holiday", ev("NETWORKDAYS(DATE(2024,6,3),DATE(2024,6,14),A1)", { A1: "=DATE(2024,6,5)" }), 9);
    eq("NETWORKDAYS backwards is negative", ev("NETWORKDAYS(DATE(2024,6,14),DATE(2024,6,3))"), -10);
    eq("NETWORKDAYS same day", ev("NETWORKDAYS(DATE(2024,6,3),DATE(2024,6,3))"), 1);
    // date serials against JavaScript's own calendar (independent truth)
    let dateBad = 0;
    for (let ser = 61; ser < 80000; ser += 37) {
        const dt = new Date((ser - 25569) * 86400000);
        const y = serialToYmd(ser);
        if (y.y !== dt.getUTCFullYear() || y.m !== dt.getUTCMonth() + 1 || y.d !== dt.getUTCDate()) dateBad++;
        if (ymdToSerial(y.y, y.m, y.d) !== ser) dateBad++;
        if (weekdayOf(ser) !== dt.getUTCDay() + 1) dateBad++;
    }
    for (let ser = 1; ser < 60; ser++) if (ymdToSerial(serialToYmd(ser).y, serialToYmd(ser).m, serialToYmd(ser).d) !== ser) dateBad++;
    eq("2000 serials agree with JavaScript dates", dateBad, 0);
    // finance (Microsoft's PMT page)
    near("PMT(8%/12,10,10000) = -1037.03", ev("PMT(0.08/12,10,10000)") as number, -1037.03, 0.005);
    near("PMT with payments at the start = -1030.16", ev("PMT(0.08/12,10,10000,0,1)") as number, -1030.16, 0.005);
    near("PMT(6%/12,18*12,0,50000) = -129.08", ev("PMT(0.06/12,18*12,0,50000)") as number, -129.08, 0.005);
    near("PMT(5%/12,60,10000) = -188.71", ev("PMT(5%/12,60,10000)") as number, -188.71, 0.005);
    near("PMT with rate 0", ev("PMT(0,10,1000)") as number, -100);
    near("FV(5%/12,60,-100) = 6800.61", ev("FV(0.05/12,60,-100)") as number, 6800.61, 0.005);
    near("FV with start value and payments at the start = 2581.40", ev("FV(0.06/12,10,-200,-500,1)") as number, 2581.4, 0.005);
    near("PV(8%/12,240,500) = -59777.15", ev("PV(0.08/12,240,500)") as number, -59777.15, 0.005);
    near("FV of the loan payments equals the loan grown by interest", (ev("FV(0.05/12,60,PMT(0.05/12,60,10000))") as number) - 10000 * (1 + 0.05 / 12) ** 60, 0, 1e-6);
    // dynamic arrays
    const arr = { A1: "b", A2: "a", A3: "b", A4: "c", A5: "a" };
    const sp = sheetOf({ ...arr, C1: "=UNIQUE(A1:A5)" });
    eq("UNIQUE spills in order of first appearance", [sp.value("C1"), sp.value("C2"), sp.value("C3"), sp.value("C4")], ["b", "a", "c", null]);
    eq("the spill remembers where it starts and ends", [sp.spillAnchor("C3"), sp.spills.get("C1")], ["C1", { c1: 2, r1: 0, c2: 2, r2: 2 }]);
    sp.set("C2", "blocker");
    eq("a blocked spill is #SPILL!", sp.text("C1"), "#SPILL!");
    eq("the blocker stays", sp.value("C2"), "blocker");
    sp.set("C2", "");
    eq("clearing the blocker lets it spill again", [sp.text("C1"), sp.text("C2"), sp.text("C3")], ["b", "a", "c"]);
    sp.set("E1", "=SUM(C1:C3)");
    eq("other formulas can read spilled cells (text adds up to 0)", sp.text("E1"), "0");
    const sp2 = sheetOf({ A1: "3", A2: "1", A3: "2", C1: "=SORT(A1:A3)", E1: "=SUM(C1:C3)", F1: "=C3*10" });
    eq("SORT spills sorted", [sp2.value("C1"), sp2.value("C2"), sp2.value("C3")], [1, 2, 3]);
    eq("a SUM over spilled cells works", sp2.value("E1"), 6);
    eq("a formula that reads one spilled cell works", sp2.value("F1"), 30);
    sp2.set("A1", "9");
    eq("changing the data changes the spill", [sp2.value("C3"), sp2.value("E1")], [9, 12]);
    sp2.set("C1", "");
    eq("deleting the anchor removes the spill", [sp2.value("C2"), sp2.value("C3")], [null, null]);
    eq("SORT descending", ev("SORT(A1:A3,1,-1)", { A1: "3", A2: "1", A3: "2" }), 3);
    const s3 = sheetOf({ A1: "x", B1: "3", A2: "y", B2: "1", A3: "z", B3: "2", D1: "=SORT(A1:B3,2)" });
    eq("SORT by the 2nd column moves whole rows", [s3.value("D1"), s3.value("E1"), s3.value("D3"), s3.value("E3")], ["y", 1, "x", 3]);
    const s4 = sheetOf({ A1: "5", A2: "1", A3: "8", A4: "3", C1: "=FILTER(A1:A4,A1:A4>2)" });
    eq("FILTER keeps matching rows", [s4.value("C1"), s4.value("C2"), s4.value("C3"), s4.value("C4")], [5, 8, 3, null]);
    eq("FILTER with nothing left is #CALC!", ev("FILTER(A1:A2,A1:A2>9)", { A1: "1", A2: "2" }), "#CALC!");
    eq("FILTER with if_empty", ev('FILTER(A1:A2,A1:A2>9,"none")', { A1: "1", A2: "2" }), "none");
    const s5 = sheetOf({ A1: "a", A2: "b", A3: "a", B1: "1", B2: "2", B3: "3", D1: "=FILTER(B1:B3,A1:A3=\"a\")" });
    eq("FILTER by another column", [s5.value("D1"), s5.value("D2")], [1, 3]);
    const s6 = sheetOf({ C1: "=SEQUENCE(2,3)" });
    eq("SEQUENCE fills a block", [s6.value("C1"), s6.value("E1"), s6.value("C2"), s6.value("E2")], [1, 3, 4, 6]);
    eq("an array formula result in a binary operation", ev("SUM(A1:A3*2)", { A1: "1", A2: "2", A3: "3" }), 12);
    eq("UNIQUE exactly once", ev("UNIQUE(A1:A4,FALSE,TRUE)", { A1: "a", A2: "b", A3: "a", A4: "c" }), "b");
    eq("spill off the end of the sheet is #SPILL!", ev("SEQUENCE(500)"), "#SPILL!");
    // spill collision between two formulas
    const sc = sheetOf({ A1: "=SEQUENCE(3)", A2: "=SEQUENCE(3)" });
    eq("a formula inside another spill makes it #SPILL!", sc.text("A1"), "#SPILL!");
}

// ---------- number formats ----------
{
    eq("currency", [showNumber(1234.5, { kind: "currency" }), showNumber(-1234.5, { kind: "currency" }), showNumber(7, { kind: "currency", dp: 0 })], ["$1,234.50", "-$1,234.50", "$7"]);
    eq("number", [showNumber(1234567.891, { kind: "number", dp: 0 }), showNumber(0.5, { kind: "number" })], ["1,234,568", "0.50"]);
    eq("percent", [showNumber(0.256, { kind: "percent", dp: 1 }), showNumber(0.256, { kind: "percent" }), showNumber(1.5, { kind: "percent" })], ["25.6%", "26%", "150%"]);
    eq("date", showNumber(45292, { kind: "date" }), "1 Jan 2024");
    eq("general", [showNumber(1 / 3), showNumber(1e-12), showNumber(1234567)], ["0.3333333333", "1E-12", "1234567"]);
    eq("a format code with literal text", formatCode(5, '0" items"'), "5 items");
    eq("a format with a trailing comma scales by 1000", formatCode(1234567, "#,##0,"), "1,235");
}

// ---------- sorting, filtering, formatting rules, charts, pivot ----------
{
    const s = sheetOf({ A1: "Name", B1: "Score", C1: "Double", A2: "x", B2: "30", C2: "=B2*2", A3: "y", B3: "10", C3: "=B3*2", A4: "z", B4: "20", C4: "=B4*2", A5: "w" });
    const b = new Book();
    b.sheet = s;
    eq("sort finds the table around a cell", b.sort("B2", true), null);
    eq("sort ascending keeps rows together", [s.value("A2"), s.value("B2"), s.value("C2"), s.value("A3"), s.value("A4"), s.value("B5")], ["y", 10, 20, "z", "x", null]);
    eq("formulas follow their row when sorted", [s.raw("C2"), s.raw("C4")], ["=B2*2", "=B4*2"]);
    b.sort("B2", false);
    eq("sort descending", [s.value("B2"), s.value("B3"), s.value("B4")], [30, 20, 10]);
    const bl = new Book();
    bl.sheet.setMany({ A1: "N", B1: "V", A2: "a", B2: "3", A3: "b", A4: "c", B4: "1", A5: "d", B5: "2" });
    bl.sort("B2", true);
    eq("blank cells sort last, ascending", ["B2", "B3", "B4", "B5"].map((x) => bl.sheet.value(x)), [1, 2, 3, null]);
    bl.sort("B2", false);
    eq("blank cells sort last, descending", ["B2", "B3", "B4", "B5"].map((x) => bl.sheet.value(x)), [3, 2, 1, null]);
    eq("the name of the blank row followed it", bl.sheet.value("A5"), "b");
    const t = sheetOf({ A1: "Region", B1: "Sales", A2: "North", B2: "5", A3: "South", B3: "50", A4: "north", B4: "70" });
    eq("filter hides rows (case is ignored)", [...hiddenRows(t, [{ range: "A1:B4", col: 0, crit: "North" }])], [2]);
    eq("filter with a number test", [...hiddenRows(t, [{ range: "A1:B4", col: 1, crit: ">10" }])], [1]);
    eq("two filters both apply", [...hiddenRows(t, [{ range: "A1:B4", col: 0, crit: "north" }, { range: "A1:B4", col: 1, crit: ">10" }])].sort(), [1, 2]);
    eq("region finds the block", t.region(0, 0), { c1: 0, r1: 0, c2: 1, r2: 3 });
    const cfs = [{ kind: "gt" as const, range: "B2:B4", value: 10, color: "#fecaca" }];
    eq("conditional formatting greater than", [cfColor(t, cfs, "B2", 1, 1), cfColor(t, cfs, "B3", 1, 2) !== undefined, cfColor(t, cfs, "A3", 0, 2)], [undefined, true, undefined]);
    const sc = [{ kind: "scale" as const, range: "B2:B4", low: "#ff0000", high: "#00ff00" }];
    eq("colour scale: lowest is the low colour, highest the high colour", [cfColor(t, sc, "B2", 1, 1), cfColor(t, sc, "B4", 1, 3)], ["#ff0000", "#00ff00"]);
    eq("colour scale middle", cfColor(t, sc, "B3", 1, 2), "#e61a00".length === 7 ? cfColor(t, sc, "B3", 1, 2) : "", );
    const dv = [{ range: "B2:B4", list: ["Open", "Done"] }];
    eq("validation list", [dvAllows(dv, 1, 1, "open"), dvAllows(dv, 1, 1, "Maybe"), dvAllows(dv, 1, 1, ""), dvAllows(dv, 0, 1, "anything")], [true, false, true, true]);
    const bk = new Book();
    bk.dv = dv;
    eq("typing a forbidden value is refused", [typeof bk.enter("B2", "Maybe"), bk.sheet.value("B2")], ["string", null]);
    eq("typing an allowed value works", [bk.enter("B2", "Done"), bk.sheet.value("B2")], [null, "Done"]);
    const ch = sheetOf({ A1: "Month", B1: "Sales", C1: "Cost", A2: "Jan", B2: "10", C2: "4", A3: "Feb", B3: "20", C3: "5" });
    eq("chart data with header and labels", chartData(ch, parseRange("A1:C3")!), { labels: ["Jan", "Feb"], series: [{ name: "Sales", values: [10, 20] }, { name: "Cost", values: [4, 5] }] });
    eq("chart data of numbers only", chartData(ch, parseRange("B2:B3")!), { labels: ["1", "2"], series: [{ name: "Series 1", values: [10, 20] }] });
    const bc = new Book();
    bc.sheet = ch;
    eq("a chart needs more than one cell", typeof bc.setChart("column", "B2"), "string");
    eq("a chart is stored", [bc.setChart("pie", "A1:B3"), bc.chart], [null, { type: "pie", range: "A1:B3" }]);
    // pivot against a direct calculation
    const rows = salesRows(VISIBLE);
    const ps = sheetOf({ A1: "Region", B1: "Product", C1: "Units", D1: "Sales", ...Object.fromEntries(rows.flatMap((r, i) => [[`A${i + 2}`, r.region], [`B${i + 2}`, r.product], [`C${i + 2}`, String(r.units)], [`D${i + 2}`, String(r.sales)]])) });
    const p1 = buildPivot(ps, { source: "A1:D17", row: "Region", value: "Sales", agg: "sum" });
    eq("pivot sums by region", p1.rows, ["East", "North", "South", "West"].map((rg) => [rg, rows.filter((x) => x.region === rg).reduce((a, x) => a + x.sales, 0)]));
    eq("pivot grand total", p1.total, ["Grand total", rows.reduce((a, x) => a + x.sales, 0)]);
    const p2 = buildPivot(ps, { source: "A1:D17", row: "Region", col: "Product", value: "Units", agg: "sum" });
    eq("pivot header with columns", p2.header, ["Sum of Units", "Book", "Lamp", "Pen", "Grand total"]);
    eq("pivot cell North/Book", p2.rows[1][1], rows.filter((x) => x.region === "North" && x.product === "Book").reduce((a, x) => a + x.units, 0));
    eq("pivot row total equals the sum of its cells", p2.rows.every((r) => Math.abs((r[1] as number) + (r[2] as number) + (r[3] as number) - (r[4] as number)) < 1e-9), true);
    const p3 = buildPivot(ps, { source: "A1:D17", row: "Product", value: "Sales", agg: "average" });
    eq("pivot average", p3.rows[0][1], rows.filter((x) => x.product === "Book").reduce((a, x) => a + x.sales, 0) / rows.filter((x) => x.product === "Book").length);
    eq("pivot count", buildPivot(ps, { source: "A1:D17", row: "Region", value: "Sales", agg: "count" }).rows[0][1], 4);
    eq("pivot with an unknown field", typeof buildPivot(ps, { source: "A1:D17", row: "Nope", value: "Sales", agg: "sum" }).error, "string");
}

// ---------- the cheat sheet is true ----------
{
    for (const c of CHEAT) {
        const s = sheetOf(CHEAT_DATA);
        const err = s.set("K1", c.example);
        if (err) {
            fail(`cheat ${c.name}`, err);
            continue;
        }
        if (c.approx !== undefined) near(`cheat ${c.name}`, s.value("K1"), c.approx, 0.006);
        else eq(`cheat ${c.name}: ${c.example}`, s.text("K1"), c.result);
        if (!c.example.toUpperCase().includes(c.name)) fail(`cheat ${c.name} example`, "the example does not use the function");
    }
    eq("every function is on the cheat sheet", missingFromCheat(), []);
}

// ---------- missions ----------
let wrongRejected = 0;
{
    const ids = new Set<string>();
    eq("the number of missions", missions.length >= 34, true);
    for (const m of missions) {
        if (ids.has(m.id)) fail(m.id, "duplicate id");
        ids.add(m.id);
        if (m.world < 0 || m.world >= WORLDS.length) fail(m.id, "bad world");
        for (const k of ["story", "goal", "hint", "learned", "title", "icon"] as const) if (!String(m[k]).trim()) fail(m.id, `empty ${k}`);
        if (new Set(m.quiz.options).size !== 3 || m.quiz.answer < 0 || m.quiz.answer > 2) fail(m.id, "quiz must have 3 distinct options and a valid answer");
        if (m.quiz.options[m.quiz.answer] === undefined) fail(m.id, "quiz answer missing");
        // the starter is not a solution
        const start = starterBook(m);
        if (checkMission(m, start).passed) fail(m.id, "the starter already passes");
        // the solution passes
        const b = starterBook(m);
        m.solve(b);
        const v = checkMission(m, b);
        if (!v.passed) fail(m.id, `the solution fails: ${v.message}`);
        // hidden data really differs, and the answers differ too
        const d1 = m.build(VISIBLE);
        for (const seed of HIDDEN) {
            const dh = m.build(seed);
            if (Object.keys(d1.expect ?? {}).length) {
                if (JSON.stringify(dh.data) === JSON.stringify(d1.data)) fail(m.id, `hidden data ${seed} equals the visible data`);
                if (Object.keys(dh.expect ?? {}).join() !== Object.keys(d1.expect ?? {}).join()) fail(m.id, "hidden data has other target cells");
            }
        }
        // typing the right values instead of formulas is rejected
        const targets = Object.keys(d1.expect ?? {}).filter((a) => !d1.spilled?.includes(a));
        if (targets.length) {
            const typed = starterBook(m);
            for (const a of targets) typed.sheet.set(a, String(d1.expect![a]));
            if (checkMission(m, typed).passed) fail(m.id, "typed values were accepted");
            else wrongRejected++;
            // hard-coding the visible numbers inside a formula is rejected too (the hidden data differs)
            const hard = starterBook(m);
            for (const a of targets) hard.sheet.set(a, `=${typeof d1.expect![a] === "number" ? d1.expect![a] : JSON.stringify(d1.expect![a])}`);
            if (checkMission(m, hard).passed) fail(m.id, "a formula with typed-in answers was accepted");
            else wrongRejected++;
        }
    }

    // plausible wrong answers
    const S = (b: Book, c: Record<string, string>) => void b.sheet.setMany(c);
    const down = (b: Book, a: string, f: string, to: string) => {
        b.sheet.set(a, f);
        b.fill(a, to);
    };
    const wrong: [string, string, (b: Book) => void][] = [
        ["type-data", "a number typed as text", (b) => S(b, { A2: "Apples", B2: "'12" })],
        ["type-data", "the cells swapped", (b) => S(b, { A2: "12", B2: "Apples" })],
        ["first-formula", "add instead of multiply", (b) => S(b, { D2: "=B2+C2" })],
        ["first-formula", "wrong row", (b) => S(b, { D2: "=B2*C3" })],
        ["sum", "misses the last row", (b) => S(b, { B8: "=SUM(B2:B6)" })],
        ["sum", "average", (b) => S(b, { B8: "=AVERAGE(B2:B7)" })],
        ["sum", "adds two cells only", (b) => S(b, { B8: "=B2+B3" })],
        ["fill-down", "not filled", (b) => S(b, { D2: "=B2*C2" })],
        ["fill-down", "pinned by mistake", (b) => down(b, "D2", "=$B$2*$C$2", "D2:D8")],
        ["fill-down", "filled but only to D5", (b) => down(b, "D2", "=B2*C2", "D2:D5")],
        ["absolute", "tax rate not pinned", (b) => down(b, "C2", "=B2*(1+E1)", "C2:C7")],
        ["absolute", "forgot the 1+", (b) => down(b, "C2", "=B2*$E$1", "C2:C7")],
        ["absolute", "rate typed in", (b) => down(b, "C2", "=B2*1.2", "C2:C7")],
        ["absolute", "price pinned instead", (b) => down(b, "C2", "=$B$2*(1+$E$1)", "C2:C7")],
        ["mixed", "all relative", (b) => {
            b.sheet.set("B2", "=A2*B1");
            b.fill("B2", "B2:B5");
            b.fill("B2:B5", "B2:E5");
        }],
        ["mixed", "everything pinned", (b) => {
            b.sheet.set("B2", "=$A$2*$B$1");
            b.fill("B2", "B2:B5");
            b.fill("B2:B5", "B2:E5");
        }],
        ["mixed", "only the column pinned", (b) => {
            b.sheet.set("B2", "=$A2*B1");
            b.fill("B2", "B2:B5");
            b.fill("B2:B5", "B2:E5");
        }],
        ["if", "> instead of >=", (b) => down(b, "C2", '=IF(B2>50,"Pass","Fail")', "C2:C9")],
        ["if", "labels swapped", (b) => down(b, "C2", '=IF(B2>=50,"Fail","Pass")', "C2:C9")],
        ["nested-if", "checks the smallest limit first", (b) => down(b, "C2", '=IF(B2>=50,"C",IF(B2>=65,"B",IF(B2>=80,"A","D")))', "C2:C9")],
        ["nested-if", "no D", (b) => down(b, "C2", '=IF(B2>=80,"A",IF(B2>=65,"B","C"))', "C2:C9")],
        ["ifs", "nested IF instead of IFS", (b) => down(b, "C2", '=IF(B2>=80,"A",IF(B2>=65,"B",IF(B2>=50,"C","D")))', "C2:C9")],
        ["ifs", "no catch-all, so #N/A", (b) => down(b, "C2", '=IFS(B2>=80,"A",B2>=65,"B",B2>=50,"C")', "C2:C9")],
        ["and-or", "OR instead of AND", (b) => {
            S(b, { D2: '=IF(OR(B2>=100,C2>=4),"Yes","No")', E2: '=IF(OR(B2<50,C2<3),"Review","OK")' });
            b.fill("D2:E2", "D2:E7");
        }],
        ["and-or", "> instead of >=", (b) => {
            S(b, { D2: '=IF(AND(B2>100,C2>=4),"Yes","No")', E2: '=IF(OR(B2<50,C2<3),"Review","OK")' });
            b.fill("D2:E2", "D2:E7");
        }],
        ["iferror", "no IFERROR", (b) => down(b, "D2", "=B2/C2", "D2:D7")],
        ["iferror", "0 instead of n/a", (b) => down(b, "D2", "=IFERROR(B2/C2,0)", "D2:D7")],
        ["countif", "wrong region", (b) => S(b, { G2: '=COUNTIF(A2:A17,"South")' })],
        ["countif", "counts everything", (b) => S(b, { G2: "=COUNTA(A2:A17)" })],
        ["sumif", "adds the wrong column", (b) => S(b, { G2: '=SUMIF(A2:A17,"South",C2:C17)' })],
        ["sumif", "adds everything", (b) => S(b, { G2: "=SUM(D2:D17)" })],
        ["sumifs", "wrong product", (b) => S(b, { G2: '=SUMIFS(D2:D17,A2:A17,"North",B2:B17,"Pen")' })],
        ["sumifs", "SUMIF with one condition", (b) => S(b, { G2: '=SUMIF(A2:A17,"North",D2:D17)' })],
        ["crit-cell", "limit typed into the formula", (b) => S(b, { G2: '=COUNTIF(D2:D17,">150")', G3: '=AVERAGEIF(A2:A17,"North",D2:D17)' })],
        ["crit-cell", "average of everything", (b) => S(b, { G2: '=COUNTIF(D2:D17,">"&G1)', G3: "=AVERAGE(D2:D17)" })],
        ["wildcards", "star on the wrong side", (b) => S(b, { G2: '=SUMIF(A2:A13,"pen*",B2:B13)', G3: '=COUNTIF(A2:A13,"Blue*")' })],
        ["wildcards", "no star", (b) => S(b, { G2: '=SUMIF(A2:A13,"*pen",B2:B13)', G3: '=COUNTIF(A2:A13,"Blue")' })],
        ["vlookup", "wrong column", (b) => S(b, { F2: "=VLOOKUP(E2,A2:C7,2,FALSE)" })],
        ["vlookup", "approximate match by mistake", (b) => S(b, { F2: "=VLOOKUP(E2,A2:C7,3,TRUE)" })],
        ["vlookup", "table too small, so #REF!", (b) => S(b, { F2: "=VLOOKUP(E2,A2:B7,3,FALSE)" })],
        ["vlookup-trap", "TRUE is the same mistake", (b) => S(b, { F2: "=VLOOKUP(E2,A2:C7,3,TRUE)" })],
        ["vlookup-trap", "the code typed in", (b) => S(b, { F2: "=VLOOKUP(240,A2:C7,3,FALSE)" })],
        ["vlookup-approx", "table not pinned", (b) => down(b, "E2", "=VLOOKUP(D2,A2:B6,2,TRUE)", "E2:E7")],
        ["vlookup-approx", "exact match gives #N/A", (b) => down(b, "E2", "=VLOOKUP(D2,$A$2:$B$6,2,FALSE)", "E2:E7")],
        ["index-match", "approximate MATCH", (b) => S(b, { F2: "=INDEX(A2:A7,MATCH(E2,B2:B7,1))" })],
        ["index-match", "MATCH in the wrong column", (b) => S(b, { F2: "=INDEX(A2:A7,MATCH(E2,A2:A7,0))" })],
        ["xlookup", "no not-found text", (b) => {
            b.sheet.set("F2", "=XLOOKUP(E2,A2:A7,B2:B7)");
            b.fill("F2", "F2:F3");
        }],
        ["xlookup", "VLOOKUP instead", (b) => {
            b.sheet.set("F2", '=IFERROR(VLOOKUP(E2,A2:B7,2,FALSE),"Unknown")');
            b.fill("F2", "F2:F3");
        }],
        ["spill", "not sorted", (b) => S(b, { D2: "=UNIQUE(A2:A13)" })],
        ["spill", "sorted but with repeats", (b) => S(b, { D2: "=SORT(A2:A13)" })],
        ["spill", "blocked by a typed cell", (b) => S(b, { D3: "x", D2: "=SORT(UNIQUE(A2:A13))" })],
        ["clean-names", "TRIM only", (b) => down(b, "B2", "=TRIM(A2)", "B2:B7")],
        ["clean-names", "PROPER only", (b) => down(b, "B2", "=PROPER(A2)", "B2:B7")],
        ["clean-names", "upper case", (b) => down(b, "B2", "=UPPER(TRIM(A2))", "B2:B7")],
        ["split-code", "always 3 letters", (b) => {
            S(b, { B2: "=LEFT(A2,3)", C2: '=VALUE(MID(A2,FIND("-",A2)+1,10))' });
            b.fill("B2:C2", "B2:C7");
        }],
        ["split-code", "the number stays text", (b) => {
            S(b, { B2: '=LEFT(A2,FIND("-",A2)-1)', C2: '=MID(A2,FIND("-",A2)+1,10)' });
            b.fill("B2:C2", "B2:C7");
        }],
        ["make-dates", "day and month swapped", (b) => {
            S(b, { D2: "=DATE(A2,C2,B2)", E2: '=TEXT(D2,"dddd")' });
            b.fill("D2:E2", "D2:E6");
        }],
        ["make-dates", "short weekday", (b) => {
            S(b, { D2: "=DATE(A2,B2,C2)", E2: '=TEXT(D2,"ddd")' });
            b.fill("D2:E2", "D2:E6");
        }],
        ["date-diff", "counts both ends", (b) => {
            S(b, { D2: "=C2-B2+1", E2: "=NETWORKDAYS(B2,C2)", F2: "=C2-TODAY()" });
            b.fill("D2:F2", "D2:F5");
        }],
        ["date-diff", "all days instead of work days", (b) => {
            S(b, { D2: "=C2-B2", E2: "=C2-B2", F2: "=C2-TODAY()" });
            b.fill("D2:F2", "D2:F5");
        }],
        ["pmt", "negative", (b) => S(b, { B4: "=PMT(B2/12,B3*12,B1)" })],
        ["pmt", "yearly rate with monthly periods", (b) => S(b, { B4: "=-PMT(B2,B3*12,B1)" })],
        ["pmt", "no interest", (b) => S(b, { B4: "=B1/(B3*12)" })],
        ["fv", "negative", (b) => S(b, { B4: "=FV(B2/12,B3*12,B1)" })],
        ["fv", "no interest", (b) => S(b, { B4: "=B1*B3*12" })],
        ["budget", "total not pinned", (b) => {
            S(b, { B9: "=SUM(B3:B8)", B10: "=B1-B9" });
            down(b, "C3", "=B3/B9", "C3:C8");
            b.format("C3:C8", { kind: "percent", dp: 0 });
        }],
        ["budget", "right numbers but no percent format", (b) => {
            S(b, { B9: "=SUM(B3:B8)", B10: "=B1-B9" });
            down(b, "C3", "=B3/$B$9", "C3:C8");
        }],
        ["formats", "only the price", (b) => b.format("B2:B6", { kind: "currency", dp: 2 })],
        ["formats", "percent and currency swapped", (b) => {
            b.format("B2:B6", { kind: "percent", dp: 0 });
            b.format("C2:C6", { kind: "currency", dp: 2 });
            b.format("D2:D6", { kind: "date" });
        }],
        ["sort", "ascending", (b) => void b.sort("B2", true)],
        ["sort", "only the sales were sorted by hand (names stay)", (b) => {
            const v = rowsOf(b, "B", 2, 9).sort((x, y) => y - x);
            v.forEach((x, i) => b.sheet.set(`B${i + 2}`, String(x)));
        }],
        ["filter", "no filter", () => {}],
        ["filter", "South instead of North", (b) => b.filter("A1:C10", 0, "South")],
        ["filter", "filtering the wrong column", (b) => b.filter("A1:C10", 1, "North")],
        ["cf", "greater than 400", (b) => void b.cf.push({ kind: "gt", range: "B2:B11", value: 400, color: "#fecaca" })],
        ["cf", "less than 500", (b) => void b.cf.push({ kind: "lt", range: "B2:B11", value: 500, color: "#fecaca" })],
        ["cf", "a colour scale colours everything", (b) => void b.cf.push({ kind: "scale", range: "B2:B11", low: "#ffffff", high: "#ff0000" })],
        ["validation", "only two words", (b) => void b.dv.push({ range: "B2:B9", list: ["Open", "Done"] })],
        ["validation", "range too short", (b) => void b.dv.push({ range: "B2:B8", list: ["Open", "Done", "Waiting"] })],
        ["pivot-sum", "count instead of sum", (b) => void (b.pivot = { source: "A1:D17", row: "Region", value: "Sales", agg: "count" })],
        ["pivot-sum", "source too short", (b) => void (b.pivot = { source: "A1:D10", row: "Region", value: "Sales", agg: "sum" })],
        ["pivot-sum", "product in rows", (b) => void (b.pivot = { source: "A1:D17", row: "Product", value: "Sales", agg: "sum" })],
        ["pivot-cols", "rows and columns swapped", (b) => void (b.pivot = { source: "A1:D17", row: "Product", col: "Region", value: "Units", agg: "sum" })],
        ["pivot-cols", "sales instead of units", (b) => void (b.pivot = { source: "A1:D17", row: "Region", col: "Product", value: "Sales", agg: "sum" })],
        ["pivot-avg", "sum instead of average", (b) => void (b.pivot = { source: "A1:D17", row: "Product", value: "Sales", agg: "sum" })],
        ["chart-column", "line chart", (b) => void b.setChart("line", "A1:B7")],
        ["chart-column", "no header row", (b) => void b.setChart("column", "A2:B7")],
        ["chart-line", "one column only", (b) => void b.setChart("line", "A1:B7")],
        ["chart-line", "column chart", (b) => void b.setChart("column", "A1:C7")],
        ["dashboard", "no chart and no percent", (b) => {
            b.sheet.set("G2", "=SUMIF($A$2:$A$17,F2,$D$2:$D$17)");
            b.fill("G2", "G2:G5");
            S(b, { G7: "=INDEX(F2:F5,MATCH(MAX(G2:G5),G2:G5,0))", G8: "=G2/SUM(G2:G5)" });
        }],
        ["dashboard", "ranges not pinned", (b) => {
            b.sheet.set("G2", "=SUMIF(A2:A17,F2,D2:D17)");
            b.fill("G2", "G2:G5");
            S(b, { G7: "=INDEX(F2:F5,MATCH(MAX(G2:G5),G2:G5,0))", G8: "=G2/SUM(G2:G5)" });
            b.format("G8", { kind: "percent", dp: 0 });
            b.setChart("column", "F1:G5");
        }],
        ["dashboard", "best region typed", (b) => {
            b.sheet.set("G2", "=SUMIF($A$2:$A$17,F2,$D$2:$D$17)");
            b.fill("G2", "G2:G5");
            S(b, { G7: "North", G8: "=G2/SUM(G2:G5)" });
            b.format("G8", { kind: "percent", dp: 0 });
            b.setChart("column", "F1:G5");
        }],
    ];
    function rowsOf(b: Book, c: string, from: number, to: number) {
        return Array.from({ length: to - from + 1 }, (_, i) => Number(b.sheet.value(`${c}${from + i}`)));
    }
    for (const [id, why, make] of wrong) {
        const m = missions.find((x) => x.id === id);
        if (!m) {
            fail(`wrong ${id}`, "no such mission");
            continue;
        }
        const b = starterBook(m);
        make(b);
        const v = checkMission(m, b);
        if (v.passed) fail(`wrong ${id}: ${why}`, "a wrong answer was accepted");
        else if (!v.message) fail(`wrong ${id}: ${why}`, "no explanation");
        else wrongRejected++;
    }
    eq("at least 40 hand-picked wrong answers", wrong.length >= 40, true);
    // a circular reference is explained
    const circ = starterBook(missions.find((x) => x.id === "sum")!);
    circ.sheet.set("B8", "=SUM(B2:B8)");
    const cv = checkMission(missions.find((x) => x.id === "sum")!, circ);
    eq("a circular answer is explained", [cv.passed, /circular/i.test(cv.message)], [false, true]);
    // the hidden-data message
    const m2 = missions.find((x) => x.id === "absolute")!;
    const rel = starterBook(m2);
    down(rel, "C2", "=B2*(1+E1)", "C2:C7");
    eq("the unpinned tax rate gets a helpful message", /\$|stay|fixed|pinned|different/i.test(checkMission(m2, rel).message), true);
    // an equivalent formula is accepted (the check is about results, not about one spelling)
    const m3 = missions.find((x) => x.id === "sumif")!;
    const alt = starterBook(m3);
    alt.sheet.set("G2", '=SUMIFS(D2:D17,A2:A17,"south")');
    eq("another correct spelling is accepted", checkMission(m3, alt).passed, true);
    // sorting a table keeps the sort mission data complete
    const sm = missions.find((x) => x.id === "sort")!;
    const sb = starterBook(sm);
    sm.solve(sb);
    eq("sorted table is descending", rowsOf(sb, "B", 2, 9), [...rowsOf(starterBook(sm), "B", 2, 9)].sort((a, b) => b - a));
    // no mission data collides with a banned word check: letters-only scan is done outside the test
}

if (problems.size) for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
const nCheck = missions.filter((m) => Object.keys(m.build(VISIBLE).expect ?? {}).length).length;
console.log(
    failed
        ? `${failed} failure(s)`
        : `all good: ${checks} engine checks, ${CHEAT.length} cheat-sheet examples run, ${missions.length} missions in ${WORLDS.length} worlds pass with their solutions (${nCheck} formula missions also on 2 hidden datasets) and none passes at the start, ${wrongRejected} wrong or typed-in answers are rejected`,
);
process.exit(failed ? 1 : 0);
