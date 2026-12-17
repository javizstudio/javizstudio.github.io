"use client";

import { useMemo, useState } from "react";
import { decryptBlock, encryptTrace } from "../../crypto-lab/aes";
import { bitsDiffer, hex, text, tryHex, utf8, xor } from "../../crypto-lab/bytes";
import { OTP_CIPHER, PAY_CIPHER, MSG_1, REUSED, ctrServerReads, distinctBlocks, encryptImage, gcmServerReads, sunImage, IMG_W, IMG_H, type ImageMode } from "../../crypto-lab/streams";
import { AES_KEY } from "../../crypto-lab/missions";
import { Box, Btn, Field, Mono, Note, Toy, type LabProps } from "./ui";

const printable = (b: Uint8Array) => Array.from(b, (c) => (c >= 32 && c < 127 ? String.fromCharCode(c) : "·")).join("");

export function OtpLab({ answer, setAnswer }: LabProps) {
    const key = tryHex(answer.replace(/\s/g, ""));
    const out = key && key.length === OTP_CIPHER.length ? xor(OTP_CIPHER, key) : null;
    return (
        <div className="space-y-3">
            <Box title="Ciphertext, byte by byte">
                <div className="flex flex-wrap gap-1">
                    {Array.from(OTP_CIPHER, (b, i) => (
                        <span key={i} className="rounded bg-[#0f172a] px-1.5 py-0.5 text-center font-mono text-[12.5px]">
                            <span className="block text-[#fde68a]">{b.toString(16).padStart(2, "0")}</span>
                            {out && <span className="block text-[#86efac]">{printable(out.slice(i, i + 1))}</span>}
                        </span>
                    ))}
                </div>
            </Box>
            <Field label={`Key in hex (${OTP_CIPHER.length} bytes)`} value={answer} onChange={setAnswer} />
            <Box title="Ciphertext ⊕ key =">
                <Mono className="text-[#86efac]">{out ? printable(out) : "(type a full key to see the text)"}</Mono>
            </Box>
            <Note>XOR each ciphertext byte with the byte you want: key = cipher ⊕ wanted. A truly random pad could produce any message of this length, so nobody can tell which is real.</Note>
        </div>
    );
}

function Picture({ bytes, label }: { bytes: Uint8Array; label: string }) {
    return (
        <figure className="text-center">
            <svg viewBox={`0 0 ${IMG_W} ${IMG_H}`} className="w-full rounded-lg bg-white" shapeRendering="crispEdges" role="img" aria-label={label}>
                {Array.from(bytes, (v, i) => (
                    <rect key={i} x={i % IMG_W} y={Math.floor(i / IMG_W)} width={1} height={1} fill={`rgb(${v},${v},${v})`} />
                ))}
            </svg>
            <figcaption className="mt-1 text-xs text-[#94a3b8]">{label}</figcaption>
        </figure>
    );
}

export function ImageLab({ answer, setAnswer }: LabProps) {
    const mode = (["ecb", "cbc", "ctr", "gcm"].includes(answer) ? answer : "ecb") as ImageMode;
    const plain = useMemo(() => sunImage(), []);
    const enc = useMemo(() => encryptImage(mode), [mode]);
    const d = distinctBlocks(enc);
    return (
        <div className="space-y-3">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Mode">
                {(["ecb", "cbc", "ctr", "gcm"] as const).map((m) => (
                    <button key={m} type="button" aria-pressed={mode === m && answer === m} onClick={() => setAnswer(m)} className={`rounded-full border-2 px-4 py-1 font-mono font-semibold ${answer === m ? "border-[#60a5fa] bg-[#1e3a5f]" : "border-[#334155] hover:bg-[#1e293b]"}`}>
                        {m.toUpperCase()}
                    </button>
                ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
                <Picture bytes={plain} label="Plain picture (1 byte per pixel)" />
                <Picture bytes={enc} label={`Encrypted with ${mode.toUpperCase()}`} />
            </div>
            <p className="text-sm">
                {d.distinct} of {d.total} blocks of 16 bytes are different.{" "}
                <span className={d.distinct / d.total >= 0.9 ? "text-[#86efac]" : "text-[#fca5a5]"}>{d.distinct / d.total >= 0.9 ? "The picture is hidden." : "The picture shows through."}</span>
            </p>
            <Note>Same key, same picture. ECB gives equal blocks equal ciphertext. CBC chains each block with the one before, CTR and GCM add a counter. Each pixel here is one byte, so a 16-byte block is a quarter of a row. Toy key.</Note>
        </div>
    );
}

const STATE_LABELS = ["start", ...Array.from({ length: 10 }, (_, i) => `round ${i + 1}`)];

export function AesLab({ setAnswer }: LabProps) {
    const [key, setKey] = useState(hex(AES_KEY));
    const [block, setBlock] = useState("69c4e0d86a7b0430d8cdb78070b4c55a");
    const [mode, setMode] = useState<"encrypt" | "decrypt">("decrypt");
    const k = tryHex(key);
    const b = tryHex(block);
    const ok = k?.length === 16 && b?.length === 16;
    const out = ok ? (mode === "encrypt" ? encryptTrace(k, b!) : null) : null;
    const dec = ok && mode === "decrypt" ? decryptBlock(k, b!) : null;
    const result = out ? out[10] : dec;
    const flip = ok && k && b ? bitsDiffer(encryptTrace(k, b)[10], encryptTrace(k, new Uint8Array(b.map((v, i) => (i === 0 ? v ^ 1 : v))))[10]) : 0;
    return (
        <div className="space-y-3">
            <Field label="Key (16 bytes, hex)" value={key} onChange={setKey} />
            <Field label={mode === "encrypt" ? "Plaintext block (16 bytes, hex)" : "Ciphertext block (16 bytes, hex)"} value={block} onChange={setBlock} />
            <div className="flex gap-2">
                {(["encrypt", "decrypt"] as const).map((m) => (
                    <Btn key={m} tone={mode === m ? "go" : "plain"} onClick={() => setMode(m)}>
                        {m === "encrypt" ? "Encrypt" : "Decrypt"}
                    </Btn>
                ))}
            </div>
            {!ok && <Note>Both fields need exactly 32 hex digits.</Note>}
            {result && (
                <Box title="Result">
                    <Mono className="text-[#86efac]">{hex(result)}</Mono>
                    <div className="mt-2">
                        <Btn onClick={() => setAnswer(hex(result))}>Use as my answer</Btn>
                    </div>
                </Box>
            )}
            {out && (
                <Box title="State after each step (4×4 bytes, column by column)">
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {out.map((s, i) => (
                            <div key={i} className="rounded-lg bg-[#0f172a] p-1.5">
                                <p className="text-[10px] text-[#94a3b8]">{STATE_LABELS[i]}</p>
                                <div className="grid grid-cols-4 gap-px font-mono text-[11px]">
                                    {[0, 1, 2, 3].flatMap((r) => [0, 1, 2, 3].map((c) => <span key={`${r}${c}`} className="text-center text-[#e2e8f0]">{s[c * 4 + r].toString(16).padStart(2, "0")}</span>))}
                                </div>
                            </div>
                        ))}
                    </div>
                    <Note>Each round: SubBytes (S-box), ShiftRows, MixColumns (not in round 10), then XOR with the round key. Flipping one input bit changes {flip} of the 128 output bits.</Note>
                </Box>
            )}
        </div>
    );
}

export function NonceLab() {
    const [guess, setGuess] = useState("");
    const x = xor(REUSED.c1, REUSED.c2);
    const g = utf8(guess);
    const view = x.map((v, i) => (i < g.length ? v ^ g[i] : 0));
    return (
        <div className="space-y-3">
            <Box title="Two ciphertexts, same key and nonce">
                <p className="text-xs text-[#94a3b8]">C1</p>
                <Mono>{hex(REUSED.c1)}</Mono>
                <p className="mt-1 text-xs text-[#94a3b8]">C2</p>
                <Mono>{hex(REUSED.c2)}</Mono>
                <p className="mt-1 text-xs text-[#94a3b8]">C1 ⊕ C2 = P1 ⊕ P2 (the keystream is gone)</p>
                <Mono className="text-[#fde68a]">{hex(x)}</Mono>
            </Box>
            <Field label="Type your guess for message 1 (a crib)" value={guess} onChange={setGuess} mono={false} placeholder={MSG_1.slice(0, 10) + "…"} />
            <Box title="C1 ⊕ C2 ⊕ guess  (message 2, where the guess is right)">
                <Mono className="text-[#86efac]">{guess ? printable(view).slice(0, g.length) : "(type something above)"}</Mono>
            </Box>
            <Note>Where your guess for P1 is right, the output is a readable piece of P2. This is &quot;crib dragging&quot;. Write the full message 2 into the answer box below.</Note>
        </div>
    );
}

export function TamperLab({ answer, setAnswer }: LabProps) {
    const ctr = ctrServerReads(answer.trim());
    const gcm = gcmServerReads(answer.trim());
    return (
        <div className="space-y-3">
            <Box title="Original ciphertext (AES-CTR, no tag)">
                <Mono className="text-[#fde68a]">{hex(PAY_CIPHER)}</Mono>
                <p className="mt-1 text-xs text-[#94a3b8]">Decrypts to “pay bob $0010”. Each ciphertext byte hides one plaintext byte: C = P ⊕ keystream.</p>
            </Box>
            <Field label="Your edited ciphertext (hex)" value={answer} onChange={setAnswer} />
            <Btn onClick={() => setAnswer(hex(PAY_CIPHER))}>Load the original</Btn>
            <div className="grid gap-3 sm:grid-cols-2">
                <Box title="CTR server (no tag)">
                    <Mono className={ctr === null ? "text-[#94a3b8]" : "text-[#86efac]"}>{ctr === null ? "waiting for 13 bytes of hex" : `reads “${ctr.replace(/[^\x20-\x7e]/g, "·")}”`}</Mono>
                </Box>
                <Box title="GCM server (with tag)">
                    <Mono className={gcm === null ? "text-[#fca5a5]" : "text-[#86efac]"}>{gcm === null ? "❌ tag check failed, message dropped" : `reads “${gcm}”`}</Mono>
                </Box>
            </div>
            <Note>Changing ciphertext byte i by XOR d changes plaintext byte i by the same d. The GCM tag covers every byte, so any edit is detected.</Note>
            <Toy />
        </div>
    );
}

export { text };
