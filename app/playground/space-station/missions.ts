// Space Station: the missions, how to start them, how to solve them, and how to check an answer.
import { BODIES, CONSTELLATIONS, FAR_THINGS, PHASES, PLANETS, cityById, type PlanetType } from "./data";
import {
    PANEL_GOAL,
    dockAutopilot,
    eclipseKind,
    galaxyFraction,
    gravityAtAltitude,
    hasSeasons,
    isOval,
    jumpHeight,
    localHour,
    orbitInfo,
    panelPower,
    phaseIndex,
    runDock,
    seasonOf,
    sunZone,
    timeMatches,
    visiblePlanets,
    weightOn,
    zoomRange,
    type DockStart,
    type Hemisphere,
    type Season,
    type TimeWish,
} from "./sim";

export interface Quiz {
    q: string;
    options: [string, string, string];
    answer: 0 | 1 | 2;
}

export interface World {
    title: string;
    icon: string;
    blurb: string;
}
export const WORLDS: World[] = [
    { title: "The Solar System", icon: "🪐", blurb: "Eight planets, one Sun. Put them in order and see how far apart they are." },
    { title: "Day, night and seasons", icon: "🌍", blurb: "Spin the Earth and ride around the Sun." },
    { title: "The Moon", icon: "🌙", blurb: "Phases, eclipses and the face that never turns away." },
    { title: "Gravity and weight", icon: "⚖️", blurb: "Weigh yourself on other worlds and launch a satellite." },
    { title: "Living in space", icon: "🛰️", blurb: "Air, water, power, and a gentle dock." },
    { title: "Stars and beyond", icon: "✨", blurb: "Light-years, constellations and our galaxy." },
];

export type OrderStyle = "planet" | "phase" | "light";
export type TapStyle = "planet" | "star";
export type OrbitWant = "orbit" | "fall" | "oval" | "escape";
export type MoonWant = "full" | "quarter" | "solar" | "lunar";
export type WorldRule = { type: "lighter"; below: number } | { type: "jump"; atLeastM: number };

interface Base {
    id: string;
    world: number;
    title: string;
    story: string;
    goal: string;
    hint: string;
    learned: string;
    quiz: Quiz;
}
export type Spec =
    | { kind: "order"; style: OrderStyle; items: string[]; seed: number }
    | { kind: "tap"; style: TapStyle; options: string[]; correct: string[] }
    | { kind: "zoom"; needAu: number }
    | { kind: "spin"; city: string; want: TimeWish; start: number }
    | { kind: "season"; hemi: Hemisphere; want: Season; start: number }
    | { kind: "tilt"; start: number }
    | { kind: "moon"; want: MoonWant; start: number }
    | { kind: "tidal" }
    | { kind: "world"; rule: WorldRule; kg: number }
    | { kind: "orbit"; want: OrbitWant; speed: number; alt: number }
    | { kind: "gravAlt"; goalFraction: number; tolerance: number }
    | { kind: "clock" }
    | { kind: "match"; rows: { need: string; emoji: string; answer: string }[]; options: string[] }
    | { kind: "panel"; sun: number; start: number }
    | { kind: "dock"; start: DockStart }
    | { kind: "connect"; constellation: string }
    | { kind: "galaxy" };
export type Mission = Base & Spec;

/** Everything a player can change. Each mission only uses its own fields. */
export interface State {
    slots?: (string | null)[];
    picked?: string[];
    zoom?: number;
    rot?: number;
    L?: number;
    tilt?: number;
    alpha?: number;
    rate?: number;
    body?: string;
    speed?: number;
    alt?: number;
    minutes?: number;
    assign?: Record<string, string>;
    panel?: number;
    dock?: { status: "flying" | "docked" | "crashed" | "lost" };
    edges?: string[];
    tap?: { x: number; y: number } | null;
}

const q = (question: string, a: string, b: string, c: string, answer: 0 | 1 | 2): Quiz => ({ q: question, options: [a, b, c], answer });
const sizeOrder = [...PLANETS].sort((a, b) => b.diameterKm - a.diameterKm).map((p) => p.id);
const planetIds = PLANETS.map((p) => p.id);
const ofType = (t: PlanetType) => PLANETS.filter((p) => p.type === t).map((p) => p.id);
const lightOrder = [...FAR_THINGS].sort((a, b) => a.km - b.km).map((f) => f.id);
const edgeKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
export const edgeId = edgeKey;

export const MISSIONS: Mission[] = [
    // ---------- world 0: the Solar System ----------
    {
        id: "sol-order", world: 0, kind: "order", style: "planet", items: planetIds, seed: 3,
        title: "Line up the planets",
        story: "Mission Control: \"Welcome aboard! The planets got mixed up. Put them in order, starting with the one closest to the Sun.\"",
        goal: "Drag each planet onto a slot. Slot 1 is next to the Sun.",
        hint: "Mercury is the closest. Earth is number 3. Neptune is the farthest.",
        learned: "The order is Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus, Neptune. The first four are small and rocky. The next four are giants.",
        quiz: q("Which planet is the third from the Sun?", "Mars", "Earth", "Venus", 1),
    },
    {
        id: "sol-size", world: 0, kind: "order", style: "planet", items: sizeOrder, seed: 5,
        title: "Biggest to smallest",
        story: "Mission Control: \"Now sort them by size. Start with the biggest. Try the 'to scale' button to see the real sizes.\"",
        goal: "Put the biggest planet in slot 1 and the smallest in slot 8.",
        hint: "Jupiter is the biggest. Mercury is the smallest. Saturn is second.",
        learned: "Jupiter is the biggest planet. More than 1,000 Earths would fit inside it. Mercury is only a little bigger than our Moon.",
        quiz: q("Which planet is the biggest?", "Saturn", "Neptune", "Jupiter", 2),
    },
    {
        id: "sol-rocky", world: 0, kind: "tap", style: "planet", options: planetIds, correct: ofType("rocky"),
        title: "Find the rocky planets",
        story: "Mission Control: \"Some planets have a solid surface you could stand on. Tap all of them.\"",
        goal: "Tap every planet with a rocky surface. Tap again to un-select.",
        hint: "They are the four planets closest to the Sun.",
        learned: "Mercury, Venus, Earth and Mars are rocky. They are small and have solid ground. Pluto is a small dwarf planet, far out beyond Neptune.",
        quiz: q("Which of these is a rocky planet?", "Mars", "Jupiter", "Neptune", 0),
    },
    {
        id: "sol-ice", world: 0, kind: "tap", style: "planet", options: planetIds, correct: ofType("ice"),
        title: "Spot the ice giants",
        story: "Mission Control: \"Two planets far out are made of icy water, ammonia and methane around a small rocky core. They look blue-green. Tap them.\"",
        goal: "Tap the two ice giants.",
        hint: "They are the two planets farthest from the Sun.",
        learned: "Uranus and Neptune are the ice giants. Jupiter and Saturn are gas giants, made mostly of hydrogen and helium.",
        quiz: q("Which pair are the ice giants?", "Jupiter and Saturn", "Uranus and Neptune", "Mars and Venus", 1),
    },
    {
        id: "sol-zoom", world: 0, kind: "zoom", needAu: 31,
        title: "How far is Neptune?",
        story: "Mission Control: \"The planets are tiny compared with the gaps between them. Zoom out until you can see Neptune.\"",
        goal: "Slide the zoom until Neptune appears on the map.",
        hint: "Slide all the way to the right. Distances are in AU. 1 AU is the distance from the Sun to Earth.",
        learned: "Neptune is about 30 AU from the Sun. Light from the Sun takes about 8 minutes to reach Earth, and about 4 hours to reach Neptune.",
        quiz: q("What is 1 AU?", "The distance from the Sun to the Earth", "The size of the Sun", "One day in space", 0),
    },
    // ---------- world 1: day, night and seasons ----------
    {
        id: "day-day", world: 1, kind: "spin", city: "cairo", want: "day", start: 150,
        title: "Daytime in Cairo",
        story: "Mission Control: \"The Earth spins once a day. Turn it so it is bright daytime in Cairo.\"",
        goal: "Drag the Earth round until Cairo is on the sunny side.",
        hint: "The Sun is on the right. The side facing it is day.",
        learned: "The Earth spins once every 24 hours. The side facing the Sun has day. The other side has night.",
        quiz: q("What makes day and night?", "The Earth spinning", "The Sun moving round us", "Clouds covering the Sun", 0),
    },
    {
        id: "day-night", world: 1, kind: "spin", city: "sydney", want: "night", start: -140,
        title: "Night in Sydney",
        story: "Mission Control: \"Sydney is asleep. Turn the Earth so it is night there.\"",
        goal: "Put Sydney on the dark side.",
        hint: "The dark side is the left half, away from the Sun.",
        learned: "When it is day in one place, it is night on the other side of the world. That is why we have time zones.",
        quiz: q("It is noon in Cairo. What is it like on the opposite side of the Earth?", "Midnight", "Also noon", "Sunrise", 0),
    },
    {
        id: "day-rise", world: 1, kind: "spin", city: "newyork", want: "sunrise", start: 70,
        title: "Sunrise in New York",
        story: "Mission Control: \"We want a photo of sunrise over New York. Sunrise is when the city is just reaching the edge of the sunny side.\"",
        goal: "Make it about 6 o'clock in the morning in New York.",
        hint: "The Earth spins counter-clockwise from above. A city moves from the dark side into the light at the bottom edge.",
        learned: "The Earth spins towards the east, so the Sun seems to rise in the east. Cities move from the dark side into the light at sunrise.",
        quiz: q("In which direction does the Sun seem to rise?", "East", "West", "North", 0),
    },
    {
        id: "sea-north", world: 1, kind: "season", hemi: "north", want: "summer", start: 0,
        title: "Summer in the north",
        story: "Mission Control: \"The Earth's axis is tilted. Drag the Earth around the Sun until the North Pole leans towards the Sun.\"",
        goal: "Find where it is summer in the northern half (the top half) of the Earth.",
        hint: "Summer is when the North Pole leans towards the Sun.",
        learned: "The Earth's axis is tilted 23.4 degrees. When the North Pole leans towards the Sun, the north gets summer: the Sun is higher and days are longer.",
        quiz: q("Why is it summer in the north when the North Pole leans to the Sun?", "The Sun is higher in the sky and the days are longer", "The Earth is much closer to the Sun", "The Sun gets bigger", 0),
    },
    {
        id: "sea-south", world: 1, kind: "season", hemi: "south", want: "summer", start: 100,
        title: "Summer in the south",
        story: "Mission Control: \"Our friends in Australia want Christmas on the beach. When is it summer in the south?\"",
        goal: "Move the Earth so the southern half has summer.",
        hint: "Summer in the south happens on the opposite side of the orbit from summer in the north.",
        learned: "The two halves of the Earth have opposite seasons. When the north has summer, the south has winter, because only one half leans towards the Sun.",
        quiz: q("It is winter in Brazil. What season is it in Canada?", "Summer", "Winter", "Spring only", 0),
    },
    {
        id: "sea-tilt", world: 1, kind: "tilt", start: 23.4,
        title: "Straighten the Earth",
        story: "Mission Control: \"What if the Earth had no tilt? Straighten the axis and ride around the Sun.\"",
        goal: "Set the tilt to 0° so no season is different from another.",
        hint: "Slide the tilt all the way to the left.",
        learned: "The seasons come from the tilt, not from how close we are to the Sun. With no tilt there would be no seasons at all.",
        quiz: q("What causes the seasons?", "The tilt of the Earth's axis", "How near the Earth is to the Sun", "The Moon", 0),
    },
    // ---------- world 2: the Moon ----------
    {
        id: "moon-full", world: 2, kind: "moon", want: "full", start: 70,
        title: "Find the full Moon",
        story: "Mission Control: \"The Moon always lights up half of itself. What we see depends on where it is. Drag the Moon around the Earth to get a full Moon.\"",
        goal: "Make the Moon fully lit as seen from Earth.",
        hint: "The Sun is on the right. For a full Moon, the Earth is between the Sun and the Moon.",
        learned: "At full Moon the Earth is between the Sun and the Moon, so we see the whole lit side.",
        quiz: q("At full Moon, where is the Moon?", "On the far side of the Earth from the Sun", "Between the Earth and the Sun", "Behind the Sun", 0),
    },
    {
        id: "moon-quarter", world: 2, kind: "moon", want: "quarter", start: 200,
        title: "A half Moon",
        story: "Mission Control: \"Next, the First Quarter. It looks like half a disc, lit on the right side.\"",
        goal: "Make a half-lit Moon that is growing (the lit side is on the right).",
        hint: "Start from the new Moon (next to the Sun) and go a quarter of the way round, counter-clockwise.",
        learned: "A quarter of the way round its orbit the Moon is at First Quarter. We see half of its lit side, so it looks like a half circle. It is called a quarter because it is a quarter of the way round.",
        quiz: q("Why is it called First Quarter if we see half a disc?", "The Moon is a quarter of the way round its orbit", "It is a quarter lit", "It lasts a quarter of a day", 0),
    },
    {
        id: "moon-order", world: 2, kind: "order", style: "phase", items: PHASES.map((p) => p.id), seed: 7,
        title: "Phases in order",
        story: "Mission Control: \"The phases repeat every month, always in the same order. Put them in order, starting with the New Moon.\"",
        goal: "Drag the eight phases into the right order.",
        hint: "Waxing means growing. Waning means shrinking. New → crescent → quarter → gibbous → full, then back down.",
        learned: "From new it grows (waxing) to full, then shrinks (waning) back to new. One cycle takes about 29.5 days.",
        quiz: q("What comes right after the Full Moon?", "Waning Gibbous", "Waxing Crescent", "New Moon", 0),
    },
    {
        id: "moon-solar", world: 2, kind: "moon", want: "solar", start: 90,
        title: "A solar eclipse",
        story: "Mission Control: \"Sometimes the Moon covers the Sun. Line up the Sun, the Moon and the Earth.\"",
        goal: "Put the Moon exactly between the Sun and the Earth.",
        hint: "Drag the Moon to the right, right in front of the Sun.",
        learned: "In a solar eclipse the Moon blocks the Sun. It does not happen every month because the Moon's orbit is tilted about 5 degrees, so the Moon usually passes a little above or below.",
        quiz: q("In a solar eclipse, which is in the middle?", "The Moon", "The Earth", "The Sun", 0),
    },
    {
        id: "moon-lunar", world: 2, kind: "moon", want: "lunar", start: 100,
        title: "A lunar eclipse",
        story: "Mission Control: \"Now the other kind. The Earth's shadow falls on the Moon.\"",
        goal: "Put the Earth exactly between the Sun and the Moon.",
        hint: "Drag the Moon to the left, behind the Earth.",
        learned: "In a lunar eclipse the Earth is in the middle and its shadow falls on the Moon. The Moon often turns a dim red colour.",
        quiz: q("In a lunar eclipse, which is in the middle?", "The Earth", "The Moon", "Mars", 0),
    },
    {
        id: "moon-face", world: 2, kind: "tidal",
        title: "The face that never turns away",
        story: "Mission Control: \"We only ever see one side of the Moon. How can that be? Choose how many times the Moon spins during one trip round the Earth.\"",
        goal: "Make the red dot always face the Earth, however far round the Moon goes.",
        hint: "Drag the Moon round and watch the dot. It must keep looking at the Earth.",
        learned: "The Moon spins exactly once per orbit, so the same side always faces us. This is called tidal locking. The other side is the far side, not the 'dark side': it gets sunlight too.",
        quiz: q("How often does the Moon spin during one orbit of the Earth?", "Once", "Never", "Thirty times", 0),
    },
    // ---------- world 3: gravity and weight ----------
    {
        id: "grav-moon", world: 3, kind: "world", rule: { type: "lighter", below: 1 / 3 }, kg: 36,
        title: "Light as a feather",
        story: "Mission Control: \"Gravity changes from world to world. Find a place where you weigh less than one third of what you weigh on Earth.\"",
        goal: "Choose a world where your weight is less than one third of your Earth weight.",
        hint: "Try the smallest worlds. The Moon's gravity is one sixth of Earth's.",
        learned: "On the Moon you would weigh about one sixth of your Earth weight. Your mass stays the same, but the pull is weaker.",
        quiz: q("A 36 kg kid goes to the Moon. What changes?", "Their weight, not their mass", "Their mass, not their weight", "Nothing", 0),
    },
    {
        id: "grav-jump", world: 3, kind: "world", rule: { type: "jump", atLeastM: 2.5 }, kg: 36,
        title: "The big jump",
        story: "Mission Control: \"On Earth you can jump half a metre. Where can you jump 2.5 metres or more?\"",
        goal: "Pick a world where a 0.5 m Earth jump becomes at least 2.5 m.",
        hint: "Weaker gravity means higher jumps.",
        learned: "Jump height goes up when gravity goes down. On the Moon the same jump goes six times as high.",
        quiz: q("Where would a jump go highest?", "The Moon", "Jupiter", "Earth", 0),
    },
    {
        id: "orbit-launch", world: 3, kind: "orbit", want: "orbit", speed: 5, alt: 400,
        title: "Launch a satellite",
        story: "Mission Control: \"Throw something sideways as fast as you like. If it falls but keeps missing the ground, it is in orbit! Launch from 400 km up and get it into orbit.\"",
        goal: "Pick a speed so the satellite goes round the Earth and does not come down. Press Launch.",
        hint: "Too slow and it falls. Try about 7.7 km/s at 400 km.",
        learned: "A satellite in orbit is falling all the time, but it moves sideways so fast that the ground curves away beneath it. At 400 km you need about 7.7 km/s.",
        quiz: q("Why does a satellite not fall down?", "It moves sideways so fast it keeps missing the ground", "There is no gravity up there", "Rockets keep pushing it", 0),
    },
    {
        id: "orbit-fall", world: 3, kind: "orbit", want: "fall", speed: 7.7, alt: 400,
        title: "Too slow!",
        story: "Mission Control: \"Now let's see a failure. Launch too slowly and watch what happens.\"",
        goal: "Pick a speed so the satellite comes back down into the air.",
        hint: "Pick a speed below 7 km/s.",
        learned: "If the speed is too low, the path curves into the Earth and the satellite burns up in the air. Slower than about 7.5 km/s at 400 km does not make a safe orbit.",
        quiz: q("What happens to a satellite that is launched too slowly?", "It falls back to Earth", "It escapes into space", "It stays still", 0),
    },
    {
        id: "orbit-oval", world: 3, kind: "orbit", want: "oval", speed: 7.7, alt: 400,
        title: "An oval orbit",
        story: "Mission Control: \"Orbits do not have to be round. Go a little faster and the path stretches into an oval.\"",
        goal: "Make an oval orbit that goes at least 1.4 times farther at its far point than at its closest point, without escaping.",
        hint: "Go faster than 7.7 km/s but slower than 10.8 km/s.",
        learned: "More speed pushes the far end of the orbit out. Comets and many probes use oval orbits. The satellite goes fastest when it is closest to the Earth.",
        quiz: q("Where does a satellite on an oval orbit move fastest?", "Closest to the Earth", "Farthest from the Earth", "Always the same", 0),
    },
    {
        id: "orbit-escape", world: 3, kind: "orbit", want: "escape", speed: 7.7, alt: 400,
        title: "Escape velocity",
        story: "Mission Control: \"Go fast enough and the Earth's gravity cannot hold you. Break free!\"",
        goal: "Pick a speed that sends the probe away from the Earth for good.",
        hint: "Above about 10.9 km/s at 400 km.",
        learned: "The escape speed is the circular speed times about 1.41. At 400 km it is about 10.9 km/s. Probes to other planets must go at least this fast.",
        quiz: q("What is escape speed?", "The speed needed to leave a planet for good", "The speed of light", "How fast the Earth spins", 0),
    },
    {
        id: "grav-alt", world: 3, kind: "gravAlt", goalFraction: 0.5, tolerance: 350,
        title: "Gravity up high",
        story: "Mission Control: \"Many people think there is no gravity on the station. Let's check. How high would you have to go for gravity to drop to half?\"",
        goal: "Slide the altitude until gravity is about 50% of the surface value.",
        hint: "It is much higher than the station. Think thousands of kilometres.",
        learned: "At the station (400 km), gravity is still about 89% of what it is on the ground. Astronauts float because they are falling around the Earth together with the station, not because gravity is gone.",
        quiz: q("Why do astronauts float inside the station?", "They and the station fall around the Earth together", "There is no gravity at 400 km", "The air pushes them up", 0),
    },
    // ---------- world 4: living in space ----------
    {
        id: "live-sunrise", world: 4, kind: "clock",
        title: "A day with 16 sunrises",
        story: "Mission Control: \"The station goes round the Earth about every 90 minutes. Fast-forward one whole day and count the sunrises.\"",
        goal: "Slide the clock to 24 hours.",
        hint: "Drag the time slider all the way to the right.",
        learned: "The station circles the Earth about every 90 minutes, so the crew sees 16 sunrises and 16 sunsets every day. They go to bed by the clock, not by the Sun.",
        quiz: q("About how many sunrises do astronauts see in one day?", "16", "1", "100", 0),
    },
    {
        id: "live-needs", world: 4, kind: "match",
        rows: [
            { need: "Air to breathe", emoji: "💨", answer: "Oxygen is made from water" },
            { need: "Clean water", emoji: "💧", answer: "Recycled from sweat and breath" },
            { need: "Electricity", emoji: "🔌", answer: "Big solar panels" },
            { need: "Fresh food", emoji: "🍎", answer: "Delivered by cargo ships" },
        ],
        options: ["Oxygen is made from water", "Recycled from sweat and breath", "Big solar panels", "Delivered by cargo ships"],
        title: "What the station needs",
        story: "Mission Control: \"Four things keep the crew alive. Match each need with how the station gets it.\"",
        goal: "Pick the right answer for each need.",
        hint: "The Sun provides the power. Water is too heavy to send up forever, so the station reuses it.",
        learned: "The station makes oxygen from water, recycles most of its water (even from the air the crew breathes out), makes power from the Sun and gets food from supply ships.",
        quiz: q("Where does the station get its electricity?", "Solar panels", "A power line from Earth", "Batteries only", 0),
    },
    {
        id: "live-panel", world: 4, kind: "panel", sun: 40, start: -50,
        title: "Point the solar panels",
        story: "Mission Control: \"Our power is low. Turn the solar panels to face the Sun.\"",
        goal: "Turn the panel until the power is at least 97%.",
        hint: "The yellow arrow shows where the Sun is. Make the panel face it.",
        learned: "A solar panel makes the most power when it faces the Sun straight on. The station turns its panels all the time as it goes round the Earth.",
        quiz: q("When does a solar panel make the most power?", "When it faces the Sun straight on", "When it is turned away", "At night", 0),
    },
    {
        id: "live-dock1", world: 4, kind: "dock", start: { x: -8, y: 30, vx: 0, vy: 0 },
        title: "Dock the capsule",
        story: "Mission Control: \"A cargo capsule is arriving. Use small thruster taps to line up with the port and drift in slowly. Fast is dangerous!\"",
        goal: "Reach the port with a closing speed under 0.4 m/s, little sideways speed, and the port in line.",
        hint: "Thruster taps are tiny pushes. In space nothing slows you down by itself, so counter-push to stop.",
        learned: "In space there is no air to slow you down. A push keeps you moving until you push back. Docking is slow and careful.",
        quiz: q("In space you tap a thruster once. What happens?", "You keep drifting in that direction", "You stop at once", "You go back", 0),
    },
    {
        id: "live-dock2", world: 4, kind: "dock", start: { x: 6, y: 26, vx: -0.25, vy: -0.05 },
        title: "Docking in a drift",
        story: "Mission Control: \"This capsule is already drifting sideways. Stop the drift first, then dock.\"",
        goal: "Cancel the sideways drift, line up and dock gently.",
        hint: "Tap the opposite thruster to stop the sideways motion.",
        learned: "A moving spacecraft keeps moving until another push changes it. Pilots first cancel unwanted motion and then make small, careful moves.",
        quiz: q("The capsule drifts left. How do you stop it?", "Push right", "Push left", "Wait", 0),
    },
    // ---------- world 5: stars and beyond ----------
    {
        id: "star-tap", world: 5, kind: "tap", style: "star", options: ["sun", "moon", "earth", "sirius", "polaris", "jupiter", "venus", "mars"], correct: ["sun", "sirius", "polaris"],
        title: "Which of these are stars?",
        story: "Mission Control: \"A star makes its own light. Planets and moons only reflect it. Tap everything that is a star.\"",
        goal: "Tap all the stars.",
        hint: "One of them is the nearest star to us, and it is very bright in the day.",
        learned: "Our Sun is a star. Sirius is the brightest star in the night sky, and Polaris is the North Star. Venus can look like a bright 'evening star' but it is a planet.",
        quiz: q("Which one makes its own light?", "The Sun", "The Moon", "Venus", 0),
    },
    {
        id: "star-light", world: 5, kind: "order", style: "light", items: lightOrder, seed: 11,
        title: "How long does light take?",
        story: "Mission Control: \"Light is the fastest thing there is, but space is huge. Put these in order by how long their light takes to reach us. Shortest first.\"",
        goal: "Order them from the nearest to the farthest.",
        hint: "A light-year is how far light travels in one year, about 9.5 trillion km.",
        learned: "A light-year is a distance, not a time. It is how far light goes in a year. The nearest star after the Sun is about 4.2 light-years away. The Milky Way is about 100,000 light-years across.",
        quiz: q("What is a light-year?", "How far light travels in a year", "A year that is very bright", "The age of the Sun", 0),
    },
    {
        id: "star-dipper", world: 5, kind: "connect", constellation: "dipper",
        title: "Draw the Big Dipper",
        story: "Mission Control: \"Long ago people joined stars into pictures to find their way. Join the dots to draw the Big Dipper.\"",
        goal: "Tap two stars to join them. Make the shape of a spoon: a bowl of 4 stars and a handle of 3.",
        hint: "Start at the end of the handle and follow the stars along. The bowl is a closed loop.",
        learned: "The Big Dipper is part of Ursa Major, the Great Bear. Its two outer bowl stars point to Polaris, the North Star.",
        quiz: q("The Big Dipper helps you find...", "The North Star", "The Moon", "Mars", 0),
    },
    {
        id: "star-cassiopeia", world: 5, kind: "connect", constellation: "cassiopeia",
        title: "Draw Cassiopeia",
        story: "Mission Control: \"This one looks like a big W. Join the five stars with four lines.\"",
        goal: "Join the five stars in a W, from one end to the other.",
        hint: "Go from left to right with four lines.",
        learned: "Constellations are patterns that people see. The stars in them are usually very far from each other. They only look close together from Earth.",
        quiz: q("The stars of a constellation are usually...", "Very far apart from each other", "Close neighbours", "The same star", 0),
    },
    {
        id: "star-galaxy", world: 5, kind: "galaxy",
        title: "Where are we in the Milky Way?",
        story: "Mission Control: \"Our Sun is one of hundreds of billions of stars in the Milky Way. Tap on the map to show where our Solar System is.\"",
        goal: "Tap about halfway between the middle and the edge of the galaxy.",
        hint: "We are not in the middle. We live in one of the spiral arms, about halfway out.",
        learned: "The Milky Way is a spiral galaxy about 100,000 light-years wide. Our Sun is about 26,000 light-years from the centre, in a spiral arm. The faint band of stars you see in a dark sky is the galaxy seen from the inside.",
        quiz: q("Where is our Solar System in the Milky Way?", "In a spiral arm, about halfway out", "At the exact centre", "Outside the galaxy", 0),
    },
];

export const missionById = (id: string): Mission => {
    const m = MISSIONS.find((x) => x.id === id);
    if (!m) throw new Error(`unknown mission ${id}`);
    return m;
};

// ---------- starting states ----------
export function startState(m: Mission): State {
    switch (m.kind) {
        case "order":
            return { slots: m.items.map(() => null) };
        case "tap":
            return { picked: [] };
        case "zoom":
            return { zoom: 0 };
        case "spin":
            return { rot: m.start };
        case "season":
            return { L: m.start, tilt: 23.44 };
        case "tilt":
            return { L: 45, tilt: m.start };
        case "moon":
            return { alpha: m.start };
        case "tidal":
            return { alpha: 60, rate: 0 };
        case "world":
            return { body: "earth" };
        case "orbit":
            return { speed: m.speed, alt: m.alt };
        case "gravAlt":
            return { alt: 400 };
        case "clock":
            return { minutes: 0 };
        case "match":
            return { assign: {} };
        case "panel":
            return { panel: m.start };
        case "dock":
            return { dock: { status: "flying" } };
        case "connect":
            return { edges: [] };
        case "galaxy":
            return { tap: null };
    }
}

// ---------- the rules ----------
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
export function bodyById(id: string) {
    return BODIES.find((b) => b.id === id);
}
export function worldRuleMet(rule: WorldRule, bodyId: string, kg: number): boolean {
    const b = bodyById(bodyId);
    if (!b) return false;
    if (rule.type === "lighter") return weightOn(kg, b) < kg * rule.below;
    return jumpHeight(0.5, b) >= rule.atLeastM;
}

export function solved(m: Mission, s: State): boolean {
    switch (m.kind) {
        case "order":
            return !!s.slots && s.slots.length === m.items.length && s.slots.every((id, i) => id === m.items[i]);
        case "tap":
            return !!s.picked && sameSet(s.picked, m.correct);
        case "zoom":
            return visiblePlanets(zoomRange(s.zoom ?? 0)).includes("neptune") && zoomRange(s.zoom ?? 0) >= m.needAu;
        case "spin":
            return s.rot !== undefined && timeMatches(localHour(cityById(m.city).lon, s.rot), m.want);
        case "season":
            return s.L !== undefined && hasSeasons(s.tilt ?? 23.44) && seasonOf(s.L, m.hemi) === m.want;
        case "tilt":
            return (s.tilt ?? 23.44) < 1;
        case "moon": {
            const a = s.alpha ?? 0;
            if (m.want === "full") return phaseIndex(a) === 4;
            if (m.want === "quarter") return phaseIndex(a) === 2;
            return eclipseKind(a) === m.want;
        }
        case "tidal":
            return s.rate === 1;
        case "world":
            return worldRuleMet(m.rule, s.body ?? "earth", m.kg);
        case "orbit": {
            const info = orbitInfo(s.speed ?? 0, s.alt ?? 400);
            if (m.want === "orbit") return info.outcome === "orbit";
            if (m.want === "fall") return info.outcome === "fall";
            if (m.want === "escape") return info.outcome === "escape";
            return isOval(info);
        }
        case "gravAlt":
            return Math.abs(altForFraction(m.goalFraction) - (s.alt ?? 0)) <= m.tolerance;
        case "clock":
            return (s.minutes ?? 0) >= 24 * 60;
        case "match":
            return m.rows.every((r) => s.assign?.[r.need] === r.answer);
        case "panel":
            return panelPower(s.panel ?? 0, m.sun) >= PANEL_GOAL;
        case "dock":
            return s.dock?.status === "docked";
        case "connect": {
            const c = CONSTELLATIONS.find((x) => x.id === m.constellation)!;
            const want = c.edges.map(([a, b]) => edgeKey(a, b));
            return !!s.edges && sameSet(s.edges, want);
        }
        case "galaxy": {
            if (!s.tap) return false;
            const f = galaxyFraction(s.tap.x, s.tap.y);
            return f >= sunZone.min && f <= sunZone.max;
        }
    }
}

/** the altitude (km) where gravity falls to `fraction` of the surface value */
export const altForFraction = (fraction: number) => 6371 * (1 / Math.sqrt(fraction) - 1);
export const checkGravity = (altKm: number) => gravityAtAltitude(altKm);

// ---------- a winning state for every mission (the test proves each one) ----------
export function solutionState(m: Mission): State {
    switch (m.kind) {
        case "order":
            return { slots: [...m.items] };
        case "tap":
            return { picked: [...m.correct] };
        case "zoom":
            return { zoom: 1 };
        case "spin": {
            const lon = cityById(m.city).lon;
            const hour = m.want === "day" ? 12 : m.want === "night" ? 0 : 6;
            return { rot: (hour - 12) * 15 - lon };
        }
        case "season": {
            const L = m.hemi === "north" ? (m.want === "summer" ? 135 : 315) : m.want === "summer" ? 315 : 135;
            return { L, tilt: 23.44 };
        }
        case "tilt":
            return { L: 45, tilt: 0 };
        case "moon":
            return { alpha: m.want === "full" ? 180 : m.want === "quarter" ? 90 : m.want === "solar" ? 0 : 180 };
        case "tidal":
            return { alpha: 60, rate: 1 };
        case "world":
            return { body: m.rule.type === "lighter" ? "moon" : "moon" };
        case "orbit":
            return { speed: m.want === "orbit" ? 7.7 : m.want === "fall" ? 5 : m.want === "oval" ? 9 : 11.5, alt: 400 };
        case "gravAlt":
            return { alt: altForFraction(m.goalFraction) };
        case "clock":
            return { minutes: 24 * 60 };
        case "match":
            return { assign: Object.fromEntries(m.rows.map((r) => [r.need, r.answer])) };
        case "panel":
            return { panel: m.sun };
        case "dock": {
            const end = runDock(m.start, (st) => dockAutopilot(st));
            return { dock: { status: end.status } };
        }
        case "connect": {
            const c = CONSTELLATIONS.find((x) => x.id === m.constellation)!;
            return { edges: c.edges.map(([a, b]) => edgeKey(a, b)) };
        }
        case "galaxy":
            return { tap: { x: 0.52, y: 0 } };
    }
}

/** plausible mistakes: every one must be rejected */
export function wrongStates(m: Mission): State[] {
    switch (m.kind) {
        case "order": {
            const out: State[] = [];
            for (let i = 0; i + 1 < m.items.length; i++) {
                const s = [...m.items];
                [s[i], s[i + 1]] = [s[i + 1], s[i]];
                out.push({ slots: s });
            }
            out.push({ slots: [...m.items].reverse() });
            const missing: (string | null)[] = [...m.items];
            missing[m.items.length - 1] = null;
            out.push({ slots: missing });
            return out;
        }
        case "tap": {
            const out: State[] = [{ picked: [m.correct[0]] }, { picked: [...m.correct, m.options.find((o) => !m.correct.includes(o))!] }, { picked: m.options.filter((o) => !m.correct.includes(o)) }];
            out.push({ picked: m.correct.slice(1) });
            return out;
        }
        case "zoom":
            return [{ zoom: 0 }, { zoom: 0.5 }, { zoom: 0.85 }];
        case "spin": {
            const sol = solutionState(m).rot!;
            return [{ rot: sol + 180 }, { rot: sol + 90 }, { rot: sol - 90 }];
        }
        case "season":
            return m.hemi === "north" && m.want === "summer"
                ? [{ L: 270 + 20, tilt: 23.44 }, { L: 10, tilt: 23.44 }, { L: 200, tilt: 23.44 }, { L: 135, tilt: 0 }]
                : [{ L: 135, tilt: 23.44 }, { L: 10, tilt: 23.44 }, { L: 200, tilt: 23.44 }, { L: 315, tilt: 0 }];
        case "tilt":
            return [{ L: 45, tilt: 23.44 }, { L: 45, tilt: 10 }, { L: 45, tilt: 2 }];
        case "moon":
            return m.want === "full"
                ? [{ alpha: 0 }, { alpha: 90 }, { alpha: 270 }, { alpha: 120 }]
                : m.want === "quarter"
                  ? [{ alpha: 270 }, { alpha: 180 }, { alpha: 0 }, { alpha: 45 }]
                  : m.want === "solar"
                    ? [{ alpha: 180 }, { alpha: 90 }, { alpha: 8 }]
                    : [{ alpha: 0 }, { alpha: 90 }, { alpha: 172 }];
        case "tidal":
            return [0, 2, 3].map((rate) => ({ alpha: 60, rate }));
        case "world":
            return m.rule.type === "lighter" ? ["earth", "mars", "mercury", "jupiter", "venus"].map((body) => ({ body })) : ["earth", "mars", "mercury", "jupiter", "saturn"].map((body) => ({ body }));
        case "orbit":
            return m.want === "orbit"
                ? [{ speed: 5, alt: 400 }, { speed: 11, alt: 400 }, { speed: 0, alt: 400 }]
                : m.want === "fall"
                  ? [{ speed: 7.7, alt: 400 }, { speed: 9, alt: 400 }, { speed: 11.5, alt: 400 }]
                  : m.want === "oval"
                    ? [{ speed: 7.7, alt: 400 }, { speed: 5, alt: 400 }, { speed: 11.5, alt: 400 }, { speed: 8, alt: 400 }]
                    : [{ speed: 7.7, alt: 400 }, { speed: 10, alt: 400 }, { speed: 5, alt: 400 }];
        case "gravAlt":
            return [{ alt: 400 }, { alt: 1000 }, { alt: 6000 }, { alt: 20000 }];
        case "clock":
            return [{ minutes: 0 }, { minutes: 90 }, { minutes: 12 * 60 }, { minutes: 1439 }];
        case "match": {
            const out: State[] = [];
            const [a, b] = m.rows;
            out.push({ assign: Object.fromEntries(m.rows.map((r) => [r.need, r.answer])) as Record<string, string> });
            out[0].assign![a.need] = b.answer;
            out[0].assign![b.need] = a.answer;
            out.push({ assign: {} });
            out.push({ assign: Object.fromEntries(m.rows.map((r) => [r.need, m.options[0]])) });
            return out;
        }
        case "panel":
            return [{ panel: m.sun + 30 }, { panel: m.sun - 90 }, { panel: m.sun + 180 }, { panel: m.sun + 15 }];
        case "dock": {
            const crashFast = runDock(m.start, (s, i) => (i < 12 ? { dx: 0, dy: -1 } : undefined));
            const drift = runDock(m.start, () => undefined, 400);
            const sideways = runDock(m.start, (s) => ({ dx: s.x > 0 ? -1 : 1, dy: s.y > 10 ? -1 : 0 }), 400);
            return [{ dock: { status: crashFast.status } }, { dock: { status: drift.status } }, { dock: { status: sideways.status } }, { dock: { status: "flying" } }];
        }
        case "connect": {
            const c = CONSTELLATIONS.find((x) => x.id === m.constellation)!;
            const all = c.edges.map(([a, b]) => edgeKey(a, b));
            return [{ edges: [] }, { edges: all.slice(1) }, { edges: [...all, edgeKey(0, c.stars.length - 1)] }, { edges: [...all.slice(0, -1), edgeKey(0, 2)] }];
        }
        case "galaxy":
            return [{ tap: { x: 0, y: 0 } }, { tap: { x: 0.9, y: 0.2 } }, { tap: { x: 0.1, y: 0.05 } }, { tap: null }];
    }
}

/** the planets, used by the UI cards */
export const planetsForTap = (style: TapStyle, ids: string[]) =>
    ids.map((id) => {
        if (style === "planet") {
            const p = PLANETS.find((x) => x.id === id)!;
            return { id, label: p.name, emoji: p.emoji, color: p.color };
        }
        const star: Record<string, { label: string; emoji: string }> = {
            sun: { label: "The Sun", emoji: "☀️" },
            moon: { label: "The Moon", emoji: "🌙" },
            earth: { label: "Earth", emoji: "🌍" },
            sirius: { label: "Sirius", emoji: "✨" },
            polaris: { label: "Polaris", emoji: "🌟" },
            jupiter: { label: "Jupiter", emoji: "♃" },
            venus: { label: "Venus", emoji: "♀" },
            mars: { label: "Mars", emoji: "♂" },
        };
        return { id, label: star[id].label, emoji: star[id].emoji, color: "#fde68a" };
    });
