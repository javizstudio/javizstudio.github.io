"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { KIT_NOTE, LAB_KEY, kitFiles, mergeIntoLab, phaserSnippet, planLabMerge, type AssetMap } from "../../svg-art-studio/library";
import { copyText, download, downloadText, svgToPng } from "./browser";

/** Starter kit (files, sprite sheet PNG, Phaser snippet) and sending art to the Game Engine Lab */
export default function ExportPanel({ assets }: { assets: AssetMap }) {
    const [scale, setScale] = useState(1);
    const [msg, setMsg] = useState("");
    const [lab, setLab] = useState<{ ok: boolean; text: string; sent?: string[]; skipped?: Array<{ lab: string; why: string }> } | null>(null);
    const files = useMemo(() => kitFiles(assets), [assets]);
    const snippet = useMemo(() => phaserSnippet(assets, scale), [assets, scale]);
    const plan = useMemo(() => planLabMerge(assets), [assets]);

    const say = (t: string) => {
        setMsg(t);
        setTimeout(() => setMsg(""), 3000);
    };

    async function pngOf(svg: string, file: string) {
        const b = await svgToPng(svg, scale);
        if (!b) return say("That picture is too big for a PNG at this scale. Pick a smaller scale.");
        download(file, b);
    }

    function downloadAllSvg() {
        files.forEach((f, i) => setTimeout(() => downloadText(f.file, f.svg), i * 250));
    }
    async function downloadAllPng() {
        for (const [i, f] of files.entries()) {
            const b = await svgToPng(f.svg, scale);
            if (b) setTimeout(() => download(f.file.replace(/\.svg$/, ".png"), b), i * 250);
        }
    }

    function sendToLab() {
        let raw: string | null = null;
        try {
            raw = localStorage.getItem(LAB_KEY);
        } catch {
            setLab({ ok: false, text: "This browser does not allow saving here." });
            return;
        }
        const r = mergeIntoLab(raw, plan);
        if (!r.ok) {
            setLab({ ok: false, text: r.error });
            return;
        }
        if (!r.sent.length) {
            setLab({ ok: false, text: "Nothing could be sent yet. Draw the coin, enemy, player, platform tile or sky first.", skipped: r.skipped });
            return;
        }
        try {
            localStorage.setItem(LAB_KEY, r.json);
        } catch {
            setLab({ ok: false, text: "Could not save. The browser storage may be full." });
            return;
        }
        setLab({ ok: true, text: "Done. The Game Engine Lab keeps its steps and stars. Open it to see your art in its games.", sent: r.sent, skipped: r.skipped });
    }

    return (
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
            <section className="card-pop p-4">
                <h2 className="text-xl font-bold">🧪 Send to the Game Engine Lab</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                    The <Link href="/playground/game-engine-lab" className="font-semibold text-primary underline">Game Engine Lab</Link> teaches Phaser. It can use your art in its lessons. This adds your pictures to its saved art. Its steps and stars are never changed. Only pictures with the size the lab expects are sent.
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                        <h3 className="text-sm font-bold">Will be sent</h3>
                        {plan.send.length ? (
                            <ul className="mt-1 space-y-1 text-sm">
                                {plan.send.map((s) => (
                                    <li key={s.lab}>
                                        ✅ <code>{s.lab}</code> from your {s.from} ({s.w}×{s.h})
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="mt-1 text-sm text-muted-foreground">Nothing yet. Draw some assets first.</p>
                        )}
                    </div>
                    <div>
                        <h3 className="text-sm font-bold">Will be skipped</h3>
                        <ul className="mt-1 space-y-1 text-sm text-muted-foreground">
                            {plan.skipped.map((s) => (
                                <li key={s.lab}>
                                    ⏭ <code>{s.lab}</code>: {s.why}
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>
                <button type="button" onClick={sendToLab} disabled={!plan.send.length} className="btn-chunky btn-chunky-primary mt-3 disabled:opacity-50">
                    🧪 Send {plan.send.length} to the lab
                </button>
                {lab && (
                    <div role="status" aria-live="polite" className={`mt-3 rounded-xl px-3 py-2 text-sm ${lab.ok ? "bg-mint/30" : "bg-coral/25"}`}>
                        <p className="font-semibold">{lab.ok ? "✅" : "⚠"} {lab.text}</p>
                        {lab.sent && <p className="mt-1">Sent: {lab.sent.join(", ")}.</p>}
                        {lab.skipped && lab.sent && <p className="mt-1">Skipped: {lab.skipped.map((s) => s.lab).join(", ")} (sizes or names do not match, see above).</p>}
                    </div>
                )}
            </section>

            <section className="card-pop p-4">
                <h2 className="text-xl font-bold">🎁 Download a starter kit</h2>
                <p className="mt-1 text-sm text-muted-foreground">Files for your own game, one by one (no zip). Your browser may ask to allow several downloads.</p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                    <label className="flex items-center gap-1 font-semibold">
                        PNG scale
                        <select value={scale} onChange={(e) => setScale(Number(e.target.value))} className="rounded border-2 border-border bg-card px-1 py-0.5">
                            {[1, 2, 4, 8].map((s) => (
                                <option key={s} value={s}>
                                    {s}×
                                </option>
                            ))}
                        </select>
                    </label>
                    <button type="button" disabled={!files.length} onClick={downloadAllSvg} className="rounded-full border-2 border-border bg-card px-3 py-1 font-semibold hover:bg-accent disabled:opacity-50">
                        ⬇ All .svg
                    </button>
                    <button type="button" disabled={!files.length} onClick={() => void downloadAllPng()} className="rounded-full border-2 border-border bg-card px-3 py-1 font-semibold hover:bg-accent disabled:opacity-50">
                        ⬇ All .png
                    </button>
                    {assets.player && (
                        <button type="button" onClick={() => void pngOf(assets.player!, "player.png")} className="rounded-full border-2 border-border bg-card px-3 py-1 font-semibold hover:bg-accent">
                            🎞 Sprite sheet PNG
                        </button>
                    )}
                    <span aria-live="polite" className="text-[#b45309]">
                        {msg}
                    </span>
                </div>
                {files.length ? (
                    <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                        {files.map((f) => (
                            <li key={f.file} className="flex items-center justify-between gap-2 rounded-xl bg-background px-3 py-2 text-sm">
                                <span>
                                    {f.info.icon} <code>{f.file}</code>
                                </span>
                                <span className="flex gap-1">
                                    <button type="button" onClick={() => downloadText(f.file, f.svg)} className="rounded-full border-2 border-border px-2 py-0.5 text-xs font-semibold hover:bg-accent">
                                        .svg
                                    </button>
                                    <button type="button" onClick={() => void pngOf(f.svg, f.file.replace(/\.svg$/, ".png"))} className="rounded-full border-2 border-border px-2 py-0.5 text-xs font-semibold hover:bg-accent">
                                        .png
                                    </button>
                                </span>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="mt-3 text-sm text-muted-foreground">Draw some assets to fill the kit.</p>
                )}
                <h3 className="mt-4 text-sm font-bold">Phaser code for preload() and create()</h3>
                <pre className="mt-1 overflow-x-auto rounded-xl bg-[#0f172a] p-3 text-xs text-[#e2e8f0]">{snippet}</pre>
                <button
                    type="button"
                    onClick={async () => say((await copyText(snippet)) ? "📋 Copied." : "Could not copy. Select the code by hand.")}
                    className="mt-2 rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent"
                >
                    📋 Copy the code
                </button>
                <p className="mt-3 rounded-xl bg-background px-3 py-2 text-sm">📁 {KIT_NOTE}</p>
            </section>
        </div>
    );
}
