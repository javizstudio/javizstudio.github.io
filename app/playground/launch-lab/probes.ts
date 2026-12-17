// Behaviour checks for the SQL missions. They do not read the policy text: they ask the database questions
// (on a copy) as different people and look at the answers. So any correct way of writing a policy passes.

import { UID } from "./consts";
import type { LaunchHost } from "./host";
import { cloneDb, insertRow, restCall, type Actor, type Db, type RestRes } from "./sql";

export const ALICE: Actor = { role: "authenticated", uid: UID.alice };
export const BOB: Actor = { role: "authenticated", uid: UID.bob };
export const CAROL: Actor = { role: "authenticated", uid: UID.carol };
export const ANON: Actor = { role: "anon", uid: null };
export const SERVICE: Actor = { role: "service_role", uid: null };

export type Probe = { db: Db; get: (table: string, who: Actor, query?: Record<string, string>) => RestRes; call: (method: string, table: string, who: Actor, query?: Record<string, string>, body?: unknown) => RestRes };

export function probe(h: LaunchHost): Probe {
    const db = cloneDb(h.sb.db);
    return {
        db,
        get: (table, who, query = { select: "*" }) => restCall(db, { method: "GET", table, query, actor: who }),
        call: (method, table, who, query = {}, body) => restCall(db, { method, table, query, body, actor: who }),
    };
}

export const rowsOf = (r: RestRes): Record<string, unknown>[] => (r.status === 200 && Array.isArray(r.body) ? (r.body as Record<string, unknown>[]) : []);
export const denied = (r: RestRes) => r.status === 401 || r.status === 403;
export const codeOf = (r: RestRes) => (r.body as { code?: string } | null)?.code;

export function seedProgress(h: LaunchHost) {
    const t = h.sb.db.tables.progress;
    if (!t || t.rows.length > 0) return;
    insertRow(h.sb.db, "progress", { user_id: UID.alice, game: "math", data: { level: 3 } }, SERVICE);
    insertRow(h.sb.db, "progress", { user_id: UID.bob, game: "math", data: { level: 7 } }, SERVICE);
    h.bump();
}

/** progress: what a read policy must do */
export function progressReadOk(h: LaunchHost): boolean {
    const t = h.sb.db.tables.progress;
    if (!t?.rls) return false;
    const p = probe(h);
    const a = rowsOf(p.get("progress", ALICE));
    const b = rowsOf(p.get("progress", BOB));
    return a.length > 0 && a.every((r) => r.user_id === UID.alice) && b.length > 0 && b.every((r) => r.user_id === UID.bob) && rowsOf(p.get("progress", ANON)).length === 0 && rowsOf(p.get("progress", ALICE, { select: "*", user_id: `eq.${UID.bob}` })).length === 0;
}

/** progress: what insert and update policies must do */
export function progressWriteOk(h: LaunchHost): boolean {
    if (!progressReadOk(h)) return false;
    const q = probe(h);
    if (q.call("POST", "progress", ALICE, {}, { user_id: UID.alice, game: "chess", data: {} }).status !== 201) return false;
    if (!denied(q.call("POST", "progress", ALICE, {}, { user_id: UID.bob, game: "chess", data: {} }))) return false;
    if (!denied(q.call("POST", "progress", ANON, {}, { user_id: UID.alice, game: "go", data: {} }))) return false;
    const own = q.call("PATCH", "progress", ALICE, { user_id: `eq.${UID.alice}`, game: "eq.math" }, { data: { level: 4 } });
    if (own.status !== 204 || (q.db.tables.progress.rows.find((r) => r.user_id === UID.alice && r.game === "math")?.data as { level?: number } | undefined)?.level !== 4) return false;
    if (!denied(q.call("PATCH", "progress", ALICE, { user_id: `eq.${UID.alice}`, game: "eq.math" }, { user_id: UID.bob }))) return false;
    q.call("PATCH", "progress", BOB, { user_id: `eq.${UID.alice}`, game: "eq.math" }, { data: { level: 99 } });
    return (q.db.tables.progress.rows.find((r) => r.user_id === UID.alice && r.game === "math")?.data as { level?: number } | undefined)?.level === 4;
}

/** entitlements: players read their own, nobody on the client writes */
export function entitlementsOk(h: LaunchHost): boolean {
    const t = h.sb.db.tables.entitlements;
    if (!t || !t.rls || !["user_id", "order_id", "status"].every((c) => t.columns.some((x) => x.name === c))) return false;
    const p = probe(h);
    p.db.tables.entitlements.rows = [];
    if ("error" in insertRow(p.db, "entitlements", { user_id: UID.alice, order_id: "A1" }, SERVICE) || "error" in insertRow(p.db, "entitlements", { user_id: UID.bob, order_id: "B1" }, SERVICE)) return false;
    const a = rowsOf(p.get("entitlements", ALICE));
    if (a.length !== 1 || a[0].user_id !== UID.alice) return false;
    if (rowsOf(p.get("entitlements", ANON)).length !== 0) return false;
    if (!denied(p.call("POST", "entitlements", ALICE, {}, { user_id: UID.alice, order_id: "FREE" }))) return false;
    if (!denied(p.call("POST", "entitlements", ANON, {}, { user_id: UID.alice, order_id: "FREE" }))) return false;
    p.call("PATCH", "entitlements", ALICE, { order_id: "eq.A1" }, { status: "hacked" });
    p.call("DELETE", "entitlements", ALICE, { order_id: "eq.A1" });
    const row = p.db.tables.entitlements.rows.find((r) => r.order_id === "A1");
    return row !== undefined && row.status === "active";
}

/** paid_levels: only players with an active entitlement read them */
export function paidGateOk(h: LaunchHost): boolean {
    const t = h.sb.db.tables.paid_levels;
    if (!t || !t.rls || t.rows.length === 0 || !h.sb.db.tables.entitlements) return false;
    const p = probe(h);
    p.db.tables.entitlements.rows = [];
    if ("error" in insertRow(p.db, "entitlements", { user_id: UID.alice, order_id: "A1", status: "active" }, SERVICE)) return false;
    if ("error" in insertRow(p.db, "entitlements", { user_id: UID.carol, order_id: "C1", status: "refunded" }, SERVICE)) return false;
    if (rowsOf(p.get("paid_levels", ALICE)).length === 0) return false;
    for (const who of [BOB, CAROL, ANON]) if (rowsOf(p.get("paid_levels", who)).length !== 0) return false;
    if (!denied(p.call("POST", "paid_levels", ALICE, {}, { id: 99, title: "cheat" }))) return false;
    return true;
}
