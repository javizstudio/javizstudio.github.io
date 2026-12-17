// The levels of Map Lab, the checks for each answer, and the helpers behind the "true size" drag levels.
import { worldShapes } from "../world-explorer/geo";
import { cityPt } from "./cities";
import { AFRICA_MKM2, GREENLAND_MKM2, flatAreaKm2, haversine, kmOnGround, mercatorScaleFactor, moveOnSphere, nominalZone, ringAreaKm2, rhumbDistance, type Pt } from "./geodesy";
import { D2R, type Ctx, type ProjId } from "./projections";
import { densifyLinear } from "./render";

export type ViewSpec = {
    proj: ProjId;
    tissot?: boolean;
    ctx?: Ctx;
    /** Two city names: both the great circle and the rhumb line are drawn between them. */
    route?: [string, string];
};

type Common = { id: string; world: number; title: string; story: string; hint: string; tip: string; view: ViewSpec };
export type ChoiceLevel = Common & { kind: "choice"; question: string; options: [string, string, string]; answer: 0 | 1 | 2 };
export type NumberLevel = Common & { kind: "number"; question: string; unit: string; answer: number; tol: number };
/** Find a place: click the map, turn the globe, or set the centre of the map with sliders. */
export type PointLevel = Common & { kind: "point"; input: "click" | "globe" | "centre"; question: string; target: Pt; tolKm: number };
/** Slide a country over a Mercator map. "grow" and "shrink" test how big it looks. "near" tests where it ends up. */
export type DragLevel = Common & { kind: "drag"; question: string; iso: string; goal: "grow" | "shrink" | "near"; threshold: number; target?: Pt; tolKm?: number };
export type Level = ChoiceLevel | NumberLevel | PointLevel | DragLevel;
export type Answer = number | Pt | null;

export const WORLDS = [
    { title: "Where on Earth?", icon: "🧭", blurb: "Latitude, longitude and the true shape of the planet." },
    { title: "Why maps lie", icon: "🍊", blurb: "A sphere cannot be flattened without a price." },
    { title: "True size", icon: "📏", blurb: "Greenland, Africa and the Mercator trap." },
    { title: "Map families", icon: "🗺️", blurb: "Keep angles, keep areas, or keep distances." },
    { title: "The right map for the job", icon: "🚢", blurb: "Ships, web maps, poles and planes." },
    { title: "Great circles", icon: "✈️", blurb: "The shortest way is not the straight line you see." },
    { title: "Time and scale", icon: "🕒", blurb: "15 degrees an hour, and what 1:20,000,000 means." },
] as const;

const LONDON = cityPt("London");
const TOKYO = cityPt("Tokyo");
const NEW_YORK = cityPt("New York");
/** Distances used by several levels, rounded to whole km. */
export const LONDON_TOKYO_KM = Math.round(haversine(LONDON, TOKYO));
export const LONDON_TOKYO_RHUMB_KM = Math.round(rhumbDistance(LONDON, TOKYO));
export const LONDON_NEW_YORK_KM = Math.round(haversine(LONDON, NEW_YORK));

export const LEVELS: Level[] = [
    // ---------- World 1: where on Earth ----------
    {
        id: "lat-equator", world: 0, kind: "choice", title: "The equator",
        story: "Latitude says how far north or south you are. Longitude says how far east or west. Both are angles measured from the centre of the Earth.",
        question: "What is the latitude of the equator?", options: ["45°", "0°", "90°"], answer: 1,
        hint: "Latitude starts at zero on the equator and grows to 90° at each pole.",
        tip: "Latitude runs from 0° at the equator to 90° N or S at the poles. Longitude runs 180° east and west of the prime meridian through Greenwich.",
        view: { proj: "equirect" },
    },
    {
        id: "find-gulf", world: 0, kind: "point", input: "click", title: "Zero and zero",
        story: "Where the equator meets the prime meridian is a spot in the sea off West Africa. It is called Null Island on maps for fun.",
        question: "Tap the map at 0° latitude, 0° longitude.", target: [0, 0], tolKm: 700,
        hint: "Find the thick middle line (the equator) and the line that goes up through Africa's west side, then tap where they cross.",
        tip: "On an equirectangular map, x is longitude and y is latitude. That makes it easy to read coordinates.",
        view: { proj: "equirect" },
    },
    {
        id: "find-sydney", world: 0, kind: "point", input: "click", title: "Down under",
        story: "Southern latitudes are negative. Sydney sits at about 34° S, 151° E.",
        question: "Tap Sydney: 34° S, 151° E.", target: [151, -34], tolKm: 600,
        hint: "151° east is near the right side of the map. 34° south is a bit above a third of the way down from the equator.",
        tip: "South latitudes and west longitudes are written as negative numbers: Sydney is (-34, +151).",
        view: { proj: "equirect" },
    },
    {
        id: "turn-globe", world: 0, kind: "point", input: "globe", title: "Spin the globe",
        story: "A globe has no edges and no stretching. But you can only see half of it at once.",
        question: "Drag the globe until Japan (about 37° N, 138° E) is in the middle.", target: [138, 37], tolKm: 1100,
        hint: "Drag left to bring the east side towards you. Then drag down to bring the north towards you.",
        tip: "The orthographic view shows the Earth as an astronaut would see it from far away.",
        view: { proj: "ortho", ctx: { lon0: 0, lat0: 0 } },
    },
    {
        id: "km-per-degree", world: 0, kind: "number", title: "A degree is far",
        story: "The Earth's mean radius is 6,371 km. A full circle is 360°.",
        question: "About how many km is 1° of latitude?", unit: "km", answer: 111, tol: 3,
        hint: "Circumference = 2 × π × 6,371 km = about 40,030 km. Divide by 360.",
        tip: "One degree of latitude is about 111 km everywhere. One degree of longitude is 111 km only at the equator and shrinks to 0 at the poles.",
        view: { proj: "equirect" },
    },
    {
        id: "earth-shape", world: 0, kind: "choice", title: "Not quite a ball",
        story: "The Earth spins once a day. Spinning makes it bulge around the middle, like a squashed ball.",
        question: "Which statement is true?", options: ["The Earth is a perfect sphere.", "The Earth's radius is about 21 km longer at the equator than at the poles.", "The Earth is pointy at the North Pole."], answer: 1,
        hint: "Equatorial radius 6,378 km. Polar radius 6,357 km. Subtract.",
        tip: "The flattening is 1 part in 298. That is tiny, so these maps treat the Earth as a sphere. Real survey maps use a slightly squashed ball (an ellipsoid called WGS 84).",
        view: { proj: "ortho", ctx: { lon0: 20, lat0: 20 } },
    },
    // ---------- World 2: why maps lie ----------
    {
        id: "egregium", world: 1, kind: "choice", title: "The orange peel",
        story: "Carl Friedrich Gauss proved in 1827 that bending a surface does not change how curved it is inside. He called it his Remarkable Theorem, Theorema Egregium.",
        question: "What does this mean for maps?", options: ["A good enough formula can make a perfect flat map.", "A sphere is curved, a sheet of paper is not, so a flat map must stretch, squash or tear something.", "Only very big countries get distorted."], answer: 1,
        hint: "Try to flatten an orange peel on a table. What happens?",
        tip: "Every flat map of the Earth has some distortion. Mapmakers choose what to keep right: angles, areas, or distances from one point. Nobody can keep all three.",
        view: { proj: "winkel", tissot: true },
    },
    {
        id: "tissot-equirect", world: 1, kind: "choice", title: "Circles on the grid",
        story: "Tissot's indicatrix is a set of circles of the same size on the globe. Each circle is drawn on the map. If the map were perfect, all of them would stay equal circles.",
        question: "On this map, what happens to the circles near the poles?", options: ["They get stretched sideways into wide ovals.", "They shrink into tiny dots.", "They stay exactly round."], answer: 0,
        hint: "Look at the top row. Are the shapes round?",
        tip: "On the equirectangular map each degree of longitude is drawn as wide as at the equator. At 60° N a real degree is half as wide, so everything is stretched 2× sideways.",
        view: { proj: "equirect", tissot: true },
    },
    {
        id: "tissot-mercator", world: 1, kind: "choice", title: "Round but bigger",
        story: "Now the same circles on a Mercator map.",
        question: "What happens to them as you go towards the poles?", options: ["They stay round and get smaller.", "They stay round and get much bigger.", "They turn into ovals of the same area."], answer: 1,
        hint: "They look like circles. Compare the size of the top row with the middle row.",
        tip: "Mercator keeps every small shape round (it is conformal), so it must grow the circles to do it. At latitude φ the size is stretched by 1 / cos φ in every direction.",
        view: { proj: "mercator", tissot: true },
    },
    {
        id: "tissot-mollweide", world: 1, kind: "choice", title: "Same area, new shapes",
        story: "Here the circles are drawn on a Mollweide map.",
        question: "The ovals change shape from place to place. What stays the same for all of them?", options: ["Their area.", "Their angles.", "Their width."], answer: 0,
        hint: "This map is called equal-area. What do you think is equal?",
        tip: "An equal-area map keeps the size of areas true, so the ovals all have the same area. To do that, shapes must be squashed towards the edges.",
        view: { proj: "mollweide", tissot: true },
    },
    {
        id: "area-sec2", world: 1, kind: "number", title: "Mercator's growth",
        story: "At latitude φ, Mercator stretches every distance by 1 / cos φ, both along the line and across it. A stretch in two directions multiplies the area by the square.",
        question: "By what factor does Mercator multiply areas at 60° latitude?", unit: "×", answer: 4, tol: 0.1,
        hint: "cos 60° = 0.5, so each length is stretched 1 / 0.5 = 2 times. Area = 2 × 2.",
        tip: "The area factor is sec² φ. It is 1 at the equator, 2 at 45°, 4 at 60° and 8.5 at 70°.",
        view: { proj: "mercator", tissot: true },
    },
    // ---------- World 3: true size ----------
    {
        id: "greenland-africa", world: 2, kind: "choice", title: "Greenland vs Africa",
        story: "On a Mercator map Greenland looks as big as Africa. The real areas are about 2.17 million km² for Greenland and 30.37 million km² for Africa.",
        question: "How many Greenlands would fit into Africa?", options: ["About 2", "About 14", "About 100"], answer: 1,
        hint: "Divide 30.37 by 2.17.",
        tip: `30.37 ÷ 2.17 = about ${(AFRICA_MKM2 / GREENLAND_MKM2).toFixed(0)}. Greenland looks huge only because it is near the pole, where Mercator stretches the map the most.`,
        view: { proj: "mercator" },
    },
    {
        id: "drag-congo", world: 2, kind: "drag", title: "Slide the Congo north",
        story: "This is the true size idea. Slide a country over the globe and watch how Mercator draws it. Its real size never changes. Only the drawing does.",
        question: "Drag the Democratic Republic of the Congo north until it looks at least 3 times bigger than it is.", iso: "CD", goal: "grow", threshold: 3,
        hint: "Mercator multiplies area by 1 / cos² of the latitude. You need about 55° N or more.",
        tip: "At about 55° N a country looks 3 times bigger than it really is. At 65° N, 5.6 times.",
        view: { proj: "mercator" },
    },
    {
        id: "drag-greenland-down", world: 2, kind: "drag", title: "Shrink Greenland",
        story: "Greenland sits very far north, so Mercator stretches it a lot. What would it look like near the equator?",
        question: "Drag Greenland south until it looks no more than 1.5 times its real size.", iso: "GL", goal: "shrink", threshold: 1.5,
        hint: "Mercator has no stretch at the equator. Go near 0°.",
        tip: "At the equator Greenland shrinks to its real size: about the size of Saudi Arabia, and far smaller than Africa.",
        view: { proj: "mercator" },
    },
    {
        id: "drag-greenland-africa", world: 2, kind: "drag", title: "Greenland meets Africa",
        story: "Now put the two side by side at the same latitude, where the comparison is fair.",
        question: "Drag Greenland into the middle of Africa (about 2° N, 20° E).", iso: "GL", goal: "near", threshold: 0, target: [20, 2], tolKm: 1200,
        hint: "Greenland starts in the top left. Drag it down and right until it covers central Africa.",
        tip: "Africa is about 14 times bigger than Greenland. You can see it once they are both near the equator.",
        view: { proj: "mercator" },
    },
    {
        id: "equal-area-view", world: 2, kind: "choice", title: "The fair map",
        story: "Here is the world on an equal-area map. Compare Greenland and Africa again.",
        question: "Which kind of map shows Greenland at its true size next to Africa?", options: ["Mercator", "Gall–Peters (equal-area)", "Orthographic"], answer: 1,
        hint: "Pick the map that keeps areas true.",
        tip: "Equal-area maps (Gall–Peters, Mollweide, Lambert) show true area ratios. They pay for it with squashed shapes.",
        view: { proj: "gallpeters" },
    },
    {
        id: "mercator-pole", world: 2, kind: "choice", title: "The missing poles",
        story: "Mercator maps in every web atlas end around 85° north and south. The poles are not on the map.",
        question: "Why can Mercator never show the poles?", options: ["Nobody has measured them.", "The stretch is infinite at the poles, so they are infinitely far from the equator on the map.", "The map would be too small."], answer: 1,
        hint: "The stretch is 1 / cos φ. What is cos 90°?",
        tip: "cos 90° = 0, so 1 / cos 90° is infinite. Web Mercator simply cuts the map at 85.05° so it is a square.",
        view: { proj: "mercator" },
    },
    // ---------- World 4: map families ----------
    {
        id: "conformal", world: 3, kind: "choice", title: "Keep the angles",
        story: "A conformal map keeps angles, so small shapes keep their shape. Mercator, stereographic and Lambert conformal conic do this. The Tissot circles stay round.",
        question: "Which of these maps is conformal?", options: ["Mollweide", "Mercator", "Gall–Peters"], answer: 1,
        hint: "Look for the map where the Tissot circles stay circles.",
        tip: "Conformal means 'same shape' locally. The price: areas change. You cannot have a map that is both conformal and equal-area (except on a flat Earth).",
        view: { proj: "mercator", tissot: true },
    },
    {
        id: "equal-area", world: 3, kind: "choice", title: "Keep the areas",
        story: "An equal-area map keeps areas right, so you can compare land and sea fairly. The price is stretched shapes.",
        question: "Which of these maps is equal-area?", options: ["Mercator", "Mollweide", "Stereographic"], answer: 1,
        hint: "On an equal-area map, all the Tissot shapes have the same area, even if they are ovals.",
        tip: "Mollweide, Gall–Peters and Lambert cylindrical are all equal-area. You can check by computing the area factor with Tissot's indicatrix.",
        view: { proj: "mollweide", tissot: true },
    },
    {
        id: "compromise", world: 3, kind: "choice", title: "The compromise",
        story: "Some maps give up being perfect at anything and try to be fairly good at everything. Two of them are the Robinson and the Winkel tripel.",
        question: "Which map has National Geographic used for world maps since 1998?", options: ["Winkel tripel", "Mercator", "Orthographic"], answer: 0,
        hint: "It has 'tripel' in its name, because it blends three kinds of error.",
        tip: "The Winkel tripel averages the equirectangular and Aitoff maps. It was the winner when mapmakers wanted the smallest overall error.",
        view: { proj: "winkel", tissot: true },
    },
    {
        id: "centre-pole", world: 3, kind: "point", input: "centre", title: "Centre on the pole",
        story: "An azimuthal equidistant map can be centred anywhere. From the centre, every straight line shows the true distance and the true direction.",
        question: "Use the sliders to centre the map on the North Pole (latitude 90°).", target: [0, 90], tolKm: 400,
        hint: "Push the latitude slider all the way up.",
        tip: "A polar azimuthal equidistant map is the shape of the United Nations emblem. Distances from the pole are exact, so all circles around the pole are lines of latitude.",
        view: { proj: "azeq", ctx: { lon0: 0, lat0: 0 } },
    },
    {
        id: "stereographic", world: 3, kind: "choice", title: "Circles stay circles",
        story: "The stereographic map draws every circle on the globe as a circle on the map. Look at the Tissot circles. They all stay round, but get bigger away from the centre.",
        question: "So which family is the stereographic map in?", options: ["Equal-area", "Conformal", "Equidistant"], answer: 1,
        hint: "Round circles mean angles are kept.",
        tip: "Stereographic is conformal. It is popular for polar regions, where it gives round and accurate shapes near the middle.",
        view: { proj: "stereo", tissot: true, ctx: { lon0: 0, lat0: 90 } },
    },
    {
        id: "lambert-conic", world: 3, kind: "choice", title: "A cone of paper",
        story: "Wrap a cone of paper around the Earth so it touches along two parallels, then unroll it. That is the Lambert conformal conic.",
        question: "Which map do aviation charts use for countries in the middle latitudes, such as the USA?", options: ["Equirectangular", "Lambert conformal conic", "Orthographic"], answer: 1,
        hint: "It has the word 'conformal' in the name, and a shape like a fan.",
        tip: "The cone map keeps angles right and has very small scale error between its two standard parallels. A straight line on it is almost a great circle, so pilots can read it.",
        view: { proj: "lcc", tissot: true },
    },
    // ---------- World 5: the right map for the job ----------
    {
        id: "rhumb-mercator", world: 4, kind: "choice", title: "Steady as she goes",
        story: "A rhumb line crosses every meridian at the same angle. It is what you sail if you keep the same compass heading.",
        question: "On which map is a rhumb line a straight line?", options: ["Mercator", "Mollweide", "Orthographic"], answer: 0,
        hint: "Look at the red line from London to New York. The map where it is straight is the sailor's map.",
        tip: "That is why Mercator became the chart of the sea in 1569. Draw a straight line, read the angle on a compass, and sail.",
        view: { proj: "mercator", route: ["London", "New York"] },
    },
    {
        id: "web-mercator", world: 4, kind: "choice", title: "Your phone's map",
        story: "Web maps use Web Mercator. The map is a square, so it has to stop somewhere near the poles.",
        question: "Roughly what latitude does a web map stop at?", options: ["Exactly 90°", "About 85°", "About 60°"], answer: 1,
        hint: "Web Mercator cuts at the latitude where the stretch makes the map as tall as it is wide.",
        tip: "The limit is atan(sinh π) = 85.0511°. Web Mercator also treats the Earth as a ball, which keeps the maths fast.",
        view: { proj: "mercator" },
    },
    {
        id: "polar-map", world: 4, kind: "choice", title: "The bottom of the world",
        story: "Antarctica is stretched across the bottom of a Mercator map. It looks gigantic. In fact it is about 14.2 million km², bigger than Europe.",
        question: "Which map shows Antarctica without cutting it open?", options: ["Mercator", "Azimuthal, centred on the South Pole", "Equirectangular"], answer: 1,
        hint: "Pick a map that can be centred on any point.",
        tip: "A map centred on the pole shows the whole continent as a disc, and distances from the pole are true.",
        view: { proj: "azeq", ctx: { lon0: 0, lat0: -90 } },
    },
    {
        id: "why-curved", world: 4, kind: "choice", title: "The curved flight",
        story: "Look at the two lines from London to Tokyo. The curved one is a great circle: the shortest path on a sphere.",
        question: "Why do flights often look curved on a flat map?", options: ["The pilots like to avoid straight lines.", "The shortest path on a sphere is a great circle, and a flat map bends it.", "The Earth is flat there."], answer: 1,
        hint: "Pull a string tight between two points on a globe. Is it a straight line on a flat map?",
        tip: "On a globe, a pulled-tight string follows the great circle. Flat maps bend it. It is the shortest route, so it saves fuel.",
        view: { proj: "equirect", route: ["London", "Tokyo"] },
    },
    // ---------- World 6: great circles ----------
    {
        id: "gc-london-tokyo", world: 5, kind: "number", title: "London to Tokyo",
        story: "The haversine formula gives the great-circle distance. London is at 51.51° N, 0.13° W. Tokyo is at 35.68° N, 139.65° E.",
        question: "How far is the great-circle distance from London to Tokyo, in km?", unit: "km", answer: LONDON_TOKYO_KM, tol: 150,
        hint: "The map shows both distances when you pick the cities in the lab. The great circle is the shorter one.",
        tip: `London to Tokyo is about ${LONDON_TOKYO_KM.toLocaleString("en-GB")} km along the great circle. The great circle climbs to about 71° N over Siberia. Planes fly close to this.`,
        view: { proj: "equirect", route: ["London", "Tokyo"] },
    },
    {
        id: "rhumb-london-tokyo", world: 5, kind: "number", title: "The long way",
        story: "A rhumb line keeps one steady bearing. It is the straight line on a Mercator map. From London to Tokyo it is about 99° (east, a bit south).",
        question: "How long is the London to Tokyo rhumb line, in km?", unit: "km", answer: LONDON_TOKYO_RHUMB_KM, tol: 200,
        hint: "Use the lab with Mercator and London to Tokyo. The straight line is a bit longer than the great circle.",
        tip: `The rhumb line is about ${(LONDON_TOKYO_RHUMB_KM - LONDON_TOKYO_KM).toLocaleString("en-GB")} km longer than the great circle. A ship may still take it, because it is easier to steer.`,
        view: { proj: "mercator", route: ["London", "Tokyo"] },
    },
    {
        id: "gc-sphere", world: 5, kind: "choice", title: "Over the top",
        story: "Flights from New York to Beijing pass close to the Arctic. On a flat map that looks like a strange detour.",
        question: "Why do they go that way?", options: ["It is the great-circle route, the shortest path on the sphere.", "The planes need cold air.", "The map is wrong there."], answer: 0,
        hint: "Put a string between New York and Beijing on a globe.",
        tip: "Great circles bulge towards the nearest pole on a map of the world, so shortest routes between mid-latitude cities lean polewards.",
        view: { proj: "equirect", route: ["New York", "Beijing"] },
    },
    // ---------- World 7: time and scale ----------
    {
        id: "time-105", world: 6, kind: "number", title: "Sun time",
        story: "The Earth turns 360° in 24 hours, so the Sun moves 15° of longitude every hour. Places east of Greenwich are ahead of UTC.",
        question: "How many hours ahead of UTC is longitude 105° E, by the Sun?", unit: "hours", answer: 7, tol: 0.05,
        hint: "105 ÷ 15.",
        tip: `Each 15° of longitude is one hour. The nominal zone of 105° E is UTC+${nominalZone(105)}.`,
        view: { proj: "equirect" },
    },
    {
        id: "time-real", world: 6, kind: "choice", title: "Real clocks",
        story: "On paper, the zones are 15° wide. In real life, China has one clock (UTC+8) over five zones' worth of width, and India uses UTC+5:30.",
        question: "Who decides the time zone borders?", options: ["Only longitude lines.", "Governments, so they often bend the lines.", "The Moon."], answer: 1,
        hint: "Why would India be 5 and a half hours away?",
        tip: "Longitude gives the Sun's time. Governments choose the clock, so the real zones follow borders.",
        view: { proj: "robinson" },
    },
    {
        id: "scale-calc", world: 6, kind: "number", title: "Map scale",
        story: "A scale of 1:20,000,000 means 1 cm on the map is 20,000,000 cm on the ground. That is 200 km.",
        question: "On a 1:20,000,000 map, two cities are 3 cm apart. How far apart are they, in km?", unit: "km", answer: kmOnGround(3, 20_000_000), tol: 1,
        hint: "3 × 20,000,000 cm = 60,000,000 cm. 100,000 cm make 1 km.",
        tip: "Distance = map length × scale number. On a Mercator map the scale also changes with latitude: at 60° N it is 2 times bigger than at the equator.",
        view: { proj: "mercator" },
    },
    {
        id: "scale-60", world: 6, kind: "number", title: "A moving scale",
        story: `On a world Mercator map the scale grows towards the poles. At 60° N, a ruler on the map shows distances ${mercatorScaleFactor(60).toFixed(0)} times too long.`,
        question: "A line of 1 cm at the equator stands for 1,000 km. How many km does 1 cm stand for at 60° N on the same map?", unit: "km", answer: 500, tol: 5,
        hint: "At 60° N lengths are stretched by 2, so the same real distance is 2 cm long. 1 cm is half as far.",
        tip: "Scale at latitude φ is the equator scale divided by sec φ. Check scale bars on web maps: they only work for the latitude where you measure.",
        view: { proj: "mercator" },
    },
];

// ---------- the true size helper ----------
export type DragShape = { rings: Pt[][]; centre: Pt; trueKm2: number };
const shapeCache = new Map<string, DragShape>();
export function dragShape(iso: string): DragShape {
    const hit = shapeCache.get(iso);
    if (hit) return hit;
    const s = worldShapes().find((x) => x.iso2 === iso);
    if (!s) throw new Error(`no shape for ${iso}`);
    const rings = s.polygons.map((p) => densifyLinear(p[0], 2));
    const trueKm2 = s.polygons.reduce((t, p) => t + ringAreaKm2(p[0]), 0);
    const out = { rings, centre: s.center, trueKm2 };
    shapeCache.set(iso, out);
    return out;
}

/** The shape's rings after sliding the centre of the country to `pos` on the globe. */
export function movedRings(iso: string, pos: Pt): Pt[][] {
    const d = dragShape(iso);
    return d.rings.map((r) => moveOnSphere(r, d.centre, pos));
}

const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * D2R) / 2));
/** The rings as they are drawn by Mercator, x continuous around the middle of the country (units of the Earth's radius). */
export function mercatorRings(rings: Pt[][], midLon: number): [number, number][][] {
    return rings.map((r) => r.map((p): [number, number] => [(((((p[0] - midLon + 180) % 360) + 360) % 360) - 180) * D2R + midLon * D2R, mercY(p[1])]));
}

/** How many times bigger (area) the country looks on a Mercator map than it really is, when its centre is at `pos`. */
export function stretch(iso: string, pos: Pt): number {
    const d = dragShape(iso);
    const drawn = mercatorRings(movedRings(iso, pos), pos[0]).reduce((t, r) => t + flatAreaKm2(r), 0);
    return drawn / d.trueKm2;
}

// ---------- answers ----------
export const startAnswer = (l: Level): Answer => (l.kind === "drag" ? dragShape(l.iso).centre : l.kind === "point" && l.input === "globe" ? [0, 0] : l.kind === "point" && l.input === "centre" ? [0, 0] : null);

export function solved(l: Level, a: Answer): boolean {
    if (a === null) return false;
    switch (l.kind) {
        case "choice":
            return typeof a === "number" && a === l.answer;
        case "number":
            return typeof a === "number" && Number.isFinite(a) && Math.abs(a - l.answer) <= l.tol;
        case "point":
            return Array.isArray(a) && haversine(a, l.target) <= l.tolKm;
        case "drag": {
            if (!Array.isArray(a)) return false;
            if (l.goal === "near") return haversine(a, l.target as Pt) <= (l.tolKm ?? 1000);
            const k = stretch(l.iso, a);
            return l.goal === "grow" ? k >= l.threshold : k <= l.threshold;
        }
    }
}

/** An answer that solves the level (used by the tests and by nothing else). */
export function solutionOf(l: Level): Answer {
    switch (l.kind) {
        case "choice":
        case "number":
            return l.answer;
        case "point":
            return l.target;
        case "drag":
            if (l.goal === "near") return l.target as Pt;
            return l.goal === "grow" ? [dragShape(l.iso).centre[0], 65] : [dragShape(l.iso).centre[0], 0];
    }
}

/** Stars: 3 for a first or second try, 2 for up to four wrong tries, 1 after that. */
export const starsFor = (wrongTries: number) => (wrongTries <= 1 ? 3 : wrongTries <= 4 ? 2 : 1);
