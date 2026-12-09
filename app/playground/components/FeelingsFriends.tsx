"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ACTIVITIES, FEELINGS, GROWN_UP_NOTE, GROWN_UP_TITLE, UI, WORLDS, type Activity } from "../feelings-friends/data";
import { EMPTY, addDiaryEntry, completeActivity, deleteDiary, loadSaved, persist, type DiaryEntry, type Saved } from "../feelings-friends/diary";
import { pop, speak, stopSpeaking } from "./feelings/audio";
import { FeelingBuddy } from "./feelings/Buddy";
import { BreathView, CornerView, CountView, DiaryView, MakerView, NameView, QuizView, SqueezeView, ThermoView, type Ctx } from "./feelings/Views";

const noopSubscribe = () => () => {};

export default function FeelingsFriends() {
    const [saved, setSaved] = useState<Saved>(EMPTY);
    // the newest saved data, so two changes in one tap (save a diary page, then finish) never overwrite each other
    const latest = useRef<Saved>(EMPTY);
    const [loaded, setLoaded] = useState(false);
    const [openId, setOpenId] = useState<string | null>(null);
    const [reward, setReward] = useState<string | null>(null);
    const canSpeak = useSyncExternalStore(
        noopSubscribe,
        () => "speechSynthesis" in window,
        () => false,
    );

    useEffect(() => {
        const t = setTimeout(() => {
            const s = loadSaved(localStorage);
            latest.current = s;
            setSaved(s);
            setLoaded(true);
        }, 0);
        return () => clearTimeout(t);
    }, []);

    const update = (change: (s: Saved) => Saved) => {
        const next = change(latest.current);
        latest.current = next;
        setSaved(next);
        persist(localStorage, next);
    };

    const voice = saved.voice && canSpeak;
    const ctx: Ctx = {
        sound: saved.sound,
        canSpeak,
        say: (t) => speak(t),
        auto: (t) => {
            if (voice) speak(t);
        },
    };

    const activity = ACTIVITIES.find((a) => a.id === openId) ?? null;

    const open = (id: string) => {
        stopSpeaking();
        setReward(null);
        setOpenId(id);
    };
    const close = () => {
        stopSpeaking();
        setOpenId(null);
        setReward(null);
    };
    const finish = () => {
        if (!openId) return;
        const r = completeActivity(latest.current, openId);
        if (r.sticker) {
            update(() => r.saved);
            setReward(r.sticker);
            pop(saved.sound);
        } else {
            setReward((x) => x ?? "done");
        }
    };
    const nextActivity = () => {
        const i = ACTIVITIES.findIndex((a) => a.id === openId);
        const n = ACTIVITIES[i + 1];
        if (n) open(n.id);
        else close();
    };

    const saveEntry = (e: DiaryEntry) => update((s) => addDiaryEntry(s, e));
    const clearDiary = () => update((s) => deleteDiary(s));

    const toggles = (
        <div className="flex gap-2">
            <button
                type="button"
                onClick={() => update((s) => ({ ...s, sound: !s.sound }))}
                aria-pressed={saved.sound}
                className="min-h-12 rounded-full bg-white px-4 text-base font-bold text-[#334155] shadow hover:bg-[#f1f5f9]"
            >
                {saved.sound ? "🔊" : "🔇"} {saved.sound ? UI.soundOn : UI.soundOff}
            </button>
            {canSpeak && (
                <button
                    type="button"
                    onClick={() => {
                        stopSpeaking();
                        update((s) => ({ ...s, voice: !s.voice }));
                    }}
                    aria-pressed={saved.voice}
                    className="min-h-12 rounded-full bg-white px-4 text-base font-bold text-[#334155] shadow hover:bg-[#f1f5f9]"
                >
                    {saved.voice ? "🗣️" : "🤐"} {saved.voice ? UI.voiceOn : UI.voiceOff}
                </button>
            )}
        </div>
    );

    const doneCount = Object.keys(saved.done).length;

    return (
        <div className="min-h-screen bg-[#fffbeb] text-[#1e293b]">
            <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
                <div className="flex flex-wrap items-center gap-3">
                    <Link href="/playground" className="min-h-12 text-base font-semibold text-[#4338ca] hover:underline">
                        ← Playground
                    </Link>
                    <div className="ml-auto">{toggles}</div>
                </div>

                {!activity && (
                    <main className="mt-4 flex flex-col gap-8">
                        <header className="flex flex-col items-center gap-3 text-center">
                            <div className="flex w-full max-w-sm justify-center gap-1">
                                {(["happy", "calm", "excited", "worried"] as const).map((id) => (
                                    <FeelingBuddy key={id} id={id} className="w-1/4" />
                                ))}
                            </div>
                            <h1 className="text-4xl font-extrabold text-[#1e293b]">{UI.title}</h1>
                            <p className="max-w-md text-xl text-[#475569]">{UI.tagline}</p>
                        </header>

                        <section aria-label={UI.stickers} className="rounded-3xl bg-white p-4 shadow">
                            <h2 className="text-xl font-extrabold">
                                {UI.stickers} <span className="text-base font-semibold text-[#64748b]">({doneCount} of {ACTIVITIES.length})</span>
                            </h2>
                            <div className="mt-2 flex min-h-12 flex-wrap gap-2 text-4xl">
                                {saved.stickers.length === 0 ? <p className="text-base text-[#64748b]">{loaded ? UI.stickersEmpty : ""}</p> : saved.stickers.map((s, i) => <span key={i}>{s}</span>)}
                            </div>
                        </section>

                        {WORLDS.map((w) => {
                            const acts = ACTIVITIES.filter((a) => a.world === w.id);
                            return (
                                <section key={w.id} className="rounded-3xl p-4" style={{ background: w.color }}>
                                    <h2 className="text-2xl font-extrabold">
                                        {w.icon} {w.title}
                                    </h2>
                                    <p className="text-base text-[#334155]">{w.blurb}</p>
                                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                        {acts.map((a) => (
                                            <button
                                                key={a.id}
                                                type="button"
                                                onClick={() => open(a.id)}
                                                className="flex min-h-16 items-center gap-3 rounded-2xl bg-white px-4 py-3 text-left text-lg font-bold shadow transition hover:-translate-y-0.5 active:scale-95"
                                            >
                                                <span className="text-3xl">{a.icon}</span>
                                                <span className="flex-1">{a.title}</span>
                                                {saved.done[a.id] && <span aria-label="done" className="text-2xl">⭐</span>}
                                            </button>
                                        ))}
                                    </div>
                                </section>
                            );
                        })}

                        <details className="rounded-3xl bg-white p-4 shadow">
                            <summary className="min-h-12 cursor-pointer text-lg font-bold">{GROWN_UP_TITLE}</summary>
                            <div className="mt-2 flex flex-col gap-2 text-base leading-relaxed text-[#334155]">
                                {GROWN_UP_NOTE.map((p) => (
                                    <p key={p}>{p}</p>
                                ))}
                            </div>
                        </details>
                    </main>
                )}

                {activity && (
                    <main className="mt-4 flex flex-col gap-5 rounded-3xl bg-white p-5 shadow">
                        <div className="flex flex-wrap items-center gap-3">
                            <button type="button" onClick={close} className="min-h-12 rounded-full bg-[#e0e7ff] px-4 text-base font-bold text-[#3730a3]">
                                ← {UI.back}
                            </button>
                            <h1 className="text-2xl font-extrabold">
                                {activity.icon} {activity.title}
                            </h1>
                        </div>
                        <ActivityBody key={activity.id} activity={activity} ctx={ctx} onDone={finish} entries={saved.diary} onSave={saveEntry} onDelete={clearDiary} />
                        {reward && (
                            <div className="flex flex-col items-center gap-3 rounded-3xl bg-[#fef9c3] p-5 text-center" role="status">
                                {reward !== "done" ? <span className="text-7xl">{reward}</span> : <span className="text-6xl">⭐</span>}
                                <p className="text-2xl font-extrabold">{UI.done}</p>
                                {reward !== "done" && <p className="text-lg">{UI.gotSticker}</p>}
                                <div className="flex flex-wrap justify-center gap-3">
                                    <button type="button" onClick={nextActivity} className="min-h-14 rounded-2xl bg-[#6366f1] px-5 py-3 text-lg font-bold text-white">
                                        {UI.next}
                                    </button>
                                    <button type="button" onClick={close} className="min-h-14 rounded-2xl border-4 border-[#e2e8f0] bg-white px-5 py-3 text-lg font-bold">
                                        {UI.back}
                                    </button>
                                </div>
                            </div>
                        )}
                    </main>
                )}
                <p className="mt-6 text-center text-sm text-[#64748b]">
                    {FEELINGS.length} feelings. Saved on this device only.
                </p>
            </div>
        </div>
    );
}

function ActivityBody({
    activity, ctx, onDone, entries, onSave, onDelete,
}: {
    activity: Activity;
    ctx: Ctx;
    onDone: () => void;
    entries: DiaryEntry[];
    onSave: (e: DiaryEntry) => void;
    onDelete: () => void;
}) {
    switch (activity.kind) {
        case "name":
        case "pick":
            return <NameView activity={activity} ctx={ctx} onDone={onDone} />;
        case "maker":
            return <MakerView activity={activity} ctx={ctx} onDone={onDone} />;
        case "quiz":
            return <QuizView activity={activity} ctx={ctx} onDone={onDone} />;
        case "thermo":
            return <ThermoView activity={activity} ctx={ctx} onDone={onDone} />;
        case "breath":
            return <BreathView activity={activity} ctx={ctx} onDone={onDone} />;
        case "count5":
            return <CountView activity={activity} ctx={ctx} onDone={onDone} />;
        case "squeeze":
            return <SqueezeView activity={activity} ctx={ctx} onDone={onDone} />;
        case "corner":
            return <CornerView activity={activity} ctx={ctx} onDone={onDone} />;
        case "diary":
            return <DiaryView ctx={ctx} entries={entries} onSave={onSave} onDelete={onDelete} onDone={onDone} />;
    }
}
