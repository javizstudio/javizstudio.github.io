"use client";

import { useMemo, useState } from "react";
import { bytesFromBig, hex, utf8 } from "../../crypto-lab/bytes";
import { sha256 } from "../../crypto-lab/sha256";
import { base58CheckDecode, base58CheckEncode, bech32Decode, explainAddressError, hash160, segwitDecode, segwitEncode, sha256d } from "../../bitcoin-lab/encoding";
import { BECH_CANDIDATES, SIGN_MESSAGE } from "../../bitcoin-lab/scenes";
import { CURVE_ORDER, compressPoint, isValidPrivateKey, keyFromHex, publicPoint } from "../../bitcoin-lab/secp256k1";
import { sfx } from "../../bitcoin-lab/sound";
import { KEY1_ADDRESS } from "../../bitcoin-lab/missions";
import { OWNER_NAME, pubkeyOf, signDigestAs, verifyDigestAs } from "../../bitcoin-lab/utxo";
import { Box, Btn, Mono, Note, type LabProps } from "./ui";

const parseKey = (t: string): { key: bigint | null; error?: string } => {
    const s = t.trim().replace(/^0x/i, "");
    if (!s) return { key: null, error: "Type a key in hex, or press the dice." };
    if (!/^[0-9a-fA-F]+$/.test(s)) return { key: null, error: "Hex uses only 0-9 and a-f." };
    if (s.length > 64) return { key: null, error: "A key is at most 64 hex digits (256 bits)." };
    const k = keyFromHex(s);
    return isValidPrivateKey(k) ? { key: k } : { key: null, error: k === BigInt("0") ? "Zero is not allowed." : "That is n or more. A key must be below n." };
};

function randomKeyHex(): string {
    for (;;) {
        const b = crypto.getRandomValues(new Uint8Array(32));
        const k = BigInt("0x" + hex(b));
        if (isValidPrivateKey(k)) return hex(b);
    }
}

/** Missions 10 and 11: private key, public key. */
export function KeyLab({ mission, onAnswer }: LabProps) {
    const asksForKey = mission.id === "public-key";
    const [text, setText] = useState(String(mission.start.key ?? ""));
    const [answer, setAnswer] = useState("");
    const parsed = useMemo(() => parseKey(text), [text]);
    const point = useMemo(() => (parsed.key ? publicPoint(parsed.key) : null), [parsed.key]);
    const report = (k: string, a: string) => onAnswer(asksForKey ? { key: k, answer: a } : { key: k });
    const setKey = (k: string) => {
        setText(k);
        report(k, answer);
    };
    return (
        <div className="space-y-3">
            <label className="block text-sm font-semibold">
                Private key k (hex)
                <input value={text} onChange={(e) => setKey(e.target.value)} spellCheck={false} autoCapitalize="off" autoCorrect="off" className="mt-1 w-full rounded-xl border-2 border-border bg-background px-3 py-2 font-mono text-sm" />
            </label>
            <div className="flex flex-wrap gap-2">
                <Btn
                    onClick={() => {
                        sfx.click();
                        setKey(randomKeyHex());
                    }}
                    tone="go"
                >
                    🎲 Random key
                </Btn>
                {["1", "2", "3"].map((k) => (
                    <Btn key={k} onClick={() => setKey(k)}>
                        k = {k}
                    </Btn>
                ))}
                <Btn onClick={() => setKey(CURVE_ORDER.toString(16))} title="n is the first number that is NOT allowed">
                    try k = n
                </Btn>
            </div>
            {parsed.error ? (
                <Note tone="bad">{parsed.error}</Note>
            ) : (
                <Note tone="good">
                    Valid key: 1 ≤ k &lt; n. In decimal it has {parseKey(text).key!.toString().length} digits. (n has 78 digits, about 1.16 × 10^77.)
                </Note>
            )}
            {point && (
                <>
                    <Box title="Public key K = k · G on secp256k1 (y² = x³ + 7)">
                        <p className="text-xs text-muted-foreground">x</p>
                        <Mono>{bytesHex(point.x)}</Mono>
                        <p className="mt-1 text-xs text-muted-foreground">y ({point.y % BigInt("2") === BigInt("0") ? "even" : "odd"})</p>
                        <Mono>{bytesHex(point.y)}</Mono>
                    </Box>
                    <Box title="Compressed public key (33 bytes)">
                        <Mono>{hex(compressPoint(point))}</Mono>
                        <p className="mt-1 text-xs text-muted-foreground">{point.y % BigInt("2") === BigInt("0") ? "02 means y is even." : "03 means y is odd."} Then comes x.</p>
                    </Box>
                </>
            )}
            {asksForKey && (
                <label className="block text-sm font-semibold">
                    Your answer: the compressed public key for k = 3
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
            <p className="text-xs text-muted-foreground">Real keys come only from a secure random generator. Never use a key you saw on a web page for real money.</p>
        </div>
    );
}

const bytesHex = (n: bigint) => hex(bytesFromBig(n, 32));

/** Missions 12 and 13: from key to address, and typo detection. */
export function AddressLab({ mission, onAnswer }: LabProps) {
    const typo = mission.id === "typo";
    const [keyText, setKeyText] = useState("1");
    const [answer, setAnswer] = useState("");
    const [addr, setAddr] = useState(KEY1_ADDRESS);
    const parsed = useMemo(() => parseKey(keyText), [keyText]);
    const steps = useMemo(() => {
        if (!parsed.key) return null;
        const pub = compressPoint(publicPoint(parsed.key)!);
        const s = sha256(pub);
        const h160 = hash160(pub);
        const payload = new Uint8Array([0, ...h160]);
        const check = sha256d(payload).slice(0, 4);
        return { pub, s, h160, check, legacy: base58CheckEncode(0, h160), segwit: segwitEncode("bc", 0, h160) };
    }, [parsed.key]);
    const decoded = useMemo(() => base58CheckDecode(addr), [addr]);
    const report = (k: string, a: string, t: string) => onAnswer(typo ? { key: k, text: t } : { key: k, answer: a });
    return (
        <div className="space-y-3">
            {!typo && (
                <>
                    <label className="block text-sm font-semibold">
                        Private key (hex)
                        <input
                            value={keyText}
                            onChange={(e) => {
                                setKeyText(e.target.value);
                                report(e.target.value, answer, addr);
                            }}
                            spellCheck={false}
                            className="mt-1 w-full rounded-xl border-2 border-border bg-background px-3 py-2 font-mono text-sm"
                        />
                    </label>
                    {parsed.error && <Note tone="bad">{parsed.error}</Note>}
                    {steps && (
                        <ol className="space-y-2 text-sm">
                            <li>
                                <b>1.</b> Compressed public key (33 bytes)
                                <Mono>{hex(steps.pub)}</Mono>
                            </li>
                            <li>
                                <b>2.</b> SHA-256 of it
                                <Mono>{hex(steps.s)}</Mono>
                            </li>
                            <li>
                                <b>3.</b> RIPEMD-160 of that = <b>HASH160</b> (20 bytes)
                                <Mono>{hex(steps.h160)}</Mono>
                            </li>
                            <li>
                                <b>4.</b> Add version byte 00, then a checksum: the first 4 bytes of SHA256d of (00 + hash)
                                <Mono>
                                    00 {hex(steps.h160)} <span className="text-[#fbbf24]">{hex(steps.check)}</span>
                                </Mono>
                            </li>
                            <li>
                                <b>5.</b> Write it in Base58: <b>legacy address</b>
                                <Mono>{steps.legacy}</Mono>
                            </li>
                            <li>
                                <b>Bonus.</b> The same HASH160 as a SegWit (Bech32) address
                                <Mono>{steps.segwit}</Mono>
                            </li>
                        </ol>
                    )}
                    <label className="block text-sm font-semibold">
                        Your answer: the legacy address for private key 1
                        <input
                            value={answer}
                            onChange={(e) => {
                                setAnswer(e.target.value);
                                report(keyText, e.target.value, addr);
                            }}
                            spellCheck={false}
                            className="mt-1 w-full rounded-xl border-2 border-border bg-background px-3 py-2 font-mono text-sm"
                        />
                    </label>
                </>
            )}
            {typo && (
                <>
                    <label className="block text-sm font-semibold">
                        Address (edit exactly one character)
                        <input
                            value={addr}
                            onChange={(e) => {
                                setAddr(e.target.value);
                                report(keyText, answer, e.target.value);
                            }}
                            spellCheck={false}
                            className="mt-1 w-full rounded-xl border-2 border-border bg-background px-3 py-2 font-mono text-sm"
                        />
                    </label>
                    <Btn
                        onClick={() => {
                            setAddr(KEY1_ADDRESS);
                            report(keyText, answer, KEY1_ADDRESS);
                        }}
                    >
                        ↺ Original address
                    </Btn>
                    <Mono>
                        {Array.from(addr).map((c, i) => (
                            <span key={i} className={c !== KEY1_ADDRESS[i] ? "bg-[#f97316] text-black" : ""}>
                                {c}
                            </span>
                        ))}
                    </Mono>
                    {decoded.ok ? (
                        <Note tone="good">✅ Checksum matches. The wallet would accept this address.</Note>
                    ) : (
                        <Note tone="bad">❌ {explainAddressError(decoded.reason)} The wallet refuses to send.</Note>
                    )}
                    <p className="text-xs text-muted-foreground">The last 4 bytes of the decoded address must equal the first 4 bytes of SHA256d of the rest. A random typo passes only 1 time in 2³² (about 4 billion).</p>
                </>
            )}
        </div>
    );
}

const LABELS = ["a", "b", "c", "d", "e", "f", "g"];

function describe(addr: string): { ok: boolean; text: string } {
    const r = segwitDecode(addr);
    if (r.ok) return { ok: true, text: `Valid. Witness version ${r.version}, ${r.spec === "bech32" ? "Bech32" : "Bech32m"} checksum, ${r.program.length}-byte program.` };
    const raw = bech32Decode(addr);
    const why = explainAddressError(r.reason);
    return { ok: false, text: `Invalid. ${why}${raw.ok ? ` (The checksum is valid ${raw.value.spec === "bech32" ? "Bech32" : "Bech32m"}.)` : ""}` };
}

/** Mission 14: which of these addresses are valid? */
export function Bech32Lab({ onAnswer }: LabProps) {
    const [picks, setPicks] = useState<string[]>([]);
    const [shown, setShown] = useState<Record<string, boolean>>({});
    const [free, setFree] = useState("");
    const toggle = (id: string) => {
        const next = picks.includes(id) ? picks.filter((p) => p !== id) : [...picks, id];
        setPicks(next);
        onAnswer({ picks: next });
    };
    const freeResult = free.trim() ? describe(free.trim()) : null;
    return (
        <div className="space-y-3">
            <p className="text-sm">Tick the addresses that are valid. Press 🔍 to see what a checker says about one.</p>
            <ul className="space-y-2">
                {BECH_CANDIDATES.map((a, i) => {
                    const id = String(i);
                    const d = shown[id] ? describe(a) : null;
                    return (
                        <li key={id} className="rounded-xl border-2 border-border bg-background p-2">
                            <div className="flex items-start gap-2">
                                <input type="checkbox" checked={picks.includes(id)} onChange={() => toggle(id)} aria-label={`Address ${LABELS[i]} is valid`} className="mt-1 h-5 w-5 accent-[#f97316]" />
                                <div className="min-w-0 flex-1">
                                    <p className="text-xs font-bold text-muted-foreground">Address {LABELS[i].toUpperCase()}</p>
                                    <code className="block break-all font-mono text-[12px]">{a}</code>
                                    {d && <p className={`mt-1 text-xs font-semibold ${d.ok ? "text-[#15803d]" : "text-[#b91c1c]"}`}>{d.text}</p>}
                                </div>
                                <Btn
                                    onClick={() => {
                                        setShown({ ...shown, [id]: true });
                                        if (!describe(a).ok) sfx.thud();
                                    }}
                                >
                                    🔍
                                </Btn>
                            </div>
                        </li>
                    );
                })}
            </ul>
            <label className="block text-sm font-semibold">
                Check any address
                <input value={free} onChange={(e) => setFree(e.target.value)} spellCheck={false} placeholder="bc1…" className="mt-1 w-full rounded-xl border-2 border-border bg-background px-3 py-2 font-mono text-sm" />
            </label>
            {freeResult && <Note tone={freeResult.ok ? "good" : "bad"}>{freeResult.text}</Note>}
            <p className="text-xs text-muted-foreground">Checked with BIP 173 (Bech32) and BIP 350 (Bech32m). Version 0 uses Bech32. Versions 1 to 16, including Taproot, use Bech32m.</p>
        </div>
    );
}

/** Mission 15: sign and verify. */
export function SignLab({ onAnswer }: LabProps) {
    const [message, setMessage] = useState(SIGN_MESSAGE);
    const [sig, setSig] = useState("");
    const [result, setResult] = useState<string | null>(null);
    const report = (m: string, s: string) => onAnswer({ message: m, sig: s });
    const digest = (m: string) => sha256d(utf8(m));
    return (
        <div className="space-y-3">
            <Box title="Alice's key (a demo key, public on purpose)">
                <p className="text-xs text-muted-foreground">Public key</p>
                <Mono>{pubkeyOf("alice")}</Mono>
            </Box>
            <label className="block text-sm font-semibold">
                Message
                <input
                    value={message}
                    onChange={(e) => {
                        setMessage(e.target.value);
                        setResult(null);
                        report(e.target.value, sig);
                    }}
                    className="mt-1 w-full rounded-xl border-2 border-border bg-background px-3 py-2 text-sm"
                />
            </label>
            <div className="flex flex-wrap gap-2">
                <Btn
                    tone="go"
                    onClick={() => {
                        const s = signDigestAs("alice", digest(message));
                        setSig(s);
                        setResult(null);
                        sfx.click();
                        report(message, s);
                    }}
                >
                    ✍ Sign with Alice&apos;s key
                </Btn>
                <Btn
                    onClick={() => {
                        if (!sig) {
                            setResult("❌ There is no signature yet. Press Sign first.");
                            return;
                        }
                        const ok = verifyDigestAs("alice", digest(message), sig);
                        if (!ok) sfx.thud();
                        setResult(ok ? "✅ Valid. The signature matches this message and Alice's public key." : "❌ Not valid. The message or the signature changed.");
                    }}
                >
                    ✔ Verify
                </Btn>
                <Btn
                    onClick={() => {
                        const s = signDigestAs("bob", digest(message));
                        setSig(s);
                        setResult(null);
                        report(message, s);
                    }}
                >
                    🦹 Sign with Bob&apos;s key instead
                </Btn>
            </div>
            {sig && (
                <Box title="Signature (r then s, 32 bytes each)">
                    <Mono>{sig.slice(0, 64)}</Mono>
                    <div className="h-1" />
                    <Mono>{sig.slice(64)}</Mono>
                </Box>
            )}
            {result && <Note tone={result.startsWith("✅") ? "good" : "bad"}>{result}</Note>}
            <p className="text-xs text-muted-foreground">
                ECDSA on secp256k1, signing SHA256d(message). The nonce is made from the key and the message (like RFC 6979, but not the same). {OWNER_NAME.alice}&apos;s signature is only valid for her key. Taproot (BIP 340) uses Schnorr signatures instead: the same idea, simpler maths.
            </p>
        </div>
    );
}
