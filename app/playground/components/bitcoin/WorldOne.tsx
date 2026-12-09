"use client";

import { useState } from "react";
import { nodeViews } from "../../bitcoin-lab/consensus";
import { ORDER_NODES, ORDER_SEED } from "../../bitcoin-lab/scenes";
import { sfx } from "../../bitcoin-lab/sound";
import { Box, Btn, Note, Slider, type LabProps } from "./ui";

/** Mission 1: a coin that is just a file can be copied. */
export function CopyLab({ onAnswer }: LabProps) {
    const [sent, setSent] = useState({ bob: false, carol: false });
    const send = (who: "bob" | "carol") => {
        const next = { ...sent, [who]: true };
        setSent(next);
        sfx.click();
        onAnswer(next);
    };
    return (
        <div className="space-y-3">
            <Box title="Alice's wallet">
                <p className="text-sm">
                    👩 Alice has one coin: <code className="rounded bg-muted px-1">coin-7f3a.file</code> 🪙
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                    <Btn onClick={() => send("bob")} tone="go">
                        📤 Send to Bob
                    </Btn>
                    <Btn onClick={() => send("carol")} tone="go">
                        📤 Send to Carol
                    </Btn>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">Sending a file does not remove it from Alice&apos;s computer.</p>
            </Box>
            <div className="grid gap-3 sm:grid-cols-2">
                {(["bob", "carol"] as const).map((w) => (
                    <Box key={w} title={`${w === "bob" ? "👨 Bob's" : "🧑 Carol's"} shop`}>
                        {sent[w] ? <p className="text-sm font-semibold text-[#15803d]">✅ Got coin-7f3a.file. It looks real. Goods handed over.</p> : <p className="text-sm text-muted-foreground">Waiting for a payment…</p>}
                    </Box>
                ))}
            </div>
            {sent.bob && sent.carol && <Note tone="bad">Both shops accepted the same coin. Neither can see the other. That is a double spend. Alice paid once and got two lots of goods.</Note>}
        </div>
    );
}

/** Mission 2: nodes need one agreed order. */
export function OrderLab({ onAnswer }: LabProps) {
    const [method, setMethod] = useState<"none" | "leader">("none");
    const views = nodeViews(ORDER_SEED, ORDER_NODES, method);
    const agree = views.every((v) => v === views[0]);
    const pick = (m: "none" | "leader") => {
        setMethod(m);
        sfx.click();
        onAnswer({ method: m });
    };
    return (
        <div className="space-y-3">
            <Box title="Two payments leave Alice at the same moment">
                <p className="text-sm">
                    <b>P1</b>: Alice pays Bob her only coin. <b>P2</b>: Alice pays Carol the same coin. Each of 5 nodes hears one of them first and accepts that one.
                </p>
            </Box>
            <div className="flex flex-wrap gap-2">
                <Btn onClick={() => pick("none")} tone={method === "none" ? "go" : "plain"}>
                    No rule
                </Btn>
                <Btn onClick={() => pick("leader")} tone={method === "leader" ? "go" : "plain"}>
                    👑 Everyone follows node 1 (a leader)
                </Btn>
            </div>
            <div className="grid grid-cols-5 gap-2">
                {views.map((v, i) => (
                    <div key={i} className={`rounded-xl border-2 p-2 text-center text-sm ${v === "P1" ? "border-[#38bdf8] bg-[#38bdf8]/15" : "border-[#f97316] bg-[#f97316]/15"}`}>
                        <p aria-hidden="true">{method === "leader" && i === 0 ? "👑" : "🖥"}</p>
                        <p className="font-semibold">Node {i + 1}</p>
                        <p className="text-xs">{v === "P1" ? "Bob got paid" : "Carol got paid"}</p>
                    </div>
                ))}
            </div>
            {agree ? <Note tone="good">All nodes agree. But now everyone must trust the leader. Bitcoin picks the leader by a contest (mining) so nobody is in charge forever.</Note> : <Note tone="bad">The nodes disagree about who owns the coin. Without one agreed order there is no shared ledger.</Note>}
        </div>
    );
}

/** Mission 3: the Byzantine generals. */
export function ByzLab({ mission, onAnswer }: LabProps) {
    const [n, setN] = useState(Number(mission.start.n));
    const [f, setF] = useState(Number(mission.start.f));
    const set = (nn: number, ff: number) => {
        setN(nn);
        setF(ff);
        onAnswer({ n: nn, f: ff });
    };
    const loyal = n - f;
    const safe = f >= 0 && n >= 3 * f + 1;
    return (
        <div className="space-y-3">
            <Slider label="Generals in total (n)" value={n} min={3} max={13} onChange={(v) => set(v, Math.min(f, v))} />
            <Slider label="Traitors (f)" value={f} min={0} max={5} onChange={(v) => set(n, Math.min(v, n))} />
            <div className="flex flex-wrap justify-center gap-2 rounded-2xl border-2 border-border bg-background p-3" aria-label={`${loyal} loyal generals and ${f} traitors`}>
                {Array.from({ length: n }, (_, i) => (
                    <span key={i} className={`flex h-10 w-10 items-center justify-center rounded-full text-xl ${i < f ? "bg-coral/40" : "bg-mint/40"}`} title={i < f ? "traitor" : "loyal"}>
                        {i < f ? "😈" : "🛡"}
                    </span>
                ))}
            </div>
            <p className="font-mono text-sm">
                n = {n}, f = {f}, need n ≥ 3f + 1 = {3 * f + 1}
            </p>
            {safe ? <Note tone="good">Enough loyal generals. With careful message passing they can always agree.</Note> : <Note tone="bad">Too many traitors for this army. They can make loyal generals disagree. (The proof is in the 1982 paper by Lamport, Shostak and Pease.)</Note>}
            <p className="text-xs text-muted-foreground">Simplified: this shows the famous rule, not the full message-passing algorithm.</p>
        </div>
    );
}
