// Chapters about waves and light: the mobile phone, the telescope, Wi-Fi and GPS.
// Checked against: see content-notes.ts.
import type { Chapter } from "./types";

const PHONE_SETUP = `
function phoneAt(id, x, y) {
  return [[id, R(x, y, 1.4, 2.6, INK, 0.12)], [id + "_screen", R(x, y + 0.1, 1.1, 1.9, COLD, 0.2)]]
}
function towerAt(id, x, y) {
  return [[id, P([[x - 0.5, y - 1.3], [x + 0.5, y - 1.3], [x, y + 1.2]], INK, 0.12)], [id + "_ant", L(x, y + 1.2, x, y + 1.8, INK)], [id + "_top", C(x, y + 1.9, 0.12, GOLD, 0.9)]]
}
function gridParts() {
  const items = []
  for (let i = 0; i < 7; i++) items.push(["gv" + i, L(-3 + i, -2, -3 + i, 2, COLD)])
  for (let j = 0; j < 5; j++) items.push(["gh" + j, L(-3, -2 + j, 3, -2 + j, GOLD)])
  for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) items.push(["cap_" + i + "_" + j, dot({ at: [-3 + i, -2 + j], radius: 0.09, color: GREY })])
  return items
}
const ROUTE = [[-6, 0], [-3.5, 0.2], [0, 0], [3.5, 0.2], [6, 0]]
`;

export const phone: Chapter = {
    id: "phone",
    icon: "📱",
    title: "Mobile phone",
    blurb: "Your voice becomes numbers, then radio waves, then sound again.",
    edge: "oklch(0.78 0.13 160)",
    setup: PHONE_SETUP,
    steps: [
        {
            caption: "You speak, and your voice makes the air wiggle. The microphone turns the wiggles into an electric signal with the same shape.",
            sound: "tick",
            shows: ["phone", "mic", "snd0", "signal"],
            code: `S(
  ...addAll(phoneAt("phone", -1.5, 0)),
  add("mic", C(-1.5, -1.0, 0.16, GOLD, 0.9)),
  add("t_voice", T("voice", -6, 1.2, 22, GOLD)),
  add("t_mic", T("microphone", -1.5, -1.9, 20)),
  fadeAll(waves("snd", -5.4, 0, 5, 0, GOLD, 0.6), 2, 0.5),
  play(create("signal", W(0.7, 6.2, 0, 0.6, 3, COLD))),
  add("t_signal", T("electric signal", 3.4, -1.2, 22, COLD)),
  wait(2)
)`,
        },
        {
            caption: "A chip measures the signal thousands of times each second and writes each measurement as a number. The numbers are stored as 1s and 0s, which is what digital means.",
            sound: "beep",
            shows: ["curve", "sample0", "digits", "bits"],
            code: `S(
  add("curve", W(-6, 6, 1.5, 1.2, 2, COLD)),
  add("t_curve", T("the signal", -5.2, 3.2, 22, COLD)),
  ...addAll(Array.from({ length: 13 }, (_, i) => {
    const x = -6 + i * 1
    const y = 1.5 + 1.2 * Math.sin(2 * Math.PI * 2 * (i / 12))
    return ["sample" + i, dot({ at: [x, y], radius: 0.12, color: GOLD })]
  })),
  fadeAll([["digits", T("7  9  8  4  1  0  2  6  9  8  4  1  0", 0, -0.4, 26, GOLD)]], 1, 0.3),
  fadeAll([["bits", T("0111 1001 1000 0100 0001 0000 0010 0110", 0, -1.6, 24, GREEN)]], 1, 0.3),
  add("t_digital", T("numbers, then 1s and 0s", 0, -2.7, 22)),
  wait(2)
)`,
        },
        {
            caption: "The antenna sends the numbers out as radio waves, invisible waves like light. They travel at the speed of light to the nearest cell tower.",
            sound: "whoosh",
            shows: ["phone", "tower", "radio0"],
            code: `S(
  ...addAll(phoneAt("phone", -5, -0.8)),
  ...addAll(towerAt("tower", 4.5, 0)),
  add("t_radio", T("radio waves", 0, -2.6, 26, GOLD)),
  ...[0, 1, 2, 3].map((k) => always("radio" + k, (s, t) => {
    const r = 0.4 + ((t * 1.3 + k * 1.2) % 4.8)
    return ARC(-4.3, 0.6, r, -0.45, 0.45, GOLD)
  })),
  play(flash("tower_top")),
  wait(4)
)`,
        },
        {
            caption: "The tower sends your data along cables to the tower near your friend. That tower sends it as radio waves to your friend's phone, and the phone's speaker turns the numbers back into sound.",
            sound: "beep",
            shows: ["phoneA", "towerA", "towerB", "phoneB", "network", "speaker0"],
            code: `S(
  ...addAll(phoneAt("phoneA", -6, 0)),
  ...addAll(towerAt("towerA", -3.4, 0)),
  add("network", R(0, 0, 2.4, 1.2, COLD, 0.2)),
  add("t_network", T("cables", 0, 0, 22)),
  ...addAll(towerAt("towerB", 3.4, 0)),
  ...addAll(phoneAt("phoneB", 6, 0)),
  add("w1", L(-3.4, 0, -1.2, 0, GREY)),
  add("w2", L(1.2, 0, 3.4, 0, GREY)),
  add("t_you", T("you", -6, -2.0, 22)),
  add("t_friend", T("your friend", 5.9, -2.0, 22)),
  ...flow("pk", 3, ROUTE, () => GREEN, 0.18, 0.12),
  fadeAll(waves("speaker", 5.2, 0, 3, 0, GOLD, 0.45).map((w) => [w[0], w[1]]), 1.5, 0.5),
  wait(5)
)`,
        },
        {
            caption: "The touch screen is a grid of wires, and every crossing is a tiny capacitor that holds a little charge. Your finger changes the charge where it touches, so the phone knows where you are.",
            sound: "click",
            shows: ["gv0", "gh0", "cap_1_3", "finger"],
            code: `S(
  ...addAll(gridParts()),
  add("t_grid", T("each crossing is a tiny capacitor", 0, -3.2, 22)),
  add("finger", C(6.2, 1.0, 0.6, PINK, 0.5)),
  play(moveTo("finger", [1, 1])),
  play(setColor("cap_4_3", HOT), indicate("cap_4_3")),
  add("t_changed", T("charge changes here", 4.6, -0.4, 22, HOT)),
  wait(2)
)`,
        },
    ],
    checks: [
        { kind: "order", prompt: "Put the journey of your voice in order, from your mouth to your friend's ear.", items: ["The microphone turns your voice into an electric signal", "A chip turns the signal into numbers", "The antenna sends the numbers as radio waves to a tower", "Your friend's phone turns the numbers back into sound"] },
        { kind: "label", prompt: "Tap the part that notices where your finger touches.", answer: "grid", why: "The screen is a grid of tiny capacitors. A finger changes the charge at one crossing.", diagram: { parts: [
            { id: "mic", name: "microphone", icon: "🎤", x: 20, y: 150, w: 100, h: 60 },
            { id: "grid", name: "touch grid", icon: "👆", x: 150, y: 60, w: 100, h: 80 },
            { id: "antenna", name: "antenna", icon: "📡", x: 280, y: 10, w: 100, h: 60 },
            { id: "speaker", name: "speaker", icon: "🔈", x: 280, y: 150, w: 100, h: 60 },
        ] } },
    ],
    quiz: [
        {
            question: "What does the microphone make from your voice?",
            options: ["An electric signal with the same wiggles", "Radio waves", "Light"],
            answer: 0,
            why: "A thin part moves with the sound and makes a matching electric signal.",
        },
        {
            question: "Which waves carry a phone call to the cell tower?",
            options: ["Sound waves", "Radio waves", "Water waves"],
            answer: 1,
            why: "Radio waves travel through air at the speed of light. Sound is much slower and fades fast.",
        },
        {
            question: "How does a touch screen know where your finger is?",
            options: ["It takes a photo of your finger", "It listens for the tap", "Your finger changes the charge in a tiny capacitor"],
            answer: 2,
            why: "Your body conducts electricity, so touching a crossing changes its capacitance.",
        },
    ],
};

const TELE_SETUP = `
function lens(id, x, h, color) {
  return [id, ellipse({ width: 0.4, height: h, at: [x, 0], color: color || COLD, fill: color || COLD, fillOpacity: 0.3 })]
}
function refractRays(k) {
  const out = []
  ;[0.9, -0.9].forEach((h, i) => {
    const pts = k === 1 ? [[-6.5, h], [-3, h], [1, 0]] : [[-6.5, h], [-3, h], [1, 0], [1.8, -0.2 * h], [4.4, -0.2 * h]]
    out.push(["ray" + i, path(pts, { color: GOLD })])
  })
  out.push(["axis", D(-6.5, 0, 4.4, 0, GREY)])
  return out
}
function focusMark() {
  return [["focus", C(1, 0, 0.1, HOT, 0.9)], ["t_focus", T("focus", 1, -0.55, 20, HOT)]]
}
function mirrorPts() {
  const pts = []
  for (let y = -1.9; y <= 1.9; y += 0.19) pts.push([5.5 - (y * y) / 24, y])
  return pts
}
function reflectRays() {
  const out = []
  ;[1.2, 0.6, -0.6, -1.2].forEach((y, i) => {
    const mx = 5.5 - (y * y) / 24
    const s = (0.7 - mx - y) / (-y + (-0.5 - mx))
    const ix = mx + (-0.5 - mx) * s
    const iy = y * (1 - s)
    out.push(["ray" + i, path([[-6.5, y], [mx, y], [ix, iy], [0.7, 1.2]], { color: GOLD })])
  })
  return out
}
function bucket(id, x, side, n, label, size) {
  const items = [[id, R(x, -0.3, side, side, COLD, 0.15)], [id + "_t", T(label, x, -2.2, 22)]]
  const per = Math.round(Math.sqrt(n))
  for (let i = 0; i < per; i++) for (let j = 0; j < per; j++) {
    items.push([id + "_d" + i + "_" + j, dot({ at: [x - side / 2 + (side / per) * (i + 0.5), -0.3 - side / 2 + (side / per) * (j + 0.5)], radius: 0.09, color: GOLD })])
  }
  return items
}
`;

export const telescope: Chapter = {
    id: "telescope",
    icon: "🔭",
    title: "Telescope",
    blurb: "Big lenses or mirrors collect faint light. A second lens makes it look bigger.",
    edge: "oklch(0.74 0.14 280)",
    setup: TELE_SETUP,
    steps: [
        {
            caption: "A refracting telescope has a big lens at the front, the objective. It collects light from a faraway star and bends it so that the light meets at one point, the focus.",
            sound: "click",
            shows: ["objective", "ray0", "focus"],
            code: `S(
  add("t_star", T("star light", -5.6, 1.9, 22, GOLD)),
  ...addAll(refractRays(1)),
  add(...lens("objective", -3, 3.4)),
  add("t_obj", T("objective lens", -3, 2.2, 22)),
  ...addAll(focusMark()),
  play(create("ray0"), create("ray1")),
  wait(3)
)`,
        },
        {
            caption: "The small lens at the back is the eyepiece. It works like a magnifying glass on the little bright image at the focus, and sends the light on into your eye.",
            sound: "click",
            shows: ["objective", "eyepiece", "eye", "ray0"],
            code: `S(
  ...addAll(refractRays(2)),
  add(...lens("objective", -3, 3.4)),
  add(...lens("eyepiece", 1.8, 1.2, GREEN)),
  add("t_obj", T("objective lens", -3, 2.2, 22)),
  add("t_eyep", T("eyepiece", 1.8, 1.2, 22)),
  ...addAll(focusMark()),
  add("eye", C(4.9, -0.2, 0.4, PINK, 0.4)),
  add("t_eye", T("eye", 4.9, -1.0, 22)),
  play(indicate("eyepiece")),
  wait(3)
)`,
        },
        {
            caption: "A reflecting telescope uses a curved mirror instead of a big lens. The mirror sends the light to a focus, and a small flat mirror turns it to the side where the eyepiece is.",
            sound: "click",
            shows: ["mirror", "flat", "ray0", "eyepiece"],
            code: `S(
  add("mirror", path(mirrorPts(), { color: COLD })),
  add("flat", L(0.3, 0.4, 1.1, -0.4, GREEN)),
  ...addAll(reflectRays()),
  add("eyepiece", ellipse({ width: 1.2, height: 0.3, at: [0.7, 1.6], color: GREEN, fill: GREEN, fillOpacity: 0.3 })),
  add("t_mirror", T("curved mirror", 4.7, -2.4, 22)),
  add("t_flat", T("small flat mirror", 0.7, -2.3, 22)),
  add("t_eyep", T("eyepiece", 0.7, 2.3, 22)),
  play(create("ray0"), create("ray1"), create("ray2"), create("ray3")),
  wait(3)
)`,
        },
        {
            caption: "Divide the focal length of the objective by the focal length of the eyepiece to get the magnification. A 1000 mm objective with a 20 mm eyepiece makes 50 times.",
            sound: "beep",
            shows: ["bar_obj", "bar_eye", "formula", "answer"],
            code: `S(
  add("t_head", T("magnification = focal length of objective / focal length of eyepiece", 0, 3.3, 24, GOLD)),
  add("bar_obj", R(-1, 1.2, 10, 0.5, COLD, 0.6)),
  add("t_obj", T("objective: 1000 mm", -1, 1.9, 22)),
  add("bar_eye", R(-5.5, -0.4, 0.2, 0.5, GREEN, 0.6)),
  add("t_eye", T("eyepiece: 20 mm", -3.8, -0.4, 22)),
  play(create("formula", T("1000 / 20", 0, -1.7, 40, GOLD))),
  play(create("answer", T("= 50 times", 3.0, -1.7, 40, GREEN))),
  wait(2)
)`,
        },
        {
            caption: "A bigger lens or mirror catches more light. Twice as wide catches four times as much, because the area grows with the square.",
            sound: "pop",
            shows: ["small", "medium", "big", "small_t"],
            code: `S(
  ...addAll(bucket("small", -4.5, 0.6, 1, "1 times", 0.6)),
  ...addAll(bucket("medium", 0, 1.2, 4, "2x wider: 4 times", 1.2)),
  ...addAll(bucket("big", 4.5, 2.4, 16, "4x wider: 16 times", 2.4)),
  add("t_head", T("light caught by the opening", 0, 3.3, 24, GOLD)),
  play(indicate("big")),
  wait(2)
)`,
        },
    ],
    checks: [
        { kind: "lab", lab: "telescope" },
        { kind: "label", prompt: "Tap the part that collects the light. It is the big one at the front.", answer: "objective", why: "The objective (a lens or a mirror) gathers the light, so its width sets how much light you get.", diagram: { parts: [
            { id: "objective", name: "objective", icon: "🔍", x: 20, y: 60, w: 100, h: 100 },
            { id: "eyepiece", name: "eyepiece", icon: "👁️", x: 280, y: 60, w: 100, h: 100 },
            { id: "focus", name: "focus point", icon: "🎯", x: 150, y: 90, w: 100, h: 50 },
            { id: "tube", name: "tube", icon: "🛢️", x: 100, y: 10, w: 200, h: 40 },
        ] } },
    ],
    quiz: [
        {
            question: "Which number do you divide to find the magnification?",
            options: ["The width of the tube", "The focal lengths: objective divided by eyepiece", "The price"],
            answer: 1,
            why: "Magnification = objective focal length / eyepiece focal length.",
        },
        {
            question: "One telescope has an opening twice as wide as another. How much more light does it catch?",
            options: ["2 times", "4 times", "8 times"],
            answer: 1,
            why: "Light caught depends on area. Twice the width is four times the area.",
        },
        {
            question: "What does a reflecting telescope use instead of the big front lens?",
            options: ["A curved mirror", "A prism", "A bigger eyepiece"],
            answer: 0,
            why: "A curved mirror brings light to a focus. Big mirrors are easier to make than big lenses.",
        },
    ],
};

const WIFI_SETUP = `
function wifiBase() {
  return [
    ["router", R(-5, 0, 1.6, 0.8, GREEN, 0.4)],
    ["t_router", T("router", -5, -0.9, 22)],
    ["laptop", R(5, 0, 1.8, 1.1, COLD, 0.3)],
    ["t_laptop", T("laptop", 5, -0.9, 22)]
  ]
}
`;

export const wifi: Chapter = {
    id: "wifi",
    icon: "📶",
    title: "Wi-Fi router",
    blurb: "Data is cut into packets and sent as radio waves on a channel.",
    edge: "oklch(0.76 0.14 145)",
    setup: WIFI_SETUP,
    steps: [
        {
            caption: "A Wi-Fi router turns data into radio waves and sends them to your devices. Wi-Fi uses the 2.4 and 5 GHz radio bands, and your devices answer with radio waves too.",
            sound: "beep",
            shows: ["router", "laptop", "wave0"],
            code: `S(
  ...addAll(wifiBase()),
  ...[0, 1, 2, 3].map((k) => always("wave" + k, (s, t) => ARC(-4.1, 0, 0.4 + ((t * 1.5 + k * 1.6) % 6.4), -0.5, 0.5, GOLD))),
  add("t_ghz", T("radio waves: 2.4 GHz and 5 GHz", 0, -2.6, 24, GOLD)),
  wait(5)
)`,
        },
        {
            caption: "The radio band is split into channels, like lanes on a road. Two routers on the same channel get in each other's way, so one can move to a quiet channel.",
            sound: "tick",
            shows: ["ch1", "ch6", "ch11", "routerA", "routerB"],
            code: `S(
  ...addAll([
    ["ch1", R(-4.5, -2.2, 3, 0.7, COLD, 0.5)],
    ["t_ch1", T("channel 1", -4.5, -2.2, 22)],
    ["ch6", R(0, -2.2, 3, 0.7, GREEN, 0.5)],
    ["t_ch6", T("channel 6", 0, -2.2, 22)],
    ["ch11", R(4.5, -2.2, 3, 0.7, PINK, 0.5)],
    ["t_ch11", T("channel 11", 4.5, -2.2, 22)],
    ["routerA", R(-3, 1.4, 1.6, 0.8, COLD, 0.5)],
    ["t_A", T("my router", -3, 1.4, 22)],
    ["routerB", R(3, 1.4, 1.6, 0.8, COLD, 0.5)],
    ["t_B", T("next door", 3, 1.4, 22)],
    ["clash", T("same channel: they clash", 0, 3.0, 24, HOT)]
  ]),
  play(wiggle("routerA"), wiggle("routerB")),
  play(fadeOut("clash")),
  play(moveTo("routerB", [4.5, 1.4]), moveTo("t_B", [4.5, 1.4])),
  add("ok", T("different channels: no clash", 0, 3.0, 24, GREEN)),
  wait(2)
)`,
        },
        {
            caption: "A big file is cut into small packets, and each packet has a number and an address. The packets travel through the air one after another.",
            sound: "tick",
            shows: ["router", "laptop", "pk0", "pk3"],
            code: `S(
  ...addAll(wifiBase()),
  add("file", R(-5, 2.3, 2.4, 1.0, GOLD, 0.3)),
  add("t_file", T("big file", -5, 2.3, 22)),
  ...[0, 1, 2, 3, 4, 5].map((i) => always("pk" + i, (s, t) => {
    const u = ((t - 1.0 - i * 0.5) / 4)
    if (u < 0 || u > 1) return undefined
    return R(-3.6 + 8.4 * u, 0, 0.5, 0.5, [GOLD, GREEN, COLD, PINK, WARM, "#a78bfa"][i], 0.8)
  })),
  add("t_pk", T("numbered packets", 0, -2.0, 24)),
  wait(7)
)`,
        },
        {
            caption: "Sometimes a packet is lost, for example behind a wall. The laptop notices that number 3 never came and asks for it again.",
            sound: "wrong",
            shows: ["router", "laptop", "lost", "again"],
            code: `S(
  ...addAll(wifiBase()),
  ...[0, 1, 2, 3].map((i) => always("pk" + i, (s, t) => {
    const u = ((t - 0.5 - i * 0.6) / 3)
    if (u < 0 || u > 1 || (i === 2 && u > 0.5)) return undefined
    return R(-3.6 + 8.4 * u, 0, 0.5, 0.5, i === 2 ? HOT : GOLD, 0.8)
  })),
  always("again", (s, t) => {
    const u = ((t - 5.0) / 3)
    if (u < 0 || u > 1) return undefined
    return R(-3.6 + 8.4 * u, 0, 0.5, 0.5, GREEN, 0.8)
  }),
  add("lost", T("packet 3 is lost", 0, 1.8, 24, HOT)),
  add("t_again", T("please send 3 again", 0, -1.9, 24, GREEN)),
  wait(8)
)`,
        },
    ],
    checks: [
        { kind: "order", prompt: "Put the life of a web page in order, from the website to your screen.", items: ["The page is cut into numbered packets", "The router sends the packets as radio waves on a channel", "Your laptop receives the packets", "Lost packets are asked for again and the page is put together"] },
    ],
    quiz: [
        {
            question: "What does Wi-Fi use to carry data through the air?",
            options: ["Light from a lamp", "Radio waves", "Sound"],
            answer: 1,
            why: "Wi-Fi is radio, like a phone or a radio station, but in different bands.",
        },
        {
            question: "Why do routers use different channels?",
            options: ["So neighbours do not get in each other's way", "To save electricity", "To make the picture sharper"],
            answer: 0,
            why: "Two devices talking on the same channel at once get in each other's way.",
        },
        {
            question: "What happens when a packet is lost?",
            options: ["The page is gone for ever", "The packet is sent again", "The router turns off"],
            answer: 1,
            why: "The receiver notices the missing number and asks for it again.",
        },
    ],
};

const GPS_SETUP = `
const SATS = [[-4.5, 2.3], [4.5, 2.6], [0.2, -2.4]]
const ME = [-0.6, 0.4]
function satParts() {
  const items = []
  SATS.forEach((p, i) => {
    items.push(["sat" + i, R(p[0], p[1], 0.7, 0.4, GOLD, 0.6)])
    items.push(["t_sat" + i, T("sat " + "ABC"[i], p[0], p[1] + 0.55, 20)])
  })
  items.push(["me", C(ME[0], ME[1], 0.14, PINK, 0.9)])
  items.push(["t_me", T("you", ME[0] + 0.6, ME[1] - 0.25, 20, PINK)])
  return items
}
function rings(k, extra) {
  const out = []
  SATS.slice(0, k).forEach((p, i) => {
    const r = Math.hypot(p[0] - ME[0], p[1] - ME[1]) + (extra || 0)
    out.push(["ring" + i, circle({ radius: r, at: p, color: [GOLD, GREEN, COLD][i] })])
  })
  return out
}
`;

export const gps: Chapter = {
    id: "gps",
    icon: "🛰️",
    title: "GPS",
    blurb: "Satellites broadcast the time. Your phone turns delays into distances and finds where circles meet.",
    edge: "oklch(0.78 0.12 90)",
    setup: GPS_SETUP,
    steps: [
        {
            caption: "About 30 GPS satellites circle the Earth. Each one carries a very exact clock and keeps broadcasting a radio message: where I am, and what time it is right now.",
            sound: "beep",
            shows: ["earth", "sat0", "me", "msg0"],
            code: `S(
  add("earth", circle({ radius: 1.8, at: [0, -3.8], color: COLD, fill: COLD, fillOpacity: 0.3 })),
  add("me", C(0, -2.0, 0.12, PINK, 0.9)),
  add("t_me", T("you", 0.9, -1.7, 20, PINK)),
  ...addAll([["sat0", R(-4.5, 2.4, 0.7, 0.4, GOLD, 0.6)], ["sat1", R(0, 3.0, 0.7, 0.4, GOLD, 0.6)], ["sat2", R(4.5, 2.4, 0.7, 0.4, GOLD, 0.6)]]),
  add("t_sat", T("satellites with atomic clocks", 0, 3.6, 22, GOLD)),
  ...[0, 1, 2].map((i) => always("msg" + i, (s, t) => {
    const from = [[-4.5, 2.4], [0, 3.0], [4.5, 2.4]][i]
    const u = ((t * 0.4 + i / 3) % 1)
    return dot({ at: [from[0] + (0 - from[0]) * u, from[1] + (-2.0 - from[1]) * u], radius: 0.1, color: GREEN })
  })),
  wait(6)
)`,
        },
        {
            caption: "Radio waves travel about 300,000 km every second, so your phone turns the delay of the message into a distance. A delay of 0.07 seconds means about 21,000 km.",
            sound: "tick",
            shows: ["sat", "path", "formula"],
            code: `S(
  add("sat", R(-4.5, 2.0, 0.7, 0.4, GOLD, 0.6)),
  add("me", C(4.5, -1.8, 0.12, PINK, 0.9)),
  add("path", D(-4.2, 1.8, 4.3, -1.7, GREEN)),
  add("t_sat", T("satellite", -4.5, 2.7, 22, GOLD)),
  add("t_me", T("you", 4.5, -2.3, 22, PINK)),
  add("formula", T("distance = time x speed of light", 0, -2.2, 28, GOLD)),
  add("t_num", T("0.07 s x 300,000 km/s = about 21,000 km", 0, -3.0, 26, GREEN)),
  play(create("path")),
  wait(2)
)`,
        },
        {
            caption: "One satellite is not enough. It only tells you that you are somewhere on a circle around it (on a sphere, in real life).",
            sound: "click",
            shows: ["sat0", "ring0"],
            code: `S(
  ...addAll(satParts().filter((p) => p[0] === "sat0" || p[0] === "t_sat0")),
  ...addAll(rings(1)),
  add("t_one", T("you are somewhere on this circle", 0, -3.4, 24, GOLD)),
  play(create("ring0")),
  wait(2)
)`,
        },
        {
            caption: "Two circles cross in two places, but a third circle meets them in only one point. That point is where you are.",
            sound: "beep",
            shows: ["ring0", "ring1", "ring2", "me"],
            code: `S(
  ...addAll(satParts()),
  ...addAll(rings(2)),
  play(create("ring2", rings(3)[2][1])),
  play(flash("me")),
  add("t_three", T("three circles meet at one point", 0, -3.5, 24, GREEN)),
  wait(2)
)`,
        },
        {
            caption: "A phone clock error of one millionth of a second would move you about 300 metres. A fourth satellite lets the phone fix its own clock.",
            sound: "tick",
            shows: ["ring0", "ring1", "ring2", "t_clock"],
            code: `S(
  ...addAll(satParts()),
  ...addAll(rings(3, 0.5)),
  add("t_clock", T("clock is wrong: the circles do not meet", 0, -3.5, 24, HOT)),
  add("t_fix", T("1 millionth of a second = 300 m", 0, 3.6, 24, GOLD)),
  play(indicate("ring0"), indicate("ring1"), indicate("ring2")),
  wait(2)
)`,
        },
    ],
    checks: [{ kind: "lab", lab: "gps" }],
    quiz: [
        {
            question: "What does a GPS satellite send?",
            options: ["A photo of the ground", "Its position and the exact time", "The weather"],
            answer: 1,
            why: "Each satellite broadcasts where it is and when the message was sent.",
        },
        {
            question: "How does your phone find its distance to a satellite?",
            options: ["Delay of the signal times the speed of light", "It measures the brightness of the satellite", "It asks a person"],
            answer: 0,
            why: "Distance = time x speed. The delay is about 0.07 seconds, a satellite is about 20,000 km away.",
        },
        {
            question: "Why does a phone need at least three satellites for a flat map position?",
            options: ["Each one is a different colour", "Three circles meet in only one point", "One is for sound"],
            answer: 1,
            why: "One circle is a line of places. Two circles cross twice. A third circle picks the right one.",
        },
    ],
};
