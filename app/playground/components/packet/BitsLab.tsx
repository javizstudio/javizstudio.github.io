"use client";

import { useState } from "react";
import { bitsToBytes, bitsToText, crc32, hex32, noisyCable, textBytes, textToBits } from "../../packet-quest/bits";
import { blip, thud, unlockSound } from "./sound";

/** An experiment: send a message down a noisy cable and see the frame check sequence catch the damage. */
export function BitsLab() {
    const [text, setText] = useState("Hi!");
    const [noise, setNoise] = useState(2);
    const [seed, setSeed] = useState(0);
    const [sent, setSent] = useState(false);

    const msg = text.slice(0, 8).replace(/[^\x20-\x7e]/g, "?");
    const bits = textToBits(msg);
    const { received, flipped } = noisyCable(bits, noise / 100, seed * 7919 + 13);
    const okFcs = crc32(textBytes(msg)) === crc32(bitsToBytes(received));
    const flippedSet = new Set(flipped);

    function send() {
        unlockSound();
        setSeed((s) => s + 1);
        setSent(true);
        // the new seed decides the result, so the sound is chosen the same way here
        const n = noisyCable(bits, noise / 100, (seed + 1) * 7919 + 13);
        if (crc32(textBytes(msg)) === crc32(bitsToBytes(n.received))) blip("tcp");
        else thud();
    }

    return (
        <div className="space-y-3 text-[#e2e8f0]">
            <p className="text-sm">A cable carries bits. Noise can flip some. The sender adds a CRC-32 checksum (the FCS). The receiver works it out again from what it got. If the two differ, the frame is thrown away.</p>
            <div className="flex flex-wrap items-end gap-3">
                <label className="text-sm font-semibold">
                    Message (up to 8 characters)
                    <input value={text} maxLength={8} onChange={(e) => { setText(e.target.value); setSent(false); }} className="ml-2 w-32 rounded-lg border-2 border-[#334155] bg-[#0f172a] px-2 py-1 font-mono" />
                </label>
                <label className="text-sm font-semibold">
                    Noise {noise}% of bits
                    <input type="range" min={0} max={20} value={noise} onChange={(e) => setNoise(Number(e.target.value))} className="ml-2 align-middle" />
                </label>
                <button type="button" onClick={send} className="min-h-10 rounded-full bg-[#4ade80] px-5 font-semibold text-[#0f172a]">
                    ⚡ Send it
                </button>
            </div>
            {sent ? (
                <div className="space-y-2 rounded-xl bg-[#0f172a] p-3 font-mono text-[12.5px]">
                    <p className="text-[#94a3b8]">Sent bits</p>
                    <p className="break-all">{bits.replace(/(.{8})/g, "$1 ")}</p>
                    <p className="text-[#94a3b8]">Received bits (flipped bits in red)</p>
                    <p className="break-all">
                        {[...received].map((b, i) => (
                            <span key={i} className={flippedSet.has(i) ? "rounded bg-[#7f1d1d] px-px text-[#fecaca]" : ""}>
                                {b}
                                {i % 8 === 7 ? " " : ""}
                            </span>
                        ))}
                    </p>
                    <p>
                        <span className="text-[#94a3b8]">Receiver reads: </span>
                        {JSON.stringify(bitsToText(received))} <span className="text-[#94a3b8]">(sent {JSON.stringify(msg)})</span>
                    </p>
                    <p>
                        <span className="text-[#94a3b8]">FCS sent: </span>
                        {hex32(crc32(textBytes(msg)))} <span className="text-[#94a3b8]">· recomputed: </span>
                        {hex32(crc32(bitsToBytes(received)))}
                    </p>
                    <p className={okFcs ? "text-[#86efac]" : "text-[#fca5a5]"}>{flipped.length === 0 ? "✅ No bit flipped. The frame is accepted." : okFcs ? "✅ Accepted." : `❌ ${flipped.length} bit${flipped.length === 1 ? "" : "s"} flipped. The checksums differ, so the frame is dropped. The sender will have to try again (TCP does that for it).`}</p>
                </div>
            ) : (
                <p className="text-sm text-[#94a3b8]">Press Send. Try 0% noise, then 5%, then 20%.</p>
            )}
        </div>
    );
}
