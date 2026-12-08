// Body Quest worlds and levels. Plain data, no React.
// Facts come from ./data.ts (see the "Checked against" list there).

export type SceneId = "body" | "tract" | "face" | "eye" | "loop" | "list";
/** Size of each scene's drawing (SVG viewBox). Slots use the same units. */
export const SCENES: Record<SceneId, { w: number; h: number }> = {
    body: { w: 200, h: 340 },
    tract: { w: 200, h: 340 },
    face: { w: 240, h: 260 },
    eye: { w: 320, h: 230 },
    loop: { w: 300, h: 230 },
    list: { w: 1, h: 1 },
};

export type Item = { id: string; label: string; icon: string };
export type Slot = { id: string; label: string; x?: number; y?: number; showLabel?: boolean };
export type Opts = [string, string, string];

type Base = { id: string; world: number; title: string; story: string; hint: string; tip: string };
export type AssignLevel = Base & {
    kind: "assign";
    scene: SceneId;
    capacity: "one" | "many";
    items: Item[];
    slots: Slot[];
    /** item id -> slot id */
    answer: Record<string, string>;
};
export type ChoiceQ = { q: string; options: Opts; answer: 0 | 1 | 2 };
export type ChoicesLevel = Base & { kind: "choices"; questions: ChoiceQ[] };
export type JourneyStop = { id: string; name: string; icon: string; x: number; y: number; q: string; options: Opts; answer: 0 | 1 | 2 };
export type JourneyLevel = Base & { kind: "journey"; stops: JourneyStop[] };
export type JointLevel = Base & { kind: "joint"; joint: "knee" | "shoulder"; goals: { axis: string; reach: number }[]; question: string; options: Opts; answer: 0 | 1 | 2 };
export type MuscleLevel = Base & { kind: "muscle"; dir: "bend" | "straighten"; start: number; goal: number };
export type BreathLevel = Base & { kind: "breath"; dir: "in" | "out"; start: number; goal: number };
export type ExerciseLevel = Base & { kind: "exercise"; breaths: number };
export type PulseLevel = Base & { kind: "pulse"; bpm: number };
export type ActivityLevel = Base & { kind: "activity"; start: string; minBpm?: number; maxBpm?: number };
export type ReactionLevel = Base & { kind: "reaction"; goalMs: number };
export type Level = AssignLevel | ChoicesLevel | JourneyLevel | JointLevel | MuscleLevel | BreathLevel | ExerciseLevel | PulseLevel | ActivityLevel | ReactionLevel;

export const WORLDS = [
    { icon: "🦴", title: "Skeleton", blurb: "Build a skeleton and bend the joints." },
    { icon: "💪", title: "Muscles", blurb: "Muscles pull in pairs." },
    { icon: "❤️", title: "Heart and blood", blurb: "Follow the blood and feel the beat." },
    { icon: "🫁", title: "Lungs", blurb: "Breathe in, breathe out." },
    { icon: "🥪", title: "Food journey", blurb: "Follow a sandwich through your body." },
    { icon: "🧠", title: "Brain and senses", blurb: "The control centre and its messengers." },
    { icon: "🌟", title: "Staying healthy", blurb: "Small habits that help every day." },
];

const it = (id: string, label: string, icon: string): Item => ({ id, label, icon });
/** A fixed shuffle so the tray is never in the answer order. */
const scramble = <T>(a: T[]): T[] => [...a.slice(1), a[0]].reverse();

/** Steps 1, 2, 3 ... Items are given in the right order. */
function ordered(base: Omit<AssignLevel, "kind" | "scene" | "capacity" | "items" | "slots" | "answer">, items: Item[], scene: SceneId = "list", points?: { x: number; y: number }[]): AssignLevel {
    const slots: Slot[] = items.map((_, i) => ({ id: `s${i + 1}`, label: `Step ${i + 1}`, ...(points ? { x: points[i].x, y: points[i].y } : {}) }));
    const answer: Record<string, string> = {};
    items.forEach((x, i) => (answer[x.id] = `s${i + 1}`));
    return { ...base, kind: "assign", scene, capacity: "one", items: scramble(items), slots, answer };
}

/** Each item goes to one named place. */
function matched(base: Omit<AssignLevel, "kind" | "scene" | "capacity" | "items" | "slots" | "answer">, pairs: [Item, Slot][], scene: SceneId = "list", capacity: "one" | "many" = "one"): AssignLevel {
    const answer: Record<string, string> = {};
    for (const [i, s] of pairs) answer[i.id] = s.id;
    const slots = capacity === "many" ? [...new Map(pairs.map(([, s]) => [s.id, s])).values()] : pairs.map(([, s]) => s);
    return { ...base, kind: "assign", scene, capacity, items: scramble(pairs.map(([i]) => i)), slots, answer };
}

/** The five stops of the food tube, in order. Used by the order level and the sandwich level. */
export const TRACT = [
    { id: "mouth", x: 100, y: 44 },
    { id: "oesophagus", x: 100, y: 100 },
    { id: "stomach", x: 122, y: 150 },
    { id: "small-intestine", x: 100, y: 206 },
    { id: "large-intestine", x: 150, y: 262 },
];

export const LEVELS: Level[] = [
    // ---------- 0 Skeleton ----------
    matched(
        { id: "bones-trunk", world: 0, title: "Build the body frame", story: "Your skeleton holds you up. Drag each bone to its place on the body.", hint: "The skull is in the head. The ribs wrap around the chest.", tip: "The skull, ribs, spine and pelvis make the frame of your body." },
        [
            [it("skull", "Skull", "💀"), { id: "skull", label: "head", x: 100, y: 38 }],
            [it("ribs", "Ribs", "🫁"), { id: "ribs", label: "chest", x: 100, y: 100 }],
            [it("spine", "Spine", "🦴"), { id: "spine", label: "back", x: 100, y: 160 }],
            [it("pelvis", "Pelvis", "🦴"), { id: "pelvis", label: "hips", x: 100, y: 200 }],
        ],
        "body",
    ),
    matched(
        { id: "bones-limbs", world: 0, title: "Arm and leg bones", story: "Bones have real names too. The thigh bone is called the femur.", hint: "Femur is the thigh. Tibia is the shin. Humerus is the upper arm.", tip: "Femur is the thigh bone. It is the longest bone in the body." },
        [
            [it("humerus", "Humerus", "🦴"), { id: "humerus", label: "upper arm", x: 58, y: 114, showLabel: true }],
            [it("hand-bones", "Hand bones", "🖐️"), { id: "hand", label: "hand", x: 40, y: 190, showLabel: true }],
            [it("femur", "Femur", "🦴"), { id: "femur", label: "thigh", x: 83, y: 232, showLabel: true }],
            [it("tibia", "Tibia", "🦴"), { id: "tibia", label: "shin", x: 83, y: 284, showLabel: true }],
            [it("foot-bones", "Foot bones", "🦶"), { id: "foot", label: "foot", x: 82, y: 324, showLabel: true }],
        ],
        "body",
    ),
    matched(
        { id: "bones-jobs", world: 0, title: "What do bones do?", story: "Bones have jobs. Match each job to the right bones.", hint: "Think of a helmet, a cage and a tall stack.", tip: "Bones protect soft parts, hold you up and help you move." },
        [
            [it("protect-brain", "Protects your brain", "🧠"), { id: "skull", label: "Skull" }],
            [it("protect-chest", "Protects your heart and lungs", "❤️"), { id: "ribs", label: "Rib cage" }],
            [it("holds-up", "Holds your body up straight", "🧍"), { id: "spine", label: "Spine" }],
            [it("walk", "Bends at the knee so you can walk", "🚶"), { id: "legs", label: "Leg bones" }],
        ],
    ),
    {
        id: "joint-knee", world: 0, kind: "joint", joint: "knee", title: "The knee joint",
        story: "A joint is where two bones meet. Bend the knee. Try the sideways slider too.",
        hint: "Slide the bend slider until the knee is bent a lot. Then pick the joint type.",
        tip: "The knee is a hinge joint. A hinge swings one way, like a door.",
        goals: [{ axis: "bend", reach: 90 }],
        question: "What kind of joint is the knee?",
        options: ["Hinge, like a door", "Ball and socket", "No joint at all"],
        answer: 0,
    },
    {
        id: "joint-shoulder", world: 0, kind: "joint", joint: "shoulder", title: "The shoulder joint",
        story: "Swing your arm forward. Then swing it out to the side.",
        hint: "Move both sliders a long way. A shoulder moves in many directions.",
        tip: "The shoulder is a ball and socket joint. It moves in almost every direction.",
        goals: [{ axis: "forward", reach: 120 }, { axis: "side", reach: 120 }],
        question: "What kind of joint is the shoulder?",
        options: ["Hinge, like a door", "Ball and socket", "Stuck together"],
        answer: 1,
    },
    {
        id: "bones-quiz", world: 0, kind: "choices", title: "Bone facts",
        story: "Three quick questions about bones.",
        hint: "A grown-up has a bit over two hundred bones.",
        tip: "A grown-up has 206 bones. A joint is where two bones meet.",
        questions: [
            { q: "How many bones does an adult have?", options: ["106", "206", "506"], answer: 1 },
            { q: "What is a joint?", options: ["A muscle in your arm", "Where two bones meet", "A soft part of your skin"], answer: 1 },
            { q: "Which is NOT a job of bones?", options: ["Protect soft parts", "Help you move", "Pump blood round the body"], answer: 2 },
        ],
    },

    // ---------- 1 Muscles ----------
    { id: "muscle-bend", world: 1, kind: "muscle", title: "Bend the arm", dir: "bend", start: 175, goal: 70,
        story: "Muscles pull on bones. Bend the arm. Watch the two muscles. Which one gets shorter and fatter?",
        hint: "Drag the slider to bend the elbow. The tight muscle bulges.",
        tip: "The biceps tightens to bend the arm. Muscles can only pull, never push." },
    { id: "muscle-straighten", world: 1, kind: "muscle", title: "Straighten the arm", dir: "straighten", start: 50, goal: 170,
        story: "The arm starts bent. Now straighten it. Which muscle does the work this time?",
        hint: "The other muscle takes over. It is at the back of the arm.",
        tip: "Muscles work in pairs. The triceps straightens the arm and the biceps relaxes." },
    matched(
        { id: "muscle-kinds", world: 1, title: "Three kinds of muscle", story: "Your heart is a muscle too. Match each muscle to its kind.", hint: "You choose to move your biceps. Your heart and stomach work by themselves.", tip: "Your heart is made of cardiac muscle. It never needs you to tell it to beat." },
        [
            [it("biceps", "Your biceps", "💪"), { id: "skeletal", label: "Skeletal muscle: you choose to move it" }],
            [it("heart", "Your heart", "❤️"), { id: "cardiac", label: "Cardiac muscle: only in the heart" }],
            [it("stomach-wall", "Your stomach wall", "🥣"), { id: "smooth", label: "Smooth muscle: works by itself" }],
        ],
    ),

    // ---------- 2 Heart and blood ----------
    matched(
            { id: "blood-loop", world: 2, title: "Round and round", story: "Blood goes round and round. Put the stops in order, starting at the body.", hint: "From the body, blood goes to the right side of the heart. Then to the lungs. Then back.", tip: "The heart pumps blood to the lungs to get oxygen. It comes back and the heart pumps it to the body." },
            [
                [it("body", "Body", "🧍"), { id: "s1", label: "Stop 1", x: 150, y: 206 }],
                [it("heart-right", "Heart, right side", "❤️"), { id: "s2", label: "Stop 2", x: 112, y: 118 }],
                [it("lungs", "Lungs", "🫁"), { id: "s3", label: "Stop 3", x: 150, y: 30 }],
                [it("heart-left", "Heart, left side", "❤️"), { id: "s4", label: "Stop 4", x: 188, y: 118 }],
            ],
            "loop",
        ),
    matched(
        { id: "artery-vein", world: 2, title: "Arteries and veins", story: "Blood travels in tubes called blood vessels. Sort them by where the blood is going.", hint: "Arteries carry blood away from the heart. Veins bring it back.", tip: "Arteries carry blood away from the heart. Veins carry blood back to it." },
        [
            [it("to-lungs", "A vessel from the heart to the lungs", "➡️"), { id: "artery", label: "Artery: away from the heart" }],
            [it("to-body", "A vessel from the heart to the body", "➡️"), { id: "artery", label: "Artery: away from the heart" }],
            [it("from-body", "A vessel from the body to the heart", "⬅️"), { id: "vein", label: "Vein: back to the heart" }],
            [it("from-lungs", "A vessel from the lungs to the heart", "⬅️"), { id: "vein", label: "Vein: back to the heart" }],
        ],
        "list",
        "many",
    ),
    {
        id: "blood-colour", world: 2, kind: "choices", title: "What colour is blood?",
        story: "Some people think blood inside you is blue. Let us find out.",
        hint: "Think about a scraped knee. The blood is always red.",
        tip: "Blood is always red. It is bright red with lots of oxygen and darker red with less. Veins only look blue through skin.",
        questions: [
            { q: "What colour is blood inside your body?", options: ["Blue in the veins", "Always red", "Green in the lungs"], answer: 1 },
            { q: "Which blood is bright red?", options: ["Blood with lots of oxygen", "Blood with no oxygen", "Blood in the legs only"], answer: 0 },
            { q: "Why do veins look blue through the skin?", options: ["The blood is blue", "It is how light looks through skin", "They are full of water"], answer: 1 },
        ],
    },
    { id: "pulse-tap", world: 2, kind: "pulse", bpm: 80, title: "Feel the pulse", story: "Your heart beats all day. Watch the heart, then tap the button in time with it. Tap at least 8 times.", hint: "Tap when the heart gets big. Keep a steady rhythm.", tip: "Each pulse is one heartbeat. You can feel it in your wrist or neck." },
    { id: "heart-run", world: 2, kind: "activity", start: "sit", minBpm: 140, title: "Run and the heart", story: "Pick an activity that makes the heart beat faster than 140 beats a minute. The numbers are made up for this game.", hint: "Try the faster activities at the right.", tip: "When you run, your muscles need more oxygen. The heart pumps faster to bring it." },
    { id: "heart-rest", world: 2, kind: "activity", start: "sprint", maxBpm: 80, title: "Cool down", story: "You just sprinted. Pick an activity that slowly calms the heart to under 80 beats a minute.", hint: "Rest and quiet things slow the heart.", tip: "When you rest, your heart slows down. It only pumps as much as your body needs." },

    // ---------- 3 Lungs ----------
    { id: "breathe-in", world: 3, kind: "breath", dir: "in", start: 0, goal: 0.85, title: "Breathe in", story: "Move the diaphragm down. Watch the lungs. Fill them up.", hint: "Drag the slider down. The diaphragm is the muscle under your lungs.", tip: "When you breathe in, the diaphragm moves down and the chest gets bigger. Air rushes in." },
    { id: "breathe-out", world: 3, kind: "breath", dir: "out", start: 1, goal: 0.15, title: "Breathe out", story: "The lungs are full. Now push the air out.", hint: "Drag the slider back up.", tip: "When you breathe out, the diaphragm moves up and the chest gets smaller. Air goes out." },
    ordered(
        { id: "air-path", world: 3, title: "The way of the air", story: "Put the air's trip in order. It starts at your nose.", hint: "Air goes down the windpipe, then splits into two tubes, then reaches tiny air sacs.", tip: "Air goes down the windpipe and the bronchi to tiny air sacs called alveoli. That is where oxygen gets into the blood." },
        [it("nose", "Nose", "👃"), it("windpipe", "Windpipe", "🌬️"), it("bronchi", "Two bronchi tubes", "🌿"), it("alveoli", "Tiny air sacs (alveoli)", "🫧")],
    ),
    matched(
        { id: "gas-swap", world: 3, title: "Oxygen in, carbon dioxide out", story: "Every breath swaps gases. Sort each gas.", hint: "Your cells use oxygen. They make carbon dioxide as waste.", tip: "You breathe in oxygen for your cells. You breathe out carbon dioxide, which your cells make." },
        [
            [it("oxygen", "Oxygen", "🟦"), { id: "in", label: "Comes in when you breathe in" }],
            [it("co2", "Carbon dioxide", "🟧"), { id: "out", label: "Goes out when you breathe out" }],
        ],
        "list",
        "many",
    ),
    { id: "breath-exercise", world: 3, kind: "exercise", breaths: 3, title: "A calm breathing exercise", story: "Breathe slowly with the circle. Tap when you start to breathe in. Tap again when you start to breathe out. Do 3 breaths.", hint: "Count to four slowly for each breath in and each breath out.", tip: "Slow breaths can help you feel calm. Take a few when you feel worried." },

    // ---------- 4 Food journey ----------
    ordered(
        { id: "digest-order", world: 4, title: "The food tube", story: "Food travels down a long tube. Put the parts in order, from the mouth down.", hint: "After the mouth, food goes down the food pipe to the stomach.", tip: "Food goes mouth, oesophagus (food pipe), stomach, small intestine, then large intestine." },
        [it("mouth", "Mouth", "👄"), it("oesophagus", "Oesophagus (food pipe)", "🧵"), it("stomach", "Stomach", "🥣"), it("small-intestine", "Small intestine", "🌀"), it("large-intestine", "Large intestine", "🔲")],
        "tract",
        TRACT,
    ),
    {
        id: "sandwich-journey", world: 4, kind: "journey", title: "Follow the sandwich",
        story: "Here comes a sandwich. Answer at each stop to move it along.",
        hint: "Think about what each part does with the food.",
        tip: "Teeth chew, the stomach churns, the small intestine soaks up nutrients, and the large intestine takes back water.",
        stops: [
            { ...TRACT[0], name: "Mouth", icon: "👄", q: "What happens in the mouth?", options: ["Teeth chew and spit makes food soft", "Food gets squeezed into blood", "Water is taken out"], answer: 0 },
            { ...TRACT[1], name: "Oesophagus", icon: "🧵", q: "What does the food pipe do?", options: ["Makes spit", "Squeezes food down to the stomach", "Soaks up nutrients"], answer: 1 },
            { ...TRACT[2], name: "Stomach", icon: "🥣", q: "What happens in the stomach?", options: ["It churns food with juices", "It makes you breathe", "It cleans the air"], answer: 0 },
            { ...TRACT[3], name: "Small intestine", icon: "🌀", q: "What does the small intestine do?", options: ["Chews food", "Soaks nutrients into the blood", "Stores your poo"], answer: 1 },
            { ...TRACT[4], name: "Large intestine", icon: "🔲", q: "What does the large intestine do?", options: ["Takes water back from what is left", "Makes spit", "Turns food into bones"], answer: 0 },
        ],
    },
    matched(
        { id: "teeth-types", world: 4, title: "Teeth have jobs", story: "You have different teeth for different jobs. Match each tooth to its job.", hint: "Front teeth are flat and sharp. The big back teeth are wide.", tip: "Incisors cut, canines tear and molars grind." },
        [
            [it("incisors", "Incisors (front teeth)", "😁"), { id: "cut", label: "Cut food" }],
            [it("canines", "Canines (pointy teeth)", "🦷"), { id: "tear", label: "Tear food" }],
            [it("molars", "Molars (back teeth)", "🦷"), { id: "grind", label: "Grind food" }],
        ],
    ),
    matched(
        { id: "food-groups", world: 4, title: "Food groups", story: "A mix of foods helps your body. Sort each food into its group.", hint: "Bread and rice are starchy. Beans and eggs are protein.", tip: "Different foods help your body in different ways. A mix of groups is a great plan." },
        [
            [it("apple", "Apple", "🍎"), { id: "fruit-veg", label: "Fruit and veg" }],
            [it("carrot", "Carrot", "🥕"), { id: "fruit-veg", label: "Fruit and veg" }],
            [it("bread", "Bread", "🍞"), { id: "starchy", label: "Starchy foods" }],
            [it("rice", "Rice", "🍚"), { id: "starchy", label: "Starchy foods" }],
            [it("egg", "Egg", "🥚"), { id: "protein", label: "Protein foods" }],
            [it("beans", "Beans", "🫘"), { id: "protein", label: "Protein foods" }],
            [it("milk", "Milk", "🥛"), { id: "dairy", label: "Dairy and alternatives" }],
            [it("cheese", "Cheese", "🧀"), { id: "dairy", label: "Dairy and alternatives" }],
        ],
        "list",
        "many",
    ),

    // ---------- 5 Brain and senses ----------
    matched(
        { id: "brain-jobs", world: 5, title: "Parts of the brain", story: "The brain is the control centre. Match each job to the part that does it.", hint: "The little brain at the back helps with balance.", tip: "The cerebrum thinks and remembers. The cerebellum helps balance. The brain stem runs breathing and heartbeat." },
        [
            [it("job-think", "Thinking and remembering", "💭"), { id: "cerebrum", label: "Cerebrum" }],
            [it("job-balance", "Balance and smooth moves", "🤸"), { id: "cerebellum", label: "Cerebellum" }],
            [it("job-breath", "Breathing and heartbeat", "🫀"), { id: "brain-stem", label: "Brain stem" }],
        ],
    ),
    ordered(
        { id: "message-path", world: 5, title: "A message races along", story: "You see a ball and kick it. Put the message trip in order.", hint: "Nerves are the wires. The brain is the boss in the middle.", tip: "Nerves carry messages to the brain, and the brain sends messages back to the muscles." },
        [it("see", "Your eye sees a ball", "👀"), it("nerve-up", "A nerve carries the message to the brain", "⚡"), it("brain", "Your brain decides what to do", "🧠"), it("nerve-down", "A nerve carries a message to your leg", "⚡"), it("move", "Your leg muscles kick", "🦵")],
    ),
    matched(
        { id: "senses", world: 5, title: "The five senses", story: "You have five senses. Drag each sense to the body part that does the job.", hint: "Touch is for the skin. Taste is for the tongue.", tip: "Eyes see, ears hear, the nose smells, the tongue tastes and the skin feels touch." },
        [
            [it("sight", "Sight", "👁️"), { id: "eye", label: "eyes", x: 82, y: 90, showLabel: true }],
            [it("hearing", "Hearing", "👂"), { id: "ear", label: "ears", x: 34, y: 112, showLabel: true }],
            [it("smell", "Smell", "👃"), { id: "nose", label: "nose", x: 110, y: 118, showLabel: true }],
            [it("taste", "Taste", "👅"), { id: "tongue", label: "tongue", x: 110, y: 164, showLabel: true }],
            [it("touch", "Touch", "🤚"), { id: "skin", label: "skin", x: 196, y: 212, showLabel: true }],
        ],
        "face",
    ),
    ordered(
        { id: "eye-path", world: 5, title: "How the eye sees", story: "Light goes through your eye. Put the parts in the order the light meets them.", hint: "Light enters at the clear dome and ends at the nerve to the brain.", tip: "Light goes through the cornea, pupil and lens, lands on the retina, and a nerve sends the message to the brain." },
        [it("cornea", "Cornea (clear window)", "🔵"), it("pupil", "Pupil (the hole)", "⚫"), it("lens", "Lens", "🔍"), it("retina", "Retina", "🎞️"), it("optic-nerve", "Optic nerve", "⚡")],
        "eye",
        [{ x: 30, y: 190 }, { x: 95, y: 190 }, { x: 160, y: 190 }, { x: 225, y: 190 }, { x: 290, y: 190 }],
    ),
    {
        id: "eye-upside", world: 5, kind: "choices", title: "Upside down!",
        story: "A strange fact about seeing. Read, then answer.",
        hint: "The picture on the retina is upside down. The brain fixes it.",
        tip: "The image on the retina is upside down. Your brain turns it the right way up.",
        questions: [
            { q: "What does the lens do?", options: ["Focuses light on the retina", "Makes tears", "Hears sounds"], answer: 0 },
            { q: "How is the picture on the retina?", options: ["Upside down", "Green", "Tiny and blurry"], answer: 0 },
            { q: "Who turns the picture the right way up?", options: ["Your eyelid", "Your brain", "Your glasses"], answer: 1 },
        ],
    },
    { id: "react-easy", world: 5, kind: "reaction", goalMs: 700, title: "Reaction time", story: "Press start. Wait for the box to turn green. Then tap it fast. Beat 700 ms.", hint: "Do not tap early. Wait for green.", tip: "Your eyes, brain, nerves and muscles work together. It takes a short moment." },
    { id: "react-fast", world: 5, kind: "reaction", goalMs: 450, title: "Faster reaction", story: "The same game, but now beat 450 ms.", hint: "Stay ready. Look at the box and keep your finger above it.", tip: "Messages travel along nerves very fast. Sleep and focus help you react." },

    // ---------- 6 Staying healthy ----------
    ordered(
        { id: "wash-hands", world: 6, title: "Wash your hands", story: "Washing hands washes germs away. Put the steps in order.", hint: "Water first. Soap next. Scrub, rinse and dry.", tip: "Scrub with soap for about 20 seconds. Germs are too tiny to see, but soap helps wash them away." },
        [it("wet", "Wet your hands with clean water", "💧"), it("soap", "Add soap", "🧼"), it("scrub", "Scrub for about 20 seconds", "🫧"), it("rinse", "Rinse off the soap", "🚿"), it("dry", "Dry with a clean towel", "🧻")],
    ),
    matched(
        { id: "daily-routine", world: 6, title: "A healthy day", story: "Build a healthy day. Drag each habit to when it fits best.", hint: "Teeth and a quiet book are for the end of the day.", tip: "Move your body in the day, and wind down at night so you can sleep." },
        [
            [it("breakfast", "Eat breakfast", "🥣"), { id: "morning", label: "Morning" }],
            [it("stretch", "Stretch and wake up", "🤸"), { id: "morning", label: "Morning" }],
            [it("play", "Run and play outside", "⚽"), { id: "day", label: "Daytime" }],
            [it("wash-lunch", "Wash hands before lunch", "🧼"), { id: "day", label: "Daytime" }],
            [it("teeth", "Brush your teeth", "🪥"), { id: "night", label: "Bedtime" }],
            [it("screens", "Screens off", "📵"), { id: "night", label: "Bedtime" }],
            [it("book", "Read a quiet book", "📖"), { id: "night", label: "Bedtime" }],
            [it("lights", "Lights out to sleep", "🌙"), { id: "night", label: "Bedtime" }],
        ],
        "list",
        "many",
    ),
    {
        id: "healthy-habits", world: 6, kind: "choices", title: "Healthy habits quiz",
        story: "Four questions about sleep, water, moving and germs.",
        hint: "Kids your age need a lot of sleep.",
        tip: "School-age kids need about 9 to 12 hours of sleep. Move, drink water and wash your hands.",
        questions: [
            { q: "How much sleep do school-age kids need?", options: ["3 to 5 hours", "9 to 12 hours", "15 to 18 hours"], answer: 1 },
            { q: "Which drink is a great choice when you are thirsty?", options: ["Water", "Nothing at all", "Only fizzy drinks"], answer: 0 },
            { q: "Why is exercise good for you?", options: ["It makes your heart and muscles stronger", "It makes you shorter", "It stops you needing sleep"], answer: 0 },
            { q: "What are germs?", options: ["Big bugs you can see", "Tiny living things you cannot see", "A kind of food"], answer: 1 },
        ],
    },
];
