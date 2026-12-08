// Carries the segments of a TCP timeline (tcp.ts) across the real simulated network (net.ts),
// so the map shows each segment hop by hop, with ARP, TTL and NAT applied on the way.

import { deviceByIp, ipOf, newSim, originate, run, type App, type Net, type Step } from "./net";
import type { TcpResult } from "./tcp";

export type FlowEnds = { client: string; server: string; cport: number; sport: number; reqText?: string; respText?: string };

export type Replay = { steps: Step[]; /** The address and port the server saw for the client (changes when NAT is on the way) */ seenAs: { ip: number; port: number } | null; arrived: boolean[] };

export function replayTcp(net: Net, ends: FlowEnds, res: TcpResult): Replay {
    const steps: Step[] = [];
    const arrived: boolean[] = [];
    const clientIp = ipOf(net, ends.client)!;
    const serverIp = ipOf(net, ends.server)!;
    let seenAs: Replay["seenAs"] = null;
    for (const seg of res.segs) {
        const sim = newSim(net);
        sim.seg = seg.i;
        if (seg.lost) sim.dropIpHop = 3;
        const fromC = seg.from === "C";
        let data: App | undefined;
        if (seg.len > 0 && fromC && ends.reqText && seg.seq === res.segs[0].seq + 1) data = { proto: "http", text: ends.reqText };
        if (seg.len > 0 && !fromC && ends.respText && seg.retrans === false && res.segs.find((s) => s.from === "S" && s.len > 0) === seg) data = { proto: "http", text: ends.respText };
        const dst = fromC ? serverIp : (seenAs?.ip ?? clientIp);
        const dport = fromC ? ends.sport : (seenAs?.port ?? ends.cport);
        originate(sim, fromC ? ends.client : ends.server, {
            dst,
            proto: 6,
            payload: { kind: "tcp", sport: fromC ? ends.cport : ends.sport, dport, seq: seg.seq, ack: seg.ack, flags: seg.flags, win: seg.win, len: seg.len, data },
        });
        run(sim);
        const to = fromC ? ends.server : ends.client;
        const got = sim.inbox.find((m) => m.dev === to && m.ip.payload.kind === "tcp");
        arrived.push(!!got);
        if (got && fromC && got.ip.payload.kind === "tcp" && (!seenAs || seg.i === 0)) seenAs = { ip: got.ip.src, port: got.ip.payload.sport };
        steps.push(...sim.steps);
    }
    steps.forEach((s, i) => (s.n = i));
    return { steps, seenAs, arrived };
}

export const isWebServer = (net: Net, ip: number) => {
    const d = deviceByIp(net, ip);
    return !!d && d.tcpPorts.includes(80);
};
