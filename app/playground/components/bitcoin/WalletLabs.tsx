"use client";

import { useMemo, useState } from "react";
import { channelPay, feeRate, greedyBlock, openChannel, type Channel } from "../../bitcoin-lab/consensus";
import { SMUDGED_PAPER } from "../../bitcoin-lab/missions";
import { CHANNEL_MIN_PAYMENTS, CHANNEL_OPEN, FEE_BLOCK_LIMIT, FEE_POOL, SCAM_ITEMS, SEED_SMUDGED_SLOT, seedFirstAddress } from "../../bitcoin-lab/scenes";
import { sfx } from "../../bitcoin-lab/sound";
import { TOY_WORDS, childAddress, seedFromWords, wordsToEntropy } from "../../bitcoin-lab/wallet";
import { Box, Btn, Mono, Note, type LabProps } from "./ui";

const fmt = (n: number) => n.toLocaleString("en-US");

/** Mission 30: restore a wallet from seed words with one smudged word. */
export function SeedLab({ onAnswer }: LabProps) {
    const [words, setWords] = useState<string[]>(SMUDGED_PAPER);
    const complete = words.every((w) => w);
    const checked = useMemo(() => (complete ? wordsToEntropy(words) : null), [complete, words]);
    const address = useMemo(() => (checked?.ok ? childAddress(seedFromWords(words), 0) : null), [checked, words]);
    const target = seedFirstAddress();
    const set = (w: string) => {
        const next = words.map((x, i) => (i === SEED_SMUDGED_SLOT ? w : x));
        setWords(next);
        onAnswer({ words: next });
    };
    return (
        <div className="space-y-3">
            <Note>
                🧪 This is a <b>toy</b> wallet: 64 words, 64 bits. It shows the idea. A real wallet uses the BIP 39 list of 2,048 words, 12 to 24 of them. Never type a real seed phrase into any web page, including this one.
            </Note>
            <Box title="The paper backup (11 words)">
                <ol className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm sm:grid-cols-3">
                    {words.map((w, i) => (
                        <li key={i} className="flex items-center gap-1">
                            <span className="w-5 text-right text-xs text-muted-foreground">{i + 1}.</span>
                            {i === SEED_SMUDGED_SLOT ? (
                                <select value={w} onChange={(e) => set(e.target.value)} aria-label={`Word ${i + 1} (smudged)`} className="min-w-0 flex-1 rounded-lg border-2 border-sunny bg-card px-1 py-0.5">
                                    <option value="">? smudged</option>
                                    {TOY_WORDS.map((t) => (
                                        <option key={t} value={t}>
                                            {t}
                                        </option>
                                    ))}
                                </select>
                            ) : (
                                <span className="font-mono font-semibold">{w}</span>
                            )}
                        </li>
                    ))}
                </ol>
            </Box>
            <Box title="What the wallet says">
                {!complete && <p className="text-sm text-muted-foreground">Choose a word for the smudged slot.</p>}
                {checked && !checked.ok && <p className="text-sm font-semibold text-[#b91c1c]">❌ Checksum fails: at least one word is wrong. (The last 2 bits of the phrase are a checksum.)</p>}
                {checked?.ok && <p className="text-sm font-semibold text-[#15803d]">✅ The checksum is fine. (About 1 in 4 wrong words slips through, so check the address too.)</p>}
                {address && (
                    <>
                        <p className="mt-2 text-xs text-muted-foreground">First address of this wallet</p>
                        <Mono>{address}</Mono>
                    </>
                )}
            </Box>
            <Box title="The address you expect (you saw it in your old wallet app)">
                <Mono>{target}</Mono>
                {address && <p className={`mt-1 text-sm font-semibold ${address === target ? "text-[#15803d]" : "text-[#b91c1c]"}`}>{address === target ? "✅ Same wallet!" : "❌ A different wallet."}</p>}
            </Box>
            <p className="text-xs text-muted-foreground">11 words × 6 bits = 66 bits = 64 bits of randomness + a 2-bit checksum (the first bits of SHA-256 of the randomness). Real BIP 39: 12 words × 11 bits = 132 bits = 128 + 4. Keys are then derived from the seed, so the same words always give the same keys (the idea of BIP 32 HD wallets).</p>
        </div>
    );
}

/** Mission 31: fill a block with the best fee. */
export function FeesLab({ onAnswer }: LabProps) {
    const [ids, setIds] = useState<string[]>([]);
    const picked = FEE_POOL.filter((t) => ids.includes(t.id));
    const used = picked.reduce((s, t) => s + t.vbytes, 0);
    const fee = picked.reduce((s, t) => s + t.fee, 0);
    const set = (next: string[]) => {
        setIds(next);
        onAnswer({ ids: next });
    };
    return (
        <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
                {FEE_POOL.map((t) => {
                    const on = ids.includes(t.id);
                    return (
                        <button
                            key={t.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => {
                                sfx.click();
                                set(on ? ids.filter((x) => x !== t.id) : [...ids, t.id]);
                            }}
                            className={`rounded-xl border-2 px-3 py-2 text-left text-sm ${on ? "border-primary bg-primary/15" : "border-border bg-card hover:bg-accent"}`}
                        >
                            <b>{t.id}</b> · {t.vbytes} vB · fee {fmt(t.fee)} sat
                            <span className="block font-mono text-xs text-muted-foreground">{feeRate(t).toFixed(1)} sat/vB</span>
                        </button>
                    );
                })}
            </div>
            <Box title="The block">
                <div className="h-4 overflow-hidden rounded-full bg-muted" aria-label={`${used} of ${FEE_BLOCK_LIMIT} virtual bytes used`}>
                    <div className={`h-full ${used > FEE_BLOCK_LIMIT ? "bg-coral" : "bg-mint"}`} style={{ width: `${Math.min(100, (used / FEE_BLOCK_LIMIT) * 100)}%` }} />
                </div>
                <p className="mt-1 text-sm">
                    {used} / {FEE_BLOCK_LIMIT} vB · fees collected: <b>{fmt(fee)} sat</b> {used > FEE_BLOCK_LIMIT && <span className="font-semibold text-[#b91c1c]">(too big!)</span>}
                </p>
            </Box>
            <div className="flex flex-wrap gap-2">
                <Btn
                    onClick={() => {
                        sfx.click();
                        set(greedyBlock(FEE_POOL, FEE_BLOCK_LIMIT).ids);
                    }}
                >
                    📈 Fill by fee rate
                </Btn>
                <Btn onClick={() => set([])}>↺ Clear</Btn>
            </div>
            <p className="text-xs text-muted-foreground">vB means virtual byte: the size that counts for the block limit (SegWit data counts less, BIP 141). The block size here is a toy number.</p>
        </div>
    );
}

/** Mission 32: a payment channel. */
export function ChannelLab({ onAnswer }: LabProps) {
    const [ch, setCh] = useState<Channel>(openChannel(CHANNEL_OPEN.a, CHANNEL_OPEN.b));
    const [payments, setPayments] = useState<string[]>([]);
    const [closed, setClosed] = useState(false);
    const [msg, setMsg] = useState("");
    const pay = (who: "a" | "b", amount: number) => {
        const next = channelPay(ch, who, amount);
        if (!next) {
            sfx.thud();
            setMsg("Not enough balance in the channel for that payment.");
            return;
        }
        const p = [...payments, `${who}:${amount}`];
        setCh(next);
        setPayments(p);
        setMsg("");
        sfx.click();
        onAnswer({ payments: p, closed });
    };
    const pct = (ch.a / ch.capacity) * 100;
    return (
        <div className="space-y-3">
            <Box title="Channel between Alice 👩 and Bob 👨 (opened with 1 on-chain transaction)">
                <div className="flex h-8 overflow-hidden rounded-full border-2 border-border text-xs font-bold" aria-label={`Alice has ${ch.a}, Bob has ${ch.b}`}>
                    <div className="flex items-center justify-center bg-[#38bdf8] text-[#0f172a] transition-all" style={{ width: `${pct}%` }}>
                        {pct > 12 ? fmt(ch.a) : ""}
                    </div>
                    <div className="flex flex-1 items-center justify-center bg-[#f97316] text-[#0f172a]">{100 - pct > 12 ? fmt(ch.b) : ""}</div>
                </div>
                <p className="mt-1 text-sm">
                    Alice {fmt(ch.a)} · Bob {fmt(ch.b)} · off-chain updates: <b>{ch.updates}</b> · on-chain transactions: <b>{closed ? 2 : 1}</b>
                </p>
            </Box>
            <div className="grid grid-cols-2 gap-2">
                <Btn onClick={() => pay("a", 1000)} disabled={closed}>
                    👩 → 👨 1,000
                </Btn>
                <Btn onClick={() => pay("a", 5000)} disabled={closed}>
                    👩 → 👨 5,000
                </Btn>
                <Btn onClick={() => pay("b", 1000)} disabled={closed}>
                    👨 → 👩 1,000
                </Btn>
                <Btn onClick={() => pay("b", 5000)} disabled={closed}>
                    👨 → 👩 5,000
                </Btn>
            </div>
            {msg && <Note tone="bad">{msg}</Note>}
            <div className="flex flex-wrap gap-2">
                <Btn
                    tone="go"
                    disabled={closed}
                    onClick={() => {
                        setClosed(true);
                        sfx.chime();
                        onAnswer({ payments, closed: true });
                    }}
                >
                    🔒 Close channel (settle on-chain)
                </Btn>
                <Btn
                    onClick={() => {
                        setCh(openChannel(CHANNEL_OPEN.a, CHANNEL_OPEN.b));
                        setPayments([]);
                        setClosed(false);
                        setMsg("");
                        onAnswer({ payments: [], closed: false });
                    }}
                >
                    ↺ Start over
                </Btn>
            </div>
            {closed && <Note tone="good">Closed. The blockchain sees only the final balances: Alice {fmt(ch.a)}, Bob {fmt(ch.b)}. {ch.updates} payments cost one open and one close.</Note>}
            {!closed && ch.updates < CHANNEL_MIN_PAYMENTS && <p className="text-xs text-muted-foreground">Make at least {CHANNEL_MIN_PAYMENTS} payments, then close.</p>}
            <p className="text-xs text-muted-foreground">Simplified: real channels use signed commitment transactions and timelocks so that nobody can cheat by closing with an old balance.</p>
        </div>
    );
}

/** Mission 33: spot the scams. */
export function ScamsLab({ onAnswer }: LabProps) {
    const [picks, setPicks] = useState<string[]>([]);
    return (
        <div className="space-y-3">
            <Note tone="bad">⚠ Anyone who asks for your seed phrase or private key is a scammer. Nobody can guarantee returns. This course is education, not financial advice.</Note>
            <ul className="space-y-2">
                {SCAM_ITEMS.map((s) => (
                    <li key={s.id}>
                        <label className="flex cursor-pointer items-start gap-2 rounded-xl border-2 border-border bg-background p-2 text-sm">
                            <input
                                type="checkbox"
                                checked={picks.includes(s.id)}
                                onChange={() => {
                                    const next = picks.includes(s.id) ? picks.filter((p) => p !== s.id) : [...picks, s.id];
                                    setPicks(next);
                                    onAnswer({ picks: next });
                                }}
                                className="mt-0.5 h-5 w-5 accent-[#f97316]"
                            />
                            <span>{s.text}</span>
                        </label>
                    </li>
                ))}
            </ul>
            <p className="text-xs text-muted-foreground">Tick every statement that is a red flag for a scam.</p>
        </div>
    );
}
