// Node only. Runs code through the REAL TypeScript compiler, so the tests can check that Type Quest's small engine agrees.
// Never import this file from the client.
import ts from "typescript";
import { HELPERS_TEXT } from "./prelude";

const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2020,
    lib: ["lib.es2020.d.ts"],
    types: [],
    skipLibCheck: true,
    noUnusedLocals: false,
    isolatedModules: false,
};

const libCache = new Map<string, ts.SourceFile>();
let previous: ts.Program | undefined;

export type RealResult = { errors: { line: number; code: number; message: string }[]; show: (name: string) => string };

/** Compile `code` as one file. Lines are counted from the first line of `code` (the helpers are put after it, never before). */
export function realCheck(code: string, helpers = false): RealResult {
    const fileName = "main.ts";
    const text = helpers ? code + "\n" + HELPERS_TEXT : code;
    const host = ts.createCompilerHost(options, true);
    const origGet = host.getSourceFile.bind(host);
    host.getSourceFile = (name, lang, onError, shouldCreate) => {
        if (name === fileName) return ts.createSourceFile(name, text, ts.ScriptTarget.ES2020, true);
        const hit = libCache.get(name);
        if (hit) return hit;
        const sf = origGet(name, lang, onError, shouldCreate);
        if (sf) libCache.set(name, sf);
        return sf;
    };
    host.fileExists = (n) => n === fileName || ts.sys.fileExists(n);
    host.readFile = (n) => (n === fileName ? text : ts.sys.readFile(n));
    const program = ts.createProgram({ rootNames: [fileName], options, host, oldProgram: previous });
    previous = program;
    const sf = program.getSourceFile(fileName)!;
    const checker = program.getTypeChecker();
    const diags = [...program.getSyntacticDiagnostics(sf), ...program.getSemanticDiagnostics(sf)];
    const userLines = code.split("\n").length;
    const errors = diags
        .map((d) => ({ line: d.start === undefined ? 0 : sf.getLineAndCharacterOfPosition(d.start).line + 1, code: d.code, message: ts.flattenDiagnosticMessageText(d.messageText, "\n") }))
        .filter((e) => e.line <= userLines);
    const show = (name: string) => {
        let found = "";
        const visit = (n: ts.Node) => {
            if (found) return;
            if (ts.isTypeAliasDeclaration(n) && n.name.text === name) {
                found = checker.typeToString(checker.getDeclaredTypeOfSymbol(checker.getSymbolAtLocation(n.name)!), undefined, ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.InTypeAlias);
                return;
            }
            if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === name) {
                found = checker.typeToString(checker.getTypeAtLocation(n.name), undefined, ts.TypeFormatFlags.NoTruncation);
                return;
            }
            if (ts.isFunctionDeclaration(n) && n.name && n.name.text === name) {
                found = checker.typeToString(checker.getTypeAtLocation(n.name), undefined, ts.TypeFormatFlags.NoTruncation);
                return;
            }
            ts.forEachChild(n, visit);
        };
        visit(sf);
        return found;
    };
    return { errors, show };
}
