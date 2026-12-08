// Chapters about moving heat: the air conditioner and the refrigerator.
// Checked against: see content-notes.ts. HyperPhysics "Refrigerator" says air conditioners and heat pumps work like a
// fridge. The cycle is: evaporator (liquid boils at low pressure and
// takes heat in), compressor (gas squeezed, gets hotter than the outside air), condenser (gas gives heat to the
// outside and turns to liquid), expansion valve (pressure drops, fluid gets cold).
import type { Chapter } from "./types";

const AC_SETUP = `
const LOOP = [[-4, 2.5], [-4, -2.5], [4, -2.5], [4, 2.5]]
function acCol(u) {
  if (u < 0.42) return "#7dd3fc"
  if (u < 0.69) return HOT
  if (u < 0.79) return WARM
  return "#3b82f6"
}
function acParts(withLabels) {
  const items = [
    ["wall", D(0, -3.9, 0, 3.9)],
    ["pipes", P(LOOP, GREY)],
    ["evaporator", Z(-4, 1.7, 0.8, 3.4, 8, COLD)],
    ["condenser", Z(4, 1.7, 0.8, 3.4, 8, HOT)],
    ["compressor", C(2, -2.5, 0.55, "#a78bfa", 0.6)],
    ["valve", P([[1.1, 2.9], [1.9, 2.1], [1.9, 2.9], [1.1, 2.1]], GOLD, 0.5)],
    ["l_in", T("INSIDE", -6.2, 3.5, 22, COLD)],
    ["l_out", T("OUTSIDE", 6.1, 3.5, 22, WARM)]
  ]
  if (withLabels) {
    items.push(["l_evaporator", T("evaporator", -5.6, -2.4, 22)])
    items.push(["l_condenser", T("condenser", 5.7, -2.4, 22)])
    items.push(["l_compressor", T("compressor", 2, -3.4, 22)])
    items.push(["l_valve", T("expansion valve", 1.5, 3.45, 22)])
  }
  return items
}
function acBase() {
  return [...addAll(acParts(true)), ...flow("r", 18, LOOP, acCol, 0.1)]
}
function heatArrows(id, x1, x2, color) {
  const ys = [1.3, 0.5, -0.3]
  return ys.map((y, i) => [id + i, A(x1, y, x2, y, color)])
}
`;

export const aircon: Chapter = {
    id: "aircon",
    icon: "❄️",
    title: "Air conditioner",
    blurb: "A pump for heat. It moves heat from your room to the outside.",
    edge: "oklch(0.78 0.12 220)",
    setup: AC_SETUP,
    steps: [
        {
            caption: "An air conditioner does not make cold, it moves heat. A special fluid, the refrigerant, goes round a closed loop of pipes with four parts.",
            sound: "hum",
            shows: ["pipes", "evaporator", "condenser", "compressor", "valve"],
            code: `S(
  ...addAll(acParts(false)),
  ...flow("r", 18, LOOP, acCol, 0.1),
  fadeAll(acParts(true).slice(8), 3, 0.5),
  wait(3)
)`,
        },
        {
            caption: "Inside, warm room air blows past the cold evaporator. The fluid soaks up the room's heat and boils into a gas, so the air comes out cooler.",
            shows: ["evaporator", "heat_in0"],
            code: `S(
  ...acBase(),
  fadeAll(heatArrows("heat_in", -6.6, -4.7, WARM), 1.5, 0.4),
  add("t_heat_in", T("heat in", -6, 2.1, 22, WARM)),
  play(indicate("evaporator")),
  wait(3)
)`,
        },
        {
            caption: "The compressor squeezes the gas and pushes it round the loop. Squeezing makes the gas much hotter, hotter than the air outside.",
            sound: "hum",
            shows: ["compressor", "t_squeeze"],
            code: `S(
  ...acBase(),
  add("t_squeeze", T("squeezed: hot, high pressure", 2.3, -3.85, 20, HOT)),
  play(indicate("compressor")),
  play(wiggle("compressor")),
  wait(3)
)`,
        },
        {
            caption: "The hot fluid in the outdoor condenser gives its heat to the air, and the gas turns back into liquid. That is why the outdoor unit blows warm air.",
            sound: "whoosh",
            shows: ["condenser", "heat_out0", "t_hot_air"],
            code: `S(
  ...acBase(),
  fadeAll(heatArrows("heat_out", 4.7, 6.6, HOT), 1.5, 0.4),
  add("t_hot_air", T("warm air out", 5.9, 2.1, 22, HOT)),
  play(indicate("condenser")),
  wait(3)
)`,
        },
        {
            caption: "The liquid squirts through the tiny gap of the expansion valve, its pressure drops and it turns icy cold. Then it goes back to the evaporator and the loop starts again.",
            sound: "pop",
            shows: ["valve", "t_cold"],
            code: `S(
  ...acBase(),
  add("t_cold", T("pressure drops: ice cold", 0, 1.6, 20, "#3b82f6")),
  play(indicate("valve")),
  play(wiggle("valve")),
  wait(3)
)`,
        },
    ],
    checks: [
        { kind: "order", prompt: "Put the journey of the refrigerant in order. Start at the cold indoor coil.", items: ["Evaporator: takes heat from the room", "Compressor: squeezes the gas, so it gets hot", "Condenser: gives heat to the outside air", "Expansion valve: pressure drops, fluid gets cold"] },
        { kind: "lab", lab: "aircon" },
    ],
    quiz: [
        {
            question: "What does an air conditioner really do?",
            options: ["It moves heat from inside to outside", "It makes cold and sends it into the room", "It destroys heat"],
            answer: 0,
            why: "Cold is only a lack of heat. The machine pumps heat out of the room.",
        },
        {
            question: "Why is the air from the outdoor unit warm?",
            options: ["The fan is heating it", "The room's heat, plus the compressor's work, is released there", "The sun heats the unit"],
            answer: 1,
            why: "The condenser dumps the heat taken from the room, plus the energy used by the compressor.",
        },
        {
            question: "What makes the fluid ice cold just before the evaporator?",
            options: ["A fan blowing on it", "Snow stored in the pipes", "Its pressure drops in the expansion valve"],
            answer: 2,
            why: "Dropping the pressure lets the liquid start to boil, and boiling takes heat from the fluid itself.",
        },
    ],
};

const FR_SETUP = `
const LOOP = [[-4, 2.5], [-4, -2.5], [4, -2.5], [4, 2.5]]
function frCol(u) {
  if (u < 0.42) return "#7dd3fc"
  if (u < 0.69) return HOT
  if (u < 0.79) return WARM
  return "#3b82f6"
}
function frParts(withLabels) {
  const items = [
    ["cabinet", R(-4, 0, 5.4, 6.6, COLD, 0.1)],
    ["pipes", P(LOOP, GREY)],
    ["evaporator", Z(-4, 1.7, 0.8, 3.4, 8, COLD)],
    ["condenser", Z(4, 1.7, 0.8, 3.4, 8, HOT)],
    ["compressor", C(2, -2.5, 0.55, "#a78bfa", 0.6)],
    ["valve", P([[1.1, 2.9], [1.9, 2.1], [1.9, 2.9], [1.1, 2.1]], GOLD, 0.5)],
    ["food1", C(-5.7, -0.9, 0.4, GREEN, 0.6)],
    ["food2", C(-5.7, 0.5, 0.4, PINK, 0.6)],
    ["food3", C(-2.4, -0.4, 0.4, WARM, 0.6)],
    ["l_box", T("INSIDE THE FRIDGE", -4, 3.55, 22, COLD)],
    ["l_kitchen", T("KITCHEN (warm back)", 4.6, 3.55, 22, WARM)]
  ]
  if (withLabels) {
    items.push(["l_evaporator", T("evaporator", -4, -3.0, 22)])
    items.push(["l_condenser", T("condenser", 5.7, -2.4, 22)])
    items.push(["l_compressor", T("compressor", 2, -3.4, 22)])
  }
  return items
}
function frBase() {
  return [...addAll(frParts(true)), ...flow("r", 18, LOOP, frCol, 0.1)]
}
function box(id, x, y, w, label, color) {
  return [[id, R(x, y, w, 1.1, color, 0.3)], [id + "_t", T(label, x, y, 22)]]
}
`;

export const fridge: Chapter = {
    id: "fridge",
    icon: "🧊",
    title: "Refrigerator",
    blurb: "The same loop as an air conditioner, in a small box.",
    edge: "oklch(0.8 0.1 200)",
    setup: FR_SETUP,
    steps: [
        {
            caption: "A fridge is an air conditioner for one small box. It has the same four parts: evaporator, compressor, condenser and expansion valve.",
            sound: "hum",
            shows: ["cabinet", "evaporator", "compressor", "condenser", "food1"],
            code: `S(
  ...addAll(frParts(false)),
  ...flow("r", 18, LOOP, frCol, 0.1),
  fadeAll(frParts(true).slice(11), 2, 0.5),
  wait(3)
)`,
        },
        {
            caption: "The cold evaporator inside the box takes heat from the air and the food. The food does not get cold by itself, its heat is taken away.",
            shows: ["evaporator", "food1", "heat_in0"],
            code: `S(
  ...frBase(),
  fadeAll([["heat_in0", A(-5.2, -0.9, -4.5, -0.9, WARM)], ["heat_in1", A(-5.2, 0.5, -4.5, 0.5, WARM)], ["heat_in2", A(-2.9, -0.4, -3.5, -0.4, WARM)]], 1.5, 0.4),
  play(indicate("evaporator")),
  wait(3)
)`,
        },
        {
            caption: "The condenser at the back of the fridge gives that heat, plus the compressor's work, to the kitchen air. That is why the back of a fridge feels warm.",
            sound: "whoosh",
            shows: ["condenser", "heat_out0", "t_warm_back"],
            code: `S(
  ...frBase(),
  fadeAll([["heat_out0", A(4.7, 1.3, 6.5, 1.3, HOT)], ["heat_out1", A(4.7, 0.5, 6.5, 0.5, HOT)], ["heat_out2", A(4.7, 2.1, 6.5, 2.1, HOT)]], 1.5, 0.4),
  add("t_warm_back", T("warm back", 5.8, 3.0, 20, HOT)),
  play(indicate("condenser")),
  wait(3)
)`,
        },
        {
            caption: "Both machines pump heat from a cool place to a warmer one. The aircon does it for a room and the fridge does it for a box.",
            sound: "pop",
            shows: ["row1", "row2", "t_row1", "t_row2"],
            code: `S(
  ...addAll([
    ["h1", T("AIRCON", -5.8, 2.8, 24, GOLD)],
    ["row1", R(-3.5, 1.5, 2.6, 1.1, COLD, 0.3)],
    ["t_row1", T("room", -3.5, 1.5, 22)],
    ["a1", A(-2, 1.5, 1.6, 1.5, HOT)],
    ["t_a1", T("heat", -0.2, 1.95, 20, HOT)],
    ["out1", R(3.5, 1.5, 3, 1.1, WARM, 0.3)],
    ["t_out1", T("outside air", 3.5, 1.5, 22)],
    ["h2", T("FRIDGE", -5.9, -0.7, 24, GOLD)],
    ["row2", R(-3.5, -2.0, 2.6, 1.1, COLD, 0.3)],
    ["t_row2", T("food box", -3.5, -2.0, 22)],
    ["a2", A(-2, -2.0, 1.6, -2.0, HOT)],
    ["t_a2", T("heat", -0.2, -1.55, 20, HOT)],
    ["out2", R(3.5, -2.0, 3, 1.1, WARM, 0.3)],
    ["t_out2", T("kitchen air", 3.5, -2.0, 22)]
  ]),
  play(indicate("a1")),
  play(indicate("a2")),
  wait(2)
)`,
        },
    ],
    checks: [{ kind: "label", prompt: "Tap the part that gets cold and takes heat from the food.", answer: "evaporator", why: "The evaporator is where the fluid boils and soaks up heat. It sits inside the cold box.", diagram: { parts: [
        { id: "evaporator", name: "evaporator", icon: "🧊", x: 20, y: 70, w: 100, h: 70 },
        { id: "compressor", name: "compressor", icon: "⚙️", x: 150, y: 150, w: 100, h: 60 },
        { id: "condenser", name: "condenser", icon: "♨️", x: 280, y: 70, w: 100, h: 70 },
        { id: "valve", name: "expansion valve", icon: "🔻", x: 150, y: 10, w: 100, h: 50 },
    ] } }],
    quiz: [
        {
            question: "Why does the back of a fridge feel warm?",
            options: ["The light bulb is there", "Its condenser releases the heat taken from inside", "Food rots there"],
            answer: 1,
            why: "The heat from inside the box has to go somewhere. It goes out through the condenser.",
        },
        {
            question: "If you leave the fridge door open in a closed kitchen, what happens to the kitchen?",
            options: ["It gets colder", "It stays the same", "It gets a little warmer"],
            answer: 2,
            why: "The fridge moves heat round in a circle and the compressor's work adds more heat to the room.",
        },
        {
            question: "What do a fridge and an air conditioner have in common?",
            options: ["Both use the same kind of heat-moving loop", "Both make ice from air", "Both burn gas"],
            answer: 0,
            why: "Both use evaporator, compressor, condenser and expansion valve.",
        },
    ],
};
