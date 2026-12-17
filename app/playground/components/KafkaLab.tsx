"use client";

import Link from "next/link";
import { COMMANDS, Kafka } from "../kafka-lab/engine";
import { CHEAT, WORLDS, missions, rankFor, worldStart } from "../kafka-lab/missions";
import CommandCourse from "./CommandCourse";
import { KafkaView } from "./kafka/View";

export default function KafkaLab() {
    return (
        <CommandCourse<Kafka>
            icon="📨"
            title="Kafka Lab"
            saveKey="kafka-lab-progress-v1"
            worlds={WORLDS}
            missions={missions}
            worldStart={worldStart}
            rankFor={rankFor}
            create={(i) => new Kafka(missions[i].setup)}
            sandbox={{ create: () => new Kafka(), welcome: [{ kind: "info", text: "Sandbox: an empty cluster with 3 brokers. Try: create-topic orders 3, then produce orders hello key=ann." }], quick: ["create-topic orders 3", "produce orders hello key=ann", "join g1 c1 orders", "poll g1 c1", "commit g1 c1", "lag g1", "kill-broker 1"] }}
            view={(k) => <KafkaView k={k} />}
            completions={() => COMMANDS}
            prompt="kafka (a simulator)"
            welcome={[
                { kind: "info", text: "A small Kafka cluster with 3 brokers. Type a command and press Enter. Keys are mapped to partitions with Kafka's real hash (murmur2)." },
                { kind: "info", text: "Type help for the commands, reset to restart the mission." },
            ]}
            help={() => [
                { kind: "out", text: `Commands: ${COMMANDS.join(", ")}` },
                { kind: "info", text: 'Put messages with spaces in quotes: produce orders "order 1" key=ann. Options: key=, partition=, acks=all|1|0.' },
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
                <Link href="/playground/redis-lab" className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    🧰 Redis Lab
                </Link>
            }
            terminalLab="kafka"
            doneHeading="You're a Kafka Master!"
        />
    );
}
