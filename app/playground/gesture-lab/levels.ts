// The 33 levels of Gesture Lab. Part A (17 levels): hands that talk. Part B (16 levels): teach a computer to read hands.
// Frames in Part B are made once, from the hand model with a fixed seed, so every player sees the same "recording".
import type { PoseName } from "./hand-model";
import { defaultRule, matches, runRule, wrongFrames, type Rule, type Seen } from "./rules";
import { nearMissFrame, synthFrame, type Frame, type NearMissName, type Spec } from "./synth";

export type Quiz = { q: string; options: string[]; answer: number; why: string };
export type Show = { pose: PoseName; facing: "palm" | "back"; hand?: "left" | "right"; caption: string; /** turn about the long axis, in degrees (90 is edge on) */ yaw?: number };
export type EditKey = "method" | "threshold" | "want" | "pinch" | "pinchUnit" | "pinchMax" | "count" | "thumbDir" | "thumbTol" | "minScore" | "hold" | "release";

type Base = {
    id: string;
    part: "A" | "B";
    world: number;
    title: string;
    story: string;
    hint: string;
    learned: string;
};
export type QuizLevel = Base & { kind: "quiz"; fact: string; shows: Show[]; quiz: Quiz };
export type BuildLevel = Base & {
    kind: "build";
    fact: string;
    /** which fingers are up: thumb, index, middle, ring, pinky */
    target: boolean[];
    /** the side the other person sees, when it matters */
    targetFacing?: "palm" | "back";
    start: { fingers: boolean[]; facing: "palm" | "back" };
    askFacing: boolean;
    check: Quiz;
};
export type TapStep = { prompt: string; frame: Frame; accept: number[]; show: "lines" | "numbers" };
export type TapLevel = Base & { kind: "tap"; steps: TapStep[]; check: Quiz };
export type HandedStep = { frame: Frame; ask: string; answer: "left" | "right" };
export type HandedLevel = Base & { kind: "handed"; steps: HandedStep[]; check: Quiz };
export type Sample = { frame: Frame; expect: boolean; label: string };
export type RuleLevel = Base & { kind: "rule"; samples: Sample[]; start: Rule; solution: Rule; editable: EditKey[]; check: Quiz };
export type SeqLevel = Base & { kind: "sequence"; frames: Frame[]; truth: boolean[]; slack: number; start: Rule; solution: Rule; editable: EditKey[]; check: Quiz };
export type Level = QuizLevel | BuildLevel | TapLevel | HandedLevel | RuleLevel | SeqLevel;

export const WORLDS = [
    { title: "Everyday signs", icon: "👍", part: "A", blurb: "The same hand can be kind in one country and rude in another." },
    { title: "Come here, look, luck", icon: "🍀", part: "A", blurb: "Beckoning, pointing and lucky hands." },
    { title: "Greetings and signs", icon: "🙏", part: "A", blurb: "Namaste, the wai, the horns, the shaka." },
    { title: "Counting on fingers", icon: "🔢", part: "A", blurb: "Thumb first or index first? One hand to ten?" },
    { title: "Meet the 21 points", icon: "📍", part: "B", blurb: "How a computer sees a hand: 21 points and where they are." },
    { title: "Fingers out or curled", icon: "☝️", part: "B", blurb: "Your first gesture rules, built from joint angles." },
    { title: "Pinch, count, thumb", icon: "🤏", part: "B", blurb: "Pinch, count fingers and point the thumb." },
    { title: "Steady and sure", icon: "🎯", part: "B", blurb: "Confidence and debouncing: no flicker, no false alarms." },
] as const;

// ---------- small helpers for making frames ----------
const S = (pose: PoseName, seed: number, extra: Partial<Spec> = {}) => synthFrame({ pose, ...extra }, seed);
const N = (name: NearMissName, seed: number, extra: Partial<Spec> = {}) => nearMissFrame(name, seed, extra);
const pos = (label: string, frame: Frame): Sample => ({ frame, expect: true, label });
const neg = (label: string, frame: Frame): Sample => ({ frame, expect: false, label });
/** the same two hands every time: right and left, palm and back, in turn */
const side = (i: number): Partial<Spec> => ({ hand: i % 2 ? "left" : "right", facing: i % 3 === 2 ? "back" : "palm" });

const rule = (r: Partial<Rule>): Rule => ({ ...defaultRule(), ...r });
const ANGLE = { method: "angle", threshold: 146 } as const;

// ---------- Part A: hands that talk ----------
const A: Level[] = [
    {
        id: "a01-thumbs-up",
        part: "A",
        world: 0,
        title: "Thumbs up",
        story: "A thumb pointing up. In most places it means \"good\" or \"yes\". But hands do not mean the same thing everywhere.",
        hint: "Think of a country where the thumb sign is known as a strong insult.",
        learned: "A thumbs up is friendly in much of the world, but it is a strong insult in Iran. In Germany, France and Hungary it can simply mean the number one.",
        kind: "quiz",
        fact: "thumbs-up",
        shows: [{ pose: "thumbsUp", facing: "palm", caption: "Thumbs up" }],
        quiz: { q: "In which of these places is a thumbs up an insult?", options: ["Canada", "Australia", "Iran"], answer: 2, why: "In Iran the sign is called \"bilakh\" and is described as an insult. Check local custom before you use it." },
    },
    {
        id: "a02-ok-japan",
        part: "A",
        world: 0,
        title: "The OK sign in Japan",
        story: "Thumb and index finger make a circle. Scuba divers and many English speakers read it as \"OK\".",
        hint: "Look at the circle. What round thing do you pay with?",
        learned: "In Japan the circle can mean money, because it looks like a coin.",
        kind: "quiz",
        fact: "ok-sign",
        shows: [{ pose: "ok", facing: "palm", caption: "OK sign" }],
        quiz: { q: "In Japan, what can the circle mean?", options: ["Stop", "Money, like a coin", "Come here"], answer: 1, why: "The circle looks like a coin. Context decides the meaning." },
    },
    {
        id: "a03-ok-world",
        part: "A",
        world: 0,
        title: "OK, zero or rude?",
        story: "The same circle travels badly. In some countries it is not \"OK\" at all.",
        hint: "One of these countries is a neighbour of Italy and Spain.",
        learned: "In France and Tunisia the OK sign can mean zero or worthless. In Brazil and some other countries it is rude.",
        kind: "quiz",
        fact: "ok-sign",
        shows: [{ pose: "ok", facing: "palm", caption: "OK sign" }],
        quiz: { q: "Where can the OK sign mean \"zero\" or \"worthless\"?", options: ["France", "Hawaii", "Canada"], answer: 0, why: "In France and Tunisia the circle can be read as zero." },
    },
    {
        id: "a04-v-out",
        part: "A",
        world: 0,
        title: "The friendly V",
        story: "Raise two fingers in a V. Make it so the other person sees your palm. That is victory, or peace.",
        hint: "Index and middle finger up. Tap \"Turn my hand\" so the palm faces the other person.",
        learned: "Palm out, a V sign means victory or peace. It spread in World War II and in the 1960s.",
        kind: "build",
        fact: "v-palm-out",
        target: [false, true, true, false, false],
        targetFacing: "palm",
        start: { fingers: [false, false, false, false, false], facing: "back" },
        askFacing: true,
        check: { q: "What does a palm-out V mean?", options: ["An insult everywhere", "Victory or peace", "Please be quiet"], answer: 1, why: "Palm out is victory or peace." },
    },
    {
        id: "a05-v-in",
        part: "A",
        world: 0,
        title: "The V, the other way",
        story: "Now the back of the hand faces the other person. Only the turn of the wrist has changed.",
        hint: "Think of the countries where English is spoken and the British Isles.",
        learned: "With the back of the hand to the viewer, the V sign is rude in Britain, Ireland, Australia, New Zealand and South Africa.",
        kind: "quiz",
        fact: "v-palm-in",
        shows: [{ pose: "peace", facing: "back", caption: "V sign, back of the hand to you" }],
        quiz: { q: "Where is this V sign rude?", options: ["Japan and Korea", "Britain, Ireland, Australia and New Zealand", "Brazil and Portugal"], answer: 1, why: "In those countries the palm-in V is an insult. Visitors have used it by mistake when ordering two drinks." },
    },
    {
        id: "a06-open-palm",
        part: "A",
        world: 0,
        title: "Wave or push?",
        story: "An open hand waves hello. But how it moves and where it points matters.",
        hint: "In Greece, the push has a name that starts with m.",
        learned: "A gentle wave is friendly almost everywhere. In Greece, thrusting an open palm towards someone's face is the \"moutza\", a strong insult.",
        kind: "quiz",
        fact: "open-palm",
        shows: [{ pose: "open", facing: "palm", caption: "Open hand" }],
        quiz: { q: "What is the Greek \"moutza\"?", options: ["A greeting for friends", "A way to count to five", "An open palm pushed towards a face, an insult"], answer: 2, why: "It is a strong insult. A calm wave is fine." },
    },
    {
        id: "a07-beckon",
        part: "A",
        world: 1,
        title: "Come here",
        story: "To call someone over, people curl a finger towards themselves, palm up. Or do they?",
        hint: "In East Asia the hand turns over.",
        learned: "In Japan, China and many parts of Asia, people call others with the palm down and the fingers scooping. Beckoning a person with one finger, palm up, is rude in some places. It is how people call animals.",
        kind: "quiz",
        fact: "beckon",
        shows: [{ pose: "beckon", facing: "palm", caption: "A curling finger" }],
        quiz: { q: "In Japan and China, how do people usually call someone over?", options: ["Palm up, one finger curling", "Palm down, fingers scooping towards the body", "Clapping once"], answer: 1, why: "Palm down with the fingers waving towards the body is the usual way." },
    },
    {
        id: "a08-pointing",
        part: "A",
        world: 1,
        title: "Point politely",
        story: "Pointing is useful. But a finger pointed straight at a person feels sharp in many places.",
        hint: "A whole hand feels softer than one finger.",
        learned: "In parts of Asia and Africa, pointing a finger at a person can be rude. An open hand is politer. Pointing at objects is usually fine.",
        kind: "quiz",
        fact: "pointing",
        shows: [{ pose: "one", facing: "palm", caption: "Pointing" }],
        quiz: { q: "What is a politer way to show someone where to go in many parts of Asia?", options: ["Wave faster", "Use a whole open hand", "Point with two fingers"], answer: 1, why: "An open hand is gentler than a single finger." },
    },
    {
        id: "a09-fig",
        part: "A",
        world: 1,
        title: "The fig",
        story: "A fist with the thumb poking between two fingers. Same shape, very different meanings.",
        hint: "Amulets of this hand are sold as charms in Portugal.",
        learned: "In Portugal and Brazil the \"figa\" is a good-luck charm against the evil eye. In Turkey, Russia and several other countries it is rude. Elsewhere it is a children's \"I've got your nose\" game.",
        kind: "quiz",
        fact: "fig",
        shows: [{ pose: "fig", facing: "palm", caption: "The fig" }],
        quiz: { q: "In Portugal and Brazil, what is the \"figa\" hand?", options: ["A sign of bad luck", "A way to say nine", "A good-luck charm"], answer: 2, why: "Figa charms protect against the evil eye. In other countries the same hand is rude." },
    },
    {
        id: "a10-crossed",
        part: "A",
        world: 1,
        title: "Fingers crossed",
        story: "Cross the middle finger over the index finger to wish for luck.",
        hint: "It is a country in South-East Asia.",
        learned: "Crossed fingers wish luck in English-speaking countries. In Vietnam the gesture is considered rude. In German-speaking countries it can suggest lying, and people press their thumbs for luck.",
        kind: "quiz",
        fact: "crossed",
        shows: [{ pose: "crossed", facing: "palm", caption: "Fingers crossed" }],
        quiz: { q: "Where is crossing your fingers considered rude?", options: ["Canada", "Vietnam", "Ireland"], answer: 1, why: "In Vietnam it is seen as rude, especially towards another person." },
    },
    {
        id: "a11-wai",
        part: "A",
        world: 2,
        title: "Namaste and the wai",
        story: "Two palms pressed together, with a small bow. People use it to greet, to thank and to say sorry.",
        hint: "Respect goes up with the hands.",
        learned: "The wai in Thailand and namaste in India come from the same old palms-together gesture. In Thailand, the higher the hands and the lower the bow, the more respect.",
        kind: "quiz",
        fact: "wai",
        shows: [{ pose: "open", facing: "palm", hand: "right", caption: "Palms together, seen from the side", yaw: 80 }],
        quiz: { q: "In the Thai wai, what does holding the hands higher show?", options: ["You are angry", "You want to buy something", "More respect"], answer: 2, why: "Higher hands and a lower bow show more respect." },
    },
    {
        id: "a12-horns",
        part: "A",
        world: 2,
        title: "The horns",
        story: "Index and little finger up. At a rock concert it means \"rock on\".",
        hint: "Think of who the hand is pointed at.",
        learned: "The horns are a charm against bad luck in Italy when pointed down. Pointed up or at a person in Italy, Spain, Portugal, Greece and some other countries, it can be an insult.",
        kind: "quiz",
        fact: "horns",
        shows: [{ pose: "rock", facing: "palm", caption: "The horns" }],
        quiz: { q: "Pointed at a person in Italy or Spain, the horns can be...", options: ["Good luck", "An insult", "The number two"], answer: 1, why: "Aimed at someone, the sign can be an insult. Pointed down it is a charm." },
    },
    {
        id: "a13-shaka",
        part: "A",
        world: 2,
        title: "The shaka",
        story: "Thumb and little finger out, the middle three curled, and a little shake.",
        hint: "Think of surfers and islands.",
        learned: "The shaka is a friendly sign from Hawaii: hang loose, thanks, hello. Held to the ear in North America it means \"call me\". In China the same hand is the number six.",
        kind: "quiz",
        fact: "shaka",
        shows: [{ pose: "call", facing: "palm", caption: "Shaka" }],
        quiz: { q: "Where is this the friendly \"hang loose\" sign?", options: ["Hawaii", "Greece", "Thailand"], answer: 0, why: "The shaka is Hawaiian." },
    },
    {
        id: "a14-purse",
        part: "A",
        world: 2,
        title: "The hand purse",
        story: "All the fingertips pinched together, pointing up, and moved up and down.",
        hint: "A question you might ask when you are puzzled.",
        learned: "In Italy this gesture can mean \"What do you want?\" or \"What are you saying?\". Italians use many named hand gestures.",
        kind: "quiz",
        fact: "purse",
        shows: [{ pose: "purse", facing: "palm", caption: "Pinched fingers" }],
        quiz: { q: "In Italy, this hand moved up and down can ask...", options: ["Thank you", "What do you want?", "Goodbye"], answer: 1, why: "It is a question, said with the hand." },
    },
    {
        id: "a15-count-two",
        part: "A",
        world: 3,
        title: "Two, the German way",
        story: "A German friend orders two drinks. Germans, French and many others start counting with the thumb. Show \"two\" that way.",
        hint: "The first finger is the thumb. The second is the index finger.",
        learned: "In Germany and France counting starts with the thumb, so thumb and index finger make two. In the US it starts with the index finger, so index and middle make two. In the UK both are used.",
        kind: "build",
        fact: "count-two",
        target: [true, true, false, false, false],
        start: { fingers: [false, true, true, false, false], facing: "palm" },
        askFacing: false,
        check: { q: "Which finger do Germans start counting with?", options: ["The index finger", "The thumb", "The little finger"], answer: 1, why: "The thumb is one." },
    },
    {
        id: "a16-count-six",
        part: "A",
        world: 3,
        title: "Six with one hand",
        story: "In China, numbers up to ten can be shown with one hand. One to five is easy. Six has its own sign: thumb and little finger.",
        hint: "Think of the shaka.",
        learned: "Chinese one-hand counting: 6 is thumb and little finger out. 8 is an L of thumb and index finger in northern China. 9 is a hooked index finger. 10 is a fist or crossed index fingers. Signs for 7 to 10 differ by region.",
        kind: "build",
        fact: "count-china",
        target: [true, false, false, false, true],
        start: { fingers: [false, false, false, false, false], facing: "palm" },
        askFacing: false,
        check: { q: "In northern China, which hand shows eight?", options: ["Thumb and index finger in an L", "Index and middle finger", "Only the little finger"], answer: 0, why: "The L shape of thumb and index finger is eight." },
    },
    {
        id: "a17-count-japan",
        part: "A",
        world: 3,
        title: "Folding to count",
        story: "In Japan, people counting for themselves start with an open hand and fold fingers down, thumb first. You have folded three fingers: thumb, index and middle. Show your hand.",
        hint: "Which two fingers are still up?",
        learned: "When counting for yourself in Japan you fold the thumb first, so a closed fist means five. To show a number to someone else, index finger up is one, like English speakers.",
        kind: "build",
        fact: "count-japan",
        target: [false, false, false, true, true],
        start: { fingers: [true, true, true, true, true], facing: "palm" },
        askFacing: false,
        check: { q: "Counting by folding in Japan, what does a closed fist mean?", options: ["Zero", "Ten", "Five"], answer: 2, why: "Five fingers folded, one at a time." },
    },
];

// ---------- Part B: teach a computer to read hands ----------
const tapFrame = (pose: PoseName, seed: number, extra: Partial<Spec> = {}) => S(pose, seed, { scale: 0.3, cx: 0.5, cy: 0.6, rollJitter: 8, ...extra });

const argMin = (f: Frame, pick: (p: { x: number; y: number; z: number }) => number) => {
    let best = 0;
    f.landmarks.forEach((p, i) => {
        if (pick(p) < pick(f.landmarks[best])) best = i;
    });
    return best;
};

const B: Level[] = [
    {
        id: "b01-meet-points",
        part: "B",
        world: 4,
        title: "Meet the points",
        story: "A hand tracker gives you 21 points for each hand. Point 0 is the wrist. Each finger has 4 points. Tap the point I ask for.",
        hint: "The thumb has points 1 to 4, the index finger 5 to 8. The tip is the last point of a finger.",
        learned: "MediaPipe's Hand Landmarker: 0 wrist, 1-4 thumb, 5-8 index, 9-12 middle, 13-16 ring, 17-20 little finger. The tip is the 4th point of each finger.",
        kind: "tap",
        steps: [
            { prompt: "Tap the wrist.", frame: tapFrame("open", 101, { hand: "right", facing: "palm" }), accept: [0], show: "lines" },
            { prompt: "Tap the tip of the thumb.", frame: tapFrame("open", 102, { hand: "left", facing: "palm" }), accept: [4], show: "lines" },
            { prompt: "Tap the tip of the index finger.", frame: tapFrame("peace", 103, { hand: "right", facing: "palm" }), accept: [8], show: "lines" },
        ],
        check: { q: "How many points does the Hand Landmarker give for one hand?", options: ["21", "5", "42"], answer: 0, why: "21 points: the wrist and 4 on each of 5 fingers." },
    },
    {
        id: "b02-numbers",
        part: "B",
        world: 4,
        title: "Point numbers",
        story: "Now by number. Each finger starts at its knuckle: the thumb at 1, then 5, 9, 13 and 17.",
        hint: "Count in fours: 5, 9, 13, 17 are the knuckles (MCP). Add 3 for the tip.",
        learned: "A finger's tip is its first point plus 3: index 5+3=8, middle 9+3=12, ring 13+3=16, little finger 17+3=20. The middle joint (PIP) is first plus 1.",
        kind: "tap",
        steps: [
            { prompt: "Tap point 12.", frame: tapFrame("four", 111, { hand: "right", facing: "palm" }), accept: [12], show: "lines" },
            { prompt: "Tap point 17.", frame: tapFrame("three", 112, { hand: "left", facing: "palm" }), accept: [17], show: "lines" },
            { prompt: "Tap point 6.", frame: tapFrame("peace", 113, { hand: "right", facing: "palm" }), accept: [6], show: "lines" },
            { prompt: "Tap point 20.", frame: tapFrame("rock", 114, { hand: "left", facing: "palm" }), accept: [20], show: "lines" },
        ],
        check: { q: "Which point is the tip of the ring finger?", options: ["16", "13", "15"], answer: 0, why: "The ring finger starts at 13. 13 + 3 = 16." },
    },
    {
        id: "b03-coordinates",
        part: "B",
        world: 4,
        title: "Where is it in the picture?",
        story: "Each point has x, y and z. x and y are between 0 and 1 across the picture. y grows downwards: 0 is the top. Find the extreme points.",
        hint: "Smallest y means highest in the picture. Largest x means furthest to the right.",
        learned: "Landmarks are normalised: x and y are 0..1 across the picture, so they do not depend on the picture size. y grows downwards. z is depth, about the same scale as x, and smaller means closer to the camera.",
        kind: "tap",
        steps: (() => {
            const a = tapFrame("fist", 121, { hand: "right", facing: "palm", roll: 30, rollJitter: 3 });
            const b = tapFrame("peace", 122, { hand: "left", facing: "palm", roll: -50, rollJitter: 3 });
            const c = tapFrame("rock", 123, { hand: "right", facing: "back", roll: 20, rollJitter: 3 });
            return [
                { prompt: "Tap the point with the smallest y: the highest point in the picture.", frame: a, accept: [argMin(a, (p) => p.y)], show: "lines" as const },
                { prompt: "Tap the point with the largest x: the furthest to the right.", frame: b, accept: [argMin(b, (p) => -p.x)], show: "lines" as const },
                { prompt: "Tap the point with the largest y: the lowest in the picture.", frame: c, accept: [argMin(c, (p) => -p.y)], show: "lines" as const },
            ];
        })(),
        check: { q: "In the picture, what does y = 0 mean?", options: ["The bottom edge", "The top edge", "The middle"], answer: 1, why: "y grows downwards, so 0 is the top." },
    },
    {
        id: "b04-mirror",
        part: "B",
        world: 4,
        title: "Left or right? Selfie view",
        story: "These pictures are mirrored, like a selfie. The palm faces the camera. Is it the person's left or right hand?",
        hint: "In a mirrored picture with the palm to the camera, a right hand has its thumb on the left of the picture.",
        learned: "A mirror swaps left and right in the picture. With the palm to the camera in a mirrored picture, the person's right hand has its thumb on the left side of the picture.",
        kind: "handed",
        steps: [0, 1, 2, 3].map((i) => {
            const hand: "left" | "right" = i % 2 ? "left" : "right";
            return { frame: S(i % 2 ? "four" : "peace", 131 + i, { hand, facing: "palm", mirrored: true, scale: 0.3, cy: 0.6, cx: 0.5, rollJitter: 6 }), ask: "Mirrored picture, palm to the camera. Which hand is it?", answer: hand };
        }),
        check: { q: "You mirror a picture. What happens to a right hand?", options: ["It looks like a left hand", "It turns upside down", "Nothing"], answer: 0, why: "A mirror swaps left and right." },
    },
    {
        id: "b05-raw-label",
        part: "B",
        world: 4,
        title: "The label can be swapped",
        story: "MediaPipe guesses the hand label as if the picture were a selfie mirror. These pictures are straight from the camera, not mirrored. Read the label, then say which hand it really is.",
        hint: "If the picture is not mirrored, swap the label: \"Left\" means a right hand.",
        learned: "MediaPipe assumes a mirrored picture. For a raw, unmirrored camera frame its Left and Right are swapped, so swap them back. A mirrored video shown on screen is only for display: the model sees the raw frame.",
        kind: "handed",
        steps: [0, 1, 2, 3].map((i) => {
            const hand: "left" | "right" = i === 1 || i === 2 ? "left" : "right";
            const frame = S(i % 2 ? "three" : "peace", 141 + i, { hand, facing: i < 2 ? "palm" : "back", mirrored: false, scale: 0.3, cy: 0.6, cx: 0.5, rollJitter: 6 });
            return { frame, ask: `MediaPipe says "${frame.label}". The picture is not mirrored. Which hand is it really?`, answer: hand };
        }),
        check: { q: "A raw camera picture gets the label \"Left\". Whose hand is it?", options: ["A left hand", "A right hand", "It cannot be known"], answer: 1, why: "The label is swapped for unmirrored pictures." },
    },
    {
        id: "b06-index-out",
        part: "B",
        world: 5,
        title: "Pointing hand",
        story: "Your first rule: detect a pointing hand. The index finger is out and the other fingers are curled. Look at the recording and make the rule say yes only for pointing.",
        hint: "Set index to \"out\" and middle, ring and pinky to \"curled\". Then press Run.",
        learned: "A rule is a list of conditions that all have to be true. Start with what is out and what is curled.",
        kind: "rule",
        samples: [
            pos("pointing", S("one", 201, { ...side(0), rollJitter: 4 })),
            pos("pointing", S("one", 202, { ...side(1), rollJitter: 4 })),
            pos("pointing", S("one", 203, { ...side(2), rollJitter: 4 })),
            neg("fist", S("fist", 204, { ...side(0), rollJitter: 4 })),
            neg("open hand", S("open", 205, { ...side(1), rollJitter: 4 })),
            neg("peace sign", S("peace", 206, { ...side(0), rollJitter: 4 })),
            neg("fist", S("fist", 207, { ...side(1), rollJitter: 4 })),
        ],
        start: rule({ method: "height" }),
        solution: rule({ method: "height", want: ["any", "out", "curled", "curled", "curled"] }),
        editable: ["want"],
        check: { q: "Why do we also check that the other fingers are curled?", options: ["So an open hand does not count as pointing", "To make the rule slower", "Because the thumb is shy"], answer: 0, why: "Without it, an open hand also has the index finger out." },
    },
    {
        id: "b07-turned-hand",
        part: "B",
        world: 5,
        title: "A turned hand",
        story: "Now the hands are turned on their side. \"The fingertip is higher than the joint\" does not work any more. Switch to a method that does not care about the turn.",
        hint: "Try the \"angle\" method: the bend of the middle joint is the same however the hand is turned.",
        learned: "Compare things inside the hand (angles, distances), not positions in the picture. A bend angle at a joint stays the same when the hand turns.",
        kind: "rule",
        samples: [
            pos("pointing, turned", S("one", 211, { hand: "right", facing: "palm", roll: 90, rollJitter: 8 })),
            pos("pointing, upside down", S("one", 212, { hand: "left", facing: "palm", roll: 180, rollJitter: 8 })),
            pos("pointing, turned", S("one", 213, { hand: "right", facing: "back", roll: -80, rollJitter: 8 })),
            neg("fist, turned", S("fist", 214, { hand: "right", facing: "palm", roll: 90, rollJitter: 8 })),
            neg("open hand, turned", S("open", 215, { hand: "left", facing: "palm", roll: -90, rollJitter: 8 })),
            neg("fist, upside down", S("fist", 216, { hand: "left", facing: "back", roll: 170, rollJitter: 8 })),
            neg("peace sign, turned", S("peace", 217, { hand: "right", facing: "palm", roll: 110, rollJitter: 8 })),
        ],
        start: rule({ method: "height", want: ["any", "out", "curled", "curled", "curled"] }),
        solution: rule({ ...ANGLE, want: ["any", "out", "curled", "curled", "curled"] }),
        editable: ["method"],
        check: { q: "Which measure stays the same when the hand turns?", options: ["The height in the picture", "The angle at a joint", "The x position"], answer: 1, why: "Angles inside the hand do not change when it turns." },
    },
    {
        id: "b08-angle",
        part: "B",
        world: 5,
        title: "How straight is straight?",
        story: "A finger is \"out\" when the bend at its middle joint is near 180°. Half-bent fingers are not pointing. Tune the angle: the smallest angle that still counts as straight.",
        hint: "Straight is about 180°. A relaxed half-bent finger is about 130°. Pick a number between.",
        learned: "A threshold splits \"out\" from \"curled\". Too low and half-bent fingers count. Too high and real straight fingers get missed because of noise. Test on recorded frames to choose.",
        kind: "rule",
        samples: [
            pos("straight finger", S("one", 221, { ...side(0), rollJitter: 15 })),
            pos("straight finger", S("one", 222, { ...side(1), rollJitter: 15 })),
            pos("straight finger", S("one", 223, { ...side(2), rollJitter: 15 })),
            pos("straight finger", S("one", 224, { ...side(3), rollJitter: 15 })),
            neg("half-bent finger", N("oneHalfIndex", 225, side(0))),
            neg("half-bent finger", N("oneHalfIndex", 226, side(1))),
            neg("half-bent finger", N("oneHalfIndex", 227, side(2))),
            neg("fist", S("fist", 228, side(3))),
        ],
        start: rule({ ...ANGLE, threshold: 90, want: ["any", "out", "curled", "curled", "curled"] }),
        solution: rule({ ...ANGLE, threshold: 146, want: ["any", "out", "curled", "curled", "curled"] }),
        editable: ["threshold"],
        check: { q: "The threshold is set too low (90°). What goes wrong?", options: ["Half-bent fingers count as out", "Straight fingers are missed", "Nothing"], answer: 0, why: "A half-bent finger is above 90°, so it counts as out." },
    },
    {
        id: "b09-hand-size",
        part: "B",
        world: 5,
        title: "Near and far hands",
        story: "Pinch: thumb tip and index tip touching. Some hands are close to the camera and big, some are far and small. A gap measured in the picture is not fair to both. Measure it in hand sizes instead.",
        hint: "Switch the unit to \"hand size\" and set a small number, like 0.3.",
        learned: "Divide distances by the size of the hand (wrist to middle knuckle). Then the same pinch gives the same number near or far from the camera.",
        kind: "rule",
        samples: [
            pos("big pinch, near", S("pinch", 231, { ...side(0), scale: 0.46, noise: 0.04 })),
            pos("big pinch, near", S("pinch", 232, { ...side(1), scale: 0.46, noise: 0.04 })),
            pos("small pinch, far", S("pinch", 233, { ...side(0), scale: 0.07 })),
            pos("small pinch, far", S("pinch", 234, { ...side(1), scale: 0.07 })),
            neg("loose, far", N("loosePinch", 235, { ...side(0), scale: 0.07 })),
            neg("loose, far", N("loosePinch", 236, { ...side(1), scale: 0.07 })),
            neg("open hand, near", S("open", 237, { ...side(0), scale: 0.4 })),
        ],
        start: rule({ ...ANGLE, pinch: "yes", pinchUnit: "image", pinchMax: 0.05 }),
        solution: rule({ ...ANGLE, pinch: "yes", pinchUnit: "hand", pinchMax: 0.25 }),
        editable: ["pinchUnit", "pinchMax"],
        check: { q: "Why divide by the hand size?", options: ["So near and far hands give the same number", "To make numbers bigger", "Because z is missing"], answer: 0, why: "The picture size of a hand changes with distance. The ratio does not." },
    },
    {
        id: "b10-pinch-limit",
        part: "B",
        world: 5,
        title: "How close is a pinch?",
        story: "Now the gap is measured in hand sizes. Find the right limit: close enough to count as touching, but not a loose almost-pinch.",
        hint: "A real pinch has a gap near 0.1 hand sizes. A loose one is around 0.4.",
        learned: "A threshold sits between the two groups. Too loose (0.9) and loose hands count. Too strict (0.01) and noise makes real pinches fail.",
        kind: "rule",
        samples: [
            pos("pinch", S("pinch", 241, side(0))),
            pos("pinch", S("pinch", 242, side(1))),
            pos("pinch", S("pinch", 243, side(2))),
            pos("pinch", S("pinch", 244, side(3))),
            neg("loose pinch", N("loosePinch", 245, side(0))),
            neg("loose pinch", N("loosePinch", 246, side(1))),
            neg("loose pinch", N("loosePinch", 247, side(2))),
            neg("open hand", S("open", 248, side(1))),
        ],
        start: rule({ ...ANGLE, pinch: "yes", pinchUnit: "hand", pinchMax: 0.9 }),
        solution: rule({ ...ANGLE, pinch: "yes", pinchUnit: "hand", pinchMax: 0.25 }),
        editable: ["pinchMax"],
        check: { q: "The limit is 0.01 hand sizes. What goes wrong?", options: ["Noise stops real pinches from counting", "Everything counts as a pinch", "Nothing"], answer: 0, why: "Landmarks wobble a little, so a real pinch is never exactly zero." },
    },
    {
        id: "b11-count",
        part: "B",
        world: 6,
        title: "Count the fingers",
        story: "Make the rule say yes only when exactly three fingers are out. It does not matter which three.",
        hint: "Set \"exactly\" to 3. The fingers method is already set up.",
        learned: "Counting fingers is just counting how many finger tests say \"out\". Thumb included, so thumb, index and middle also make 3.",
        kind: "rule",
        samples: [
            pos("index, middle, ring", S("three", 251, side(0))),
            pos("index, middle, ring", S("three", 252, side(1))),
            pos("thumb, index, middle", S("thumbThree", 253, side(2))),
            pos("thumb, index, middle", S("thumbThree", 254, side(3))),
            neg("two fingers", S("peace", 255, side(0))),
            neg("four fingers", S("four", 256, side(1))),
            neg("five fingers", S("open", 257, side(2))),
            neg("one finger", S("one", 258, side(3))),
            neg("fist", S("fist", 259, side(0))),
        ],
        start: rule({ ...ANGLE }),
        solution: rule({ ...ANGLE, count: 3 }),
        editable: ["count"],
        check: { q: "Does the thumb count as a finger here?", options: ["Yes, if it is out", "Never", "Only on the left hand"], answer: 0, why: "A thumb that is out adds one." },
    },
    {
        id: "b12-thumb-up",
        part: "B",
        world: 6,
        title: "Thumbs up, not down",
        story: "Only the thumb is out. But which way does it point? Make the rule say yes for thumbs up, and no for thumbs down or a thumb pointing sideways.",
        hint: "Set the direction to \"up\" and keep the allowed turn small, like 35°.",
        learned: "The thumb direction is the line from point 2 to point 4. Compare its angle with \"up\". Allow some turn for a natural hand, but not too much.",
        kind: "rule",
        samples: [
            pos("thumbs up", S("thumbsUp", 261, side(0))),
            pos("thumbs up", S("thumbsUp", 262, side(1))),
            pos("thumbs up", S("thumbsUp", 263, side(2))),
            pos("thumbs up", S("thumbsUp", 264, side(3))),
            neg("thumbs down", S("thumbsDown", 265, side(0))),
            neg("thumbs down", S("thumbsDown", 266, side(1))),
            neg("thumb sideways", N("thumbSideways", 267, side(0))),
            neg("thumb sideways", N("thumbSideways", 268, side(1))),
            neg("fist", S("fist", 269, side(0))),
        ],
        start: rule({ ...ANGLE, want: ["out", "curled", "curled", "curled", "curled"] }),
        solution: rule({ ...ANGLE, want: ["out", "curled", "curled", "curled", "curled"], thumbDir: "up", thumbTol: 35 }),
        editable: ["thumbDir", "thumbTol"],
        check: { q: "The allowed turn is 180°. What happens?", options: ["Thumbs down counts too", "Nothing counts", "Only the left hand works"], answer: 0, why: "With 180° every direction is allowed." },
    },
    {
        id: "b13-ok-or-pinch",
        part: "B",
        world: 6,
        title: "OK or pinch?",
        story: "In an OK sign the thumb and index finger touch, and the other three fingers stay out. In a pinch they are curled. Make the rule say yes only for the OK sign.",
        hint: "Middle, ring and pinky must be \"out\".",
        learned: "Combine conditions: touching tips AND other fingers out. Rules can be built from simple parts.",
        kind: "rule",
        samples: [
            pos("OK sign", S("ok", 271, side(0))),
            pos("OK sign", S("ok", 272, side(1))),
            pos("OK sign", S("ok", 273, side(2))),
            pos("OK sign", S("ok", 274, side(3))),
            neg("pinch", S("pinch", 275, side(0))),
            neg("pinch", S("pinch", 276, side(1))),
            neg("open hand", S("open", 277, side(2))),
            neg("fist", S("fist", 278, side(0))),
        ],
        start: rule({ ...ANGLE, pinch: "yes", pinchUnit: "hand", pinchMax: 0.25 }),
        solution: rule({ ...ANGLE, pinch: "yes", pinchUnit: "hand", pinchMax: 0.25, want: ["any", "any", "out", "out", "out"] }),
        editable: ["want", "pinch"],
        check: { q: "Which fingers separate an OK sign from a pinch?", options: ["Middle, ring and pinky", "Only the thumb", "Only the wrist"], answer: 0, why: "They are out in an OK sign and curled in a pinch." },
    },
    {
        id: "b14-confidence",
        part: "B",
        world: 7,
        title: "How sure is the tracker?",
        story: "Each frame comes with a score from 0 to 1: how sure the tracker is that it sees a hand. Some frames are blurry. Ignore those.",
        hint: "Raise the minimum score above the blurry frames but below the good ones.",
        learned: "A confidence threshold throws away shaky frames. If you set it too high you also throw away good ones.",
        kind: "rule",
        samples: [
            pos("clear pointing", S("one", 281, { ...side(0), score: 0.95 })),
            pos("clear pointing", S("one", 282, { ...side(1), score: 0.9 })),
            pos("clear pointing", S("one", 283, { ...side(2), score: 0.88 })),
            pos("clear pointing", S("one", 284, { ...side(3), score: 0.93 })),
            neg("blurry (score 0.3)", S("one", 285, { ...side(0), score: 0.3, noise: 0.012 })),
            neg("blurry (score 0.45)", S("one", 286, { ...side(1), score: 0.45, noise: 0.012 })),
            neg("blurry (score 0.55)", S("one", 287, { ...side(2), score: 0.55, noise: 0.012 })),
            neg("no hand (score 0.1)", S("one", 288, { ...side(3), score: 0.1, noise: 0.012 })),
        ],
        start: rule({ ...ANGLE, want: ["any", "out", "curled", "curled", "curled"] }),
        solution: rule({ ...ANGLE, want: ["any", "out", "curled", "curled", "curled"], minScore: 0.7 }),
        editable: ["minScore"],
        check: { q: "The minimum score is 0.99. What goes wrong?", options: ["Good frames are thrown away", "Blurry frames get in", "Nothing"], answer: 0, why: "Almost no frame is that sure." },
    },
    (() => {
        const { frames, truth } = peaceRecording(301, false);
        return {
            id: "b15-steady",
            part: "B",
            world: 7,
            title: "Steady, no flicker",
            story: "Real tracking flickers. For a frame or two the hand is missed, and sometimes a wrong pose shows up for a moment. The rule is ready: the peace sign. Make the output steady with \"hold\" and \"release\" frames.",
            hint: "Hold: how many frames in a row before turning on. Release: how many frames in a row before turning off. Try 4 and 4.",
            learned: "Debouncing: switch on only after the rule is true for N frames in a row, and off after it is false for N frames in a row. A bigger N is steadier but slower.",
            kind: "sequence" as const,
            frames,
            truth,
            slack: 5,
            start: rule({ ...ANGLE, want: ["any", "out", "out", "curled", "curled"] }),
            solution: rule({ ...ANGLE, want: ["any", "out", "out", "curled", "curled"], holdFrames: 4, releaseFrames: 4 }),
            editable: ["hold", "release"] as EditKey[],
            check: { q: "A bigger hold number makes the gesture...", options: ["Steadier but slower to start", "Faster and steadier", "Impossible to detect"], answer: 0, why: "More frames to wait means more delay." },
        };
    })(),
    (() => {
        const { frames, truth } = peaceRecording(401, true);
        return {
            id: "b16-final",
            part: "B",
            world: 7,
            title: "Your peace-sign detector",
            story: "Last build. Make a detector for the peace sign (index and middle out, ring and pinky curled). The hands are turned, the tracker flickers and some frames are blurry. Use everything you learned.",
            hint: "Fingers: index and middle out, ring and pinky curled. Use the angle method. Raise the minimum score. Hold and release near 4.",
            learned: "A real detector is a stack: a good finger test, sensible thresholds, a confidence gate and a debouncer. You can run your rules on your own hand in live mode.",
            kind: "sequence" as const,
            frames,
            truth,
            slack: 5,
            start: rule({ method: "height", threshold: 90, pinch: "any", holdFrames: 1, releaseFrames: 1 }),
            solution: rule({ ...ANGLE, want: ["any", "out", "out", "curled", "curled"], minScore: 0.7, holdFrames: 4, releaseFrames: 4 }),
            editable: ["method", "threshold", "want", "minScore", "hold", "release"] as EditKey[],
            check: { q: "Which part throws away blurry frames?", options: ["The minimum score", "The hold frames", "The thumb direction"], answer: 0, why: "The score is how sure the tracker is." },
        };
    })(),
];

/**
 * A recording of 70 frames: a peace sign shown twice (frames 10-31 and 44-61), a fist in between. The hand flickers:
 * 1 or 2 missed frames while it is shown, and 1 or 2 wrong frames while it is not. With `hard`, the hand is also turned
 * and 3 blurry look-alike frames (low score) show up while it is not shown.
 */
function peaceRecording(seed: number, hard: boolean): { frames: Frame[]; truth: boolean[] } {
    const N_FRAMES = 70;
    const truth = Array.from({ length: N_FRAMES }, (_, i) => (i >= 10 && i < 32) || (i >= 44 && i < 62));
    const dropouts = new Set([16, 17, 24, 52]);
    const blips = new Set([3, 36, 37, 66, 67]);
    const blurry = new Set([38, 39, 40]);
    // other hands that are close to a peace sign but are not: one finger, or four fingers
    const lookalike = new Map<number, PoseName>([[7, "one"], [8, "one"], [9, "one"], [32, "one"], [33, "one"], [34, "one"], [41, "four"], [42, "four"], [43, "four"], [63, "four"], [64, "four"], [65, "four"]]);
    const frames = truth.map((t, i) => {
        const roll = hard ? 120 * Math.sin(i / 4.5) : 0;
        const common: Partial<Spec> = { hand: "right", facing: "palm", roll, rollJitter: 4, scale: 0.3 };
        if (t) return dropouts.has(i) ? N("halfFist", seed + i, common) : S("peace", seed + i, common);
        if (hard && blurry.has(i)) return S("peace", seed + i, { ...common, score: 0.3, noise: 0.012 });
        const other = lookalike.get(i);
        if (other) return S(other, seed + i, common);
        return blips.has(i) ? S("peace", seed + i, common) : S("fist", seed + i, common);
    });
    return { frames, truth };
}

export const LEVELS: Level[] = [...A, ...B];

// ---------- checking an answer ----------
/** Does a set of fingers (and the side we see) solve a build level? Wrong fingers or the wrong side do not. */
export function buildSolved(l: BuildLevel, fingers: boolean[], facing: "palm" | "back"): boolean {
    if (fingers.length !== 5 || fingers.some((f, i) => f !== l.target[i])) return false;
    return !l.askFacing || facing === l.targetFacing;
}
export function tapSolved(step: TapStep, id: number): boolean {
    return step.accept.includes(id);
}
export function handedSolved(step: HandedStep, said: "left" | "right"): boolean {
    return step.answer === said;
}
/** For each sample: does the rule give the expected answer? */
export function sampleResults(l: RuleLevel, r: Rule): boolean[] {
    return l.samples.map((s) => matches(r, { landmarks: s.frame.landmarks, score: s.frame.score }) === s.expect);
}
export const ruleSolved = (l: RuleLevel, r: Rule) => sampleResults(l, r).every(Boolean);
/** For a recording: the frames where the steady output is wrong (empty means solved) */
export function sequenceWrong(l: SeqLevel, r: Rule): number[] {
    return wrongFrames(runRule(r, l.frames as Seen[]), l.truth, l.slack);
}
export const sequenceSolved = (l: SeqLevel, r: Rule) => sequenceWrong(l, r).length === 0;

/** Stars: 3 for no mistakes, 2 for up to 2, otherwise 1 */
export const starsFor = (mistakes: number) => (mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1);
