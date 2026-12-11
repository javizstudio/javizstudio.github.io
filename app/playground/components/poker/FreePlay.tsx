"use client";

import { useMemo, useState } from "react";
import { analyse, type Decision } from "../../poker-school/analysis";
import { PROFILES, playBots } from "../../poker-school/bots";
import { cardsPretty } from "../../poker-school/cards";
import { act, legal, newHand, potOf, sizeTo, type Action, type BotStyle, type Hand, type LogEntry, type Style } from "../../poker-school/table";
import { chimeSound, chipSound, flipSound } from "../../poker-school/sound";
import HandAnalysis, { EquityBar } from "./Analysis";
import TableView from "./TableView";

type Mode = "hu" | "six";
type Played = { no: number; hand: Hand; decisions: Decision[]; names: string[]; seed: number };

const START_STACK = 1000;
const SB = 5;
const BB = 10;
const SIX_STYLES: Style[] = ["human", "tight-passive", "loose-aggressive", "calling-station", "tag", "tag"];

function namesFor(styles: Style[]): string[] {
    const seen: Record<string, number> = {};
    return styles.map((s) => {
        if (s === "human") return "You";
        const base = PROFILES[s as BotStyle].name;
        seen[base] = (seen[base] ?? 0) + 1;
        return seen[base] > 1 ? `${base} 2` : base;
    });
}

function logText(e: LogEntry, names: string[]): string {
    const who = names[e.seat];
    switch (e.what) {
        case "post":
            return `${who} posts ${e.amount}`;
        case "fold":
            return `${who} folds`;
        case "check":
            return `${who} checks`;
        case "call":
            return `${who} calls ${e.amount}${e.allIn ? " (all-in)" : ""}`;
        case "bet":
            return `${who} bets ${e.amount}${e.allIn ? " (all-in)" : ""}`;
        default:
            return `${who} raises to ${e.amount}${e.allIn ? " (all-in)" : ""}`;
    }
}

function HandLog({ p }: { p: Played }) {
    const h = p.hand;
    const streets = ["preflop", "flop", "turn", "river"] as const;
    return (
        <div className="flex flex-col gap-1 text-sm">
            <p>
                Your cards: <b>{cardsPretty(h.seats[0].hole)}</b>
            </p>
            {streets.map((s) => {
                const items = h.log.filter((e) => e.street === s);
                const cards = s === "flop" ? h.board.slice(0, 3) : s === "turn" ? h.board.slice(3, 4) : s === "river" ? h.board.slice(4, 5) : [];
                if (!items.length && !cards.length) return null;
                return (
                    <div key={s}>
                        <p className="font-semibold capitalize">
                            {s} {cards.length ? <span className="font-normal">{cardsPretty(cards)}</span> : null}
                        </p>
                        <ul className="ml-4 list-disc">
                            {items.map((e, k) => (
                                <li key={k}>{logText(e, p.names)}</li>
                            ))}
                        </ul>
                    </div>
                );
            })}
            {h.result && (
                <p className="font-semibold">
                    {h.result.showdown ? "Showdown. " : ""}
                    {Object.entries(h.result.won)
                        .filter(([, v]) => v > 0)
                        .map(([id, v]) => `${p.names[Number(id)]} wins ${v}`)
                        .join(", ")}
                    .
                </p>
            )}
        </div>
    );
}

export default function FreePlay() {
    const [mode, setMode] = useState<Mode>("hu");
    const [opp, setOpp] = useState<BotStyle>("tag");
    const [base] = useState(() => Math.floor(Math.random() * 2 ** 30));
    const [started, setStarted] = useState(false);
    const [styles, setStyles] = useState<Style[]>([]);
    const [button, setButton] = useState(0);
    const [handNo, setHandNo] = useState(0);
    const [hand, setHand] = useState<Hand | null>(null);
    const [decisions, setDecisions] = useState<Decision[]>([]);
    const [history, setHistory] = useState<Played[]>([]);
    const [tab, setTab] = useState<"history" | "analysis">("analysis");
    const [open, setOpen] = useState<number | null>(null);
    const [raiseTo, setRaiseTo] = useState(0);
    const [coach, setCoach] = useState(false);
    const [rebuys, setRebuys] = useState(0);

    const names = useMemo(() => namesFor(styles), [styles]);

    function begin(st: Style[], stk: number[], btn: number, no: number) {
        const seed = base + no * 7919;
        let h = newHand({ stacks: stk, names: namesFor(st), styles: st, button: btn, sb: SB, bb: BB, seed });
        h = playBots(h, 0, seed + 1);
        flipSound();
        setHand(h);
        setDecisions([]);
        setHandNo(no);
        setButton(btn);
        const l = legal(h);
        if (l) setRaiseTo(l.minTo);
        if (h.done) finishHand(h, [], st, no, seed);
    }

    function finishHand(h: Hand, decs: Decision[], st: Style[], no: number, seed: number) {
        setHistory((hs) => [{ no, hand: h, decisions: decs, names: namesFor(st), seed }, ...hs].slice(0, 30));
        if ((h.result?.net[0] ?? 0) > 0) chimeSound();
        setOpen(no);
    }

    function start() {
        const st: Style[] = mode === "hu" ? ["human", opp] : SIX_STYLES;
        setStyles(st);
        setStarted(true);
        setHistory([]);
        setRebuys(0);
        begin(st, st.map(() => START_STACK), 0, 1);
    }

    function nextHand() {
        if (!hand) return;
        let rb = 0;
        const stk = hand.seats.map((s, i) => {
            if (s.stack > 0) return s.stack;
            if (i === 0) rb++;
            return START_STACK;
        });
        if (rb) setRebuys((r) => r + rb);
        begin(styles, stk, (button + 1) % stk.length, handNo + 1);
    }

    function doAction(a: Action) {
        if (!hand || hand.done) return;
        const l = legal(hand);
        if (!l || l.seat !== 0) return;
        const me = hand.seats[0];
        let action: Decision["action"];
        let amount = 0;
        if (a.type === "fold") action = "fold";
        else if (a.type === "check") action = "check";
        else if (a.type === "call") {
            action = "call";
            amount = l.toCall;
        } else {
            const to = a.type === "allin" ? l.maxTo : a.to;
            action = hand.currentBet === 0 ? "bet" : "raise";
            amount = to - me.bet;
        }
        const d: Decision = {
            handNo,
            street: hand.street as Decision["street"],
            pos: me.pos,
            hole: me.hole,
            board: hand.board.slice(),
            pot: l.pot,
            toCall: l.toCall,
            stack: me.stack,
            bb: BB,
            opponents: hand.seats.filter((s) => s.id !== 0 && !s.folded).length,
            raiseTo: Math.max(l.toCall + 1, sizeTo(hand, 0.75) - me.bet),
            action,
            amount,
        };
        const decs = [...decisions, d];
        const seed = base + handNo * 7919;
        const boardBefore = hand.board.length;
        let h = act(hand, a);
        h = playBots(h, 0, seed + 11 * (decs.length + 1));
        if (action === "call" || action === "bet" || action === "raise") chipSound();
        if (h.board.length > boardBefore) flipSound();
        setDecisions(decs);
        setHand(h);
        const nl = legal(h);
        if (nl) setRaiseTo(Math.max(nl.minTo, Math.min(nl.maxTo, nl.minTo)));
        if (h.done) finishHand(h, decs, styles, handNo, seed);
    }

    const l = hand ? legal(hand) : null;
    const myTurn = !!l && l.seat === 0;
    const coachCard = useMemo(() => {
        if (!coach || !hand || !l || l.seat !== 0) return null;
        const me = hand.seats[0];
        const d: Decision = { handNo, street: hand.street as Decision["street"], pos: me.pos, hole: me.hole, board: hand.board.slice(), pot: l.pot, toCall: l.toCall, stack: me.stack, bb: BB, opponents: hand.seats.filter((s) => s.id !== 0 && !s.folded).length, raiseTo: Math.max(l.toCall + 1, sizeTo(hand, 0.75) - me.bet), action: l.toCall === 0 ? "check" : "call", amount: l.toCall };
        return analyse(d, base + handNo);
    }, [coach, hand, l, handNo, base]);

    if (!started)
        return (
            <div className="card-pop mx-auto flex max-w-xl flex-col gap-4 p-5">
                <h2 className="text-2xl font-extrabold">🎲 Free play</h2>
                <p>
                    Play Texas Hold&apos;em for play chips against bots. Blinds are {SB}/{BB} and everyone starts with {START_STACK} chips (100 big blinds). After each hand you can see your equity and the EV of each decision.
                </p>
                <fieldset className="flex flex-col gap-2">
                    <legend className="font-semibold">Table</legend>
                    <label className="flex items-center gap-2">
                        <input type="radio" name="mode" checked={mode === "hu"} onChange={() => setMode("hu")} /> Heads-up (you against one bot)
                    </label>
                    <label className="flex items-center gap-2">
                        <input type="radio" name="mode" checked={mode === "six"} onChange={() => setMode("six")} /> 6-max (you and five bots, all four styles)
                    </label>
                </fieldset>
                {mode === "hu" && (
                    <fieldset className="flex flex-col gap-2">
                        <legend className="font-semibold">Opponent</legend>
                        {(Object.keys(PROFILES) as BotStyle[]).map((s) => (
                            <label key={s} className="flex items-start gap-2">
                                <input type="radio" name="opp" className="mt-1" checked={opp === s} onChange={() => setOpp(s)} />
                                <span>
                                    {PROFILES[s].emoji} <b>{PROFILES[s].name}</b>: {PROFILES[s].blurb}
                                </span>
                            </label>
                        ))}
                    </fieldset>
                )}
                <button type="button" onClick={start} className="self-start rounded-xl bg-primary px-5 py-2 text-lg font-bold text-primary-foreground">
                    Deal me in
                </button>
            </div>
        );

    if (!hand) return null;
    const me = hand.seats[0];
    const net = hand.result?.net[0];
    const pot = potOf(hand);
    const maxTo = l?.maxTo ?? 0;
    const minTo = l?.minTo ?? 0;
    const to = Math.max(minTo, Math.min(maxTo, raiseTo));
    const sel = history.find((p) => p.no === open) ?? history[0];
    const presets: [string, number][] = l && l.canRaise ? [["½ pot", 0.5], ["¾ pot", 0.75], ["Pot", 1]] : [];
    return (
        <div className="flex flex-col gap-3">
            <TableView hand={hand} names={names} />
            <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="rounded-full border-2 border-border bg-card px-3 py-0.5 font-bold">Hand #{handNo}</span>
                <span className="rounded-full border-2 border-border bg-card px-3 py-0.5 font-bold">
                    Your stack: {me.stack}
                </span>
                {rebuys > 0 && <span className="text-muted-foreground">You rebought {rebuys} time(s). Play chips are free.</span>}
                <label className="ml-auto flex items-center gap-1">
                    <input type="checkbox" checked={coach} onChange={(e) => setCoach(e.target.checked)} /> Coach: show my equity
                </label>
            </div>
            {myTurn && l && (
                <div className="card-pop flex flex-col gap-3 p-3">
                    <p className="font-semibold">
                        Your turn. Pot {pot}. {l.toCall > 0 ? `${l.toCall} to call.` : "You can check."}
                        {l.toCall > 0 && (
                            <span className="font-normal text-muted-foreground">
                                {" "}
                                You need {Math.round((l.toCall / (l.pot + l.toCall)) * 100)}% equity.
                            </span>
                        )}
                    </p>
                    {coachCard && (
                        <div className="flex flex-col gap-1">
                            <EquityBar equity={coachCard.equity} needed={coachCard.needed} />
                            <p className="text-xs text-muted-foreground">Against random hands. Real opponents who bet are stronger than that.</p>
                        </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => doAction({ type: "fold" })} className="rounded-xl bg-[#b91c1c] px-4 py-2 font-bold text-white">
                            Fold
                        </button>
                        {l.canCheck ? (
                            <button type="button" onClick={() => doAction({ type: "check" })} className="rounded-xl bg-[#0369a1] px-4 py-2 font-bold text-white">
                                Check
                            </button>
                        ) : (
                            <button type="button" onClick={() => doAction({ type: "call" })} className="rounded-xl bg-[#15803d] px-4 py-2 font-bold text-white">
                                Call {l.toCall}
                            </button>
                        )}
                        {l.canRaise && (
                            <button type="button" onClick={() => doAction(to >= maxTo ? { type: "allin" } : { type: "raise", to })} className="rounded-xl bg-[#b45309] px-4 py-2 font-bold text-white">
                                {to >= maxTo ? `All-in ${maxTo}` : `${hand.currentBet === 0 ? "Bet" : "Raise to"} ${to}`}
                            </button>
                        )}
                    </div>
                    {l.canRaise && (
                        <div className="flex flex-col gap-1">
                            <input type="range" min={minTo} max={maxTo} step={1} value={to} onChange={(e) => setRaiseTo(Number(e.target.value))} aria-label="Bet size" disabled={minTo >= maxTo} />
                            <div className="flex flex-wrap gap-1 text-sm">
                                {presets.map(([name, f]) => (
                                    <button key={name} type="button" onClick={() => setRaiseTo(sizeTo(hand, f))} className="rounded-lg border-2 border-border px-2 py-0.5 font-semibold hover:bg-accent">
                                        {name}
                                    </button>
                                ))}
                                <button type="button" onClick={() => setRaiseTo(maxTo)} className="rounded-lg border-2 border-border px-2 py-0.5 font-semibold hover:bg-accent">
                                    All-in
                                </button>
                                <span className="ml-auto text-muted-foreground">
                                    min {minTo} · {(to / BB).toFixed(1)} big blinds
                                </span>
                            </div>
                        </div>
                    )}
                </div>
            )}
            {hand.done && (
                <div className="card-pop flex flex-wrap items-center gap-3 p-3">
                    <p className="font-bold">{net === undefined ? "" : net > 0 ? `🎉 You won ${net} chips.` : net < 0 ? `You lost ${-net} chips.` : "You broke even."}</p>
                    <button type="button" onClick={nextHand} className="rounded-xl bg-primary px-4 py-2 font-bold text-primary-foreground">
                        Next hand
                    </button>
                    <button type="button" onClick={() => setStarted(false)} className="rounded-xl border-2 border-border bg-card px-4 py-2 font-bold hover:bg-accent">
                        Change table
                    </button>
                </div>
            )}
            <div className="card-pop flex flex-col gap-3 p-3">
                <div className="flex gap-2">
                    {(["analysis", "history"] as const).map((t) => (
                        <button key={t} type="button" onClick={() => setTab(t)} className={`rounded-xl border-2 px-3 py-1 font-bold ${tab === t ? "border-primary bg-primary/10" : "border-border bg-card"}`}>
                            {t === "analysis" ? "Analysis" : "Hand history"}
                        </button>
                    ))}
                    {history.length > 0 && (
                        <select value={sel?.no ?? ""} onChange={(e) => setOpen(Number(e.target.value))} className="ml-auto rounded-xl border-2 border-border bg-card px-2" aria-label="Choose a hand">
                            {history.map((p) => (
                                <option key={p.no} value={p.no}>
                                    Hand #{p.no} ({(p.hand.result?.net[0] ?? 0) >= 0 ? "+" : ""}
                                    {p.hand.result?.net[0] ?? 0})
                                </option>
                            ))}
                        </select>
                    )}
                </div>
                {!sel ? <p className="text-sm text-muted-foreground">Finish a hand to see its history and analysis here.</p> : tab === "history" ? <HandLog p={sel} /> : <HandAnalysis decisions={sel.decisions} seed={sel.seed} />}
            </div>
        </div>
    );
}
