// Small helpers that build the starter programs of the missions, so each mission only shows what is new.

export const ind = (s: string, n: number) =>
    s
        .split("\n")
        .map((l) => (l.trim() ? " ".repeat(n) + l : ""))
        .join("\n");

type Parts = { fields?: string; init?: string; preload?: string; create?: string; update?: string; methods?: string };

/** One Scene class in the style of a real Phaser TypeScript project */
export function scene(name: string, key: string, p: Parts): string {
    const out: string[] = [];
    out.push(`class ${name} extends Phaser.Scene {`);
    if (p.fields) out.push(ind(p.fields, 4), "");
    out.push(`    constructor() {`, `        super("${key}");`, `    }`);
    const part = (head: string, body?: string) => {
        if (body === undefined) return;
        out.push("", `    ${head} {`, body.trim() ? ind(body, 8) : "", `    }`.replace(/^/, ""));
    };
    part("init(data: Record<string, number>): void", p.init);
    part("preload(): void", p.preload);
    part("create(): void", p.create);
    part("update(time: number, delta: number): void", p.update);
    if (p.methods) out.push("", ind(p.methods, 4));
    out.push("}");
    return out.join("\n").replace(/\n\n\n+/g, "\n\n").replace(/\{\n\n    \}/g, "{\n    }");
}

export const arcade = (gravityY: number, debug = false) => `physics: {
    default: "arcade",
    arcade: {
        gravity: { x: 0, y: ${gravityY} },${debug ? "\n        debug: true," : ""}
    },
},`;

/** The config and the `new Phaser.Game` line */
export function gameConfig(scenes: string, extra = "", bg = "#1e293b"): string {
    const lines = [`const config: Phaser.Types.Core.GameConfig = {`, `    type: Phaser.AUTO,`, `    width: 480,`, `    height: 320,`, `    backgroundColor: "${bg}",`];
    if (extra.trim()) lines.push(ind(extra, 4));
    lines.push(`    scene: ${scenes},`, `};`, ``, `new Phaser.Game(config);`);
    return lines.join("\n") + "\n";
}

export const program = (...parts: string[]) => parts.join("\n\n") + "\n";
