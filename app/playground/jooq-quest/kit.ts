// jOOQ Quest: small helpers for writing missions: the Mission type, the file that every starter shares, and the probes
// that read the database after a program ran.

import type { SimMission } from "../components/sim";
import type { Runnable } from "./check";

export type Mission = SimMission & Runnable & {
    hint: string;
    starter: string;
    /** the output tab to show first after Run */
    show?: "sql" | "rows" | "print";
};

/** Join Java lines. Missions are written as lists of lines. */
export const jv = (lines: string[]) => lines.join("\n") + "\n";
const indent = (lines: string[], n: number) => lines.map((l) => (l ? " ".repeat(n) + l : l));

/** The imports of a normal jOOQ file. Missions add what their own code needs. */
export const BASE_IMPORTS = [
    "import org.jooq.DSLContext;",
    "import org.jooq.Record;",
    "import org.jooq.Result;",
    "import org.jooq.SQLDialect;",
    "import org.jooq.impl.DSL;",
    "",
    "import java.sql.Connection;",
    "import java.sql.DriverManager;",
    "import java.sql.SQLException;",
];
export const STATIC_IMPORTS = ["import static com.example.db.Tables.*;", "import static org.jooq.impl.DSL.*;"];

export const CONNECT = 'try (Connection connection = DriverManager.getConnection("jdbc:sqlite:shop.db")) {';
export const CTX = "DSLContext ctx = DSL.using(connection, SQLDialect.SQLITE);";

type Opts = {
    /** extra imports, e.g. "org.jooq.exception.DataAccessException" or "static ..." */
    imports?: string[];
    /** declarations inside the class, before main: records, helper methods */
    pre?: string[];
    /** leave out the DSLContext line (mission 1 asks the player to write it) */
    noCtx?: boolean;
};

/** A whole file: imports, a class with main, a connection and (usually) the ctx, then `body` */
export function prog(body: string[], o: Opts = {}): string {
    const extra = (o.imports ?? []).map((i) => `import ${i};`);
    const normal = extra.filter((i) => !i.startsWith("import static"));
    const statics = extra.filter((i) => i.startsWith("import static"));
    return jv([
        ...BASE_IMPORTS.slice(0, 5),
        ...normal,
        ...BASE_IMPORTS.slice(5),
        "",
        ...STATIC_IMPORTS,
        ...statics,
        "",
        "public class Main {",
        ...(o.pre ? [...indent(o.pre, 4), ""] : []),
        "    public static void main(String[] args) throws SQLException {",
        `        ${CONNECT}`,
        ...(o.noCtx ? [] : [`            ${CTX}`]),
        ...indent(body, 12),
        "        }",
        "    }",
        "}",
    ]);
}

// ---------- probes: SQL that reads the database after the program ran ----------
export const PROBE = {
    customers: "SELECT ID, NAME, EMAIL, CITY, AGE FROM CUSTOMER",
    orders: "SELECT ID, CUSTOMER_ID, PRODUCT, AMOUNT, STATUS FROM ORDERS",
};

export const state = (...probes: string[]) => ({ compare: ["state" as const], probes });
