// Night Sky: the 32 levels in 8 worlds. A level is a start state, a goal (a yes/no check on the state)
// and a known solution. Quiz levels use `pick`: the answer the player chose.
import { dayLength, isRetrograde, jdOf, moonBody, moonEcliptic, moonPhase, norm180, objectAltAz, planetGeo, separation, sunBody, sunPosition, temperatureFromBV, type PhaseName } from "./astro";
import { STAR_BY_NAME } from "./stars";

export interface SkyState {
    lat: number; // degrees, north is positive
    date: string; // YYYY-MM-DD
    hour: number; // 0 to 24, local solar time at longitude 0 (the same as UT)
    az: number; // where the camera looks
    alt: number;
    pick: number | null; // chosen quiz answer
}
export type Panel = "moon" | "solar" | "trails";
export type PlanetFocus = "Venus" | "Mars" | "Jupiter";
export interface Quiz {
    q: string;
    options: [string, string, string];
    answer: number;
    /** For answers the engine can work out: returns the text of the right option */
    verify?: () => string;
}
export interface Level {
    id: string;
    world: number;
    title: string;
    story: string;
    goal: string;
    hint: string;
    learned: string;
    start: SkyState;
    check: (s: SkyState) => boolean;
    solution: SkyState;
    wrong: Partial<SkyState>[]; // plausible wrong settings that must not pass
    quiz?: Quiz;
    panel?: Panel;
    /** For "point at it" levels: the object to find (an id understood by objectAltAz) */
    target?: string;
    /** The planet the Solar System picture follows */
    focus?: PlanetFocus;
}

export const WORLDS = [
    { title: "The turning sky", icon: "🌍", blurb: "Why stars rise and set, and how to find north." },
    { title: "Star-hopping", icon: "🧭", blurb: "Use bright stars as signposts to find others." },
    { title: "The Sun and the seasons", icon: "🌞", blurb: "Where the Sun rises, and why summer is warm." },
    { title: "The Moon", icon: "🌙", blurb: "Phases, and why we only see one face." },
    { title: "Eclipses", icon: "🌑", blurb: "When the Sun, Earth and Moon line up." },
    { title: "Wandering planets", icon: "🪐", blurb: "Bright lights that move against the stars." },
    { title: "Starlight", icon: "✨", blurb: "Brightness, colour and distance." },
    { title: "Deep space", icon: "🌌", blurb: "Galaxies and shooting stars." },
];

export const DEFAULT_STATE: SkyState = { lat: 40, date: "2025-06-21", hour: 22, az: 180, alt: 35, pick: null };
const jdOfState = (s: SkyState) => jdOf(s.date, s.hour);
export const bodyAt = (s: SkyState, id: string) => objectAltAz(id, s.lat, jdOfState(s));

/** Camera angle (degrees) to the object. Large when the object is below the horizon. */
export function lookError(s: SkyState, id: string): number {
    const o = bodyAt(s, id);
    return !o || o.alt <= 0 ? Infinity : separation(s.az, s.alt, o.az, o.alt);
}
const looking = (id: string, tol: number) => (s: SkyState) => lookError(s, id) <= tol;
/** The state with the camera pointed straight at an object */
const aim = (s: SkyState, id: string): SkyState => {
    const o = bodyAt(s, id)!;
    return { ...s, az: o.az, alt: Math.max(-20, o.alt) };
};
const st = (lat: number, date: string, hour: number, az = 180, alt = 35): SkyState => ({ lat, date, hour, az, alt, pick: null });
const quizGoal = (answer: number) => (s: SkyState) => s.pick === answer;
const altOf = (s: SkyState, id: string) => bodyAt(s, id)!.alt;
const azOf = (s: SkyState, id: string) => bodyAt(s, id)!.az;
const moonLit = (s: SkyState) => moonBody(jdOfState(s), s.lat, 0).lit;
const elong = (s: SkyState) => moonPhase(jdOfState(s)).elongation;
const phaseAt = (date: string, hour: number): PhaseName => moonPhase(jdOf(date, hour)).name;

/** Quiz helper: builds start, goal, solution and wrong picks from the options */
function quizLevel(base: Omit<Level, "check" | "solution" | "wrong" | "quiz" | "start"> & { start: SkyState }, quiz: Quiz): Level {
    return {
        ...base,
        quiz,
        check: quizGoal(quiz.answer),
        solution: { ...base.start, pick: quiz.answer },
        wrong: [0, 1, 2].filter((i) => i !== quiz.answer).map((pick) => ({ pick })),
    };
}

export const LEVELS: Level[] = [
    // ---------- World 0: the turning sky ----------
    quizLevel(
        {
            id: "s01",
            world: 0,
            title: "Why do stars rise and set?",
            story: "Watch the stars for a few hours and they drift across the sky. Press Play and turn on star trails to see it.",
            goal: "Pick the right reason.",
            hint: "Do the stars move, or do you? Think about what the Earth does every day.",
            learned: "The Earth spins once a day. We live on the spinning ground, so the whole sky seems to turn the other way. Stars rise in the east and set in the west, just like the Sun.",
            start: st(40, "2025-03-01", 20, 180, 35),
            panel: "trails",
        },
        { q: "Why do the stars rise and set?", options: ["The Earth spins around once a day", "The stars all circle the Earth once a day", "The Sun pulls the stars along"], answer: 0 },
    ),
    {
        id: "s02",
        target: "star:Polaris",
        world: 0,
        title: "Point at Polaris",
        story: "You are at latitude 40° north on a spring night. Polaris, the North Star, hardly moves while the other stars wheel around it.",
        goal: "Drag the sky until Polaris is in the middle of the circle.",
        hint: "Polaris is in the north. Drag the sky to the right until the N mark is in the middle, then up a little.",
        learned: "Polaris sits almost exactly above the Earth's north pole, so it stays still while the sky turns. Face it and you face north. It is not the brightest star. Many people guess that, but it is not true.",
        start: st(40, "2025-04-15", 22, 180, 30),
        check: looking("star:Polaris", 5),
        solution: aim(st(40, "2025-04-15", 22), "star:Polaris"),
        wrong: [{ az: 180, alt: 30 }, { az: 90, alt: 40 }, { az: 0, alt: 70 }],
    },
    {
        id: "s03",
        world: 0,
        title: "As high as your latitude",
        story: "The higher you go north, the higher Polaris climbs. At the north pole it is straight overhead. At the equator it sits on the horizon.",
        goal: "Change your latitude until Polaris is about 50° above the horizon.",
        hint: "Polaris is as high as your latitude. So which latitude do you want?",
        learned: "Polaris's height above the horizon is about the same as your latitude (within about 1°, because it is not exactly at the pole). Sailors used this to know how far north they were.",
        start: st(15, "2025-04-15", 22, 0, 30),
        check: (s) => altOf(s, "star:Polaris") >= 48 && altOf(s, "star:Polaris") <= 52,
        solution: st(50, "2025-04-15", 22, 0, 30),
        wrong: [{ lat: 20 }, { lat: 80 }, { lat: -50 }, { lat: 35 }],
    },
    {
        id: "s04",
        world: 0,
        title: "Orion rises in December",
        story: "Orion is the great winter hunter. In December he climbs into the sky in the early evening. It is 15 December at latitude 40° north.",
        goal: "Set the time so Betelgeuse, Orion's red shoulder, is just rising in the east.",
        hint: "Betelgeuse rises in the east, a few hours after sunset. Try the evening hours and watch its height.",
        learned: "Each night a star rises about 4 minutes earlier than the night before. Over a year that adds up to a full day, so every season shows different constellations. Orion is an evening star in winter.",
        start: st(40, "2025-12-15", 12, 90, 20),
        check: (s) => altOf(s, "star:Betelgeuse") >= -1 && altOf(s, "star:Betelgeuse") <= 6 && azOf(s, "star:Betelgeuse") < 180,
        solution: st(40, "2025-12-15", 18.2, 90, 20),
        wrong: [{ hour: 12 }, { hour: 6 }, { hour: 0 }, { hour: 21 }],
    },

    // ---------- World 1: star-hopping ----------
    {
        id: "s05",
        target: "star:Sirius",
        world: 1,
        title: "Orion to Sirius",
        story: "It is a January evening at latitude 30° north. Orion's belt is three stars in a row. They point to the brightest star in the whole sky.",
        goal: "Follow the belt down and to the left, and point at Sirius.",
        hint: "Start at the three belt stars. Sirius is the brightest star, down and to the left of them, in the south-east.",
        learned: "Star-hopping means using easy patterns to find harder ones. Orion's belt points down to Sirius and up to Aldebaran. Sirius is the brightest star at night. It is only 8.6 light-years away.",
        start: st(30, "2025-01-20", 21, 0, 30),
        check: looking("star:Sirius", 5),
        solution: aim(st(30, "2025-01-20", 21), "star:Sirius"),
        wrong: [{ az: 0, alt: 30 }, { az: 250, alt: 40 }],
    },
    {
        id: "s06",
        target: "star:Spica",
        world: 1,
        title: "Arc to Arcturus, speed to Spica",
        story: "A May night at latitude 40° north. The handle of the Big Dipper bends in an arc. Follow the arc and you reach a bright orange star.",
        goal: "Hop from the Big Dipper's handle to Arcturus and on to Spica, and point at Spica.",
        hint: "Follow the curve of the handle to orange Arcturus. Keep going the same distance to blue-white Spica, in the south.",
        learned: "The saying is: arc to Arcturus, then speed on to Spica. Arcturus is an orange giant and Spica is a hot blue-white star.",
        start: st(40, "2025-05-20", 22, 0, 45),
        check: looking("star:Spica", 5),
        solution: aim(st(40, "2025-05-20", 22), "star:Spica"),
        wrong: [{ az: 0, alt: 45 }, { az: 270, alt: 30 }],
    },
    {
        id: "s07",
        target: "scp",
        world: 1,
        title: "The Southern Cross points south",
        story: "You are at latitude 30° south. There is no bright pole star here. Instead, the long arm of the Southern Cross points toward the south pole of the sky.",
        goal: "Find the Southern Cross, then point at the south celestial pole: about 4.5 times the long arm, straight on.",
        hint: "The south pole of the sky is due south. Its height above the horizon equals your latitude, so it is 30° up.",
        learned: "Extend the long arm of the Cross about four and a half times and you reach the south celestial pole. Drop straight down to the horizon from there and you are facing south.",
        start: st(-30, "2025-05-15", 20, 0, 40),
        check: looking("scp", 6),
        solution: aim(st(-30, "2025-05-15", 20), "scp"),
        wrong: [{ az: 0, alt: 40 }, { az: 180, alt: 70 }, { az: 90, alt: 30 }],
    },
    {
        id: "s08",
        world: 1,
        title: "Travel to the Southern Cross",
        story: "From the north you never see the Southern Cross. It is too far south in the sky. It is a May evening and you are at latitude 50° north.",
        goal: "Change your latitude until Acrux, the bottom star of the Cross, is at least 15° above the horizon.",
        hint: "Go south. Acrux is far south in the sky, so you need to leave the northern countries behind.",
        learned: "Which stars you see depends on where you stand. From the north pole you only see the northern half of the sky. From the equator you see everything over a year. The Southern Cross is easy to see from the southern half of the world.",
        start: st(50, "2025-05-15", 22, 180, 20),
        check: (s) => altOf(s, "star:Acrux") >= 15,
        solution: st(-20, "2025-05-15", 22, 180, 20),
        wrong: [{ lat: 50 }, { lat: 30 }, { lat: 20 }, { lat: 14 }],
    },

    // ---------- World 2: the Sun and the seasons ----------
    {
        id: "s09",
        world: 2,
        title: "Sunrise in the east",
        story: "On most days the Sun does not rise exactly in the east. It is June 21 and the Sun comes up in the north-east. Only two days a year it rises due east.",
        goal: "Change the date and the time so the Sun is just rising (just above the horizon) due east.",
        hint: "The Sun rises due east on the equinoxes, around 20 March and 22 September. Then find the hour when it touches the horizon.",
        learned: "At an equinox the Sun is above the equator. It rises due east and sets due west, and day and night are about equal. In summer it rises further north, in winter further south.",
        start: st(40, "2025-06-21", 5, 60, 5),
        check: (s) => {
            const sun = bodyAt(s, "sun")!;
            return sun.alt >= -2 && sun.alt <= 4 && sun.az >= 85 && sun.az <= 95;
        },
        solution: st(40, "2025-03-20", 6.1, 90, 5),
        wrong: [{ date: "2025-06-21", hour: 4.6 }, { date: "2025-03-20", hour: 12 }, { date: "2025-12-21", hour: 7.4 }, { date: "2025-03-20", hour: 18 }],
    },
    {
        id: "s10",
        world: 2,
        title: "The midnight Sun",
        story: "At latitude 40° north the Sun sets in June, and it is night at midnight. Far enough north, it never sets at all in midsummer.",
        goal: "Set it to midnight and travel north until the Sun is above the horizon.",
        hint: "Keep the time at 0:00 and slide your latitude north. The Arctic Circle is at latitude 66.5°.",
        learned: "The Earth's axis is tilted by 23.4°. In June the north pole leans toward the Sun, so places above the Arctic Circle (66.5° north) have a day that lasts 24 hours.",
        start: st(40, "2025-06-21", 0, 0, 10),
        check: (s) => altOf(s, "sun") > 0 && (s.hour < 1 || s.hour >= 23),
        solution: st(70, "2025-06-21", 0, 0, 10),
        wrong: [{ lat: 40 }, { lat: 60 }, { lat: 70, hour: 12 }, { lat: 70, date: "2025-12-21" }],
    },
    {
        id: "s11",
        world: 2,
        title: "The low winter Sun",
        story: "At noon in June the Sun is high. At latitude 40° north it climbs 73° up. In winter it stays much lower.",
        goal: "Set the date so the Sun at noon is only about 25° to 28° high.",
        hint: "Which day of the year does the Sun reach its lowest noon height? Look for the shortest day in the north.",
        learned: "The noon Sun's height is 90° minus your latitude plus the Sun's declination. At 40° north that is 73.4° in June and 26.6° in December. A higher Sun means stronger, more direct light.",
        start: st(40, "2025-06-21", 12, 180, 40),
        check: (s) => altOf(s, "sun") >= 25 && altOf(s, "sun") <= 28 && s.hour >= 11 && s.hour <= 13,
        solution: st(40, "2025-12-21", 12, 180, 25),
        wrong: [{ date: "2025-03-20" }, { date: "2025-09-22" }, { date: "2025-06-21", hour: 18 }],
    },
    quizLevel(
        {
            id: "s12",
            world: 2,
            title: "Why do we have seasons?",
            story: "Many people think summer happens because the Earth is closer to the Sun. That sounds sensible, but it is wrong.",
            goal: "Pick the true reason.",
            hint: "Look at the Sun's noon height in June and in December. What changes?",
            learned: "The Earth's axis is tilted. In summer your half of the Earth leans toward the Sun: the Sun climbs higher and stays up longer. The Earth is actually closest to the Sun in early January, in the middle of northern winter.",
            start: st(40, "2025-06-21", 12, 180, 40),
        },
        { q: "What causes summer?", options: ["The Earth is closer to the Sun", "The Sun gives out more heat in summer", "The Earth's axis is tilted, so the Sun is higher and up for longer"], answer: 2 },
    ),

    // ---------- World 3: the Moon ----------
    quizLevel(
        {
            id: "s13",
            world: 3,
            title: "Which phase is the Moon on?",
            story: "The Moon changes shape over about 29.5 days, from new, to full, and back. The little picture shows how the Sun lights it. The date is 10 July 2025.",
            goal: "Pick the Moon's phase for this date.",
            hint: "In the Moon picture, look at the Sun's direction, then see how much of the Moon is lit. You can also look at the sky.",
            learned: "The Moon always has one half lit by the Sun. What changes is how much of that lit half we can see from Earth. At full Moon it is on the far side of Earth from the Sun, so we see the whole lit face.",
            start: st(40, "2025-07-10", 21, 180, 20),
            panel: "moon",
        },
        { q: "What is the Moon's phase on 10 July 2025?", options: ["New Moon", "Full Moon", "Last quarter"], answer: 1, verify: () => phaseAt("2025-07-10", 21) },
    ),
    {
        id: "s14",
        world: 3,
        title: "Find a Full Moon",
        story: "Tonight is a New Moon, so the Moon is dark. It is 25 June 2025. A full cycle takes about 29.5 days.",
        goal: "Change the date until the Moon is almost completely lit.",
        hint: "A full Moon comes about two weeks after a New Moon. Count forward about 14 or 15 days.",
        learned: "Full Moon comes every 29.5 days, the time from one New Moon to the next. In 2025 the Full Moons in July and August fell on 10 July and 9 August. The Moon is always getting about 50 minutes later each day.",
        start: st(40, "2025-06-25", 22, 180, 20),
        check: (s) => moonLit(s) >= 0.985,
        solution: st(40, "2025-07-10", 22, 180, 20),
        wrong: [{ date: "2025-06-25" }, { date: "2025-07-02" }, { date: "2025-07-18" }],
        panel: "moon",
    },
    {
        id: "s15",
        target: "moon",
        world: 3,
        title: "A Moon in the evening sky",
        story: "On 2 July 2025 the Moon is at first quarter, half lit. It is at its best in the evening. You are at latitude 40° north at 9 pm.",
        goal: "Find the half Moon in the sky and point at it.",
        hint: "At first quarter the Moon is high in the south at sunset. By 9 pm it has moved toward the south-west.",
        learned: "A first quarter Moon is a quarter of the way around its orbit, but you see half of it lit. It rises around noon and sets around midnight. A waxing Moon is in the evening sky. A waning Moon is in the morning sky.",
        start: st(40, "2025-07-02", 21, 0, 25),
        check: looking("moon", 6),
        solution: aim(st(40, "2025-07-02", 21), "moon"),
        wrong: [{ az: 0, alt: 25 }, { az: 90, alt: 30 }],
        panel: "moon",
    },
    quizLevel(
        {
            id: "s16",
            world: 3,
            title: "One face only",
            story: "From Earth we always see the same side of the Moon: the same dark patches. Open the Moon picture and move the date to watch a small mark on the Moon.",
            goal: "Pick the reason.",
            hint: "The mark on the Moon always points at the Earth. So how many times must the Moon turn in one orbit?",
            learned: "The Moon spins exactly once for each trip around the Earth, so it keeps the same face toward us. This is called tidal locking. The far side is not dark. It gets sunlight too, we just never see it from Earth.",
            start: st(40, "2025-07-10", 21, 180, 20),
            panel: "moon",
        },
        { q: "Why do we always see the same side of the Moon?", options: ["The Moon spins once for each trip around the Earth", "The Moon does not spin at all", "The other side is always dark"], answer: 0 },
    ),

    // ---------- World 4: eclipses ----------
    quizLevel(
        {
            id: "s17",
            world: 4,
            title: "When the Sun goes dark",
            story: "On 8 April 2024 the Moon covered the Sun over North America. For a few minutes day turned into twilight.",
            goal: "Pick the Moon's phase on that day.",
            hint: "For the Moon to cover the Sun, it must be between us and the Sun.",
            learned: "A solar eclipse happens at New Moon, when the Moon passes in front of the Sun. A lunar eclipse happens at Full Moon, when the Moon passes into Earth's shadow. Never look at the Sun without proper eclipse glasses.",
            start: st(40, "2024-04-08", 18.3, 180, 40),
            panel: "moon",
        },
        { q: "What phase was the Moon on 8 April 2024?", options: ["First quarter", "Full Moon", "New Moon"], answer: 2, verify: () => phaseAt("2024-04-08", 18.3) },
    ),
    {
        id: "s18",
        world: 4,
        title: "Hunt for a lunar eclipse",
        story: "Every Full Moon is opposite the Sun, but most of the time the Moon slips just above or below Earth's shadow. It is 10 July 2025 and the Moon is full, but no eclipse.",
        goal: "Find a Full Moon when the Moon is almost exactly on the Sun's path (less than 1° above or below it).",
        hint: "Try the next Full Moons. Watch the number for the Moon's height above the Sun's path in the Moon picture. In 2025 there were eclipses in March and September.",
        learned: "The Moon's orbit is tilted by about 5° compared with the Sun's path (the ecliptic). A lunar eclipse needs a Full Moon close to where the two paths cross. That happens only a few times a year.",
        start: st(40, "2025-07-10", 22, 180, 20),
        check: (s) => Math.abs(norm180(elong(s) - 180)) <= 6 && Math.abs(moonEcliptic(jdOfState(s)).lat) <= 1.1,
        solution: st(40, "2025-03-14", 6.9, 180, 20),
        wrong: [{ date: "2025-07-10", hour: 21 }, { date: "2025-04-13", hour: 0.4 }, { date: "2025-08-09", hour: 7.9 }, { date: "2025-03-15", hour: 12 }],
        panel: "moon",
    },
    {
        id: "s19",
        world: 4,
        title: "A bite out of the Sun",
        story: "On 29 March 2025 the Moon crossed in front of the Sun in a partial eclipse, seen well in north-west Europe and Canada. You are at latitude 55° north.",
        goal: "Find the time when the Moon is closest to the Sun, with the Sun above the horizon.",
        hint: "The eclipse was around 10:30 to 11:00 in the morning, by Sun time. Watch the number for the gap between the Sun and the Moon.",
        learned: "In a partial eclipse the Moon covers only part of the Sun. Where you stand matters a lot: from far away the Moon seems to move a little, because it is close to us (only about 384,000 km). Our model is simplified, so the exact hour is a little off.",
        start: st(55, "2025-03-29", 18, 240, 5),
        check: (s) => {
            const sun = bodyAt(s, "sun")!;
            const moon = bodyAt(s, "moon")!;
            return sun.alt > 2 && separation(sun.az, sun.alt, moon.az, moon.alt) <= 1.2;
        },
        solution: st(55, "2025-03-29", 10.8, 150, 30),
        wrong: [{ hour: 18 }, { hour: 6 }, { hour: 14 }, { lat: -30, hour: 10.8 }],
        panel: "moon",
    },
    quizLevel(
        {
            id: "s20",
            world: 4,
            title: "Why not every month?",
            story: "There is a New Moon and a Full Moon every month. Yet eclipses are rare. Why?",
            goal: "Pick the best reason.",
            hint: "Look at the Moon's height above the Sun's path in the Moon picture. It changes from month to month.",
            learned: "The Moon's path is tilted about 5° from the Sun's path. Most months the Moon's shadow passes above or below the Earth, or the Earth's shadow misses the Moon. There are at least two solar eclipses every year, but each is only seen from a narrow strip of the Earth.",
            start: st(40, "2025-07-10", 21, 180, 20),
            panel: "moon",
        },
        { q: "Why is there not an eclipse every month?", options: ["The Moon is too small to cover the Sun", "The Moon's path is tilted, so its shadow usually misses", "The Earth's shadow is gone most months"], answer: 1 },
    ),

    // ---------- World 5: wandering planets ----------
    {
        id: "s21",
        focus: "Venus",
        target: "venus",
        world: 5,
        title: "The morning star",
        story: "Venus is the brightest planet. It stays close to the Sun, so you only see it just before sunrise or just after sunset. On 1 June 2025 it was at its widest from the Sun in the morning sky.",
        goal: "Look for Venus low in the east before dawn and point at it.",
        hint: "Venus is in the east, a bit above the horizon. It is the brightest thing there apart from the Moon.",
        learned: "Venus is closer to the Sun than we are, so it never strays far from it. It shows phases like the Moon, and it is so bright because clouds of its thick air reflect most of the sunlight. People call it the morning star or the evening star, but it is a planet.",
        start: st(40, "2025-06-01", 4.2, 180, 20),
        check: looking("venus", 6),
        solution: aim(st(40, "2025-06-01", 4.2), "venus"),
        wrong: [{ az: 180, alt: 20 }, { az: 270, alt: 30 }],
        panel: "solar",
    },
    quizLevel(
        {
            id: "s22",
            focus: "Mars",
            world: 5,
            title: "Star or planet?",
            story: "The ancient Greeks noticed that a few bright lights wander among the stars night after night. They called them wanderers. We call them planets.",
            goal: "Pick the best way to spot a planet.",
            hint: "Think about which of these is true for Venus, Jupiter and Mars. Stars are so far away that they are only points of light.",
            learned: "Planets are close enough to look like tiny discs, so they shine steadily and twinkle less than stars. Over days and weeks they slowly move against the background stars. Mercury, Venus, Mars, Jupiter and Saturn can all be seen without a telescope.",
            start: st(40, "2025-06-01", 4.2, 90, 20),
            panel: "solar",
        },
        { q: "How can you tell a planet from a star?", options: ["It twinkles much more than stars", "It is always red", "It shines steadily and moves slowly against the stars"], answer: 2 },
    ),
    {
        id: "s23",
        focus: "Mars",
        world: 5,
        title: "Mars goes backwards",
        story: "Every two years or so, Mars seems to stop, slide backwards among the stars for weeks, then go forward again. This is called retrograde motion.",
        goal: "Pick a date when Mars is moving backwards in the sky.",
        hint: "It happens around the time Earth overtakes Mars, near its opposition. Mars was opposite the Sun in January 2025.",
        learned: "Mars does not really turn around. Earth is on an inside track, so when Earth overtakes Mars, Mars looks as if it moves backwards against the stars, like a slower car seen from a faster one. Our model is simplified, so the dates may be a few days out.",
        start: st(40, "2024-09-01", 22, 180, 30),
        check: (s) => isRetrograde("Mars", jdOfState(s)),
        solution: st(40, "2025-01-15", 22, 180, 30),
        wrong: [{ date: "2024-09-01" }, { date: "2025-06-15" }, { date: "2026-01-15" }, { date: "2025-04-01" }],
        panel: "solar",
    },
    {
        id: "s24",
        focus: "Jupiter",
        world: 5,
        title: "Jupiter at opposition",
        story: "When a planet outside Earth's orbit is exactly opposite the Sun in the sky, it is called at opposition. It rises when the Sun sets and is up all night.",
        goal: "Pick a date when Jupiter is almost exactly opposite the Sun.",
        hint: "Look at the Solar System picture. Opposition is when the Sun, Earth and Jupiter are in a straight line, with Earth in the middle. It happens about every 13 months.",
        learned: "At opposition an outer planet is closest to Earth and brightest, and it is up all night. Jupiter's oppositions come about every 13 months: 7 December 2024 and 10 January 2026 are two of them.",
        start: st(40, "2025-03-01", 22, 180, 30),
        check: (s) => Math.abs(norm180(planetGeo("Jupiter", jdOfState(s)).elongation - 180)) <= 8,
        solution: st(40, "2024-12-07", 22, 180, 30),
        wrong: [{ date: "2025-03-01" }, { date: "2025-06-01" }, { date: "2025-09-01" }],
        panel: "solar",
    },

    // ---------- World 6: starlight ----------
    quizLevel(
        {
            id: "s25",
            world: 6,
            title: "The brightest star",
            story: "Astronomers measure brightness in magnitudes. The scale runs backwards: the smaller (or more negative) the number, the brighter the star. Five steps is exactly 100 times brighter.",
            goal: "Which of these looks brightest in the night sky?",
            hint: "Tap each star to see its magnitude. The lowest number is the brightest.",
            learned: "Sirius has magnitude -1.46, Betelgeuse about 0.4 and Polaris about 2.0. Sirius is about 24 times brighter than Polaris. Polaris is famous, not bright.",
            start: st(30, "2025-01-20", 21, 200, 25),
        },
        { q: "Which of these stars looks brightest?", options: ["Sirius", "Polaris", "Betelgeuse"], answer: 0, verify: () => ["Polaris", "Sirius", "Betelgeuse"].reduce((a, b) => (STAR_BY_NAME.get(a)!.mag < STAR_BY_NAME.get(b)!.mag ? a : b)) },
    ),
    quizLevel(
        {
            id: "s26",
            world: 6,
            title: "Red stars and blue stars",
            story: "Look at Orion. Betelgeuse looks orange-red. Rigel looks blue-white. Colour tells you a star's temperature. Tap them to see.",
            goal: "Pick the hotter star.",
            hint: "Think of a heater or a flame: red is cooler than white-blue.",
            learned: "A star's colour shows how hot its surface is. Red stars are about 3,500 K, our yellow Sun is about 5,800 K, and blue-white stars like Rigel are over 10,000 K. The hottest stars burn out fastest.",
            start: st(30, "2025-01-20", 21, 180, 35),
        },
        { q: "Rigel looks blue-white and Betelgeuse looks red. Which is hotter?", options: ["Betelgeuse", "Rigel", "They are the same"], answer: 1, verify: () => (temperatureFromBV(STAR_BY_NAME.get("Rigel")!.bv) > temperatureFromBV(STAR_BY_NAME.get("Betelgeuse")!.bv) ? "Rigel" : "Betelgeuse") },
    ),
    {
        id: "s27",
        target: "star:Alpha Centauri",
        world: 6,
        title: "Our nearest neighbour",
        story: "Alpha Centauri is the closest star system to the Sun that you can see: 4.37 light-years away. You need to be in the southern half of the world. You are at latitude 25° south.",
        goal: "Find Alpha Centauri, the bright star next to the pointer Hadar, and point at it.",
        hint: "Look south-east and fairly high. It is very bright and has a similar star, Hadar, close to it.",
        learned: "A light-year is how far light travels in a year: about 9.5 million million kilometres. Light from Alpha Centauri takes 4.37 years to reach us. The light you see tonight left in 2021 or so. The fastest spacecraft would need thousands of years.",
        start: st(-25, "2025-05-15", 21, 0, 30),
        check: looking("star:Alpha Centauri", 6),
        solution: aim(st(-25, "2025-05-15", 21), "star:Alpha Centauri"),
        wrong: [{ az: 0, alt: 30 }, { az: 270, alt: 40 }],
    },
    quizLevel(
        {
            id: "s28",
            world: 6,
            title: "Old light",
            story: "Light takes time to travel. When you see a star, you see it as it was when the light left. Tap the stars to read their distances in light-years.",
            goal: "Which star's light left the longest time ago?",
            hint: "The further away the star, the older the light. Tap each one for its distance.",
            learned: "Sirius is 8.6 light-years away, Vega about 25, and Betelgeuse about 550. So the light you see from Betelgeuse set off around the 15th century. You are looking back in time.",
            start: st(30, "2025-01-20", 21, 180, 35),
        },
        { q: "Which star's light left it longest ago?", options: ["Sirius", "Vega", "Betelgeuse"], answer: 2, verify: () => ["Sirius", "Vega", "Betelgeuse"].reduce((a, b) => (STAR_BY_NAME.get(a)!.ly > STAR_BY_NAME.get(b)!.ly ? a : b)) },
    ),

    // ---------- World 7: deep space ----------
    {
        id: "s29",
        target: "gc",
        world: 7,
        title: "The heart of the Milky Way",
        story: "On a dark summer night the Milky Way is a pale band across the sky. It is brightest toward Sagittarius, where the centre of our galaxy lies, behind clouds of dust.",
        goal: "Turn on the Milky Way and point at the galactic centre, in the Teapot of Sagittarius.",
        hint: "Look south. The Teapot (Sagittarius) sits right above the horizon. The galactic centre is just above its spout, near Scorpius.",
        learned: "The Milky Way is our own galaxy: a flat spiral of a few hundred billion stars. We live inside it, about 26,000 light-years from the centre, so we see its disc edge-on as a band.",
        start: st(35, "2025-07-20", 23, 0, 30),
        check: looking("gc", 8),
        solution: aim(st(35, "2025-07-20", 23), "gc"),
        wrong: [{ az: 0, alt: 30 }, { az: 90, alt: 60 }],
    },
    {
        id: "s30",
        target: "dso:M31",
        world: 7,
        title: "The Andromeda Galaxy",
        story: "On a dark autumn night, find a faint, fuzzy smudge. It is the most distant thing most people can see without a telescope: another galaxy.",
        goal: "Use the Great Square of Pegasus and Andromeda's stars to find the Andromeda Galaxy (M31).",
        hint: "Follow the chain Alpheratz, Mirach, then turn left and go up the same distance. M31 is high in the east.",
        learned: "The Andromeda Galaxy is about 2.5 million light-years away. The light you see left before humans existed. It holds about a trillion stars, and it is heading toward the Milky Way. They will merge, but in billions of years.",
        start: st(45, "2025-10-15", 21, 180, 45),
        check: looking("dso:M31", 5),
        solution: aim(st(45, "2025-10-15", 21), "dso:M31"),
        wrong: [{ az: 180, alt: 45 }, { az: 270, alt: 30 }],
    },
    quizLevel(
        {
            id: "s31",
            world: 7,
            title: "What is a galaxy?",
            story: "Looking at the Milky Way band and the Andromeda smudge, you have seen galaxies. Now put it into words.",
            goal: "Pick the right description.",
            hint: "The Sun is just one star among many. How many stars gather together?",
            learned: "A galaxy is a huge family of stars, gas and dust held together by gravity. Our Sun is one of a few hundred billion stars in the Milky Way. The Large and Small Magellanic Clouds are two small galaxies near us, visible from the south.",
            start: st(35, "2025-07-20", 23, 0, 30),
        },
        { q: "What is the Milky Way?", options: ["Our galaxy: hundreds of billions of stars, seen from inside", "A cloud in Earth's air", "The tail of a giant comet"], answer: 0 },
    ),
    {
        id: "s32",
        target: "star:Mirfak",
        world: 7,
        title: "Shooting stars",
        story: "A meteor is a speck of space dust burning up in our air, a few tens of kilometres up. Dust left by a comet gives a meteor shower each year on about the same dates. The Perseids come from the constellation Perseus.",
        goal: "Set the date to the peak of the Perseids (around 12 August) in the early hours, and point at Perseus (the star Mirfak).",
        hint: "Pick a date in the middle of August. Meteor watching is best after midnight. Perseus is high in the north-east.",
        learned: "Shower peaks (about): Quadrantids 3 January, Lyrids 22 April, Eta Aquariids 6 May, Perseids 12 August, Orionids 21 October, Leonids 17 November, Geminids 14 December. The meteors look like they come from one point, the radiant, which gives the shower its name.",
        start: st(45, "2025-12-01", 3, 180, 30),
        check: (s) => s.date.slice(5, 7) === "08" && Math.abs(Number(s.date.slice(8, 10)) - 12) <= 2 && s.hour >= 0 && s.hour <= 5 && lookError(s, "star:Mirfak") <= 10,
        solution: aim(st(45, "2025-08-12", 3), "star:Mirfak"),
        wrong: [{ date: "2025-12-01" }, { date: "2025-08-12", az: 180, alt: 30 }, { date: "2025-08-12", hour: 15 }, { date: "2025-08-25", hour: 3 }],
    },
];

export function worldOf(level: Level) {
    return WORLDS[level.world];
}
export const stateAfter = (s: SkyState, patch: Partial<SkyState>): SkyState => ({ ...s, ...patch });

/** Facts for the day panel */
export function sunFacts(s: SkyState) {
    const sun = sunBody(jdOfState(s), s.lat, 0);
    return { alt: sun.alt, az: sun.az, dayHours: dayLength(s.date, s.lat), declination: sunPosition(jdOfState(s)).dec };
}
export { moonBody };
