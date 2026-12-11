"use client";

import { useState } from "react";
import type { Body } from "../../stay-safe/activities";
import { COUNTRIES, SERVICE_NAME, type Country, type Service } from "../../stay-safe/countries";
import type { Move, Result, State } from "../../stay-safe/engine";
import { pressKey } from "../../stay-safe/phone";
import { keyBeep, ring } from "../../stay-safe/sound";
import { Pip } from "./Guide";
import { PhoneView } from "./PhoneView";
import { ChooseView } from "./Views";

const SERVICE_ICON: Record<Service, string> = { fire: "🚒", ambulance: "🚑", police: "🚓" };

/** The pretend phone and, for a full practice call, the pretend operator */
export function PhoneGame({ body, country, state, onMove, activityId }: { body: Extract<Body, { kind: "phone-dial" | "phone-call" }>; country: Country; state: State; onMove: (m: Move) => Result; activityId: string }) {
    const [digits, setDigits] = useState("");
    const [status, setStatus] = useState("Pretend only");
    const [peek, setPeek] = useState(false);
    const [wrongId, setWrongId] = useState<string | null>(null);

    const dialling = body.kind === "phone-dial";
    const need: Service | null = dialling ? (body.needs[state.done.length] ?? null) : state.done.length === 0 ? body.need : null;
    const inCall = !dialling && state.done.length > 0;
    const round = !dialling && inCall ? body.rounds[state.done.length - 1] : undefined;

    const call = () => {
        const r = onMove({ id: digits });
        if (r.ok) {
            ring();
            setStatus(dialling ? "Well done!" : "Ringing...");
        } else {
            setStatus("Try again");
        }
        if (!r.ok || dialling) setDigits("");
    };

    return (
        <div className="flex flex-col gap-4">
            <p className="rounded-xl border-2 border-[#facc15] bg-[#fefce8] p-3 text-center text-sm font-bold text-[#713f12]">This phone is pretend. It never calls anyone. Only call a real number in a real emergency.</p>
            <div className="grid items-start gap-4 md:grid-cols-2">
                <PhoneView
                    digits={digits}
                    status={status}
                    disabled={inCall}
                    onKey={(k) => {
                        keyBeep();
                        setDigits((d) => pressKey(d, k));
                    }}
                    onCall={call}
                />
                <div className="flex flex-col gap-3">
                    {need && (
                        <p className="rounded-2xl border-2 border-border bg-card p-4 text-center text-xl font-extrabold">
                            <span className="text-4xl" aria-hidden>
                                {SERVICE_ICON[need]}
                            </span>
                            <br />
                            You need {SERVICE_NAME[need]}.
                        </p>
                    )}
                    {inCall && round && (
                        <div className="flex flex-col gap-3">
                            <div className="flex items-start gap-3 rounded-2xl border-2 border-[#10b981] bg-[#ecfdf5] p-3">
                                <span className="text-4xl" aria-hidden>
                                    🎧
                                </span>
                                <p className="text-lg font-bold text-[#064e3b]">{round.prompt}</p>
                            </div>
                            <ChooseView
                                round={round}
                                seed={activityId}
                                wrongId={wrongId}
                                onPick={(id) => {
                                    const r = onMove({ id });
                                    setWrongId(r.ok ? null : id);
                                    setStatus(r.ok ? "On the line" : "Try again");
                                }}
                            />
                        </div>
                    )}
                    {!inCall && (
                        <>
                            <button type="button" onClick={() => setPeek((p) => !p)} className="btn-chunky">
                                {peek ? "Hide" : "Show"} the number card
                            </button>
                            {peek && (
                                <div className="rounded-2xl border-2 border-border bg-card p-3 text-sm">
                                    <p className="mb-1 font-extrabold">
                                        {country.flag} {country.name}
                                    </p>
                                    <ul>
                                        {country.numbers.map((n) => (
                                            <li key={n.digits}>
                                                <span className="font-mono text-lg font-extrabold">{n.digits}</span> {n.note}
                                            </li>
                                        ))}
                                    </ul>
                                    <p className="mt-2 text-xs text-muted-foreground">Other places: {COUNTRIES.filter((c) => c.id !== country.id).map((c) => `${c.flag} ${c.numbers.map((n) => n.digits).join(" or ")}`).join("  ")}</p>
                                </div>
                            )}
                        </>
                    )}
                    <div className="hidden items-center gap-2 md:flex">
                        <Pip className="size-16" mood="think" />
                        <p className="text-sm font-semibold text-muted-foreground">Take a breath. Press the numbers slowly.</p>
                    </div>
                </div>
            </div>
        </div>
    );
}
