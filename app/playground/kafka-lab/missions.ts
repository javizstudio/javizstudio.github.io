// Missions for Kafka Lab. Each one sets up a small cluster, asks for a goal, and checks the state afterwards.
// `solve` is a list of commands that reaches the goal (used by the tests).

import type { CmdMission } from "../components/CommandCourse";
import { Kafka, prepare } from "./engine";

export const WORLDS = [
    { icon: "📬", title: "Topics & messages", summary: "A topic is a log. Create one, write messages, read them, and see offsets." },
    { icon: "🔑", title: "Keys & ordering", summary: "How a message picks its partition, and why order only holds inside one partition." },
    { icon: "👥", title: "Consumer groups", summary: "Share the work between consumers, and see what happens when one joins, idles or crashes." },
    { icon: "📍", title: "Offsets & delivery", summary: "Commit your place, handle duplicates after a crash, watch lag and replay old data." },
    { icon: "🖥", title: "Brokers & replication", summary: "Copies on several brokers, a new leader after a failure, and what acks really promise." },
    { icon: "🧹", title: "Retention", summary: "Logs do not grow forever: old messages are deleted, but offsets keep counting." },
] as const;

export const RANKS = [
    { from: 0, icon: "🐣", title: "Newbie" },
    { from: 4, icon: "📨", title: "Producer" },
    { from: 9, icon: "👂", title: "Consumer" },
    { from: 14, icon: "🏗", title: "Stream Architect" },
    { from: 19, icon: "🧙", title: "Kafka Wizard" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Kafka Master" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export type Mission = CmdMission<Kafka> & { setup: (k: Kafka) => void };

/** Make a topic and fill it with n messages (no key, so they spread round-robin) */
const filled = (topic: string, partitions: number, n: number, replication = 1) => (k: Kafka) => {
    prepare(k, `create-topic ${topic} ${partitions} ${replication}`);
    for (let i = 1; i <= n; i++) prepare(k, `produce ${topic} m${i}`);
};
const lastProduce = (k: Kafka) => k.last("produce");
const values = (k: Kafka, topic: string, key: string) => k.allMessages(topic).filter((m) => m.key === key);

const basics: Mission[] = [
    // ---------- World 1: Topics & messages ----------
    {
        id: "create-topic",
        world: 0,
        icon: "📬",
        title: "Make a topic",
        story: "Kafka keeps messages in TOPICS. A topic is like a folder that only grows at the end: a log. A topic is split into PARTITIONS so many machines can share the work. More partitions means more things can be read at the same time.",
        goal: "Create a topic called orders with 3 partitions, then look at it with describe.",
        hint: "create-topic orders 3",
        learned: "create-topic name partitions [replication]. Each partition is its own log. Partitions are how Kafka scales.",
        quiz: { question: "Why is a topic split into partitions?", options: ["So the work can be spread over many machines and readers", "To keep the messages secret", "To make messages shorter"], answer: 0 },
        setup: () => {},
        check: (k) => k.topic("orders")?.partitions.length === 3 && k.count("describe") >= 1,
        solve: ["create-topic orders 3", "describe orders"],
        quick: ["create-topic orders 3", "describe orders", "topics"],
    },
    {
        id: "produce-read",
        world: 0,
        icon: "✉️",
        title: "Write and read",
        story: "A PRODUCER writes messages to a topic. Each message is added at the end of a partition and gets a number called its OFFSET: 0, 1, 2... The offset is its place in that partition's log.",
        goal: "Write 3 messages to the topic orders, then read the topic.",
        hint: 'produce orders "first order"',
        learned: "produce topic \"message\" appends to the log and tells you the partition and offset. Reading does not remove anything.",
        quiz: { question: "What is an offset?", options: ["The position of a message inside a partition", "The size of a message", "The time a message was written"], answer: 0 },
        setup: (k) => prepare(k, "create-topic orders 1"),
        check: (k) => k.allMessages("orders").length >= 3 && k.count("read") >= 1,
        solve: ['produce orders "order 1"', 'produce orders "order 2"', 'produce orders "order 3"', "read orders"],
        quick: ['produce orders "order 1"', "read orders", "describe orders"],
    },
    {
        id: "next-offset",
        world: 0,
        icon: "🔢",
        title: "The next offset",
        story: "The topic orders already holds three messages (offsets 0, 1 and 2). Offsets never get reused, and a new message always goes to the end.",
        goal: "Write one more message to orders. It should get offset 3.",
        hint: 'produce orders "another"',
        learned: "Each new message gets the next offset. Offsets only go up. They are per partition, so partition 0 and partition 1 each have their own offset 0.",
        quiz: { question: "Do two partitions of one topic share offsets?", options: ["No, each partition counts from 0 on its own", "Yes, one counter for the topic", "Only when they have keys"], answer: 0 },
        setup: filled("orders", 1, 3),
        check: (k) => lastProduce(k)?.ok === true && lastProduce(k)?.offset === 3,
        solve: ['produce orders "another"'],
        quick: ['produce orders "another"', "read orders"],
    },

    // ---------- World 2: Keys & ordering ----------
    {
        id: "keys",
        world: 1,
        icon: "🔑",
        title: "Keys choose the partition",
        story: "A message can have a KEY, for example a user id. Kafka hashes the key (with an algorithm called murmur2) and uses the result to pick the partition. The same key always gives the same partition.",
        goal: "In the topic clicks (3 partitions) write two messages with key=alice and two messages with key=carol. Then read the topic.",
        hint: "produce clicks home key=alice",
        learned: "produce topic msg key=K. partition = hash(key) mod partitions. Same key, same partition, every time.",
        quiz: { question: "Two messages have the same key. Where do they go?", options: ["The same partition", "Different partitions, to balance load", "Any partition"], answer: 0 },
        setup: (k) => prepare(k, "create-topic clicks 3"),
        check: (k) => values(k, "clicks", "alice").length >= 2 && values(k, "clicks", "carol").length >= 2 && k.count("read") >= 1,
        solve: ["produce clicks home key=alice", "produce clicks cart key=alice", "produce clicks home key=carol", "produce clicks cart key=carol", "read clicks"],
        quick: ["produce clicks home key=alice", "produce clicks home key=carol", "read clicks"],
    },
    {
        id: "round-robin",
        world: 1,
        icon: "🎡",
        title: "No key, take turns",
        story: "Without a key, the producer has no reason to prefer a partition, so it spreads the messages evenly by taking turns. That balances the load, but related messages end up in different places.",
        goal: "Write 6 messages to the topic logs (3 partitions) without a key. Each partition should end up with 2.",
        hint: "produce logs line1",
        learned: "No key: round-robin over the partitions, which gives an even spread. Use a key when messages must stay together.",
        quiz: { question: "What is the downside of sending without a key?", options: ["Related messages can land on different partitions", "The messages are lost", "The topic fills faster"], answer: 0 },
        setup: (k) => prepare(k, "create-topic logs 3"),
        check: (k) => (k.topic("logs")?.partitions.every((p) => p.log.length === 2 && p.log.every((m) => m.key === null)) ?? false),
        solve: Array.from({ length: 6 }, (_, i) => `produce logs line${i + 1}`),
        quick: ["produce logs line", "describe logs", "read logs"],
    },
    {
        id: "ordering",
        world: 1,
        icon: "📑",
        title: "Order only inside a partition",
        story: "Kafka promises order only INSIDE one partition. Across partitions there is no order. So if events of one order must be processed in order (created, then paid, then shipped), give them the same key, and they will share a partition.",
        goal: "Write the events created, paid and shipped, in that order, all with key=order42 to the topic orders (3 partitions). Then read the topic.",
        hint: "produce orders created key=order42",
        learned: "Same key means same partition, and one partition is read in order. That is how you keep the events of one thing in order.",
        quiz: { question: "How do you keep the events of one order in order?", options: ["Give them all the same key", "Use more partitions", "Give them different keys"], answer: 0 },
        setup: (k) => prepare(k, "create-topic orders 3"),
        check: (k) => {
            const v = values(k, "orders", "order42");
            return v.length === 3 && v.map((m) => m.value).join() === "created,paid,shipped" && new Set(v.map((m) => m.partition)).size === 1 && k.count("read") >= 1;
        },
        solve: ["produce orders created key=order42", "produce orders paid key=order42", "produce orders shipped key=order42", "read orders"],
        quick: ["produce orders created key=order42", "read orders"],
    },
    {
        id: "pick-partition",
        world: 1,
        icon: "🎯",
        title: "Choose the partition yourself",
        story: "You can skip the hashing and name the partition: partition=2. This is rare, but useful to send special traffic to a partition that one dedicated consumer reads.",
        goal: "In the topic events (3 partitions) write the message vip to partition 2 directly.",
        hint: "produce events vip partition=2",
        learned: "partition=N overrides both the key hash and round-robin.",
        quiz: { question: "What does partition=2 do?", options: ["Sends the message to partition 2, ignoring the hash", "Makes 2 copies of the message", "Waits for 2 confirmations"], answer: 0 },
        setup: (k) => prepare(k, "create-topic events 3"),
        check: (k) => (k.topic("events")?.partitions[2].log.some((m) => m.value === "vip") ?? false),
        solve: ["produce events vip partition=2"],
        quick: ["produce events vip partition=2", "describe events"],
    },

    // ---------- World 3: Consumer groups ----------
    {
        id: "first-consumer",
        world: 2,
        icon: "👂",
        title: "Your first consumer",
        story: "A CONSUMER reads messages. Consumers belong to a GROUP. The topic orders has 6 messages on 3 partitions. When c1 joins the group g1, it is the only member, so it gets all 3 partitions.",
        goal: "Join the group g1 as member c1 for the topic orders, then poll all 6 messages: poll g1 c1 6.",
        hint: "join g1 c1 orders",
        learned: "join group member topic. poll group member [max] fetches messages from the partitions this member owns.",
        quiz: { question: "A group has one consumer and the topic has 3 partitions. Who reads them?", options: ["That one consumer, all 3", "Nobody until more join", "Only partition 0"], answer: 0 },
        setup: filled("orders", 3, 6),
        check: (k) => {
            const g = k.group("g1");
            return !!g && Object.keys(g.delivered).length === 6;
        },
        solve: ["join g1 c1 orders", "poll g1 c1 6"],
        quick: ["join g1 c1 orders", "poll g1 c1 6", "lag g1"],
    },
    {
        id: "share-work",
        world: 2,
        icon: "🤝",
        title: "Share the work",
        story: "The group g1 has one consumer, c1, which reads all 3 partitions of orders. When a second consumer joins the same group, Kafka REBALANCES: it divides the partitions between them, so each message is handled by only one of them.",
        goal: "Add a second member c2 to the group g1 and see how the partitions are divided.",
        hint: "join g1 c2 orders",
        learned: "Consumers in one group split the partitions: each partition goes to exactly one member. That is how you scale reading.",
        quiz: { question: "Two consumers are in the same group. A message is in partition 0. Who gets it?", options: ["Only the one that owns partition 0", "Both of them", "Whoever asks first"], answer: 0 },
        setup: (k) => {
            filled("orders", 3, 6)(k);
            prepare(k, "join g1 c1 orders");
        },
        check: (k) => {
            const g = k.group("g1");
            return !!g && g.members.length === 2 && g.members.every((m) => m.parts.length >= 1);
        },
        solve: ["join g1 c2 orders"],
        quick: ["join g1 c2 orders", "describe orders"],
    },
    {
        id: "idle",
        world: 2,
        icon: "😴",
        title: "More consumers than partitions",
        story: "The topic orders has only 2 partitions and the group g1 already has 2 consumers. A partition is read by ONE member of a group at a time, so a third consumer would have nothing to read.",
        goal: "Add a third member c3 to g1 and confirm that it is idle.",
        hint: "join g1 c3 orders",
        learned: "The most useful consumers in a group equals the number of partitions. More than that sit idle (though they are a handy spare if one crashes).",
        quiz: { question: "A topic has 2 partitions. What is the most consumers of one group that can work at once?", options: ["2", "3", "As many as you start"], answer: 0 },
        setup: (k) => {
            filled("orders", 2, 4)(k);
            prepare(k, "join g1 c1 orders", "join g1 c2 orders");
        },
        check: (k) => {
            const m = k.group("g1")?.members.find((x) => x.id === "c3");
            return !!m && m.parts.length === 0;
        },
        solve: ["join g1 c3 orders"],
        quick: ["join g1 c3 orders", "poll g1 c3"],
    },
    {
        id: "failover",
        world: 2,
        icon: "💥",
        title: "A consumer crashes",
        story: "In g1, consumer c1 reads two partitions and c2 reads one. Servers crash. When a consumer disappears, the group rebalances and the others take over its partitions, so reading goes on.",
        goal: "Crash the consumer c1 (type: crash g1 c1). Then c2 should own all 3 partitions.",
        hint: "crash g1 c1",
        learned: "A group survives crashes: the partitions of a lost member are handed to the rest. That is high availability for readers.",
        quiz: { question: "A consumer in a group crashes. What happens to its partitions?", options: ["The remaining members take them over", "They stay unread until it restarts", "They are deleted"], answer: 0 },
        setup: (k) => {
            filled("orders", 3, 6)(k);
            prepare(k, "join g1 c1 orders", "join g1 c2 orders");
        },
        check: (k) => {
            const g = k.group("g1");
            return !!g && k.count("crash") >= 1 && g.members.length === 1 && g.members[0].id === "c2" && g.members[0].parts.length === 3;
        },
        solve: ["crash g1 c1"],
        quick: ["crash g1 c1", "leave g1 c1"],
    },

    // ---------- World 4: Offsets & delivery ----------
    {
        id: "commit",
        world: 3,
        icon: "💾",
        title: "Save your place",
        story: "Reading a message does not save your place. A consumer must COMMIT its offset to tell Kafka: I have finished up to here. After a restart, the group continues from the committed offset.",
        goal: "c1 is in group g1 on the topic orders (5 messages). Poll 3 messages, commit, then check the lag.",
        hint: "poll g1 c1 3",
        learned: "poll reads, commit saves. The committed offset is the next message to read after a restart. lag shows how far behind you are.",
        quiz: { question: "You poll 3 messages but do not commit, then restart. Where do you resume?", options: ["From the last committed offset", "After message 3", "At the end"], answer: 0 },
        setup: (k) => {
            filled("orders", 1, 5)(k);
            prepare(k, "join g1 c1 orders");
        },
        check: (k) => k.group("g1")?.committed[0] === 3 && k.count("lag") >= 1,
        solve: ["poll g1 c1 3", "commit g1 c1", "lag g1"],
        quick: ["poll g1 c1 3", "commit g1 c1", "lag g1"],
    },
    {
        id: "duplicates",
        world: 3,
        icon: "♊",
        title: "Crash before commit",
        story: "c1 reads 3 messages and then crashes BEFORE it commits. Its replacement starts from the last committed offset, which is the start, so the same 3 messages are delivered AGAIN. This is called at-least-once delivery. It never loses a message, but it can repeat one, so your code should cope with duplicates.",
        goal: "Poll 3 messages with c1 (no commit), crash c1, let c2 join g1, and poll with c2. You will see a duplicate.",
        hint: "poll g1 c1 3",
        learned: "Commit after you finish processing: at-least-once (duplicates possible). Commit before processing: at-most-once (loss possible). Kafka can also do exactly-once with transactions.",
        quiz: { question: "A consumer crashes after reading but before committing. What happens next?", options: ["The messages are delivered again", "The messages are lost", "Kafka commits for it"], answer: 0 },
        setup: (k) => {
            filled("orders", 1, 5)(k);
            prepare(k, "join g1 c1 orders");
        },
        check: (k) => Object.values(k.group("g1")?.delivered ?? {}).some((n) => n > 1),
        solve: ["poll g1 c1 3", "crash g1 c1", "join g1 c2 orders", "poll g1 c2 3"],
        quick: ["poll g1 c1 3", "crash g1 c1", "join g1 c2 orders", "poll g1 c2 3"],
    },
    {
        id: "lag",
        world: 3,
        icon: "📈",
        title: "Watch the lag",
        story: "The group g1 has read and committed everything in orders. Now the producers keep going. LAG is how many messages are waiting to be read: the end of the log minus the committed offset. Growing lag is the number to watch: it means consumers cannot keep up.",
        goal: "Write 4 more messages to orders, then run lag g1. The lag should be 4.",
        hint: "produce orders more",
        learned: "lag = log end offset - committed offset. Monitor it. Fix growing lag by adding consumers (up to the partition count) or making processing faster.",
        quiz: { question: "The lag of a group keeps growing. What does it mean?", options: ["Consumers are slower than producers", "Producers are broken", "Kafka is deleting data"], answer: 0 },
        setup: (k) => {
            filled("orders", 1, 2)(k);
            prepare(k, "join g1 c1 orders", "poll g1 c1 2", "commit g1 c1");
        },
        check: (k) => {
            const p = k.topic("orders")?.partitions[0];
            const g = k.group("g1");
            return !!p && !!g && k.lagOf(g, p) === 4 && k.count("lag") >= 1;
        },
        solve: ["produce orders a", "produce orders b", "produce orders c", "produce orders d", "lag g1"],
        quick: ["produce orders more", "lag g1", "poll g1 c1 4"],
    },
    {
        id: "replay",
        world: 3,
        icon: "⏪",
        title: "Replay history",
        story: "Unlike a queue, Kafka does not remove messages when they are read. So a group can go back and read old data again: after a bug fix, or to build a new report. You do that by resetting the group's offsets.",
        goal: "g1 has read and committed all 5 messages of orders. Reset g1 to earliest and poll all 5 again.",
        hint: "reset-offsets g1 earliest",
        learned: "reset-offsets group earliest replays the whole log; reset-offsets group latest skips to new messages only. This is a big reason to use Kafka as a log.",
        quiz: { question: "Why can Kafka replay old messages?", options: ["Reading does not delete them", "It keeps a second copy elsewhere", "Producers send them twice"], answer: 0 },
        setup: (k) => {
            filled("orders", 1, 5)(k);
            prepare(k, "join g1 c1 orders", "poll g1 c1 5", "commit g1 c1");
        },
        check: (k) => k.count("reset-offsets") >= 1 && (k.group("g1")?.delivered["0:0"] ?? 0) >= 2 && (k.group("g1")?.delivered["0:4"] ?? 0) >= 2,
        solve: ["reset-offsets g1 earliest", "poll g1 c1 5"],
        quick: ["reset-offsets g1 earliest", "reset-offsets g1 latest", "poll g1 c1 5"],
    },

    // ---------- World 5: Brokers & replication ----------
    {
        id: "replicate",
        world: 4,
        icon: "🧬",
        title: "Keep copies",
        story: "A BROKER is one Kafka server. If a topic lived on one broker, its death would lose the data. REPLICATION keeps copies on several brokers: one is the LEADER (it takes the reads and writes), the others are FOLLOWERS that copy it. You have 3 brokers.",
        goal: "Create the topic payments with 1 partition and replication 3, then describe it.",
        hint: "create-topic payments 1 3",
        learned: "create-topic name partitions replication. ISR means in-sync replicas: the copies that are fully caught up.",
        quiz: { question: "Replication factor 3 means...", options: ["3 copies of each partition on 3 brokers", "3 partitions", "3 consumers"], answer: 0 },
        setup: () => {},
        check: (k) => k.topic("payments")?.replication === 3 && k.topic("payments")?.partitions.length === 1 && k.count("describe") >= 1,
        solve: ["create-topic payments 1 3", "describe payments"],
        quick: ["create-topic payments 1 3", "describe payments", "brokers"],
    },
    {
        id: "new-leader",
        world: 4,
        icon: "👑",
        title: "A new leader",
        story: "The topic payments (replication 3) has its partition 0 led by broker 1. Servers fail. When the leader dies, Kafka promotes a follower that has a complete copy, and clients carry on.",
        goal: "Kill broker 1 and check which broker leads payments-0 now.",
        hint: "kill-broker 1",
        learned: "Followers in the ISR can become leader, so one broker failure loses no data and (almost) no time.",
        quiz: { question: "The leader broker of a partition dies. What then?", options: ["An in-sync follower becomes the leader", "The partition is lost", "Producers must be restarted"], answer: 0 },
        setup: (k) => {
            filled("payments", 1, 2, 3)(k);
        },
        check: (k) => {
            const p = k.topic("payments")?.partitions[0];
            return k.brokers[0].up === false && !!p && p.leader !== null && p.leader !== 1 && k.count("describe") + k.count("brokers") >= 1;
        },
        solve: ["kill-broker 1", "describe payments"],
        quick: ["kill-broker 1", "describe payments", "brokers", "start-broker 1"],
    },
    {
        id: "acks-all",
        world: 4,
        icon: "🛡",
        title: "acks=all protects data",
        story: "acks tells the producer when a write counts as done. acks=all waits until the in-sync copies have it. The setting min.insync.replicas (here 2) is the least number of copies that must be in sync. If fewer are, Kafka REFUSES the write instead of risking data.",
        goal: "Kill brokers 2 and 3, then try to write a message to payments with acks=all. It should be refused.",
        hint: "kill-broker 2",
        learned: "acks=all with min.insync.replicas=2 means a confirmed message exists on at least 2 brokers. A refusal is better than silent loss.",
        quiz: { question: "With acks=all and too few in-sync copies, what happens to a write?", options: ["It is refused with an error", "It is saved on one broker", "It is lost silently"], answer: 0 },
        setup: (k) => prepare(k, "create-topic payments 1 3"),
        check: (k) => {
            const h = lastProduce(k);
            return !k.brokers[1].up && !k.brokers[2].up && !!h && h.ok === false;
        },
        solve: ["kill-broker 2", "kill-broker 3", "produce payments pay1 acks=all"],
        quick: ["kill-broker 2", "kill-broker 3", "produce payments pay1 acks=all", "start-broker 2"],
    },
    {
        id: "acks-0",
        world: 4,
        icon: "🔥",
        title: "acks=0 can lose data silently",
        story: "acks=0 means: fire and forget. The producer does not wait for any answer. It is the fastest setting, but if the partition has no leader, the message vanishes and you are never told.",
        goal: "Kill all three brokers (1, 2, 3), then write a message to payments with acks=0. Watch it be lost with no error.",
        hint: "kill-broker 1",
        learned: "acks=0: fastest, may lose data. acks=1: leader only, may lose data if the leader dies. acks=all: slowest, safest. Pick by how much the data matters.",
        quiz: { question: "Which setting can lose a message without any error?", options: ["acks=0", "acks=all", "None of them"], answer: 0 },
        setup: (k) => prepare(k, "create-topic payments 1 3"),
        check: (k) => {
            const h = lastProduce(k);
            return k.brokers.every((b) => !b.up) && !!h && h.ok && h.args.includes("acks=0") && h.offset === undefined;
        },
        solve: ["kill-broker 1", "kill-broker 2", "kill-broker 3", "produce payments pay1 acks=0"],
        quick: ["kill-broker 1", "kill-broker 2", "kill-broker 3", "produce payments pay1 acks=0", "produce payments pay2 acks=all"],
    },

    // ---------- World 6: Retention ----------
    {
        id: "retention",
        world: 5,
        icon: "🧹",
        title: "Keep only the newest",
        story: "A log cannot grow forever. Kafka deletes old messages by RETENTION: after some time or some size. Here we keep it simple: keep the newest N messages of each partition.",
        goal: "The topic orders has 10 messages in one partition. Keep only the newest 3 with: retention orders 3.",
        hint: "retention orders 3",
        learned: "Old messages are deleted from the front of the log. A consumer that is too slow may find its data gone, so size retention to your slowest consumer.",
        quiz: { question: "Why does Kafka delete old messages?", options: ["A log cannot grow forever", "Because they have been read", "Because they have a key"], answer: 0 },
        setup: filled("orders", 1, 10),
        check: (k) => {
            const p = k.topic("orders")?.partitions[0];
            return !!p && p.log.length === 3 && p.start === 7;
        },
        solve: ["retention orders 3"],
        quick: ["retention orders 3", "read orders", "describe orders"],
    },
    {
        id: "offsets-keep-counting",
        world: 5,
        icon: "🔭",
        title: "Offsets keep counting",
        story: "After retention, orders holds only offsets 7, 8 and 9. The old messages are gone, but the numbering does NOT start over: an offset is never reused, so a committed offset still means the same message.",
        goal: "Write a new message to orders. Its offset should be 10.",
        hint: "produce orders new",
        learned: "Offsets are permanent labels. The oldest kept offset moves forward as old messages are deleted.",
        quiz: { question: "10 messages were written and 7 were deleted. The next offset is...", options: ["10", "3", "0"], answer: 0 },
        setup: (k) => {
            filled("orders", 1, 10)(k);
            prepare(k, "retention orders 3");
        },
        check: (k) => lastProduce(k)?.ok === true && lastProduce(k)?.offset === 10,
        solve: ["produce orders new"],
        quick: ["produce orders new", "read orders"],
    },
];

// In the source the right answer is always the first option. Rotate the options so it moves around.
export const missions: Mission[] = basics.map((m, i) => {
    const n = m.quiz.options.length;
    const k = i % n;
    const options = m.quiz.options.map((_, j) => m.quiz.options[(j - k + n) % n]);
    return { ...m, quiz: { ...m.quiz, options, answer: (m.quiz.answer + k) % n } };
});

export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);

/** The commands, for the cheat sheet */
export const CHEAT: { name: string; rows: [command: string, what: string][] }[] = [
    { name: "Topics", rows: [["create-topic name partitions [replication]", "make a topic"], ["topics · describe name", "list · details"], ["retention name N", "keep newest N per partition"]] },
    { name: "Producing", rows: [["produce topic msg [key=K] [partition=N] [acks=all|1|0]", "write a message"], ["read topic [partition]", "look at the log"]] },
    { name: "Consuming", rows: [["join group member topic", "join a group (rebalances)"], ["poll group member [max]", "fetch messages"], ["commit group member", "save the position"], ["leave · crash group member", "clean exit · sudden failure"], ["lag group", "messages not yet committed"], ["reset-offsets group earliest|latest", "move the offsets"]] },
    { name: "Brokers", rows: [["brokers", "which are up, who leads what"], ["kill-broker N · start-broker N", "fail and recover a broker"]] },
    { name: "This lab only", rows: [["help · reset · clear", "commands, restart, clean screen"]] },
];
