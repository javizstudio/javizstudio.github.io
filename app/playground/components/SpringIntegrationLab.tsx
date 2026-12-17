"use client";

import { COMMANDS, Spring } from "../spring-integration/engine";
import { CHEAT, WORLDS, missions, rankFor, worldStart } from "../spring-integration/missions";
import CommandCourse from "./CommandCourse";
import { SpringView } from "./spring/View";

export default function SpringIntegrationLab() {
    return (
        <CommandCourse<Spring>
            icon="🌱"
            title="Spring Integration Lab"
            saveKey="spring-integration-progress-v1"
            worlds={WORLDS}
            missions={missions}
            worldStart={worldStart}
            rankFor={rankFor}
            create={(i) => new Spring(missions[i].setup)}
            sandbox={{ create: () => new Spring(), welcome: [{ kind: "info", text: "Sandbox: nothing is wired. Try: channel orders, handle orders printer, send orders hello." }], quick: ["channel orders", "handle orders printer", "send orders hello", "channel q queue 3", "poll q all", "show"] }}
            view={(s) => <SpringView s={s} />}
            completions={() => COMMANDS}
            prompt="spring-integration (a simulator)"
            welcome={[
                { kind: "info", text: "Wire channels and endpoints with short commands, then send messages through them. Every hop of a message is printed." },
                { kind: "info", text: "Type help for the commands, reset to restart the mission." },
            ]}
            help={() => [
                { kind: "out", text: `Commands: ${COMMANDS.join(", ")}` },
                { kind: "info", text: 'Quote values with spaces: send orders "two words". Headers go after the payload: send orders pizza priority=high.' },
            ]}
            extraTab={{
                label: "📖 Cheat sheet",
                content: (
                    <>
                        {CHEAT.map((g) => (
                            <section key={g.name} className="card-pop p-3">
                                <h3 className="font-bold">{g.name}</h3>
                                <table className="mt-1 w-full text-left text-sm">
                                    <tbody>
                                        {g.rows.map(([c, what]) => (
                                            <tr key={c} className="border-t border-border align-top">
                                                <td className="py-1 pr-2 font-mono font-semibold">{c}</td>
                                                <td className="py-1 text-muted-foreground">{what}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </section>
                        ))}
                    </>
                ),
            }}
            terminalLab="spring"
            doneHeading="You're a Spring Integration Master!"
        />
    );
}
