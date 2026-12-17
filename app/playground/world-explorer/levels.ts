// The 36 levels of World Explorer and the rules that decide whether an answer is right.
// Every kind of level has the same shape: a start answer, steps (one tap, drop or choice), and `isSolved`.
// A wrong step is rejected and leaves the answer as it was.
import { buildKey, BUILD_TARGETS, type BuildAnswer } from "./flags";
import { CONTINENTS, COUNTRIES, OCEANS, countryByIso, inOceanBoxes, type Country } from "./facts";
import { continentAt, haversine, hemisphereEW, hemisphereNS, landAt, mapDirection, routeLength, shortestRoute, type Dir } from "./geo";
import type { Pt } from "./topo";

export type Quiz = { prompt: string; options: string[]; answer: number; flag?: string; emoji?: string; explain: string };
export type LabelItem = { key: string; label: string; type: "continent" | "ocean" };
export type PinTarget = { label: string; at: Pt; tol: number };
export type MatchLeft = { id: string; text: string; flag?: string };

type Base = { id: string; world: number; title: string; intro: string; hint: string; learned: string };
export type Level = Base &
    (
        | { kind: "label"; items: LabelItem[] }
        | { kind: "find"; targets: string[] }
        | { kind: "match"; left: MatchLeft[]; options: string[]; right: Record<string, string>; hideLeftText?: boolean }
        | { kind: "quiz"; questions: Quiz[] }
        | { kind: "build"; targets: string[] }
        | { kind: "pin"; targets: PinTarget[] }
        | { kind: "trip"; stops: string[] }
        | { kind: "shortest"; start: string; others: string[] }
    );

export type Answer =
    | { kind: "label"; placed: Record<string, Pt> }
    | { kind: "find"; done: string[] }
    | { kind: "match"; paired: Record<string, string> }
    | { kind: "quiz"; chosen: number[] }
    | { kind: "build"; built: (BuildAnswer | null)[] }
    | { kind: "pin"; pins: Pt[] }
    | { kind: "trip"; visited: string[] }
    | { kind: "shortest"; visited: string[] };

export type Step =
    | { kind: "label"; key: string; at: Pt }
    | { kind: "find"; iso2: string | null }
    | { kind: "match"; left: string; option: string }
    | { kind: "quiz"; choice: number }
    | { kind: "build"; index: number; answer: BuildAnswer }
    | { kind: "pin"; at: Pt }
    | { kind: "trip"; iso2: string | null }
    | { kind: "shortest"; iso2: string | null };

export const WORLDS = [
    { title: "Land and sea", icon: "🌊", blurb: "Seven continents and five oceans. Drag each name to the right place." },
    { title: "Find the country", icon: "🔍", blurb: "Zoom, drag and tap the country you are asked for." },
    { title: "Capitals", icon: "🏛️", blurb: "Which city is the capital?" },
    { title: "Flags", icon: "🚩", blurb: "Match flags and build your own." },
    { title: "Landmarks and animals", icon: "🦁", blurb: "Where do you find the Eiffel Tower or a kangaroo?" },
    { title: "Compass and globe", icon: "🧭", blurb: "North, south, east, west, the equator, latitude and longitude." },
    { title: "Travel the world", icon: "✈️", blurb: "Plan trips, measure distances and find the shortest route." },
];

// ---------- helpers ----------
function rng(seed: string) {
    let h = 2166136261;
    for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return () => {
        h = Math.imul(h ^ (h >>> 15), 2246822507);
        h = Math.imul(h ^ (h >>> 13), 3266489909);
        h ^= h >>> 16;
        return (h >>> 0) / 4294967296;
    };
}
function shuffle<T>(items: T[], seed: string): T[] {
    const r = rng(seed);
    const a = items.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}
const must = (iso2: string): Country => {
    const c = countryByIso(iso2);
    if (!c) throw new Error(`unknown country ${iso2}`);
    return c;
};

/** One right answer and two wrong ones, always put in a mixed order. */
function options3(right: string, wrong: string[], seed: string): { options: string[]; answer: number } {
    const options = shuffle([right, ...wrong.slice(0, 2)], seed);
    return { options, answer: options.indexOf(right) };
}
/** Two countries from other continents, so a wrong option is never also a right one. */
const otherCountries = (c: Country, seed: string) => shuffle(COUNTRIES.filter((x) => x.continent !== c.continent), seed).map((x) => x.name);

function whereQuiz(iso2: string, field: "landmark" | "animal"): Quiz {
    const c = must(iso2);
    const o = options3(c.name, otherCountries(c, `${field}${iso2}`), `${field}-o-${iso2}`);
    return field === "landmark"
        ? { prompt: `In which country can you see ${c.landmark}?`, ...o, explain: `${c.landmark} is in ${c.name}. The capital is ${c.capital}.` }
        : { prompt: `Which country is the home of the ${c.animal.toLowerCase()}?`, ...o, emoji: c.emoji, explain: `You can find the ${c.animal.toLowerCase()} in ${c.name}.` };
}

const DIR_WORDS: Record<Dir, string> = { north: "north", south: "south", east: "east", west: "west" };
function directionQuiz(from: string, to: string): Quiz {
    const a = must(from);
    const b = must(to);
    const d = mapDirection(a.cap, b.cap);
    if (!d) throw new Error(`no clear direction ${from} ${to}`);
    const right = DIR_WORDS[d];
    const wrong = (["north", "south", "east", "west"] as const).filter((x) => x !== d);
    const o = options3(right, shuffle(wrong, `dir${from}${to}`), `diro${from}${to}`);
    return { prompt: `On the map, which way is ${b.capital} from ${a.capital}?`, ...o, explain: `${b.capital} is to the ${right} of ${a.capital}.` };
}
function hemisphereQuiz(iso2: string, axis: "ns" | "ew"): Quiz {
    const c = must(iso2);
    const right = axis === "ns" ? hemisphereNS(c.cap[1]) : hemisphereEW(c.cap[0]);
    const all = axis === "ns" ? ["northern", "southern", "on the equator"] : ["eastern", "western", "on the prime meridian"];
    const o = options3(right, all.filter((x) => x !== right), `hem${axis}${iso2}`);
    return { prompt: `${c.capital} is in the ${axis === "ns" ? "north or south" : "east or west"} half of the world. Which hemisphere?`, ...o, explain: `${c.capital} is ${axis === "ns" ? `${Math.abs(c.cap[1]).toFixed(0)}° ${c.cap[1] > 0 ? "north" : "south"} of the equator` : `${Math.abs(c.cap[0]).toFixed(0)}° ${c.cap[0] > 0 ? "east" : "west"} of the prime meridian`}.` };
}
const fact = (prompt: string, right: string, wrong: string[], explain: string): Quiz => ({ prompt, ...options3(right, wrong, prompt), explain });

/** Distance questions use the haversine formula, rounded to the nearest 100 km. */
export const roundKm = (km: number) => Math.round(km / 100) * 100;
export const fmtKm = (km: number) => `${roundKm(km).toLocaleString("en-US")} km`;
function distanceQuiz(a: string, b: string): Quiz {
    const km = roundKm(haversine(must(a).cap, must(b).cap));
    const wrong = [Math.round((km * 0.5) / 100) * 100, Math.round((km * 1.7) / 100) * 100].map((n) => `${n.toLocaleString("en-US")} km`);
    return { prompt: `About how far is it by air from ${must(a).capital} to ${must(b).capital}?`, ...options3(`${km.toLocaleString("en-US")} km`, wrong, `dist${a}${b}`), explain: `A plane flies about ${km.toLocaleString("en-US")} km along the shortest path round the globe.` };
}
function longestQuiz(trips: [string, string][]): Quiz {
    const names = trips.map(([a, b]) => `${must(a).capital} to ${must(b).capital}`);
    const km = trips.map(([a, b]) => haversine(must(a).cap, must(b).cap));
    const best = km.indexOf(Math.max(...km));
    return { prompt: "Which trip is the longest?", options: names, answer: best, explain: `${names[best]} is about ${fmtKm(km[best])}.` };
}
const flagQuiz = (iso2: string, wrong: string[]): Quiz => ({ prompt: "Whose flag is this?", flag: iso2, ...options3(must(iso2).name, wrong.map((w) => must(w).name), `flag${iso2}`), explain: `This is the flag of ${must(iso2).name}.` });

function matchLevel(ids: string[], mode: "capital" | "flag", seed: string): { left: MatchLeft[]; options: string[]; right: Record<string, string> } {
    const cs = ids.map(must);
    const right: Record<string, string> = {};
    for (const c of cs) right[c.iso2] = mode === "capital" ? c.capital : c.name;
    return {
        left: cs.map((c) => (mode === "capital" ? { id: c.iso2, text: c.name, flag: c.iso2 } : { id: c.iso2, text: "", flag: c.iso2 })),
        options: shuffle(Object.values(right), seed),
        right,
    };
}

let n = 0;
const mk = (world: number, title: string, intro: string, hint: string, learned: string) => ({ id: `w${world}-${++n}`, world, title, intro, hint, learned });

const items = (cont: string[], oceans: string[]): LabelItem[] => [
    ...cont.map((code) => ({ key: code, label: CONTINENTS.find((c) => c.code === code)!.name, type: "continent" as const })),
    ...oceans.map((name) => ({ key: name, label: name, type: "ocean" as const })),
];

export const LEVELS: Level[] = [
    // ---------- 0: land and sea ----------
    { ...mk(0, "Three big lands", "Drag each name onto its land. Or tap a name, then tap the map.", "Africa is below Europe. Asia is the biggest and sits to the east.", "Africa, Europe and Asia are three continents."), kind: "label", items: items(["AF", "EU", "AS"], []) },
    { ...mk(0, "More lands", "Four more places to name.", "Antarctica is the white land at the very bottom.", "North America, South America, Oceania and Antarctica."), kind: "label", items: items(["NA", "SA", "OC", "AN"], []) },
    { ...mk(0, "Five oceans", "Drop each ocean name on the water. Not on land!", "The Pacific is the biggest. The Arctic is at the top and the Southern at the bottom.", "Pacific, Atlantic, Indian, Arctic and Southern oceans."), kind: "label", items: items([], OCEANS.map((o) => o.name)) },
    { ...mk(0, "The whole planet", "All seven continents and all five oceans.", "Zoom in if the names are in your way.", "You can name every big piece of land and water."), kind: "label", items: items(["AF", "AN", "AS", "EU", "NA", "OC", "SA"], OCEANS.map((o) => o.name)) },

    // ---------- 1: find the country ----------
    { ...mk(1, "The giants", "Tap each country when you see its name.", "Russia is the biggest country. Canada is just under it.", "The biggest countries in the world."), kind: "find", targets: ["RU", "CA", "US", "CN", "BR", "AU"] },
    { ...mk(1, "Europe", "Zoom in on Europe. Countries are small here!", "Spain and Portugal are at the bottom left.", "Countries of Europe."), kind: "find", targets: ["FR", "DE", "IT", "ES", "GB", "PL", "NO", "GR"] },
    { ...mk(1, "Asia", "Find these countries in Asia.", "Japan is an island chain on the right.", "Countries of Asia."), kind: "find", targets: ["JP", "IN", "TH", "KZ", "SA", "TR", "MN", "ID"] },
    { ...mk(1, "Africa", "Find these countries in Africa.", "Madagascar is the big island on the right.", "Countries of Africa."), kind: "find", targets: ["EG", "NG", "KE", "ZA", "MG", "MA", "ET", "DZ"] },
    { ...mk(1, "The Americas", "North and South America.", "Cuba is a long island below Florida.", "Countries of North and South America."), kind: "find", targets: ["MX", "CU", "PE", "AR", "CL", "CO", "VE", "EC"] },
    { ...mk(1, "Tiny countries", "The tiniest countries get an orange dot to tap. Zoom in for the others.", "Qatar sticks out into the sea beside Saudi Arabia.", "Small countries count too."), kind: "find", targets: ["QA", "JM", "CR", "FJ", "PA", "KR"] },

    // ---------- 2: capitals ----------
    { ...mk(2, "Capitals of Europe", "Match each country with its capital city.", "Tap a country, then tap a city.", "Paris, Berlin, Rome, Madrid and London."), kind: "match", ...matchLevel(["FR", "DE", "IT", "ES", "GB"], "capital", "cap1") },
    { ...mk(2, "Capitals of Asia", "Match each country with its capital.", "Beijing is in the north of China.", "Tokyo, Beijing, New Delhi, Bangkok and Seoul."), kind: "match", ...matchLevel(["JP", "CN", "IN", "TH", "KR"], "capital", "cap2") },
    { ...mk(2, "Capitals of Africa", "Match each country with its capital.", "Cairo is on the river Nile.", "Cairo, Nairobi, Abuja, Rabat and Addis Ababa."), kind: "match", ...matchLevel(["EG", "KE", "NG", "MA", "ET"], "capital", "cap3") },
    { ...mk(2, "Capitals of the Americas", "Match each country with its capital.", "Washington, D.C. is not in Washington state.", "Washington, D.C., Mexico City, Brasília, Buenos Aires and Lima."), kind: "match", ...matchLevel(["US", "MX", "BR", "AR", "PE"], "capital", "cap4") },
    { ...mk(2, "Tricky capitals", "These are the capitals that people often get wrong. The biggest city is not always the capital!", "Sydney is not the capital of Australia.", "Canberra, Ottawa, Brasília, Abuja, Ankara and Wellington."), kind: "match", ...matchLevel(["AU", "CA", "BR", "NG", "TR", "NZ"], "capital", "cap5") },
    {
        ...mk(2, "Capital puzzles", "Some countries have more than one capital, or a capital that is not the biggest city.", "Read the question slowly.", "South Africa has three capitals. Many capitals are not the biggest city."),
        kind: "quiz",
        questions: [
            fact("How many capitals does South Africa have?", "Three", ["One", "Two"], "South Africa has three: Pretoria, Cape Town and Bloemfontein."),
            fact("What is the capital of Australia?", "Canberra", ["Sydney", "Melbourne"], "Canberra is the capital. Sydney is bigger."),
            fact("What is the capital of Canada?", "Ottawa", ["Toronto", "Vancouver"], "Ottawa is the capital. Toronto is bigger."),
            fact("What is the capital of Brazil?", "Brasília", ["Rio de Janeiro", "São Paulo"], "Brasília was built to be the capital."),
            fact("What is the capital of Tanzania?", "Dodoma", ["Dar es Salaam", "Nairobi"], "Dodoma is the capital. Dar es Salaam is the biggest city. Nairobi is in Kenya."),
        ],
    },

    // ---------- 3: flags ----------
    { ...mk(3, "Four flags", "Match each flag with its country.", "Japan has one big red circle.", "Flags of Japan, Brazil, Germany and Canada."), kind: "match", ...matchLevel(["JP", "BR", "DE", "CA"], "flag", "fl1"), hideLeftText: true },
    { ...mk(3, "Six flags", "Match each flag with its country.", "The Union Jack is on the flag of the United Kingdom.", "Flags of the United States, United Kingdom, China, India, Spain and Australia."), kind: "match", ...matchLevel(["US", "GB", "CN", "IN", "ES", "AU"], "flag", "fl2"), hideLeftText: true },
    {
        ...mk(3, "Look-alikes", "These flags look a bit like each other. Look closely!", "Count the stripes and check the colours.", "Ireland and Italy, Russia and the Netherlands, Sweden and Norway."),
        kind: "quiz",
        questions: [flagQuiz("IE", ["IT", "NG"]), flagQuiz("IT", ["IE", "FR"]), flagQuiz("NL", ["RU", "FR"]), flagQuiz("RU", ["NL", "PL"]), flagQuiz("SE", ["NO", "IS"]), flagQuiz("NO", ["SE", "IS"])],
    },
    { ...mk(3, "Build a flag 1", "Pick the pattern and the colours. Copy the flag you see.", "First choose the pattern. Then pick a colour for each part.", "Germany, France, Italy and the Netherlands are made of three stripes."), kind: "build", targets: ["DE", "FR", "IT", "NL"] },
    { ...mk(3, "Build a flag 2", "Crosses and circles this time.", "In the Nordic flags the cross is pushed towards the pole side.", "Sweden, Norway, Iceland and Japan flags."), kind: "build", targets: ["SE", "NO", "IS", "JP"] },

    // ---------- 4: landmarks and animals ----------
    { ...mk(4, "Famous places 1", "Which country has this landmark?", "Think about the continent first.", "Landmarks of Europe and Asia."), kind: "quiz", questions: ["FR", "GB", "IT", "CN", "IN"].map((i) => whereQuiz(i, "landmark")) },
    { ...mk(4, "Famous places 2", "More landmarks from around the world.", "Machu Picchu is high in the Andes.", "Landmarks of the Americas, Africa and Oceania."), kind: "quiz", questions: ["EG", "PE", "AU", "US", "KE"].map((i) => whereQuiz(i, "landmark")) },
    { ...mk(4, "Animal homes", "Which country is the home of each animal?", "Kangaroos hop in Australia.", "Famous animals."), kind: "quiz", questions: ["AU", "CN", "MG", "NZ", "IN"].map((i) => whereQuiz(i, "animal")) },
    { ...mk(4, "Places and animals", "A mix of both.", "Some answers need a good guess.", "Landmarks and animals from many countries."), kind: "quiz", questions: [whereQuiz("TH", "animal"), whereQuiz("JP", "landmark"), whereQuiz("EC", "animal"), whereQuiz("GR", "landmark"), whereQuiz("ID", "animal"), whereQuiz("BR", "landmark")] },

    // ---------- 5: compass and globe ----------
    {
        ...mk(5, "North, south, east, west", "Maps usually have north at the top.", "North is up, south is down, east is right and west is left.", "How to read directions on a map."),
        kind: "quiz",
        questions: [
            fact("On most maps, which way is north?", "Up", ["Down", "To the right"], "North is at the top of most maps."),
            fact("The sun rises in the east. Which side of the map is east?", "Right", ["Left", "Down"], "East is on the right."),
            directionQuiz("KE", "EG"),
            directionQuiz("FR", "RU"),
            directionQuiz("JP", "CN"),
            directionQuiz("PE", "CL"),
        ],
    },
    {
        ...mk(5, "Equator and hemispheres", "The equator is an invisible line around the middle of the Earth.", "Above the equator is north. Below is south.", "The equator splits the Earth into a northern and a southern half."),
        kind: "quiz",
        questions: [
            fact("What do we call the line around the middle of the Earth?", "The equator", ["The prime meridian", "The tropic of snow"], "The equator is at 0° latitude."),
            hemisphereQuiz("EG", "ns"),
            hemisphereQuiz("AU", "ns"),
            hemisphereQuiz("PE", "ns"),
            hemisphereQuiz("JP", "ew"),
            hemisphereQuiz("MX", "ew"),
        ],
    },
    {
        ...mk(5, "Latitude and longitude", "Every place has two numbers. Tap the map to drop each pin. Aim close, you do not need to be exact.", "Latitude counts up and down from the equator. Longitude counts left and right from the prime meridian.", "Latitude and longitude give the address of any place on Earth."),
        kind: "pin",
        targets: [
            { label: "0° latitude, 0° longitude", at: [0, 0], tol: 8 },
            { label: "30° N, 30° E", at: [30, 30], tol: 8 },
            { label: "35° S, 150° E", at: [150, -35], tol: 8 },
            { label: "20° N, 100° W", at: [-100, 20], tol: 8 },
        ],
    },
    {
        ...mk(5, "Globe words", "Words that map makers use.", "Latitude lines are flat like a belt.", "Equator, prime meridian, latitude, longitude, poles."),
        kind: "quiz",
        questions: [
            fact("Lines of latitude run...", "Across, east to west", ["Up and down, north to south", "In circles round the poles only"], "Latitude lines go side to side. They are also called parallels."),
            fact("Lines of longitude run...", "Up and down, pole to pole", ["Across, east to west", "Only over the sea"], "Longitude lines are called meridians."),
            fact("What is the latitude of the equator?", "0°", ["90°", "45°"], "The equator is 0°. The poles are 90°."),
            fact("Which place is at 90° south?", "The South Pole", ["The equator", "The North Pole"], "The South Pole is at 90° S."),
            fact("The 0° line of longitude goes through London. Its name is...", "The prime meridian", ["The equator", "The date line"], "It is also called the Greenwich meridian."),
        ],
    },

    // ---------- 6: travel ----------
    { ...mk(6, "A trip through Europe", "Fly to each city in order. Tap the country when it is your turn.", "Start in the United Kingdom, then France.", "A plane flies in a straight line over the globe."), kind: "trip", stops: ["GB", "FR", "ES", "PT"] },
    { ...mk(6, "Across the ocean", "A longer trip over the Atlantic.", "The route ends in South America.", "Long flights bend on a flat map because the Earth is round."), kind: "trip", stops: ["GB", "US", "MX", "BR", "AR"] },
    { ...mk(6, "Around the world", "Six cities on four continents.", "Go east all the way round.", "You can circle the Earth by always flying east."), kind: "trip", stops: ["GB", "EG", "IN", "JP", "AU", "US"] },
    {
        ...mk(6, "How far?", "Distances come from the haversine formula. It works on a ball, not on a flat map.", "Think of the biggest ocean in the way.", "Flying distance between cities in kilometres."),
        kind: "quiz",
        questions: [distanceQuiz("GB", "FR"), distanceQuiz("GB", "US"), distanceQuiz("JP", "AU"), longestQuiz([["GB", "FR"], ["GB", "EG"], ["GB", "JP"]]), longestQuiz([["US", "MX"], ["US", "BR"], ["US", "AU"]])],
    },
    { ...mk(6, "Shortest trip: 3 stops", "Start at the plane. Visit every city once. Find the shortest total trip.", "Look for the city that is closest to the one you are in.", "Planners look for the shortest route."), kind: "shortest", start: "FR", others: ["IT", "DE", "ES"] },
    { ...mk(6, "Shortest trip: 4 stops", "More cities, more ways to go.", "A short trip does not zigzag.", "The nearest city first is not always best."), kind: "shortest", start: "EG", others: ["KE", "MA", "ET", "NG"] },
    { ...mk(6, "Shortest trip: 5 stops", "The biggest puzzle. There are 120 ways to fly it!", "Try going one way round the Pacific.", "A computer can try every route. You can use your head."), kind: "shortest", start: "US", others: ["MX", "JP", "AU", "CN", "CA"] },
];

// ---------- the rules ----------
export function startAnswer(l: Level): Answer {
    switch (l.kind) {
        case "label":
            return { kind: "label", placed: {} };
        case "find":
            return { kind: "find", done: [] };
        case "match":
            return { kind: "match", paired: {} };
        case "quiz":
            return { kind: "quiz", chosen: [] };
        case "build":
            return { kind: "build", built: l.targets.map(() => null) };
        case "pin":
            return { kind: "pin", pins: [] };
        case "trip":
            return { kind: "trip", visited: [] };
        case "shortest":
            return { kind: "shortest", visited: [] };
    }
}

const BUILD = new Map(BUILD_TARGETS.map((b) => [b.iso2, b.answer]));
export const buildTarget = (iso2: string): BuildAnswer => BUILD.get(iso2)!;

const near = (a: Pt, b: Pt, tol: number) => Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol;

/** Does a drop at `at` count for this label? */
export function labelFits(item: LabelItem, at: Pt): boolean {
    if (item.type === "continent") return continentAt(at[0], at[1]) === item.key;
    const ocean = OCEANS.find((o) => o.name === item.key);
    return !!ocean && landAt(at[0], at[1]) === null && inOceanBoxes(ocean.boxes, at[0], at[1]);
}

export function shortestKm(l: Level & { kind: "shortest" }): number {
    return shortestRoute(must(l.start).cap, l.others.map((o) => must(o).cap)).km;
}
export function tripKm(start: string, visited: string[]): number {
    return routeLength([start, ...visited].map((i) => must(i).cap));
}

/** Apply one step. A wrong step returns ok: false and the same answer. */
export function apply(l: Level, a: Answer, s: Step): { ok: boolean; answer: Answer } {
    const no = { ok: false, answer: a };
    if (l.kind !== a.kind || l.kind !== s.kind) return no;
    switch (l.kind) {
        case "label": {
            const item = l.items.find((i) => i.key === (s as Extract<Step, { kind: "label" }>).key);
            const st = s as Extract<Step, { kind: "label" }>;
            if (!item || !labelFits(item, st.at)) return no;
            return { ok: true, answer: { kind: "label", placed: { ...(a as Extract<Answer, { kind: "label" }>).placed, [item.key]: st.at } } };
        }
        case "find": {
            const done = (a as Extract<Answer, { kind: "find" }>).done;
            const st = s as Extract<Step, { kind: "find" }>;
            if (done.length >= l.targets.length || st.iso2 !== l.targets[done.length]) return no;
            return { ok: true, answer: { kind: "find", done: [...done, st.iso2] } };
        }
        case "match": {
            const paired = (a as Extract<Answer, { kind: "match" }>).paired;
            const st = s as Extract<Step, { kind: "match" }>;
            if (st.left in paired || l.right[st.left] !== st.option) return no;
            return { ok: true, answer: { kind: "match", paired: { ...paired, [st.left]: st.option } } };
        }
        case "quiz": {
            const chosen = (a as Extract<Answer, { kind: "quiz" }>).chosen;
            const st = s as Extract<Step, { kind: "quiz" }>;
            const q = l.questions[chosen.length];
            if (!q || st.choice !== q.answer) return no;
            return { ok: true, answer: { kind: "quiz", chosen: [...chosen, st.choice] } };
        }
        case "build": {
            const built = (a as Extract<Answer, { kind: "build" }>).built;
            const st = s as Extract<Step, { kind: "build" }>;
            const want = l.targets[st.index];
            if (want === undefined || built[st.index] || buildKey(st.answer) !== buildKey(buildTarget(want))) return no;
            return { ok: true, answer: { kind: "build", built: built.map((b, i) => (i === st.index ? st.answer : b)) } };
        }
        case "pin": {
            const pins = (a as Extract<Answer, { kind: "pin" }>).pins;
            const st = s as Extract<Step, { kind: "pin" }>;
            const t = l.targets[pins.length];
            if (!t || !near(st.at, t.at, t.tol)) return no;
            return { ok: true, answer: { kind: "pin", pins: [...pins, st.at] } };
        }
        case "trip": {
            const visited = (a as Extract<Answer, { kind: "trip" }>).visited;
            const st = s as Extract<Step, { kind: "trip" }>;
            if (visited.length >= l.stops.length || st.iso2 !== l.stops[visited.length]) return no;
            return { ok: true, answer: { kind: "trip", visited: [...visited, st.iso2] } };
        }
        case "shortest": {
            const visited = (a as Extract<Answer, { kind: "shortest" }>).visited;
            const st = s as Extract<Step, { kind: "shortest" }>;
            if (!st.iso2 || !l.others.includes(st.iso2) || visited.includes(st.iso2)) return no;
            return { ok: true, answer: { kind: "shortest", visited: [...visited, st.iso2] } };
        }
    }
}

export function isSolved(l: Level, a: Answer): boolean {
    if (l.kind !== a.kind) return false;
    switch (l.kind) {
        case "label":
            return l.items.every((i) => {
                const at = (a as Extract<Answer, { kind: "label" }>).placed[i.key];
                return !!at && labelFits(i, at);
            });
        case "find":
            return JSON.stringify((a as Extract<Answer, { kind: "find" }>).done) === JSON.stringify(l.targets);
        case "match": {
            const p = (a as Extract<Answer, { kind: "match" }>).paired;
            return l.left.every((x) => p[x.id] === l.right[x.id]);
        }
        case "quiz": {
            const c = (a as Extract<Answer, { kind: "quiz" }>).chosen;
            return c.length === l.questions.length && l.questions.every((q, i) => c[i] === q.answer);
        }
        case "build": {
            const b = (a as Extract<Answer, { kind: "build" }>).built;
            return l.targets.every((t, i) => !!b[i] && buildKey(b[i]!) === buildKey(buildTarget(t)));
        }
        case "pin": {
            const p = (a as Extract<Answer, { kind: "pin" }>).pins;
            return l.targets.length === p.length && l.targets.every((t, i) => near(p[i], t.at, t.tol));
        }
        case "trip":
            return JSON.stringify((a as Extract<Answer, { kind: "trip" }>).visited) === JSON.stringify(l.stops);
        case "shortest": {
            const v = (a as Extract<Answer, { kind: "shortest" }>).visited;
            return v.length === l.others.length && tripKm(l.start, v) <= shortestKm(l) + 0.5;
        }
    }
}

/** True once a shortest-route answer has every stop but is not the shortest. The game asks the player to try again. */
export const routeIsDone = (l: Level, a: Answer) => l.kind === "shortest" && a.kind === "shortest" && a.visited.length === l.others.length;

/** A list of steps that solves the level. */
export function solutionSteps(l: Level): Step[] {
    switch (l.kind) {
        case "label":
            return l.items.map((i) => ({ kind: "label", key: i.key, at: i.type === "continent" ? CONTINENTS.find((c) => c.code === i.key)!.spot : OCEANS.find((o) => o.name === i.key)!.spot }));
        case "find":
            return l.targets.map((iso2) => ({ kind: "find", iso2 }));
        case "match":
            return l.left.map((x) => ({ kind: "match", left: x.id, option: l.right[x.id] }));
        case "quiz":
            return l.questions.map((q) => ({ kind: "quiz", choice: q.answer }));
        case "build":
            return l.targets.map((t, index) => ({ kind: "build", index, answer: buildTarget(t) }));
        case "pin":
            return l.targets.map((t) => ({ kind: "pin", at: t.at }));
        case "trip":
            return l.stops.map((iso2) => ({ kind: "trip", iso2 }));
        case "shortest": {
            const best = shortestRoute(must(l.start).cap, l.others.map((o) => must(o).cap));
            return best.order.map((i) => ({ kind: "shortest", iso2: l.others[i] }));
        }
    }
}

export const levelStars = (wrong: number) => (wrong <= 1 ? 3 : wrong <= 4 ? 2 : 1);
