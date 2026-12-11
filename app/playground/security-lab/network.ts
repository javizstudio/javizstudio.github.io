// Small models for Worlds 5 and 6: a backup plan (3-2-1), a firewall rule list, and an alert threshold on a login log.
// All are simplified on purpose and run only inside the page.

// ---------- backups ----------

export type Medium = "internal" | "usb" | "nas" | "cloud";
export type BackupSpot = { id: string; label: string; medium: Medium; offsite: boolean; protectedFromRansomware: boolean; locked?: boolean; why: string };

export const SPOTS: BackupSpot[] = [
    { id: "original", label: "The original files on your laptop", medium: "internal", offsite: false, protectedFromRansomware: false, locked: true, why: "This is the working copy. Ransomware can encrypt it." },
    { id: "usb", label: "A USB disk that stays plugged in", medium: "usb", offsite: false, protectedFromRansomware: false, why: "Always connected, so ransomware can reach it too." },
    { id: "drawer", label: "An external disk in a drawer, plugged in only for the weekly backup", medium: "usb", offsite: false, protectedFromRansomware: true, why: "Offline most of the time, so malware cannot reach it." },
    { id: "nas", label: "A home network drive (NAS) that is always on", medium: "nas", offsite: false, protectedFromRansomware: false, why: "Always connected on your network, and in the same building." },
    { id: "sync", label: "A cloud sync folder (mirrors changes at once, no history)", medium: "cloud", offsite: true, protectedFromRansomware: false, why: "Offsite, but it mirrors the damage: encrypted files sync too." },
    { id: "versioned", label: "A cloud backup that keeps old versions for 30 days", medium: "cloud", offsite: true, protectedFromRansomware: true, why: "Offsite, and you can go back to a version from before the attack." },
];

export type PlanReport = { copies: number; media: number; offsite: boolean; safe: boolean; rule321: boolean; ok: boolean; missing: string[] };

/** 3-2-1: three copies (the original counts), on two kinds of media, one of them offsite. Plus one copy that ransomware cannot reach. */
export function evaluatePlan(ids: readonly string[]): PlanReport {
    const chosen = SPOTS.filter((s) => s.locked || ids.includes(s.id));
    const copies = chosen.length;
    const media = new Set(chosen.map((s) => s.medium)).size;
    const offsite = chosen.some((s) => s.offsite);
    const safe = chosen.some((s) => s.protectedFromRansomware);
    const missing: string[] = [];
    if (copies < 3) missing.push("fewer than 3 copies");
    if (media < 2) missing.push("only one kind of storage");
    if (!offsite) missing.push("no copy in another place");
    if (!safe) missing.push("no copy that ransomware cannot reach");
    const rule321 = copies >= 3 && media >= 2 && offsite;
    return { copies, media, offsite, safe, rule321, ok: rule321 && safe, missing };
}

// ---------- firewall ----------

export type Packet = { port: number; from: "internet" | "office" };
export type FwRule = { id: string; label: string; port: number | "any"; from: "internet" | "office" | "any" };

export const FW_RULES: FwRule[] = [
    { id: "https", label: "Allow port 443 (HTTPS) from anywhere", port: 443, from: "any" },
    { id: "http", label: "Allow port 80 (HTTP, to redirect to HTTPS) from anywhere", port: 80, from: "any" },
    { id: "ssh-any", label: "Allow port 22 (SSH) from anywhere", port: 22, from: "any" },
    { id: "ssh-office", label: "Allow port 22 (SSH) from the office network only", port: 22, from: "office" },
    { id: "rdp", label: "Allow port 3389 (remote desktop) from anywhere", port: 3389, from: "any" },
    { id: "db", label: "Allow port 5432 (database) from anywhere", port: 5432, from: "any" },
    { id: "telnet", label: "Allow port 23 (telnet) from anywhere", port: 23, from: "any" },
    { id: "all", label: "Allow everything from everywhere", port: "any", from: "any" },
];

/** Default deny: a packet passes only if some chosen rule allows it. */
export function fwAllows(ruleIds: readonly string[], p: Packet): boolean {
    return FW_RULES.some((r) => ruleIds.includes(r.id) && (r.port === "any" || r.port === p.port) && (r.from === "any" || r.from === p.from));
}

export const FW_MUST_PASS: Packet[] = [
    { port: 443, from: "internet" },
    { port: 22, from: "office" },
];
export const FW_MUST_BLOCK: Packet[] = [
    { port: 22, from: "internet" },
    { port: 3389, from: "internet" },
    { port: 5432, from: "internet" },
    { port: 23, from: "internet" },
    { port: 8080, from: "internet" },
];

export function judgeFirewall(ruleIds: readonly string[]): { ok: boolean; blockedNeeded: string[]; openHoles: string[] } {
    const name = (p: Packet) => `port ${p.port} from the ${p.from}`;
    const blockedNeeded = FW_MUST_PASS.filter((p) => !fwAllows(ruleIds, p)).map(name);
    const openHoles = FW_MUST_BLOCK.filter((p) => fwAllows(ruleIds, p)).map(name);
    return { ok: !blockedNeeded.length && !openHoles.length, blockedNeeded, openHoles };
}

// ---------- alert threshold ----------

/** Failed logins per minute for 30 minutes. Minutes 18 to 21 (0-based 17 to 20) are a password-guessing run. */
export const LOGIN_LOG: number[] = [2, 1, 4, 3, 0, 2, 6, 5, 3, 1, 2, 9, 4, 3, 2, 1, 5, 38, 52, 61, 44, 7, 3, 2, 4, 1, 3, 2, 0, 1];
export const ATTACK_MINUTES = [17, 18, 19, 20];

export function judgeAlert(threshold: number, log: readonly number[] = LOGIN_LOG, attack: readonly number[] = ATTACK_MINUTES): { ok: boolean; falseAlarms: number; missed: number } {
    let falseAlarms = 0;
    let missed = 0;
    log.forEach((n, i) => {
        const fires = n >= threshold;
        if (fires && !attack.includes(i)) falseAlarms++;
        if (!fires && attack.includes(i)) missed++;
    });
    return { ok: falseAlarms === 0 && missed === 0, falseAlarms, missed };
}
