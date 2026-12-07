"use client";

import Link from "next/link";
import { COMMANDS, Redis } from "../redis-lab/engine";
import { CHEAT, WORLDS, missions, rankFor, worldStart } from "../redis-lab/missions";
import CommandCourse from "./CommandCourse";
import { RedisView } from "./redis/View";

export default function RedisLab() {
    return (
        <CommandCourse<Redis>
            icon="🧰"
            title="Redis Lab"
            saveKey="redis-lab-progress-v1"
            worlds={WORLDS}
            missions={missions}
            worldStart={worldStart}
            rankFor={rankFor}
            create={(i) => new Redis(missions[i].setup)}
            sandbox={{ create: () => new Redis(), welcome: [{ kind: "info", text: "Sandbox: an empty Redis. Try SET greeting hello, then GET greeting. Type wait 10 to let time pass." }], quick: ["SET greeting hello", "INCR visits", "LPUSH jobs a", "HSET user:1 name Ada", "SADD tags redis", "ZADD scores 10 ann", "KEYS *"] }}
            view={(r) => <RedisView r={r} />}
            completions={() => COMMANDS}
            prompt="redis-cli (a simulator)"
            welcome={[
                { kind: "info", text: "A small Redis in your browser. Type a command and press Enter, just like redis-cli. Command names are not case sensitive." },
                { kind: "info", text: "Every reply shows what the command costs (its Big-O). Type help for the list, reset to restart the mission." },
            ]}
            help={() => [
                { kind: "out", text: `Commands: ${COMMANDS.join(", ")}` },
                { kind: "info", text: "Put values with spaces in quotes: SET greeting \"hello world\". wait N lets N seconds pass." },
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
            link={
                <Link href="/playground/kafka-lab" className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    📨 Kafka Lab
                </Link>
            }
            terminalLab="redis"
            doneHeading="You're a Redis Master!"
        />
    );
}
