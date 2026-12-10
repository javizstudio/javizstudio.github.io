// The cheat sheet. Every example is evaluated in the tests on CHEAT_DATA, so the results shown here are real.

import { FUNCTION_NAMES } from "./functions";

export type CheatEntry = {
    group: string;
    name: string;
    syntax: string;
    what: string;
    example: string;
    /** what the cell shows (for spilling functions: the first cell) */
    result: string;
    /** for results that are shown rounded */
    approx?: number;
};

/** The small sample sheet the examples use. A1:A5 numbers, B1:B5 fruit, C1:C5 numbers, D1 messy text, F1:H2 a little table. */
export const CHEAT_DATA: Record<string, string> = {
    A1: "10", A2: "20", A3: "30", A4: "40", A5: "50",
    B1: "Apples", B2: "Pears", B3: "Apples", B4: "Plums", B5: "Pears",
    C1: "5", C2: "3", C3: "8", C4: "2", C5: "7",
    D1: "  hello   WORLD ",
    F1: "Q1", G1: "Q2", H1: "Q3", F2: "100", G2: "150", H2: "120",
};

const e = (group: string, name: string, syntax: string, what: string, example: string, result: string, approx?: number): CheatEntry => ({ group, name, syntax, what, example, result, approx });

export const CHEAT: CheatEntry[] = [
    e("Maths", "SUM", "SUM(number1, [number2], …)", "Adds numbers and ranges. Text in a range is ignored.", "=SUM(A1:A5)", "150"),
    e("Maths", "AVERAGE", "AVERAGE(number1, …)", "The mean. Empty and text cells are skipped.", "=AVERAGE(A1:A5)", "30"),
    e("Maths", "MIN", "MIN(number1, …)", "The smallest number.", "=MIN(A1:A5)", "10"),
    e("Maths", "MAX", "MAX(number1, …)", "The biggest number.", "=MAX(C1:C5)", "8"),
    e("Maths", "COUNT", "COUNT(value1, …)", "How many cells hold numbers.", "=COUNT(A1:B5)", "5"),
    e("Maths", "COUNTA", "COUNTA(value1, …)", "How many cells are not empty.", "=COUNTA(B1:B5)", "5"),
    e("Maths", "COUNTBLANK", "COUNTBLANK(range)", "How many cells are empty.", "=COUNTBLANK(A1:A6)", "1"),
    e("Maths", "ROUND", "ROUND(number, digits)", "Rounds half away from zero. Negative digits round to tens, hundreds…", "=ROUND(2.675,2)", "2.68"),
    e("Maths", "ROUNDUP", "ROUNDUP(number, digits)", "Always rounds away from zero.", "=ROUNDUP(2.341,1)", "2.4"),
    e("Maths", "ROUNDDOWN", "ROUNDDOWN(number, digits)", "Always rounds toward zero.", "=ROUNDDOWN(2.679,1)", "2.6"),
    e("Maths", "ABS", "ABS(number)", "Removes the minus sign.", "=ABS(-4)", "4"),
    e("Maths", "SUMPRODUCT", "SUMPRODUCT(array1, array2, …)", "Multiplies matching cells and adds them.", "=SUMPRODUCT(A1:A3,C1:C3)", "350"),
    e("Logic", "IF", "IF(test, if_true, [if_false])", "Chooses between two answers.", '=IF(A1>5,"big","small")', "big"),
    e("Logic", "AND", "AND(test1, test2, …)", "TRUE only when every test is true.", "=AND(A1>5,C1<3)", "FALSE"),
    e("Logic", "OR", "OR(test1, test2, …)", "TRUE when at least one test is true.", "=OR(A1>5,C1<3)", "TRUE"),
    e("Logic", "NOT", "NOT(test)", "Flips TRUE and FALSE.", "=NOT(TRUE)", "FALSE"),
    e("Logic", "IFS", "IFS(test1, answer1, test2, answer2, …)", "The first true test wins. End with TRUE for “otherwise”. No match gives #N/A.", '=IFS(A1>20,"high",A1>5,"mid",TRUE,"low")', "mid"),
    e("Logic", "IFERROR", "IFERROR(formula, backup)", "Shows the backup when the formula is an error.", '=IFERROR(1/0,"oops")', "oops"),
    e("Conditions", "SUMIF", "SUMIF(range, criteria, [sum_range])", "Adds the cells whose neighbour matches. The numbers come last.", '=SUMIF(B1:B5,"Apples",C1:C5)', "13"),
    e("Conditions", "SUMIFS", "SUMIFS(sum_range, range1, criteria1, …)", "Several conditions. The numbers come FIRST.", '=SUMIFS(C1:C5,B1:B5,"Pears",A1:A5,">20")', "7"),
    e("Conditions", "COUNTIF", "COUNTIF(range, criteria)", "Counts matches. Criteria: 5, \"apple\", \">10\", \"<>x\", \"P*\", \"?ob\".", '=COUNTIF(B1:B5,"P*")', "3"),
    e("Conditions", "COUNTIFS", "COUNTIFS(range1, criteria1, …)", "Counts rows where every condition is true.", '=COUNTIFS(B1:B5,"Apples",C1:C5,">5")', "1"),
    e("Conditions", "AVERAGEIF", "AVERAGEIF(range, criteria, [average_range])", "The average of the matching rows.", '=AVERAGEIF(B1:B5,"Pears",C1:C5)', "5"),
    e("Conditions", "AVERAGEIFS", "AVERAGEIFS(average_range, range1, criteria1, …)", "The average with several conditions.", '=AVERAGEIFS(C1:C5,B1:B5,"Apples",A1:A5,">=10")', "6.5"),
    e("Lookup", "VLOOKUP", "VLOOKUP(what, table, column, [exact: FALSE])", "Looks in the first column, returns another column. Always type FALSE for an exact match.", '=VLOOKUP("Plums",B1:C5,2,FALSE)', "2"),
    e("Lookup", "HLOOKUP", "HLOOKUP(what, table, row, [exact: FALSE])", "Like VLOOKUP, but across the top row.", '=HLOOKUP("Q2",F1:H2,2,FALSE)', "150"),
    e("Lookup", "INDEX", "INDEX(range, row, [column])", "The value at a position in a range.", "=INDEX(A1:C5,3,3)", "8"),
    e("Lookup", "MATCH", "MATCH(what, list, [0 exact | 1 | -1])", "The position in a list. 0 exact, 1 biggest not above (sorted up), -1 smallest not below (sorted down).", '=MATCH("Plums",B1:B5,0)', "4"),
    e("Lookup", "XLOOKUP", "XLOOKUP(what, look_in, return_from, [not_found])", "Exact by default, any direction.", '=XLOOKUP("Plums",B1:B5,C1:C5,"none")', "2"),
    e("Arrays", "UNIQUE", "UNIQUE(range)", "Each value once. Spills down.", "=UNIQUE(B1:B5)", "Apples"),
    e("Arrays", "SORT", "SORT(range, [column], [1 up | -1 down])", "Sorted copy. Spills.", "=SORT(C1:C5,1,-1)", "8"),
    e("Arrays", "FILTER", "FILTER(range, test, [if_empty])", "Rows where the test is true. Spills.", "=FILTER(C1:C5,C1:C5>4)", "5"),
    e("Arrays", "SEQUENCE", "SEQUENCE(rows, [columns], [start], [step])", "A list of numbers. Spills.", "=SEQUENCE(3,1,10,5)", "10"),
    e("Text", "LEFT", "LEFT(text, [count])", "The first characters.", '=LEFT("Spreadsheet",6)', "Spread"),
    e("Text", "RIGHT", "RIGHT(text, [count])", "The last characters.", '=RIGHT("Spreadsheet",5)', "sheet"),
    e("Text", "MID", "MID(text, start, count)", "Characters from the middle.", '=MID("Spreadsheet",7,5)', "sheet"),
    e("Text", "LEN", "LEN(text)", "How many characters.", '=LEN("Sheet")', "5"),
    e("Text", "TRIM", "TRIM(text)", "Removes extra spaces, also between words.", "=TRIM(D1)", "hello WORLD"),
    e("Text", "UPPER", "UPPER(text)", "CAPITALS.", '=UPPER("abc")', "ABC"),
    e("Text", "LOWER", "LOWER(text)", "lower case.", '=LOWER("ABC")', "abc"),
    e("Text", "PROPER", "PROPER(text)", "Capital letter on each word.", "=PROPER(TRIM(D1))", "Hello World"),
    e("Text", "FIND", "FIND(find, in_text, [start])", "Position of a text (counts from 1, case matters).", '=FIND("-","NY-12")', "3"),
    e("Text", "SUBSTITUTE", "SUBSTITUTE(text, old, new, [which])", "Replaces text.", '=SUBSTITUTE("a-b-c","-","/")', "a/b/c"),
    e("Text", "VALUE", "VALUE(text)", "Turns text that looks like a number into a number.", '=VALUE("42")+1', "43"),
    e("Text", "CONCAT", "CONCAT(text1, text2, …)", "Joins text and ranges.", '=CONCAT("a","b",1)', "ab1"),
    e("Text", "TEXTJOIN", "TEXTJOIN(separator, ignore_empty, text1, …)", "Joins with a separator.", '=TEXTJOIN("-",TRUE,"a","","c")', "a-c"),
    e("Text", "TEXT", "TEXT(value, format)", "A number as text in a format: \"0.00\", \"#,##0\", \"0%\", \"dddd\", \"yyyy-mm-dd\".", '=TEXT(1234.5,"$#,##0.00")', "$1,234.50"),
    e("Dates", "DATE", "DATE(year, month, day)", "Builds a date. A date is a number: days since 1 Jan 1900.", "=DATE(2024,1,1)", "45292"),
    e("Dates", "TODAY", "TODAY()", "Today's date (fixed at 15 Jun 2024 in this course).", '=TEXT(TODAY(),"yyyy-mm-dd")', "2024-06-15"),
    e("Dates", "YEAR", "YEAR(date)", "The year of a date.", "=YEAR(DATE(2024,3,5))", "2024"),
    e("Dates", "MONTH", "MONTH(date)", "The month, 1 to 12.", "=MONTH(DATE(2024,3,5))", "3"),
    e("Dates", "DAY", "DAY(date)", "The day of the month.", "=DAY(DATE(2024,3,5))", "5"),
    e("Dates", "WEEKDAY", "WEEKDAY(date, [type])", "1 = Sunday … 7 = Saturday (type 2: Monday = 1).", "=WEEKDAY(DATE(2024,1,1))", "2"),
    e("Dates", "EOMONTH", "EOMONTH(date, months)", "The last day of a month.", '=TEXT(EOMONTH(DATE(2024,1,15),1),"d mmm yyyy")', "29 Feb 2024"),
    e("Dates", "NETWORKDAYS", "NETWORKDAYS(start, end, [holidays])", "Work days (Mon to Fri), both ends included.", "=NETWORKDAYS(DATE(2024,6,3),DATE(2024,6,14))", "10"),
    e("Money", "PMT", "PMT(rate, periods, loan)", "The payment for a loan. Negative: money you pay out. Monthly: rate/12 and years*12.", "=PMT(0.05/12,60,10000)", "-188.71", -188.71),
    e("Money", "FV", "FV(rate, periods, payment, [start_value])", "The future value of regular payments. Payments are negative.", "=FV(0.05/12,60,-100)", "6800.61", 6800.61),
    e("Money", "PV", "PV(rate, periods, payment)", "What a series of payments is worth now.", "=PV(0.08/12,240,500)", "-59777.15", -59777.15),
    e("Info", "ISNUMBER", "ISNUMBER(value)", "TRUE for numbers (dates too).", "=ISNUMBER(A1)", "TRUE"),
    e("Info", "ISBLANK", "ISBLANK(cell)", "TRUE for an empty cell.", "=ISBLANK(A9)", "TRUE"),
    e("Info", "ISERROR", "ISERROR(value)", "TRUE for any error.", "=ISERROR(1/0)", "TRUE"),
    e("Info", "ISNA", "ISNA(value)", "TRUE for #N/A only.", '=ISNA(MATCH("Kiwi",B1:B5,0))', "TRUE"),
    e("More", "MEDIAN", "MEDIAN(number1, …)", "The middle number.", "=MEDIAN(C1:C5)", "5"),
    e("More", "LARGE", "LARGE(range, k)", "The k-th biggest.", "=LARGE(C1:C5,2)", "7"),
    e("More", "SMALL", "SMALL(range, k)", "The k-th smallest.", "=SMALL(C1:C5,2)", "3"),
    e("More", "INT", "INT(number)", "Rounds down to a whole number.", "=INT(-2.5)", "-3"),
    e("More", "MOD", "MOD(number, divisor)", "The remainder.", "=MOD(17,5)", "2"),
];

export const CHEAT_GROUPS = [...new Set(CHEAT.map((c) => c.group))];
export const missingFromCheat = () => FUNCTION_NAMES.filter((f) => !CHEAT.some((c) => c.name === f) && !["CONCATENATE", "SEARCH", "SQRT", "POWER", "TRANSPOSE", "NA", "IFNA", "ISTEXT"].includes(f));
