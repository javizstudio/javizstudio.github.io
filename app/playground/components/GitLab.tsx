"use client";

import { COMMANDS, GIT_COMMANDS, Git } from "../git-lab/engine";
import { WORLDS, missions, rankFor, worldStart } from "../git-lab/missions";
import CommandCourse, { type CmdMission } from "./CommandCourse";
import { GitView } from "./git/View";

/** The screen does not need the solutions (they are for the tests) */
const course: CmdMission<Git>[] = missions.map((m) => ({ ...m, solve: [] }));
const make = (i: number) => {
    const g = new Git();
    missions[i].setup(g);
    g.history = [];
    return g;
};

export default function GitLab() {
    return (
        <CommandCourse<Git>
            icon="🌳"
            title="Git Lab"
            saveKey="git-lab-progress-v1"
            worlds={WORLDS}
            missions={course}
            worldStart={worldStart}
            rankFor={rankFor}
            create={make}
            sandbox={{
                create: () => {
                    const g = new Git();
                    g.seed({ "README.md": "# My project" });
                    g.publish();
                    return g;
                },
                welcome: [{ kind: "info", text: "Sandbox: a repository with one commit and an origin remote. Try anything: branches, merges, rebase, reset." }],
                quick: ["git status", "git log --oneline --all", 'echo "hi" > a.txt', "git add .", 'git commit -m "msg"', "git switch -c feature"],
            }}
            view={(g) => <GitView g={g} />}
            completions={(g) => [...COMMANDS, ...GIT_COMMANDS, ...Object.keys(g.branches), ...Object.keys(g.work), ...Object.keys(g.tags), "--oneline", "--all", "--staged", "--hard", "--soft", "--abort", "--rebase", "origin", "main", "HEAD~1"]}
            prompt="git (a simulator)"
            welcome={[
                { kind: "info", text: "A small Git in your browser. Type git commands, and use echo \"text\" > file, cat, ls and rm to change files." },
                { kind: "info", text: "The graph on the right shows every commit and where each branch points. Type help for the commands, reset to restart the mission." },
            ]}
            help={() => [
                { kind: "out", text: `git ${GIT_COMMANDS.join(" | ")}` },
                { kind: "out", text: 'Files: echo "text" > file   echo "more" >> file   cat file   ls   rm file' },
                { kind: "info", text: "Names you can use for commits: a branch, a tag, HEAD, HEAD~1, HEAD@{1} (reflog), or the first characters of an id." },
            ]}
            terminalLab="git"
            doneHeading="You're a Git Master!"
        />
    );
}
