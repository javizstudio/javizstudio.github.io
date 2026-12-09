// Packet Quest missions: how data crosses a network, from bits on a cable to a web page.
//
// Checked against:
//   RFC 791  (IPv4: TTL, header fields, fragment offset in 8-octet units)   https://www.rfc-editor.org/rfc/rfc791.html
//   RFC 9293 (TCP: SYN and FIN use one sequence number, ACK = next byte expected, RST for a closed port, state names)
//                                                                         https://www.rfc-editor.org/rfc/rfc9293.html
//   RFC 768  (UDP: header fields, delivery and duplicate protection not guaranteed)   https://www.rfc-editor.org/rfc/rfc768.html
//   RFC 826  (ARP: request is broadcast, reply goes straight back, sender is merged into the table)
//                                                                         https://www.rfc-editor.org/rfc/rfc826.html
//   RFC 1918 (private addresses 10/8, 172.16/12, 192.168/16)               https://www.rfc-editor.org/rfc/rfc1918.html
//   RFC 1034 (DNS concepts: recursive and iterative resolution)            https://www.rfc-editor.org/rfc/rfc1034.html
//   RFC 1035 (DNS messages: TTL is how long a record may be cached, A record, UDP messages up to 512 octets)
//                                                                         https://www.rfc-editor.org/rfc/rfc1035.html
//   RFC 9110 (HTTP semantics: GET, 200 OK, 404 Not Found)                  https://www.rfc-editor.org/rfc/rfc9110.html
//
// Where the simulation simplifies, the cheat sheet says so (fixed window, no congestion control, short timers, made-up ISNs).

import type { SimMission } from "../components/sim";
import { rotateQuiz } from "../python-course/kit";
import { udpStream } from "./udp";
import { scenario, simulateTcp, type Seg, type TcpScenario } from "./tcp";
import { BROADCAST_MAC } from "./net";
import type { Answer, Task } from "./tasks";
import { engineSolution } from "./tasks";

export const WORLDS = [
    { icon: "🧅", title: "Layers", summary: "The TCP/IP model and the envelopes inside envelopes that make a packet." },
    { icon: "🔌", title: "Bits and cables", summary: "Signals, bits, noise and how a receiver notices damage." },
    { icon: "🔀", title: "Switches, MACs and ARP", summary: "How a switch learns, what a broadcast is, and how IP turns into MAC." },
    { icon: "🧮", title: "IP and subnets", summary: "Masks, networks, the default gateway and fragments." },
    { icon: "🧭", title: "Routing", summary: "Routing tables, longest prefix, TTL, ping and traceroute." },
    { icon: "🤝", title: "TCP", summary: "Handshake, sequence numbers, lost segments, closing and refusing." },
    { icon: "📞", title: "UDP or TCP?", summary: "No promises against every promise: what loss does to each." },
    { icon: "🌍", title: "DNS and HTTP", summary: "From a name to an address, and a full page load." },
    { icon: "🏠", title: "NAT and ports", summary: "Many devices behind one address, and many connections to one port." },
] as const;

export const RANKS = [
    { from: 0, icon: "🐣", title: "Newbie" },
    { from: 3, icon: "🔌", title: "Cable Tech" },
    { from: 10, icon: "🔀", title: "Switch Operator" },
    { from: 14, icon: "🧮", title: "Subnet Surveyor" },
    { from: 19, icon: "🧭", title: "Router Pilot" },
    { from: 23, icon: "🤝", title: "TCP Whisperer" },
    { from: 28, icon: "🌍", title: "DNS Detective" },
] as const;

export function rankFor(completed: number, total: number) {
    if (completed >= total) return { icon: "🏅", title: "Network Master" };
    return [...RANKS].reverse().find((r) => completed >= r.from)!;
}

export type Mission = SimMission & { hint: string; task: Task; solution: Answer; wrong: Answer[] };

type Basic = Omit<Mission, "solution"> & { solution?: Answer };

// ---------- helpers that read the TCP engine, so the "next segment" steps always point at the right segments ----------

const segsOf = (sc: TcpScenario) => simulateTcp(sc).segs;
const find = (segs: Seg[], pred: (s: Seg, i: number) => boolean, nth = 0): number => {
    let seen = 0;
    for (let i = 0; i < segs.length; i++) if (pred(segs[i], i) && seen++ === nth) return i;
    throw new Error("segment not found");
};
const isAck = (s: Seg) => s.flags.length === 1 && s.flags[0] === "ACK" && s.len === 0;

const HANDSHAKE = scenario({ request: 0, response: 0, close: false });
const LOSS = scenario({ request: 300, response: 100, lose: [5], close: false });
const lossSegs = segsOf(LOSS);
const CLOSE = scenario({ request: 100, response: 100, close: true });
const closeSegs = segsOf(CLOSE);
const finC = find(closeSegs, (s) => s.from === "C" && s.flags.includes("FIN"));
const finS = find(closeSegs, (s) => s.from === "S" && s.flags.includes("FIN"));
const REFUSED = scenario({ portOpen: false, close: false });

const A = (o: Answer): Answer => o;

const frameNames = { A: "A", B: "B", C: "C", D: "D", ALL: BROADCAST_MAC };

const basics: Basic[] = [
    // ===================================================== World 0: Layers
    {
        id: "layers",
        world: 0,
        icon: "🧅",
        title: "Four layers",
        story: "Sending a web page is too big a job for one program. So the work is split into layers. Each layer does one job and trusts the layer below it. The TCP/IP model has four layers. The older OSI model has seven: it splits Application into three, and Link into two.",
        goal: "Match each thing to its layer.",
        hint: "Link = frames and MAC addresses. Internet = IP addresses and routers. Transport = ports, TCP and UDP. Application = HTTP and DNS.",
        learned: "TCP/IP has 4 layers: Link (frames, MAC), Internet (IP, routers), Transport (TCP, UDP, ports) and Application (HTTP, DNS). OSI has 7: Application, Presentation, Session, Transport, Network, Data link, Physical.",
        quiz: { question: "In the OSI model, which layer number is the Network layer (where IP lives)?", options: ["Layer 3", "Layer 4", "Layer 2"], answer: 0 },
        task: {
            kind: "pick",
            prompt: "Pick the TCP/IP layer for each item.",
            items: [
                { q: "Ethernet frames and MAC addresses", options: ["Link", "Internet", "Transport", "Application"], answer: 0, why: "Frames and MAC addresses work between neighbours on one network: the Link layer." },
                { q: "IP addresses and routers", options: ["Link", "Internet", "Transport", "Application"], answer: 1, why: "IP gets a packet across many networks: the Internet layer." },
                { q: "TCP, UDP and port numbers", options: ["Link", "Internet", "Transport", "Application"], answer: 2, why: "Ports pick the program on a host: the Transport layer." },
                { q: "HTTP and DNS", options: ["Link", "Internet", "Transport", "Application"], answer: 3, why: "HTTP and DNS are what programs say to each other: the Application layer." },
            ],
        },
        solution: A({ picks: [0, 1, 2, 3] }),
        wrong: [A({ picks: [1, 0, 2, 3] }), A({ picks: [3, 2, 1, 0] }), A({ picks: [0, 1, 2] })],
    },
    {
        id: "build-web",
        world: 0,
        icon: "✉",
        title: "Build a web request",
        story: "When your browser asks for a page, each layer wraps what it got from above, like envelopes in envelopes. The HTTP request is the letter. TCP adds a header with ports and numbers. IP adds addresses. Ethernet adds MAC addresses in front and a checksum (the FCS) at the end.",
        goal: "Stack the pieces of a frame, outermost first (the first thing on the wire).",
        hint: "On the wire the Ethernet header comes first. Then IP, then TCP, then the HTTP data. The Ethernet trailer (FCS) closes the frame.",
        learned: "A frame is: Ethernet header, IP header, TCP header, application data, Ethernet trailer. Each layer only reads its own header and treats what is inside as payload.",
        quiz: { question: "Which header does a switch read?", options: ["Ethernet (MAC addresses)", "TCP (ports)", "HTTP"], answer: 0 },
        task: {
            kind: "order",
            prompt: "Tap the pieces in order, outermost first. On a computer you can also drag them.",
            items: ["Ethernet header (MAC addresses)", "IP header (IP addresses, TTL)", "TCP header (ports, seq, ack)", "HTTP request (GET /)", "Ethernet trailer (FCS)"],
        },
        solution: A({ order: ["Ethernet header (MAC addresses)", "IP header (IP addresses, TTL)", "TCP header (ports, seq, ack)", "HTTP request (GET /)", "Ethernet trailer (FCS)"] }),
        wrong: [
            A({ order: ["HTTP request (GET /)", "TCP header (ports, seq, ack)", "IP header (IP addresses, TTL)", "Ethernet header (MAC addresses)", "Ethernet trailer (FCS)"] }),
            A({ order: ["Ethernet header (MAC addresses)", "TCP header (ports, seq, ack)", "IP header (IP addresses, TTL)", "HTTP request (GET /)", "Ethernet trailer (FCS)"] }),
            A({ order: ["Ethernet header (MAC addresses)", "IP header (IP addresses, TTL)", "TCP header (ports, seq, ack)", "Ethernet trailer (FCS)", "HTTP request (GET /)"] }),
        ],
    },
    {
        id: "build-dns",
        world: 0,
        icon: "📖",
        title: "Build a DNS question",
        story: "A DNS question is small: one question, one answer. So it does not need a connection. It rides inside a UDP datagram, which is inside an IP packet, which is inside an Ethernet frame. UDP has only four header fields: source port, destination port, length and checksum.",
        goal: "Stack the pieces of a DNS query frame, outermost first.",
        hint: "Same as the web request, but with UDP instead of TCP, and a DNS query instead of HTTP.",
        learned: "A DNS query frame is: Ethernet header, IP header, UDP header, DNS query, Ethernet trailer. In the IP header the protocol number tells the receiver what comes next: 6 means TCP, 17 means UDP.",
        quiz: { question: "Which protocol number in the IP header means UDP?", options: ["17", "6", "1"], answer: 0 },
        task: {
            kind: "order",
            prompt: "Tap the pieces in order, outermost first.",
            items: ["Ethernet header (MAC addresses)", "IP header (protocol 17)", "UDP header (ports, length)", "DNS query (www.example.com?)", "Ethernet trailer (FCS)"],
        },
        solution: A({ order: ["Ethernet header (MAC addresses)", "IP header (protocol 17)", "UDP header (ports, length)", "DNS query (www.example.com?)", "Ethernet trailer (FCS)"] }),
        wrong: [A({ order: ["IP header (protocol 17)", "Ethernet header (MAC addresses)", "UDP header (ports, length)", "DNS query (www.example.com?)", "Ethernet trailer (FCS)"] }), A({ order: ["Ethernet header (MAC addresses)", "IP header (protocol 17)", "DNS query (www.example.com?)", "UDP header (ports, length)", "Ethernet trailer (FCS)"] })],
    },

    // ===================================================== World 1: Bits and cables
    {
        id: "ascii-bits",
        world: 1,
        icon: "🔢",
        title: "Letters as bits",
        story: "A cable carries only two states: high voltage and low voltage. Light on a fibre is on or off. We read these as 1 and 0. Eight bits make a byte. The letter H has the ASCII code 72.",
        goal: "Write the letter H (code 72) as 8 bits.",
        hint: "72 = 64 + 8. So the bits for 64 and 8 are 1: 01001000.",
        learned: "Everything on a network is bits. 72 = 64 + 8 = 01001000 is the letter H. Eight bits make one byte.",
        quiz: { question: "How many different values can one byte hold?", options: ["256", "128", "8"], answer: 0 },
        task: { kind: "type", prompt: "The letter H as 8 bits:", accept: ["01001000"], placeholder: "8 digits of 0 and 1", why: "Count in binary: 128 64 32 16 8 4 2 1. For 72 you need 64 and 8." },
        solution: A({ text: "01001000" }),
        wrong: [A({ text: "01001001" }), A({ text: "72" }), A({ text: "1001000" }), A({ text: "10110111" })],
    },
    {
        id: "parity",
        world: 1,
        icon: "🌩",
        title: "A noisy cable",
        story: "Electrical noise can flip a bit on the way. The receiver needs a way to notice. The simplest trick is a parity bit. The sender adds one extra bit so that the number of 1s is even. The receiver counts the 1s. If the count is odd, something is wrong.",
        goal: "These 9-bit words arrived (8 data bits + 1 even-parity bit). Tick the damaged ones.",
        hint: "Count the 1s in each word. An even count is fine. An odd count means a bit flipped.",
        learned: "Even parity: the number of 1s must be even. An odd count means damage. It catches one flipped bit, but two flips cancel out. Ethernet uses a much stronger check, a CRC-32, in the frame check sequence (FCS). A frame that fails the check is thrown away.",
        quiz: { question: "A receiver finds a wrong FCS on an Ethernet frame. What does it do?", options: ["Drops the frame", "Fixes the bit and keeps it", "Sends it on anyway"], answer: 0 },
        task: {
            kind: "mark",
            prompt: "Tick every damaged word.",
            items: [
                { text: "010010000", bad: false, why: "Two 1s: even, so it is fine." },
                { text: "011010010", bad: false, why: "Four 1s: even, so it is fine." },
                { text: "010001010", bad: true, why: "Three 1s: odd, so a bit flipped." },
                { text: "011110011", bad: false, why: "Six 1s: even, so it is fine." },
                { text: "001011101", bad: true, why: "Five 1s: odd, so a bit flipped." },
            ],
        },
        solution: A({ marks: [false, false, true, false, true] }),
        wrong: [A({ marks: [false, false, false, false, false] }), A({ marks: [true, true, true, true, true] }), A({ marks: [false, false, true, false, false] }), A({ marks: [true, false, true, false, true] })],
    },
    {
        id: "tx-time",
        world: 1,
        icon: "⏱",
        title: "How long on the wire?",
        story: "A link has a speed in bits per second. A Fast Ethernet cable does 100 megabits per second: 100 000 000 bits each second. A full Ethernet payload is 1500 bytes. Time to push it onto the wire = bits ÷ speed.",
        goal: "How many microseconds does it take to send 1500 bytes at 100 Mbit/s?",
        hint: "1500 bytes × 8 = 12 000 bits. 12 000 ÷ 100 000 000 = 0.00012 seconds. One microsecond is 0.000001 seconds.",
        learned: "Sending time = bits ÷ link speed. 12 000 bits at 100 Mbit/s is 120 µs. This is only the time to put the bits on the wire. The signal also needs time to travel (the delay).",
        quiz: { question: "The same 1500 bytes on a 1 Gbit/s link take about…", options: ["12 µs", "120 µs", "1.2 µs"], answer: 0 },
        task: { kind: "type", prompt: "Microseconds (just the number):", accept: ["120", "120 us", "120 µs", "120us", "120µs"], placeholder: "number", unit: "µs", why: "Bytes × 8 gives bits. Divide by 100 million bits per second, then turn seconds into microseconds." },
        solution: A({ text: "120" }),
        wrong: [A({ text: "12" }), A({ text: "1200" }), A({ text: "12000" }), A({ text: "1500" })],
    },

    // ===================================================== World 2: Switches, MACs and ARP
    {
        id: "switch-learn",
        world: 2,
        icon: "🔀",
        title: "A switch that learns",
        story: "A switch starts empty. When a frame comes in, it writes down the source MAC and the port it came from. To send a frame it looks up the destination MAC. If it knows the port, the frame goes out of that port only. If it does not know, it floods the frame out of every other port.",
        goal: "For each frame, tick the ports it leaves from. The table below shows what the switch knows.",
        hint: "First frame: nobody is known, so flood. After that, A is on port 1, so a frame for A goes to port 1 only.",
        learned: "A switch learns from the SOURCE address of every frame. It forwards by the DESTINATION address. Unknown destination: flood to all other ports. Known destination: one port. A frame is never sent back out of the port it came in on.",
        quiz: { question: "How does a switch learn which port a MAC address is on?", options: ["From the source MAC of frames it receives", "From ARP replies", "An admin types it in"], answer: 0 },
        task: {
            kind: "ports",
            prompt: "A is on port 1, B on port 2, C on port 3 and D on port 4. The table starts empty.",
            ports: 4,
            names: frameNames,
            table: {},
            frames: [
                { src: "A", dst: "B", inPort: 1 },
                { src: "B", dst: "A", inPort: 2 },
                { src: "C", dst: "A", inPort: 3 },
                { src: "A", dst: "B", inPort: 1 },
            ],
        },
        solution: undefined,
        wrong: [A({ ports: [[2], [1], [1], [2]] }), A({ ports: [[1, 2, 3, 4], [1], [1], [2]] }), A({ ports: [[2, 3, 4], [1, 3, 4], [1, 2, 4], [2, 3, 4]] }), A({ ports: [[], [], [], []] })],
    },
    {
        id: "broadcast",
        world: 2,
        icon: "📢",
        title: "Broadcast",
        story: "Sometimes a host wants to talk to everyone on the network. It uses the broadcast MAC address ff:ff:ff:ff:ff:ff. A switch never learns this address (it is never a source), so it always floods it to every other port. Here A, B and C are already in the table. D has not sent anything yet.",
        goal: "For each frame, tick the ports it leaves from.",
        hint: "The broadcast goes to every port except the one it came in on. Sending a frame also teaches the switch where D is.",
        learned: "A broadcast frame (ff:ff:ff:ff:ff:ff) goes out of all ports except the incoming one. The switch also learns the sender, so the next frame for D goes to port 4 only. ARP requests are broadcasts.",
        quiz: { question: "What is the broadcast MAC address?", options: ["ff:ff:ff:ff:ff:ff", "00:00:00:00:00:00", "aa:bb:cc:dd:ee:ff"], answer: 0 },
        task: {
            kind: "ports",
            prompt: "The table already has A=1, B=2, C=3. D is on port 4. ALL means the broadcast address.",
            ports: 4,
            names: frameNames,
            table: { A: 1, B: 2, C: 3 },
            frames: [
                { src: "D", dst: "ALL", inPort: 4 },
                { src: "A", dst: "D", inPort: 1 },
                { src: "B", dst: "ALL", inPort: 2 },
            ],
        },
        solution: undefined,
        wrong: [A({ ports: [[4], [4], [4]] }), A({ ports: [[1, 2, 3], [1, 2, 3, 4], [1, 3, 4]] }), A({ ports: [[1, 2, 3, 4], [4], [1, 3, 4]] })],
    },
    {
        id: "arp-a",
        world: 2,
        icon: "🔎",
        title: "Look at the ARP cache",
        story: "You know the IP address of PC2 (192.168.1.11). But a frame needs a MAC address. Your computer asks the whole network with ARP, then remembers the answer in its ARP cache. Open the terminal on PC1. Ping PC2 and then look at the cache with arp -a.",
        goal: "Run ping 192.168.1.11 and then arp -a. Find PC2's MAC address.",
        hint: "Type: ping 192.168.1.11   then: arp -a   (Look at the Network tab to see the ARP packets fly.)",
        learned: "ARP maps an IP address to a MAC address on the same network. The first ping needs an ARP request and reply. After that the answer sits in the ARP cache, so later pings skip ARP.",
        quiz: { question: "Is the ARP request sent to one host or to everyone?", options: ["To everyone (broadcast)", "To one host", "To the router only"], answer: 0 },
        task: {
            kind: "terminal",
            prompt: "Use the PC1 terminal.",
            host: "PC1",
            need: ["ping 192.168.1.11", "arp -a"],
            ask: { q: "What is PC2's MAC address? (copy it from arp -a)", accept: ["02:aa:00:00:00:02"], why: "Look at the line for 192.168.1.11 in the arp -a output." },
        },
        solution: A({ cmds: ["ping 192.168.1.11", "arp -a"], ask: "02:aa:00:00:00:02" }),
        wrong: [A({ cmds: ["arp -a"], ask: "02:aa:00:00:00:02" }), A({ cmds: ["ping 192.168.1.11"], ask: "02:aa:00:00:00:02" }), A({ cmds: ["arp -a", "ping 192.168.1.11"], ask: "02:aa:00:00:00:02" }), A({ cmds: ["ping 192.168.1.11", "arp -a"], ask: "02:aa:00:00:00:01" })],
    },
    {
        id: "arp-order",
        world: 2,
        icon: "🗣",
        title: "The ARP conversation",
        story: "PC1 (192.168.1.10) wants to send a packet to PC2 (192.168.1.11) on the same network. It has the IP address but not the MAC address. RFC 826 describes what happens next.",
        goal: "Put the four steps in order.",
        hint: "Ask first (to everyone), answer (to one), remember, then send.",
        learned: "ARP: 1. The request is a broadcast: \"Who has this IP?\". 2. Only the owner answers, straight to the asker (unicast). 3. The asker saves the answer. 4. Now it can address the frame. The owner also saves the asker's MAC, because a conversation goes both ways.",
        quiz: { question: "Who answers an ARP request?", options: ["Only the host that owns that IP", "Every host", "The switch"], answer: 0 },
        task: {
            kind: "order",
            prompt: "Tap the steps in order.",
            items: ["PC1 broadcasts: who has 192.168.1.11?", "PC2 answers PC1 directly: 192.168.1.11 is at 02:aa:00:00:00:02", "PC1 saves the answer in its ARP cache", "PC1 sends the real packet to that MAC address"],
        },
        solution: A({ order: ["PC1 broadcasts: who has 192.168.1.11?", "PC2 answers PC1 directly: 192.168.1.11 is at 02:aa:00:00:00:02", "PC1 saves the answer in its ARP cache", "PC1 sends the real packet to that MAC address"] }),
        wrong: [A({ order: ["PC2 answers PC1 directly: 192.168.1.11 is at 02:aa:00:00:00:02", "PC1 broadcasts: who has 192.168.1.11?", "PC1 saves the answer in its ARP cache", "PC1 sends the real packet to that MAC address"] }), A({ order: ["PC1 sends the real packet to that MAC address", "PC1 broadcasts: who has 192.168.1.11?", "PC2 answers PC1 directly: 192.168.1.11 is at 02:aa:00:00:00:02", "PC1 saves the answer in its ARP cache"] })],
    },

    // ===================================================== World 3: IP and subnets
    {
        id: "subnet-net",
        world: 3,
        icon: "🧮",
        title: "Find the network address",
        story: "An IP address has two parts: the network and the host. The mask says where the split is. /26 means the first 26 bits are the network, so 6 bits are left for hosts: blocks of 64 addresses. Blocks start at 0, 64, 128 and 192 in the last number.",
        goal: "What is the network address of 192.168.1.77/26?",
        hint: "Which block of 64 contains 77? 0-63, 64-127… The network address is the first address of that block.",
        learned: "Network address = IP AND mask. For 192.168.1.77/26 the block is 64 to 127, so the network is 192.168.1.64 and the broadcast address is 192.168.1.127.",
        quiz: { question: "What is the broadcast address of 192.168.1.64/26?", options: ["192.168.1.127", "192.168.1.128", "192.168.1.255"], answer: 0 },
        task: { kind: "type", prompt: "Network address:", accept: ["192.168.1.64"], placeholder: "a.b.c.d", why: "77 is between 64 and 127. The block starts at 64." },
        solution: A({ text: "192.168.1.64" }),
        wrong: [A({ text: "192.168.1.0" }), A({ text: "192.168.1.77" }), A({ text: "192.168.1.128" }), A({ text: "192.168.1.63" })],
    },
    {
        id: "hosts-count",
        world: 3,
        icon: "🏘",
        title: "How many hosts?",
        story: "A /27 leaves 5 bits for hosts: 2⁵ = 32 addresses. But two of them are reserved. The first is the network address and the last is the broadcast address. Nobody can use those for a host.",
        goal: "How many hosts can use a /27 network?",
        hint: "2 to the power of (32 − 27) = 32 addresses. Take away 2.",
        learned: "Usable hosts = 2^(32 − prefix) − 2. A /27 has 30. A /24 has 254. A /30 has 2, which is why it is used for links between two routers.",
        quiz: { question: "How many usable hosts are in a /24?", options: ["254", "256", "255"], answer: 0 },
        task: { kind: "type", prompt: "Usable hosts in a /27:", accept: ["30"], placeholder: "number", why: "32 addresses in total, minus the network and broadcast addresses." },
        solution: A({ text: "30" }),
        wrong: [A({ text: "32" }), A({ text: "31" }), A({ text: "62" }), A({ text: "28" })],
    },
    {
        id: "config-new",
        world: 3,
        icon: "📱",
        title: "Set up a new laptop",
        story: "The Laptop just joined the home network. Its settings are empty. To talk to anyone it needs an IP address and a mask. To reach things outside the home network it also needs a default gateway: the router's address on this network. The home network is 192.168.1.0/24 and the router is 192.168.1.1. PC1 uses .10 and PC2 uses .11.",
        goal: "Give the Laptop settings so it can reach PC1 and the web server (203.0.113.80).",
        hint: "Use a free address such as 192.168.1.12, mask 255.255.255.0 and gateway 192.168.1.1.",
        learned: "A host needs three settings: its IP address, the subnet mask (which addresses are \"here\") and the default gateway (where to send everything else). Without a gateway a host can only talk to its own subnet.",
        quiz: { question: "The default gateway must be an address…", options: ["On the same subnet as the host", "On the internet", "Of the DNS server"], answer: 0 },
        task: {
            kind: "config",
            prompt: "Fill in the Laptop's network settings.",
            hosts: ["PC3"],
            start: { PC3: { ip: "", mask: "", gw: "" } },
            pings: [["PC3", "PC1"], ["PC3", "WEB"]],
        },
        solution: A({ cfg: { PC3: { ip: "192.168.1.12", mask: "255.255.255.0", gw: "192.168.1.1" } } }),
        wrong: [
            A({ cfg: { PC3: { ip: "192.168.1.12", mask: "255.255.255.0", gw: "" } } }),
            A({ cfg: { PC3: { ip: "192.168.1.12", mask: "255.255.255.0", gw: "192.168.1.254" } } }),
            A({ cfg: { PC3: { ip: "192.168.1.10", mask: "255.255.255.0", gw: "192.168.1.1" } } }),
            A({ cfg: { PC3: { ip: "192.168.1.255", mask: "255.255.255.0", gw: "192.168.1.1" } } }),
            A({ cfg: { PC3: { ip: "192.168.2.12", mask: "255.255.255.0", gw: "192.168.1.1" } } }),
            A({ cfg: { PC3: { ip: "192.168.1.12", mask: "255.255.255.1", gw: "192.168.1.1" } } }),
        ],
    },
    {
        id: "config-broken",
        world: 3,
        icon: "🔧",
        title: "Find the broken setting",
        story: "PC1 cannot ping PC2. PC1 is fine (192.168.1.10, mask 255.255.255.0). PC2 has the address 192.168.1.20, but someone typed a strange mask. Look at what PC2 thinks its own network is.",
        goal: "Fix PC2 so that PC1 and PC2 can ping each other.",
        hint: "PC2's mask is 255.255.255.240 (/28). That puts PC2 in the block 192.168.1.16 to .31. PC1 (.10) looks like it is on another network. The home network is a /24.",
        learned: "Both hosts must agree about what is \"on my network\". With /28, PC2 thinks 192.168.1.10 is far away and has no gateway on its own block, so the replies have nowhere to go. A wrong mask is a classic one-sided failure: the request arrives, but the answer never leaves.",
        quiz: { question: "PC1 pings PC2 and PC2's mask is wrong. What happens?", options: ["The request arrives, but the reply cannot go back", "The request never leaves PC1", "The switch blocks it"], answer: 0 },
        task: {
            kind: "config",
            prompt: "Change PC2's settings.",
            hosts: ["PC2"],
            start: { PC2: { ip: "192.168.1.20", mask: "255.255.255.240", gw: "192.168.1.1" } },
            pings: [["PC1", "PC2"], ["PC2", "PC1"]],
        },
        solution: A({ cfg: { PC2: { ip: "192.168.1.20", mask: "255.255.255.0", gw: "192.168.1.1" } } }),
        wrong: [
            A({ cfg: { PC2: { ip: "192.168.1.20", mask: "255.255.255.240", gw: "192.168.1.1" } } }),
            A({ cfg: { PC2: { ip: "192.168.1.20", mask: "255.255.255.255", gw: "192.168.1.1" } } }),
            A({ cfg: { PC2: { ip: "192.168.2.20", mask: "255.255.255.0", gw: "192.168.1.1" } } }),
            A({ cfg: { PC2: { ip: "192.168.1.20", mask: "", gw: "192.168.1.1" } } }),
        ],
    },
    {
        id: "fragments",
        world: 3,
        icon: "🧩",
        title: "Too big for the link",
        story: "Every link has a maximum frame payload, the MTU. Ethernet's is 1500 bytes. If an IP packet is bigger, a router can cut it into fragments (unless the Don't Fragment flag is set). Each fragment has its own 20-byte IP header. The data is cut on 8-byte boundaries, and the fragment offset counts in units of 8 bytes. A 4000-byte packet (20-byte header + 3980 data bytes) must cross a link with MTU 1500.",
        goal: "How many fragments are made?",
        hint: "Each fragment holds at most 1500 − 20 = 1480 data bytes (1480 is a multiple of 8). 3980 ÷ 1480 = 2.69, so round up.",
        learned: "The 4000-byte packet becomes 3 fragments: 1480 + 1480 + 1020 data bytes, with offsets 0, 185 and 370 (in 8-byte units: 1480 ÷ 8 = 185). All but the last have the More Fragments flag set. The receiver puts them back together. Today most hosts avoid fragmentation by sending smaller packets (Path MTU Discovery). The simulation does not carry fragments on the map.",
        quiz: { question: "What offset does the third fragment have?", options: ["370", "2960", "1480"], answer: 0 },
        task: { kind: "type", prompt: "Number of fragments:", accept: ["3"], placeholder: "number", why: "Data per fragment is at most 1480 bytes. 3980 bytes need 1480 + 1480 + 1020." },
        solution: A({ text: "3" }),
        wrong: [A({ text: "2" }), A({ text: "4" }), A({ text: "1" })],
    },

    // ===================================================== World 4: Routing
    {
        id: "route-table",
        world: 4,
        icon: "🗺",
        title: "Fill a routing table",
        story: "This router has four ports. Each one is connected to a network, so it knows those already. Two more places need routes: the network 10.3.0.0/16 is behind the core router at 172.16.0.2. Everything else (the internet) goes through a second router at 192.168.99.2 using a default route, 0.0.0.0/0.",
        goal: "Add two routes so every test packet leaves by the right next hop.",
        hint: "Route 1: 10.3.0.0 prefix 16 via 172.16.0.2. Route 2: 0.0.0.0 prefix 0 via 192.168.99.2.",
        learned: "A routing table row says: for destinations in this network, hand the packet to this next hop. The default route 0.0.0.0/0 matches everything and is used only when nothing more specific matches. The next hop must be a neighbour on a directly connected network.",
        quiz: { question: "What does the route 0.0.0.0/0 mean?", options: ["Anything not matched by a more specific route", "Only the local network", "Drop everything"], answer: 0 },
        task: {
            kind: "routes",
            prompt: "Add rows to the routing table.",
            connected: [
                { iface: "eth0", cidr: "10.1.0.0/24" },
                { iface: "eth1", cidr: "10.2.0.0/24" },
                { iface: "eth2", cidr: "172.16.0.0/30" },
                { iface: "eth3", cidr: "192.168.99.0/30" },
            ],
            start: [],
            probes: [
                { dst: "10.1.0.77", via: null, note: "It is on a connected network, so no next hop is needed." },
                { dst: "10.3.4.5", via: "172.16.0.2", note: "10.3.0.0/16 lives behind the core router at 172.16.0.2." },
                { dst: "8.8.8.8", via: "192.168.99.2", note: "Anything else goes to the default route." },
            ],
        },
        solution: A({
            rows: [
                { dest: "10.3.0.0", prefix: "16", via: "172.16.0.2" },
                { dest: "0.0.0.0", prefix: "0", via: "192.168.99.2" },
            ],
        }),
        wrong: [
            A({ rows: [{ dest: "0.0.0.0", prefix: "0", via: "172.16.0.2" }] }),
            A({ rows: [{ dest: "10.3.0.0", prefix: "16", via: "172.16.0.2" }] }),
            A({ rows: [{ dest: "10.3.4.0", prefix: "16", via: "172.16.0.2" }, { dest: "0.0.0.0", prefix: "0", via: "192.168.99.2" }] }),
            A({ rows: [{ dest: "10.3.0.0", prefix: "16", via: "10.9.9.9" }, { dest: "0.0.0.0", prefix: "0", via: "192.168.99.2" }] }),
            A({ rows: [{ dest: "10.3.0.0", prefix: "16", via: "172.16.0.3" }, { dest: "0.0.0.0", prefix: "0", via: "192.168.99.2" }] }),
        ],
    },
    {
        id: "lpm",
        world: 4,
        icon: "🎯",
        title: "Longest prefix wins",
        story: "A router can have several rows that match one destination. It picks the most specific one: the row with the longest prefix. The table: A = 10.0.0.0/8 via Router A. B = 10.1.0.0/16 via Router B. C = 10.1.2.0/24 via Router C. D = 0.0.0.0/0 via Router D. The order of the rows does not matter.",
        goal: "Pick the router each packet is sent to.",
        hint: "Find every row that contains the address. Take the one with the biggest number after the slash.",
        learned: "Longest-prefix match: of all matching rows, the one with the most network bits wins. 10.1.2.9 matches A, B, C and D, and C (/24) is the most specific. The default route is the least specific (/0), so it wins only when nothing else matches.",
        quiz: { question: "10.1.9.9 matches /8, /16 and /0 rows. Which one is used?", options: ["The /16", "The /8", "The /0"], answer: 0 },
        task: {
            kind: "pick",
            prompt: "Table: A=10.0.0.0/8, B=10.1.0.0/16, C=10.1.2.0/24, D=0.0.0.0/0",
            items: [
                { q: "A packet for 10.1.2.9", options: ["Router A", "Router B", "Router C", "Router D"], answer: 2, why: "10.1.2.9 is inside 10.1.2.0/24, the longest match." },
                { q: "A packet for 10.1.9.9", options: ["Router A", "Router B", "Router C", "Router D"], answer: 1, why: "It is in 10.1.0.0/16 but not in 10.1.2.0/24." },
                { q: "A packet for 10.200.0.1", options: ["Router A", "Router B", "Router C", "Router D"], answer: 0, why: "Only 10.0.0.0/8 and the default match. /8 is longer." },
                { q: "A packet for 8.8.8.8", options: ["Router A", "Router B", "Router C", "Router D"], answer: 3, why: "Nothing but the default route matches." },
            ],
        },
        solution: A({ picks: [2, 1, 0, 3] }),
        wrong: [A({ picks: [0, 0, 0, 3] }), A({ picks: [3, 3, 3, 3] }), A({ picks: [0, 1, 2, 3] })],
    },
    {
        id: "ping-ttl",
        world: 4,
        icon: "📶",
        title: "Ping and TTL",
        story: "ping sends an ICMP echo request and waits for an echo reply. Every IP packet has a TTL (time to live). Each router lowers it by 1, and a packet at 0 is thrown away. This stops packets from looping forever. Hosts start at 64 here. Ping the web server from PC1 and look at the TTL of the reply.",
        goal: "Run ping 203.0.113.80 on PC1. What TTL does the reply have?",
        hint: "Type: ping 203.0.113.80. The reply started at 64 and passed through routers on the way back.",
        learned: "The reply left the web server with TTL 64. It crossed 3 routers (Edge, ISP, Home router), each one took 1 away: 64 − 3 = 61. The TTL you see tells you roughly how many routers were in between.",
        quiz: { question: "What does a router do with a packet whose TTL reaches 0?", options: ["Drops it (and may send ICMP time exceeded)", "Sends it back", "Waits"], answer: 0 },
        task: { kind: "terminal", prompt: "Use the PC1 terminal.", host: "PC1", need: ["ping 203.0.113.80"], ask: { q: "What is the TTL of the reply?", accept: ["61"], why: "64 minus the number of routers the reply crossed. Count them on the map." } },
        solution: A({ cmds: ["ping 203.0.113.80"], ask: "61" }),
        wrong: [A({ cmds: ["ping 203.0.113.80"], ask: "64" }), A({ cmds: ["ping 203.0.113.80"], ask: "60" }), A({ cmds: ["ping 203.0.113.53"], ask: "61" }), A({ cmds: [], ask: "61" })],
    },
    {
        id: "traceroute",
        world: 4,
        icon: "🛰",
        title: "Trace the route",
        story: "traceroute lists the routers on the way. It sends probes with TTL 1, then 2, then 3… The first router drops the TTL 1 probe and replies with ICMP \"time exceeded\", so you learn its address. The second does the same for TTL 2. When a probe finally reaches the server, you get a normal reply. (This lab sends ICMP echo probes, like Windows tracert. Linux sends UDP probes.)",
        goal: "Run traceroute 203.0.113.80 on PC1. How many routers did it list before the server?",
        hint: "Type: traceroute 203.0.113.80. The last line is the server itself. Count the lines above it.",
        learned: "traceroute is a TTL trick. Each router on the path shows up once: 192.168.1.1 (home router), 198.51.100.1 (ISP), 192.0.2.2 (edge). Then the server answers. Notice that hop 2 and 3 are public addresses, even though PC1 has a private one: the home router translated it (NAT).",
        quiz: { question: "Which ICMP message tells traceroute about a router on the path?", options: ["Time exceeded", "Echo reply", "Port unreachable"], answer: 0 },
        task: { kind: "terminal", prompt: "Use the PC1 terminal.", host: "PC1", need: ["traceroute 203.0.113.80|traceroute www.example.com"], ask: { q: "How many routers were listed before the web server?", accept: ["3"], why: "Count the lines before the last one. The last line is the web server." } },
        solution: A({ cmds: ["traceroute 203.0.113.80"], ask: "3" }),
        wrong: [A({ cmds: ["traceroute 203.0.113.80"], ask: "4" }), A({ cmds: ["traceroute 203.0.113.80"], ask: "2" }), A({ cmds: ["ping 203.0.113.80"], ask: "3" }), A({ cmds: [], ask: "3" })],
    },

    // ===================================================== World 5: TCP
    {
        id: "handshake",
        world: 5,
        icon: "🤝",
        title: "The three-way handshake",
        story: "Before any data, TCP opens a connection with three segments. The client sends SYN with its starting sequence number (here 1000). The server answers SYN+ACK with its own starting number (5000). The ACK number is the NEXT sequence number the sender wants to see. The SYN itself uses up one number, so the ACK is the SYN's number plus 1.",
        goal: "Choose the next segment at each step.",
        hint: "Step 2: the server's ACK is 1000 + 1 = 1001. Step 3: the client's ACK is 5000 + 1 = 5001, and its own sequence number is 1001.",
        learned: "SYN (seq=1000) → SYN+ACK (seq=5000, ack=1001) → ACK (seq=1001, ack=5001). A SYN uses one sequence number. Real stacks pick random starting numbers; this game uses easy ones.",
        quiz: { question: "A SYN has seq=1000. What ack does the SYN+ACK carry?", options: ["1001", "1000", "5000"], answer: 0 },
        task: { kind: "tcpseq", prompt: "Choose the next segment.", scenario: HANDSHAKE, steps: [0, 1, 2] },
        solution: undefined,
        wrong: [A({ picks: [0, 0, 0] }), A({ picks: [1, 1, 1] }), A({ picks: [2, 2, 2] }), A({ picks: [1, 2, 0] })],
    },
    {
        id: "tcp-bytes",
        world: 5,
        icon: "🔢",
        title: "Counting bytes",
        story: "After the handshake the client's next sequence number is 1001. TCP numbers every BYTE. A segment's sequence number is the number of its first byte. The ACK says \"I have everything up to here, send me this byte next\". The client sends 3 segments of 100 bytes each: bytes 1001 to 1100, 1101 to 1200 and 1201 to 1300.",
        goal: "The server has received all three segments. What ACK number does it send?",
        hint: "The next byte it wants is the one after byte 1300.",
        learned: "ACK = the next byte expected = last byte received + 1. After 300 bytes starting at 1001 the server says ack=1301. ACKs are cumulative: ack=1301 means every byte before 1301 has arrived.",
        quiz: { question: "A segment has seq=2000 and carries 500 bytes. What ack does the receiver send (if all is fine)?", options: ["2500", "2501", "500"], answer: 0 },
        task: { kind: "type", prompt: "The server's ACK number:", accept: ["1301"], placeholder: "number", why: "The last byte received was 1300. ACK names the next byte it wants." },
        solution: A({ text: "1301" }),
        wrong: [A({ text: "1300" }), A({ text: "1201" }), A({ text: "300" }), A({ text: "1001" })],
    },
    {
        id: "lost-segment",
        world: 5,
        icon: "📉",
        title: "A lost segment",
        story: "The client sends three data segments (seq 1001, 1101, 1201, 100 bytes each). The second one is lost on the way. The third arrives, but the server still wants byte 1101. TCP does not give the app a hole in the stream. The server keeps asking for the missing byte, and the client sends it again when its timer runs out.",
        goal: "Choose three segments: the server's reaction to segment 3, the client's retransmission, and the final ACK.",
        hint: "Step 1: a duplicate ACK, ack=1101 again. Step 2: the same data again: seq=1101. Step 3: now everything up to 1301 has arrived.",
        learned: "A hole makes the receiver repeat its last ACK (a duplicate ACK). The sender waits for a timeout, then retransmits the same bytes with the same sequence number. The receiver then ACKs everything at once (ack=1301). With 3 duplicate ACKs, many stacks retransmit at once (fast retransmit). The timer doubles after each failed try (exponential backoff).",
        quiz: { question: "How does a TCP sender notice a lost segment?", options: ["No ACK arrives before the timer runs out", "The receiver sends a NACK", "The router tells it"], answer: 0 },
        task: {
            kind: "tcpseq",
            prompt: "Choose the next segment.",
            scenario: LOSS,
            steps: [
                find(lossSegs, (s) => s.from === "S" && isAck(s) && s.ack === 1101, 1),
                find(lossSegs, (s) => s.retrans && s.seq === 1101),
                find(lossSegs, (s) => s.from === "S" && isAck(s) && s.ack === 1301),
            ],
        },
        solution: undefined,
        wrong: [A({ picks: [0, 0, 0] }), A({ picks: [1, 1, 1] }), A({ picks: [2, 2, 2] }), A({ picks: [1, 0, 2] })],
    },
    {
        id: "tcp-close",
        world: 5,
        icon: "👋",
        title: "Closing the connection",
        story: "When the client has what it needs, it says goodbye with a FIN. A FIN also uses up one sequence number, just like a SYN. Each side closes its own direction: so closing takes four segments. The client goes through FIN-WAIT-1, FIN-WAIT-2 and TIME-WAIT. The server goes through CLOSE-WAIT and LAST-ACK.",
        goal: "Choose the four closing segments.",
        hint: "FIN, then an ACK of the FIN (+1), then the server's own FIN, then the client's last ACK (+1 again).",
        learned: "FIN → ACK (FIN's number + 1) → FIN → ACK. The side that closes first waits in TIME-WAIT for a while, in case its last ACK was lost. TIME-WAIT is normal, not an error.",
        quiz: { question: "How many sequence numbers does a FIN use?", options: ["One", "None", "Two"], answer: 0 },
        task: {
            kind: "tcpseq",
            prompt: "Choose the next segment.",
            scenario: CLOSE,
            steps: [
                finC,
                find(closeSegs, (s) => s.from === "S" && isAck(s) && s.ack === closeSegs[finC].seq + 1),
                finS,
                find(closeSegs, (s) => s.from === "C" && isAck(s) && s.ack === closeSegs[finS].seq + 1),
            ],
        },
        solution: undefined,
        wrong: [A({ picks: [0, 0, 0, 0] }), A({ picks: [1, 1, 1, 1] }), A({ picks: [2, 2, 2, 2] }), A({ picks: [0, 1, 2, 0] })],
    },
    {
        id: "rst",
        world: 5,
        icon: "⛔",
        title: "Nobody is listening",
        story: "The client sends SYN (seq=1000) to a port where no program listens. The server's TCP does not stay silent: it sends a reset. According to RFC 9293, when the incoming segment has no ACK, the reset uses sequence number 0 and acknowledges the SYN's number plus its length (a SYN counts as 1).",
        goal: "What does the server send back?",
        hint: "RST together with ACK. seq=0. ack = 1000 + 1.",
        learned: "A closed port answers SYN with RST+ACK (seq=0, ack=1001). The client sees \"connection refused\" at once, instead of waiting for a timeout. A firewall that silently drops the SYN gives a timeout instead.",
        quiz: { question: "A SYN reaches a closed port. What is the quickest result for the client?", options: ["Connection refused (RST)", "Connection timeout", "A web page"], answer: 0 },
        task: { kind: "tcpseq", prompt: "Choose the server's answer to the SYN.", scenario: REFUSED, steps: [1] },
        solution: undefined,
        wrong: [A({ picks: [0] }), A({ picks: [1] })],
    },

    // ===================================================== World 6: UDP or TCP
    {
        id: "udp-or-tcp",
        world: 6,
        icon: "📞",
        title: "Pick the transport",
        story: "TCP promises that all bytes arrive, once, in order. The price: handshake, waiting for lost data and a bit of delay. UDP promises nothing (RFC 768: delivery and duplicate protection are not guaranteed). The price: nothing. No connection, no resending, no order. Which one fits depends on what your app cares about.",
        goal: "Choose TCP or UDP for each job.",
        hint: "Ask: is an old, late packet useless (UDP)? Or must every byte arrive (TCP)?",
        learned: "TCP: files, web pages, email, anything that must be complete. UDP: live voice and video, games, small questions like DNS, where a resend would arrive too late to matter. DNS also falls back to TCP for large answers.",
        quiz: { question: "Which protocol does a live video call usually prefer?", options: ["UDP", "TCP", "Neither"], answer: 0 },
        task: {
            kind: "pick",
            prompt: "Which transport fits?",
            items: [
                { q: "A live video call", options: ["TCP", "UDP"], answer: 1, why: "A frame that arrives late is useless. Skip it and show the next one." },
                { q: "Downloading a file", options: ["TCP", "UDP"], answer: 0, why: "Every byte must arrive, in order, or the file is broken." },
                { q: "A DNS question (one small packet out, one back)", options: ["TCP", "UDP"], answer: 1, why: "A handshake would cost more than the question. The app just asks again if there is no answer." },
                { q: "Loading a web page with HTTP/1.1", options: ["TCP", "UDP"], answer: 0, why: "A page with missing pieces is broken. HTTP/1.1 runs on TCP." },
                { q: "A fast online game sending positions 60 times a second", options: ["TCP", "UDP"], answer: 1, why: "An old position is worthless once a new one arrives." },
            ],
        },
        solution: A({ picks: [1, 0, 1, 0, 1] }),
        wrong: [A({ picks: [0, 1, 0, 1, 0] }), A({ picks: [0, 0, 0, 0, 0] }), A({ picks: [1, 1, 1, 1, 1] })],
    },
    {
        id: "udp-loss",
        world: 6,
        icon: "📻",
        title: "What loss does to UDP",
        story: "A sender sends datagrams 1 to 10, one every 20 ms. The network loses datagrams 3 and 7. Datagram 5 is slow: it arrives after datagram 6 but before datagram 8. UDP does not resend, and it does not sort. The app sees what arrives, in the order it arrives.",
        goal: "In which order does the app receive the datagrams? Type the numbers with spaces.",
        hint: "Take 1 to 10. Remove 3 and 7. Then move 5 behind 6.",
        learned: "UDP delivers what arrives, in arrival order: 1 2 4 6 5 8 9 10. Lost datagrams are simply gone. The app has to cope: a video player shows a glitch, a game uses the newest position.",
        quiz: { question: "A UDP datagram is lost. Who notices?", options: ["Only the application (UDP does not)", "UDP resends it", "The router resends it"], answer: 0 },
        task: {
            kind: "type",
            prompt: "Order the app receives them:",
            accept: [udpStream(10, [3, 7], { 5: 40 }).arrived.join(" ")],
            placeholder: "e.g. 1 2 3 …",
            why: "Start with 1 2 3 4 5 6 7 8 9 10, remove the lost ones, then move 5 to just after 6.",
        },
        solution: A({ text: "1 2 4 6 5 8 9 10" }),
        wrong: [A({ text: "1 2 4 5 6 8 9 10" }), A({ text: "1 2 3 4 5 6 7 8 9 10" }), A({ text: "1 2 3 4 6 5 7 8 9 10" }), A({ text: "1 2 4 6 8 9 10" })],
    },
    {
        id: "tcp-order",
        world: 6,
        icon: "📚",
        title: "The same stream over TCP",
        story: "Now the same ten pieces go over TCP, and pieces 3 and 7 are lost. TCP numbers the bytes. The receiver notices the holes, and the sender resends. TCP hands data to the app only in order.",
        goal: "In which order does the app receive the ten pieces? Type the numbers with spaces.",
        hint: "TCP fixes loss and order. What does that leave?",
        learned: "TCP delivers 1 2 3 4 5 6 7 8 9 10: complete and in order. The price is time: pieces 4, 5 and 6 sit waiting behind the missing piece 3 (head-of-line blocking) until the resend arrives.",
        quiz: { question: "Piece 3 is lost over TCP. Can the app read piece 4 right away?", options: ["No, it waits for piece 3", "Yes", "Only if it asks"], answer: 0 },
        task: { kind: "type", prompt: "Order the app receives them:", accept: ["1 2 3 4 5 6 7 8 9 10"], placeholder: "e.g. 1 2 3 …", why: "TCP always delivers a complete, ordered stream." },
        solution: A({ text: "1 2 3 4 5 6 7 8 9 10" }),
        wrong: [A({ text: "1 2 4 5 6 8 9 10" }), A({ text: "1 2 4 6 5 8 9 10" }), A({ text: "1 2 4 5 6 3 8 9 10 7" })],
    },

    // ===================================================== World 7: DNS and HTTP
    {
        id: "nslookup",
        world: 7,
        icon: "📖",
        title: "Ask the DNS server",
        story: "Computers talk with IP addresses, people prefer names. DNS turns www.example.com into an address. Your computer sends a small UDP question (port 53) to its DNS server. That server does the work of finding the answer, asking the root, the .com server and the name's own server if it must. This is called a recursive lookup (RFC 1034). The answer is an A record.",
        goal: "Run nslookup www.example.com on PC1. What address does the name have?",
        hint: "Type: nslookup www.example.com",
        learned: "DNS: name → address, over UDP port 53. The resolver asks around for you and returns an A record with the IP address and a TTL. Watch the map: the question and the answer are the only packets that travel.",
        quiz: { question: "Which port does DNS use?", options: ["53", "80", "22"], answer: 0 },
        task: { kind: "terminal", prompt: "Use the PC1 terminal.", host: "PC1", need: ["nslookup www.example.com"], ask: { q: "Which IP address does www.example.com have?", accept: ["203.0.113.80"], why: "Look at the Address line under the Name line." } },
        solution: A({ cmds: ["nslookup www.example.com"], ask: "203.0.113.80" }),
        wrong: [A({ cmds: ["nslookup www.example.com"], ask: "203.0.113.53" }), A({ cmds: ["nslookup www.example.com"], ask: "192.168.1.1" }), A({ cmds: ["nslookup example.org"], ask: "203.0.113.80" }), A({ cmds: [], ask: "203.0.113.80" })],
    },
    {
        id: "dns-cache",
        world: 7,
        icon: "🕰",
        title: "Caching and TTL",
        story: "Every DNS answer has a TTL: how many seconds it may be remembered (RFC 1035). While the TTL has not run out, your computer and the DNS server answer from their cache. No packets, no waiting. After the TTL the entry must be asked for again. (Try it in the Network tab: nslookup twice, then wait 301, then nslookup again.)",
        goal: "Answer the three cache questions. The record has TTL 300 seconds.",
        hint: "Compare the age of the cached answer with the TTL of 300 seconds.",
        learned: "A cache entry is valid for TTL seconds. Short TTL: changes spread fast, but more lookups. Long TTL: fewer lookups, but a changed address takes longer to reach everyone.",
        quiz: { question: "What does a longer TTL give you?", options: ["Fewer lookups, slower changes", "Faster changes", "Encrypted answers"], answer: 0 },
        task: {
            kind: "pick",
            prompt: "The record www.example.com has TTL 300.",
            items: [
                { q: "You looked it up 100 seconds ago. Do you ask the DNS server again?", options: ["No, use the cache", "Yes, ask again", "It gives an error"], answer: 0, why: "100 s is less than 300 s, so the entry is still valid." },
                { q: "You looked it up 301 seconds ago. Do you ask the DNS server again?", options: ["No, use the cache", "Yes, ask again", "It gives an error"], answer: 1, why: "The entry expired after 300 s." },
                { q: "The site moves to a new address. Why do some people still reach the old one for a while?", options: ["Their cached answer lives until its TTL ends", "DNS is broken", "Browsers are slow"], answer: 0, why: "Caches keep the old answer until the TTL runs out." },
            ],
        },
        solution: A({ picks: [0, 1, 0] }),
        wrong: [A({ picks: [1, 0, 0] }), A({ picks: [0, 0, 0] }), A({ picks: [0, 1, 1] })],
    },
    {
        id: "curl",
        world: 7,
        icon: "🌐",
        title: "What happens when you type a URL",
        story: "Time to put everything together. curl does what a browser does. 1. DNS: name → address (UDP). 2. ARP: the MAC of the gateway. 3. TCP handshake (SYN, SYN-ACK, ACK) to port 80. 4. HTTP: GET / and the response, 200 OK. 5. TCP close. On the way, the home router rewrites the source address (NAT) and every router lowers the TTL. HTTPS adds TLS between TCP and HTTP: it encrypts the text, nothing else changes here.",
        goal: "Run curl http://www.example.com/ on PC1. What status code did the server send?",
        hint: "Type: curl http://www.example.com/ (then open the TCP timeline tab, and click any packet on the map).",
        learned: "A page load uses nearly everything: DNS (UDP), ARP, TCP handshake, HTTP request and response, TCP close, with NAT and routing on the way. HTTP status 200 means OK. 404 means the server found nothing at that path.",
        quiz: { question: "Which comes first when you type a URL with a name?", options: ["DNS lookup", "TCP handshake", "HTTP GET"], answer: 0 },
        task: { kind: "terminal", prompt: "Use the PC1 terminal.", host: "PC1", need: ["curl http://www.example.com|curl www.example.com|curl http://203.0.113.80"], ask: { q: "What HTTP status code came back?", accept: ["200", "200 ok"], why: "Find the line starting with < HTTP/1.1." } },
        solution: A({ cmds: ["curl http://www.example.com/"], ask: "200" }),
        wrong: [A({ cmds: ["curl http://www.example.com/"], ask: "404" }), A({ cmds: ["curl http://www.example.com/"], ask: "80" }), A({ cmds: ["ping 203.0.113.80"], ask: "200" }), A({ cmds: [], ask: "200" })],
    },

    // ===================================================== World 8: NAT and ports
    {
        id: "nat",
        world: 8,
        icon: "🏠",
        title: "Network address translation",
        story: "At home, every device has a private address (RFC 1918: 10/8, 172.16/12, 192.168/16). The internet does not route those. The home router has one public address. When PC1 sends a packet out, the router swaps the source for its own public address and a fresh port, and writes the swap in its NAT table. When a reply comes back to that public port, the router looks it up and swaps the destination back.",
        goal: "The NAT table says: 192.168.1.10:51000 ↔ 198.51.100.2:40001. A reply arrives for 198.51.100.2:40001. Where does the router send it? Type ip:port.",
        hint: "Look up the public side (198.51.100.2:40001) and use the private side of the same row.",
        learned: "NAT keeps a table of private ip:port ↔ public ip:port. Two PCs can both use source port 51000, because the router gives them different public ports. A packet from outside with no row in the table is dropped: nobody inside asked for it.",
        quiz: { question: "A packet arrives from the internet for a public port with no NAT entry. What happens?", options: ["The router drops it", "It goes to PC1", "It goes to every PC"], answer: 0 },
        task: { kind: "type", prompt: "Private address and port:", accept: ["192.168.1.10:51000"], placeholder: "ip:port", why: "The row maps the public side to the private side. Read the same row backwards." },
        solution: A({ text: "192.168.1.10:51000" }),
        wrong: [A({ text: "198.51.100.2:40001" }), A({ text: "192.168.1.10:40001" }), A({ text: "192.168.1.1:51000" }), A({ text: "192.168.1.11:51000" })],
    },
    {
        id: "ports",
        world: 8,
        icon: "🚪",
        title: "Ports and sockets",
        story: "An IP address finds the computer. A port finds the program on it. A server can host many programs, each on its own port: 22 for SSH, 53 for DNS, 80 for HTTP, 443 for HTTPS. A TCP connection is named by FOUR values: source IP, source port, destination IP, destination port. So one server port can hold thousands of connections.",
        goal: "Answer the four port questions.",
        hint: "Two tabs to the same server share the destination port. What differs?",
        learned: "A connection = (source IP, source port, destination IP, destination port). Each new connection from your PC gets a fresh source port, so a server can tell your two browser tabs apart even though both go to port 80 or 443.",
        quiz: { question: "How many values name one TCP connection?", options: ["4", "2", "1"], answer: 0 },
        task: {
            kind: "pick",
            prompt: "Ports and connections.",
            items: [
                { q: "Two browser tabs on PC1 talk to the same web server on port 80. What is different between the two connections?", options: ["The source ports on PC1", "The destination port", "The server's IP address"], answer: 0, why: "Each connection gets its own source port. The server's side stays the same." },
                { q: "Default port for HTTPS", options: ["22", "53", "80", "443"], answer: 3, why: "443 is HTTPS. 80 is plain HTTP." },
                { q: "Default port for DNS", options: ["22", "53", "80", "443"], answer: 1, why: "DNS answers on port 53." },
                { q: "What names one TCP connection?", options: ["Source IP, source port, destination IP, destination port", "Only the destination port", "Only the two IP addresses"], answer: 0, why: "All four values together. Change one and it is a different connection." },
            ],
        },
        solution: A({ picks: [0, 3, 1, 0] }),
        wrong: [A({ picks: [1, 3, 1, 0] }), A({ picks: [0, 2, 1, 0] }), A({ picks: [0, 3, 3, 0] }), A({ picks: [0, 3, 1, 1] })],
    },
];

export const missions: Mission[] = rotateQuiz(basics).map((m) => {
    const sol = m.solution ?? engineSolution(m.task);
    if (!sol) throw new Error(`mission ${m.id} has no solution`);
    // for "choose the next segment" the wrong answers are made from the solution: every step shifted, and answers that stop early
    const wrong = m.task.kind === "tcpseq" && sol.picks ? [{ picks: sol.picks.map((p) => (p + 1) % 3) }, { picks: sol.picks.map((p) => (p + 2) % 3) }, { picks: sol.picks.slice(0, -1) }] : m.wrong;
    return { ...m, solution: sol, wrong };
});

export const worldStart = (world: number) => missions.findIndex((m) => m.world === world);
