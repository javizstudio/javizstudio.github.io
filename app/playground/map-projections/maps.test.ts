// Checks Map Lab: the projection formulas against textbook values, round trips, Tissot's distortion numbers,
// distances against well-known city pairs, and every level: solvable, not solved at the start, wrong answers rejected.
// Run with: npm run test:maps
import { cityByName, CITIES } from "./cities";
import {
    AFRICA_MKM2, DEGREES_PER_HOUR, EARTH_RADIUS_KM, EQUATORIAL_RADIUS_KM, FLATTENING, GREENLAND_MKM2, KM_PER_DEGREE_LAT, POLAR_RADIUS_KM, destination, flatAreaKm2, greatCircle, haversine, initialBearing, kmOnGround, mercatorScaleFactor, moveOnSphere, nominalZone, ringAreaKm2, rhumbBearing, rhumbDistance, rhumbLine, solarOffsetHours, type Pt,
} from "./geodesy";
import { LEVELS, WORLDS, dragShape, movedRings, solutionOf, solved, startAnswer, starsFor, stretch, type Answer, type Level } from "./levels";
import { D2R, DEFAULT_CTX, LCC_N, PROJ, PROJECTIONS, R2D, ROBINSON_PDFE, ROBINSON_PLEN, WEB_MERCATOR_LIMIT, mollweideTheta, robinsonRow, type Ctx, type ProjId } from "./projections";
import { buildMap } from "./render";
import { distortionAt, meanDistortion, tissotCircle } from "./tissot";
import { worldShapes } from "../world-explorer/geo";

let failed = 0;
const problems = new Map<string, string>();
const fail = (where: string, msg: string) => {
    failed++;
    if (!problems.has(where)) problems.set(where, msg);
};
const eq = (name: string, got: unknown, want: unknown) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) fail(name, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
};
const near = (name: string, got: number, want: number, tol: number) => {
    if (!(Math.abs(got - want) <= tol)) fail(name, `got ${got}, want ${want} ± ${tol}`);
};
const fwd = (id: ProjId, lon: number, lat: number, ctx: Ctx = DEFAULT_CTX) => PROJ[id].fwd(lon, lat, ctx);
let checks = 0;

// ---------- projection formulas against known values ----------
{
    let p = fwd("equirect", 90, 45)!;
    near("equirectangular x", p[0], Math.PI / 2, 1e-12);
    near("equirectangular y", p[1], Math.PI / 4, 1e-12);

    // Mercator: y = ln tan(π/4 + φ/2). At 45° that is asinh(1) = 0.881374. At 60° it is ln(2 + √3) = 1.316958.
    near("Mercator y at 45°", fwd("mercator", 0, 45)![1], 0.8813735870195430, 1e-12);
    near("Mercator y at 60°", fwd("mercator", 0, 60)![1], Math.log(2 + Math.sqrt(3)), 1e-12);
    near("Mercator is odd in latitude", fwd("mercator", 0, -45)![1], -0.881373587019543, 1e-12);
    near("Mercator x is longitude", fwd("mercator", 90, 10)![0], Math.PI / 2, 1e-12);
    near("Web Mercator limit", WEB_MERCATOR_LIMIT, 85.0511287798, 1e-8);
    near("Mercator is a square at the web limit", fwd("mercator", 180, WEB_MERCATOR_LIMIT)![1], Math.PI, 1e-9);
    eq("Mercator cannot draw the pole", fwd("mercator", 0, 90), null);

    // Lambert cylindrical equal-area: y = sin φ. Gall-Peters: x = λ/√2, y = √2 sin φ.
    near("Lambert cylindrical y at 30°", fwd("lcea", 0, 30)![1], 0.5, 1e-12);
    near("Lambert cylindrical y at the pole", fwd("lcea", 0, 90)![1], 1, 1e-12);
    near("Gall-Peters x at 180°", fwd("gallpeters", 180, 0)![0], Math.PI / Math.SQRT2, 1e-12);
    near("Gall-Peters y at 90°", fwd("gallpeters", 0, 90)![1], Math.SQRT2, 1e-12);
    near("Gall-Peters y at 45°", fwd("gallpeters", 0, 45)![1], 1, 1e-12);

    // Mollweide: whole map is an ellipse 4√2 wide and 2√2 tall. Reference values solved independently by bisection.
    near("Mollweide x at (180°, 0°)", fwd("mollweide", 180, 0)![0], 2 * Math.SQRT2, 1e-12);
    near("Mollweide y at the pole", fwd("mollweide", 0, 90)![1], Math.SQRT2, 1e-9);
    near("Mollweide y at 30°", fwd("mollweide", 0, 30)![1], 0.5713037465, 1e-9);
    near("Mollweide y at 45°", fwd("mollweide", 0, 45)![1], 0.8372734722, 1e-9);
    near("Mollweide y at 60°", fwd("mollweide", 0, 60)![1], 1.0781767455, 1e-9);
    near("Mollweide x at (90°, 45°)", fwd("mollweide", 90, 45)![0], (0.725571486 * Math.PI) / 2, 1e-8);
    near("Mollweide θ at 45°", mollweideTheta(45), 0.63358997, 1e-7);
    for (const lat of [-80, -33, 0, 12, 45, 70, 89.5]) {
        const th = mollweideTheta(lat);
        near(`Mollweide θ solves 2θ + sin 2θ = π sin φ at ${lat}°`, 2 * th + Math.sin(2 * th), Math.PI * Math.sin(lat * D2R), 1e-9);
    }

    // Robinson: spot checks on the published table, and the interpolation passes through every row.
    near("Robinson x at (180°, 0°)", fwd("robinson", 180, 0)![0], 0.8487 * Math.PI, 1e-12);
    near("Robinson y at the pole", fwd("robinson", 0, 90)![1], 1.3523, 1e-12);
    near("Robinson pole is 0.5322 as long as the equator", fwd("robinson", 180, 90)![0] / fwd("robinson", 180, 0)![0], 0.5322, 1e-12);
    p = fwd("robinson", 180, 45)!;
    near("Robinson x at (180°, 45°)", p[0], 0.8487 * 0.8962 * Math.PI, 1e-12);
    near("Robinson y at 45°", p[1], 1.3523 * 0.5571, 1e-12);
    near("Robinson y at -45°", fwd("robinson", 0, -45)![1], -1.3523 * 0.5571, 1e-12);
    for (let i = 0; i <= 18; i++) {
        const r = robinsonRow(i * 5);
        near(`Robinson table row ${i * 5}° PLEN`, r.plen, ROBINSON_PLEN[i], 1e-12);
        near(`Robinson table row ${i * 5}° PDFE`, r.pdfe, ROBINSON_PDFE[i], 1e-12);
    }
    let prev = -1;
    for (let lat = 0; lat <= 90; lat += 0.5) {
        const y = robinsonRow(lat).pdfe;
        if (y < prev) fail("Robinson y never goes down", `drops at ${lat}°`);
        prev = y;
    }
    const mid = robinsonRow(47.5);
    if (!(mid.plen < ROBINSON_PLEN[9] && mid.plen > ROBINSON_PLEN[10])) fail("Robinson interpolation sits between its rows", `${mid.plen}`);

    // Winkel tripel: known corners (Snyder). Along the central meridian y = φ.
    near("Winkel tripel x at (180°, 0°)", fwd("winkel", 180, 0)![0], (2 + Math.PI) / 2, 1e-12);
    near("Winkel tripel y at the pole", fwd("winkel", 0, 90)![1], Math.PI / 2, 1e-12);
    near("Winkel tripel y on the central meridian at 45°", fwd("winkel", 0, 45)![1], Math.PI / 4, 1e-12);
    near("Winkel tripel pole line has half-width 1", fwd("winkel", 180, 90)![0], 1, 1e-12);

    // Orthographic: the view from space
    near("Orthographic edge x", fwd("ortho", 90, 0)![0], 1, 1e-12);
    near("Orthographic pole y", fwd("ortho", 0, 90)![1], 1, 1e-12);
    eq("Orthographic hides the far side", fwd("ortho", 180, 0), null);
    eq("Orthographic hides just past the rim", fwd("ortho", 91, 0), null);
    near("Orthographic centred on the pole puts 45° N at sin 45° from the middle", Math.hypot(...fwd("ortho", 10, 45, { lon0: 0, lat0: 90 })!), Math.sin(45 * D2R), 1e-12);

    // Lambert conformal conic with standard parallels 30° and 60°
    near("Lambert conic n for 30° and 60°", LCC_N, 0.7155, 1e-4);
    p = fwd("lcc", 0, 45)!;
    near("Lambert conic origin x", p[0], 0, 1e-12);
    near("Lambert conic origin y", p[1], 0, 1e-12);
}

// ---------- round trips ----------
{
    let n = 0;
    const ctxs: Ctx[] = [DEFAULT_CTX, { lon0: 20, lat0: 35 }, { lon0: -100, lat0: -50 }, { lon0: 0, lat0: 90 }];
    for (const proj of PROJECTIONS) {
        if (!proj.inv) continue;
        for (const ctx of ctxs) {
            for (let lat = -80; lat <= 80; lat += 16) {
                for (let lon = -170; lon <= 170; lon += 34) {
                    if (proj.id === "mercator" && Math.abs(lat) > 80) continue;
                    const p = proj.fwd(lon, lat, ctx);
                    if (!p) continue;
                    const q = proj.inv(p[0], p[1], ctx);
                    if (!q) {
                        fail(`${proj.name} inverse exists`, `null at ${lon},${lat}`);
                        continue;
                    }
                    n++;
                    const d = haversine([lon, lat], q);
                    if (d > 0.01) fail(`${proj.name} round trip`, `(${lon},${lat}) came back as (${q[0].toFixed(4)},${q[1].toFixed(4)}), ${d.toFixed(3)} km off`);
                }
            }
        }
    }
    if (n < 600) fail("round trips ran", `only ${n}`);
    checks += n;
    for (const id of ["robinson", "winkel"] as const) eq(`${id} has no closed-form inverse`, PROJ[id].inv, undefined);
}

// ---------- azimuthal equidistant: distances and directions from the centre are true ----------
{
    const london = cityByName("London");
    const ctx: Ctx = { lon0: london.lon, lat0: london.lat };
    const origin = fwd("azeq", london.lon, london.lat, ctx)!;
    near("azimuthal equidistant puts the centre at 0,0", Math.hypot(origin[0], origin[1]), 0, 1e-12);
    for (const c of CITIES) {
        const p = fwd("azeq", c.lon, c.lat, ctx)!;
        near(`azimuthal equidistant: map distance to ${c.name} is the real distance`, Math.hypot(p[0], p[1]) * EARTH_RADIUS_KM, haversine([london.lon, london.lat], [c.lon, c.lat]), 1e-6);
        if (c.name !== "London") {
            const bearing = (Math.atan2(p[0], p[1]) * R2D + 360) % 360;
            const want = initialBearing([london.lon, london.lat], [c.lon, c.lat]);
            const diff = Math.abs(((bearing - want + 540) % 360) - 180);
            if (diff > 1e-6) fail(`azimuthal equidistant: direction to ${c.name}`, `${bearing} vs ${want}`);
        }
    }
    // the antipode sits on the rim, at distance π
    const anti = fwd("azeq", london.lon + 175, -london.lat + 2, ctx)!;
    near("just beside the antipode the radius is nearly π", Math.hypot(anti[0], anti[1]), haversine([london.lon, london.lat], [london.lon + 175, -london.lat + 2]) / EARTH_RADIUS_KM, 1e-9);
    if (!(Math.hypot(anti[0], anti[1]) > 3.0)) fail("the far side is at the rim of the disc", `${Math.hypot(anti[0], anti[1])}`);
}

// ---------- Tissot: area and angle distortion, computed numerically ----------
{
    const sec = (lat: number) => 1 / Math.cos(lat * D2R);
    for (const lat of [0, 10, 25, 40, 55, 65, 75, 82]) {
        const lon = 20;
        const m = distortionAt(PROJ.mercator, lon, lat, DEFAULT_CTX)!;
        near(`Mercator area factor at ${lat}° is sec² φ`, m.area / sec(lat) ** 2, 1, 2e-4);
        near(`Mercator is conformal at ${lat}°`, m.angle, 0, 0.02);
        near(`Mercator north-south stretch at ${lat}°`, m.meridianScale / sec(lat), 1, 2e-4);
        near(`Mercator east-west stretch at ${lat}°`, m.parallelScale / sec(lat), 1, 2e-4);
        const e = distortionAt(PROJ.equirect, lon, lat, DEFAULT_CTX)!;
        near(`equirectangular area factor at ${lat}° is sec φ`, e.area / sec(lat), 1, 2e-4);
        near(`equirectangular angle error at ${lat}°`, e.angle, 2 * Math.asin((sec(lat) - 1) / (sec(lat) + 1)) * R2D, 0.02);
        for (const id of ["lcea", "gallpeters", "mollweide"] as const) {
            const d = distortionAt(PROJ[id], 100, lat, DEFAULT_CTX)!;
            near(`${id} keeps area at ${lat}°`, d.area, 1, 1e-3);
        }
    }
    // equal-area maps squash shapes, so angles are not kept
    if (!(distortionAt(PROJ.mollweide, 120, 60, DEFAULT_CTX)!.angle > 10)) fail("Mollweide is not conformal", "angle error too small");
    if (!(distortionAt(PROJ.gallpeters, 0, 80, DEFAULT_CTX)!.angle > 40)) fail("Gall-Peters shapes squash near the poles", "angle error too small");
    // Robinson and Winkel: neither conformal nor equal-area
    const rob = [0, 30, 60, 80].map((lat) => distortionAt(PROJ.robinson, 100, lat, DEFAULT_CTX)!);
    if (!(Math.max(...rob.map((d) => d.area)) / Math.min(...rob.map((d) => d.area)) > 1.3)) fail("Robinson changes area", "area factors too even");
    if (!(rob[2].angle > 5)) fail("Robinson distorts angles", `${rob[2].angle}`);
    // azimuthal maps from the centre
    const ctx: Ctx = { lon0: 10, lat0: 40 };
    for (const [lon, lat] of [[30, 50], [-30, 10], [60, 70], [-10, 20]] as Pt[]) {
        const c = haversine([ctx.lon0, ctx.lat0], [lon, lat]) / EARTH_RADIUS_KM;
        const az = distortionAt(PROJ.azeq, lon, lat, ctx)!;
        near("azimuthal equidistant: along the radius the scale is 1", Math.min(az.major, az.minor), 1, 2e-3);
        near("azimuthal equidistant: across it the scale is c / sin c", Math.max(az.major, az.minor), c / Math.sin(c), 2e-3);
        const st = distortionAt(PROJ.stereo, lon, lat, ctx)!;
        near("stereographic area factor is sec⁴(c/2)", st.area / (1 / Math.cos(c / 2)) ** 4, 1, 2e-3);
        near("stereographic is conformal", st.angle, 0, 0.02);
        const or = distortionAt(PROJ.ortho, lon, lat, ctx)!;
        near("orthographic: along the radius the scale is cos c", Math.min(or.major, or.minor), Math.cos(c), 2e-3);
    }
    // Lambert conic is conformal
    for (const [lon, lat] of [[0, 45], [60, 20], [-90, 60], [120, 0]] as Pt[]) near(`Lambert conic is conformal at ${lon},${lat}`, distortionAt(PROJ.lcc, lon, lat, DEFAULT_CTX)!.angle, 0, 0.02);
    near("Lambert conic scale is 1 on the standard parallel", distortionAt(PROJ.lcc, 0, 30, DEFAULT_CTX)!.parallelScale, 1, 1e-3);
    near("Lambert conic scale is 1 on the other standard parallel", distortionAt(PROJ.lcc, 0, 60, DEFAULT_CTX)!.parallelScale, 1, 1e-3);

    // The labels in the projection table agree with the numbers
    for (const proj of PROJECTIONS) {
        const ctx2: Ctx = proj.centred ? { lon0: 0, lat0: 20 } : DEFAULT_CTX;
        const ds: ReturnType<typeof distortionAt>[] = [];
        for (let lat = -60; lat <= 60; lat += 15) for (let lon = -120; lon <= 120; lon += 30) ds.push(distortionAt(proj, lon, lat, ctx2));
        const ok = ds.filter((d) => d !== null);
        if (ok.length < 20) fail(`${proj.name} has samples`, `${ok.length}`);
        const maxAngle = Math.max(...ok.map((d) => d.angle));
        const areas = ok.map((d) => d.area);
        const spread = Math.max(...areas) / Math.min(...areas);
        if (proj.conformal) near(`${proj.name} is conformal`, maxAngle, 0, 0.05);
        else if (!(maxAngle > 1)) fail(`${proj.name} is labelled not conformal`, `max angle error only ${maxAngle}`);
        if (proj.equalArea) near(`${proj.name} is equal-area`, spread, 1, 2e-3);
        else if (!(spread > 1.01)) fail(`${proj.name} is labelled not equal-area`, `area spread only ${spread}`);
        checks += 2;
    }
    if (!(meanDistortion(PROJ.winkel, DEFAULT_CTX).meanAngle < meanDistortion(PROJ.mercator, DEFAULT_CTX).meanAngle + 100)) fail("meanDistortion runs", "bad");
    // The circles drawn on the map: on the equator of an equirectangular map a 4° circle is 8° wide and 8° tall
    const c = tissotCircle(PROJ.equirect, 0, 0, 4, DEFAULT_CTX)!;
    near("Tissot circle width on the equator", (Math.max(...c.map((p) => p[0])) - Math.min(...c.map((p) => p[0]))) * R2D, 8, 0.05);
    near("Tissot circle height on the equator", (Math.max(...c.map((p) => p[1])) - Math.min(...c.map((p) => p[1]))) * R2D, 8, 0.05);
    const c60 = tissotCircle(PROJ.equirect, 0, 60, 4, DEFAULT_CTX)!;
    near("Tissot circle at 60° N is twice as wide as it is tall", (Math.max(...c60.map((p) => p[0])) - Math.min(...c60.map((p) => p[0]))) / (Math.max(...c60.map((p) => p[1])) - Math.min(...c60.map((p) => p[1]))), 2, 0.03);
    eq("a circle on the far side of the globe is not drawn", tissotCircle(PROJ.ortho, 180, 0, 4, DEFAULT_CTX), null);
}

// ---------- distances ----------
{
    const city = (n: string): Pt => [cityByName(n).lon, cityByName(n).lat];
    // Reference distances from airline and geodesy tables (great circle, rounded)
    near("London to Tokyo", haversine(city("London"), city("Tokyo")), 9559, 30);
    near("London to New York", haversine(city("London"), city("New York")), 5570, 20);
    near("New York to Los Angeles", haversine(city("New York"), city("Los Angeles")), 3936, 20);
    near("London to Paris", haversine(city("London"), city("Paris")), 344, 3);
    near("Sydney to Santiago", haversine(city("Sydney"), city("Santiago")), 11340, 60);
    near("Cairo to Cape Town", haversine(city("Cairo"), city("Cape Town")), 7240, 40);
    near("quarter of the equator", haversine([0, 0], [90, 0]), 10007.557, 0.01);
    near("pole to pole", haversine([0, 90], [0, -90]), 20015.114, 0.02);
    near("antipodes are half a circle apart", haversine([10, 20], [-170, -20]), Math.PI * EARTH_RADIUS_KM, 1e-6);
    near("one degree of latitude", haversine([0, 10], [0, 11]), KM_PER_DEGREE_LAT, 1e-6);
    near("one degree of latitude is about 111 km", KM_PER_DEGREE_LAT, 111.19, 0.01);
    near("same point is zero apart", haversine([5, 5], [5, 5]), 0, 1e-12);
    near("distance is symmetric", haversine(city("Paris"), city("Sydney")), haversine(city("Sydney"), city("Paris")), 1e-9);
    near("one degree of longitude at 60° N is half as long", haversine([0, 60], [1, 60]) / haversine([0, 0], [1, 0]), 0.5, 1e-3);

    // rhumb lines
    near("rhumb along the equator is the great circle", rhumbDistance([0, 0], [60, 0]), haversine([0, 0], [60, 0]), 1e-6);
    near("rhumb along a meridian is the great circle", rhumbDistance([30, -20], [30, 50]), haversine([30, -20], [30, 50]), 1e-6);
    near("rhumb bearing east is 90°", rhumbBearing([0, 0], [60, 0]), 90, 1e-9);
    near("rhumb bearing north is 0°", rhumbBearing([0, 0], [0, 40]), 0, 1e-9);
    near("rhumb along a parallel is the length of that parallel", rhumbDistance([0, 60], [30, 60]), EARTH_RADIUS_KM * Math.cos(60 * D2R) * 30 * D2R, 1e-6);
    const lt = rhumbDistance(city("London"), city("Tokyo"));
    near("London to Tokyo along a rhumb line", lt, 11293, 15);
    near("London to Tokyo rhumb bearing", rhumbBearing(city("London"), city("Tokyo")), 99, 0.1);
    near("London to Tokyo great-circle bearing at the start", initialBearing(city("London"), city("Tokyo")), 31.7, 0.1);
    let longer = 0;
    for (const a of CITIES) for (const b of CITIES) if (a !== b) {
        if (rhumbDistance([a.lon, a.lat], [b.lon, b.lat]) < haversine([a.lon, a.lat], [b.lon, b.lat]) - 1e-6) fail("a rhumb line is never shorter than a great circle", `${a.name} ${b.name}`);
        longer++;
    }
    checks += longer;
    // Walk the lines and add up the little steps (independent of the closed formulas)
    const walk = (pts: Pt[]) => pts.slice(1).reduce((s, p, i) => s + haversine(pts[i], p), 0);
    near("walking the great circle gives the haversine", walk(greatCircle(city("London"), city("Tokyo"), 400)), haversine(city("London"), city("Tokyo")), 0.01);
    near("walking the rhumb line gives the formula", walk(rhumbLine(city("London"), city("Tokyo"), 2000)), lt, 2);
    // on Mercator a rhumb line is straight
    const rl = rhumbLine(city("London"), city("Tokyo"), 50).map((p) => fwd("mercator", p[0], p[1])!);
    const [x0, y0] = rl[0];
    const [x1, y1] = rl[rl.length - 1];
    for (const [x, y] of rl) near("a rhumb line is straight on Mercator", ((x - x0) * (y1 - y0) - (y - y0) * (x1 - x0)) / Math.hypot(x1 - x0, y1 - y0), 0, 1e-9);
    // and the great circle is not
    const gcm = greatCircle(city("London"), city("Tokyo"), 50).map((p) => fwd("mercator", p[0], p[1])!);
    const bend = Math.max(...gcm.map(([x, y]) => Math.abs((x - x0) * (y1 - y0) - (y - y0) * (x1 - x0)) / Math.hypot(x1 - x0, y1 - y0)));
    if (!(bend > 0.1)) fail("a great circle bends on Mercator", `bend ${bend}`);
    // destination
    const dest = destination(city("London"), initialBearing(city("London"), city("Tokyo")), haversine(city("London"), city("Tokyo")));
    near("destination reaches Tokyo (lon)", dest[0], city("Tokyo")[0], 1e-6);
    near("destination reaches Tokyo (lat)", dest[1], city("Tokyo")[1], 1e-6);
    // the great circle passes closer to the pole than either end
    const top = Math.max(...greatCircle(city("London"), city("Tokyo"), 100).map((p) => p[1]));
    if (!(top > 70 && top < 72)) fail("the London to Tokyo great circle climbs to about 71° N", `${top}`);

    // moving a shape on the globe keeps its size and shape
    const pts: Pt[] = [[10, 10], [20, 15], [25, -5], [12, 0], [30, 30]];
    const moved = moveOnSphere(pts, [20, 10], [-60, 70]);
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) near(`moving keeps distance ${i}-${j}`, haversine(moved[i], moved[j]), haversine(pts[i], pts[j]), 1e-6);
    const one = moveOnSphere([[20, 10]], [20, 10], [-60, 70])[0];
    near("moving puts the centre at the target (lon)", one[0], -60, 1e-9);
    near("moving puts the centre at the target (lat)", one[1], 70, 1e-9);
    const south = moveOnSphere([[20, 12]], [20, 10], [20, 40])[0];
    near("moving along a meridian is a change of latitude only", south[1] - 40, 2, 1e-9);
    near("moving along a meridian keeps the longitude", south[0], 20, 1e-9);
    // WGS 84
    near("flattening of the Earth", (EQUATORIAL_RADIUS_KM - POLAR_RADIUS_KM) / EQUATORIAL_RADIUS_KM, FLATTENING, 1e-7);
    near("the equatorial radius is 21 km longer", EQUATORIAL_RADIUS_KM - POLAR_RADIUS_KM, 21.385, 0.001);
}

// ---------- areas and the real data ----------
{
    // a box between two parallels: exact area = R² Δλ (sin φ2 − sin φ1)
    const box: Pt[] = [[0, 10], [30, 10], [30, 40], [0, 40], [0, 10]];
    near("area of a 30° wide box between 10° and 40°", ringAreaKm2(box), EARTH_RADIUS_KM ** 2 * 30 * D2R * (Math.sin(40 * D2R) - Math.sin(10 * D2R)), 1);
    near("a band on the Mercator map has the right flat area", flatAreaKm2([[0, 0], [1, 0], [1, 1], [0, 1]], 1), 1, 1e-12);
    const shapes = worldShapes();
    const area = (iso: string) => dragShape(iso).trueKm2 / 1e6;
    near("Greenland area (2.17 million km²)", area("GL"), GREENLAND_MKM2, GREENLAND_MKM2 * 0.05);
    const africa = shapes.filter((s) => s.continent === "AF").reduce((t, s) => t + s.polygons.reduce((u, p) => u + ringAreaKm2(p[0]), 0), 0) / 1e6;
    near("Africa area (30.37 million km²)", africa, AFRICA_MKM2, AFRICA_MKM2 * 0.05);
    near("Africa is about 14 times Greenland", africa / area("GL"), AFRICA_MKM2 / GREENLAND_MKM2, 1.5);
    near("Australia area (7.69 million km²)", area("AU"), 7.69, 0.4);
    near("Dem. Rep. Congo area (2.345 million km²)", area("CD"), 2.345, 0.15);
    // how big it looks on each map: Mercator makes Greenland look huge, an equal-area map does not
    const drawn = (id: ProjId, iso: string) => {
        const s = shapes.find((x) => x.iso2 === iso)!;
        return s.polygons.reduce((t, p) => t + flatAreaKm2(buildPts(id, p[0])), 0);
    };
    const buildPts = (id: ProjId, ring: Pt[]) => ring.map((p) => fwd(id, p[0], p[1])!);
    const africaDrawn = (id: ProjId) => shapes.filter((s) => s.continent === "AF").reduce((t, s) => t + s.polygons.reduce((u, p) => u + flatAreaKm2(buildPts(id, p[0])), 0), 0);
    const mercRatio = drawn("mercator", "GL") / africaDrawn("mercator");
    const gpRatio = drawn("gallpeters", "GL") / africaDrawn("gallpeters");
    if (!(mercRatio > 0.8 && mercRatio < 1.4)) fail("Greenland looks about as big as Africa on Mercator", `${mercRatio}`);
    near("Greenland looks 1/14 of Africa on Gall-Peters", gpRatio, GREENLAND_MKM2 / AFRICA_MKM2, 0.01);
    if (!(mercRatio > 4 * gpRatio)) fail("Mercator inflates Greenland at least 4 times against Africa", `${mercRatio} vs ${gpRatio}`);
    near("Greenland on the equal-area map is its true area", drawn("lcea", "GL") / 1e6, area("GL"), area("GL") * 0.03);
}

// ---------- time and scale ----------
{
    eq("degrees per hour", DEGREES_PER_HOUR, 15);
    near("105° E is 7 hours ahead by the Sun", solarOffsetHours(105), 7, 1e-12);
    near("75° W is 5 hours behind", solarOffsetHours(-75), -5, 1e-12);
    eq("Tokyo's nominal zone is UTC+9", nominalZone(139.65), 9);
    eq("New York's nominal zone is UTC-5", nominalZone(-74.0), -5);
    eq("London's nominal zone is UTC+0", nominalZone(-0.13), 0);
    eq("Sydney's nominal zone is UTC+10", nominalZone(151.21), 10);
    eq("180° is the zone of the date line", Math.abs(nominalZone(180)), 12);
    eq("a full turn takes 24 hours", 360 / DEGREES_PER_HOUR, 24);
    near("3 cm at 1:20,000,000 is 600 km", kmOnGround(3, 20_000_000), 600, 1e-9);
    near("1 cm at 1:50,000 is 0.5 km", kmOnGround(1, 50_000), 0.5, 1e-12);
    near("Mercator scale at 60° is 2", mercatorScaleFactor(60), 2, 1e-12);
    near("Mercator scale at the equator is 1", mercatorScaleFactor(0), 1, 1e-12);
}

// ---------- drawing the maps ----------
{
    const nums = (d: string) => d.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
    for (const proj of PROJECTIONS) {
        const ctxs: Ctx[] = proj.centred ? [{ lon0: 0, lat0: 0 }, { lon0: 100, lat0: -30 }, { lon0: 0, lat0: 90 }, { lon0: 0, lat0: -90 }, { lon0: -75, lat0: 40 }] : [DEFAULT_CTX];
        for (const ctx of ctxs) {
            const m = buildMap(proj.id, ctx, { tissot: true });
            const where = `${proj.name} drawn at ${ctx.lon0},${ctx.lat0}`;
            if (m.land.length < 1000) fail(`${where} has land`, `${m.land.length} characters`);
            if (/NaN|Infinity/.test(m.land + m.graticule + m.outline + m.tissot.join(""))) fail(`${where} has no NaN`, "found NaN");
            if (m.tissot.length < 8) fail(`${where} shows Tissot circles`, `${m.tissot.length}`);
            const [vx, vy, vw, vh] = m.viewBox.split(" ").map(Number);
            const n = nums(m.land);
            let outside = 0;
            for (let i = 0; i + 1 < n.length; i += 2) if (n[i] < vx - 1 || n[i] > vx + vw + 1 || n[i + 1] < vy - 1 || n[i + 1] > vy + vh + 1) outside++;
            if (outside > 0) fail(`${where} stays inside its box`, `${outside} points outside`);
            const p = m.project(0, 0);
            if (!proj.centred && !p) fail(`${where} projects 0,0`, "null");
            checks += 4;
        }
    }
    const g = buildMap("ortho", { lon0: 0, lat0: 0 });
    eq("the far side of the globe is hidden", g.project(180, 0), null);
    if (!g.project(10, 10)) fail("the near side of the globe is drawn", "null");
    const pole = buildMap("azeq", { lon0: 0, lat0: 90 });
    if (!pole.land.startsWith(pole.outline.slice(0, 40))) fail("Antarctica around a north-polar map is drawn outside a ring", "no rim circle");
    const flat = buildMap("equirect");
    const back = flat.unproject(...(flat.project(35, 48) as [number, number]));
    near("unproject undoes project (lon)", back![0], 35, 1e-6);
    near("unproject undoes project (lat)", back![1], 48, 1e-6);
    // the view box of the web Mercator map is a square
    const wm = buildMap("mercator").viewBox.split(" ").map(Number);
    near("the Mercator map is square at the web limit", wm[2], wm[3], 0.5);
}

// ---------- the levels ----------
const wrongAnswers = (l: Level): Answer[] => {
    switch (l.kind) {
        case "choice":
            return ([0, 1, 2] as const).filter((i) => i !== l.answer);
        case "number":
            return [l.answer + l.tol * 2 + 1, l.answer - l.tol * 2 - 1, l.answer * 2 + 1, l.answer / 2 - 1, 0, -l.answer - 3, Number.NaN].filter((a) => !(Math.abs(a - l.answer) <= l.tol));
        case "point":
            return [[(l.target[0] + 180 > 180 ? l.target[0] - 180 : l.target[0] + 180), -l.target[1]] as Pt, [l.target[0] + 30, l.target[1]] as Pt, [0, 0] as Pt].filter((p) => haversine(p, l.target) > l.tolKm);
        case "drag":
            if (l.goal === "near") return [[-40, 70] as Pt, [100, -30] as Pt];
            return l.goal === "grow" ? [[dragShape(l.iso).centre[0], 5] as Pt, [dragShape(l.iso).centre[0], 25] as Pt] : [[dragShape(l.iso).centre[0], 74] as Pt, [dragShape(l.iso).centre[0], 50] as Pt];
    }
};
{
    const ids = new Set<string>();
    let wrong = 0;
    for (const l of LEVELS) {
        if (ids.has(l.id)) fail("level ids are unique", l.id);
        ids.add(l.id);
        if (!/^[a-z0-9-]+$/.test(l.id)) fail(`${l.id} id looks right`, l.id);
        if (l.world < 0 || l.world >= WORLDS.length) fail(`${l.id} has a world`, `${l.world}`);
        for (const [k, v] of [["title", l.title], ["story", l.story], ["hint", l.hint], ["tip", l.tip], ["question", l.question]] as const) {
            if (typeof v !== "string" || v.length < 8) fail(`${l.id} has a ${k}`, "missing");
            if (/—/.test(v)) fail(`${l.id} ${k} has no em dash`, v);
        }
        if (!PROJ[l.view.proj]) fail(`${l.id} uses a real projection`, l.view.proj);
        if (l.view.route) for (const c of l.view.route) if (!CITIES.some((x) => x.name === c)) fail(`${l.id} route city`, c);
        // solvable, and not solved at the start
        const sol = solutionOf(l);
        if (!solved(l, sol)) fail(`${l.id} is solvable`, `solution ${JSON.stringify(sol)} is rejected`);
        if (solved(l, startAnswer(l))) fail(`${l.id} is not solved at the start`, `start ${JSON.stringify(startAnswer(l))} counts as solved`);
        if (solved(l, null)) fail(`${l.id} is not solved by nothing`, "null accepted");
        // wrong answers
        const wr = wrongAnswers(l);
        if (wr.length < 2) fail(`${l.id} has wrong answers to test`, `${wr.length}`);
        for (const w of wr) {
            wrong++;
            if (solved(l, w)) fail(`${l.id} rejects a wrong answer`, JSON.stringify(w));
        }
        if (l.kind === "choice") {
            if (new Set(l.options).size !== 3) fail(`${l.id} has 3 different options`, l.options.join(" | "));
            if (![0, 1, 2].includes(l.answer)) fail(`${l.id} has a valid answer`, `${l.answer}`);
            if (l.options.some((o) => o.length < 2)) fail(`${l.id} options are text`, "short");
        }
        if (l.kind === "number") {
            if (!Number.isFinite(l.answer) || !(l.tol > 0) || !(l.tol < Math.abs(l.answer))) fail(`${l.id} has a sane tolerance`, `${l.answer} ± ${l.tol}`);
        }
        if (l.kind === "point") {
            if (Math.abs(l.target[1]) > 90 || Math.abs(l.target[0]) > 180) fail(`${l.id} target on Earth`, JSON.stringify(l.target));
            if (l.input === "centre" && !PROJ[l.view.proj].centred) fail(`${l.id} uses a map that can be centred`, l.view.proj);
            if (l.input === "globe" && l.view.proj !== "ortho") fail(`${l.id} uses the globe`, l.view.proj);
        }
        if (l.kind === "drag") {
            if (l.view.proj !== "mercator") fail(`${l.id} drags on Mercator`, l.view.proj);
            if (l.goal !== "near" && !(l.threshold > 0)) fail(`${l.id} has a threshold`, `${l.threshold}`);
        }
        checks += 8;
    }
    if (LEVELS.length < 30) fail("about 32 levels", `${LEVELS.length}`);
    for (let w = 0; w < WORLDS.length; w++) if (!LEVELS.some((l) => l.world === w)) fail(`world ${w} has levels`, "empty");
    for (let i = 1; i < LEVELS.length; i++) if (LEVELS[i].world < LEVELS[i - 1].world) fail("levels are in world order", LEVELS[i].id);
    const kinds = new Set(LEVELS.map((l) => l.kind));
    eq("all four kinds of level are used", [...kinds].sort(), ["choice", "drag", "number", "point"]);
    // the specific numbers in the levels, against independent figures
    const num = (id: string) => (LEVELS.find((l) => l.id === id) as Extract<Level, { kind: "number" }>).answer;
    near("level answer: London to Tokyo", num("gc-london-tokyo"), 9559, 30);
    near("level answer: Mercator area factor at 60°", num("area-sec2"), mercatorScaleFactor(60) ** 2, 1e-9);
    near("level answer: one degree of latitude", num("km-per-degree"), KM_PER_DEGREE_LAT, 1);
    near("level answer: scale", num("scale-calc"), 600, 1e-9);
    near("level answer: time zone", num("time-105"), 105 / 15, 1e-9);
    near("level answer: scale at 60°", num("scale-60"), 1000 / mercatorScaleFactor(60), 1e-9);
    // the right option of every multiple-choice level, written down separately from the level file
    const TRUTH: Record<string, string> = {
        "lat-equator": "0°",
        "earth-shape": "21 km longer",
        egregium: "must stretch",
        "tissot-equirect": "stretched sideways",
        "tissot-mercator": "much bigger",
        "tissot-mollweide": "area",
        "greenland-africa": "14",
        "equal-area-view": "Gall",
        "mercator-pole": "infinite",
        conformal: "Mercator",
        "equal-area": "Mollweide",
        compromise: "Winkel",
        stereographic: "Conformal",
        "lambert-conic": "Lambert conformal conic",
        "rhumb-mercator": "Mercator",
        "web-mercator": "85",
        "polar-map": "South Pole",
        "why-curved": "great circle",
        "gc-sphere": "great-circle",
        "time-real": "Governments",
    };
    for (const l of LEVELS) {
        if (l.kind !== "choice") continue;
        const want = TRUTH[l.id];
        if (!want) fail(`${l.id} has a checked truth`, "missing from TRUTH");
        else if (!l.options[l.answer].includes(want)) fail(`${l.id} marks the right option`, `marks "${l.options[l.answer]}", expected one with "${want}"`);
        checks++;
    }
    for (const id of Object.keys(TRUTH)) if (!LEVELS.some((l) => l.id === id)) fail("TRUTH matches a level", id);
    const target = (id: string) => (LEVELS.find((l) => l.id === id) as Extract<Level, { kind: "point" }>).target;
    eq("target: zero and zero", target("find-gulf"), [0, 0]);
    eq("target: Sydney is 34° S, 151° E", target("find-sydney"), [151, -34]);
    near("target: Japan is near Tokyo", haversine(target("turn-globe"), [139.65, 35.68]), 0, 400);
    eq("target: the North Pole", target("centre-pole"), [0, 90]);
    near("level answer: Web Mercator limit", WEB_MERCATOR_LIMIT, 85.05, 0.01);
    near("level answer: rhumb London to Tokyo", num("rhumb-london-tokyo"), rhumbDistance([-0.13, 51.51], [139.65, 35.68]), 1);
    // a typed answer just outside the tolerance is rejected, just inside is accepted
    const gc = LEVELS.find((l) => l.id === "gc-london-tokyo") as Extract<Level, { kind: "number" }>;
    eq("151 km off is rejected", solved(gc, gc.answer + 151), false);
    eq("149 km off is accepted", solved(gc, gc.answer - 149), true);
    // the 'true size' levels, with numbers
    const s = (iso: string, lat: number) => stretch(iso, [dragShape(iso).centre[0], lat]);
    const cdLat = dragShape("CD").centre[1];
    near("Congo looks its real size where it lives", stretch("CD", dragShape("CD").centre), 1, 0.1);
    let last = 0;
    for (const lat of [0, 20, 40, 60, 75]) {
        const k = s("CD", lat);
        if (!(k > last)) fail("the Congo looks bigger the further north it goes", `${lat}°: ${k}`);
        last = k;
    }
    near("Mercator stretch of the Congo at 60° N is about 4", s("CD", 60), 4, 0.8);
    near("Mercator stretch of the Congo at 0°", s("CD", 0), 1, 0.1);
    if (!(stretch("GL", dragShape("GL").centre) > 8)) fail("Greenland looks very stretched at home", `${stretch("GL", dragShape("GL").centre)}`);
    if (!(s("GL", 0) < 1.3)) fail("Greenland is true-sized on the equator", `${s("GL", 0)}`);
    if (!(cdLat < 0)) fail("the Congo's centre is south of the equator", `${cdLat}`);
    // sliding keeps the true area
    const moved = movedRings("GL", [20, 2]);
    near("the moved Greenland is the same size", moved.reduce((t, r) => t + ringAreaKm2(r), 0) / dragShape("GL").trueKm2, 1, 0.03);
    eq("stars: perfect run", starsFor(0), 3);
    eq("stars: one slip", starsFor(1), 3);
    eq("stars: a few slips", starsFor(3), 2);
    eq("stars: many slips", starsFor(9), 1);
    eq("every level worlds count", WORLDS.length, 7);
    (globalThis as { __wrong?: number }).__wrong = wrong;
}

if (failed) {
    for (const [where, msg] of problems) console.log(`✗ ${where}: ${msg}`);
    console.log(`${failed} problem(s)`);
    process.exit(1);
}
const wrongCount = (globalThis as { __wrong?: number }).__wrong ?? 0;
console.log(`all good: ${PROJECTIONS.length} projections checked against textbook values and round trips, Tissot area and angle factors match theory (Mercator sec²φ, equal-area maps 1), ${LEVELS.length} levels in ${WORLDS.length} worlds are solvable, none solved at the start, ${wrongCount} wrong answers rejected (${checks} extra checks)`);
