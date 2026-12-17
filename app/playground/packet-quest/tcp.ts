// A small TCP: one client and one server talking over a link that can lose or delay segments.
// Follows RFC 9293 for the parts it models: SYN and FIN each use one sequence number, ACK = next byte expected,
// cumulative ACKs, duplicate ACKs, retransmission after a timeout (with doubling), fast retransmit after 3 duplicate ACKs,
// a fixed receive window, in-order delivery, and RST for a closed port.
// Simplified: fixed window, no congestion control, no SACK, no delayed ACKs, ISNs are chosen by the scenario.

import type { Flag } from "./net";

export type TcpState = "CLOSED" | "LISTEN" | "SYN-SENT" | "SYN-RECEIVED" | "ESTABLISHED" | "FIN-WAIT-1" | "FIN-WAIT-2" | "CLOSE-WAIT" | "LAST-ACK" | "TIME-WAIT";

export type TcpScenario = {
    clientIsn: number;
    serverIsn: number;
    /** Bytes the client sends (the request) */
    request: number;
    /** Bytes the server sends back (the response) */
    response: number;
    mss: number;
    clientWin: number;
    serverWin: number;
    /** One-way travel time in ms */
    delay: number;
    /** First retransmission timeout in ms (it doubles each time) */
    rto: number;
    /** Transmissions (1 = the first segment ever sent, 2 = the second...) that get lost */
    lose: number[];
    /** Extra delay in ms for some transmissions, so they arrive late */
    slow: Record<number, number>;
    portOpen: boolean;
    /** Does the client close the connection at the end? */
    close: boolean;
    fastRetransmit: boolean;
};

export const defaultScenario: TcpScenario = {
    clientIsn: 1000,
    serverIsn: 5000,
    request: 0,
    response: 0,
    mss: 100,
    clientWin: 10000,
    serverWin: 10000,
    delay: 50,
    rto: 300,
    lose: [],
    slow: {},
    portOpen: true,
    close: true,
    fastRetransmit: true,
};

export const scenario = (o: Partial<TcpScenario>): TcpScenario => ({ ...defaultScenario, ...o });

export type Seg = {
    i: number;
    /** Time it was sent (ms) */
    t: number;
    from: "C" | "S";
    seq: number;
    /** Only meaningful when the ACK flag is set */
    ack: number;
    flags: Flag[];
    len: number;
    win: number;
    lost: boolean;
    /** Time it arrived (ms), null if lost */
    arrives: number | null;
    retrans: boolean;
    why: string;
};

export type TcpResult = {
    segs: Seg[];
    states: { t: number; c: TcpState; s: TcpState }[];
    /** Bytes handed in order to the application, with the time */
    deliveries: { who: "C" | "S"; seq: number; len: number; t: number }[];
    retransmissions: number;
    outcome: "closed" | "open" | "refused" | "timeout";
    clientReceived: number;
    serverReceived: number;
};

// ----- sequence number arithmetic (32 bits, wraps around) -----
export const add32 = (a: number, b: number) => (a + b) >>> 0;
const lt32 = (a: number, b: number) => ((a - b) | 0) < 0;
const dist32 = (a: number, b: number) => (a - b) >>> 0;

type Unacked = { seq: number; len: number; flags: Flag[] };
const segLen = (u: Unacked) => u.len + (u.flags.includes("SYN") ? 1 : 0) + (u.flags.includes("FIN") ? 1 : 0);

type Ep = {
    name: "C" | "S";
    state: TcpState;
    isn: number;
    una: number;
    nxt: number;
    rcv: number;
    unacked: Unacked[];
    ooo: { seq: number; len: number; fin: boolean }[];
    toSend: number;
    peerWin: number;
    dup: number;
    deadline: number | null;
    retries: number;
    appRecv: number;
    responded: boolean;
    finSent: boolean;
};

type Ev = { t: number; k: number; kind: "arrive" | "rto"; seg?: Seg; ep?: Ep; deadline?: number };

const stateOf = (e: { state: TcpState }): TcpState => e.state;

export function simulateTcp(sc: TcpScenario): TcpResult {
    const segs: Seg[] = [];
    const states: TcpResult["states"] = [];
    const deliveries: TcpResult["deliveries"] = [];
    const evs: Ev[] = [];
    let k = 0;
    let now = 0;
    let tx = 0;
    let retransmissions = 0;
    let aborted = false;
    let refused = false;

    const mk = (name: "C" | "S", state: TcpState, isn: number): Ep => ({ name, state, isn, una: isn, nxt: isn, rcv: 0, unacked: [], ooo: [], toSend: 0, peerWin: 65535, dup: 0, deadline: null, retries: 0, appRecv: 0, responded: false, finSent: false });
    const C = mk("C", "CLOSED", sc.clientIsn);
    const S = mk("S", sc.portOpen ? "LISTEN" : "CLOSED", sc.serverIsn);

    const push = (e: Omit<Ev, "k">) => {
        evs.push({ ...e, k: k++ });
        evs.sort((a, b) => a.t - b.t || a.k - b.k);
    };
    const logState = () => {
        const last = states[states.length - 1];
        if (!last || last.c !== C.state || last.s !== S.state) states.push({ t: now, c: C.state, s: S.state });
    };

    function armTimer(ep: Ep) {
        if (!ep.unacked.length) {
            ep.deadline = null;
            return;
        }
        ep.deadline = now + sc.rto * 2 ** ep.retries;
        push({ t: ep.deadline, kind: "rto", ep, deadline: ep.deadline });
    }

    function send(ep: Ep, flags: Flag[], seq: number, len: number, why: string, opts: { retrans?: boolean; track?: boolean; ack?: number } = {}) {
        tx++;
        const lost = sc.lose.includes(tx);
        const seg: Seg = {
            i: segs.length,
            t: now,
            from: ep.name,
            seq,
            ack: opts.ack ?? (flags.includes("ACK") ? ep.rcv : 0),
            flags,
            len,
            win: ep.name === "C" ? sc.clientWin : sc.serverWin,
            lost,
            arrives: lost ? null : now + sc.delay + (sc.slow[tx] ?? 0),
            retrans: !!opts.retrans,
            why,
        };
        segs.push(seg);
        if (opts.retrans) retransmissions++;
        if (!lost) push({ t: seg.arrives!, kind: "arrive", seg });
        if (opts.track) {
            if (!ep.unacked.length) {
                ep.retries = 0;
                ep.unacked.push({ seq, len, flags });
                armTimer(ep);
            } else ep.unacked.push({ seq, len, flags });
        }
    }

    const ackNow = (ep: Ep, why: string) => send(ep, ["ACK"], ep.nxt, 0, why);

    function processAck(ep: Ep, seg: Seg) {
        if (lt32(ep.una, seg.ack) && !lt32(ep.nxt, seg.ack)) {
            ep.una = seg.ack;
            ep.unacked = ep.unacked.filter((u) => lt32(seg.ack, add32(u.seq, segLen(u))));
            ep.dup = 0;
            ep.retries = 0;
            armTimer(ep);
            if (ep.state === "FIN-WAIT-1" && ep.una === ep.nxt) ep.state = "FIN-WAIT-2";
            if (ep.state === "LAST-ACK" && ep.una === ep.nxt) ep.state = "CLOSED";
        } else if (seg.ack === ep.una && seg.len === 0 && !seg.flags.includes("SYN") && !seg.flags.includes("FIN") && ep.unacked.length) {
            ep.dup++;
            if (ep.dup === 3 && sc.fastRetransmit) {
                const u = ep.unacked[0];
                send(ep, u.flags, u.seq, u.len, "Fast retransmit: three duplicate ACKs say the next segment is missing. No need to wait for the timer.", { retrans: true });
            }
        }
    }

    function pump(ep: Ep) {
        while (ep.toSend > 0 && (ep.state === "ESTABLISHED" || ep.state === "CLOSE-WAIT")) {
            const inflight = dist32(ep.nxt, ep.una);
            const n = Math.min(sc.mss, ep.toSend);
            if (inflight + n > ep.peerWin) break;
            const last = n === ep.toSend;
            send(ep, last ? ["PSH", "ACK"] : ["ACK"], ep.nxt, n, `${n} bytes of data. Sequence number = number of the first byte.`, { track: true });
            ep.nxt = add32(ep.nxt, n);
            ep.toSend -= n;
        }
    }

    function onFin(ep: Ep) {
        if (ep.state === "ESTABLISHED") {
            ep.state = "CLOSE-WAIT";
            ackNow(ep, "ACK of the FIN: the FIN used one sequence number.");
            logState();
            // the application closes at once
            send(ep, ["FIN", "ACK"], ep.nxt, 0, "The server is done too, so it sends its own FIN.", { track: true });
            ep.nxt = add32(ep.nxt, 1);
            ep.state = "LAST-ACK";
            ep.finSent = true;
        } else if (ep.state === "FIN-WAIT-2") {
            ep.state = "TIME-WAIT";
            ackNow(ep, "Last ACK. The client waits a while (TIME-WAIT) in case this ACK is lost.");
        }
    }

    function receiveData(ep: Ep, seg: Seg) {
        const fin = seg.flags.includes("FIN");
        if (seg.len === 0 && !fin) return;
        if (seg.seq === ep.rcv) {
            if (seg.len) {
                deliveries.push({ who: ep.name, seq: seg.seq, len: seg.len, t: now });
                ep.appRecv += seg.len;
            }
            ep.rcv = add32(ep.rcv, seg.len);
            let finNow = fin;
            for (;;) {
                const j = ep.ooo.findIndex((o) => o.seq === ep.rcv);
                if (j < 0) break;
                const o = ep.ooo.splice(j, 1)[0];
                if (o.len) {
                    deliveries.push({ who: ep.name, seq: o.seq, len: o.len, t: now });
                    ep.appRecv += o.len;
                }
                ep.rcv = add32(ep.rcv, o.len);
                if (o.fin) finNow = true;
            }
            if (finNow) {
                ep.rcv = add32(ep.rcv, 1);
                onFin(ep);
            } else ackNow(ep, seg.len ? `ACK: the next byte I want is ${ep.rcv}.` : "ACK");
        } else if (lt32(ep.rcv, seg.seq)) {
            if (!ep.ooo.some((o) => o.seq === seg.seq)) ep.ooo.push({ seq: seg.seq, len: seg.len, fin });
            ackNow(ep, `Duplicate ACK: a segment is missing. I still want byte ${ep.rcv}.`);
        } else {
            ackNow(ep, `Already have this. ACK: next byte I want is ${ep.rcv}.`);
        }
    }

    function onArrive(seg: Seg) {
        const me = seg.from === "C" ? S : C;
        me.peerWin = seg.win;
        if (seg.flags.includes("RST")) {
            if (me.state === "SYN-SENT") refused = true;
            me.state = "CLOSED";
            me.unacked = [];
            me.deadline = null;
            return;
        }
        const syn = seg.flags.includes("SYN");
        if (me.state === "LISTEN") {
            if (syn) {
                me.rcv = add32(seg.seq, 1);
                me.state = "SYN-RECEIVED";
                send(me, ["SYN", "ACK"], me.isn, 0, "SYN-ACK: I accept, and here is my own starting number. ACK = your SYN number + 1.", { track: true });
                me.nxt = add32(me.isn, 1);
            }
            return;
        }
        if (me.state === "CLOSED") {
            if (!seg.flags.includes("RST")) send(me, ["RST", "ACK"], 0, 0, "RST: nothing listens on this port. The sender is told at once.", { ack: add32(seg.seq, seg.len + (syn ? 1 : 0)) });
            return;
        }
        if (me.state === "SYN-SENT") {
            if (syn && seg.flags.includes("ACK") && seg.ack === me.nxt) {
                processAck(me, seg);
                me.rcv = add32(seg.seq, 1);
                me.state = "ESTABLISHED";
                ackNow(me, "ACK: the handshake is done. The connection is open.");
                me.toSend = sc.request;
                pump(me);
            }
            return;
        }
        if (syn) {
            // a repeated SYN or SYN-ACK: our answer was lost, say it again
            if (me.state === "SYN-RECEIVED") send(me, ["SYN", "ACK"], me.isn, 0, "SYN-ACK again: the first one did not get an answer.", { retrans: true });
            else ackNow(me, "ACK again.");
            return;
        }
        if (seg.flags.includes("ACK")) {
            if (me.state === "SYN-RECEIVED") {
                if (seg.ack === me.nxt) {
                    processAck(me, seg);
                    me.state = "ESTABLISHED";
                }
            } else processAck(me, seg);
        }
        receiveData(me, seg);
        progress();
    }

    function progress() {
        if (S.state === "ESTABLISHED" && !S.responded && S.appRecv >= sc.request) {
            S.responded = true;
            S.toSend = sc.response;
        }
        pump(S);
        pump(C);
        if (sc.close && C.state === "ESTABLISHED" && !C.finSent && C.appRecv >= sc.response && C.toSend === 0 && C.unacked.length === 0 && S.responded) {
            send(C, ["FIN", "ACK"], C.nxt, 0, "FIN: I have nothing more to send. It uses one sequence number.", { track: true });
            C.nxt = add32(C.nxt, 1);
            C.state = "FIN-WAIT-1";
            C.finSent = true;
        }
    }

    // ----- start -----
    C.state = "SYN-SENT";
    send(C, ["SYN"], C.isn, 0, "SYN: let's talk. My starting sequence number is " + C.isn + ".", { track: true });
    C.nxt = add32(C.isn, 1);
    logState();

    let guard = 0;
    while (evs.length && guard++ < 3000 && !aborted) {
        const e = evs.shift()!;
        now = e.t;
        if (e.kind === "arrive") onArrive(e.seg!);
        else {
            const ep = e.ep!;
            if (ep.deadline !== e.deadline || !ep.unacked.length) continue;
            ep.retries++;
            if (ep.retries > 5) {
                aborted = true;
                break;
            }
            const u = ep.unacked[0];
            send(ep, u.flags, u.seq, u.len, `Timeout: no ACK came, so send it again (try ${ep.retries + 1}). The wait doubles each time.`, { retrans: true });
            armTimer(ep);
        }
        logState();
    }

    const outcome: TcpResult["outcome"] = refused ? "refused" : aborted ? "timeout" : stateOf(C) === "TIME-WAIT" || stateOf(C) === "CLOSED" ? "closed" : "open";
    return { segs, states, deliveries, retransmissions, outcome, clientReceived: C.appRecv, serverReceived: S.appRecv };
}

export const flagText = (f: Flag[]) => (["SYN", "RST", "FIN", "PSH", "ACK"] as const).filter((x) => f.includes(x)).join("+");

export const segText = (s: Seg) => `${flagText(s.flags)} seq=${s.seq}${s.flags.includes("ACK") ? ` ack=${s.ack}` : ""}${s.len ? ` len=${s.len}` : ""}`;
