// Money data and maths for the Time and Money game: five currencies, formatting, the fewest coins, change.
//
// Checked against (denominations in circulation; checked while building this game):
//   US notes:        https://www.uscurrency.gov/denominations  (Federal Reserve notes: $1, $2, $5, $10, $20, $50, $100)
//   US coins:        https://www.congress.gov/crs_external_products/IF/HTML/IF12593.web.html  (cent, nickel, dime, quarter, half dollar, dollar)
//                    The US Mint pages (usmint.gov) refused automated requests (HTTP 403), so the coin list rests on this
//                    Congressional Research Service summary and the Mint's kids page snippet at https://kids.usmint.gov/about-the-mint
//   UK notes:        https://www.bankofengland.co.uk/banknotes  (polymer £5, £10, £20, £50)
//   UK coins:        https://www.royalmint.com/discover/uk-coins/coin-design-and-specifications/  (1p, 2p, 5p, 10p, 20p, 50p, £1, £2;
//                    the £5 coin is a souvenir crown, so it is left out)
//   Euro notes:      https://www.ecb.europa.eu/euro/banknotes/html/index.en.html  (€5 to €500)
//   Euro coins:      https://www.ecb.europa.eu/euro/coins/html/index.en.html  (1, 2, 5, 10, 20, 50 cent, €1, €2)
//   Singapore:       the MAS currency pages (mas.gov.sg/currency) were down for maintenance during the check. The 5, 10, 20 and 50
//                    cent coins are confirmed by the Currency Act notification at
//                    https://sso.agc.gov.sg/SL/CA1967-S347-2013?DocDate=20130611&ValidDate=20211109&ViewType=Pdf
//                    The $1 coin and the $2, $5, $10 notes come from the task list and a travel guide (https://exiap.co.uk/guides/currency-in-singapore).
//   Vietnam:         https://sbv.gov.vn/en/vietnamese-currency  (State Bank of Vietnam: polymer notes 10,000 to 500,000; cotton paper
//                    notes still circulate; the page also lists coins of 200 to 5,000, which are not used in daily life)
//                    The 1,000, 2,000 and 5,000 notes come from https://ahoyvietnam.com/money-in-vietnam/
// Notes of $50 and above (and £50, €50 and up) are left out on purpose: they are too big for a child's purse.
// Coin and note sizes in the pictures are rough, for size cues only. The pictures are original drawings.

export type CurrencyId = "usd" | "gbp" | "eur" | "sgd" | "vnd";
/** How many of each denomination, keyed by the value in the smallest unit (cents, pence, dong). */
export type Counts = Record<number, number>;

export type Denom = {
    /** Value in the smallest unit: 25 for a quarter, 500 for a $5 note, 5000 for a 5,000 dong note */
    value: number;
    kind: "coin" | "note";
    color: string;
    rim: string;
    /** Centre colour of a two-colour coin */
    inner?: string;
    /** Size in millimetres: the diameter of a coin, the length of a note (rough) */
    mm: number;
    sides?: 7 | 12;
};

export type Currency = {
    id: CurrencyId;
    name: string;
    flag: string;
    /** Decimal places of the main unit: 2 for dollars, 0 for dong */
    decimals: 0 | 2;
    denoms: Denom[];
    /** The smallest price we use. Every price is a multiple of it, and it can be paid exactly. */
    step: number;
    /** A "unit" in stories: $1, £1, €1, or 10,000 dong. A picnic budget is 10 units. */
    unit: number;
    /** Price ranges for shop stories, in the smallest unit */
    cheap: [number, number];
    medium: [number, number];
    dear: [number, number];
    /** Ranges for "make this amount" questions at three levels of difficulty */
    amounts: [number, number][];
};

const coin = (value: number, color: string, rim: string, mm: number, extra: Partial<Denom> = {}): Denom => ({ value, kind: "coin", color, rim, mm, ...extra });
const note = (value: number, color: string, rim: string, mm: number): Denom => ({ value, kind: "note", color, rim, mm });

const COPPER = ["#d98a5b", "#a85d33"] as const;
const SILVER = ["#d7dde6", "#8c97a8"] as const;
const GOLD = ["#f0cb5a", "#b8901c"] as const;

export const CURRENCIES: Currency[] = [
    {
        id: "usd",
        name: "US dollars",
        flag: "🇺🇸",
        decimals: 2,
        denoms: [
            coin(1, ...COPPER, 19),
            coin(5, ...SILVER, 21),
            coin(10, ...SILVER, 18),
            coin(25, ...SILVER, 24),
            note(100, "#b7dcb4", "#5f9a63", 156),
            note(500, "#cbb8e6", "#7d62ad", 156),
            note(1000, "#f6c99a", "#c9843c", 156),
            note(2000, "#9fdca9", "#3f9a55", 156),
        ],
        step: 5,
        unit: 100,
        cheap: [25, 200],
        medium: [100, 800],
        dear: [500, 1900],
        amounts: [[5, 50], [50, 200], [200, 1500]],
    },
    {
        id: "gbp",
        name: "UK pounds",
        flag: "🇬🇧",
        decimals: 2,
        denoms: [
            coin(1, ...COPPER, 20),
            coin(2, ...COPPER, 26),
            coin(5, ...SILVER, 18),
            coin(10, ...SILVER, 24.5),
            coin(20, ...SILVER, 21.4, { sides: 7 }),
            coin(50, ...SILVER, 27.3, { sides: 7 }),
            coin(100, ...GOLD, 23.4, { inner: "#d7dde6", sides: 12 }),
            coin(200, ...SILVER, 28.4, { inner: "#f0cb5a" }),
            note(500, "#8fdad4", "#3a9e97", 125),
            note(1000, "#f5be82", "#cb8030", 132),
            note(2000, "#c4a6e8", "#7c55b5", 139),
        ],
        step: 5,
        unit: 100,
        cheap: [25, 200],
        medium: [100, 800],
        dear: [500, 1900],
        amounts: [[5, 50], [50, 200], [200, 1500]],
    },
    {
        id: "eur",
        name: "Euros",
        flag: "🇪🇺",
        decimals: 2,
        denoms: [
            coin(1, ...COPPER, 16.3),
            coin(2, ...COPPER, 18.8),
            coin(5, ...COPPER, 21.3),
            coin(10, ...GOLD, 19.8),
            coin(20, ...GOLD, 22.3),
            coin(50, ...GOLD, 24.3),
            coin(100, ...SILVER, 23.3, { inner: "#f0cb5a" }),
            coin(200, ...GOLD, 25.8, { inner: "#d7dde6" }),
            note(500, "#d4d8de", "#8b94a3", 120),
            note(1000, "#f2a1a6", "#c4454f", 127),
            note(2000, "#a5c9ee", "#4577b5", 133),
        ],
        step: 5,
        unit: 100,
        cheap: [25, 200],
        medium: [100, 800],
        dear: [500, 1900],
        amounts: [[5, 50], [50, 200], [200, 1500]],
    },
    {
        id: "sgd",
        name: "Singapore dollars",
        flag: "🇸🇬",
        decimals: 2,
        denoms: [
            coin(5, ...GOLD, 16.8),
            coin(10, ...SILVER, 18.5),
            coin(20, ...SILVER, 21.4),
            coin(50, ...SILVER, 24.7),
            coin(100, ...GOLD, 22),
            note(200, "#e8a6d0", "#b04c8c", 126),
            note(500, "#a5dcae", "#3f9a55", 133),
            note(1000, "#f2a1a6", "#c4454f", 141),
        ],
        step: 5,
        unit: 100,
        cheap: [25, 200],
        medium: [100, 800],
        dear: [500, 1900],
        amounts: [[5, 50], [50, 200], [200, 1500]],
    },
    {
        id: "vnd",
        name: "Vietnamese dong",
        flag: "🇻🇳",
        decimals: 0,
        denoms: [
            note(1000, "#d6d98f", "#8d9230", 120),
            note(2000, "#bcd3c3", "#6a8f78", 125),
            note(5000, "#a9c0ea", "#4b6fb0", 130),
            note(10000, "#dcc98c", "#a58a2e", 132),
            note(20000, "#9cc9ee", "#3f86bf", 136),
            note(50000, "#f2a8c0", "#c24f78", 140),
            note(100000, "#9fd6a6", "#3f8f4c", 144),
            note(200000, "#e3a08f", "#a8473a", 148),
            note(500000, "#9db4e8", "#3f61b3", 152),
        ],
        step: 1000,
        unit: 10000,
        cheap: [5000, 20000],
        medium: [10000, 60000],
        dear: [50000, 180000],
        amounts: [[1000, 10000], [10000, 50000], [50000, 300000]],
    },
];

export const currencyById = (id: CurrencyId): Currency => CURRENCIES.find((c) => c.id === id)!;
export const denomByValue = (c: Currency, v: number) => c.denoms.find((d) => d.value === v)!;

// ---------- writing amounts ----------
const withCommas = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/**
 * An amount in words and symbols. Dollars, pounds and euros go before the number with two decimals ("$1.25", "£5.00").
 * Amounts under one dollar, pound or euro use the small unit: "25¢", "50p", "20c". Dong goes after the number with
 * commas and no decimals: "20,000₫".
 */
export function formatMoney(value: number, c: CurrencyId): string {
    if (c === "vnd") return `${withCommas(value)}₫`;
    const symbol = { usd: "$", gbp: "£", eur: "€", sgd: "$" }[c];
    if (value < 100) return `${value}${{ usd: "¢", gbp: "p", eur: "c", sgd: "¢" }[c]}`;
    return `${symbol}${Math.floor(value / 100)}.${String(value % 100).padStart(2, "0")}`;
}
/** The short name printed on a coin or note: "$5", "£2", "50p", "20,000₫". Whole units have no decimals. */
export function formatDenom(value: number, c: CurrencyId): string {
    if (c !== "vnd" && value >= 100 && value % 100 === 0) return formatMoney(value, c).replace(".00", "");
    return formatMoney(value, c);
}
/** The same, in words for reading aloud: "25 cents", "5 pounds". */
export function sayMoney(value: number, c: CurrencyId): string {
    if (c === "vnd") return `${withCommas(value)} dong`;
    const [big, small] = { usd: ["dollar", "cent"], gbp: ["pound", "pence"], eur: ["euro", "cent"], sgd: ["dollar", "cent"] }[c];
    const whole = Math.floor(value / 100);
    const rest = value % 100;
    const bigText = whole ? `${whole} ${big}${whole === 1 ? "" : "s"}` : "";
    const smallText = rest ? `${rest} ${small === "pence" ? (rest === 1 ? "penny" : "pence") : rest === 1 ? small : `${small}s`}` : "";
    return [bigText, smallText].filter(Boolean).join(" and ") || "nothing";
}

// ---------- counting ----------
export const totalOf = (counts: Counts) => Object.entries(counts).reduce((s, [v, n]) => s + Number(v) * n, 0);
export const piecesOf = (counts: Counts) => Object.values(counts).reduce((s, n) => s + n, 0);
export const cleanCounts = (counts: Counts): Counts => Object.fromEntries(Object.entries(counts).filter(([, n]) => n > 0));

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/**
 * The fewest coins and notes that make an amount, by dynamic programming (so it is right even when a greedy
 * "take the biggest first" answer is wrong). Returns null when the amount cannot be made.
 */
export function fewestCounts(amount: number, denoms: number[]): Counts | null {
    if (amount === 0) return {};
    const g = denoms.reduce(gcd, 0);
    if (g === 0 || amount % g !== 0) return null;
    const ds = denoms.map((d) => d / g);
    const n = amount / g;
    const best = new Array<number>(n + 1).fill(Infinity);
    const from = new Array<number>(n + 1).fill(0);
    best[0] = 0;
    for (let a = 1; a <= n; a++) {
        for (const d of ds) {
            if (d <= a && best[a - d] + 1 < best[a]) {
                best[a] = best[a - d] + 1;
                from[a] = d;
            }
        }
    }
    if (best[n] === Infinity) return null;
    const counts: Counts = {};
    for (let a = n; a > 0; a -= from[a]) counts[from[a] * g] = (counts[from[a] * g] ?? 0) + 1;
    return counts;
}
/** How few pieces make the amount (Infinity when it cannot be made). */
export const fewestPieces = (amount: number, denoms: number[]) => {
    const c = fewestCounts(amount, denoms);
    return c ? piecesOf(c) : Infinity;
};
/** The "biggest first" answer. It is only here to show where it goes wrong. */
export function greedyPieces(amount: number, denoms: number[]) {
    let left = amount;
    let n = 0;
    for (const d of [...denoms].sort((a, b) => b - a)) {
        n += Math.floor(left / d);
        left %= d;
    }
    return left === 0 ? n : Infinity;
}
export const canMake = (amount: number, denoms: number[]) => fewestCounts(amount, denoms) !== null;

/** The change from a payment: what is paid minus the price. Null if the payment is too small. */
export const changeDue = (paid: number, price: number) => (paid >= price ? paid - price : null);
/** The fewest coins and notes the shopkeeper hands back as change. */
export function giveChange(paid: number, price: number, denoms: number[]) {
    const due = changeDue(paid, price);
    return due === null ? null : fewestCounts(due, denoms);
}

/** Pick a payment: the smallest note or coin that covers the price, or the next one up when `skip` is 1. */
export function payWith(c: Currency, price: number, skip = 0) {
    const bigger = c.denoms.filter((d) => d.value > price).sort((a, b) => a.value - b.value);
    return bigger[Math.min(skip, bigger.length - 1)]?.value ?? c.denoms[c.denoms.length - 1].value;
}

/** Read the digits typed on a till keypad. Typing 1, 4, 5 means 145 in the smallest unit: $1.45 or 145 dong. */
export const tillValue = (digits: string) => (digits === "" ? 0 : Number(digits));
