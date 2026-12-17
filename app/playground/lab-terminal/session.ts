// Lab Terminal: play any command-line lab (Docker, EKS, AWS, Redis, Kafka, Spring Integration) with only a keyboard.
// A LabSession is the whole game as a text conversation: it shows the mission, runs your commands on the lab's engine,
// notices when the goal is reached, asks the quiz, and moves on when you type `next`. No React here, so tests can play it.

import type { SimMission, SimQuestion, SimWorld, Rank } from "../components/sim";

export type TLine = { kind: "cmd" | "out" | "err" | "info" | "head" | "good" | "dim"; text: string };
type EngineLine = { kind: "cmd" | "out" | "err" | "info"; text: string };

/** One step of a mission's solution, resolved at the moment it is needed (for the tests) */
export type SolveAction = { kind: "cmd"; text: string } | { kind: "wait"; until: () => boolean } | { kind: "none" };
export type RoundInfo = { title: string; pass: number; questions: SimQuestion[]; record: (score: number) => void };

/** What the session needs from one running lab */
export interface Runtime {
    /** Called when mission i begins. Returns notes to show, such as new files. */
    start(i: number): string[];
    exec(line: string): { lines: EngineLine[]; clear?: boolean; file?: string; openFile?: string };
    /** One second of lab time */
    tick(): void;
    done(i: number): boolean;
    hint(i: number): string;
    fix(i: number): { label: string; apply: () => void; file?: string } | undefined;
    files?: { list(): string[]; read(name: string): string | undefined; write(name: string, text: string): void };
    completions(): string[];
    prompt(): string;
    round?(i: number): RoundInfo | undefined;
    solveStep(i: number, k: number): SolveAction | undefined;
    /** For tests: seconds of lab time to let pass after each solution step (some labs need time to settle) */
    solveTicks?(i: number): number;
}

export type Adapter = {
    id: string;
    name: string;
    icon: string;
    /** The key the graphical lab saves its progress under, so both versions share progress */
    saveKey: string;
    intro: string[];
    help: EngineLine[];
    worlds: readonly SimWorld[];
    missions: SimMission[];
    rankFor: (completed: number, total: number) => Rank;
    worldStart: (world: number) => number;
    /** A lab where every earlier mission is done (for jumping) */
    create: (index: number) => Runtime;
};

export type Saved = { step: number; stars: number; quizStars: number };
type Phase = "welcome" | "play" | "quiz" | "round" | "edit" | "done";

export const META = ["next", "hint", "fix", "mission", "worlds", "world", "goto", "skip", "stars", "reset", "restart", "help", "labs", "quit", "exit", "clear", "edit", "resume", "retry", "files"];

const letters = "abcdefgh";
const plain = (t: string) => t.replace(/\bthe Files tab\b/gi, "your project folder (ls, cat, edit)").replace(/\bFiles tab\b/g, "project folder (ls, cat, edit)");
const L = (kind: TLine["kind"], text: string): TLine => ({ kind, text: plain(text) });
const wrap = (text: string, width = 92): string[] =>
    text.split("\n").flatMap((para) => {
        const out: string[] = [];
        let cur = "";
        for (const w of para.split(" ")) {
            if (cur && cur.length + w.length + 1 > width) {
                out.push(cur);
                cur = w;
            } else cur = cur ? `${cur} ${w}` : w;
        }
        out.push(cur);
        return out;
    });

export class LabSession {
    step = 0;
    stars = 0;
    quizStars = 0;
    phase: Phase = "play";
    /** The player asked to leave this lab */
    wantsExit = false;
    private hinted = false;
    private quizDone = false;
    private rt: Runtime;
    private edit?: { file: string; lines: string[] };
    private editFrom: Phase = "play";
    private round?: { info: RoundInfo; i: number; score: number; locked: boolean };
    private saved?: Saved;

    constructor(readonly lab: Adapter, saved?: Saved | null) {
        this.rt = lab.create(0);
        if (saved && saved.step > 0 && saved.step < lab.missions.length) {
            this.saved = saved;
            this.phase = "welcome";
        }
    }

    get total() {
        return this.lab.missions.length;
    }
    get mission() {
        return this.lab.missions[Math.min(this.step, this.total - 1)];
    }
    get score() {
        return this.stars + this.quizStars;
    }
    snapshot(): Saved {
        return { step: this.step, stars: this.stars, quizStars: this.quizStars };
    }
    /** Progress that should be saved right now, or null (nothing yet, or the course is finished) */
    toSave(): Saved | null {
        return this.phase === "done" || this.phase === "welcome" || (this.step === 0 && this.score === 0) ? null : this.snapshot();
    }

    /** For tests: the k-th step of this mission's own solution */
    solveStep(k: number): SolveAction | undefined {
        return this.rt.solveStep(this.step, k);
    }
    solveTicks(): number {
        return this.rt.solveTicks?.(this.step) ?? 0;
    }
    /** For tests: what to type to answer the question the quiz round is asking now */
    roundAnswer(): string | undefined {
        if (!this.round) return undefined;
        const a = this.round.info.questions[this.round.i].answer;
        return (Array.isArray(a) ? a : [a]).map((i) => letters[i]).join(" ");
    }

    // ---------- what the player sees ----------
    banner(): TLine[] {
        const out: TLine[] = [L("head", `${this.lab.icon} ${this.lab.name}: terminal mode`), ...this.lab.intro.map((t) => L("info", t))];
        out.push(L("dim", "Type next for the next mission, hint for a hint, help for all commands."));
        if (this.phase === "welcome") {
            const s = this.saved!;
            out.push(L("good", `Welcome back! You stopped at mission ${s.step + 1} of ${this.total} (${s.stars + s.quizStars} ⭐).`), L("info", "Type next (or resume) to continue there, or restart to begin again."));
            return out;
        }
        return [...out, ...this.begin()];
    }

    prompt(): string {
        switch (this.phase) {
            case "edit":
                return `edit ${this.edit!.file}>`;
            case "quiz":
            case "round":
                return "answer>";
            case "welcome":
                return "next?";
            case "done":
                return `${this.lab.id}: done $`;
            default:
                return `${this.rt.prompt()} [${this.step + 1}/${this.total}] $`;
        }
    }

    completions(): string[] {
        return [...META, ...this.rt.completions(), ...(this.rt.files?.list() ?? [])];
    }

    /** The text of the current mission */
    private missionText(): TLine[] {
        const m = this.mission;
        const w = this.lab.worlds[m.world];
        const out: TLine[] = [L("head", `━━ Mission ${this.step + 1} of ${this.total} ━━ ${w.icon} World ${m.world + 1}: ${w.title}`), L("head", `${m.icon} ${m.title}`)];
        out.push(...wrap(m.story).map((t) => L("info", t)));
        out.push(...wrap(`🎯 Goal: ${m.goal}`).map((t) => L("good", t)));
        return out;
    }

    /** Start the current mission: show it and set up the lab for it */
    private begin(): TLine[] {
        this.hinted = false;
        this.quizDone = false;
        this.phase = "play";
        const out = this.missionText();
        for (const note of this.rt.start(this.step)) out.push(L("info", note));
        const r = this.rt.round?.(this.step);
        if (r) {
            out.push(L("dim", `This mission is a quiz round: ${r.title}. Answer ${r.pass} of ${r.questions.length} correctly.`));
            this.round = { info: r, i: 0, score: 0, locked: false };
            this.phase = "round";
            out.push(...this.askRound());
        } else out.push(L("dim", "Try the commands. Type hint if you are stuck, help for more."));
        return out;
    }

    private askRound(): TLine[] {
        const r = this.round!;
        const q = r.info.questions[r.i];
        const multi = Array.isArray(q.answer);
        const out = [L("head", `Question ${r.i + 1} of ${r.info.questions.length}`), ...wrap(q.question).map((t) => L("out", t))];
        q.options.forEach((o, i) => out.push(L("out", `  ${letters[i]}) ${o}`)));
        out.push(L("dim", multi ? `Choose ${(q.answer as number[]).length}: for example "a c".` : "Type the letter of your answer."));
        return out;
    }

    private help(): TLine[] {
        return [
            L("head", "Lab terminal commands"),
            L("out", "  next            go to the next mission (after you finish this one)"),
            L("out", "  hint            show a hint (you earn 1 star instead of 2 for the mission)"),
            L("out", "  mission         show this mission again"),
            L("out", "  fix             let the lab fix the file for you (when the mission offers it)"),
            L("out", "  edit <file>     change a file in your project folder, line by line (type files to list them)"),
            L("out", "  skip            skip this mission (no stars). The lab is set up as if you did it"),
            L("out", "  worlds          list the worlds.  goto <n> jumps to mission n.  world <n> jumps to world n"),
            L("out", "  stars           your stars and rank"),
            L("out", "  reset           start this mission again.  restart: start the whole lab again"),
            L("out", "  clear           clear the screen.  labs / quit: go back to the list of labs"),
            L("dim", "After a mission you get a quiz: answer with a, b or c for a bonus star, or just type next."),
            ...this.lab.help.map((l) => L(l.kind === "cmd" ? "out" : l.kind, l.text)),
        ];
    }

    // ---------- the player types ----------
    input(raw: string): TLine[] {
        const out: TLine[] = [{ kind: "cmd", text: `${this.prompt()} ${raw}` }];
        if (this.phase === "edit") return [...out, ...this.editInput(raw)];
        const line = raw.trim();
        if (!line) return [];
        const [word, ...rest] = line.split(/\s+/);
        const w = word.toLowerCase();
        const arg = rest.join(" ");

        if (this.phase === "welcome") {
            if (w === "next" || w === "resume" || w === "continue") return [...out, ...this.jump(this.saved!.step, this.saved)];
            if (w === "restart" || w === "start") return [...out, ...this.restart()];
            if (w === "help") return [...out, ...this.help()];
            if (w === "labs" || w === "quit" || w === "exit") return this.leave(out);
            return [...out, L("info", "Type next to continue where you stopped, or restart to begin again.")];
        }
        if (this.phase === "round") {
            const handled = this.roundInput(line);
            if (handled) return [...out, ...handled];
        }
        if (this.phase === "quiz" && !this.quizDone && /^([abc]|[123])$/i.test(line)) return [...out, ...this.answerQuiz(line)];

        switch (w) {
            case "next":
                return [...out, ...this.next()];
            case "hint":
                return [...out, ...this.hint()];
            case "mission":
            case "goal":
                return [...out, ...this.missionText()];
            case "fix":
                return [...out, ...this.fix()];
            case "files":
                return [...out, ...this.listFiles()];
            case "edit":
                return [...out, ...this.openEditor(arg)];
            case "skip":
                if (this.phase === "done") break;
                return [...out, L("info", `⏭ Skipping mission ${this.step + 1}. No stars for it.`), ...this.jump(this.step + 1)];
            case "worlds":
                return [...out, ...this.lab.worlds.map((x, i) => L("out", `  ${String(i + 1).padStart(2)}. ${x.icon} ${x.title}  (mission ${this.lab.worldStart(i) + 1}${i === this.mission.world ? ", you are here" : ""})`)), L("dim", "Type world <n> to jump there.")];
            case "world": {
                const n = Number(arg);
                if (!Number.isInteger(n) || n < 1 || n > this.lab.worlds.length) return [...out, L("err", `Pick a world from 1 to ${this.lab.worlds.length}. Type worlds to see them.`)];
                return [...out, ...this.jump(this.lab.worldStart(n - 1), this.snapshot())];
            }
            case "goto": {
                const n = Number(arg);
                if (!Number.isInteger(n) || n < 1 || n > this.total) return [...out, L("err", `Pick a mission from 1 to ${this.total}.`)];
                return [...out, ...this.jump(n - 1, this.snapshot())];
            }
            case "stars": {
                const r = this.lab.rankFor(this.phase === "done" ? this.total : this.step, this.total);
                return [...out, L("good", `⭐ ${this.score} stars (${this.stars} from missions, ${this.quizStars} from quizzes) · ${r.icon} ${r.title} · mission ${Math.min(this.step + 1, this.total)} of ${this.total}`)];
            }
            case "reset":
                return [...out, L("info", "↺ Starting this mission again."), ...this.jump(this.step, this.snapshot())];
            case "restart":
                return [...out, ...this.restart()];
            case "help":
                return [...out, ...this.help()];
            case "clear":
                return [{ kind: "cmd", text: "\u0000clear" }];
            case "labs":
            case "quit":
            case "exit":
                return this.leave(out);
        }
        if (this.phase === "done") return [...out, L("info", "The course is finished! Type restart to play again, or labs to pick another lab.")];

        // anything else is a command for the lab
        const res = this.rt.exec(line);
        if (res.clear) return [{ kind: "cmd", text: "\u0000clear" }];
        for (const l of res.lines) out.push(L(l.kind, l.text));
        if (res.file && !res.openFile) out.push(L("dim", `(saved ${res.file}: view it with cat ${res.file}, change it with edit ${res.file})`));
        if (res.openFile) out.push(...this.openEditor(res.openFile));
        return [...out, ...this.check()];
    }

    /** One second passes. Returns lines if something happened (the mission finished by itself). */
    tick(): TLine[] {
        if (this.phase !== "play" && this.phase !== "edit" && this.phase !== "round") return [];
        this.rt.tick();
        return this.phase === "play" ? this.check() : [];
    }

    // ---------- finishing a mission ----------
    private check(): TLine[] {
        if (this.phase !== "play" || !this.rt.done(this.step)) return [];
        this.stars += this.hinted ? 1 : 2;
        this.phase = "quiz";
        const m = this.mission;
        const out: TLine[] = [L("good", `🎉 Mission complete! +${this.hinted ? 1 : 2} ⭐`), ...wrap(m.learned).map((t) => L("good", t))];
        out.push(L("head", `❓ ${m.quiz.question}`));
        m.quiz.options.forEach((o, i) => out.push(L("out", `  ${letters[i]}) ${o}`)));
        out.push(L("dim", "Answer a, b or c for a bonus star, or type next to continue. (You can keep experimenting too.)"));
        return out;
    }

    private answerQuiz(line: string): TLine[] {
        const m = this.mission;
        const i = /\d/.test(line) ? Number(line) - 1 : letters.indexOf(line.toLowerCase());
        this.quizDone = true;
        if (i === m.quiz.answer) {
            this.quizStars++;
            return [L("good", `✅ Correct! +1 ⭐ (${this.score} so far). Type next to continue.`)];
        }
        return [L("err", `❌ Not quite. The answer is ${letters[m.quiz.answer]}) ${m.quiz.options[m.quiz.answer]}`), L("dim", "Type next to continue.")];
    }

    private next(): TLine[] {
        if (this.phase === "done") return [L("info", "The course is finished! Type restart to play again, or labs to pick another lab.")];
        if (this.phase === "round") return [L("info", "Answer the question first, or type skip.")];
        if (this.phase !== "quiz") return [L("info", "This mission is not finished yet. Type hint if you are stuck, or skip to move on without stars.")];
        if (this.step + 1 >= this.total) {
            this.phase = "done";
            const r = this.lab.rankFor(this.total, this.total);
            return [L("head", `🏅 You finished all ${this.total} missions of ${this.lab.name}!`), L("good", `${r.icon} ${r.title} · ⭐ ${this.score} of ${this.total * 3}`), L("info", "Type restart to play again, or labs to pick another lab.")];
        }
        const nextM = this.lab.missions[this.step + 1];
        const out: TLine[] = [];
        if (nextM.world !== this.mission.world) out.push(L("head", `${this.lab.worlds[nextM.world].icon} New world: ${this.lab.worlds[nextM.world].title}`));
        this.step++;
        return [...out, ...this.begin()];
    }

    private hint(): TLine[] {
        if (this.phase === "round") return [L("info", "Read each answer carefully. Which one is the most complete and correct?")];
        if (this.phase !== "play") return [L("info", "No hint needed: this mission is done.")];
        this.hinted = true;
        return [L("info", `💡 ${this.rt.hint(this.step)}`), L("dim", "(With a hint this mission gives 1 star instead of 2.)")];
    }

    private fix(): TLine[] {
        const f = this.rt.fix(this.step);
        if (!f) return [L("info", "This mission has no automatic fix. Type hint, or edit a file yourself with edit <file>.")];
        if (this.phase === "play") this.hinted = true;
        f.apply();
        const out = [L("info", `🔧 ${f.label}`)];
        if (f.file) out.push(L("dim", `(changed ${f.file}: cat ${f.file} to see it)`));
        return [...out, ...this.check()];
    }

    private leave(out: TLine[]): TLine[] {
        this.wantsExit = true;
        return [...out, L("info", "Back to the list of labs.")];
    }

    // ---------- moving around ----------
    private jump(index: number, keep?: Saved | null): TLine[] {
        if (index >= this.total) {
            this.phase = "quiz";
            return this.next();
        }
        this.rt = this.lab.create(index);
        this.step = index;
        this.stars = keep?.stars ?? this.stars;
        this.quizStars = keep?.quizStars ?? this.quizStars;
        this.round = undefined;
        this.edit = undefined;
        return [L("dim", index > 0 ? `⏩ The lab is set up as if you finished missions 1 to ${index}.` : ""), ...this.begin()].filter((l) => l.text);
    }

    private restart(): TLine[] {
        this.stars = 0;
        this.quizStars = 0;
        return [L("info", "↻ Starting the lab from the beginning."), ...this.jump(0, { step: 0, stars: 0, quizStars: 0 })];
    }

    // ---------- quiz rounds (exam-style questions) ----------
    private roundInput(line: string): TLine[] | undefined {
        const r = this.round!;
        const w = line.toLowerCase();
        if (w === "retry") {
            this.round = { ...r, i: 0, score: 0, locked: false };
            return this.askRound();
        }
        if (["next", "hint", "help", "mission", "skip", "stars", "labs", "quit", "exit", "clear", "reset", "restart", "worlds"].includes(w.split(/\s+/)[0]) || /^(world|goto)\b/.test(w)) return undefined;
        const q = r.info.questions[r.i];
        const answer = Array.isArray(q.answer) ? q.answer : [q.answer];
        const picked = [...new Set([...w.replace(/[^a-h]/g, "")].map((c) => letters.indexOf(c)))].filter((i) => i >= 0 && i < q.options.length);
        if (picked.length !== answer.length) return [L("err", answer.length > 1 ? `Choose ${answer.length} answers, for example "a c".` : "Type one letter, like a.")];
        const right = picked.length === answer.length && picked.every((p) => answer.includes(p));
        const out: TLine[] = [right ? L("good", "✅ Correct!") : L("err", `❌ Not quite. Correct: ${answer.map((a) => letters[a]).join(", ")}`), ...wrap(q.why).map((t) => L("dim", t))];
        const score = r.score + (right ? 1 : 0);
        if (r.i + 1 < r.info.questions.length) {
            this.round = { ...r, i: r.i + 1, score };
            return [...out, ...this.askRound()];
        }
        out.push(L("head", `Score: ${score} of ${r.info.questions.length}`));
        if (score >= r.info.pass) {
            r.info.record(score);
            this.round = undefined;
            this.phase = "play";
            return [...out, ...this.check()];
        }
        this.round = { ...r, i: 0, score: 0 };
        out.push(L("info", `You need ${r.info.pass}. Let us try again.`), ...this.askRound());
        return out;
    }

    // ---------- the line editor ----------
    private listFiles(): TLine[] {
        const f = this.rt.files?.list() ?? [];
        return f.length ? f.map((n) => L("out", `  ${n}`)) : [L("info", "There are no files in this lab (or none yet).")];
    }

    private show(): TLine[] {
        const e = this.edit!;
        if (!e.lines.length) return [L("dim", "  (empty file)")];
        return e.lines.map((t, i) => L("out", `${String(i + 1).padStart(3)} │ ${t}`));
    }

    private openEditor(name: string): TLine[] {
        if (!this.rt.files) return [L("info", "This lab has no files to edit.")];
        if (!name) return [L("info", "Which file? Type edit <file>. Your files:"), ...this.listFiles()];
        const text = this.rt.files.read(name) ?? "";
        this.edit = { file: name, lines: text === "" ? [] : text.replace(/\n$/, "").split("\n") };
        if (this.phase !== "edit") this.editFrom = this.phase;
        this.phase = "edit";
        return [
            L("head", `✏ Editing ${name}${this.rt.files.read(name) === undefined ? " (new file)" : ""}`),
            ...this.show(),
            L("dim", "Type a line to add it at the end · 3: text replaces line 3 · +3 text inserts before line 3 · -3 deletes line 3"),
            L("dim", ":show lists the file · :clear empties it · :fix lets the lab fix it · :w saves and leaves · :q leaves without saving"),
        ];
    }

    private editInput(raw: string): TLine[] {
        const e = this.edit!;
        const cmd = raw.trim();
        if (cmd === ":q") {
            this.edit = undefined;
            this.phase = this.editFrom;
            return [L("info", "Left the editor without saving.")];
        }
        if (cmd === ":w") {
            this.rt.files!.write(e.file, e.lines.length ? e.lines.join("\n") + "\n" : "");
            this.edit = undefined;
            this.phase = this.editFrom;
            return [L("good", `💾 Saved ${e.file} (${e.lines.length} lines).`), ...this.check()];
        }
        if (cmd === ":show") return this.show();
        if (cmd === ":clear") {
            e.lines = [];
            return [L("info", "The file is empty now.")];
        }
        if (cmd === ":fix") {
            const f = this.rt.fix(this.step);
            if (!f) return [L("info", "No automatic fix for this mission.")];
            this.hinted = true;
            f.apply();
            e.lines = (this.rt.files!.read(e.file) ?? "").replace(/\n$/, "").split("\n");
            return [L("info", `🔧 ${f.label}`), ...this.show()];
        }
        let m: RegExpExecArray | null;
        if ((m = /^(\d+):( ?)([\s\S]*)$/.exec(raw))) {
            const n = Number(m[1]);
            if (n < 1 || n > e.lines.length + 1) return [L("err", `The file has ${e.lines.length} lines. Use a line number from 1 to ${e.lines.length + 1}.`)];
            e.lines[n - 1] = m[3];
            return this.show();
        }
        if ((m = /^\+(\d+) ?([\s\S]*)$/.exec(raw))) {
            const n = Number(m[1]);
            if (n < 1 || n > e.lines.length + 1) return [L("err", `Use a line number from 1 to ${e.lines.length + 1}.`)];
            e.lines.splice(n - 1, 0, m[2]);
            return this.show();
        }
        if ((m = /^-(\d+)$/.exec(cmd))) {
            const n = Number(m[1]);
            if (n < 1 || n > e.lines.length) return [L("err", `The file has ${e.lines.length} lines.`)];
            e.lines.splice(n - 1, 1);
            return this.show();
        }
        e.lines.push(raw);
        return [L("dim", `  + line ${e.lines.length}`)];
    }
}

// ---------- the list of labs (before a lab is chosen) ----------
export function menuLines(labs: Adapter[], saved: Record<string, Saved | null>): TLine[] {
    return [
        L("head", "⌨ Lab terminal"),
        L("info", "Play the labs with only your keyboard. Pick a lab by typing its name:"),
        ...labs.map((l) => L("out", `  ${l.id.padEnd(8)} ${l.icon} ${l.name} (${l.missions.length} missions)${saved[l.id] ? `  · you are on mission ${saved[l.id]!.step + 1}` : ""}`)),
        L("dim", "Type help in a lab to see the commands. next = next mission."),
    ];
}
