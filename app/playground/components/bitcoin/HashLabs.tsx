"use client";

import { useMemo, useState } from "react";
import { bitsDiffer, hex, utf8 } from "../../crypto-lab/bytes";
import { sha256 } from "../../crypto-lab/sha256";
import { merkleLevels, merkleProof, verifyMerkleProof } from "../../bitcoin-lab/chain";
import { sha256d } from "../../bitcoin-lab/encoding";
import { CHAIN_DATA, CHAIN_PREVS, HASH_TEXT_ORIGINAL, MERKLE_NAMES, MERKLE_TXS, PROOF_INDEX, chainHash, merkleLeaves } from "../../bitcoin-lab/scenes";
import { sfx } from "../../bitcoin-lab/sound";
import { Box, Btn, Mono, Note, short, type LabProps } from "./ui";

/** Missions 4 to 6: type text, see SHA-256 and SHA256d. */
export function HashLab({ mission, onAnswer }: LabProps) {
    const id = mission.id;
    const [text, setText] = useState(String(mission.start.text ?? ""));
    const [answer, setAnswer] = useState("");
    const [counter, setCounter] = useState(0);
    const single = useMemo(() => sha256(utf8(text)), [text]);
    const double = useMemo(() => sha256d(utf8(text)), [text]);
    const original = useMemo(() => sha256(utf8(HASH_TEXT_ORIGINAL)), []);
    const flipped = bitsDiffer(single, original);
    const report = (t: string, a: string) => onAnswer(id === "sha256d" ? { text: t, answer: a } : { text: t });
    const change = (t: string) => {
        setText(t);
        report(t, answer);
    };
    const h = hex(single);
    return (
        <div className="space-y-3">
            <label className="block text-sm font-semibold">
                Text to hash
                <input value={text} onChange={(e) => change(e.target.value)} spellCheck={false} autoCapitalize="off" autoCorrect="off" className="mt-1 w-full rounded-xl border-2 border-border bg-background px-3 py-2 font-mono text-sm" />
            </label>
            {id === "fingerprint" && (
                <div className="flex flex-wrap items-center gap-2">
                    <Btn
                        onClick={() => {
                            const next = counter + 1;
                            setCounter(next);
                            change(String(next));
                            sfx.tick();
                        }}
                    >
                        🔢 Try the next number ({counter + 1})
                    </Btn>
                    <span className={`text-sm font-semibold ${h.startsWith("0") ? "text-[#15803d]" : "text-muted-foreground"}`}>{h.startsWith("0") ? "✅ Starts with 0!" : "Starts with " + h[0] + ". Not 0 yet."}</span>
                </div>
            )}
            <Box title="SHA-256">
                <Mono>{h}</Mono>
            </Box>
            <Box title="SHA256d (double: SHA-256 of the SHA-256)">
                <Mono>{hex(double)}</Mono>
            </Box>
            {id === "avalanche" && (
                <Box title={`Bits that differ from the hash of "${HASH_TEXT_ORIGINAL}"`}>
                    <p className="mb-2 text-sm font-semibold">
                        {flipped} of 256 bits differ {text === HASH_TEXT_ORIGINAL ? "(nothing changed yet)" : ""}
                    </p>
                    <div className="grid grid-cols-[repeat(32,minmax(0,1fr))] gap-px" aria-hidden="true">
                        {Array.from({ length: 256 }, (_, i) => {
                            const d = ((single[i >> 3] ^ original[i >> 3]) >> (7 - (i & 7))) & 1;
                            return <span key={i} className={`aspect-square rounded-[2px] ${d ? "bg-[#f97316]" : "bg-muted"}`} />;
                        })}
                    </div>
                </Box>
            )}
            {id === "sha256d" && (
                <label className="block text-sm font-semibold">
                    Your answer: first 8 hex digits of SHA256d(&quot;abc&quot;)
                    <input
                        value={answer}
                        onChange={(e) => {
                            setAnswer(e.target.value);
                            report(text, e.target.value);
                        }}
                        spellCheck={false}
                        className="mt-1 w-full rounded-xl border-2 border-border bg-background px-3 py-2 font-mono text-sm"
                    />
                </label>
            )}
            <p className="text-xs text-muted-foreground">Everything runs in your browser. Nothing is sent anywhere.</p>
        </div>
    );
}

/** Mission 7: hash pointers. */
export function ChainLab({ onAnswer }: LabProps) {
    const [data, setData] = useState<string[]>([...CHAIN_DATA]);
    const [prevs, setPrevs] = useState<string[]>([...CHAIN_PREVS]);
    const set = (d: string[], p: string[]) => {
        setData(d);
        setPrevs(p);
        onAnswer({ data: d, prevs: p });
    };
    const links = data.map((_, i) => i === 0 || prevs[i] === chainHash(prevs[i - 1], data[i - 1]));
    return (
        <div className="space-y-3">
            <p className="text-sm">Each block stores the hash of the one before it. Edit block 1, then re-link the blocks after it, one by one.</p>
            <div className="space-y-2">
                {data.map((d, i) => (
                    <div key={i} className="flex items-stretch gap-2">
                        <div className={`flex-1 rounded-2xl border-2 p-2 ${links[i] ? "border-mint bg-mint/10" : "border-coral bg-coral/15"}`}>
                            <p className="text-xs font-bold text-muted-foreground">
                                Block {i} {links[i] ? "✅ link ok" : "❌ link broken"}
                            </p>
                            <input
                                value={d}
                                onChange={(e) => set(data.map((x, j) => (j === i ? e.target.value : x)), prevs)}
                                aria-label={`Data of block ${i}`}
                                className="my-1 w-full rounded-lg border border-border bg-background px-2 py-1 text-sm"
                            />
                            <p className="font-mono text-[11px] text-muted-foreground">points to: {i === 0 ? "nothing (first block)" : short(prevs[i], 10)}</p>
                            <p className="font-mono text-[11px] text-muted-foreground">its hash: {short(chainHash(prevs[i], d), 10)}</p>
                        </div>
                        {i > 0 && (
                            <div className="flex items-center">
                                <Btn
                                    onClick={() => {
                                        const p = [...prevs];
                                        p[i] = chainHash(p[i - 1], data[i - 1]);
                                        sfx.click();
                                        set(data, p);
                                    }}
                                    disabled={links[i]}
                                    title="Point block to the new hash of the block before"
                                >
                                    🔧 Re-link
                                </Btn>
                            </div>
                        )}
                    </div>
                ))}
            </div>
            <Btn onClick={() => set([...CHAIN_DATA], [...CHAIN_PREVS])}>↺ Start over</Btn>
            {links.some((l) => !l) && <Note tone="bad">A link is broken. Everything after an edited block has to be redone. In Bitcoin each redo would also need new proof of work.</Note>}
        </div>
    );
}

// ---------- Merkle tree drawing ----------
const NODE_W = 92;
const GAP_X = 18;
const ROW_H = 78;

function labelsFor(count: number): string[][] {
    const rows: string[][] = [MERKLE_NAMES.slice(0, count)];
    while (rows[rows.length - 1].length > 1) {
        const cur = rows[rows.length - 1];
        const next: string[] = [];
        for (let i = 0; i < cur.length; i += 2) next.push(cur[i] + (cur[i + 1] ?? cur[i]));
        rows.push(next);
    }
    return rows;
}

export type TreeMarks = { path?: Set<string>; picks?: Set<string>; dup?: boolean };

/** The Merkle tree as an SVG. Level 0 is the bottom row. `revealed` is how many rows are shown. */
export function MerkleTree({ hashes, revealed, onNode, marks = {} }: { hashes: Uint8Array[][]; revealed: number; onNode?: (level: number, index: number) => void; marks?: TreeMarks }) {
    const labels = labelsFor(hashes[0].length);
    const levels = hashes.length;
    const width = hashes[0].length * (NODE_W + GAP_X) + GAP_X;
    const height = levels * ROW_H + 10;
    const xs: number[][] = [hashes[0].map((_, i) => GAP_X + i * (NODE_W + GAP_X) + NODE_W / 2)];
    for (let lv = 1; lv < levels; lv++) xs.push(hashes[lv].map((_, i) => (xs[lv - 1][2 * i] + (xs[lv - 1][2 * i + 1] ?? xs[lv - 1][2 * i])) / 2));
    const y = (lv: number) => height - 10 - lv * ROW_H - 44;
    return (
        <div className="overflow-x-auto">
            <svg viewBox={`0 0 ${width} ${height}`} style={{ minWidth: Math.min(width, 520) }} className="w-full" role="img" aria-label="Merkle tree">
                {hashes.map((row, lv) =>
                    lv < revealed
                        ? row.map((h, i) => {
                              const id = `${lv}:${i}`;
                              const x = xs[lv][i];
                              const isPath = marks.path?.has(id);
                              const isPick = marks.picks?.has(id);
                              const dupChild = lv > 0 && xs[lv - 1][2 * i + 1] === undefined;
                              return (
                                  <g key={id}>
                                      {lv > 0 && (
                                          <>
                                              <line x1={x} y1={y(lv) + 34} x2={xs[lv - 1][2 * i]} y2={y(lv - 1)} stroke="#94a3b8" strokeWidth={1.5} />
                                              <line x1={x} y1={y(lv) + 34} x2={xs[lv - 1][2 * i + 1] ?? xs[lv - 1][2 * i]} y2={y(lv - 1)} stroke={dupChild ? "#f97316" : "#94a3b8"} strokeWidth={1.5} strokeDasharray={dupChild ? "4 3" : undefined} />
                                          </>
                                      )}
                                      <g onClick={onNode ? () => onNode(lv, i) : undefined} style={{ cursor: onNode ? "pointer" : "default" }} role={onNode ? "button" : undefined} aria-label={`${labels[lv][i]} hash ${hex(h).slice(0, 6)}`}>
                                          <rect x={x - NODE_W / 2} y={y(lv)} width={NODE_W} height={34} rx={9} fill={isPick ? "#fed7aa" : isPath ? "#bae6fd" : "#f1f5f9"} stroke={isPick ? "#f97316" : isPath ? "#0284c7" : "#cbd5e1"} strokeWidth={2} />
                                          <text x={x} y={y(lv) + 15} textAnchor="middle" fontSize={14} fontWeight={700} fill="#0f172a">
                                              {labels[lv][i]}
                                          </text>
                                          <text x={x} y={y(lv) + 28} textAnchor="middle" fontSize={10.5} fontFamily="monospace" fill="#475569">
                                              {hex(h).slice(0, 8)}
                                          </text>
                                      </g>
                                  </g>
                              );
                          })
                        : null,
                )}
            </svg>
        </div>
    );
}

/** Mission 8: build the tree level by level. */
export function MerkleLab({ onAnswer }: LabProps) {
    const [txs, setTxs] = useState<string[]>([...MERKLE_TXS]);
    const [revealed, setRevealed] = useState(1);
    const hashes = useMemo(() => merkleLevels(merkleLeaves(txs)), [txs]);
    const report = (r: number) => onAnswer({ revealed: r });
    const next = () => {
        const r = Math.min(hashes.length, revealed + 1);
        setRevealed(r);
        sfx.click();
        report(r);
    };
    return (
        <div className="space-y-3">
            <MerkleTree hashes={hashes} revealed={revealed} />
            <div className="flex flex-wrap items-center gap-2">
                <Btn onClick={next} disabled={revealed >= hashes.length} tone="go">
                    🌳 Build next level
                </Btn>
                <Btn
                    onClick={() => {
                        setRevealed(1);
                        report(1);
                    }}
                >
                    ↺ Start over
                </Btn>
                <span className="text-sm text-muted-foreground">
                    Level {Math.min(revealed, hashes.length)} of {hashes.length}
                </span>
            </div>
            {revealed >= 2 && <p className="text-sm">Each parent = SHA256d(left + right). E has no partner, so it is paired with itself (dashed).</p>}
            {revealed >= hashes.length && (
                <Box title="Merkle root (goes in the block header)">
                    <Mono>{hex(hashes[hashes.length - 1][0])}</Mono>
                </Box>
            )}
            <details className="text-sm">
                <summary className="cursor-pointer font-semibold">✏ Edit the transactions (the root will change)</summary>
                <div className="mt-2 space-y-1">
                    {txs.map((t, i) => (
                        <input key={i} value={t} onChange={(e) => setTxs(txs.map((x, j) => (j === i ? e.target.value : x)))} aria-label={`Transaction ${MERKLE_NAMES[i]}`} className="w-full rounded-lg border border-border bg-background px-2 py-1 text-sm" />
                    ))}
                </div>
            </details>
        </div>
    );
}

/** Mission 9: pick the proof hashes. */
export function ProofLab({ onAnswer }: LabProps) {
    const hashes = useMemo(() => merkleLevels(merkleLeaves()), []);
    const [picks, setPicks] = useState<string[]>([]);
    const [verify, setVerify] = useState<string | null>(null);
    const path = useMemo(() => {
        const s = new Set<string>();
        let i = PROOF_INDEX;
        for (let lv = 0; lv < hashes.length; lv++) {
            s.add(`${lv}:${i}`);
            i >>= 1;
        }
        return s;
    }, [hashes]);
    const toggle = (lv: number, i: number) => {
        const id = `${lv}:${i}`;
        if (path.has(id)) return;
        const next = picks.includes(id) ? picks.filter((p) => p !== id) : [...picks, id];
        setPicks(next);
        setVerify(null);
        sfx.click();
        onAnswer({ picks: next });
    };
    const tryVerify = () => {
        const proof = merkleProof(merkleLeaves(), PROOF_INDEX);
        const given = proof.map((s) => picks.includes(`${s.level}:${s.index}`));
        if (given.every(Boolean) && picks.length === proof.length) {
            const ok = verifyMerkleProof(merkleLeaves()[PROOF_INDEX], proof, hashes[hashes.length - 1][0]);
            setVerify(ok ? "✅ D → hash with C → hash with AB → hash with EEEE → equals the Merkle root. D is in the block." : "❌ Something is off.");
        } else {
            sfx.thud();
            setVerify("❌ The hashes you tapped do not rebuild the root. You need exactly one sibling per level on the way up from D.");
        }
    };
    return (
        <div className="space-y-3">
            <p className="text-sm">
                Transaction <b>D</b> is highlighted blue. Tap the hashes the phone needs to climb to the root. The root itself is in the block header already.
            </p>
            <MerkleTree hashes={hashes} revealed={hashes.length} onNode={toggle} marks={{ path, picks: new Set(picks) }} />
            <div className="flex flex-wrap items-center gap-2">
                <Btn onClick={tryVerify} tone="go" disabled={picks.length === 0}>
                    🔎 Check my proof
                </Btn>
                <Btn
                    onClick={() => {
                        setPicks([]);
                        setVerify(null);
                        onAnswer({ picks: [] });
                    }}
                >
                    ↺ Clear
                </Btn>
                <span className="text-sm text-muted-foreground">{picks.length} tapped</span>
            </div>
            {verify && <Note tone={verify.startsWith("✅") ? "good" : "bad"}>{verify}</Note>}
        </div>
    );
}
