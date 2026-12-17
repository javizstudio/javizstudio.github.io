"use client";

import { useState } from "react";
import { BlockTree, catchUpProbability, catchUpProbabilityExact, confirmationsNeeded, simulateCatchUp, toyWork, validateBlock } from "../../bitcoin-lab/consensus";
import { ATTACK_SHARE_PERCENT, ATTACK_TARGET, VALIDATION_BITS, WORK_CHAINS, validationBlocks } from "../../bitcoin-lab/scenes";
import { sfx } from "../../bitcoin-lab/sound";
import { buildForkTree } from "../../bitcoin-lab/missions";
import { Box, Btn, Note, Slider, short, type LabProps } from "./ui";

const fmt = (n: number) => n.toLocaleString("en-US");

/** Mission 26: the chain with the most work. */
export function WorkLab({ onAnswer }: LabProps) {
    const [pick, setPick] = useState("");
    const [totals, setTotals] = useState(false);
    const maxWork = Math.max(...WORK_CHAINS.map((c) => c.blocks * toyWork(c.bits)));
    const W = 330;
    return (
        <div className="space-y-3">
            <p className="text-sm">The width of each block shows how much work it took (how many hashes, on average).</p>
            {WORK_CHAINS.map((c) => (
                <Box key={c.id} title={`${c.label}: ${c.blocks} blocks, each at ${c.bits} zero bits`}>
                    <svg viewBox={`0 0 ${W} 40`} className="w-full" role="img" aria-label={`${c.label}: ${c.blocks} blocks`}>
                        {Array.from({ length: c.blocks }, (_, i) => {
                            const w = (toyWork(c.bits) / maxWork) * (W - 6) * 0.98;
                            const x = 2 + Array.from({ length: i }).reduce<number>((s) => s + w + 2, 0);
                            return <rect key={i} x={x} y={4} width={Math.max(w, 3)} height={30} rx={4} fill={c.id === "X" ? "#38bdf8" : "#f97316"} />;
                        })}
                    </svg>
                    {totals && <p className="text-sm font-semibold">Total work: about {fmt(c.blocks * toyWork(c.bits))} hashes</p>}
                </Box>
            ))}
            <div className="flex flex-wrap gap-2">
                {WORK_CHAINS.map((c) => (
                    <Btn
                        key={c.id}
                        tone={pick === c.id ? "go" : "plain"}
                        onClick={() => {
                            setPick(c.id);
                            sfx.click();
                            onAnswer({ pick: c.id });
                        }}
                    >
                        Nodes follow {c.label}
                    </Btn>
                ))}
                <Btn onClick={() => setTotals(true)}>➕ Show total work</Btn>
            </div>
        </div>
    );
}

/** Mission 27: grow a fork by hand. */
export function ForkLab({ onAnswer }: LabProps) {
    const [blocks, setBlocks] = useState<string[]>([]);
    const [parent, setParent] = useState(0);
    const tree = buildForkTree(blocks) ?? new BlockTree();
    const main = new Set(tree.mainChain());
    const lanes = new Map<number, number>();
    const perHeight = new Map<number, number>();
    for (const b of tree.blocks) {
        const lane = perHeight.get(b.height) ?? 0;
        perHeight.set(b.height, lane + 1);
        lanes.set(b.id, lane);
    }
    const COLW = 66;
    const ROWH = 52;
    const maxH = Math.max(...tree.blocks.map((b) => b.height));
    const maxLane = Math.max(...[...lanes.values()]);
    const add = (miner: "A" | "B") => {
        const next = [...blocks, `${parent}:${miner}`];
        setBlocks(next);
        sfx.chime();
        onAnswer({ blocks: next });
    };
    const tip = tree.tip();
    return (
        <div className="space-y-3">
            <p className="text-sm">
                Both miners build on the selected block. Tap another block to build on that one instead. Selected: <b>{parent === 0 ? "genesis" : `block ${parent}`}</b>.
            </p>
            <div className="overflow-x-auto">
                <svg viewBox={`0 0 ${(maxH + 1) * COLW + 20} ${(maxLane + 1) * ROWH + 16}`} style={{ minWidth: 300 }} className="w-full rounded-2xl border-2 border-border bg-background" role="img" aria-label="Block tree">
                    {tree.blocks.map((b) => {
                        const x = 14 + b.height * COLW;
                        const y = 10 + (lanes.get(b.id) ?? 0) * ROWH;
                        const p = b.parent === null ? null : tree.blocks[b.parent];
                        const px = p ? 14 + p.height * COLW : 0;
                        const py = p ? 10 + (lanes.get(p.id) ?? 0) * ROWH : 0;
                        return (
                            <g key={b.id}>
                                {p && <line x1={px + 40} y1={py + 18} x2={x} y2={y + 18} stroke={main.has(b.id) ? "#16a34a" : "#94a3b8"} strokeWidth={2} strokeDasharray={main.has(b.id) ? undefined : "4 3"} />}
                                <g onClick={() => setParent(b.id)} style={{ cursor: "pointer" }} role="button" aria-label={`Select block ${b.id}`}>
                                    <rect x={x} y={y} width={40} height={36} rx={8} fill={main.has(b.id) ? "#bbf7d0" : "#e2e8f0"} stroke={parent === b.id ? "#f97316" : main.has(b.id) ? "#16a34a" : "#94a3b8"} strokeWidth={parent === b.id ? 3 : 2} />
                                    <text x={x + 20} y={y + 15} textAnchor="middle" fontSize={11} fontWeight={700} fill="#0f172a">
                                        {b.id === 0 ? "G" : b.miner}
                                    </text>
                                    <text x={x + 20} y={y + 29} textAnchor="middle" fontSize={9} fill="#475569">
                                        {b.id === 0 ? "start" : b.id === tip.id ? "tip" : main.has(b.id) ? "main" : "stale"}
                                    </text>
                                </g>
                            </g>
                        );
                    })}
                </svg>
            </div>
            <div className="flex flex-wrap gap-2">
                <Btn onClick={() => add("A")} tone="go">
                    ⛏ Miner A finds a block
                </Btn>
                <Btn onClick={() => add("B")} tone="go">
                    ⛏ Miner B finds a block
                </Btn>
                <Btn
                    onClick={() => {
                        setBlocks([]);
                        setParent(0);
                        onAnswer({ blocks: [] });
                    }}
                >
                    ↺ Start over
                </Btn>
            </div>
            <p className="text-sm">
                Main chain: {tree.mainChain().length - 1} blocks. Stale blocks: <b>{tree.stale().length}</b>. {tree.forkHeights().length > 0 && !tree.settled() ? "The fork is a tie. Nodes keep the block they saw first until one side gets ahead." : ""}
            </p>
            {tree.stale().length > 0 && tree.settled() && <Note tone="good">The fork is settled. The shorter side is stale. Its transactions go back to the mempool.</Note>}
            <p className="text-xs text-muted-foreground">Every block here has the same work, so most work means most blocks. Real nodes compare total work.</p>
        </div>
    );
}

/** Mission 28: confirmations and the whitepaper formula. */
export function AttackLab({ mission, onAnswer }: LabProps) {
    const [q, setQ] = useState(Number(mission.start.q ?? ATTACK_SHARE_PERCENT));
    const [z, setZ] = useState(Number(mission.start.z ?? 1));
    const [sim, setSim] = useState<{ p: number; trials: number } | null>(null);
    const [runs, setRuns] = useState(0);
    const set = (qq: number, zz: number) => {
        setQ(qq);
        setZ(zz);
        setSim(null);
        onAnswer({ q: qq, z: zz });
    };
    const p = catchUpProbability(q / 100, z);
    const exact = catchUpProbabilityExact(q / 100, z);
    const need = confirmationsNeeded(q / 100, ATTACK_TARGET);
    const pct = (x: number) => (x >= 0.01 ? `${(x * 100).toFixed(2)} %` : `${(x * 100).toFixed(4)} %`);
    return (
        <div className="space-y-3">
            <Slider label="Attacker's share of the hash power (q)" value={q} min={1} max={55} onChange={(v) => set(v, z)} show={`${q} %`} />
            <Slider label="Confirmations on the payment (z blocks the attacker must beat)" value={z} min={0} max={50} onChange={(v) => set(q, v)} />
            <div className="grid grid-cols-2 gap-2 text-sm">
                <Box title="Whitepaper formula (Poisson)">
                    <b className={p < ATTACK_TARGET ? "text-[#15803d]" : ""}>{pct(p)}</b>
                </Box>
                <Box title="Exact (negative binomial)">
                    <b>{pct(exact)}</b>
                </Box>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <Btn
                    onClick={() => {
                        const s = simulateCatchUp(q / 100, z, 20000, runs + 1);
                        setRuns(runs + 1);
                        setSim({ p: s, trials: 20000 });
                        sfx.click();
                    }}
                    tone="go"
                >
                    🎲 Simulate 20,000 races
                </Btn>
                {sim && (
                    <span className="text-sm">
                        Simulation: <b>{pct(sim.p)}</b> of the races were won by the attacker.
                    </span>
                )}
            </div>
            <Box title="Table for this q">
                <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs">
                    {[0, 1, 2, 3, 5, 6, 10, 15, 20, 24].map((zz) => (
                        <span key={zz} className={zz === z ? "font-bold text-primary" : ""}>
                            z={zz}: {pct(catchUpProbability(q / 100, zz))}
                        </span>
                    ))}
                </div>
            </Box>
            {need === null ? <Note tone="bad">With half or more of the hash power the attacker always catches up. No number of confirmations is safe against a lasting majority.</Note> : <p className="text-sm">The formula stays below 0.1% from z = {need} on.</p>}
            <p className="text-xs text-muted-foreground">Formula from section 11 of the whitepaper. It uses a Poisson approximation, so it is slightly different from the exact answer and from the simulation.</p>
        </div>
    );
}

/** Mission 29: be a node. */
export function ValidateLab({ onAnswer }: LabProps) {
    const { blocks, ledger, prev } = validationBlocks();
    const [rejected, setRejected] = useState<string[]>([]);
    const [checked, setChecked] = useState<Record<string, string[]>>({});
    const toggle = (id: string) => {
        const next = rejected.includes(id) ? rejected.filter((r) => r !== id) : [...rejected, id];
        setRejected(next);
        onAnswer({ rejected: next });
        sfx.click();
    };
    return (
        <div className="space-y-3">
            <p className="text-sm">
                You follow the chain tip <code className="rounded bg-muted px-1 font-mono text-xs">{short(prev, 6)}</code> at toy difficulty {VALIDATION_BITS} bits. Block reward at this height: 50 BTC.
            </p>
            {blocks.map((v) => {
                const b = v.block;
                const notes = checked[v.id];
                const isRejected = rejected.includes(v.id);
                return (
                    <div key={v.id} className={`rounded-2xl border-2 p-2 ${isRejected ? "border-coral bg-coral/10" : "border-border bg-background"}`}>
                        <div className="flex flex-wrap items-center gap-2">
                            <b>{v.label}</b>
                            <span className="font-mono text-[11px] text-muted-foreground">
                                prev {short(b.header.prev, 5)} · merkle {short(b.header.merkle, 5)} · nonce {b.header.nonce}
                            </span>
                        </div>
                        <ul className="my-1 list-inside list-disc text-xs">
                            {b.txs.map((t, i) => (
                                <li key={i}>
                                    {t.coinbaseHeight !== undefined ? `coinbase pays ${fmt(t.outs.reduce((s, o) => s + o.value, 0))} sat` : `payment: ${fmt(t.ins.length)} input, ${fmt(t.outs.reduce((s, o) => s + o.value, 0))} sat out`}
                                </li>
                            ))}
                        </ul>
                        <div className="flex flex-wrap gap-2">
                            <Btn
                                onClick={() => {
                                    const r = validateBlock(b, prev, ledger, VALIDATION_BITS);
                                    setChecked({ ...checked, [v.id]: r.ok ? ["All checks pass."] : r.details });
                                    if (!r.ok) sfx.thud();
                                    else sfx.chime();
                                }}
                            >
                                🔍 Run node checks
                            </Btn>
                            <Btn onClick={() => toggle(v.id)} tone={isRejected ? "warn" : "plain"}>
                                {isRejected ? "🚫 Rejected (tap to accept)" : "✅ Accepted (tap to reject)"}
                            </Btn>
                        </div>
                        {notes && (
                            <ul className="mt-1 text-xs">
                                {notes.map((n, i) => (
                                    <li key={i}>• {n}</li>
                                ))}
                            </ul>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
