// The tiny fake shell that runs inside every pane (and in the terminal outside tmux): its state, a fake file tree and the screens of fake programs.

export type Shell = { lines: string[]; input: string; cwd: string; prog: string | null };
export type Row = { text: string; cont: boolean };

export const USER = "user";
export const HOST = "dojo";
export const HISTORY_LIMIT = 2000;

export const newShell = (): Shell => ({ lines: [], input: "", cwd: "~", prog: null });

export const promptOf = (sh: Shell) => `${HOST}:${sh.cwd}$ `;

/** A fake file tree: the folders, and what is inside them. Files made with echo >> are added by the engine. */
export const TREE: Record<string, string[]> = {
    "~": ["notes.txt", "projects/", "todo.md"],
    "~/projects": ["README.md", "api/", "web/"],
    "~/projects/api": ["main.py", "requirements.txt"],
    "~/projects/web": ["index.html", "style.css"],
};

export const STATIC_FILES: Record<string, string> = {
    "~/notes.txt": "Practice makes tmux feel easy.",
    "~/todo.md": "- learn tmux\n- split some panes\n- detach and come back",
    "~/projects/README.md": "My projects.",
};

export const homePath = (cwd: string) => (cwd === "~" ? `/home/${USER}` : `/home/${USER}/${cwd.slice(2)}`);

/** Turn a path typed by the user into the dojo's own form: "~/.tmux.conf". Null when it is not under the home folder. */
export function normPath(p: string, cwd: string): string | null {
    let s = p.trim();
    if (s.startsWith(`/home/${USER}`)) s = `~${s.slice(`/home/${USER}`.length)}`;
    else if (!s.startsWith("~") && !s.startsWith("/")) s = `${cwd}/${s}`;
    if (!s.startsWith("~")) return null;
    const out: string[] = [];
    for (const part of s.split("/")) {
        if (part === "" || part === ".") continue;
        if (part === "..") {
            if (out.length > 1) out.pop();
        } else out.push(part);
    }
    return out.join("/") || "~";
}

const TOP = [
    "top - 09:41:07 up 3 days,  2 users,  load average: 0.15, 0.10, 0.08",
    "Tasks: 112 total,   1 running, 111 sleeping,   0 stopped",
    "%Cpu(s):  2.3 us,  0.7 sy,  0.0 ni, 96.8 id,  0.2 wa",
    "MiB Mem :  7940.1 total,  3120.4 free,  2210.7 used",
    "",
    "  PID USER      %CPU %MEM COMMAND",
    " 1042 user       3.1  1.2 node",
    "  877 user       1.7  0.9 python3",
    "  311 root       0.3  0.1 sshd",
    "    1 root       0.0  0.1 systemd",
    "",
    "(press q to quit)",
];
const TAIL = ["Dec  7 09:40:51 dojo app[877]: request GET /health 200", "Dec  7 09:40:53 dojo app[877]: request GET /items 200", "Dec  7 09:40:58 dojo app[877]: cache refreshed", "Dec  7 09:41:03 dojo app[877]: request GET /items/4 200", "(press Ctrl-c to stop)"];

/** What a running fake program draws. */
export function progScreen(prog: string): string[] {
    return prog === "tail" ? TAIL : TOP;
}

/** Cut text into rows of at most w characters. A row that continues the line before it is marked cont. */
export function wrap(text: string, w: number): Row[] {
    if (text.length <= w) return [{ text, cont: false }];
    const out: Row[] = [];
    for (let i = 0; i < text.length; i += w) out.push({ text: text.slice(i, i + w), cont: i > 0 });
    return out;
}

/** Every row the pane holds, oldest first: the output, then the prompt line with what is typed. A running program owns the screen. */
export function contentRows(sh: Shell, w: number): Row[] {
    if (sh.prog) return progScreen(sh.prog).flatMap((l) => wrap(l, w));
    return [...sh.lines, promptOf(sh) + sh.input].flatMap((l) => wrap(l, w));
}
