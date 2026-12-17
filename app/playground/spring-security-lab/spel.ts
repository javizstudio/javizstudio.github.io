// The few Spring Expression Language (SpEL) forms that @PreAuthorize usually contains.
// Supported: hasRole, hasAnyRole, hasAuthority, hasAnyAuthority, isAuthenticated, isAnonymous, permitAll, denyAll,
// authentication.name, authentication.principal.username, #parameter, string literals, ==, !=, and/&&, or/||, not/!, brackets.

export type SpelAuth = { name: string; authorities: string[]; anonymous: boolean };

export class SpelError extends Error {}

type Node =
    | { k: "or" | "and"; l: Node; r: Node }
    | { k: "not"; e: Node }
    | { k: "cmp"; op: "==" | "!="; l: Node; r: Node }
    | { k: "call"; name: string; args: string[] }
    | { k: "str"; v: string }
    | { k: "bool"; v: boolean }
    | { k: "param"; name: string }
    | { k: "authName" };

type T = { t: "id" | "str" | "param" | "p"; v: string };

function lex(s: string): T[] {
    const out: T[] = [];
    let i = 0;
    while (i < s.length) {
        const c = s[i];
        if (/\s/.test(c)) i++;
        else if (c === "'" || c === '"') {
            let j = i + 1;
            while (j < s.length && s[j] !== c) j++;
            if (j >= s.length) throw new SpelError(`The text starting at position ${i} is not closed (missing ${c}).`);
            out.push({ t: "str", v: s.slice(i + 1, j) });
            i = j + 1;
        } else if (c === "#") {
            const m = /^#([A-Za-z_][A-Za-z0-9_]*)/.exec(s.slice(i));
            if (!m) throw new SpelError("A # must be followed by a parameter name, for example #id.");
            out.push({ t: "param", v: m[1] });
            i += m[0].length;
        } else if (/[A-Za-z_]/.test(c)) {
            const m = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(s.slice(i))!;
            out.push({ t: "id", v: m[0] });
            i += m[0].length;
        } else if (s.startsWith("==", i) || s.startsWith("!=", i) || s.startsWith("&&", i) || s.startsWith("||", i)) {
            out.push({ t: "p", v: s.slice(i, i + 2) });
            i += 2;
        } else if ("()!,".includes(c)) {
            out.push({ t: "p", v: c });
            i++;
        } else throw new SpelError(`This lab cannot read "${c}" in a SpEL expression.`);
    }
    return out;
}

const NO_ARG = new Set(["isAuthenticated", "isAnonymous", "permitAll", "denyAll"]);
const WITH_ARGS = new Set(["hasRole", "hasAnyRole", "hasAuthority", "hasAnyAuthority"]);

export function parseSpel(src: string): Node {
    const toks = lex(src);
    let p = 0;
    const cur = () => toks[p];
    const isP = (v: string) => cur()?.t === "p" && cur().v === v;
    const isId = (v: string) => cur()?.t === "id" && cur().v === v;

    function orExpr(): Node {
        let l = andExpr();
        while (isP("||") || isId("or")) {
            p++;
            l = { k: "or", l, r: andExpr() };
        }
        return l;
    }
    function andExpr(): Node {
        let l = notExpr();
        while (isP("&&") || isId("and")) {
            p++;
            l = { k: "and", l, r: notExpr() };
        }
        return l;
    }
    function notExpr(): Node {
        if (isP("!") || isId("not")) {
            p++;
            return { k: "not", e: notExpr() };
        }
        return cmp();
    }
    function cmp(): Node {
        const l = primary();
        if (isP("==") || isP("!=")) {
            const op = cur().v as "==" | "!=";
            p++;
            return { k: "cmp", op, l, r: primary() };
        }
        return l;
    }
    function primary(): Node {
        const t = cur();
        if (!t) throw new SpelError("The expression ends too early.");
        if (isP("(")) {
            p++;
            const e = orExpr();
            if (!isP(")")) throw new SpelError('A bracket "(" is not closed.');
            p++;
            return e;
        }
        if (t.t === "str") {
            p++;
            return { k: "str", v: t.v };
        }
        if (t.t === "param") {
            p++;
            return { k: "param", name: t.v };
        }
        if (t.t === "id") {
            p++;
            if (t.v === "true" || t.v === "false") return { k: "bool", v: t.v === "true" };
            if (t.v === "authentication.name" || t.v === "authentication.principal.username" || t.v === "principal.username") return { k: "authName" };
            if (isP("(")) {
                p++;
                const args: string[] = [];
                while (!isP(")")) {
                    const a = cur();
                    if (!a || a.t !== "str") throw new SpelError(`${t.v}(...) takes text values such as 'ADMIN'.`);
                    args.push(a.v);
                    p++;
                    if (isP(",")) p++;
                    else break;
                }
                if (!isP(")")) throw new SpelError(`${t.v}( is not closed.`);
                p++;
                if (WITH_ARGS.has(t.v)) {
                    if (!args.length) throw new SpelError(`${t.v}() needs at least one value.`);
                    return { k: "call", name: t.v, args };
                }
                if (NO_ARG.has(t.v)) return { k: "call", name: t.v, args: [] };
                throw new SpelError(`Method ${t.v}() is outside what this lab understands. Supported: hasRole, hasAnyRole, hasAuthority, hasAnyAuthority, isAuthenticated, permitAll, denyAll.`);
            }
            if (t.v === "permitAll" || t.v === "denyAll") return { k: "call", name: t.v, args: [] };
            throw new SpelError(`I do not know "${t.v}". Try authentication.name, a #parameter, or hasRole('X').`);
        }
        throw new SpelError(`I did not expect "${t.v}" here.`);
    }

    const node = orExpr();
    if (p < toks.length) throw new SpelError(`Unexpected "${toks[p].v}" after the end of the expression.`);
    return node;
}

/** Validate an expression without running it (used when the app starts). */
export function checkSpel(src: string): string | null {
    try {
        parseSpel(src);
        return null;
    } catch (e) {
        return e instanceof SpelError ? e.message : String(e);
    }
}

const withRolePrefix = (r: string) => (r.startsWith("ROLE_") ? r : `ROLE_${r}`);

export function evalSpel(src: string, auth: SpelAuth, params: Record<string, string>): boolean {
    const root = parseSpel(src);
    const has = (a: string) => auth.authorities.includes(a);
    const val = (n: Node): string | boolean | null => {
        switch (n.k) {
            case "str":
                return n.v;
            case "bool":
                return n.v;
            case "param":
                return params[n.name] ?? null;
            case "authName":
                return auth.name;
            default:
                return ev(n);
        }
    };
    function ev(n: Node): boolean {
        switch (n.k) {
            case "or":
                return ev(n.l) || ev(n.r);
            case "and":
                return ev(n.l) && ev(n.r);
            case "not":
                return !ev(n.e);
            case "cmp": {
                const eq = val(n.l) === val(n.r);
                return n.op === "==" ? eq : !eq;
            }
            case "bool":
                return n.v;
            case "call":
                switch (n.name) {
                    case "hasRole":
                        return has(withRolePrefix(n.args[0]));
                    case "hasAnyRole":
                        return n.args.some((r) => has(withRolePrefix(r)));
                    case "hasAuthority":
                        return has(n.args[0]);
                    case "hasAnyAuthority":
                        return n.args.some(has);
                    case "isAuthenticated":
                        return !auth.anonymous;
                    case "isAnonymous":
                        return auth.anonymous;
                    case "permitAll":
                        return true;
                    case "denyAll":
                        return false;
                }
                return false;
            default:
                return !!val(n);
        }
    }
    return ev(root);
}
