// The "Cheat sheet" tab. Readable without playing. Numbers come from entropy.ts, so they match the missions.

import { bitsChars, bitsWords, formatBits } from "./entropy";

export type Block = { kind: "note" | "warn" | "table"; title?: string; text: string; rows?: string[][] };
export type CheatSection = { id: string; icon: string; title: string; blocks: Block[]; links: { href: string; label: string }[] };

const ALL = ["lower", "upper", "digits", "symbols"] as const;

export const CHEAT: CheatSection[] = [
    {
        id: "passwords",
        icon: "🔑",
        title: "Passwords and accounts",
        blocks: [
            { kind: "note", title: "Strength is about the number of guesses", text: "Bits of strength = length x log2(pool size). Every extra bit doubles the work. One more random lowercase letter adds 4.7 bits and makes the password 26 times harder to guess. These numbers assume the password is truly random." },
            {
                kind: "table",
                title: "Examples (random choices)",
                text: "",
                rows: [
                    ["Password", "Strength"],
                    ["6 digits", formatBits(bitsChars(6, ["digits"]))],
                    ["8 lowercase letters", formatBits(bitsChars(8, ["lower"]))],
                    ["8 characters, all four sets", formatBits(bitsChars(8, [...ALL]))],
                    ["12 lowercase letters", formatBits(bitsChars(12, ["lower"]))],
                    ["4 dice words", formatBits(bitsWords(4))],
                    ["5 dice words", formatBits(bitsWords(5))],
                    ["12 characters, all four sets", formatBits(bitsChars(12, [...ALL]))],
                ],
            },
            { kind: "warn", title: "Estimates, not promises", text: "Crack times depend on how the site stores passwords. Against a stolen database with a fast unsalted hash an attacker may try billions of guesses a second. A slow salted hash (bcrypt, scrypt, Argon2) cuts that by orders of magnitude. A person-made password such as Summer2024! is far weaker than its length suggests." },
            { kind: "note", title: "Reuse is the real danger", text: "When one site leaks, attackers try the same email and password everywhere (credential stuffing). Use a password manager so each site has its own random password, and protect the manager with a long passphrase." },
            { kind: "note", title: "Second steps, best last", text: "SMS code < authenticator app code < push approve (can be abused by repeated prompts) < passkey or FIDO2 security key. Codes can be typed into a fake page. Passkeys and security keys only answer the real site, so they resist phishing. Any second step beats none." },
        ],
        links: [{ href: "/playground/crypto-lab", label: "Crypto Lab: hashes, how they work" }],
    },
    {
        id: "phishing",
        icon: "🎣",
        title: "Phishing and scams",
        blocks: [
            { kind: "note", title: "Parts of a link", text: "scheme://user@host:port/path?query#fragment. Only the host decides where you go. It is what sits between the scheme (and any user@) and the next / ? or #. The owner is the one label just before the public suffix, plus the suffix: in login.shop.example.co.uk the owner is example.co.uk." },
            { kind: "warn", title: "Things that do not matter", text: "A trusted name in the path, in the query, before an @, or as a sub-name of someone else's domain (cobaltbank.example.secure-login.test belongs to secure-login.test). A padlock. Display names in an email." },
            {
                kind: "table",
                title: "Red flags in an email",
                text: "",
                rows: [
                    ["Where", "What to check"],
                    ["Sender", "Is the domain exactly the real one? Look-alikes swap or add letters."],
                    ["Reply-To", "Does it match the sender's domain?"],
                    ["Links", "Does the real destination match what the text says and the real domain?"],
                    ["Wording", "Deadlines, threats, secrecy, gift cards, a prize."],
                    ["Attachments", "Unexpected? .exe, .zip, .html, .docm, double extensions such as .pdf.exe."],
                ],
            },
            { kind: "note", title: "When in doubt", text: "Do not use the link or number in the message. Open the site yourself, or call a number you looked up. Report it, and tell someone if you already acted." },
        ],
        links: [],
    },
    {
        id: "web",
        icon: "🕸",
        title: "Web app security",
        blocks: [
            { kind: "note", title: "Injection (SQL)", text: "Never build a query by joining strings. Use parameters, so the value is sent separately from the SQL text. Blocklists and quote-stripping miss cases and break honest input." },
            { kind: "note", title: "XSS", text: "Encode user text for where it is written: HTML text, attribute, URL or script each have their own rules. The five characters for HTML are & < > \" '. A link such as href=\"javascript:...\" needs a separate check: allow only http and https." },
            { kind: "note", title: "CSP", text: "A Content-Security-Policy is a second layer. script-src 'self' blocks inline and foreign scripts. 'unsafe-inline', * and https: let them through. Nonces and hashes allow chosen inline scripts safely." },
            { kind: "note", title: "CSRF", text: "A cookie is sent no matter which site starts the request. Use SameSite=Lax or Strict, and a per-session token or an Origin check on actions that change data. Tokens must be unpredictable and tied to the session." },
            { kind: "note", title: "Access control (IDOR)", text: "On the server, for every object: is THIS user allowed THIS record? Long random ids do not replace the check. Never trust a role or user id sent by the client." },
            { kind: "note", title: "Files", text: "Resolve the path, then check it is inside the allowed folder (or accept names from a list). Removing ../ once is not enough." },
            { kind: "note", title: "Rate limiting", text: "Limit failed logins on the server, per account and per address, and tell the owner. Short locks stop guessing but can be used to lock someone out." },
            { kind: "note", title: "Headers", text: "Strict-Transport-Security, X-Content-Type-Options: nosniff, frame-ancestors or X-Frame-Options, no version numbers. HSTS protects returning visitors after the first https visit." },
            { kind: "note", title: "Errors", text: "Visitors see a plain message and a reference. The details stay in the log, and logs must not contain passwords or tokens." },
        ],
        links: [
            { href: "/playground/spring-security-lab", label: "Spring Security Lab" },
            { href: "/playground/jwt-workshop", label: "JWT Workshop" },
        ],
    },
    {
        id: "secrets",
        icon: "🗝",
        title: "Secrets and supply chain",
        blocks: [
            { kind: "warn", title: "A leaked secret is a stolen secret", text: "Revoke and replace first. Then check the provider's logs, store the new secret safely, clean the history and add prevention. Deleting a commit does not undo copies." },
            { kind: "note", title: "Keep out of git", text: "Ignore .env files, private keys and production secrets. Commit .env.example with fake values and the lockfile. A .gitignore rule does not untrack a file that is already tracked." },
            { kind: "note", title: "Least privilege", text: "Give each person and program only what its job needs. A leaked key with small powers does small damage." },
            { kind: "note", title: "Dependencies", text: "Commit the lockfile and install from it in CI (npm ci). Update when fixes appear. Check the exact name and publisher of new packages, and look at install scripts." },
            { kind: "note", title: "Hashes and signatures", text: "A hash shows a file matches a value. A signature shows a key holder signed it and it is unchanged. Neither says the code is good. Lockfile integrity hashes make the install fail if the content differs." },
        ],
        links: [{ href: "/playground/crypto-lab", label: "Crypto Lab: signatures" }],
    },
    {
        id: "network",
        icon: "📡",
        title: "Networks and devices",
        blocks: [
            { kind: "note", title: "The padlock", text: "It means your connection to that host is encrypted and the host's certificate matches its name. It does not mean the site is honest or safe. Read the host name." },
            { kind: "note", title: "Public Wi-Fi", text: "Confirm the network name, prefer HTTPS, turn off sharing and auto-join, never click through certificate warnings. For banking or work, a phone hotspot is safer." },
            { kind: "note", title: "Updates", text: "Many attacks use holes that already have a fix. Turn on automatic updates for the system, browser and apps." },
            { kind: "note", title: "3-2-1 backups", text: "3 copies (the original counts), 2 kinds of storage, 1 offsite. Plus: one copy ransomware cannot reach (offline, or with kept old versions). Test a restore every so often." },
            { kind: "note", title: "Ransomware", text: "Disconnect, tell the right people and keep evidence, find the way in, rebuild from a trusted source, restore from a clean backup, change passwords, reconnect. Authorities advise against paying: there is no guarantee and it funds more attacks." },
            { kind: "note", title: "Firewall", text: "Default deny: block everything, allow only the ports you need from the places you need. Management ports and databases should not face the whole internet." },
        ],
        links: [{ href: "/playground/crypto-lab", label: "Crypto Lab: TLS and certificates" }],
    },
    {
        id: "defender",
        icon: "🛡",
        title: "Thinking like a defender",
        blocks: [
            {
                kind: "table",
                title: "STRIDE",
                text: "",
                rows: [
                    ["Letter", "Threat", "Plain meaning"],
                    ["S", "Spoofing", "Pretending to be someone else"],
                    ["T", "Tampering", "Changing data or code"],
                    ["R", "Repudiation", "Denying an action, with no proof either way"],
                    ["I", "Information disclosure", "Data seen by the wrong people"],
                    ["D", "Denial of service", "Keeping real users out"],
                    ["E", "Elevation of privilege", "Getting rights you should not have"],
                ],
            },
            { kind: "note", title: "How to threat-model", text: "Draw the parts and the data flows. Mark where trust changes (trust boundaries). At each part and flow, ask the six STRIDE questions. Write down what you will do about each one." },
            { kind: "note", title: "Logging and alerting", text: "Log who did what and when, without secrets. Alert on patterns (bursts of failures, a success after failures, a new account). Tune the threshold with real data, since too many false alarms get ignored." },
            { kind: "note", title: "Incident response", text: "Prepare, detect and confirm, contain, remove, recover, learn. Contain before cleaning, and write down what happened." },
        ],
        links: [],
    },
];
