// The fake inbox. All companies and domains are made up (.example and .test names are reserved and never real).
// analyseEmail() is the "answer key": it finds the red flags in an email from its fields, the same way a careful
// reader would. The missions and the tests both use it, and the tests also check it against hand-written answers.

import { editDistance, hasNonAscii, impersonates, isIpHost, parseUrl, registrableDomain } from "./url";

export type Org = { id: string; name: string; domain: string };

/** The companies the player "uses" in the sandbox. */
export const ORGS: Org[] = [
    { id: "cobalt", name: "Cobalt Bank", domain: "cobaltbank.example" },
    { id: "dapple", name: "Dapple Shop", domain: "dappleshop.example" },
    { id: "fennel", name: "Fennel Forum", domain: "fennelforum.example" },
    { id: "birch", name: "Birch Studio (your employer)", domain: "birchstudio.example" },
];

export type BodyLine = { text: string } | { link: { text: string; href: string } };

export type Email = {
    id: string;
    org: string; // Org id: who the email says it is from
    fromName: string;
    fromAddr: string;
    replyTo?: string;
    subject: string;
    lines: BodyLine[];
    attachment?: string;
};

export type Flag = { id: string; role: "from" | "replyto" | "link" | "attach" | "urgent"; why: string };

export const RISKY_EXTENSIONS = ["exe", "scr", "js", "vbs", "bat", "cmd", "msi", "iso", "html", "htm", "docm", "xlsm", "jar", "lnk", "zip"];

const URGENT = /(within \d+ (hours?|minutes?)|immediately|right now|act now|final notice|will be (suspended|closed|deleted)|urgent|today only|before midnight|asap|as soon as possible)/i;
const LOOKS_LIKE_URL = /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(\/\S*)?$/i;

export const isUrgentText = (t: string) => URGENT.test(t);

export function attachmentRisk(name: string): string | null {
    const parts = name.toLowerCase().split(".");
    if (parts.length < 2) return null;
    const ext = parts[parts.length - 1];
    if (!RISKY_EXTENSIONS.includes(ext)) return null;
    if (parts.length > 2 && ["pdf", "doc", "docx", "xls", "xlsx", "jpg", "png", "txt"].includes(parts[parts.length - 2])) return `a double extension (.${parts[parts.length - 2]}.${ext}): it is really a .${ext} file`;
    return `a .${ext} file can run code or open a fake page`;
}

export const addrHost = (addr: string) => addr.slice(addr.lastIndexOf("@") + 1).toLowerCase();

const trustedFor = (e: Email) => ORGS.find((o) => o.id === e.org)!.domain;

export const flagId = (e: Email, part: string) => `${e.id}:${part}`;

/** Every red flag in the email, with the reason. An email with no flags is fine. */
export function analyseEmail(e: Email): Flag[] {
    const trusted = trustedFor(e);
    const flags: Flag[] = [];
    const fromHost = addrHost(e.fromAddr);
    if (registrableDomain(fromHost) !== registrableDomain(trusted)) {
        const why = impersonates(fromHost, trusted);
        flags.push({ id: flagId(e, "from"), role: "from", why: `The sender's domain is ${registrableDomain(fromHost)}, not ${trusted}${why ? ` (it ${why})` : ""}.` });
    }
    if (e.replyTo && registrableDomain(addrHost(e.replyTo)) !== registrableDomain(fromHost)) {
        flags.push({ id: flagId(e, "replyto"), role: "replyto", why: `Replies would go to ${addrHost(e.replyTo)}, a different domain from the sender (${fromHost}).` });
    }
    e.lines.forEach((line, i) => {
        if ("link" in line) {
            const p = parseUrl(line.link.href);
            const id = flagId(e, `l${i}`);
            if (!p) return;
            const reasons: string[] = [];
            if (registrableDomain(p.host) !== registrableDomain(trusted)) reasons.push(`the link really goes to ${registrableDomain(p.host)}, not ${trusted}`);
            if (p.userinfo) reasons.push("it hides the real host behind a user@ part");
            if (isIpHost(p.host)) reasons.push("it uses a bare IP address");
            if (hasNonAscii(p.host)) reasons.push("its host name uses look-alike characters");
            if (p.scheme === "http:") reasons.push("it is not even https");
            const text = line.link.text.trim();
            if (LOOKS_LIKE_URL.test(text)) {
                const shown = parseUrl(/^https?:\/\//i.test(text) ? text : `https://${text}`);
                if (shown && registrableDomain(shown.host) !== registrableDomain(p.host)) reasons.push(`the text says ${registrableDomain(shown.host)} but the link goes to ${registrableDomain(p.host)}`);
            }
            if (reasons.length) flags.push({ id, role: "link", why: `Link "${text}": ${reasons.join("; ")}.` });
        } else if (URGENT.test(line.text)) {
            flags.push({ id: flagId(e, `t${i}`), role: "urgent", why: `Pressure to act fast: "${line.text}"` });
        }
    });
    if (e.attachment) {
        const risk = attachmentRisk(e.attachment);
        if (risk) flags.push({ id: flagId(e, "attach"), role: "attach", why: `Attachment ${e.attachment} is ${risk}.` });
    }
    return flags;
}

// ---------- the emails ----------

export const EMAILS: Record<string, Email> = {
    bankFake: {
        id: "bankFake",
        org: "cobalt",
        fromName: "Cobalt Bank Security",
        fromAddr: "alerts@cobaltbnak.example",
        subject: "Your account will be locked",
        lines: [{ text: "Dear customer," }, { text: "We saw a strange sign-in on your account." }, { text: "Your account will be suspended within 24 hours unless you confirm your details." }, { link: { text: "https://cobaltbank.example/verify", href: "https://cobaltbnak.example/verify" } }, { text: "Thank you for banking with us." }],
    },
    shopFake: {
        id: "shopFake",
        org: "dapple",
        fromName: "Dapple Shop Billing",
        fromAddr: "billing@dappleshop.example",
        replyTo: "billing-help@dapple-payments.test",
        subject: "Invoice 4821 attached",
        lines: [{ text: "Hello," }, { text: "Your invoice is attached. Open it to see the charge." }, { text: "Pay right now to avoid a late fee." }],
        attachment: "invoice_4821.pdf.exe",
    },
    bankReal: {
        id: "bankReal",
        org: "cobalt",
        fromName: "Cobalt Bank",
        fromAddr: "statements@cobaltbank.example",
        subject: "Your May statement is ready",
        lines: [{ text: "Hello Maya," }, { text: "Your May statement is ready to view in the app or online." }, { link: { text: "View statement", href: "https://links.cobaltbank.example/statement/may" } }, { text: "We will never ask for your password by email." }],
        attachment: "statement_may.pdf",
    },
    forumFake: {
        id: "forumFake",
        org: "fennel",
        fromName: "Fennel Forum",
        fromAddr: "no-reply@fennelforum.example",
        subject: "Reset your password",
        lines: [{ text: "Someone asked to reset your password." }, { link: { text: "www.fennelforum.example/reset", href: "https://fennelforum.example.reset-now.test/reset" } }, { text: "If it was not you, ignore this email." }],
    },
    forumReal: {
        id: "forumReal",
        org: "fennel",
        fromName: "Fennel Forum",
        fromAddr: "news@mail.fennelforum.example",
        subject: "Weekly digest",
        lines: [{ text: "Here are the top threads this week." }, { link: { text: "Read the digest", href: "https://fennelforum.example/digest/week-22" } }, { text: "You can change email settings in your profile." }],
    },
    ceoFake: {
        id: "ceoFake",
        org: "birch",
        fromName: "Rina Okafor (CEO)",
        fromAddr: "rina.okafor@birchstudio-mail.test",
        replyTo: "rina.okafor.private@mailbox-free.test",
        subject: "Quick favour, are you at your desk?",
        lines: [{ text: "Hi, I am in a meeting and cannot talk." }, { text: "I need 5 gift cards for a client, and I need them today only." }, { text: "Reply as soon as possible and keep this between us." }],
    },
};

/** How close two domains are, shown in explanations. */
export const domainDistance = (a: string, b: string) => editDistance(registrableDomain(a), registrableDomain(b));
