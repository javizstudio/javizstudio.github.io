// Chapters about electricity, magnets and light: microwave oven, electric motor, loudspeaker and microphone,
// camera, solar panel, and the light bulb versus the LED.
// Checked against: see content-notes.ts (the microwave facts are from HyperPhysics, the rest is textbook knowledge).
import type { Chapter } from "./types";

const MW_SETUP = `
function ovenParts() {
  return [
    ["cavity", R(0, -0.3, 11, 5.6, INK, 0.06)],
    ["mag", R(-4.9, 1.9, 1.4, 0.8, PINK, 0.5)],
    ["t_mag", T("magnetron", -4.9, 3.0, 22)]
  ]
}
function molecule(id, x, y, angleAt, s) {
  const pos = (t) => {
    const a = angleAt(t)
    const h = (sign) => [x + 0.9 * s * Math.cos(a + sign * 0.91), y + 0.9 * s * Math.sin(a + sign * 0.91)]
    return { o: [x, y], h1: h(1), h2: h(-1) }
  }
  return [
    always(id + "_o", (st, t) => dot({ at: pos(t).o, radius: 0.5 * s, color: HOT })),
    always(id + "_h1", (st, t) => dot({ at: pos(t).h1, radius: 0.3 * s, color: INK })),
    always(id + "_h2", (st, t) => dot({ at: pos(t).h2, radius: 0.3 * s, color: INK }))
  ]
}
`;

export const microwave: Chapter = {
    id: "microwave",
    icon: "🍲",
    title: "Microwave oven",
    blurb: "Radio waves shake the water in your food, and that makes it hot.",
    edge: "oklch(0.78 0.14 50)",
    setup: MW_SETUP,
    steps: [
        {
            caption: "A part called the magnetron makes microwaves, radio waves with about 2.45 billion wiggles per second. They bounce around inside the metal box and go into the food.",
            sound: "hum",
            shows: ["cavity", "mag", "wave0", "food"],
            code: `S(
  ...addAll(ovenParts()),
  add("food", R(2.5, -1.9, 2.4, 1.4, WARM, 0.5)),
  add("t_food", T("food", 2.5, -1.9, 22)),
  ...[0, 1, 2, 3].map((k) => always("wave" + k, (s, t) => ARC(-4.9, 1.6, 0.4 + ((t * 1.4 + k * 1.5) % 4.5), -1.3, -0.2, GOLD))),
  wait(5)
)`,
        },
        {
            caption: "A water molecule is a little bit plus on one side and a little bit minus on the other. The wave's electric field flips back and forth, so the molecule is twisted back and forth, billions of times a second.",
            sound: "buzz",
            shows: ["water_o", "water_h1", "field", "t_field"],
            code: `S(
  ...molecule("water", 1, 0, (t) => 1.4 * Math.sin(2 * Math.PI * 0.6 * t) + 1.57, 1.4),
  always("field", (s, t) => (Math.sin(2 * Math.PI * 0.6 * t) >= 0 ? A(-4, -1, -4, 1.2, GOLD) : A(-4, 1.2, -4, -1, GOLD))),
  add("t_field", T("the electric field flips", -4, -1.8, 22, GOLD)),
  add("t_ox", T("oxygen side: a little minus", 1, -2.2, 20, HOT)),
  add("t_h", T("hydrogen sides: a little plus", 1, 2.3, 20)),
  wait(5)
)`,
        },
        {
            caption: "Billions of molecules twist and bump into their neighbours, and all that jiggling is heat. The food gets hot where there is water, fat or sugar.",
            sound: "sizzle",
            shows: ["mol_0_0", "mol_4_2", "t_jig"],
            code: `S(
  ...Array.from({ length: 15 }, (_, n) => {
    const i = n % 5
    const j = Math.floor(n / 5)
    return always("mol_" + i + "_" + j, (s, t) => {
      const amp = 0.05 + 0.04 * t
      return circle({ radius: 0.4, at: [-3.2 + i * 1.6 + amp * Math.sin(t * 17 + n), -1.6 + j * 1.6 + amp * Math.cos(t * 13 + n * 2)], color: mix(COLD, HOT, t / 5), fill: mix(COLD, HOT, t / 5), fillOpacity: 0.5 })
    })
  }),
  add("t_jig", T("more jiggling = hotter", 0, 3.3, 26, GOLD)),
  wait(5)
)`,
        },
        {
            caption: "A cup of water heats up, but a dry plate hardly does because it has almost no water to shake. Metal reflects microwaves, so never put foil or a fork inside.",
            sound: "sizzle",
            shows: ["cup", "plate", "t_cup", "t_plate"],
            code: `S(
  ...addAll(ovenParts()),
  always("cup", (s, t) => R(-2.5, -1.4, 1.6, 1.8, mix(COLD, HOT, t / 5), 0.6)),
  add("t_cup", T("cup of water: heats", -2.5, -2.8, 22)),
  add("plate", R(3, -2.0, 2.8, 0.3, GREY, 0.6)),
  add("t_plate", T("dry plate: stays cool", 3, -2.8, 22)),
  add("t_metal", T("metal reflects the waves: no foil", 0, 1.3, 22, HOT)),
  wait(5)
)`,
        },
    ],
    checks: [
        { kind: "order", prompt: "Put the microwave story in order.", items: ["The magnetron makes microwaves", "The waves bounce around the metal box and enter the food", "The electric field twists the water molecules back and forth", "The twisting molecules bump around and the food gets hot"] },
    ],
    quiz: [
        {
            question: "What do microwaves mainly make move?",
            options: ["Water molecules", "Metal pots", "The plate"],
            answer: 0,
            why: "Water, and also fats and sugar, have charges that the wave's field can twist.",
        },
        {
            question: "Why should you not put a fork in a microwave oven?",
            options: ["It gets too hot to hold", "Metal reflects microwaves and can make sparks", "It changes the taste"],
            answer: 1,
            why: "Metal reflects the waves, and sharp metal edges can make sparks.",
        },
        {
            question: "Why does a dry ceramic plate stay fairly cool?",
            options: ["It has almost no water", "Microwaves cannot go through plates", "Ceramic cancels the waves"],
            answer: 0,
            why: "There are few water molecules in it to twist, so almost no heat is made inside it.",
        },
    ],
};

const MOTOR_SETUP = `
function magnets() {
  return [
    ["magN", R(-4.6, 0, 1.6, 3.8, HOT, 0.5)],
    ["t_N", T("N", -4.6, 0, 40)],
    ["magS", R(4.6, 0, 1.6, 3.8, COLD, 0.5)],
    ["t_S", T("S", 4.6, 0, 40)]
  ]
}
function fieldLines() {
  return [-1.2, 0, 1.2].map((y, i) => ["field" + i, A(-3.6, y, 3.6, y, GREY)])
}
function coilEnds(a) {
  const e = [1.5 * Math.cos(a), 1.5 * Math.sin(a)]
  return e[0] >= 0 ? [e, [-e[0], -e[1]]] : [[-e[0], -e[1]], e]
}
`;

export const motor: Chapter = {
    id: "motor",
    icon: "⚙️",
    title: "Electric motor",
    blurb: "A coil with current feels a push from a magnet. A commutator keeps it turning.",
    edge: "oklch(0.76 0.14 25)",
    setup: MOTOR_SETUP,
    steps: [
        {
            caption: "A wire with electric current inside a magnetic field gets pushed sideways. Here the current comes toward you, the magnet's field goes left to right, and the push is upward.",
            sound: "hum",
            shows: ["magN", "magS", "wire", "push"],
            code: `S(
  ...addAll(magnets()),
  ...addAll(fieldLines()),
  add("wire", C(0, 0, 0.35, GOLD, 0.7)),
  add("t_wire", T("wire: current comes toward you", 0, -0.9, 22, GOLD)),
  play(create("push", A(0, 0.5, 0, 2.5, GREEN))),
  add("t_push", T("push", 0.9, 2.0, 24, GREEN)),
  wait(3)
)`,
        },
        {
            caption: "Bend the wire into a loop. The current goes toward you on one side and away on the other, so one side is pushed up, the other down, and the loop turns.",
            sound: "hum",
            shows: ["magN", "coil", "up", "down"],
            code: `S(
  ...addAll(magnets()),
  always("coil", (s, t) => {
    const a = Math.min(t * 0.7, Math.PI / 2)
    return line([-1.5 * Math.cos(a), -1.5 * Math.sin(a)], [1.5 * Math.cos(a), 1.5 * Math.sin(a)], { color: GOLD })
  }),
  always("up", (s, t) => {
    const a = Math.min(t * 0.7, Math.PI / 2)
    const e = coilEnds(a)[0]
    return A(e[0], e[1], e[0], e[1] + 1.1, GREEN)
  }),
  always("down", (s, t) => {
    const a = Math.min(t * 0.7, Math.PI / 2)
    const e = coilEnds(a)[1]
    return A(e[0], e[1], e[0], e[1] - 1.1, GREEN)
  }),
  ...addAll(fieldLines()),
  add("t_stuck", T("upright: both pushes now point along the loop. No more turning!", 0, -3.3, 22, HOT)),
  wait(3)
)`,
        },
        {
            caption: "The commutator, a split ring on the axle, flips the current in the loop every half turn. So the right side is always pushed up and the left side down, and the loop keeps turning.",
            sound: "buzz",
            shows: ["ring_a", "ring_b", "brushL", "brushR", "coil"],
            code: `S(
  ...addAll(magnets()),
  ...addAll(fieldLines()),
  always("coil", (s, t) => line([-1.5 * Math.cos(t * 1.6), -1.5 * Math.sin(t * 1.6)], [1.5 * Math.cos(t * 1.6), 1.5 * Math.sin(t * 1.6)], { color: GOLD })),
  always("ring_a", (s, t) => ARC(0, 0, 0.55, t * 1.6 - 1.4, t * 1.6 + 1.4, HOT)),
  always("ring_b", (s, t) => ARC(0, 0, 0.55, t * 1.6 + 1.75, t * 1.6 + 4.55, COLD)),
  add("brushL", R(-0.85, 0, 0.5, 0.25, GREY, 0.8)),
  add("brushR", R(0.85, 0, 0.5, 0.25, GREY, 0.8)),
  add("t_brush", T("brushes", 0, -2.2, 20)),
  add("t_comm", T("commutator (split ring)", 0, 2.4, 20)),
  always("up", (s, t) => {
    const e = coilEnds(t * 1.6)[0]
    return A(e[0], e[1], e[0], e[1] + 1.0, GREEN)
  }),
  always("down", (s, t) => {
    const e = coilEnds(t * 1.6)[1]
    return A(e[0], e[1], e[0], e[1] - 1.0, GREEN)
  }),
  wait(6)
)`,
        },
    ],
    checks: [
        { kind: "label", prompt: "Tap the part that flips the current every half turn.", answer: "commutator", why: "The commutator is a split ring. Its two halves touch the brushes in turn, which flips the current.", diagram: { parts: [
            { id: "magnet", name: "magnet", icon: "🧲", x: 20, y: 70, w: 100, h: 80 },
            { id: "coil", name: "coil of wire", icon: "🌀", x: 150, y: 10, w: 100, h: 60 },
            { id: "commutator", name: "split ring", icon: "⭕", x: 150, y: 140, w: 100, h: 70 },
            { id: "battery", name: "battery", icon: "🔋", x: 280, y: 70, w: 100, h: 80 },
        ] } },
    ],
    quiz: [
        {
            question: "What pushes the wire in an electric motor?",
            options: ["A magnetic field acting on the current", "Gravity", "Heat"],
            answer: 0,
            why: "A current in a magnetic field feels a force at right angles to both.",
        },
        {
            question: "What would happen without a commutator?",
            options: ["The motor would spin faster", "The loop would turn half way and get stuck", "Nothing changes"],
            answer: 1,
            why: "Without the flip, the push would point the wrong way once the loop passes upright.",
        },
        {
            question: "What can you do to make the push stronger?",
            options: ["Use a weaker magnet", "Use a longer wire", "Use more current or a stronger magnet"],
            answer: 2,
            why: "The force grows with the current, the field strength and the length of wire in the field.",
        },
    ],
};

const SPK_SETUP = `
function speaker(off) {
  return [
    ["magnet", R(2.6, 0, 2.2, 3.2, GREY, 0.5)],
    ["t_magnet", T("magnet", 2.6, -2.1, 22)],
    ["cone", P([[0.9 + off, -0.8], [-2.4 + off, -2], [-2.4 + off, 2], [0.9 + off, 0.8]], COLD, 0.2)],
    ["coil", Z(0.9 + off, 0.8, 0.5, 1.6, 6, GOLD)]
  ]
}
const SPK_OFF = (t) => 0.35 * Math.sin(2 * Math.PI * 1.2 * t)
`;

export const speaker: Chapter = {
    id: "speaker",
    icon: "🔊",
    title: "Loudspeaker and microphone",
    blurb: "A coil and a magnet. Current makes it move. Movement makes current.",
    edge: "oklch(0.78 0.12 330)",
    setup: SPK_SETUP,
    steps: [
        {
            caption: "A loudspeaker has a paper cone with a coil of wire on its neck, next to a magnet. The music arrives as an electric signal that goes through the coil.",
            sound: "hum",
            shows: ["magnet", "cone", "coil", "signal"],
            code: `S(
  ...addAll(speaker(0)),
  add("t_cone", T("cone", -1.2, -2.5, 22)),
  add("t_coil", T("voice coil", 2.7, 2.4, 22, GOLD)),
  play(create("signal", W(-6, 0, 3.0, 0.4, 3, GOLD))),
  add("t_signal", T("electric signal", -3, 3.7, 22, GOLD)),
  wait(2)
)`,
        },
        {
            caption: "The coil with current is an electromagnet. It is pulled toward the magnet when the current goes one way and pushed away when it goes the other way, and the cone pushes the air.",
            sound: "buzz",
            shows: ["magnet", "cone", "coil", "air0"],
            code: `S(
  always("magnet", (s, t) => R(2.6, 0, 2.2, 3.2, GREY, 0.5)),
  always("cone", (s, t) => P([[0.9 + SPK_OFF(t), -0.8], [-2.4 + SPK_OFF(t), -2], [-2.4 + SPK_OFF(t), 2], [0.9 + SPK_OFF(t), 0.8]], COLD, 0.2)),
  always("coil", (s, t) => Z(0.9 + SPK_OFF(t), 0.8, 0.5, 1.6, 6, GOLD)),
  ...[0, 1, 2, 3].map((k) => always("air" + k, (s, t) => ARC(-2.6, 0, 0.4 + ((t * 1.4 + k * 1.2) % 4.8), 2.55, 3.73, GOLD))),
  wait(5)
)`,
        },
        {
            caption: "A bigger signal moves the cone farther, so the sound is louder. A faster wiggle makes a higher pitch.",
            sound: "tick",
            shows: ["low", "high", "t_low", "t_high"],
            code: `S(
  add("t_head", T("same loudness, different pitch", 0, 3.4, 24, GOLD)),
  add("low", W(-6, 6, 1.4, 0.9, 2, COLD)),
  add("t_low", T("low note: slow wiggle", 0, 2.7, 22, COLD)),
  add("high", W(-6, 6, -1.4, 0.9, 7, GREEN)),
  add("t_high", T("high note: fast wiggle", 0, -0.2, 22, GREEN)),
  play(create("low")),
  play(create("high")),
  wait(2)
)`,
        },
        {
            caption: "A microphone does it backwards. Sound moves a coil in a magnet's field, and a moving coil in a magnetic field makes a current.",
            sound: "tick",
            shows: ["magnet", "coil", "cone", "signal", "in0"],
            code: `S(
  always("magnet", (s, t) => R(2.6, 0, 2.2, 3.2, GREY, 0.5)),
  always("cone", (s, t) => P([[0.9 + SPK_OFF(t), -0.8], [-2.4 + SPK_OFF(t), -2], [-2.4 + SPK_OFF(t), 2], [0.9 + SPK_OFF(t), 0.8]], COLD, 0.2)),
  always("coil", (s, t) => Z(0.9 + SPK_OFF(t), 0.8, 0.5, 1.6, 6, GOLD)),
  ...[0, 1, 2, 3].map((k) => always("in" + k, (s, t) => ARC(-2.6, 0, 4.4 - ((t * 1.4 + k * 1.2) % 4.8), 2.55, 3.73, GOLD))),
  always("signal", (s, t) => path(sinePts(-6, 0, 3.0, 0.4, 3, 60).map((p, i) => [p[0], 3.0 + 0.4 * Math.sin(2 * Math.PI * (3 * (i / 60) - 1.2 * t))]), { color: GOLD })),
  add("t_signal", T("electric signal out", -3, 3.7, 22, GOLD)),
  wait(5)
)`,
        },
    ],
    checks: [
        { kind: "label", prompt: "Tap the part that carries the current and moves when the signal changes.", answer: "coil", why: "The voice coil is stuck to the cone. The current makes it move in the magnet's field.", diagram: { parts: [
            { id: "magnet", name: "magnet", icon: "🧲", x: 280, y: 70, w: 100, h: 80 },
            { id: "coil", name: "voice coil", icon: "🌀", x: 150, y: 70, w: 100, h: 80 },
            { id: "cone", name: "cone", icon: "📢", x: 20, y: 70, w: 100, h: 80 },
            { id: "case", name: "speaker box", icon: "📦", x: 150, y: 170, w: 100, h: 40 },
        ] } },
    ],
    quiz: [
        {
            question: "What moves the air in a loudspeaker?",
            options: ["A fan", "The cone, moved by a coil in a magnetic field", "A hot wire"],
            answer: 1,
            why: "The coil and the cone move together and push the air back and forth.",
        },
        {
            question: "How does a microphone make a signal?",
            options: ["Sound moves a coil in a magnetic field, which makes a current", "It records light", "It heats up"],
            answer: 0,
            why: "A moving coil in a magnetic field makes a current. This is electromagnetic induction.",
        },
        {
            question: "What gives a higher pitch?",
            options: ["A bigger cone", "A louder signal", "A faster wiggle of the signal"],
            answer: 2,
            why: "Pitch depends on how many wiggles per second. The number of wiggles is called the frequency.",
        },
    ],
};

const CAM_SETUP = `
function camBase() {
  return [
    ["lens", ellipse({ width: 0.45, height: 3.6, at: [0, 0], color: COLD, fill: COLD, fillOpacity: 0.3 })],
    ["object", A(-5, 0, -5, 1.5, GREEN)],
    ["t_object", T("object", -5, -0.6, 22)],
    ["sensor", L(3.33, -1.8, 3.33, 1.8, INK)],
    ["t_sensor", T("sensor", 4.4, 1.9, 22)],
    ["t_lens", T("lens", 0, 2.2, 22)]
  ]
}
function bayer() {
  const items = []
  for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) {
    const c = j % 2 === 0 ? (i % 2 === 0 ? HOT : GREEN) : (i % 2 === 0 ? GREEN : COLD)
    items.push(["px_" + i + "_" + j, R(-2.8 + i * 0.8, 1.2 - j * 0.8, 0.7, 0.7, c, 0.7)])
  }
  return items
}
`;

export const camera: Chapter = {
    id: "camera",
    icon: "📷",
    title: "Camera",
    blurb: "A lens draws a tiny picture of the world. A sensor counts the light.",
    edge: "oklch(0.78 0.1 250)",
    setup: CAM_SETUP,
    steps: [
        {
            caption: "A lens bends the light from every point of the scene so that it meets again on the sensor. This draws a small picture of the scene, and the picture is upside down.",
            sound: "click",
            shows: ["lens", "object", "image", "sensor", "ray1"],
            code: `S(
  ...addAll(camBase()),
  add("ray1", path([[-5, 1.5], [0, 1.5], [3.33, -1.0]], { color: GOLD })),
  add("ray2", path([[-5, 1.5], [3.33, -1.0]], { color: GOLD })),
  play(create("ray1"), create("ray2")),
  play(create("image", A(3.33, 0, 3.33, -1.0, PINK))),
  add("t_image", T("image: smaller, upside down", 3.5, -2.2, 22, PINK)),
  wait(2)
)`,
        },
        {
            caption: "The aperture is an opening that can get bigger or smaller. A big opening lets in more light, and a small one lets in less but keeps more of the picture sharp.",
            sound: "tick",
            shows: ["ring_s", "hole_s", "ring_b", "hole_b", "dark", "bright"],
            code: `S(
  ...addAll([
    ["ring_s", C(-3.5, 0.3, 1.7, GREY, 0.7)],
    ["hole_s", circle({ radius: 0.35, at: [-3.5, 0.3], color: "#0b1220", fill: "#0b1220", fillOpacity: 1 })],
    ["t_s", T("small opening", -3.5, -2.0, 22)],
    ["dark", R(-3.5, -2.9, 1.8, 0.5, GOLD, 0.2)],
    ["ring_b", C(3.5, 0.3, 1.7, GREY, 0.7)],
    ["hole_b", circle({ radius: 1.2, at: [3.5, 0.3], color: "#0b1220", fill: "#0b1220", fillOpacity: 1 })],
    ["t_b", T("big opening", 3.5, -2.0, 22)],
    ["bright", R(3.5, -2.9, 1.8, 0.5, GOLD, 0.9)]
  ]),
  play(indicate("hole_b")),
  wait(2)
)`,
        },
        {
            caption: "The shutter opens for a short time. A fast shutter freezes movement, and a slow one lets the moving ball smear into a streak.",
            sound: "click",
            shows: ["sharp", "streak", "t_fast", "t_slow"],
            code: `S(
  add("t_fast", T("1/1000 s: frozen", -3.4, 2.4, 24, GREEN)),
  add("t_slow", T("1/10 s: blurred", 3.4, 2.4, 24, HOT)),
  play(create("sharp", C(-3.4, 0, 0.6, GREEN, 0.7)), create("streak", ellipse({ width: 3.6, height: 1.2, at: [3.4, 0], color: HOT, fill: HOT, fillOpacity: 0.35 }))),
  wait(2)
)`,
        },
        {
            caption: "The sensor is a grid of tiny pixels. Each pixel counts the light behind a red, green or blue filter, and the camera mixes the colours into the picture.",
            sound: "beep",
            shows: ["px_0_0", "px_7_4", "t_px"],
            code: `S(
  ...addAll(bayer()),
  add("t_px", T("each pixel counts light behind a red, green or blue filter", 0, -3.0, 22)),
  play(indicate("px_0_0"), indicate("px_1_0"), indicate("px_0_1"), indicate("px_1_1")),
  wait(2)
)`,
        },
    ],
    checks: [
        { kind: "label", prompt: "Tap the part that turns light into numbers for the picture.", answer: "sensor", why: "The sensor is a grid of pixels. Each one counts light and gives a number.", diagram: { parts: [
            { id: "lens", name: "lens", icon: "🔍", x: 20, y: 70, w: 100, h: 80 },
            { id: "aperture", name: "aperture", icon: "⭕", x: 150, y: 10, w: 100, h: 60 },
            { id: "shutter", name: "shutter", icon: "🚪", x: 150, y: 150, w: 100, h: 60 },
            { id: "sensor", name: "sensor", icon: "🔲", x: 280, y: 70, w: 100, h: 80 },
        ] } },
    ],
    quiz: [
        {
            question: "How does the picture land on the sensor?",
            options: ["Right way up, big", "Upside down, small", "Faded, in grey"],
            answer: 1,
            why: "A single lens flips the picture. The camera turns it back for you.",
        },
        {
            question: "What does a bigger aperture do?",
            options: ["Lets in more light", "Makes the shutter faster", "Adds more pixels"],
            answer: 0,
            why: "A bigger hole lets more light in.",
        },
        {
            question: "You want to freeze a running dog. What shutter time is best?",
            options: ["One second", "One thousandth of a second", "Ten seconds"],
            answer: 1,
            why: "A very short time gives the dog little time to move, so it looks sharp.",
        },
    ],
};

const SOLAR_SETUP = `
const SLOOP = [[-3, -1.8], [-3, 1.5], [3, 1.5], [3, -1.8]]
function layers() {
  return [
    ["glass", R(1.5, 1.2, 8, 0.2, COLD, 0.2)],
    ["nlayer", R(1.5, 0.7, 8, 0.8, COLD, 0.35)],
    ["t_n", T("N layer: spare electrons", -5.0, 0.7, 20, COLD)],
    ["junction", D(-2.5, 0.25, 5.5, 0.25, INK)],
    ["player", R(1.5, -0.3, 8, 0.8, HOT, 0.35)],
    ["t_p", T("P layer: holes", -5.0, -0.3, 20, HOT)]
  ]
}
`;

export const solar: Chapter = {
    id: "solar",
    icon: "☀️",
    title: "Solar panel",
    blurb: "Light knocks electrons loose in silicon, and they flow as a current.",
    edge: "oklch(0.82 0.15 85)",
    setup: SOLAR_SETUP,
    steps: [
        {
            caption: "Sunlight arrives as tiny packets of energy called photons. A solar panel is a flat sandwich of silicon that catches them.",
            sound: "tick",
            shows: ["sun", "panel", "ph0"],
            code: `S(
  add("sun", C(-5.2, 2.8, 0.8, GOLD, 0.9)),
  add("panel", R(0, -1.5, 6.5, 0.6, COLD, 0.5)),
  add("t_panel", T("solar panel", 0, -2.4, 24)),
  ...[0, 1, 2, 3, 4, 5].map((k) => always("ph" + k, (s, t) => {
    const u = (t * 0.5 + k / 6) % 1
    return dot({ at: [-4 + k * 1.5 + 0, 3 - u * 4.1 + 0], radius: 0.12, color: GOLD })
  })),
  add("t_ph", T("photons", 3.7, 2.6, 24, GOLD)),
  wait(5)
)`,
        },
        {
            caption: "Inside the silicon, a photon can hit an atom and knock an electron loose, which leaves a hole behind. No light means no freed electrons.",
            sound: "pop",
            shows: ["nlayer", "player", "photon", "electron", "hole"],
            code: `S(
  ...addAll(layers()),
  always("photon", (s, t) => {
    const u = (t * 0.5) % 1
    return u < 0.5 ? dot({ at: [-1, 3 - u * 4.4], radius: 0.13, color: GOLD }) : undefined
  }),
  always("hole", (s, t) => ((t * 0.5) % 1 >= 0.5 ? circle({ radius: 0.15, at: [-1, 0.1], color: HOT }) : undefined)),
  always("electron", (s, t) => {
    const u = (t * 0.5) % 1
    return u >= 0.5 ? dot({ at: [-1 + (u - 0.5) * 6, 0.1 + (u - 0.5) * 1.6], radius: 0.13, color: COLD }) : undefined
  }),
  add("t_hit", T("a photon frees an electron", 2.4, 2.8, 22, GOLD)),
  wait(4)
)`,
        },
        {
            caption: "The boundary between the layers pushes the freed electrons one way. Join the two sides with a wire and they flow round it as a current that lights the lamp.",
            sound: "chime",
            shows: ["panel", "lamp", "wire", "e0"],
            code: `S(
  add("panel", R(0, -1.8, 6, 0.6, COLD, 0.5)),
  add("wire", P(SLOOP, GREY)),
  add("lamp", C(0, 1.5, 0.55, GOLD, 0.8)),
  add("t_lamp", T("lamp", 0, 2.4, 22)),
  add("t_panel", T("solar panel", 0, -2.6, 22)),
  ...flow("e", 12, SLOOP, () => COLD, 0.12, 0.1),
  play(flash("lamp")),
  wait(5)
)`,
        },
        {
            caption: "A panel makes direct current (DC), a steady flow one way. Your home uses alternating current (AC), which swings back and forth, so an inverter changes one into the other.",
            sound: "beep",
            shows: ["panel", "inverter", "dc", "ac", "house"],
            code: `S(
  add("panel", R(-5.2, 0, 1.8, 1.2, COLD, 0.5)),
  add("t_panel", T("panel", -5.2, -1.1, 22)),
  add("inverter", R(-0.5, 0, 2.2, 1.2, PINK, 0.4)),
  add("t_inv", T("inverter", -0.5, 0, 22)),
  add("house", R(5, 0, 1.8, 1.2, GREEN, 0.4)),
  add("t_house", T("house", 5, -1.1, 22)),
  add("a1", A(-4.2, 0, -1.8, 0, INK)),
  add("a2", A(0.7, 0, 4.0, 0, INK)),
  add("dc", L(-4, 0.9, -2.0, 0.9, COLD)),
  add("t_dc", T("DC", -3, 1.4, 22, COLD)),
  add("ac", W(1.0, 3.6, 0.9, 0.3, 2, GREEN)),
  add("t_ac", T("AC", 2.3, 1.5, 22, GREEN)),
  play(indicate("inverter")),
  wait(2)
)`,
        },
    ],
    checks: [
        { kind: "order", prompt: "Put the solar panel story in order.", items: ["Photons from the sun hit the silicon", "A photon knocks an electron loose", "The boundary between the layers pushes the electrons one way", "The electrons flow round a wire and power a lamp"] },
    ],
    quiz: [
        {
            question: "What do photons do inside a solar panel?",
            options: ["They knock electrons loose", "They heat the water", "They make the glass glow"],
            answer: 0,
            why: "A photon with enough energy can free an electron from a silicon atom.",
        },
        {
            question: "What happens to the current when a cloud blocks the sun?",
            options: ["It gets bigger", "It gets smaller, because fewer electrons are freed", "It turns into sound"],
            answer: 1,
            why: "Less light means fewer photons, so fewer freed electrons and less current.",
        },
        {
            question: "What does an inverter do?",
            options: ["It stores sunlight", "It turns the panel's DC into AC for the house", "It follows the sun"],
            answer: 1,
            why: "Panels make DC. Most homes use AC.",
        },
    ],
};

const LED_SETUP = `
function bulbParts() {
  return [
    ["glass", C(-3.6, 0.7, 1.7, INK, 0.05)],
    ["base", R(-3.6, -1.9, 1.3, 0.9, GREY, 0.6)],
    ["t_glass", T("glass bulb", -3.6, 2.8, 22)]
  ]
}
function filament(glow) {
  return Z(-3.6, 1.4, 0.8, 1.4, 8, glow)
}
`;

export const led: Chapter = {
    id: "led",
    icon: "💡",
    title: "Light bulb and LED",
    blurb: "A hot wire that glows, and a chip that makes light without much heat.",
    edge: "oklch(0.85 0.14 100)",
    setup: LED_SETUP,
    steps: [
        {
            caption: "Current heats the thin filament of an old bulb to over 2000 degrees Celsius, so it glows white-hot. Most of the energy leaves as heat and only a small part as light.",
            sound: "buzz",
            shows: ["glass", "filament", "heatbar", "lightbar"],
            code: `S(
  ...addAll(bulbParts()),
  always("filament", (s, t) => filament(mix("#4b5563", "#fff7ae", t / 3))),
  add("t_fil", T("filament", -3.6, -0.55, 20)),
  add("heatbar", R(3.3, 0, 5.4, 0.8, HOT, 0.6)),
  add("lightbar", R(6.3, 0, 0.6, 0.8, GOLD, 0.9)),
  add("t_heat", T("about 90% heat", 3.3, -0.9, 22, HOT)),
  add("t_light", T("light", 6.3, 0.9, 22, GOLD)),
  wait(4)
)`,
        },
        {
            caption: "In an LED chip, electrons come in from one side and holes from the other. When an electron falls into a hole at the junction, its spare energy leaves as light.",
            sound: "beep",
            shows: ["nside", "pside", "junction", "el0", "ph0"],
            code: `S(
  add("nside", R(-2.6, 0, 5.2, 2.2, COLD, 0.25)),
  add("pside", R(2.6, 0, 5.2, 2.2, HOT, 0.25)),
  add("junction", D(0, -1.1, 0, 1.1, INK)),
  add("t_n", T("N side: electrons", -3.4, -1.9, 22, COLD)),
  add("t_p", T("P side: holes", 3.4, -1.9, 22, HOT)),
  ...[0, 1, 2].map((i) => always("el" + i, (s, t) => dot({ at: [-5 + 5 * ((t * 0.4 + i / 3) % 1), -0.6 + 0.6 * i], radius: 0.13, color: COLD }))),
  ...[0, 1, 2].map((i) => always("ho" + i, (s, t) => circle({ radius: 0.13, at: [5 - 5 * ((t * 0.4 + i / 3) % 1), -0.6 + 0.6 * i], color: HOT }))),
  ...[0, 1, 2].map((i) => always("ph" + i, (s, t) => {
    const p = (t * 0.4 + i / 3) % 1
    return p < 0.35 ? dot({ at: [0, 1.2 + 2.2 * (p / 0.35)], radius: 0.13, color: GOLD }) : undefined
  })),
  add("t_light", T("light", 0.9, 3.0, 22, GOLD)),
  wait(6)
)`,
        },
        {
            caption: "An LED makes light without heating a wire white-hot. For about the same brightness, a 60 watt old bulb can be replaced by an LED of about 10 watts, which saves electricity.",
            sound: "chime",
            shows: ["bulbbar", "ledbar"],
            code: `S(
  add("t_head", T("same brightness, how much power?", 0, 3.2, 26, GOLD)),
  add("t_b", T("old bulb", -5.4, 1.2, 22)),
  add("t_l", T("LED", -5.4, -1.2, 22)),
  play(create("bulbbar", R(-0.4, 1.2, 8, 0.9, HOT, 0.6)), create("ledbar", R(-3.7, -1.2, 1.3, 0.9, GREEN, 0.6))),
  add("t_60", T("60 W", 4.2, 1.2, 26)),
  add("t_10", T("about 10 W", -1.4, -1.2, 26)),
  wait(2)
)`,
        },
    ],
    checks: [
        { kind: "label", prompt: "Tap the part of an old light bulb that glows.", answer: "filament", why: "The filament is a thin wire. Current heats it until it glows.", diagram: { parts: [
            { id: "glass", name: "glass", icon: "🫙", x: 20, y: 60, w: 100, h: 80 },
            { id: "filament", name: "filament", icon: "〰️", x: 150, y: 60, w: 100, h: 80 },
            { id: "base", name: "metal base", icon: "🔩", x: 280, y: 60, w: 100, h: 80 },
            { id: "air", name: "gas inside", icon: "💨", x: 150, y: 160, w: 100, h: 50 },
        ] } },
    ],
    quiz: [
        {
            question: "Why is an old bulb hot to touch?",
            options: ["Most of its energy becomes heat", "The glass is thick", "It makes light by burning"],
            answer: 0,
            why: "Only a small part of the energy becomes light. The rest is heat.",
        },
        {
            question: "How does an LED make light?",
            options: ["It heats a wire", "Electrons fall into holes in a semiconductor and release light", "It burns gas"],
            answer: 1,
            why: "The energy an electron loses when it falls into a hole is sent out as a photon.",
        },
        {
            question: "Which uses less electricity for the same brightness?",
            options: ["The old bulb", "They are the same", "The LED"],
            answer: 2,
            why: "An LED needs about a sixth of the power.",
        },
    ],
};
