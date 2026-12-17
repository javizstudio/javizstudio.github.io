// Security Lab missions. Defensive and educational: everything happens in a made-up sandbox inside the page.
// Companies and domains are invented (.example and .test names). Numbers are estimates under stated assumptions.

import { rotateQuiz } from "../python-course/kit";
import { averageCrackSeconds, BUCKETS, bitsChars, bitsWords, bucketOf, type SetId } from "./entropy";
import { analyseEmail, EMAILS, type Email } from "./email";
import { evaluatePlan, FW_RULES, judgeFirewall, SPOTS } from "./network";
import type { Answer, AssignRow, GenAnswer, Mission, SelGroup, SelectTask, Slot, SlotVariant, Verdict } from "./types";
import { urlTokens } from "./url";

export const WORLDS = [
    { icon: "🔑", title: "Passwords and accounts", summary: "Why length beats tricks, how much a password is worth, reuse, and the kinds of two-step login." },
    { icon: "🎣", title: "Phishing and scams", summary: "Read a link like a pro and spot the red flags in a fake inbox." },
    { icon: "🕸", title: "Web app security", summary: "See a small web app go wrong, then fix it: queries, output, CSP, CSRF, access checks, limits, headers and errors." },
    { icon: "🗝", title: "Secrets and supply chain", summary: "Keys in git, files to keep out of a repository, least privilege, lockfiles and signatures." },
    { icon: "📡", title: "Networks and devices", summary: "What the padlock means, public Wi-Fi, backups (3-2-1), a ransomware plan and a firewall." },
    { icon: "🛡", title: "Thinking like a defender", summary: "Threat modelling with STRIDE, reading logs, setting an alert, and the steps of incident response." },
] as const;

export const RANKS = [
    { from: 0, icon: "🐣", title: "Newcomer" },
    { from: 5, icon: "🔑", title: "Password Pro" },
    { from: 12, icon: "🎣", title: "Phish Spotter" },
    { from: 23, icon: "🕸", title: "App Fixer" },
    { from: 28, icon: "🗝", title: "Secret Keeper" },
    { from: 33, icon: "📡", title: "Network Guard" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🛡", title: "Security Defender" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

// ---------- small builders ----------

const quiz = (question: string, right: string, w1: string, w2: string) => ({ question, options: [right, w1, w2], answer: 0 });
const gen = (mode: GenAnswer["mode"], length: number, sets: SetId[], words: number): GenAnswer => ({ kind: "gen", mode, length, sets, words });
const sel = (...picked: string[]): Answer => ({ kind: "select", picked });
const asg = (...picks: number[]): Answer => ({ kind: "assign", picks: Object.fromEntries(picks.map((p, i) => [`r${i}`, p])) });
const ord = (...order: string[]): Answer => ({ kind: "order", order });
const fixPick = (...picks: number[]): Answer => ({ kind: "fix", picks });
const v = (code: string, value: string, why: string): SlotVariant => ({ code, value, why });
const slot = (id: string, label: string, variants: SlotVariant[]): Slot => ({ id, label, variants, start: 0 });
const rows = (specs: [string, string[], number][]): AssignRow[] => specs.map(([text, options, correct], i) => ({ id: `r${i}`, text, options, correct }));

function urlGroup(id: string, url: string): SelGroup {
    return { id, view: "url", single: true, url, items: urlTokens(url).map((t) => ({ id: `${id}:${t.role}`, label: t.text, sub: t.role })) };
}
const hostIds = (ids: string[]) => ids.map((id) => `${id}:host`);

function emailGroup(e: Email): { group: SelGroup; flags: ReturnType<typeof analyseEmail> } {
    const items = [{ id: `${e.id}:from`, label: e.fromAddr }];
    if (e.replyTo) items.push({ id: `${e.id}:replyto`, label: e.replyTo });
    e.lines.forEach((l, i) => items.push({ id: `${e.id}:${"link" in l ? "l" : "t"}${i}`, label: "link" in l ? l.link.text : l.text }));
    if (e.attachment) items.push({ id: `${e.id}:attach`, label: e.attachment });
    return { group: { id: e.id, view: "email", email: e, items }, flags: analyseEmail(e) };
}

function emailTask(prompt: string, ids: string[], facts?: string[]): SelectTask {
    const groups = ids.map((id) => emailGroup(EMAILS[id]));
    const why: Record<string, string> = {};
    groups.forEach((g) => g.flags.forEach((f) => (why[f.id] = f.why)));
    return { kind: "select", prompt, groups: groups.map((g) => g.group), correct: groups.flatMap((g) => g.flags.map((f) => f.id)), why, facts };
}

const KNOWN = ["Cobalt Bank is cobaltbank.example.", "Dapple Shop is dappleshop.example.", "Fennel Forum is fennelforum.example.", "Your employer Birch Studio is birchstudio.example."];

// ---------- World 1: passwords ----------

const SPECS: { text: string; bits: number }[] = [
    { text: "A 6-digit PIN", bits: bitsChars(6, ["digits"]) },
    { text: "10 random lowercase letters", bits: bitsChars(10, ["lower"]) },
    { text: "8 random characters from all four sets (94 symbols)", bits: bitsChars(8, ["lower", "upper", "digits", "symbols"]) },
    { text: "12 random characters from all four sets", bits: bitsChars(12, ["lower", "upper", "digits", "symbols"]) },
    { text: "A passphrase of 6 random words (7,776-word list)", bits: bitsWords(6) },
];
export const CRACK_RATE = 10_000_000_000;
const SPEC_BUCKETS = SPECS.map((s) => bucketOf(averageCrackSeconds(s.bits, CRACK_RATE)));

const ACCOUNTS = [
    { id: "birchmail", label: "Birchmail (your email)", pw: "tulip2019" },
    { id: "cobalt", label: "Cobalt Bank", pw: "r7!Lk#92pQ" },
    { id: "dapple", label: "Dapple Shop (this one just leaked)", pw: "tulip2019" },
    { id: "fennel", label: "Fennel Forum", pw: "tulip2019" },
    { id: "gymly", label: "Gymly", pw: "sunny-owl-41" },
    { id: "streamly", label: "Streamly", pw: "tulip2019" },
];

const w1: Mission[] = [
    {
        id: "length",
        world: 0,
        icon: "📏",
        title: "Length beats tricks",
        story: "The Chess Club site only lets you use lowercase letters. A friend says that makes any password weak. Is that true? Try it.",
        goal: "Reach at least 60 bits of strength using only a to z. Change the length.",
        hint: "Each lowercase letter adds about 4.7 bits. 60 divided by 4.7 is about 12.8, so you need 13 letters.",
        learned: "Strength grows with length times the log of the pool size. One more letter helps more than adding a symbol to a short password. Estimates assume a truly random password.",
        quiz: quiz("A password is chosen at random. What helps strength the most?", "Making it longer", "Adding one capital letter at the start", "Swapping a letter for a look-alike digit"),
        task: { kind: "gen", modes: ["chars"], sets: ["lower"], minBits: 60, start: gen("chars", 8, ["lower"], 4) },
        solution: gen("chars", 13, ["lower"], 4),
        wrong: [gen("chars", 12, ["lower"], 4), gen("chars", 13, ["lower", "upper", "digits", "symbols"], 4), gen("words", 8, ["lower"], 6)],
    },
    {
        id: "passphrase",
        world: 0,
        icon: "🗣",
        title: "Passphrases",
        story: "Random letters are hard to remember. A passphrase uses random words picked by dice from a list of 7,776 words. Each word adds the same amount of strength.",
        goal: "Reach at least 60 bits with a passphrase. Choose how many words.",
        hint: "One word from 7,776 is about 12.9 bits. You need at least 5 words.",
        learned: "A passphrase of 5 or 6 truly random words is both strong and easy to type. The words must be picked by dice or a program, not chosen by you.",
        quiz: quiz("Why must the words of a passphrase be picked at random?", "People pick the same popular words and patterns", "Random words are shorter", "Computers cannot read words"),
        task: { kind: "gen", modes: ["words"], sets: [], minBits: 60, start: gen("words", 4, [], 3) },
        solution: gen("words", 5, [], 5),
        wrong: [gen("words", 4, [], 4), gen("chars", 12, ["lower"], 5), gen("words", 2, [], 2)],
    },
    {
        id: "crack-time",
        world: 0,
        icon: "⏱",
        title: "How long to crack?",
        story: "A website's password database was stolen. It used a fast, unsalted hash. An attacker's rig tries 10 billion guesses a second. This is an estimate for one scenario, not a promise. Half of all possibilities is the average work.",
        goal: "Match each password to how long it takes to find on average at that rate.",
        hint: "Bits tell you the number of possibilities (2 to the power of bits). Divide half of it by 10 billion per second. A 6-digit PIN is only a million possibilities.",
        learned: "Weak short passwords fall in seconds against a fast hash. Four random words is about the same strength as 8 random characters. Slow hashes and unique passwords change the picture, so these are estimates.",
        quiz: quiz("What makes a stolen password database much harder to crack?", "A slow, salted hash such as bcrypt or Argon2", "Making the database file bigger", "Hiding the table name"),
        links: [{ href: "/playground/crypto-lab", label: "Crypto Lab: how hashes work" }],
        task: {
            kind: "assign",
            prompt: "Assumption: 10 billion guesses per second (fast unsalted hash, stolen database). Average time to find each password:",
            rows: SPECS.map((s, i) => ({ id: `r${i}`, text: s.text, options: [...BUCKETS], correct: SPEC_BUCKETS[i] })),
        },
        solution: asg(...SPEC_BUCKETS),
        wrong: [asg(0, 0, 0, 0, 0), asg(4, 4, 4, 4, 4), asg(...SPEC_BUCKETS.map((b) => (b + 1) % 5))],
    },
    {
        id: "reuse",
        world: 0,
        icon: "♻",
        title: "Reuse and credential stuffing",
        story: "Dapple Shop leaked its customer emails and passwords. Attackers now try the same email and password on other sites, all by program. This is called credential stuffing. Here is Maya's password manager audit.",
        goal: "Pick the OTHER accounts that the attackers can open with the leaked password.",
        hint: "Look for the same password text as the Dapple Shop one.",
        learned: "One leak opens every account that shares the password, and an email account lets attackers reset the rest. Use a password manager to make a different password for every site.",
        quiz: quiz("What is the best fix for password reuse?", "A password manager with a unique password per site", "One very long password for every site", "Change only the last digit each time"),
        task: {
            kind: "select",
            prompt: "Which other accounts are at risk right now?",
            groups: [{ id: "accounts", view: "list", items: ACCOUNTS.filter((a) => a.id !== "dapple").map((a) => ({ id: a.id, label: a.label, sub: `password: ${a.pw}` })) }],
            correct: ["birchmail", "fennel", "streamly"],
            why: { birchmail: "Same password. And an email account can reset the others.", fennel: "Same password.", streamly: "Same password." },
            facts: ["The leaked Dapple Shop password is tulip2019."],
        },
        solution: sel("birchmail", "fennel", "streamly"),
        wrong: [sel("birchmail", "fennel"), sel("birchmail", "fennel", "streamly", "gymly"), sel("cobalt", "gymly"), sel()],
    },
    {
        id: "mfa",
        world: 0,
        icon: "📲",
        title: "Two-step login",
        story: "A second step stops most account takeovers, but not all kinds are equal. A fake login page can ask for your password and your code, then pass both to the real site at once.",
        goal: "Mark each kind of second step as phishable or phishing-resistant.",
        hint: "A passkey or security key checks the website's real address. A code you type can be typed into a fake page.",
        learned: "Text codes, app codes and 'Approve' taps can all be relayed by a fake page. Passkeys and security keys (FIDO2) tie the login to the real site, so they resist phishing. Any second step still beats none.",
        quiz: quiz("Why does a passkey resist phishing?", "It only works for the real site's address", "It is longer than a password", "It is sent by text message"),
        task: {
            kind: "assign",
            prompt: "Can a fake login page trick you into giving this second step away?",
            rows: rows([
                ["A code sent by text message (SMS)", ["Can be phished", "Phishing-resistant"], 0],
                ["A 6-digit code from an authenticator app", ["Can be phished", "Phishing-resistant"], 0],
                ["A push message: 'Was this you? Approve'", ["Can be phished", "Phishing-resistant"], 0],
                ["A passkey on your phone or laptop", ["Can be phished", "Phishing-resistant"], 1],
                ["A hardware security key (FIDO2)", ["Can be phished", "Phishing-resistant"], 1],
            ]),
        },
        solution: asg(0, 0, 0, 1, 1),
        wrong: [asg(1, 1, 1, 1, 1), asg(0, 0, 0, 0, 0), asg(1, 0, 0, 1, 1)],
    },
];

// ---------- World 2: phishing ----------

const URLS_1 = ["https://www.example.com/shop/shoes", "https://login.cobaltbank.example/signin?next=/home", "https://cobaltbank.example.secure-login.test/verify", "http://dappleshop.example:8080/cart#top"];
const URLS_2 = ["https://cobaltbank.example@secure-pay.test/login", "https://secure-pay.test/https://cobaltbank.example/login", "https://secure-pay.test/?site=cobaltbank.example", "https://CobaltBank.example.login-help.test/", "https://xn--cobaltbnk-8xa.example/signin"];
const ids1 = URLS_1.map((_, i) => `u${i}`);
const ids2 = URLS_2.map((_, i) => `u${i}`);

const OWNER_ROWS: { host: string; options: string[]; correct: number }[] = [
    { host: "shop.dappleshop.example", options: ["example", "shop.dappleshop.example", "dappleshop.example"], correct: 2 },
    { host: "cobaltbank.example.secure-login.test", options: ["cobaltbank.example", "secure-login.test", "test"], correct: 1 },
    { host: "www.fennel-forum.co.uk", options: ["fennel-forum.co.uk", "co.uk", "www.fennel-forum.co.uk"], correct: 0 },
    { host: "support.birchstudio.example.help-desk.com", options: ["birchstudio.example", "support.birchstudio.example", "help-desk.com"], correct: 2 },
    { host: "a.b.c.dappleshop.example", options: ["c.dappleshop.example", "dappleshop.example", "a.b.c.dappleshop.example"], correct: 1 },
];

const triageIds = ["bankReal", "forumFake", "forumReal", "ceoFake"];

const w2: Mission[] = [
    {
        id: "url-parts",
        world: 1,
        icon: "🔗",
        title: "Read a link",
        story: "A link is built from parts: scheme, host, port, path. Only the HOST decides which server you visit. It sits right after https:// and ends at the first slash, question mark or hash.",
        goal: "Tap the host in each link.",
        hint: "Find https:// then read until the first / ? or #. A port like :8080 is not part of the host.",
        learned: "The host is between the scheme and the first slash (after any user@ part, and without the port). Words before it are only sub-names.",
        quiz: quiz("In https://login.shop.example/pay?x=1, which part is the host?", "login.shop.example", "shop.example/pay", "pay?x=1"),
        task: { kind: "select", prompt: "Tap the part that decides which server the link goes to.", groups: URLS_1.map((u, i) => urlGroup(`u${i}`, u)), correct: hostIds(ids1) },
        solution: sel(...hostIds(ids1)),
        wrong: [sel("u0:path", "u1:path", "u2:path", "u3:path"), sel("u0:host", "u1:host", "u2:path", "u3:host"), sel("u0:scheme", "u1:host", "u2:host", "u3:port")],
    },
    {
        id: "url-tricks",
        world: 1,
        icon: "🪤",
        title: "Tricky links",
        story: "Scammers put a trusted name in the wrong place: before an @ sign, in the path, in a query, or as a sub-name of their own site. They also use names that look like encoded foreign letters.",
        goal: "Tap the real host in each link.",
        hint: "Anything before an @ in the first part is a user name, not the site. Ignore the path and the query. In a.b.c, the owner is at the END.",
        learned: "A trusted name in the path, the query, a sub-name or before @ means nothing. Read from the first slash backwards: the end of the host (before the slash) is the owner. A host starting xn-- is an encoded name, so look at it twice.",
        quiz: quiz("In https://cobaltbank.example@secure-pay.test/ which site do you reach?", "secure-pay.test", "cobaltbank.example", "Both of them"),
        task: { kind: "select", prompt: "Tap the real host.", groups: URLS_2.map((u, i) => urlGroup(`u${i}`, u)), correct: hostIds(ids2) },
        solution: sel(...hostIds(ids2)),
        wrong: [sel("u0:userinfo", "u1:host", "u2:host", "u3:host", "u4:host"), sel("u0:host", "u1:path", "u2:path", "u3:host", "u4:host"), sel("u0:host", "u1:host", "u2:host", "u3:host", "u4:path")],
    },
    {
        id: "url-owner",
        world: 1,
        icon: "🏷",
        title: "Who owns that name?",
        story: "Hosts have layers. The owner is the part someone registered: one name plus a public suffix such as .com or .co.uk. Everything to the left is chosen freely by the owner. (Real tools use the full Public Suffix List. This game uses a short one.)",
        goal: "For each host, pick the owner's registered domain.",
        hint: "Take the public suffix (.com, .test, .co.uk) and add ONE more label to its left.",
        learned: "The registered domain is one label plus the public suffix. Anyone who owns secure-login.test can create cobaltbank.example.secure-login.test for free.",
        quiz: quiz("Who controls login.cobaltbank.example.secure-login.test?", "The owner of secure-login.test", "The owner of cobaltbank.example", "Nobody"),
        task: { kind: "assign", prompt: "Who owns each host name?", rows: rows(OWNER_ROWS.map((r) => [r.host, r.options, r.correct])) },
        solution: asg(...OWNER_ROWS.map((r) => r.correct)),
        wrong: [asg(0, 0, 0, 0, 0), asg(1, 1, 1, 1, 1), asg(...OWNER_ROWS.map((r) => (r.correct + 1) % 3))],
    },
    {
        id: "phish-bank",
        world: 1,
        icon: "📧",
        title: "Spot the red flags",
        story: "This email says it is from your bank. Tap each part that gives it away: the sender, a link, a line that pushes you to hurry.",
        goal: "Tap every red flag. Do not tap parts that are fine.",
        hint: "Compare the sender's domain letter by letter with the real one. Then compare what the link says with where it goes. One line threatens you with a deadline.",
        learned: "Look at the sender's domain, where links really go, and any pressure to act fast. Display names are easy to fake.",
        quiz: quiz("A link's text says cobaltbank.example but it points to cobaltbnak.example. What is it?", "A trick: the real destination is the one that counts", "A typing error by the bank", "A faster link"),
        task: emailTask("Tap the red flags in this email.", ["bankFake"], KNOWN),
        solution: sel(...analyseEmail(EMAILS.bankFake).map((f) => f.id)),
        wrong: [sel("bankFake:from"), sel("bankFake:from", "bankFake:l3", "bankFake:t0", "bankFake:t2"), sel("bankFake:t1", "bankFake:t4"), sel()],
    },
    {
        id: "phish-invoice",
        world: 1,
        icon: "📎",
        title: "Reply-to and attachments",
        story: "This one comes from the right domain. But the sender address can be faked, and replies can be sent somewhere else. Check the Reply-To address and the attachment too.",
        goal: "Tap every red flag.",
        hint: "Two addresses are shown. Do the domains match? Then look at the file name: what does it really end with?",
        learned: "A Reply-To on a different domain sends your answer to someone else. A file ending .exe, .scr, .html or .zip can run code, even if the name starts with .pdf. Open attachments only if you expected them.",
        quiz: quiz("invoice_4821.pdf.exe is really a...", "program (.exe)", "PDF document", "Picture"),
        task: emailTask("Tap the red flags in this email.", ["shopFake"], KNOWN),
        solution: sel(...analyseEmail(EMAILS.shopFake).map((f) => f.id)),
        wrong: [sel("shopFake:from"), sel("shopFake:attach"), sel("shopFake:replyto", "shopFake:attach"), sel("shopFake:from", "shopFake:replyto", "shopFake:attach", "shopFake:t2")],
    },
    {
        id: "triage",
        world: 1,
        icon: "📥",
        title: "Inbox triage",
        story: "Four emails arrived. Some are real, and real ones can have odd-looking but harmless parts, like a link through a sub-domain of the company's own site.",
        goal: "Tap the red flags in the emails that are fake. Tap nothing in the real ones.",
        hint: "Compare each sender and link with the real domains in the box. A link on links.cobaltbank.example is still owned by cobaltbank.example.",
        learned: "Judge each part against the real domain. A sub-name of the real domain is fine. A real name inside someone else's domain is not. Mixed emails train you to avoid both false alarms and missed scams.",
        quiz: quiz("A link goes to links.cobaltbank.example. Whose is it?", "Cobalt Bank's, because the owner is the end part", "A stranger's", "Nobody's"),
        task: emailTask("Tap the red flags. A real email has none.", triageIds, KNOWN),
        solution: sel(...triageIds.flatMap((id) => analyseEmail(EMAILS[id]).map((f) => f.id))),
        wrong: [sel("forumFake:l1"), sel("ceoFake:from", "ceoFake:replyto"), sel(...triageIds.flatMap((id) => analyseEmail(EMAILS[id]).map((f) => f.id)), "bankReal:attach"), sel(...triageIds.flatMap((id) => analyseEmail(EMAILS[id]).map((f) => f.id)).filter((id) => !id.startsWith("ceoFake")))],
    },
    {
        id: "scams",
        world: 1,
        icon: "📞",
        title: "Scams without links",
        story: "Many scams use no link at all: a text, a call, a 'boss' asking for a favour. They share the same tricks: urgency, authority, secrecy and unusual ways to pay.",
        goal: "Choose the safest reaction in each case.",
        hint: "Never use the contact details the message gives you. Look up the number or address yourself.",
        learned: "Stop, then verify with a number or address you found yourself. Real banks do not ask for your codes, and gift cards are not a way to pay a boss or a fee.",
        quiz: quiz("A caller from 'your bank' asks for the code just texted to you. You should...", "Hang up and call the number on your card", "Read it out, they know your name", "Ask them to read it first"),
        task: {
            kind: "assign",
            prompt: "What do you do?",
            rows: rows([
                ["A text: 'Your parcel is held. Pay $1.99 at parcel-fee.test.' You are not expecting a parcel.", ["Ignore it. If worried, type the courier's real address yourself.", "Pay quickly, it is only $1.99", "Reply to ask what the parcel is"], 0],
                ["An email from your boss's free webmail account asks you to buy gift cards today.", ["Buy them, you can ask later", "Call your boss on a number you already have", "Reply to the email to check"], 1],
                ["A caller says they are your bank's fraud team and asks for the code just texted to you.", ["Read the code, they already know your name", "Ask them to prove who they are first", "Hang up and call the number on your card"], 2],
                ["A website says you won a prize if you pay a small delivery fee in gift cards.", ["Pay with your card instead", "Do not pay. Real prizes do not ask for fees in gift cards.", "Pay, the prize is worth more"], 1],
            ]),
        },
        solution: asg(0, 1, 2, 1),
        wrong: [asg(1, 0, 0, 0), asg(2, 2, 1, 0), asg(0, 0, 0, 0)],
    },
];

// ---------- World 3: web app security ----------

const w3: Mission[] = [
    {
        id: "sqli-search",
        world: 2,
        icon: "🔎",
        title: "Build a query safely",
        story: "A shop search builds its SQL by gluing the shopper's text into a string. Watch what the sandbox does with odd input. Even an honest shopper looking for kids' toys breaks it.",
        goal: "Change the code so the odd inputs stay plain data and normal searches still work.",
        hint: "Keep the SQL text and the user's value apart. A placeholder (?) lets the database treat the value as data only.",
        learned: "Never build SQL by joining strings. A parameterised query sends the shape of the query and the values separately, so input cannot change the query. Blocklists and quote-stripping miss cases and break honest input.",
        quiz: quiz("What does a parameterised query do?", "Keeps the user's value separate from the SQL text", "Encrypts the table", "Makes the query run faster"),
        task: {
            kind: "fix",
            app: "search",
            file: "search.js",
            code: ['app.get("/search", (req, res) => {', "  const category = req.query.category;", "{{query}}", "  res.send(rows);", "});"],
            slots: [
                slot("query", "How the query is built", [
                    v(`  const rows = db.all("SELECT name FROM products WHERE category = '" + category + "' AND public = 1");`, "concat", "The input is glued into the SQL text, so it can change the query."),
                    v(`  const safe = category.replace(/'/g, "");\n  const rows = db.all("SELECT name FROM products WHERE category = '" + safe + "' AND public = 1");`, "strip", "Removing quotes hides one trick and breaks honest input like kids' toys."),
                    v(`  if (/\\bOR\\b|--|;/.test(category)) return res.status(400).send("Blocked");\n  const rows = db.all("SELECT name FROM products WHERE category = '" + category + "' AND public = 1");`, "blocklist", "A list of bad words always misses a spelling you did not think of."),
                    v(`  const rows = db.all("SELECT name FROM products WHERE category = ? AND public = 1", [category]);`, "param", "The value travels separately. It can never become SQL."),
                ]),
            ],
        },
        solution: fixPick(3),
        wrong: [fixPick(0), fixPick(1), fixPick(2)],
    },
    {
        id: "sqli-login",
        world: 2,
        icon: "🚪",
        title: "A login that cannot be talked into it",
        story: "The login form checks the name and password with one SQL query. In the sandbox, odd input signs in without the password.",
        goal: "Fix the login so odd input fails and real users still get in.",
        hint: "Same idea as the search: use placeholders for both the name and the password.",
        learned: "The same rule protects every query: values go in as parameters. (Real sites also store passwords as slow salted hashes, never plain text.)",
        quiz: quiz("Which user input needs a parameterised query?", "Every value that comes from outside", "Only passwords", "Only text with quotes"),
        links: [{ href: "/playground/spring-security-lab", label: "Spring Security Lab: real login flows" }],
        task: {
            kind: "fix",
            app: "login",
            file: "login.js",
            code: ['app.post("/login", (req, res) => {', "  const { name, password } = req.body;", "{{query}}", '  if (rows.length) res.send("Logged in as " + rows[0].name);', '  else res.status(401).send("Wrong name or password");', "});"],
            slots: [
                slot("query", "How the query is built", [
                    v(`  const rows = db.all("SELECT name FROM users WHERE name = '" + name + "' AND password = '" + password + "'");`, "concat", "Both values are glued into the SQL text."),
                    v(`  if (/--|;/.test(name + password)) return res.sendStatus(400);\n  const rows = db.all("SELECT name FROM users WHERE name = '" + name + "' AND password = '" + password + "'");`, "blocklist", "Blocking -- and ; leaves other ways to change the query."),
                    v(`  const clean = (s) => s.replace(/'/g, "");\n  const rows = db.all("SELECT name FROM users WHERE name = '" + clean(name) + "' AND password = '" + clean(password) + "'");`, "strip", "Removing quotes changes honest passwords that contain a quote."),
                    v(`  const rows = db.all("SELECT name FROM users WHERE name = ? AND password = ?", [name, password]);`, "param", "Both values are bound as data."),
                ]),
            ],
        },
        solution: fixPick(3),
        wrong: [fixPick(0), fixPick(1), fixPick(2)],
    },
    {
        id: "xss-reflected",
        world: 2,
        icon: "🪞",
        title: "Reflected text",
        story: "The search page shows what you typed: 'Results for ...'. If it puts the text into the page as it is, text that looks like HTML becomes real page parts. The sandbox lists what the browser would build.",
        goal: "Make the page show typed text as text, in the heading and in the box.",
        hint: "Encode the five special characters & < > \" ' when you put user text into HTML.",
        learned: "Output encoding turns < into &lt; so the browser shows it as text. Encode for the place you are writing into (HTML text, attribute, URL, script). Removing <script> or only < and > leaves other ways in.",
        quiz: quiz("What is the main defence against reflected and stored XSS?", "Encode user text for where it is written", "Hide the page source", "Ask users not to type angle brackets"),
        task: {
            kind: "fix",
            app: "xss-reflected",
            file: "search-page.js",
            code: ['app.get("/search", (req, res) => {', "  const q = req.query.q;", "{{output}}", '  res.send(`<h2>Results for ${shown}</h2><input name="q" value="${shown}">`);', "});"],
            slots: [
                slot("output", "What is put into the page", [
                    v("  const shown = q;", "raw", "The text is written as it came in."),
                    v('  const shown = q.replace(/<script[\\s\\S]*?<\\/script>/gi, "");', "strip", "Only removes <script>. Other tags and attributes still work."),
                    v('  const shown = q.replace(/</g, "&lt;").replace(/>/g, "&gt;");', "angle", "Stops new tags, but a quote still ends the attribute early."),
                    v("  const shown = escapeHtml(q);  // & < > \" '", "encode", "Every special character becomes plain text."),
                ]),
            ],
        },
        solution: fixPick(3),
        wrong: [fixPick(0), fixPick(1), fixPick(2)],
    },
    {
        id: "xss-stored",
        world: 2,
        icon: "💬",
        title: "Stored comments",
        story: "A comment board keeps what visitors post and shows it to everyone. If a comment becomes page parts, it hits every visitor, not only the one who posted it.",
        goal: "Make comments show as written for every visitor.",
        hint: "Encode the comment when you put it into the page. Rejecting some words or long comments is not a fix.",
        learned: "Stored XSS is worse than reflected because it waits for every visitor. Encode on output, every time. Filters on input are fragile. A Content-Security-Policy is a second layer.",
        quiz: quiz("Why is stored XSS often worse than reflected XSS?", "It runs for every visitor who opens the page", "It needs no browser", "It only affects the author"),
        task: {
            kind: "fix",
            app: "xss-stored",
            file: "comments.js",
            code: ['app.post("/comments", (req, res) => {', "  const text = req.body.text;", "{{defence}}", "});", "", "// the page builds:  <li><b>${c.author}</b>: ${c.text}</li>"],
            slots: [
                slot("defence", "What happens to a comment", [
                    v('  db.insert({ author: "guest", text });  // shown as it was sent', "raw", "The comment is shown exactly as sent."),
                    v('  if (/<script/i.test(text)) return res.sendStatus(400);\n  db.insert({ author: "guest", text });', "blockscript", "Blocks one tag. Other tags and attributes still work."),
                    v('  if (text.length > 40) return res.sendStatus(400);\n  db.insert({ author: "guest", text });', "limit", "Short payloads are short. Length is not safety."),
                    v('  db.insert({ author: "guest", text });\n  // the page builds:  <li><b>${c.author}</b>: ${escapeHtml(c.text)}</li>', "encode", "Encoded on output: it is always shown as text."),
                ]),
            ],
        },
        solution: fixPick(3),
        wrong: [fixPick(0), fixPick(1), fixPick(2)],
    },
    {
        id: "csp",
        world: 2,
        icon: "🧱",
        title: "A safety net: CSP",
        story: "Even careful sites make mistakes. A Content-Security-Policy header tells the browser which scripts it may run. If a script gets injected, the browser can still refuse it.",
        goal: "Choose a policy that blocks injected scripts, inline and from other sites, and still runs the site's own script.",
        hint: "Allow scripts only from 'self'. 'unsafe-inline' and wildcard sources undo the protection.",
        learned: "script-src 'self' (or default-src 'self') allows your own script files and blocks inline and foreign scripts. 'unsafe-inline', * and https: let attacks through. 'none' breaks your site. CSP is a second layer, not a replacement for encoding.",
        quiz: quiz("What does script-src 'self' do?", "Only runs scripts loaded from your own site", "Blocks all images", "Hides your scripts"),
        task: {
            kind: "fix",
            app: "csp",
            file: "headers.js",
            code: ["app.use((req, res, next) => {", "{{policy}}", "  next();", "});"],
            slots: [
                slot("policy", "The policy header", [
                    v("  // no Content-Security-Policy header", "none", "With no policy the browser runs any script on the page."),
                    v('  res.setHeader("Content-Security-Policy", "default-src *");', "star", "* allows scripts from any site."),
                    v('  res.setHeader("Content-Security-Policy", "script-src https:");', "https", "Any https site may supply scripts, including an attacker's."),
                    v(`  res.setHeader("Content-Security-Policy", "script-src 'self' 'unsafe-inline'");`, "inline", "'unsafe-inline' allows injected inline scripts."),
                    v(`  res.setHeader("Content-Security-Policy", "script-src 'self'");`, "self", "Only your own script files may run."),
                    v(`  res.setHeader("Content-Security-Policy", "script-src 'none'");`, "nothing", "Blocks everything, including your own script."),
                    v(`  res.setHeader("Content-Security-Policy", "default-src 'self'");`, "defself", "Everything must come from your own site."),
                ]),
            ],
        },
        solution: fixPick(4),
        wrong: [fixPick(0), fixPick(1), fixPick(2), fixPick(3), fixPick(5)],
    },
    {
        id: "csrf",
        world: 2,
        icon: "🎭",
        title: "Forged requests (CSRF)",
        story: "You are logged in at the bank. A page on another site makes your browser send a form to the bank, and the browser attaches your cookie. The bank cannot tell it from your own form. (Chrome now defaults to SameSite=Lax, but the sandbox shows the older behaviour of other browsers, and you should not rely on defaults.)",
        goal: "Stop forged requests from another site and keep the bank's own form working.",
        hint: "Two good tools: tell the browser not to send the cookie on cross-site posts (SameSite), and check a secret token that only your own page knows.",
        learned: "Use SameSite=Lax or Strict cookies, plus a per-session CSRF token or an Origin check for state-changing requests. Being logged in proves nothing about who sent the request. A token that is the same for everybody is not secret.",
        quiz: quiz("What does a CSRF token prove?", "The request came from a page your own site served", "The user has a strong password", "The connection is encrypted"),
        links: [{ href: "/playground/spring-security-lab", label: "Spring Security Lab: CSRF in Spring" }, { href: "/playground/jwt-workshop", label: "JWT Workshop: cookies and tokens" }],
        task: {
            kind: "fix",
            app: "csrf",
            file: "bank.js",
            code: ['app.post("/login", (req, res) => {', "  const id = createSession(req.body.name);", "{{cookie}}", '  res.redirect("/account");', "});", "", 'app.post("/transfer", (req, res) => {', "  const user = sessionUser(req.cookies.sid);", "{{check}}", "  bank.transfer(user, req.body.to, req.body.amount);", "});"],
            slots: [
                slot("cookie", "The session cookie", [
                    v('  res.cookie("sid", id, { httpOnly: true, secure: true });  // no SameSite', "unset", "Without SameSite, older browsers attach the cookie to cross-site posts."),
                    v('  res.cookie("sid", id, { httpOnly: true, secure: true, sameSite: "none" });', "none", "None sends the cookie on every cross-site request."),
                    v('  res.cookie("sid", id, { httpOnly: true, secure: true, sameSite: "lax" });', "lax", "Lax holds the cookie back on cross-site form posts."),
                    v('  res.cookie("sid", id, { httpOnly: true, secure: true, sameSite: "strict" });', "strict", "Strict never sends it cross-site. Safer, but a link from an email shows you logged out."),
                ]),
                slot("check", "The check on /transfer", [
                    v("  // (no extra check)", "nothing", "Anyone who can make the browser send the cookie can move money."),
                    v("  if (!user) return res.sendStatus(401);  // the cookie proves who they are", "cookie", "The forged request carries the cookie too, so it passes."),
                    v('  if (req.body.token !== "x7Qp-2024") return res.sendStatus(403);', "static", "The same token for everyone: an attacker has one from their own account."),
                    v("  if (req.body.token !== user.csrfToken) return res.sendStatus(403);", "token", "A token tied to this session, which another site cannot read."),
                    v('  if (req.headers.origin !== "https://bank.example") return res.sendStatus(403);', "origin", "The browser says which site sent the form. Foreign sites are refused."),
                ]),
            ],
        },
        solution: fixPick(2, 3),
        wrong: [fixPick(0, 0), fixPick(0, 1), fixPick(0, 2), fixPick(1, 1), fixPick(1, 0)],
    },
    {
        id: "idor",
        world: 2,
        icon: "🧾",
        title: "Whose invoice is it?",
        story: "Maya opens /invoices/1. If she changes the number to 2, does she see Ben's invoice? This mistake is called IDOR (insecure direct object reference), a kind of broken access control, and it is the top item on the OWASP Top 10.",
        goal: "Make each invoice visible only to its owner.",
        hint: "Check on the server that the invoice belongs to the person asking. The client's headers and secret-looking ids are not proof.",
        learned: "Check access on the server for every object, every time: is THIS user allowed THIS record? Hard-to-guess ids help a little but do not replace the check. Never trust a role the client sends.",
        quiz: quiz("What is the best defence against IDOR?", "A server-side check that the record belongs to the user", "Long random ids only", "A hidden form field"),
        links: [{ href: "/playground/spring-security-lab", label: "Spring Security Lab: method security" }],
        task: {
            kind: "fix",
            app: "idor",
            file: "invoices.js",
            code: ['app.get("/invoices/:id", (req, res) => {', "  const invoice = db.invoice(req.params.id);", "{{authz}}", "  res.json(invoice);", "});"],
            slots: [
                slot("authz", "The access check", [
                    v("  // no check", "none", "Anyone who knows or guesses an id gets the invoice."),
                    v("  if (!req.user) return res.sendStatus(401);", "loggedin", "Any signed-in user can read any invoice."),
                    v('  if (!req.user) return res.sendStatus(401);\n  if (req.headers["x-role"] !== "admin" && invoice.owner !== req.user.id) return res.sendStatus(404);', "header", "The client chooses its own X-Role header."),
                    v("  // invoice ids are now long random strings, no other check", "obscure", "If an id leaks in a shared link, anybody can use it."),
                    v("  if (!req.user || invoice.owner !== req.user.id) return res.sendStatus(404);", "owner", "Only the owner gets the record. Others see 'not found'."),
                ]),
            ],
        },
        solution: fixPick(4),
        wrong: [fixPick(0), fixPick(1), fixPick(2), fixPick(3)],
    },
    {
        id: "path",
        world: 2,
        icon: "📂",
        title: "Files outside the folder",
        story: "A download page serves files from the public folder. A name like ../config/secrets.env tries to climb out of it. The sandbox shows which file would be opened.",
        goal: "Serve only files inside the public folder.",
        hint: "Resolve the final path first, then check it still starts with the public folder. Removing '../' once can be undone by a name like ....//",
        learned: "Resolve the full path, then check it stays inside the allowed folder (or only accept names from a list). Removing '../' or checking the extension is not enough.",
        quiz: quiz("What stops path traversal best?", "Resolve the path and check it stays in the folder", "Remove the first ../ you see", "Only check the file ending"),
        task: {
            kind: "fix",
            app: "path",
            file: "download.js",
            code: ['app.get("/download", (req, res) => {', "  const name = req.query.name;", "{{check}}", "  res.sendFile(file);", "});"],
            slots: [
                slot("check", "Choosing the file", [
                    v('  const file = BASE + "/" + name;', "raw", "The name is joined as it is, so .. can climb out."),
                    v('  const file = BASE + "/" + name.replace(/\\.\\.\\//g, "");', "strip", "One pass of removal is undone by ....// (it turns into ../)."),
                    v('  if (!/\\.(pdf|png)$/.test(name)) return res.sendStatus(403);\n  const file = BASE + "/" + name;', "ext", "A private .png outside the folder still ends in .png."),
                    v('  if (!ALLOWED.includes(name)) return res.sendStatus(403);\n  const file = BASE + "/" + name;', "allow", "Only names on a list are served."),
                    v('  const file = path.resolve(BASE, name);\n  if (!file.startsWith(BASE + "/")) return res.sendStatus(403);', "prefix", "The final path is checked after .. is resolved."),
                ]),
            ],
        },
        solution: fixPick(4),
        wrong: [fixPick(0), fixPick(1), fixPick(2)],
    },
    {
        id: "rate",
        world: 2,
        icon: "🚦",
        title: "Slow the guessing",
        story: "An attacker has a list of 200 common passwords. The right one is number 120. Without a limit on the server, they get in within a minute. The sandbox plays 200 attempts against your login.",
        goal: "Stop guessing, but let Maya make two typos.",
        hint: "A limit in the page's JavaScript can be skipped, since the attacker talks to the server directly. A per-IP limit is dodged by using many IPs. Count failures per account.",
        learned: "Limit failed logins on the server, per account (and also per IP). Add delays or a lock for a short time. A lock per account can be abused to lock someone out, so use short locks and alerts.",
        quiz: quiz("Where must a login limit be enforced?", "On the server", "In the page's JavaScript", "In the browser's cache"),
        task: {
            kind: "fix",
            app: "rate",
            file: "login.js",
            code: ['app.post("/login", (req, res) => {', "{{limit}}", "  const ok = checkPassword(req.body.name, req.body.password);", "  if (!ok) recordFailure(req);", "  res.sendStatus(ok ? 200 : 401);", "});"],
            slots: [
                slot("limit", "The limit", [
                    v("  // no limit", "none", "Unlimited guesses."),
                    v("  // the login page's JavaScript stops after 5 clicks", "client", "The attacker never uses your page. A browser rule is not a server rule."),
                    v("  if (failuresFrom(req.ip) >= 5) return res.sendStatus(429);", "ip", "One computer is stopped. A botnet with many IPs is not."),
                    v("  if (failuresFor(req.body.name) >= 5) return res.sendStatus(429);  // for 15 minutes", "account", "Five failures per account, from any address, then a pause."),
                ]),
            ],
        },
        solution: fixPick(3),
        wrong: [fixPick(0), fixPick(1), fixPick(2)],
    },
    {
        id: "headers",
        world: 2,
        icon: "📋",
        title: "Secure headers",
        story: "Browsers have safety features that a server switches on with response headers. The sandbox shows four risky scenes. Your own dashboard also shows the report page in a frame, and that must keep working.",
        goal: "Set the headers so the four risky scenes are safe and your dashboard still works.",
        hint: "HSTS needs a long max-age. Frames: SAMEORIGIN or frame-ancestors 'self'. nosniff stops guessing file types. Hide software versions.",
        learned: "Strict-Transport-Security (HSTS) makes browsers use https. X-Content-Type-Options: nosniff stops type guessing. X-Frame-Options or CSP frame-ancestors stops framing. Do not publish exact software versions. HSTS protects returning visitors; the very first visit needs preload or a redirect.",
        quiz: quiz("What does X-Content-Type-Options: nosniff do?", "Stops the browser guessing a file's type", "Encrypts the file", "Hides the file"),
        task: {
            kind: "fix",
            app: "headers",
            file: "headers.js",
            code: ["app.use((req, res, next) => {", "{{hsts}}", "{{sniff}}", "{{frame}}", "{{leak}}", "  next();", "});"],
            slots: [
                slot("hsts", "HSTS", [v("  // no Strict-Transport-Security", "none", "The browser may start on plain http."), v('  res.setHeader("Strict-Transport-Security", "max-age=0");', "zero", "max-age=0 switches the rule off."), v('  res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");', "on", "For a year, the browser uses https on its own.")]),
                slot("sniff", "File types", [v("  // no X-Content-Type-Options", "none", "The browser may guess a text file is a script."), v('  res.setHeader("X-Content-Type-Options", "nosniff");', "on", "The browser trusts the declared type.")]),
                slot("frame", "Framing", [v("  // anyone may frame the page", "none", "Any site can show your page in a frame."), v('  res.setHeader("X-Frame-Options", "ALLOW-FROM https://partner.example");', "allow", "ALLOW-FROM is obsolete. Modern browsers ignore it."), v('  res.setHeader("X-Frame-Options", "SAMEORIGIN");', "xfo", "Only your own site may frame the page."), v(`  res.setHeader("Content-Security-Policy", "frame-ancestors 'self'");`, "csp", "The modern way to say the same."), v('  res.setHeader("X-Frame-Options", "DENY");', "deny", "No frames at all. Safe, but it breaks your own dashboard that shows the report page.")]),
                slot("leak", "Version leaks", [v("  // sends Server: nginx/1.18.0 and X-Powered-By: PHP/7.4.3", "both", "Exact versions help someone look up known holes."), v("  // server_tokens off;  (the Server header stays, without a version)", "hidden", "No version number is shown."), v('  res.removeHeader("X-Powered-By");  // and server_tokens off', "removed", "Nothing about the software is shown.")]),
            ],
        },
        solution: fixPick(2, 1, 2, 2),
        wrong: [fixPick(0, 0, 0, 0), fixPick(1, 0, 1, 0), fixPick(2, 1, 1, 2), fixPick(2, 1, 2, 0), fixPick(2, 1, 4, 2)],
    },
    {
        id: "errors",
        world: 2,
        icon: "🙈",
        title: "Safe error messages",
        story: "When the server fails, what does the visitor see? Stack traces and messages show file paths, addresses and user names. Attackers love them. But support still needs the details, somewhere safe.",
        goal: "Show visitors a plain message and keep the details in the server log, linked by a reference.",
        hint: "Make a reference code, log the full error with it, and send only the reference to the visitor.",
        learned: "Show a generic message and a reference. Log the details on the server. Never show stack traces, paths, SQL or addresses to visitors. Logs need care too: do not log passwords.",
        quiz: quiz("What should a visitor see after a server error?", "A plain message with a reference code", "The full stack trace", "The database address"),
        task: {
            kind: "fix",
            app: "errors",
            file: "errors.js",
            code: ["app.use((err, req, res, next) => {", "{{handler}}", "});"],
            slots: [
                slot("handler", "The error handler", [
                    v("  res.status(500).send(err.stack);", "stack", "Shows file paths and line numbers."),
                    v("  res.status(500).send(err.message);", "message", "Messages often include addresses, users and paths."),
                    v('  res.status(500).send("Error code: " + err.code);', "code", "Tells a stranger what is running inside."),
                    v('  res.status(500).send("Internal error");', "quiet", "Safe, but support cannot find the cause."),
                    v('  const ref = newReference();\n  logger.error(ref, err);  // details stay on the server\n  res.status(500).send("Something went wrong. Reference: " + ref);', "log", "Visitors see little. Support finds the details by reference."),
                ]),
            ],
        },
        solution: fixPick(4),
        wrong: [fixPick(0), fixPick(1), fixPick(2), fixPick(3)],
    },
];

// ---------- World 4: secrets and supply chain ----------

const FILES = [
    { id: "env", label: ".env", sub: "API keys and passwords for this machine" },
    { id: "envex", label: ".env.example", sub: "names of the settings, with fake values" },
    { id: "app", label: "src/app.ts", sub: "the program" },
    { id: "rsa", label: "id_rsa", sub: "a private SSH key" },
    { id: "prod", label: "config/prod-secrets.json", sub: "production passwords" },
    { id: "lock", label: "package-lock.json", sub: "exact versions of every package" },
    { id: "readme", label: "README.md", sub: "how to run the project" },
    { id: "nm", label: "node_modules/", sub: "downloaded packages, rebuilt from the lockfile" },
];

const LP_ITEMS = [
    { id: "read", label: "Read files in the reports bucket" },
    { id: "write", label: "Write files in the reports bucket" },
    { id: "delete", label: "Delete files in any bucket" },
    { id: "readall", label: "Read every bucket in the account" },
    { id: "admin", label: "Full administrator access" },
    { id: "mail", label: "Send email through the mail service" },
    { id: "customers", label: "Read the customers database" },
];
const LP_NEED = ["read", "mail"];

function judgeLeast(picked: string[]): Verdict {
    const missing = LP_NEED.filter((x) => !picked.includes(x));
    const extra = picked.filter((x) => !LP_NEED.includes(x));
    if (!missing.length && !extra.length) return { ok: true, message: "The job can do its work and nothing more." };
    const bits: string[] = [];
    if (missing.length) bits.push(`the job cannot do: ${missing.map((m) => LP_ITEMS.find((i) => i.id === m)!.label.toLowerCase()).join(", ")}`);
    if (extra.length) bits.push(`it has power it does not need: ${extra.map((m) => LP_ITEMS.find((i) => i.id === m)!.label.toLowerCase()).join(", ")}`);
    return { ok: false, message: `Not yet: ${bits.join("; ")}.` };
}

const w4: Mission[] = [
    {
        id: "git-secret",
        world: 3,
        icon: "🕳",
        title: "A key in git history",
        story: "You committed a file with a cloud API key, then deleted it in the next commit. The key is still in the history, and anyone who cloned the repository (or a bot scanning public repositories) can read it.",
        goal: "Put the response steps in the best order.",
        hint: "First make the key useless. Everything else is cleaning up. Removing it from history does not undo copies that already exist.",
        learned: "Treat a leaked secret as stolen: revoke and replace it first, look for misuse, then clean up and prevent. Rewriting history alone is not enough, because copies and forks may exist.",
        quiz: quiz("A key was pushed to a public repository. What comes first?", "Revoke the key and make a new one", "Delete the repository", "Wait to see if anyone notices"),
        task: {
            kind: "order",
            prompt: "Use the arrow buttons. First step at the top.",
            steps: [
                { id: "a", text: "Revoke the leaked key and make a new one" },
                { id: "b", text: "Check the provider's logs for use you do not recognise" },
                { id: "c", text: "Store the new key in a secret manager or the server's environment" },
                { id: "d", text: "Remove the old key from the git history (and tell the team to re-clone)" },
                { id: "e", text: "Add .env to .gitignore and turn on secret scanning for new commits" },
            ],
            correct: ["a", "b", "c", "d", "e"],
            start: ["d", "e", "a", "c", "b"],
        },
        solution: ord("a", "b", "c", "d", "e"),
        wrong: [ord("d", "a", "b", "c", "e"), ord("b", "a", "c", "d", "e"), ord("e", "d", "c", "b", "a")],
    },
    {
        id: "gitignore",
        world: 3,
        icon: "🙅",
        title: "Keep it out of git",
        story: "A .gitignore file lists files that git will not track. Some files are secret, some are huge and rebuilt anyway, and some MUST be shared.",
        goal: "Pick every file that belongs in .gitignore.",
        hint: "Secrets and keys: ignore. Things the build recreates: ignore. The lockfile and the example settings file help everyone: commit them.",
        learned: "Ignore .env files, private keys and production secrets. Commit .env.example (fake values) and the lockfile. Ignoring does not remove a file that is already tracked, so add the rule before the first commit.",
        quiz: quiz("Which file should be committed?", ".env.example with fake values", ".env with real keys", "id_rsa"),
        task: {
            kind: "select",
            prompt: "Which files belong in .gitignore?",
            groups: [{ id: "files", view: "list", items: FILES.map((f) => ({ id: f.id, label: f.label, sub: f.sub })) }],
            correct: ["env", "rsa", "prod", "nm"],
            why: { env: "Real keys and passwords.", rsa: "A private key must stay private.", prod: "Production passwords.", nm: "Large, and rebuilt from the lockfile." },
        },
        solution: sel("env", "rsa", "prod", "nm"),
        wrong: [sel("env", "rsa", "prod"), sel("env", "rsa", "prod", "nm", "lock"), sel("env", "envex", "rsa", "prod", "nm"), sel()],
    },
    {
        id: "least-privilege",
        world: 3,
        icon: "🔒",
        title: "Least privilege",
        story: "A nightly job reads files from the reports bucket and emails a summary. If its key leaks, an attacker gets everything the key can do. Give it only what the job needs.",
        goal: "Choose the smallest set of permissions that lets the job work.",
        hint: "The job reads reports and sends one email. It never writes, deletes or touches the customer data.",
        learned: "Give each person and program only the access its job needs, and no more. A leaked key with small powers does small damage. Review permissions from time to time.",
        quiz: quiz("A job only reads one bucket. What should its key allow?", "Reading that one bucket", "Everything, so it never fails", "Read and delete in all buckets"),
        task: { kind: "select", prompt: "Tick the permissions to give the job.", groups: [{ id: "perm", view: "list", items: LP_ITEMS }], judge: judgeLeast },
        solution: sel("read", "mail"),
        wrong: [sel("read"), sel("read", "mail", "write"), sel("admin"), sel("readall", "mail"), sel()],
    },
    {
        id: "dependencies",
        world: 3,
        icon: "📦",
        title: "Lockfiles and updates",
        story: "Your app uses hundreds of packages written by others. Attackers target them: look-alike names (typosquatting), poisoned updates, and old versions with known holes.",
        goal: "Choose the safe habit in each case.",
        hint: "A lockfile pins exact versions. Fixes come from updates. Unknown packages need a look before they run.",
        learned: "Commit the lockfile and install from it in CI (npm ci). Update promptly when a fix exists, with tests. Check names and publishers before adding a package, and be wary of install scripts.",
        quiz: quiz("What does npm ci do?", "Installs exactly what the lockfile says", "Upgrades every package", "Deletes the lockfile"),
        task: {
            kind: "assign",
            prompt: "What do you do?",
            rows: rows([
                ["CI should install exactly the versions you tested.", ["Run npm ci (installs from the lockfile)", "Run npm install (may change versions)", "Delete the lockfile first"], 0],
                ["You want a package called reqeusts-utils. It looks almost like the popular requests-utils.", ["Install it, the name is close enough", "Stop and check the exact name, publisher and downloads", "Install it with --force"], 1],
                ["An advisory says your version of a library has a hole. A fixed version exists.", ["Wait, nobody has attacked it yet", "Delete the lockfile and hope", "Update to the fixed version, run the tests, ship"], 2],
                ["A new package has an install script that downloads and runs a file from some site.", ["Read it first, or skip the package", "Run it. Install scripts are always safe.", "Run it as administrator"], 0],
            ]),
        },
        solution: asg(0, 1, 2, 0),
        wrong: [asg(1, 0, 0, 1), asg(0, 0, 0, 0), asg(2, 2, 2, 2)],
    },
    {
        id: "signed",
        world: 3,
        icon: "✍",
        title: "Hashes and signatures",
        story: "How do you know a download is the one the author made? A checksum, a signature and a lockfile hash each prove something different.",
        goal: "Pick what each one really tells you.",
        hint: "A hash tells you the bytes match. A signature adds WHO made it. Neither says the code is good.",
        learned: "A matching checksum shows the file equals what the page lists (not who made it, if the page itself is hacked). A signature shows the holder of a key signed it. Lockfile hashes make installs fail if a registry serves different content. None proves the code is bug-free.",
        quiz: quiz("A valid signature from a publisher's key means...", "The file was signed by the key's holder and not changed since", "The code has no bugs", "The key can never be stolen"),
        links: [{ href: "/playground/crypto-lab", label: "Crypto Lab: signatures and hashes" }],
        task: {
            kind: "assign",
            prompt: "What does it prove?",
            rows: rows([
                ["A download page lists a SHA-256. Yours matches. This shows...", ["The publisher is honest", "The file matches what the page lists", "The file has no viruses"], 1],
                ["A signature made with the publisher's private key checks out with their public key. This shows...", ["The code has no bugs", "Nobody else ever had the key", "The file was signed by the key's holder and not changed since"], 2],
                ["The lockfile has an integrity hash for each package. The registry serves different content. What happens?", ["The install fails", "It installs quietly", "It updates to a newer version"], 0],
            ]),
        },
        solution: asg(1, 2, 0),
        wrong: [asg(0, 0, 0), asg(2, 1, 1), asg(1, 2, 1)],
    },
];

// ---------- World 5: networks and devices ----------

const WIFI = [
    { id: "ask", label: "Ask staff for the exact network name", good: true },
    { id: "updates", label: "Keep your phone and laptop updated", good: true },
    { id: "https", label: "Use sites and apps with HTTPS (look at the address, not only the padlock)", good: true },
    { id: "share", label: "Turn off file sharing and auto-join for open networks", good: true },
    { id: "hotspot", label: "Use your own phone hotspot for banking and work", good: true },
    { id: "free", label: "Join any network called 'Free WiFi'", good: false },
    { id: "cert", label: "Click through a certificate warning to continue", good: false },
    { id: "helper", label: "Install the 'Wi-Fi helper' app the login page asks for", good: false },
    { id: "skip", label: "Skip updates because they interrupt you", good: false },
    { id: "bank", label: "Log in to your bank on open Wi-Fi without a second thought", good: false },
];
const WIFI_GOOD = WIFI.filter((w) => w.good).map((w) => w.id);

const LOG_LINES = [
    { id: "l1", label: "02:11:04  Failed password for admin from 203.0.113.9" },
    { id: "l2", label: "02:11:05  Failed password for admin from 203.0.113.9" },
    { id: "l3", label: "02:11:05  Failed password for root from 203.0.113.9" },
    { id: "l4", label: "02:11:06  Failed password for admin from 203.0.113.9" },
    { id: "l5", label: "02:11:09  Accepted password for admin from 203.0.113.9" },
    { id: "l6", label: "02:12:40  New user created: backup2 (by admin)" },
    { id: "l7", label: "09:03:12  Accepted publickey for deploy from 10.0.0.5" },
    { id: "l8", label: "09:15:30  Failed password for maya from 10.0.0.22" },
    { id: "l9", label: "09:15:41  Accepted password for maya from 10.0.0.22" },
    { id: "l10", label: "13:00:00  Scheduled backup finished: ok" },
];

function judgePlan(picked: string[]): Verdict {
    const r = evaluatePlan(picked);
    const detail = `${r.copies} copies, ${r.media} kinds of storage, ${r.offsite ? "one offsite" : "none offsite"}, ${r.safe ? "one ransomware-proof copy" : "no ransomware-proof copy"}.`;
    if (r.ok) return { ok: true, message: `3-2-1 and ransomware-proof: ${detail}`, details: SPOTS.filter((s) => s.locked || picked.includes(s.id)).map((s) => `${s.label}: ${s.why}`) };
    return { ok: false, message: `Not yet. ${detail} Missing: ${r.missing.join(", ")}.` };
}

function judgeFw(picked: string[]): Verdict {
    const r = judgeFirewall(picked);
    if (r.ok) return { ok: true, message: "The web server and the office can reach it. The rest of the internet cannot." };
    const bits: string[] = [];
    if (r.blockedNeeded.length) bits.push(`needed traffic is blocked: ${r.blockedNeeded.join(", ")}`);
    if (r.openHoles.length) bits.push(`traffic that should be blocked gets in: ${r.openHoles.join(", ")}`);
    return { ok: false, message: `Not yet: ${bits.join("; ")}.` };
}

const w5: Mission[] = [
    {
        id: "padlock",
        world: 4,
        icon: "🔒",
        title: "What the padlock means",
        story: "The padlock in the address bar is one of the most misunderstood signs on the web. In this game's terms: it tells you about the connection, not about the people.",
        goal: "Mark each statement true or false.",
        hint: "The padlock means the connection is encrypted and the certificate matches the name in the address. Anyone can get one for their own domain.",
        learned: "A padlock means your connection to that exact host is encrypted. It does not say the site is honest. Scam sites use https too, so read the host name.",
        quiz: quiz("A site has a padlock. What do you know?", "Your connection to that host is encrypted", "The owner is trustworthy", "The site has no bugs"),
        links: [{ href: "/playground/crypto-lab", label: "Crypto Lab: TLS and certificates" }],
        task: {
            kind: "assign",
            prompt: "True or false?",
            rows: rows([
                ["The padlock means the site is run by honest people.", ["True", "False"], 1],
                ["The padlock means the connection between you and the site is encrypted.", ["True", "False"], 0],
                ["A scam site can also have a padlock.", ["True", "False"], 0],
                ["On plain http:// (no padlock), someone on the same Wi-Fi may read what you send.", ["True", "False"], 0],
                ["The padlock means the site cannot be hacked.", ["True", "False"], 1],
            ]),
        },
        solution: asg(1, 0, 0, 0, 1),
        wrong: [asg(0, 0, 0, 0, 0), asg(1, 1, 1, 1, 1), asg(0, 0, 1, 0, 1)],
    },
    {
        id: "wifi",
        world: 4,
        icon: "☕",
        title: "Public Wi-Fi and updates",
        story: "You are at a cafe. Open Wi-Fi is shared with strangers, and a fake hotspot can copy a real name. Updates matter too, because many attacks use holes that already have a fix.",
        goal: "Tick the habits that keep you safe.",
        hint: "Five habits are good. Anything that skips a warning, installs something the page asks for, or delays updates is bad.",
        learned: "Confirm the network name, use HTTPS, turn off sharing, and use your own hotspot for important things. Install updates, since they fix holes attackers already know. Never click through certificate warnings.",
        quiz: quiz("Why install updates quickly?", "They fix holes that attackers already know about", "They make the screen brighter", "They delete old files"),
        task: { kind: "select", prompt: "Which are good habits?", groups: [{ id: "wifi", view: "list", items: WIFI.map((w) => ({ id: w.id, label: w.label })) }], correct: WIFI_GOOD },
        solution: sel(...WIFI_GOOD),
        wrong: [sel("ask", "updates", "https"), sel(...WIFI_GOOD, "free"), sel("free", "cert", "helper", "skip", "bank"), sel()],
    },
    {
        id: "backup",
        world: 4,
        icon: "💾",
        title: "The 3-2-1 backup",
        story: "The 3-2-1 rule: 3 copies of your data, on 2 kinds of storage, 1 of them in another place. Ransomware adds a twist: a copy that is always connected gets encrypted too.",
        goal: "Pick backups so the plan follows 3-2-1 AND survives ransomware.",
        hint: "Your laptop's files count as copy number one. You need two more on different media, one offsite, and at least one that malware cannot reach: offline or with old versions kept.",
        learned: "Keep 3 copies, on 2 kinds of storage, 1 offsite, and 1 that ransomware cannot touch (offline or with kept versions). Test a restore: a backup you never restored is only a hope. Simplified model.",
        quiz: quiz("What does the 1 in 3-2-1 stand for?", "One copy kept in another place", "One password", "One backup per year"),
        task: { kind: "select", prompt: "Where do you keep copies? (Your laptop's files are already counted.)", groups: [{ id: "spots", view: "list", items: SPOTS.filter((s) => !s.locked).map((s) => ({ id: s.id, label: s.label })) }], judge: judgePlan },
        solution: sel("drawer", "versioned"),
        wrong: [sel("usb", "nas"), sel("sync"), sel("usb", "sync"), sel("drawer"), sel("nas", "usb", "sync")],
    },
    {
        id: "ransomware",
        world: 4,
        icon: "🧯",
        title: "Ransomware plan",
        story: "One laptop shows a message: your files are locked, pay or lose them. Authorities advise against paying: it does not guarantee your files back and it funds more attacks. Have a plan before it happens.",
        goal: "Put the recovery steps in a sensible order.",
        hint: "Stop the spread first. Then tell the right people, find out how it got in, rebuild, restore, and only then reconnect.",
        learned: "Isolate, report and keep evidence, find the way in, rebuild from a trusted source, restore from a clean backup, then change passwords and reconnect. Practise this before you need it.",
        quiz: quiz("What is the first thing to do on an infected laptop?", "Disconnect it from the network", "Pay the ransom", "Delete everything"),
        task: {
            kind: "order",
            prompt: "Use the arrow buttons. First step at the top.",
            steps: [
                { id: "a", text: "Unplug the network cable and switch off Wi-Fi on the infected laptop" },
                { id: "b", text: "Tell your IT person or boss, and take a photo of the ransom note" },
                { id: "c", text: "Find how it got in, and check that your offline backup is clean" },
                { id: "d", text: "Wipe the laptop and reinstall it from a trusted source" },
                { id: "e", text: "Restore your files from the clean backup" },
                { id: "f", text: "Change passwords, then turn the network back on" },
            ],
            correct: ["a", "b", "c", "d", "e", "f"],
            start: ["e", "a", "f", "c", "b", "d"],
        },
        solution: ord("a", "b", "c", "d", "e", "f"),
        wrong: [ord("e", "d", "c", "b", "a", "f"), ord("b", "a", "c", "d", "e", "f"), ord("a", "b", "c", "d", "f", "e")],
    },
    {
        id: "firewall",
        world: 4,
        icon: "🧱",
        title: "Firewall basics",
        story: "A firewall decides which traffic may reach a server. The safe way is default deny: block everything, then allow only what you need. This server hosts a website, and staff manage it from the office network.",
        goal: "Allow the web and the office's SSH. Block everything else.",
        hint: "You need HTTPS from anywhere and SSH from the office only. Remote desktop, databases and telnet should not face the internet. Port 80 is optional.",
        learned: "Default deny, then open the fewest ports to the fewest places. Management ports (SSH, remote desktop) and databases should never face the whole internet.",
        quiz: quiz("What does default deny mean?", "Block everything unless a rule allows it", "Allow everything unless a rule blocks it", "Block only known attackers"),
        task: { kind: "select", prompt: "Which rules do you turn on?", groups: [{ id: "fw", view: "list", items: FW_RULES.map((r) => ({ id: r.id, label: r.label })) }], judge: judgeFw },
        solution: sel("https", "ssh-office"),
        wrong: [sel("https"), sel("https", "ssh-any"), sel("all"), sel("https", "ssh-office", "db"), sel("ssh-office")],
    },
];

// ---------- World 6: defender ----------

const STRIDE = ["Spoofing", "Tampering", "Repudiation", "Information disclosure", "Denial of service", "Elevation of privilege"];
export const STRIDE_ROWS: { text: string; at: string; correct: number }[] = [
    { text: "Someone logs in as another user by using a stolen session cookie.", at: "browser", correct: 0 },
    { text: "An attacker changes the price in the request before it reaches the app.", at: "flow1", correct: 1 },
    { text: "A customer says they never placed an order, and the app keeps no log of who did.", at: "app", correct: 2 },
    { text: "A database error page shows the database password.", at: "db", correct: 3 },
    { text: "A flood of junk requests keeps real customers out.", at: "app", correct: 4 },
    { text: "A normal user opens the admin pages by changing /user to /admin.", at: "app", correct: 5 },
];

const w6: Mission[] = [
    {
        id: "stride",
        world: 5,
        icon: "🗺",
        title: "Threat modelling with STRIDE",
        story: "Threat modelling means drawing your system and asking: what can go wrong here? STRIDE gives six kinds of threat to ask about: Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege.",
        goal: "Match each threat to its STRIDE kind. Tap a row to see where it sits on the diagram.",
        hint: "Pretending to be someone = Spoofing. Changing data = Tampering. Denying an action = Repudiation. Leaking data = Information disclosure. Overload = Denial of service. Gaining rights = Elevation of privilege.",
        learned: "Draw the parts and the data flows, mark where trust changes, then ask the six STRIDE questions at each part. It finds problems at the design stage, when they are cheap to fix.",
        quiz: quiz("What does the R in STRIDE stand for?", "Repudiation: denying an action", "Recovery", "Randomness"),
        task: { kind: "assign", prompt: "Pick the STRIDE kind for each threat.", diagram: true, rows: rows(STRIDE_ROWS.map((r) => [r.text, STRIDE, r.correct])).map((r, i) => ({ ...r, at: STRIDE_ROWS[i].at })) },
        solution: asg(...STRIDE_ROWS.map((r) => r.correct)),
        wrong: [asg(0, 0, 0, 0, 0, 0), asg(1, 0, 2, 3, 4, 5), asg(0, 1, 2, 3, 5, 4), asg(...STRIDE_ROWS.map((r) => (r.correct + 1) % 6))],
    },
    {
        id: "logs",
        world: 5,
        icon: "📜",
        title: "Read the log",
        story: "Logs are a diary of what systems did. Most lines are normal. A good defender can pick out the story that matters: here, a run of failed logins followed by a success, then a change that keeps the attacker in.",
        goal: "Pick the lines that tell the attack story.",
        hint: "Look for many failures from one address within seconds, then a success from the same address, then something new created right after.",
        learned: "Look for patterns: bursts of failures, a success right after, a new account or key. One typo (Maya's) is normal. Keep logs safe and without secrets, and send them somewhere an attacker cannot erase.",
        quiz: quiz("Failed logins from one address, then a success. What does it suggest?", "A password was guessed", "A normal day", "A broken keyboard"),
        task: {
            kind: "select",
            prompt: "Which lines belong to the attack?",
            groups: [{ id: "log", view: "list", items: LOG_LINES }],
            correct: ["l1", "l2", "l3", "l4", "l5", "l6"],
            why: { l1: "Many failures in seconds from one address.", l5: "A success from the same address right after the failures.", l6: "A new account created right after, to keep access." },
        },
        solution: sel("l1", "l2", "l3", "l4", "l5", "l6"),
        wrong: [sel("l1", "l2", "l3", "l4"), sel("l5"), sel("l1", "l2", "l3", "l4", "l5", "l6", "l8"), sel("l8", "l9"), sel()],
    },
    {
        id: "alert",
        world: 5,
        icon: "🚨",
        title: "Set an alert",
        story: "This chart shows failed logins per minute. Set the alert threshold. Too low and people ignore the constant false alarms. Too high and the real attack slips by.",
        goal: "Pick a threshold that fires for the attack and not for normal minutes.",
        hint: "The busiest normal minute has 9 failures. The weakest attack minute has 38. Pick between them.",
        learned: "A good alert catches real problems and stays quiet otherwise. Too many false alarms make people ignore alerts. Tune with real data, and review the rule when your traffic changes.",
        quiz: quiz("What is 'alert fatigue'?", "People ignoring alerts because most are false alarms", "A tired server", "An alert that never fires"),
        task: { kind: "alert", start: 3 },
        solution: { kind: "alert", threshold: 20 },
        wrong: [{ kind: "alert", threshold: 3 }, { kind: "alert", threshold: 100 }, { kind: "alert", threshold: 45 }, { kind: "alert", threshold: 9 }],
    },
    {
        id: "incident",
        world: 5,
        icon: "🚒",
        title: "Incident response",
        story: "An alert fired and it looks real. Teams follow a simple loop: detect, contain, remove the attacker, recover, then learn. Practising it makes a bad day shorter.",
        goal: "Put the steps in order.",
        hint: "Confirm first. Contain before you clean up, or the attacker keeps going. Learn last.",
        learned: "Confirm, contain, eradicate, recover, learn. Prepare before an incident: contact lists, backups and practice. Write down what happened and fix the gaps.",
        quiz: quiz("Why contain before you clean up?", "Otherwise the attacker keeps going while you clean", "Cleaning is not needed", "It is faster to guess"),
        task: {
            kind: "order",
            prompt: "Use the arrow buttons. First step at the top.",
            steps: [
                { id: "a", text: "Confirm the alert is real. Write down the time and what you see." },
                { id: "b", text: "Cut the affected account or machine off from the network" },
                { id: "c", text: "Remove the attacker's access: reset passwords, delete the new account, patch the hole" },
                { id: "d", text: "Bring systems back from clean backups and watch them closely" },
                { id: "e", text: "Write down what happened and fix the gaps so it is harder next time" },
            ],
            correct: ["a", "b", "c", "d", "e"],
            start: ["c", "e", "a", "d", "b"],
        },
        solution: ord("a", "b", "c", "d", "e"),
        wrong: [ord("c", "b", "a", "d", "e"), ord("e", "a", "b", "c", "d"), ord("a", "c", "b", "d", "e")],
    },
];

export const missions: Mission[] = rotateQuiz([...w1, ...w2, ...w3, ...w4, ...w5, ...w6]);
export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);
