"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { decodeBeat, emptyGrid, encodeBeat, pat, ROWS, toggleCell, type Grid } from "../../beat-maker/grid";
import { defaultMix, rowGains, type Channel } from "../../beat-maker/mix";
import { MAX_SAVED, type Progress, type SavedBeat } from "./store";
import { gridPlayer, type Player } from "./usePlayer";
import { Mixer } from "./Mixer";
import { SequencerGrid } from "./SequencerGrid";
import { Transport } from "./Transport";

const STARTER = pat({ kick: [0, 8], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14] });
const ALL_ROWS = ROWS.map((r) => r.id);

export function FreePlay({ player, progress, setProgress, onBack }: { player: Player; progress: Progress; setProgress: (f: (p: Progress) => Progress) => void; onBack: () => void }) {
    const first = useMemo(() => {
        const d = progress.draft ? decodeBeat(progress.draft) : null;
        return d && d.ok ? d.beat : { grid: STARTER, bpm: 100, swing: 0 };
        // only the first value matters: this is the starting beat
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const [grid, setGrid] = useState<Grid>(first.grid);
    const [bpm, setBpm] = useState(first.bpm);
    const [swing, setSwing] = useState(first.swing);
    const [mix, setMix] = useState<Channel[]>(() => defaultMix(ROWS.length));
    const [name, setName] = useState("");
    const [loadText, setLoadText] = useState("");
    const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
    const live = useRef(grid);
    const { setGains, setTempo, start, stop, eng, playing, step } = player;

    useEffect(() => {
        live.current = grid;
    }, [grid]);
    useEffect(() => {
        setGains(rowGains(mix));
    }, [mix, setGains]);
    useEffect(() => {
        if (playing) setTempo(bpm, swing);
    }, [bpm, swing, playing, setTempo]);
    useEffect(() => {
        const g = ROWS.map(() => 0.8);
        return () => {
            stop();
            setGains(g);
        };
    }, [stop, setGains]);

    const code = useMemo(() => encodeBeat({ grid, bpm, swing }), [grid, bpm, swing]);
    // keep the beat for next time (a short delay, so dragging a slider does not write on every move)
    useEffect(() => {
        const t = setTimeout(() => setProgress((p) => (p.draft === code ? p : { ...p, draft: code })), 400);
        return () => clearTimeout(t);
    }, [code, setProgress]);

    function toggle(row: number, s: number) {
        setGrid((g) => toggleCell(g, row, s));
        // a tiny preview when stopped, so you can hear what you pick
        if (!playing && !grid[row][s]) {
            const e = eng();
            e.voice(row, e.now, 0.9);
        }
    }

    function play() {
        if (playing) stop();
        else start(gridPlayer(() => live.current), bpm, swing);
    }

    function copy() {
        void navigator.clipboard?.writeText(code).then(
            () => setNote({ ok: true, text: "Code copied. Send it to a friend!" }),
            () => setNote({ ok: false, text: "Could not copy. Select the code and copy it by hand." }),
        );
    }

    function load() {
        const r = decodeBeat(loadText);
        if (!r.ok) return setNote({ ok: false, text: r.error });
        setGrid(r.beat.grid);
        setBpm(r.beat.bpm);
        setSwing(r.beat.swing);
        setLoadText("");
        setNote({ ok: true, text: "Beat loaded. Press Play!" });
    }

    function save() {
        if (progress.saved.length >= MAX_SAVED) return setNote({ ok: false, text: `You can keep ${MAX_SAVED} beats. Delete one first.` });
        const label = name.trim().slice(0, 24) || `Beat ${progress.saved.length + 1}`;
        const entry: SavedBeat = { id: `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`, name: label, code };
        setProgress((p) => (p.saved.length >= MAX_SAVED ? p : { ...p, saved: [...p.saved, entry] }));
        setName("");
        setNote({ ok: true, text: `Saved "${label}".` });
    }

    function open(b: SavedBeat) {
        const r = decodeBeat(b.code);
        if (!r.ok) return setNote({ ok: false, text: "This saved beat is broken." });
        setGrid(r.beat.grid);
        setBpm(r.beat.bpm);
        setSwing(r.beat.swing);
        setNote({ ok: true, text: `Opened "${b.name}".` });
    }

    return (
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-3 py-5">
            <header className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={onBack} className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    ← All levels
                </button>
                <h1 className="text-2xl font-extrabold">🎛 Free play</h1>
                <p className="text-sm text-muted-foreground">Tap the cells and make your own beat.</p>
            </header>
            <Transport playing={playing} onPlay={play} bpm={bpm} onBpm={setBpm} swing={swing} onSwing={setSwing} master={progress.master} onMaster={(v) => setProgress((p) => ({ ...p, master: v }))} muted={progress.muted} onMute={() => setProgress((p) => ({ ...p, muted: !p.muted }))} />
            <div className="card-pop overflow-x-auto p-3">
                <div className="min-w-[520px]">
                    <SequencerGrid rows={ALL_ROWS} grid={grid} step={step} onToggle={toggle} label="Free play beat grid" />
                </div>
            </div>
            <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setGrid(emptyGrid())} className="rounded-full border-2 border-border bg-card px-4 py-1 font-semibold hover:bg-accent">
                    🧹 Clear
                </button>
                <button type="button" onClick={() => setGrid(STARTER)} className="rounded-full border-2 border-border bg-card px-4 py-1 font-semibold hover:bg-accent">
                    🥁 Start with a rock beat
                </button>
            </div>
            <Mixer mix={mix} onChange={(i, patch) => setMix((m) => m.map((c, k) => (k === i ? { ...c, ...patch } : c)))} />

            <section className="card-pop grid gap-4 p-4 md:grid-cols-2">
                <div>
                    <h2 className="text-lg font-bold">💾 My beats ({progress.saved.length} of {MAX_SAVED})</h2>
                    <div className="mt-2 flex gap-2">
                        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder="Name your beat" aria-label="Beat name" className="min-w-0 flex-1 rounded-lg border-2 border-border bg-background px-3 py-1" />
                        <button type="button" onClick={save} className="rounded-full border-2 border-[#0f172a] bg-[#f97316] px-4 py-1 font-bold text-white">
                            Save
                        </button>
                    </div>
                    {progress.saved.length === 0 && <p className="mt-2 text-sm text-muted-foreground">Nothing saved yet.</p>}
                    <ul className="mt-2 flex flex-col gap-1">
                        {progress.saved.map((b) => (
                            <li key={b.id} className="flex items-center gap-2 rounded-xl border-2 border-border bg-card px-3 py-1">
                                <span className="min-w-0 flex-1 truncate font-semibold">{b.name}</span>
                                <button type="button" onClick={() => open(b)} className="rounded-full border-2 border-border px-3 text-sm font-semibold hover:bg-accent">
                                    Open
                                </button>
                                <button type="button" onClick={() => setProgress((p) => ({ ...p, saved: p.saved.filter((x) => x.id !== b.id) }))} aria-label={`Delete ${b.name}`} className="rounded-full border-2 border-border px-2 text-sm hover:bg-accent">
                                    🗑
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
                <div>
                    <h2 className="text-lg font-bold">🔗 Share a beat</h2>
                    <p className="text-sm text-muted-foreground">This code is your beat. Send it to a friend, or paste a friend&apos;s code below.</p>
                    <div className="mt-2 flex gap-2">
                        <input readOnly value={code} onFocus={(e) => e.currentTarget.select()} aria-label="Your beat code" className="min-w-0 flex-1 rounded-lg border-2 border-border bg-background px-3 py-1 font-mono text-xs" />
                        <button type="button" onClick={copy} className="rounded-full border-2 border-border bg-card px-4 py-1 font-semibold hover:bg-accent">
                            Copy
                        </button>
                    </div>
                    <div className="mt-3 flex gap-2">
                        <input value={loadText} onChange={(e) => setLoadText(e.target.value)} placeholder="Paste a code, like BM1-…" aria-label="Beat code to load" className="min-w-0 flex-1 rounded-lg border-2 border-border bg-background px-3 py-1 font-mono text-xs" />
                        <button type="button" onClick={load} className="rounded-full border-2 border-[#0f172a] bg-[#0ea5e9] px-4 py-1 font-bold text-white">
                            Load
                        </button>
                    </div>
                    {note && (
                        <p role="status" className={`mt-2 text-sm font-semibold ${note.ok ? "text-[#15803d]" : "text-[#b91c1c]"}`}>
                            {note.text}
                        </p>
                    )}
                </div>
            </section>
        </div>
    );
}
