// A small Postgres + Row Level Security model for the simulator.
// It understands just the SQL the course uses (create table, alter table, create/drop policy, grant/revoke, unique index)
// and answers REST requests the way Supabase's API (PostgREST) does for the anon, authenticated and service_role roles.

export type Val = string | number | boolean | null | Record<string, unknown> | unknown[];
export type Row = Record<string, Val>;
export type Op = "select" | "insert" | "update" | "delete";
export type Role = "anon" | "authenticated" | "service_role";
export type Actor = { role: Role; uid: string | null };

export type Column = { name: string; type: string; notNull: boolean; primaryKey: boolean; default?: string; references?: string };
export type Expr = { kind: "true" } | { kind: "owner"; column: string } | { kind: "authenticated" } | { kind: "entitled"; activeOnly: boolean } | { kind: "other"; text: string };
export type Policy = { name: string; table: string; command: Op | "all"; roles: string[]; using?: Expr; check?: Expr; usingText?: string; checkText?: string };
export type Table = {
    name: string;
    columns: Column[];
    /** Every unique key (primary key included), as column lists */
    uniques: string[][];
    rls: boolean;
    policies: Policy[];
    rows: Row[];
    grants: Record<"anon" | "authenticated", Op[]>;
    serial: number;
};
export type Db = { tables: Record<string, Table> };

export const emptyDb = (): Db => ({ tables: {} });
export const cloneDb = (db: Db): Db => structuredClone(db);

const ALL_OPS: Op[] = ["select", "insert", "update", "delete"];
const TYPES = ["uuid", "text", "int", "integer", "int4", "int8", "bigint", "smallint", "boolean", "bool", "jsonb", "json", "timestamptz", "timestamp", "date", "numeric", "serial", "bigserial", "varchar", "real", "float8"];

// ---------- splitting and parsing ----------
export function stripSqlComments(sql: string): string {
    return sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}

export function splitSql(sql: string): string[] {
    const text = stripSqlComments(sql);
    const out: string[] = [];
    let depth = 0;
    let quote = "";
    let cur = "";
    for (const ch of text) {
        if (quote) {
            cur += ch;
            if (ch === quote) quote = "";
            continue;
        }
        if (ch === "'" || ch === '"') {
            quote = ch;
            cur += ch;
        } else if (ch === "(") {
            depth++;
            cur += ch;
        } else if (ch === ")") {
            depth--;
            cur += ch;
        } else if (ch === ";" && depth === 0) {
            if (cur.trim()) out.push(cur.trim());
            cur = "";
        } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out.map((s) => s.replace(/\s+/g, " "));
}

function splitTop(s: string, sep = ","): string[] {
    const out: string[] = [];
    let depth = 0;
    let quote = "";
    let cur = "";
    for (const ch of s) {
        if (quote) {
            cur += ch;
            if (ch === quote) quote = "";
        } else if (ch === "'" || ch === '"') {
            quote = ch;
            cur += ch;
        } else if (ch === "(") {
            depth++;
            cur += ch;
        } else if (ch === ")") {
            depth--;
            cur += ch;
        } else if (ch === sep && depth === 0) {
            out.push(cur.trim());
            cur = "";
        } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
}

/** "(a + (b))" at the start of s -> inner text and the rest. */
function readBalanced(s: string): { inner: string; rest: string } | null {
    if (s[0] !== "(") return null;
    let depth = 0;
    let quote = "";
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (quote) {
            if (ch === quote) quote = "";
        } else if (ch === "'" || ch === '"') quote = ch;
        else if (ch === "(") depth++;
        else if (ch === ")" && --depth === 0) return { inner: s.slice(1, i).trim(), rest: s.slice(i + 1).trim() };
    }
    return null;
}

const UID = String.raw`(?:\(selectauth\.uid\(\)\)|\(auth\.uid\(\)\)|auth\.uid\(\))`;

export function classifyExpr(text: string): Expr {
    let c = text.toLowerCase().replace(/public\./g, "").replace(/\s+/g, "");
    // drop one pair of outer parentheses at a time while they wrap the whole expression
    while (c.startsWith("(") && readBalanced(c)?.rest === "") c = readBalanced(c)!.inner;
    if (c === "true") return { kind: "true" };
    const a = c.match(new RegExp(`^${UID}=(\\w+)$`)) ?? c.match(new RegExp(`^(\\w+)=${UID}$`));
    if (a) return { kind: "owner", column: a[1] };
    if (new RegExp(`^${UID}isnotnull$`).test(c)) return { kind: "authenticated" };
    if (/^exists\(/.test(c) && c.includes("fromentitlements") && /user_id=/.test(c) && /auth\.uid\(\)/.test(c)) return { kind: "entitled", activeOnly: /status='active'/.test(c) };
    return { kind: "other", text: text.trim() };
}

export type PolicyParse = { policy: Policy } | { error: string };

export function parsePolicy(stmt: string): PolicyParse {
    const m = stmt.match(/^create\s+policy\s+("[^"]+"|\w+)\s+on\s+(?:public\.)?"?(\w+)"?\s*(.*)$/i);
    if (!m) return { error: `syntax error at or near "${stmt.slice(0, 20)}"` };
    const policy: Policy = { name: m[1].replace(/"/g, ""), table: m[2], command: "all", roles: ["public"] };
    let rest = m[3].trim();
    while (rest) {
        let k: RegExpMatchArray | null;
        if ((k = rest.match(/^as\s+(permissive|restrictive)\b\s*/i))) {
            if (k[1].toLowerCase() === "restrictive") return { error: "this simulator only supports permissive policies" };
        } else if ((k = rest.match(/^for\s+(all|select|insert|update|delete)\b\s*/i))) policy.command = k[1].toLowerCase() as Policy["command"];
        else if ((k = rest.match(/^to\s+([\w\s,]+?)(?=\s+(?:using|with\s+check)\b|$)\s*/i))) policy.roles = k[1].split(",").map((r) => r.trim().toLowerCase());
        else if ((k = rest.match(/^using\s*(?=\()/i))) {
            const b = readBalanced(rest.slice(k[0].length));
            if (!b) return { error: 'syntax error at or near "using"' };
            policy.using = classifyExpr(b.inner);
            policy.usingText = b.inner;
            rest = b.rest;
            continue;
        } else if ((k = rest.match(/^with\s+check\s*(?=\()/i))) {
            const b = readBalanced(rest.slice(k[0].length));
            if (!b) return { error: 'syntax error at or near "with check"' };
            policy.check = classifyExpr(b.inner);
            policy.checkText = b.inner;
            rest = b.rest;
            continue;
        } else return { error: `syntax error at or near "${rest.split(" ")[0]}"` };
        rest = rest.slice(k[0].length);
    }
    if (policy.command === "insert" && policy.using) return { error: "only WITH CHECK expression allowed for INSERT" };
    if ((policy.command === "select" || policy.command === "delete") && policy.check) return { error: "only USING expression allowed for SELECT, DELETE" };
    return { policy };
}

function parseColumn(item: string): { column: Column; unique: boolean } | { error: string } {
    const m = item.match(/^"?(\w+)"?\s+([a-z_0-9]+(?:\s*\([^)]*\))?(?:\[\])?(?:\s+with(?:out)?\s+time\s+zone)?)\s*(.*)$/i);
    if (!m) return { error: `syntax error at or near "${item.split(" ")[0]}"` };
    const baseType = m[2].toLowerCase().replace(/\(.*$/, "").replace(/\[\]$/, "").replace(/\s.*$/, "");
    if (!TYPES.includes(baseType)) return { error: `type "${baseType}" does not exist` };
    const rest = m[3];
    const def = rest.match(/\bdefault\s+((?:[a-z_.]+\([^)]*\))|'[^']*'|[^\s,]+)/i);
    const ref = rest.match(/\breferences\s+(?:(auth)\.|public\.)?"?(\w+)"?/i);
    const primaryKey = /\bprimary\s+key\b/i.test(rest);
    return {
        column: { name: m[1], type: m[2].toLowerCase(), notNull: primaryKey || /\bnot\s+null\b/i.test(rest), primaryKey, default: def?.[1], references: ref ? `${ref[1] ? "auth." : ""}${ref[2]}` : undefined },
        unique: primaryKey || /\bunique\b/i.test(rest),
    };
}

function parseLiteral(v: string): Val {
    const t = v.trim().replace(/::\w+$/, "");
    if (/^null$/i.test(t)) return null;
    if (/^(true|false)$/i.test(t)) return t.toLowerCase() === "true";
    if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
    if (/^'[\s\S]*'$/.test(t)) return t.slice(1, -1).replace(/''/g, "'");
    return t;
}

const colList = (s: string) => s.split(",").map((c) => c.trim().replace(/"/g, ""));

export function newTable(name: string): Table {
    return { name, columns: [], uniques: [], rls: false, policies: [], rows: [], grants: { anon: [...ALL_OPS], authenticated: [...ALL_OPS] }, serial: 0 };
}

function grantRoles(list: string): ("anon" | "authenticated")[] {
    const roles = list.split(",").map((r) => r.trim().toLowerCase());
    const out: ("anon" | "authenticated")[] = [];
    if (roles.includes("public") || roles.includes("anon")) out.push("anon");
    if (roles.includes("public") || roles.includes("authenticated")) out.push("authenticated");
    return out;
}

export type MigrationResult = { ok: true; db: Db; notes: string[] } | { ok: false; error: string; statement: string };

/** Run a migration file the way Postgres would: all statements or none. */
export function applyMigration(before: Db, sql: string): MigrationResult {
    const db = cloneDb(before);
    const notes: string[] = [];
    for (const stmt of splitSql(sql)) {
        const fail = (error: string): MigrationResult => ({ ok: false, error, statement: stmt });
        let m: RegExpMatchArray | null;
        if ((m = stmt.match(/^create\s+table\s+(if\s+not\s+exists\s+)?(?:public\.)?"?(\w+)"?\s*\(([\s\S]*)\)$/i))) {
            const name = m[2];
            if (db.tables[name]) {
                if (m[1]) continue;
                return fail(`relation "${name}" already exists`);
            }
            const t = newTable(name);
            for (const item of splitTop(m[3])) {
                const tc = item.match(/^(?:constraint\s+\w+\s+)?(primary\s+key|unique)\s*\(([^)]*)\)/i);
                if (tc) {
                    const cols = colList(tc[2]);
                    t.uniques.push(cols);
                    if (/primary/i.test(tc[1])) for (const c of cols) { const col = t.columns.find((x) => x.name === c); if (col) col.notNull = true; }
                    continue;
                }
                if (/^(?:constraint\s+\w+\s+)?(foreign\s+key|check)\b/i.test(item)) continue;
                const col = parseColumn(item);
                if ("error" in col) return fail(col.error);
                if (col.column.references && col.column.references !== "auth.users" && !db.tables[col.column.references]) return fail(`relation "${col.column.references}" does not exist`);
                t.columns.push(col.column);
                if (col.unique) t.uniques.push([col.column.name]);
            }
            for (const u of t.uniques) for (const c of u) if (!t.columns.some((x) => x.name === c)) return fail(`column "${c}" named in key does not exist`);
            db.tables[name] = t;
            notes.push(`create table ${name}`);
        } else if ((m = stmt.match(/^alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:public\.)?"?(\w+)"?\s+(.*)$/i))) {
            const t = db.tables[m[1]];
            if (!t) return fail(`relation "${m[1]}" does not exist`);
            let a: RegExpMatchArray | null;
            if (/^enable\s+row\s+level\s+security$/i.test(m[2])) {
                t.rls = true;
                notes.push(`row level security on for ${t.name}`);
            } else if (/^disable\s+row\s+level\s+security$/i.test(m[2])) t.rls = false;
            else if (/^force\s+row\s+level\s+security$/i.test(m[2])) continue;
            else if ((a = m[2].match(/^add\s+(?:constraint\s+\w+\s+)?(unique|primary\s+key)\s*\(([^)]*)\)$/i))) {
                const cols = colList(a[2]);
                for (const c of cols) if (!t.columns.some((x) => x.name === c)) return fail(`column "${c}" named in key does not exist`);
                t.uniques.push(cols);
            } else if ((a = m[2].match(/^add\s+column\s+(?:if\s+not\s+exists\s+)?(.*)$/i))) {
                const col = parseColumn(a[1]);
                if ("error" in col) return fail(col.error);
                t.columns.push(col.column);
                if (col.unique) t.uniques.push([col.column.name]);
            } else return fail(`syntax error at or near "${m[2].split(" ")[0]}"`);
        } else if ((m = stmt.match(/^create\s+(unique\s+)?index\s+(?:if\s+not\s+exists\s+)?\w+\s+on\s+(?:public\.)?"?(\w+)"?\s*(?:using\s+\w+\s*)?\(([^)]*)\)/i))) {
            const t = db.tables[m[2]];
            if (!t) return fail(`relation "${m[2]}" does not exist`);
            if (m[1]) t.uniques.push(colList(m[3]));
        } else if (/^create\s+policy\b/i.test(stmt)) {
            const p = parsePolicy(stmt);
            if ("error" in p) return fail(p.error);
            const t = db.tables[p.policy.table];
            if (!t) return fail(`relation "${p.policy.table}" does not exist`);
            if (t.policies.some((x) => x.name === p.policy.name)) return fail(`policy "${p.policy.name}" for table "${t.name}" already exists`);
            t.policies.push(p.policy);
            notes.push(`policy "${p.policy.name}" on ${t.name}`);
        } else if ((m = stmt.match(/^drop\s+policy\s+(if\s+exists\s+)?("[^"]+"|\w+)\s+on\s+(?:public\.)?"?(\w+)"?$/i))) {
            const t = db.tables[m[3]];
            if (!t) return fail(`relation "${m[3]}" does not exist`);
            const name = m[2].replace(/"/g, "");
            if (!t.policies.some((x) => x.name === name)) {
                if (m[1]) continue;
                return fail(`policy "${name}" for table "${t.name}" does not exist`);
            }
            t.policies = t.policies.filter((x) => x.name !== name);
            notes.push(`dropped policy "${name}"`);
        } else if ((m = stmt.match(/^(grant|revoke)\s+(.+?)\s+on\s+(?:table\s+)?(?:public\.)?"?(\w+)"?\s+(?:to|from)\s+(.+)$/i))) {
            const t = db.tables[m[3]];
            if (!t) return fail(`relation "${m[3]}" does not exist`);
            const privs = /^all\b/i.test(m[2]) ? ALL_OPS : (m[2].toLowerCase().split(",").map((p) => p.trim()).filter((p) => (ALL_OPS as string[]).includes(p)) as Op[]);
            for (const r of grantRoles(m[4])) {
                t.grants[r] = m[1].toLowerCase() === "grant" ? [...new Set([...t.grants[r], ...privs])] : t.grants[r].filter((p) => !privs.includes(p));
            }
        } else if ((m = stmt.match(/^insert\s+into\s+(?:public\.)?"?(\w+)"?\s*\(([^)]*)\)\s*values\s*(.+)$/i))) {
            const t = db.tables[m[1]];
            if (!t) return fail(`relation "${m[1]}" does not exist`);
            const cols = colList(m[2]);
            for (const tuple of splitTop(m[3])) {
                const inner = readBalanced(tuple)?.inner;
                if (inner === undefined) return fail(`syntax error at or near "${tuple.slice(0, 12)}"`);
                const vals = splitTop(inner).map(parseLiteral);
                if (vals.length !== cols.length) return fail("INSERT has more expressions than target columns");
                const res = insertRow(db, t.name, Object.fromEntries(cols.map((c, i) => [c, vals[i]])), { role: "service_role", uid: null });
                if ("error" in res) return fail(res.error.message);
            }
        } else if (/^(create\s+extension|comment\s+on|create\s+index|set\s)/i.test(stmt)) continue;
        else return fail(`syntax error at or near "${stmt.split(" ")[0]}"`);
    }
    return { ok: true, db, notes };
}

// ---------- policies at work ----------
const appliesTo = (p: Policy, cmd: Op, role: Role) => (p.command === cmd || p.command === "all") && (p.roles.includes("public") || p.roles.includes(role));
const effUsing = (p: Policy) => p.using ?? (p.command === "all" ? p.check : undefined);
const effCheck = (p: Policy) => p.check ?? p.using;

function evalExpr(db: Db, e: Expr | undefined, row: Row, actor: Actor): boolean {
    if (!e) return false;
    switch (e.kind) {
        case "true":
            return true;
        case "owner":
            return actor.uid !== null && row[e.column] === actor.uid;
        case "authenticated":
            return actor.uid !== null;
        case "entitled":
            // the sub-select runs as the signed-in user, so entitlements' own policies apply to it
            return actor.uid !== null && visibleRows(db, "entitlements", "select", actor).some((r) => r.user_id === actor.uid && (!e.activeOnly || r.status === "active"));
        default:
            return false;
    }
}

export function rowAllowed(db: Db, t: Table, actor: Actor, row: Row, cmd: Op): boolean {
    if (actor.role === "service_role" || !t.rls) return true;
    return t.policies.some((p) => appliesTo(p, cmd, actor.role) && evalExpr(db, effUsing(p), row, actor));
}

export function newRowAllowed(db: Db, t: Table, actor: Actor, row: Row, cmd: "insert" | "update"): boolean {
    if (actor.role === "service_role" || !t.rls) return true;
    return t.policies.some((p) => appliesTo(p, cmd, actor.role) && evalExpr(db, effCheck(p), row, actor));
}

export function visibleRows(db: Db, table: string, cmd: Op, actor: Actor): Row[] {
    const t = db.tables[table];
    if (!t) return [];
    return t.rows.filter((r) => rowAllowed(db, t, actor, r, cmd));
}

export const hasGrant = (t: Table, actor: Actor, op: Op) => actor.role === "service_role" || t.grants[actor.role].includes(op);

// ---------- writes ----------
export type DbError = { code: string; message: string; status: number };
const rlsError = (t: Table, actor: Actor): DbError => ({ code: "42501", message: `new row violates row-level security policy for table "${t.name}"`, status: actor.role === "anon" ? 401 : 403 });
const permError = (t: Table, actor: Actor): DbError => ({ code: "42501", message: `permission denied for table ${t.name}`, status: actor.role === "anon" ? 401 : 403 });

function defaultValue(t: Table, c: Column, actor: Actor): Val {
    const d = c.default?.trim();
    if (d === undefined) return null;
    if (/^auth\.uid\(\)$/i.test(d)) return actor.uid;
    if (/^gen_random_uuid\(\)$/i.test(d)) return `00000000-0000-4000-8000-${String(++t.serial).padStart(12, "0")}`;
    if (/^(now\(\)|current_timestamp)$/i.test(d)) return "2026-01-05T12:00:00+00:00";
    if (/^'.*'$/.test(d)) return d.slice(1, -1);
    if (/^(true|false)$/i.test(d)) return d.toLowerCase() === "true";
    if (/^-?\d+(\.\d+)?$/.test(d)) return Number(d);
    return null;
}

const keyOf = (r: Row, cols: string[]) => cols.map((c) => JSON.stringify(r[c] ?? null)).join("|");
const uniqueName = (t: Table, cols: string[]) => `${t.name}_${cols.join("_")}_key`;

function uniqueClash(t: Table, row: Row, skip?: Row): string[] | null {
    for (const cols of t.uniques) {
        if (cols.some((c) => row[c] === null || row[c] === undefined)) continue;
        if (t.rows.some((r) => r !== skip && keyOf(r, cols) === keyOf(row, cols))) return cols;
    }
    return null;
}

/** INSERT one row. Defaults fill in, then constraints, grants and RLS are checked in that order. */
export function insertRow(db: Db, table: string, input: Record<string, unknown>, actor: Actor): { row: Row } | { error: DbError } {
    const t = db.tables[table];
    if (!t) return { error: { code: "PGRST205", message: `Could not find the table 'public.${table}' in the schema cache`, status: 404 } };
    for (const k of Object.keys(input)) if (!t.columns.some((c) => c.name === k)) return { error: { code: "PGRST204", message: `Could not find the '${k}' column of '${table}' in the schema cache`, status: 400 } };
    if (!hasGrant(t, actor, "insert")) return { error: permError(t, actor) };
    const row: Row = {};
    for (const c of t.columns) row[c.name] = (input[c.name] as Val | undefined) ?? defaultValue(t, c, actor);
    for (const c of t.columns) if (c.notNull && (row[c.name] === null || row[c.name] === undefined)) return { error: { code: "23502", message: `null value in column "${c.name}" of relation "${t.name}" violates not-null constraint`, status: 400 } };
    if (!newRowAllowed(db, t, actor, row, "insert")) return { error: rlsError(t, actor) };
    const clash = uniqueClash(t, row);
    if (clash) return { error: { code: "23505", message: `duplicate key value violates unique constraint "${uniqueName(t, clash)}"`, status: 409 } };
    t.rows.push(row);
    return { row };
}

/** supabase-js .upsert(row, { onConflict, ignoreDuplicates }) */
export function upsertRow(db: Db, table: string, input: Record<string, unknown>, opts: { onConflict: string; ignoreDuplicates?: boolean }, actor: Actor): { row: Row; created: boolean } | { error: DbError } {
    const t = db.tables[table];
    if (!t) return { error: { code: "PGRST205", message: `Could not find the table 'public.${table}' in the schema cache`, status: 404 } };
    const cols = colList(opts.onConflict);
    const arbiter = t.uniques.some((u) => u.length === cols.length && u.every((c) => cols.includes(c)));
    if (!arbiter) return { error: { code: "42P10", message: "there is no unique or exclusion constraint matching the ON CONFLICT specification", status: 400 } };
    const key: Record<string, unknown> = {};
    for (const c of cols) key[c] = input[c] ?? defaultValue(t, t.columns.find((x) => x.name === c) ?? { name: c, type: "text", notNull: false, primaryKey: false }, actor);
    const existing = t.rows.find((r) => cols.every((c) => r[c] === key[c]));
    if (!existing) {
        const res = insertRow(db, table, input, actor);
        return "error" in res ? res : { row: res.row, created: true };
    }
    if (opts.ignoreDuplicates) return { row: existing, created: false };
    if (!hasGrant(t, actor, "update")) return { error: permError(t, actor) };
    if (!rowAllowed(db, t, actor, existing, "update")) return { error: rlsError(t, actor) };
    const next = { ...existing, ...(input as Row) };
    if (!newRowAllowed(db, t, actor, next, "update")) return { error: rlsError(t, actor) };
    Object.assign(existing, next);
    return { row: existing, created: false };
}

// ---------- the REST API (PostgREST) ----------
export type RestReq = { method: string; table: string; query: Record<string, string>; body?: unknown; actor: Actor };
export type RestRes = { status: number; body: unknown };

function matches(row: Row, query: Record<string, string>): boolean {
    for (const [k, v] of Object.entries(query)) {
        if (["select", "order", "limit", "offset", "on_conflict"].includes(k)) continue;
        const m = v.match(/^eq\.(.*)$/);
        if (!m) continue;
        if (String(row[k]) !== m[1]) return false;
    }
    return true;
}

export function restCall(db: Db, req: RestReq): RestRes {
    const t = db.tables[req.table];
    const err = (e: DbError): RestRes => ({ status: e.status, body: { code: e.code, details: null, hint: null, message: e.message } });
    if (!t) return err({ code: "PGRST205", message: `Could not find the table 'public.${req.table}' in the schema cache`, status: 404 });
    const { actor } = req;
    if (req.method === "GET") {
        if (!hasGrant(t, actor, "select")) return err(permError(t, actor));
        const cols = req.query.select && req.query.select !== "*" ? req.query.select.split(",") : null;
        const rows = visibleRows(db, t.name, "select", actor).filter((r) => matches(r, req.query));
        return { status: 200, body: cols ? rows.map((r) => Object.fromEntries(cols.map((c) => [c, r[c]]))) : rows };
    }
    if (req.method === "POST") {
        const items = Array.isArray(req.body) ? req.body : [req.body];
        for (const item of items) {
            if (typeof item !== "object" || item === null) return err({ code: "PGRST102", message: "Empty or invalid json", status: 400 });
            const res = insertRow(db, t.name, item as Record<string, unknown>, actor);
            if ("error" in res) return err(res.error);
        }
        return { status: 201, body: null };
    }
    if (req.method === "PATCH") {
        if (!hasGrant(t, actor, "update")) return err(permError(t, actor));
        const patch = (req.body ?? {}) as Row;
        for (const row of t.rows.filter((r) => matches(r, req.query) && rowAllowed(db, t, actor, r, "update"))) {
            const next = { ...row, ...patch };
            if (!newRowAllowed(db, t, actor, next, "update")) return err(rlsError(t, actor));
            Object.assign(row, next);
        }
        return { status: 204, body: null };
    }
    if (req.method === "DELETE") {
        if (!hasGrant(t, actor, "delete")) return err(permError(t, actor));
        t.rows = t.rows.filter((r) => !(matches(r, req.query) && rowAllowed(db, t, actor, r, "delete")));
        return { status: 204, body: null };
    }
    return err({ code: "PGRST101", message: `Unsupported HTTP method: ${req.method}`, status: 405 });
}

export function describeExpr(e: Expr | undefined): string {
    if (!e) return "(none)";
    switch (e.kind) {
        case "true":
            return "everyone (true)";
        case "owner":
            return `own rows (auth.uid() = ${e.column})`;
        case "authenticated":
            return "any signed-in user";
        case "entitled":
            return e.activeOnly ? "users with an active entitlement" : "users with any entitlement row";
        default:
            return e.text;
    }
}
