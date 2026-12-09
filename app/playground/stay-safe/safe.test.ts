// Checks Stay Safe against answer keys written out by hand in this file (not copied from the game):
// the crossing model (compared with a brute force walk across the street), look order for both traffic sides,
// hazard pictures, the fire order, emergency numbers for every country, privacy sorting, the trusted circle,
// secrets vs surprises, every activity (solvable, not solved at the start), wrong answers, and the text rules.
// Run with: npm run test:safe
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ACTIVITIES, WORLDS, textsOf, type Activity } from "./activities";
import { COUNTRIES, numbersFor, type Country, type Service } from "./countries";
import { attempt, crossSteps, isSolved, needed, seedOf, shuffled, solution, spotAt, startState, starsFor, wrap, type Ctx, type Move, type State } from "./engine";
import { GROWN_UP_NOTES } from "./notes";
import { dialResult, pressKey } from "./phone";
import { CROSS_TIME, MARGIN, STOP_P, carFrom, clone, isSafeToCross, lookOrder, nearFrom, newTraffic, pedSignal, step, verdictText, walkCollides, type Car, type Traffic } from "./road";

let failed = 0;
const fail = (msg: string) => {
    failed++;
    if (failed <= 40) console.log(`✗ ${msg}`);
};
const check = (name: string, ok: boolean, detail = "") => {
    if (!ok) fail(detail ? `${name}: ${detail}` : name);
};
const eq = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

const byId = (id: string): Activity => {
    const a = ACTIVITIES.find((x) => x.id === id);
    if (!a) throw new Error(`no activity ${id}`);
    return a;
};
const uk = COUNTRIES.find((c) => c.id === "uk") as Country;
const us = COUNTRIES.find((c) => c.id === "us") as Country;
const SAFE = { safe: true, reason: "ok" as const };

/** Play moves one by one. Moves that are refused are collected. */
function play(a: Activity, ctx: Ctx, moves: Move[]): { state: State; refused: number } {
    let state = startState();
    let refused = 0;
    for (const m of moves) {
        const r = attempt(a, state, m, m.id === "go" ? { ...ctx, verdict: SAFE } : ctx);
        if (r.ok) state = r.state;
        else refused++;
    }
    return { state, refused };
}

// ---------------------------------------------------------------- road: look order and sides
{
    eq("left-hand traffic: look right, left, right", lookOrder("left"), ["right", "left", "right"]);
    eq("right-hand traffic: look left, right, left", lookOrder("right"), ["left", "right", "left"]);
    const leftHand = ["uk", "au", "sg"];
    const rightHand = ["us", "ca", "eu", "vn"];
    for (const c of COUNTRIES) {
        const want = leftHand.includes(c.id) ? "left" : rightHand.includes(c.id) ? "right" : "?";
        check(`${c.name} drives on the ${want}`, c.side === want, `has ${c.side}`);
        eq(`${c.name}: near lane traffic comes from the ${want === "left" ? "right" : "left"}`, nearFrom(c.side), want === "left" ? "right" : "left");
        eq(`${c.name}: far lane comes from the other side`, carFrom("far", c.side), want === "left" ? "left" : "right");
        eq(`${c.name}: the first look is towards the near lane`, crossSteps(c)[1], `look-${nearFrom(c.side)}`);
    }
}

// ---------------------------------------------------------------- road: the crossing model
const car = (p: number, v: number, lane: "near" | "far" = "near", runner = false): Car => ({ id: 1, lane, p, v, vmax: v === 0 ? 5 : v, runner, hue: 0 });
const world = (cars: Car[], mode: "free" | "lights" = "free", cycle = 0): Traffic => ({ mode, t: 0, rng: 1, nextSpawn: 1e9, nextId: 9, cars, cycle, carRed: cycle >= 14 });
{
    check("an empty road is safe", isSafeToCross(world([])).safe);
    check("a car 10 m away at 5 m/s is not safe", !isSafeToCross(world([car(-10, 5)])).safe);
    check("a car on the crossing is not safe", !isSafeToCross(world([car(2, 5)])).safe);
    check("a car 60 m away at 5 m/s (12 s) is safe", isSafeToCross(world([car(-60, 5)])).safe);
    const edge = (CROSS_TIME + MARGIN) * 5;
    check("a car just inside the time needed is not safe", !isSafeToCross(world([car(-(edge - 1), 5)])).safe);
    check("a car just outside the time needed is safe", isSafeToCross(world([car(-(edge + 1), 5)])).safe);
    check("a car that has gone past is safe", isSafeToCross(world([car(20, 5)])).safe);
    check("a car in the far lane counts too", !isSafeToCross(world([car(-8, 5, "far")])).safe);
    check("a car that has gone past and a far car: only the far car matters", !isSafeToCross(world([car(30, 5), car(-8, 5, "far")])).safe);
    // the brute force walk agrees on these hand-made cases
    for (const [p, v] of [[-10, 5], [-30, 5.5], [-60, 4], [3, 5], [-45, 5]] as const) {
        const w = world([car(p, v)]);
        if (isSafeToCross(w).safe) check(`brute force: p=${p} v=${v} said safe, so nobody is hit`, !walkCollides(w));
    }
    check("brute force: a car 10 m away would be hit", walkCollides(world([car(-10, 5)])));
    check("brute force: an empty road has no hit", !walkCollides(world([])));
    // the lights
    check("red person: not safe, even on an empty road", !isSafeToCross(world([], "lights", 5)).safe && pedSignal(world([], "lights", 5)) === "stop");
    check("green person with the cars stopped: safe", isSafeToCross(world([car(STOP_P, 0)], "lights", 19)).safe && pedSignal(world([], "lights", 19)) === "walk");
    check("flashing green person: do not start", !isSafeToCross(world([], "lights", 24)).safe && pedSignal(world([], "lights", 24)) === "flash");
    check("green person but a car is still running through: not safe", !isSafeToCross(world([car(-1, 5, "near", true)], "lights", 19)).safe);
    eq("the light cycle gives the walk phase only while cars wait", [0, 10, 14, 17.9, 18, 21.9, 22, 26.9, 27, 29.9].map((c) => pedSignal(world([], "lights", c))), ["stop", "stop", "stop", "stop", "walk", "walk", "flash", "flash", "stop", "stop"]);
}

// Run the street for a long time. Whenever the model says "safe", walk across with the traffic still moving.
const sweep: Record<string, { checked: number; safe: number; hits: number }> = {};
for (const mode of ["free", "lights"] as const) {
    const stat = { checked: 0, safe: 0, hits: 0 };
    for (let seed = 1; seed <= 8; seed++) {
        const t = newTraffic(seed, mode);
        for (let i = 0; i < 400 * 20; i++) {
            step(t, 0.05);
            if (i % 5 !== 0) continue;
            stat.checked++;
            const said = isSafeToCross(t).safe;
            const hit = walkCollides(t);
            if (said) stat.safe++;
            if (said && hit) stat.hits++;
        }
    }
    sweep[mode] = stat;
    check(`${mode}: the model never says safe when the walk would be hit (${stat.hits} bad)`, stat.hits === 0);
    check(`${mode}: there are safe moments to cross (${stat.safe} of ${stat.checked})`, stat.safe > stat.checked * 0.08);
    check(`${mode}: and unsafe moments`, stat.safe < stat.checked * 0.9);
}
{
    // cars in the same lane never overlap, and they stop at the line on red
    let overlaps = 0;
    let stoppedAtLine = 0;
    let crossedOnRed = 0;
    for (let seed = 1; seed <= 4; seed++) {
        const t = newTraffic(seed, "lights");
        for (let i = 0; i < 300 * 20; i++) {
            step(t, 0.05);
            for (const lane of ["near", "far"] as const) {
                const cs = t.cars.filter((c) => c.lane === lane).sort((a, b) => b.p - a.p);
                for (let k = 1; k < cs.length; k++) if (cs[k - 1].p - 4.2 < cs[k].p - 0.01) overlaps++;
            }
            if (t.cycle > 19 && t.cycle < 21.9) {
                for (const c of t.cars) {
                    if (c.p >= -0.01 && c.p < 8) crossedOnRed++;
                    if (c.p <= STOP_P + 0.01 && c.v < 0.01 && c.p > STOP_P - 0.5) stoppedAtLine++;
                }
            }
        }
    }
    check(`cars never overlap each other (${overlaps})`, overlaps === 0);
    check(`no car is on the crossing while the green person shows (${crossedOnRed})`, crossedOnRed === 0);
    check("cars do wait at the stop line", stoppedAtLine > 0);
    // a deep copy is independent
    const a = newTraffic(2, "free");
    const b = clone(a);
    step(b, 1);
    check("clone is independent", a.t === 0 && b.t === 1);
    // the same seed gives the same street
    eq("seeded traffic repeats", newTraffic(5, "free").cars.map((c) => [c.lane, Math.round(c.p * 100)]), newTraffic(5, "free").cars.map((c) => [c.lane, Math.round(c.p * 100)]));
    check("the verdict texts are all different", new Set(["ok", "car-close", "car-on-crossing", "light-red", "light-flash"].map((r) => verdictText({ safe: r === "ok", reason: r as never }))).size === 5);
}

// ---------------------------------------------------------------- the crossing activities, step by step
{
    for (const c of COUNTRIES) {
        for (const id of ["road-look", "road-lights"]) {
            const a = byId(id);
            const ctx = { country: c };
            const first = nearFrom(c.side);
            const other = first === "left" ? "right" : "left";
            // wrong direction first is refused
            const wrongFirst = attempt(a, attempt(a, startState(), { id: "stop" }, ctx).state, { id: `look-${other}` }, ctx);
            check(`${c.name}/${id}: looking the wrong way first is refused`, !wrongFirst.ok && wrongFirst.why.includes(first));
            // go too early is refused, and so is go on an unsafe road
            check(`${c.name}/${id}: go at the start is refused`, !attempt(a, startState(), { id: "go" }, { ...ctx, verdict: SAFE }).ok);
            let st = startState();
            for (const m of crossSteps(c).slice(0, -1)) st = attempt(a, st, { id: m }, ctx).state;
            for (const reason of ["car-close", "car-on-crossing", "light-red", "light-flash"] as const) {
                const r = attempt(a, st, { id: "go" }, { ...ctx, verdict: { safe: false, reason } });
                check(`${c.name}/${id}: go on '${reason}' is refused`, !r.ok && r.state === st && r.why.length > 10);
            }
            check(`${c.name}/${id}: go with no verdict is refused`, !attempt(a, st, { id: "go" }, ctx).ok);
            const done = attempt(a, st, { id: "go" }, { ...ctx, verdict: SAFE });
            check(`${c.name}/${id}: go on a safe road finishes`, done.ok && isSolved(a, done.state, ctx));
        }
    }
}

// ---------------------------------------------------------------- hazard pictures
{
    const keys: Record<string, string[]> = { "home-kitchen": ["pan", "kettle", "spray", "pills"], "home-living": ["stairs", "beads", "socket", "heater"] };
    for (const [id, key] of Object.entries(keys)) {
        const a = byId(id);
        if (a.body.kind !== "hazards") {
            fail(`${id} is not a hazard picture`);
            continue;
        }
        const spots = a.body.spots;
        eq(`${id}: the hazards are exactly the answer key`, spots.filter((s) => s.hazard).map((s) => s.id).sort(), key.slice().sort());
        check(`${id}: at least 4 safe things to leave alone`, spots.filter((s) => !s.hazard).length >= 4);
        for (const s of spots) {
            check(`${id}/${s.id}: inside the picture`, s.x - s.r >= 0 && s.x + s.r <= 400 && s.y - s.r >= 0 && s.y + s.r <= 260, `${s.x},${s.y} r${s.r}`);
            check(`${id}/${s.id}: big enough to tap (radius at least 17)`, s.r >= 17);
            for (const d of [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) {
                const hit = spotAt(spots, s.x + d[0] * s.r, s.y + d[1] * s.r);
                check(`${id}/${s.id}: a tap on it finds it`, hit?.id === s.id, `found ${hit?.id}`);
            }
            check(`${id}/${s.id}: a tap just outside finds nothing here`, spotAt(spots.filter((o) => o.id === s.id), s.x + s.r + 1, s.y) === undefined);
            for (const o of spots) if (o.id < s.id) check(`${id}: ${s.id} and ${o.id} do not overlap`, Math.hypot(o.x - s.x, o.y - s.y) > o.r + s.r);
        }
        // hazards are accepted, safe things are not
        let st = startState();
        for (const s of spots.filter((x) => !x.hazard)) {
            const r = attempt(a, st, { id: s.id }, { country: uk });
            check(`${id}/${s.id}: a safe thing is not counted`, !r.ok && r.state.done.length === 0 && r.why.length > 5);
        }
        for (const s of spots.filter((x) => x.hazard)) {
            const r = attempt(a, st, { id: s.id }, { country: uk });
            check(`${id}/${s.id}: a hazard is counted`, r.ok && r.state.done.length === st.done.length + 1);
            st = r.state;
            const again = attempt(a, st, { id: s.id }, { country: uk });
            check(`${id}/${s.id}: it is not counted twice`, !again.ok || isSolved(a, st, { country: uk }));
        }
        check(`${id}: solved after all hazards`, isSolved(a, st, { country: uk }));
    }
}

// ---------------------------------------------------------------- fire rules
{
    const a = byId("home-alarm");
    if (a.body.kind === "order") {
        const key = ["The alarm beeps. Stop playing.", "Walk or crawl low to the way out.", "Go outside to the meeting place.", "Call for help from outside.", "Stay out. Never go back in."];
        eq("fire order: the steps are in the expected order", a.body.steps.map((s) => s.text), key);
        // of all 120 orders, exactly one is accepted all the way through
        const ids = a.body.steps.map((s) => s.id);
        const perms: string[][] = [];
        const permute = (rest: string[], acc: string[]) => (rest.length === 0 ? perms.push(acc) : rest.forEach((r, i) => permute([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, r])));
        permute(ids, []);
        const accepted = perms.filter((p) => play(a, { country: uk }, p.map((id) => ({ id }))).refused === 0);
        eq("fire order: only one of the 120 orders is accepted", [perms.length, accepted.length, accepted[0]?.join(",")], [120, 1, ids.join(",")]);
        check("fire order: 'call for help' comes after 'go outside'", ids.indexOf("call") > ids.indexOf("out"));
        check("fire order: 'stay out' is last", ids[ids.length - 1] === "stay");
    } else fail("home-alarm is not an order activity");
    const f = byId("home-fire");
    if (f.body.kind === "choose") {
        const rightTexts = f.body.rounds.map((r) => r.options.find((o) => o.right)?.text);
        eq("fire escape: the right choices", rightTexts, ["Stop and head for the way out", "Stay low and crawl", "Go out to the meeting place", "Stay out and call for help"]);
        for (const r of f.body.rounds) for (const o of r.options) if (/hide|hiding|back|pack|play|stand|wait/i.test(o.text)) check(`fire escape: '${o.text}' is not a right answer`, !o.right);
        check("fire escape: has a scene stage for each round", f.body.scene === "fire" && f.body.rounds.length === 4);
        check("fire escape has the alarm button, kitchen picture does not", f.alarm === true && byId("home-kitchen").alarm !== true);
    }
    eq("the alarm sample button is only in the fire activities", ACTIVITIES.filter((x) => x.alarm).map((x) => x.id), ["home-alarm", "home-fire"]);
}

// ---------------------------------------------------------------- emergency numbers
const VERIFIED: Record<string, Record<string, Service[]>> = {
    uk: { "999": ["police", "fire", "ambulance"], "112": ["police", "fire", "ambulance"] },
    us: { "911": ["police", "fire", "ambulance"] },
    ca: { "911": ["police", "fire", "ambulance"] },
    eu: { "112": ["police", "fire", "ambulance"] },
    au: { "000": ["police", "fire", "ambulance"], "112": ["police", "fire", "ambulance"] },
    sg: { "995": ["fire", "ambulance"], "999": ["police"] },
    vn: { "113": ["police"], "114": ["fire"], "115": ["ambulance"] },
};
let phoneChecks = 0;
{
    eq("the countries are the verified set", COUNTRIES.map((c) => c.id).sort(), Object.keys(VERIFIED).sort());
    for (const c of COUNTRIES) {
        const want = VERIFIED[c.id];
        eq(`${c.name}: numbers match the verified list`, Object.fromEntries(c.numbers.map((n) => [n.digits, n.services.slice().sort()])), Object.fromEntries(Object.entries(want).map(([k, v]) => [k, v.slice().sort()])));
        for (const need of ["police", "fire", "ambulance"] as Service[]) {
            // every number from 0 to 9999 (with leading zeros, 1 to 4 digits)
            const accepted: string[] = [];
            for (let len = 1; len <= 4; len++) {
                for (let n = 0; n < 10 ** len; n++) {
                    const digits = String(n).padStart(len, "0");
                    const r = dialResult(c, digits, need);
                    phoneChecks++;
                    const shouldWork = Object.entries(want).some(([k, v]) => k === digits && v.includes(need));
                    if (r.ok !== shouldWork) fail(`${c.name}: dialling ${digits} for ${need} gave ${r.ok}, want ${shouldWork}`);
                    if (r.ok) accepted.push(digits);
                    else if (r.message.length < 10) fail(`${c.name}: ${digits} has no explanation`);
                }
            }
            eq(`${c.name}: the only numbers that work for ${need}`, accepted.sort(), Object.entries(want).filter(([, v]) => v.includes(need)).map(([k]) => k).sort());
            eq(`${c.name}: numbersFor(${need})`, numbersFor(c, need).map((n) => n.digits).sort(), accepted.slice().sort());
        }
        check(`${c.name}: empty number gives a gentle prompt`, !dialResult(c, "", "fire").ok && dialResult(c, "", "fire").kind === "empty");
    }
    // other countries' numbers do not work
    check("UK: 911 does not work", !dialResult(uk, "911", "fire").ok);
    check("US: 999 does not work", !dialResult(us, "999", "fire").ok);
    const sg = COUNTRIES.find((c) => c.id === "sg") as Country;
    const vn = COUNTRIES.find((c) => c.id === "vn") as Country;
    check("Singapore: 999 is police only", dialResult(sg, "999", "police").ok && !dialResult(sg, "999", "fire").ok && dialResult(sg, "999", "fire").kind === "wrong-service");
    check("Singapore: 995 is fire and ambulance, not police", dialResult(sg, "995", "fire").ok && dialResult(sg, "995", "ambulance").ok && !dialResult(sg, "995", "police").ok);
    check("Singapore: 112 is not in the verified list", !dialResult(sg, "112", "fire").ok);
    check("Vietnam: 115 is for ambulance not fire", !dialResult(vn, "115", "fire").ok && dialResult(vn, "115", "ambulance").ok);
    check("wrong-service message names the right number", dialResult(vn, "113", "fire").message.includes("114"));
    // keypad
    eq("keypad: digits add up", ["9", "9", "9"].reduce((d, k) => pressKey(d, k), ""), "999");
    eq("keypad: at most 4 digits", "123456".split("").reduce((d, k) => pressKey(d, k), ""), "1234");
    eq("keypad: delete", pressKey("99", "del"), "9");
    eq("keypad: delete on empty", pressKey("", "del"), "");
    eq("keypad: letters are ignored", pressKey("9", "x"), "9");
    // the pretend phone code never talks to anything
    const here = join(__dirname, "..", "components");
    const sources = [join(__dirname, "phone.ts"), join(here, "safe", "PhoneGame.tsx"), join(here, "safe", "PhoneView.tsx"), join(__dirname, "countries.ts")];
    for (const file of sources) {
        const text = readFileSync(file, "utf8");
        for (const bad of ["fetch(", "XMLHttpRequest", "sendBeacon", "WebSocket", "tel:", "sms:", "window.open", "location.href", "navigator.", "import(\"http"]) check(`${file.split("/").pop()} does not use ${bad}`, !text.includes(bad));
    }
    const phoneText = readFileSync(join(here, "safe", "PhoneGame.tsx"), "utf8") + readFileSync(join(here, "safe", "PhoneView.tsx"), "utf8");
    check("the phone says it is pretend", /pretend/i.test(phoneText) && phoneText.includes("PRETEND PHONE"));
    check("the phone warns to call only in real emergencies", phoneText.includes("real emergency"));
    check("every country has an emergency number card", COUNTRIES.every((c) => c.numbers.length >= 1 && c.numbers.every((n) => /^[0-9]{3}$/.test(n.digits))));
    check("the countries file lists where it was checked", readFileSync(join(__dirname, "countries.ts"), "utf8").includes("Checked against"));
}

// ---------------------------------------------------------------- online privacy, trusted circle, secrets
{
    const sortKey = (id: string, want: Record<string, string[]>) => {
        const a = byId(id);
        if (a.body.kind !== "sort") return fail(`${id} is not a sort`);
        const got: Record<string, string[]> = {};
        for (const i of a.body.items) (got[i.side] ??= []).push(i.text);
        for (const k of Object.keys(want)) got[k] = (got[k] ?? []).sort();
        eq(`${id}: sorted as the key says`, got, Object.fromEntries(Object.entries(want).map(([k, v]) => [k, v.slice().sort()])));
        // every card goes in its box, and only there
        for (const i of a.body.items) {
            for (const side of [a.body.left.side, a.body.right.side]) {
                const r = attempt(a, startState(), { id: i.id, side }, { country: uk });
                check(`${id}/${i.text} -> ${side}`, r.ok === (i.side === side));
            }
        }
    };
    sortKey("online-private", { private: ["My full name", "My home address", "My school name", "My password", "My phone number"], share: ["My favourite colour", "My favourite animal", "A joke I like"] });
    sortKey("body-secrets", {
        surprise: ["A surprise party for Gran", "A present hidden until birthday", "A drawing for Mum, kept secret for now"],
        worry: ["A secret that makes my tummy feel funny", "'Do not tell your mum or dad'", "A gift, and 'keep it a secret'", "A secret that I was told never to tell"],
    });
    sortKey("body-touch", {
        ok: ["A high five from a friend", "A hug from family when I want one", "A doctor checks me with my grown-up there"],
        notok: ["Someone asks to see my private parts", "Someone asks me to touch their private parts", "Tickling goes on after I say stop", "A touch that makes me feel worried"],
    });
    sortKey("online-kind", { kind: ["Great job!", "Want to play together?", "I like your drawing", "Thanks for helping me"], unkind: ["You are rubbish at this", "Nobody likes you", "You cannot play with us"] });
    sortKey("help-when", {
        call: ["There is a fire in the house", "Someone is hurt and will not wake up", "Someone is in danger and needs help now", "Smoke is coming from a building"],
        nocall: ["I lost my toy", "I am bored", "My brother took my snack"],
    });
    sortKey("water-buddy", {
        safe: ["Swim with a grown-up watching", "Swim where a lifeguard is on duty", "Wear a float when a grown-up says so"],
        unsafe: ["Swim alone at the lake", "Swim when nobody knows where I am", "Jump in where I cannot see the bottom"],
    });
    sortKey("water-sun", {
        smart: ["Wear a sun hat", "Put on sun cream", "Sit in the shade at midday", "Wear a light shirt with sleeves"],
        notsmart: ["Play in the hot sun all day with no hat", "Skip the cream because it is cloudy"],
    });
    // the trusted circle
    const c = byId("body-circle");
    if (c.body.kind === "circle") {
        const trusted = ["Mum or Dad", "Gran or Grandad", "My teacher", "My doctor or nurse", "A police officer", "My carer at home"];
        const notTrusted = ["Someone I only met online", "A stranger at the park", "Someone who asks for secrets"];
        eq("circle: trusted people", c.body.items.filter((i) => i.side === "in").map((i) => i.text).sort(), trusted.slice().sort());
        eq("circle: people who are not in it", c.body.items.filter((i) => i.side !== "in").map((i) => i.text).sort(), notTrusted.slice().sort());
        for (const i of c.body.items) {
            const r = attempt(c, startState(), { id: i.id, side: "in" }, { country: uk });
            check(`circle: ${i.text} ${trusted.includes(i.text) ? "goes in" : "stays out"}`, r.ok === trusted.includes(i.text));
            check(`circle: ${i.text} has one or two short lines`, wrap(i.text, 16).length <= 2 && wrap(i.text, 16).every((l) => l.length <= 18), JSON.stringify(wrap(i.text, 16)));
        }
        const all = play(c, { country: uk }, notTrusted.map((t) => ({ id: (c.body as { items: { id: string; text: string }[] }).items.find((i) => i.text === t)!.id })));
        check("circle: putting only the others in gets nowhere", all.state.done.length === 0 && all.refused === 3);
    }
    // the phone call practice follows the order name, place, what happened, stay
    const call = byId("help-call");
    if (call.body.kind === "phone-call") {
        eq("pretend call: the right answers", call.body.rounds.map((r) => r.options.find((o) => o.right)?.text), ["My name is Sam.", "I am at 12 Oak Road, the red door.", "Gran fell and will not wake up.", "OK, I will stay and listen."]);
        const st = attempt(call, startState(), { id: "my answer" }, { country: uk });
        check("pretend call: answers before dialling are refused", !st.ok);
    }
    const say = byId("help-say");
    if (say.body.kind === "order") eq("what to say: name, place, what happened, stay on the phone", say.body.steps.map((s) => s.id), ["name", "where", "what", "stay"]);
    const bs = byId("body-say");
    if (bs.body.kind === "order") eq("say no, go, tell, keep telling", bs.body.steps.map((s) => s.id), ["no", "go", "tell", "again"]);
}

// ---------------------------------------------------------------- every activity
const whys: string[] = [];
let wrongRejected = 0;
{
    const ids = new Set<string>();
    for (const a of ACTIVITIES) {
        check(`${a.id}: unique id`, !ids.has(a.id));
        ids.add(a.id);
        check(`${a.id}: world exists`, a.world >= 0 && a.world < WORLDS.length);
        check(`${a.id}: has an intro and something to learn`, a.intro.length > 10 && a.learned.length > 10);
        const b = a.body;
        if (b.kind === "choose" || b.kind === "phone-call") {
            for (const [ri, r] of b.rounds.entries()) {
                check(`${a.id} round ${ri}: 3 options`, r.options.length === 3);
                check(`${a.id} round ${ri}: distinct options`, new Set(r.options.map((o) => o.text)).size === r.options.length && new Set(r.options.map((o) => o.id)).size === r.options.length);
                check(`${a.id} round ${ri}: exactly one right answer`, r.options.filter((o) => o.right).length === 1);
                for (const o of r.options) check(`${a.id} round ${ri}/${o.id}: has a reason`, o.why.length > 8);
            }
        }
        if (b.kind === "sort") {
            check(`${a.id}: both boxes are used`, new Set(b.items.map((i) => i.side)).size === 2 && b.items.some((i) => i.side === b.left.side) && b.items.some((i) => i.side === b.right.side));
            check(`${a.id}: item ids are unique`, new Set(b.items.map((i) => i.id)).size === b.items.length);
        }
        if (b.kind === "order") check(`${a.id}: at least 3 steps, ids unique`, b.steps.length >= 3 && new Set(b.steps.map((s) => s.id)).size === b.steps.length);

        for (const country of COUNTRIES) {
            const ctx = { country };
            const sol = solution(a, ctx);
            check(`${a.id}/${country.id}: not solved at the start`, !isSolved(a, startState(), ctx));
            check(`${a.id}/${country.id}: the solution has ${needed(a, ctx)} moves`, sol.length === needed(a, ctx));
            const { state, refused } = play(a, ctx, sol);
            check(`${a.id}/${country.id}: solvable (${state.done.length}/${needed(a, ctx)}, ${refused} refused)`, isSolved(a, state, ctx) && refused === 0);
            // not solved by one move short
            const short = play(a, ctx, sol.slice(0, -1));
            check(`${a.id}/${country.id}: one move short is not solved`, !isSolved(a, short.state, ctx));
        }

        // wrong moves at every point along the solution
        const ctx = { country: uk };
        const sol = solution(a, ctx);
        let st = startState();
        for (const m of sol.concat([{ id: "__end" }])) {
            const wrong: Move[] = [];
            if (b.kind === "choose" || b.kind === "phone-call") {
                const ri = b.kind === "choose" ? st.done.length : st.done.length - 1;
                if (b.kind === "phone-call" && st.done.length === 0) for (const d of ["000", "911", "999", "12", "4", "123", "1111"]) if (!numbersFor(uk, "ambulance").some((n) => n.digits === d)) wrong.push({ id: d });
                if (ri >= 0 && ri < b.rounds.length) for (const o of b.rounds[ri].options) if (!o.right) wrong.push({ id: o.id });
            } else if (b.kind === "hazards") {
                for (const s of b.spots) if (!s.hazard) wrong.push({ id: s.id });
            } else if (b.kind === "sort") {
                const next = b.items.find((i) => !st.done.includes(i.id));
                if (next) wrong.push({ id: next.id, side: next.side === b.left.side ? b.right.side : b.left.side });
            } else if (b.kind === "circle") {
                for (const i of b.items) if (i.side !== "in") wrong.push({ id: i.id, side: "in" });
            } else if (b.kind === "order") {
                for (const s of b.steps) if (s.id !== b.steps[st.done.length]?.id && !st.done.includes(s.id)) wrong.push({ id: s.id });
            } else if (b.kind === "phone-dial") {
                for (const d of ["911", "000", "12", "1", "5555", "", "113"]) if (!numbersFor(uk, b.needs[st.done.length] ?? "fire").some((n) => n.digits === d)) wrong.push({ id: d });
            } else if (b.kind === "cross") {
                const seq = crossSteps(uk);
                const want = seq[st.done.length];
                if (want?.startsWith("look-")) wrong.push({ id: want === "look-left" ? "look-right" : "look-left" });
                if (want && want !== "go") wrong.push({ id: "go" });
                if (want && want !== "stop") wrong.push({ id: "stop" });
                if (want === "stop") wrong.push({ id: "listen" });
            }
            for (const w of wrong) {
                const r = attempt(a, st, w, { country: uk, verdict: w.id === "go" ? SAFE : undefined });
                const gentle = r.why.length > 8;
                if (r.ok || r.state !== st || !gentle) fail(`${a.id}: wrong move ${JSON.stringify(w)} was not rejected gently (ok=${r.ok}, why='${r.why}')`);
                else {
                    wrongRejected++;
                    whys.push(r.why);
                }
            }
            if (m.id === "__end") break;
            const r = attempt(a, st, m, m.id === "go" ? { country: uk, verdict: SAFE } : { country: uk });
            st = r.state;
        }
    }
    // unsafe "go" moves
    const look = byId("road-look");
    let st = startState();
    for (const id of crossSteps(uk).slice(0, -1)) st = attempt(look, st, { id }, { country: uk }).state;
    for (const reason of ["car-close", "car-on-crossing", "light-red", "light-flash"] as const) {
        const r = attempt(look, st, { id: "go" }, { country: uk, verdict: { safe: false, reason } });
        if (!r.ok && r.state === st) {
            wrongRejected++;
            whys.push(r.why);
        } else fail(`go on ${reason} was accepted`);
    }
    // hand-written wrong answers from a child's point of view
    const hand: [string, Move][] = [
        ["online-private", { id: "a", side: "share" }],
        ["online-private", { id: "b", side: "share" }],
        ["online-private", { id: "d", side: "share" }],
        ["body-secrets", { id: "d", side: "surprise" }],
        ["body-secrets", { id: "e", side: "surprise" }],
        ["body-touch", { id: "d", side: "ok" }],
        ["help-when", { id: "e", side: "call" }],
        ["home-medicine", { id: "b" }],
        ["home-fire", { id: "b" }],
        ["online-who", { id: "b" }],
    ];
    for (const [id, m] of hand) {
        const a = byId(id);
        const r = attempt(a, startState(), m, { country: uk });
        check(`hand-written wrong answer ${id} ${JSON.stringify(m)} is rejected`, !r.ok && r.state.done.length === 0 && r.why.length > 8);
        whys.push(r.why);
        wrongRejected++;
    }
    check(`at least 30 wrong answers rejected (${wrongRejected})`, wrongRejected >= 30);
    check("every wrong answer has a reason", whys.every((w) => w.length > 8));
}

// ---------------------------------------------------------------- the world map
{
    check("at least 28 activities", ACTIVITIES.length >= 28, `${ACTIVITIES.length}`);
    eq("six worlds", WORLDS.map((w) => w.id), ["road", "home", "water", "online", "body", "help"]);
    for (const [wi, w] of WORLDS.entries()) check(`${w.title} has activities`, ACTIVITIES.filter((a) => a.world === wi).length >= 4);
    eq("stars: no slips, a couple, many", [starsFor(0), starsFor(1), starsFor(2), starsFor(3), starsFor(9)], [3, 2, 2, 1, 1]);
    // choices are shuffled but the shuffle is steady and loses nothing
    const xs = [1, 2, 3, 4, 5, 6];
    eq("shuffle keeps every item", shuffled(xs, 5).slice().sort(), xs);
    eq("shuffle repeats for the same seed", shuffled(xs, seedOf("abc")), shuffled(xs, seedOf("abc")));
    check("the right answer is not always first", ACTIVITIES.filter((a) => a.body.kind === "choose").some((a) => a.body.kind === "choose" && a.body.rounds.some((r) => shuffled(r.options, seedOf(a.id + r.prompt))[0].right === false)));
    const rightPositions = new Set<number>();
    for (const a of ACTIVITIES) if (a.body.kind === "choose") for (const r of a.body.rounds) rightPositions.add(shuffled(r.options, seedOf(a.id + r.prompt)).findIndex((o) => o.right));
    check("the right answer lands in every position across the game", rightPositions.size === 3, `positions ${[...rightPositions]}`);
}

// ---------------------------------------------------------------- text rules
const SCARY = ["die", "dies", "died", "dying", "dead", "death", "kill", "killed", "blood", "bleed", "bleeding", "crash", "crashed", "hit by", "run over", "knocked down", "injure", "injured", "injury", "wound", "scream", "terrified", "terrifying", "scared", "scary", "frightening", "frightened", "horrible", "abuse", "abused", "attack", "kidnap", "drown", "drowned", "drowning", "choke", "poison", "poisonous", "weapon", "gun", "knife", "predator", "naked", "hurt badly", "burn", "burned", "burnt", "flames", "trapped", "monster"];
let textsChecked = 0;
{
    const all: string[] = [];
    for (const a of ACTIVITIES) all.push(...textsOf(a));
    all.push(...GROWN_UP_NOTES.slice(0, 3), ...GROWN_UP_NOTES.slice(4), ...whys);
    for (const r of ["ok", "car-close", "car-on-crossing", "light-red", "light-flash"]) all.push(verdictText({ safe: r === "ok", reason: r as never }));
    for (const c of COUNTRIES) {
        for (const need of ["fire", "ambulance", "police"] as Service[]) all.push(dialResult(c, "000000".slice(0, 3), need).message, dialResult(c, "", need).message);
    }
    for (const t of all) {
        textsChecked++;
        check(`no em-dash or en-dash in: ${t.slice(0, 40)}`, !/[—–]/.test(t));
        for (const w of SCARY) if (new RegExp(`\\b${w}\\b`, "i").test(t)) fail(`scary word '${w}' in: ${t}`);
        const sentences = t.split(/(?<=[.!?])\s+/).filter(Boolean);
        for (const s of sentences) {
            const words = s.trim().split(/\s+/).length;
            if (words > 14) fail(`sentence of ${words} words: ${s}`);
        }
    }
    // the grown-ups note may mention child protection; check it only for dashes and length
    for (const n of GROWN_UP_NOTES) {
        check("grown-up note has no dash", !/[—–]/.test(n));
        for (const s of n.split(/(?<=[.!?])\s+/)) check(`grown-up note sentence is not too long (${s.split(" ").length} words)`, s.split(/\s+/).length <= 40);
    }
    // the components and data files carry the same rules
    const files = [
        join(__dirname, "..", "components", "StaySafe.tsx"),
        ...["Guide", "StreetScene", "HazardScene", "FireScene", "PhoneView", "PhoneGame", "CircleView", "CrossGame", "Views"].map((n) => join(__dirname, "..", "components", "safe", `${n}.tsx`)),
        join(__dirname, "activities.ts"),
        join(__dirname, "notes.ts"),
    ];
    for (const f of files) {
        const text = readFileSync(f, "utf8");
        check(`${f.split("/").pop()}: no em-dash`, !text.includes("—"));
        check(`${f.split("/").pop()}: LF line endings`, !text.includes("\r"));
        const visible = text.replace(/\/\/.*$/gm, "");
        for (const w of SCARY) if (new RegExp(`(?<![A-Za-z-])${w}(?![A-Za-z-])`, "i").test(visible.replace(/className="[^"]*"/g, ""))) fail(`${f.split("/").pop()} contains scary word '${w}'`);
    }
}

if (failed > 0) {
    console.log(`\n${failed} check(s) failed`);
    process.exit(1);
}
console.log(
    `all good: ${ACTIVITIES.length} activities in ${WORLDS.length} worlds are solvable in all ${COUNTRIES.length} countries and none solved at the start, ` +
        `the crossing model was never wrong in ${sweep.free.checked + sweep.lights.checked} brute-force walks (${sweep.free.safe + sweep.lights.safe} safe moments), ` +
        `${phoneChecks} phone numbers checked against the verified list, ${wrongRejected} wrong answers rejected gently, ${textsChecked} texts follow the wording rules`
);
