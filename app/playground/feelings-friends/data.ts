// Feelings and Friends: all the words, faces, stories and activities.
//
// Checked against (fetched while building; wording of feelings, breathing and "talk to a trusted adult" follows these):
//  - CASEL, What is SEL (self-awareness, self-management, social awareness, relationship skills, responsible decisions):
//    https://casel.org/fundamentals-of-sel/what-is-the-casel-framework/
//  - NHS, Breathing exercises for stress (in through the nose, out through the mouth, gentle, count steadily, no forcing):
//    https://www.nhs.uk/mental-health/self-help/guides-tools-and-activities/breathing-exercises-for-stress/
//  - NHS, Anxiety in children (worries are normal; listen, do not dismiss; talk to someone if it gets in the way of daily life):
//    https://www.nhs.uk/mental-health/children-and-young-adults/advice-for-parents/anxiety-in-children/
//  - ZERO TO THREE, Aggressive behavior in toddlers (big feelings are normal; children need help to calm before they learn;
//    seek support if it interferes with learning or relationships):
//    https://www.zerotothree.org/resource/aggressive-behavior-in-toddlers/
//  KidsHealth and UNICEF pages could not be fetched (404 on every address tried), so they are NOT claimed as checked.
//
// Rules for this file: simple words, short sentences, never harsh. A choice that is not the kindest one is never "wrong".
// It gets a soft "Let's think again" and a reason.

export type FeelingId =
    | "happy" | "sad" | "angry" | "scared" | "surprised" | "worried"
    | "excited" | "calm" | "proud" | "embarrassed" | "lonely" | "frustrated";

/** Face settings, all in -1..1 except eye and open (0..1). */
export type FaceShape = {
    /** Eyebrow tilt: +1 = inner ends up (worried), -1 = inner ends down (angry). */
    tilt: number;
    /** Eyebrow height: -1 low, +1 high. */
    brow: number;
    /** How open the eyes are: 0 closed, 1 wide. */
    eye: number;
    /** Mouth: -1 frown, +1 big smile. */
    smile: number;
    /** How open the mouth is: 0 closed, 1 wide open. */
    open: number;
};

export type FaceExtra = "blush" | "tear" | "sweat" | undefined;

export type Feeling = {
    id: FeelingId;
    word: string;
    face: FaceShape;
    extra?: FaceExtra;
    color: string;
    /** What the face looks like. */
    clue: string;
    /** When you might feel it. */
    when: string;
    /** One idea that can help. */
    help: string;
};

export const FEELINGS: Feeling[] = [
    { id: "happy", word: "Happy", face: { tilt: 0, brow: 0.2, eye: 0.85, smile: 0.85, open: 0.35 }, color: "#fde047",
        clue: "A happy face has a big smile and bright eyes.", when: "You might feel happy when something nice happens.", help: "Share your happy with a friend." },
    { id: "sad", word: "Sad", face: { tilt: 0.85, brow: -0.1, eye: 0.35, smile: -0.85, open: 0 }, extra: "tear", color: "#93c5fd",
        clue: "A sad face has a down mouth and droopy eyes.", when: "You might feel sad when you miss someone or lose something.", help: "Ask for a hug or tell a grown-up." },
    { id: "angry", word: "Angry", face: { tilt: -0.95, brow: -0.6, eye: 0.6, smile: -0.7, open: 0.05 }, color: "#fca5a5",
        clue: "An angry face has a frown and eyebrows pulled down.", when: "You might feel angry when something is not fair.", help: "Squeeze a pillow and take slow breaths." },
    { id: "scared", word: "Scared", face: { tilt: 0.6, brow: 0.9, eye: 1, smile: -0.35, open: 0.65 }, color: "#c4b5fd",
        clue: "A scared face has wide eyes and a small open mouth.", when: "You might feel scared in the dark or with a loud noise.", help: "Hold a soft toy and ask a grown-up to stay close." },
    { id: "surprised", word: "Surprised", face: { tilt: 0, brow: 1, eye: 1, smile: 0, open: 1 }, color: "#fdba74",
        clue: "A surprised face has high eyebrows and a round mouth.", when: "You might feel surprised when something happens fast.", help: "Take a breath. Then see what happened." },
    { id: "worried", word: "Worried", face: { tilt: 0.75, brow: 0.35, eye: 0.7, smile: -0.25, open: 0.1 }, extra: "sweat", color: "#a5b4fc",
        clue: "A worried face has eyebrows that tilt up in the middle.", when: "You might feel worried before a big day.", help: "Tell someone what you are thinking about." },
    { id: "excited", word: "Excited", face: { tilt: 0, brow: 0.7, eye: 1, smile: 1, open: 0.95 }, color: "#f9a8d4",
        clue: "An excited face has wide eyes and a huge smile.", when: "You might feel excited before a party or a trip.", help: "Jump, wiggle, then take a slow breath." },
    { id: "calm", word: "Calm", face: { tilt: 0, brow: 0, eye: 0.3, smile: 0.35, open: 0 }, color: "#99f6e4",
        clue: "A calm face has soft eyes and a gentle smile.", when: "You might feel calm when you are cosy and safe.", help: "Notice how good calm feels." },
    { id: "proud", word: "Proud", face: { tilt: -0.1, brow: 0.55, eye: 0.5, smile: 0.65, open: 0 }, color: "#fcd34d",
        clue: "A proud face has a pleased smile and lifted eyebrows.", when: "You might feel proud when you work hard and do it.", help: "Tell someone what you did." },
    { id: "embarrassed", word: "Embarrassed", face: { tilt: 0.5, brow: -0.2, eye: 0.45, smile: 0.1, open: 0 }, extra: "blush", color: "#fda4af",
        clue: "An embarrassed face has red cheeks and a shy smile.", when: "You might feel embarrassed when everyone looks at you.", help: "Remember that everyone has these moments." },
    { id: "lonely", word: "Lonely", face: { tilt: 0.5, brow: -0.5, eye: 0.6, smile: -0.5, open: 0 }, color: "#bae6fd",
        clue: "A lonely face has a small frown and sad eyes.", when: "You might feel lonely when nobody is playing with you.", help: "Ask someone to play, or talk to a grown-up." },
    { id: "frustrated", word: "Frustrated", face: { tilt: -0.5, brow: -0.1, eye: 0.35, smile: -0.5, open: 0.5 }, color: "#fdba74",
        clue: "A frustrated face has gritted teeth and a crunched look.", when: "You might feel frustrated when something is hard.", help: "Take a break, then try again." },
];

export const FEELING_BY_ID: Record<FeelingId, Feeling> = Object.fromEntries(FEELINGS.map((f) => [f.id, f])) as Record<FeelingId, Feeling>;

// ---------- quiz data ----------

export type Scene = { a: FeelingId; b?: FeelingId; prop?: string };
export type Spot = "head" | "chest" | "tummy" | "hands" | "legs";
export type Option = { text: string; good: boolean; why: string; spot?: Spot };
export type QuizItem = { id: string; scene: Scene; prompt: string; options: Option[] };

export const SOFT_AGAIN = "Let's think again.";
export const CHEER = ["Lovely choice!", "That is kind.", "Yes, that helps.", "Great thinking!"];

export const BODY_1: QuizItem[] = [
    { id: "body-worried", scene: { a: "worried" }, prompt: "Mo feels worried. Where might Mo feel it?", options: [
        { text: "Butterflies in the tummy", good: true, spot: "tummy", why: "Yes. Worry often feels like fluttery butterflies in the tummy." },
        { text: "Wiggly, bouncy toes", good: false, spot: "legs", why: "Bouncy toes are more like excited. Worry often shows up in the tummy." },
        { text: "Warm, sleepy arms", good: false, spot: "hands", why: "Sleepy arms are more like calm. Worry often shows up in the tummy." },
    ] },
    { id: "body-angry", scene: { a: "angry" }, prompt: "Lu feels angry. Where might Lu feel it?", options: [
        { text: "A hot face and tight fists", good: true, spot: "hands", why: "Yes. Anger can make the face hot and the hands tight." },
        { text: "Soft, floppy legs", good: false, spot: "legs", why: "Floppy legs are more like tired. Anger can make us hot and tight." },
        { text: "A slow, quiet tummy", good: false, spot: "tummy", why: "A quiet tummy is more like calm. Anger can make us hot and tight." },
    ] },
    { id: "body-scared", scene: { a: "scared" }, prompt: "Bo feels scared. Where might Bo feel it?", options: [
        { text: "A fast, thumping heart", good: true, spot: "chest", why: "Yes. A scared body gets ready and the heart beats fast." },
        { text: "A slow, sleepy heart", good: false, spot: "chest", why: "A slow heart is more like calm. A scared body gets ready and beats fast." },
        { text: "Warm, cosy hands", good: false, spot: "hands", why: "Cosy hands are more like calm. A scared body gets ready and beats fast." },
    ] },
];

export const BODY_2: QuizItem[] = [
    { id: "body-sad", scene: { a: "sad" }, prompt: "Pip feels sad. Where might Pip feel it?", options: [
        { text: "A heavy chest and a lump in the throat", good: true, spot: "chest", why: "Yes. Sadness can feel heavy, like a lump inside." },
        { text: "Fizzy, jumpy legs", good: false, spot: "legs", why: "Jumpy legs are more like excited. Sadness can feel heavy inside." },
        { text: "A very hot face", good: false, spot: "head", why: "A hot face is more like angry. Sadness can feel heavy inside." },
    ] },
    { id: "body-excited", scene: { a: "excited" }, prompt: "Mia feels excited. Where might Mia feel it?", options: [
        { text: "Bouncy legs and a fizzy tummy", good: true, spot: "legs", why: "Yes. Excited bodies want to bounce and wiggle." },
        { text: "A heavy, slow body", good: false, spot: "chest", why: "A heavy body is more like sad. Excited bodies want to bounce." },
        { text: "Cold, still hands", good: false, spot: "hands", why: "Still hands are more like scared or calm. Excited bodies want to bounce." },
    ] },
    { id: "body-calm", scene: { a: "calm" }, prompt: "Ola feels calm. Where might Ola feel it?", options: [
        { text: "Slow breaths and soft shoulders", good: true, spot: "chest", why: "Yes. A calm body breathes slowly and feels soft." },
        { text: "A fast, thumping heart", good: false, spot: "chest", why: "A fast heart is more like scared or excited. A calm body feels slow and soft." },
        { text: "Tight, hot fists", good: false, spot: "hands", why: "Tight fists are more like angry. A calm body feels slow and soft." },
    ] },
];

export const TOOLS_QUIZ: QuizItem[] = [
    { id: "tool-angry", scene: { a: "angry" }, prompt: "You feel very angry. What could help?", options: [
        { text: "Squeeze a pillow and breathe slowly", good: true, why: "Yes. Squeezing gets the angry energy out safely." },
        { text: "Hit someone", good: false, why: "Hitting can hurt people. A safe tool lets the angry out without hurting." },
        { text: "Keep it all inside", good: false, why: "Keeping it inside can feel heavy. Use a tool or tell someone." },
    ] },
    { id: "tool-worried", scene: { a: "worried" }, prompt: "Your tummy has butterflies before a show. What could help?", options: [
        { text: "Breathe in and out slowly", good: true, why: "Yes. Slow breaths tell the body it is safe." },
        { text: "Count to five and smile", good: true, why: "Yes. Counting gives your mind a calm job." },
        { text: "Run away and hide", good: false, why: "Hiding can feel safe for a moment. Breathing or telling someone helps more." },
    ] },
    { id: "tool-sad", scene: { a: "sad" }, prompt: "You feel sad and want comfort. What could help?", options: [
        { text: "Ask for a hug", good: true, why: "Yes. Hugs can help a sad heart feel safe." },
        { text: "Tell a grown-up how you feel", good: true, why: "Yes. Sharing a feeling can make it lighter." },
        { text: "Hide and tell nobody", good: false, why: "Being alone for a bit is fine. But sad feelings are easier with company." },
    ] },
];

export const STORY_ICE: QuizItem[] = [
    { id: "ice-feel", scene: { a: "sad", b: "calm", prop: "🍦" }, prompt: "Pip drops an ice cream on the ground. How might Pip feel?", options: [
        { text: "Sad", good: true, why: "Yes. Pip was looking forward to it, so sad makes sense." },
        { text: "Angry", good: true, why: "Yes. A little angry can happen too. Many feelings are OK." },
        { text: "Happy", good: false, why: "Pip lost the treat, so happy is not very likely." },
    ] },
    { id: "ice-do", scene: { a: "sad", b: "happy", prop: "🍦" }, prompt: "What could you do for Pip?", options: [
        { text: "Share a little of mine", good: true, why: "Kind. Sharing shows Pip that you care." },
        { text: "Say, \"I am here. That is sad.\"", good: true, why: "Kind. Feeling understood helps a lot." },
        { text: "Laugh at Pip", good: false, why: "Laughing can make Pip feel worse. A kind word helps more." },
    ] },
];

export const STORY_LEFT: QuizItem[] = [
    { id: "left-feel", scene: { a: "lonely", b: "happy", prop: "⚽" }, prompt: "Mia is left out of a game. How might Mia feel?", options: [
        { text: "Lonely", good: true, why: "Yes. Being left out can feel lonely." },
        { text: "Sad", good: true, why: "Yes. Sad can happen too." },
        { text: "Proud", good: false, why: "Proud is not very likely here. Mia wanted to play." },
    ] },
    { id: "left-do", scene: { a: "lonely", b: "happy", prop: "⚽" }, prompt: "What could you do?", options: [
        { text: "Ask Mia to join us", good: true, why: "Kind. Asking makes Mia feel welcome." },
        { text: "Change the game so more can play", good: true, why: "Kind. A game with room for everyone is a good game." },
        { text: "Keep playing and look away", good: false, why: "Looking away can leave Mia feeling more lonely. An invite helps." },
    ] },
];

export const STORY_NEW: QuizItem[] = [
    { id: "new-feel", scene: { a: "worried", b: "happy", prop: "🎒" }, prompt: "Ola is new at school today. How might Ola feel?", options: [
        { text: "Worried", good: true, why: "Yes. New places can feel big and strange." },
        { text: "Excited", good: true, why: "Yes. New can feel exciting too. Some children feel both." },
        { text: "Sleepy", good: false, why: "Ola might be sleepy, but new places usually bring bigger feelings." },
    ] },
    { id: "new-do", scene: { a: "worried", b: "happy", prop: "🎒" }, prompt: "What could you do?", options: [
        { text: "Say hello and tell Ola my name", good: true, why: "Kind. A friendly hello makes a new place feel safer." },
        { text: "Show Ola where to sit", good: true, why: "Kind. Small help makes a big difference." },
        { text: "Ignore Ola today", good: false, why: "Ola might feel alone. A small hello can change the day." },
    ] },
];

export const STORY_LOSE: QuizItem[] = [
    { id: "lose-feel", scene: { a: "frustrated", b: "proud", prop: "🎲" }, prompt: "Bo loses a game. How might Bo feel?", options: [
        { text: "Frustrated", good: true, why: "Yes. Wanting to win and not winning can feel frustrating." },
        { text: "Sad", good: true, why: "Yes. Sad can happen too." },
        { text: "Very proud of winning", good: false, why: "That is how the winner might feel. Bo might feel something else." },
    ] },
    { id: "lose-do", scene: { a: "frustrated", b: "proud", prop: "🎲" }, prompt: "You won. What could you do?", options: [
        { text: "Say, \"Good game!\"", good: true, why: "Kind. A kind word helps Bo feel OK." },
        { text: "Ask Bo to play again", good: true, why: "Kind. It shows the game is about fun." },
        { text: "Cheer loudly in Bo's face", good: false, why: "Winning is fun. A loud cheer can sting when someone is sad." },
    ] },
];

export const FRIEND_SHARE: QuizItem[] = [
    { id: "share-1", scene: { a: "excited", b: "frustrated", prop: "🛝" }, prompt: "Two friends want the same swing. What helps?", options: [
        { text: "Take turns, one then the other", good: true, why: "Yes. Turns are fair, and everyone gets a go." },
        { text: "Count to ten, then swap", good: true, why: "Yes. Counting makes turns easy to see." },
        { text: "Grab it first", good: false, why: "Grabbing can hurt feelings. Turns feel fair to everyone." },
    ] },
    { id: "share-2", scene: { a: "calm", b: "worried", prop: "⏳" }, prompt: "A friend is waiting for a turn. What can you say?", options: [
        { text: "\"Almost done. Then it is your turn!\"", good: true, why: "Kind. Your friend knows they will get a turn." },
        { text: "\"Here you go, I will wait.\"", good: true, why: "Kind. Giving a turn is a gift." },
        { text: "Say nothing and turn away", good: false, why: "Your friend may not know what is going on. A few words help." },
    ] },
];

export const FRIEND_SORRY: QuizItem[] = [
    { id: "sorry-1", scene: { a: "embarrassed", b: "sad", prop: "🧱" }, prompt: "You bump into Lulu. Her block tower falls. What could you do?", options: [
        { text: "Say sorry and help build it again", good: true, why: "Kind. Sorry and fixing it go together." },
        { text: "Run away", good: false, why: "Running away can leave Lulu on her own. Saying sorry feels better for both." },
        { text: "Say it was not you", good: false, why: "Everyone makes mistakes. Telling the truth helps Lulu trust you." },
    ] },
    { id: "sorry-2", scene: { a: "calm", b: "sad", prop: "💛" }, prompt: "How can you say sorry?", options: [
        { text: "\"I am sorry. Can I help fix it?\"", good: true, why: "Kind. It says sorry and offers to help." },
        { text: "\"Sorry,\" with a smile and a shrug", good: false, why: "A shrug can look like you do not care. Show you mean it." },
        { text: "Wait and hope Lulu forgets", good: false, why: "Waiting can make the hurt last longer. A quick sorry helps." },
    ] },
];

export const FRIEND_LISTEN: QuizItem[] = [
    { id: "listen-1", scene: { a: "sad", b: "calm", prop: "👂" }, prompt: "A friend is telling you something sad. What do you do?", options: [
        { text: "Look at them and listen", good: true, why: "Kind. Listening shows you care." },
        { text: "Look at your toys", good: false, why: "Your friend may feel that you are not listening. Look at them." },
        { text: "Talk about your own day", good: false, why: "Your story matters too. Let your friend finish first." },
    ] },
    { id: "listen-2", scene: { a: "sad", b: "calm", prop: "👂" }, prompt: "Your friend finishes. What can you say?", options: [
        { text: "\"That sounds hard. I am here.\"", good: true, why: "Kind. It shows you understand." },
        { text: "\"Are you OK? Can I sit with you?\"", good: true, why: "Kind. It offers comfort." },
        { text: "\"Cheer up right now!\"", good: false, why: "Feelings need some time. Listening first helps more." },
    ] },
];

export const FRIEND_ASK: QuizItem[] = [
    { id: "ask-1", scene: { a: "lonely", b: "happy", prop: "🏀" }, prompt: "You want to join a game. What could you do?", options: [
        { text: "Ask, \"Can I play too?\"", good: true, why: "Brave and kind. Asking is how friends begin." },
        { text: "Take the ball and run", good: false, why: "Taking the ball can upset them. Asking works better." },
        { text: "Stand far away and wait", good: false, why: "Waiting is fine. Asking is a braver way to get in." },
    ] },
    { id: "ask-2", scene: { a: "sad", b: "calm", prop: "🏀" }, prompt: "They say, \"Not right now.\" What could you do?", options: [
        { text: "Say \"OK, maybe later\"", good: true, why: "Kind. You respect their answer and keep the door open." },
        { text: "Find another game or friend for now", good: true, why: "Good idea. There are many ways to have fun." },
        { text: "Say they are not nice", good: false, why: "It can hurt. A calm answer keeps the friendship safe." },
    ] },
];

export const FRIEND_NO: QuizItem[] = [
    { id: "no-1", scene: { a: "worried", b: "excited", prop: "🙅" }, prompt: "A friend wants a game you do not like. It is OK to say:", options: [
        { text: "\"No thank you. I do not want to.\"", good: true, why: "Yes. You are allowed to say no, in a kind voice." },
        { text: "Say yes, even if it feels uneasy", good: false, why: "Your feelings matter. It is OK to say no." },
        { text: "Push your friend away", good: false, why: "Pushing can hurt. Words are safer and just as strong." },
    ] },
    { id: "no-2", scene: { a: "scared", b: "calm", prop: "🧑‍🏫" }, prompt: "Something feels unsafe or too big. What can you do?", options: [
        { text: "Tell a grown-up you trust", good: true, why: "Yes. Asking a grown-up for help is always OK." },
        { text: "Keep it a secret", good: false, why: "Big things are too heavy to carry alone. A grown-up can help." },
        { text: "Wait and hope it stops", good: false, why: "Hoping is okay, but telling a grown-up is what keeps you safe." },
    ] },
];

// ---------- thermometer ----------

export const THERMO_LEVELS = [
    { name: "Calm", color: "#5eead4", tip: "Nice and calm. Enjoy it." },
    { name: "A little", color: "#86efac", tip: "A small feeling. One slow breath is enough." },
    { name: "Medium", color: "#fde047", tip: "Try three slow breaths." },
    { name: "Big", color: "#fdba74", tip: "A big feeling needs a tool. Try a calm corner or squeezing your hands." },
    { name: "Very big", color: "#f87171", tip: "Very big feelings are OK. Stop, breathe, and ask a grown-up to sit with you." },
];

export const THERMO_1 = [
    { id: "t1-a", scene: { a: "happy" as FeelingId, b: "excited" as FeelingId, prop: "👋" }, text: "A friend says hello." },
    { id: "t1-b", scene: { a: "frustrated" as FeelingId, prop: "🧱" }, text: "Your tower falls down." },
    { id: "t1-c", scene: { a: "angry" as FeelingId, b: "calm" as FeelingId, prop: "🧸" }, text: "Someone takes your toy." },
];
export const THERMO_2 = [
    { id: "t2-a", scene: { a: "sad" as FeelingId, prop: "🍦" }, text: "Your ice cream drops." },
    { id: "t2-b", scene: { a: "excited" as FeelingId, prop: "🎂" }, text: "Your birthday is tomorrow." },
    { id: "t2-c", scene: { a: "scared" as FeelingId, prop: "💥" }, text: "A loud noise makes you jump." },
];
export const THERMO_NOTE = "There is no right answer. Different people feel different amounts.";

// ---------- calm tools ----------

export const BREATH_IN_SECONDS = 4;
export const BREATH_OUT_SECONDS = 4;
export const BREATH_CYCLES = 3;

export const COUNT_FIVE_STEPS = [
    "Breathe in slowly. One.",
    "Breathe out slowly. Two.",
    "Breathe in again. Three.",
    "Breathe out again. Four.",
    "One more slow breath. Five. Well done.",
];

export type TimedStep = { text: string; seconds: number; squeeze: boolean };
export const SQUEEZE_STEPS: TimedStep[] = [
    { text: "Make two fists. Squeeze tight.", seconds: 5, squeeze: true },
    { text: "Now let go. Feel your soft hands.", seconds: 5, squeeze: false },
    { text: "Squeeze your shoulders up high.", seconds: 5, squeeze: true },
    { text: "Let go. Feel your shoulders drop.", seconds: 5, squeeze: false },
];

export type CornerItem = { id: string; icon: string; text: string; calm: boolean; why: string };
export const CORNER_NEED = 3;
export const CORNER_ITEMS: CornerItem[] = [
    { id: "cushion", icon: "🛋️", text: "Soft cushion", calm: true, why: "A soft cushion is nice to squeeze or lean on." },
    { id: "toy", icon: "🧸", text: "Cuddly toy", calm: true, why: "A cuddly toy can feel like a friend." },
    { id: "book", icon: "📖", text: "Picture book", calm: true, why: "Pictures give your mind a calm place to go." },
    { id: "blanket", icon: "🧣", text: "Cosy blanket", calm: true, why: "A blanket feels warm and safe." },
    { id: "draw", icon: "🖍️", text: "Paper and crayons", calm: true, why: "Drawing a feeling can help it come out." },
    { id: "drum", icon: "🥁", text: "Loud drum", calm: false, why: "A drum is fun, but it is loud. It is better for another time." },
];

export const WORDS = {
    breathFlowerIn: "Smell the flower",
    breathCandleOut: "Blow out the candle",
    breathIn: "Breathe in",
    breathOut: "Breathe out",
};

// ---------- activities ----------

export type WorldId = "name" | "body" | "calm" | "story" | "friend" | "diary";

export type Activity =
    | { id: string; world: WorldId; title: string; icon: string; kind: "name"; feelings: FeelingId[]; rounds: number }
    | { id: string; world: WorldId; title: string; icon: string; kind: "pick"; feelings: FeelingId[]; rounds: number }
    | { id: string; world: WorldId; title: string; icon: string; kind: "maker"; targets: FeelingId[] }
    | { id: string; world: WorldId; title: string; icon: string; kind: "quiz"; items: QuizItem[]; showBody?: boolean }
    | { id: string; world: WorldId; title: string; icon: string; kind: "thermo"; items: typeof THERMO_1 }
    | { id: string; world: WorldId; title: string; icon: string; kind: "breath"; flower: boolean }
    | { id: string; world: WorldId; title: string; icon: string; kind: "count5" }
    | { id: string; world: WorldId; title: string; icon: string; kind: "squeeze" }
    | { id: string; world: WorldId; title: string; icon: string; kind: "corner" }
    | { id: string; world: WorldId; title: string; icon: string; kind: "diary" };

export type World = { id: WorldId; title: string; icon: string; blurb: string; color: string };

export const WORLDS: World[] = [
    { id: "name", title: "Name the feeling", icon: "😊", blurb: "Meet twelve feelings and their faces.", color: "#fde68a" },
    { id: "body", title: "Feelings in my body", icon: "🦋", blurb: "Where do feelings show up in you?", color: "#bfdbfe" },
    { id: "calm", title: "Calm-down tools", icon: "🌬️", blurb: "Breathe, count, squeeze and find calm.", color: "#99f6e4" },
    { id: "story", title: "Little stories", icon: "📚", blurb: "What could they feel? What could I do?", color: "#fbcfe8" },
    { id: "friend", title: "Being a good friend", icon: "🤝", blurb: "Turns, sorry, listening and asking for help.", color: "#bbf7d0" },
    { id: "diary", title: "My feelings diary", icon: "📔", blurb: "Pick today's feeling. Saved on this device only.", color: "#ddd6fe" },
];

const A = (a: Activity): Activity => a;

export const ACTIVITIES: Activity[] = [
    A({ id: "name-1", world: "name", title: "Happy, sad, angry, scared", icon: "😀", kind: "name", feelings: ["happy", "sad", "angry", "scared"], rounds: 4 }),
    A({ id: "name-2", world: "name", title: "Surprised, worried, excited, calm", icon: "😮", kind: "name", feelings: ["surprised", "worried", "excited", "calm"], rounds: 4 }),
    A({ id: "name-3", world: "name", title: "Proud, shy, lonely, frustrated", icon: "🥹", kind: "name", feelings: ["proud", "embarrassed", "lonely", "frustrated"], rounds: 4 }),
    A({ id: "name-4", world: "name", title: "All twelve faces", icon: "🎭", kind: "name", feelings: FEELINGS.map((f) => f.id), rounds: 6 }),
    A({ id: "pick-1", world: "name", title: "Find the face", icon: "🔍", kind: "pick", feelings: FEELINGS.map((f) => f.id), rounds: 5 }),
    A({ id: "maker-1", world: "name", title: "Make a face", icon: "🎨", kind: "maker", targets: ["happy", "sad", "surprised"] }),
    A({ id: "maker-2", world: "name", title: "Face maker: free play", icon: "🧩", kind: "maker", targets: [] }),
    A({ id: "body-1", world: "body", title: "Where do I feel it? (1)", icon: "🫶", kind: "quiz", items: BODY_1, showBody: true }),
    A({ id: "body-2", world: "body", title: "Where do I feel it? (2)", icon: "💓", kind: "quiz", items: BODY_2, showBody: true }),
    A({ id: "thermo-1", world: "body", title: "Feelings thermometer (1)", icon: "🌡️", kind: "thermo", items: THERMO_1 }),
    A({ id: "thermo-2", world: "body", title: "Feelings thermometer (2)", icon: "🌡️", kind: "thermo", items: THERMO_2 }),
    A({ id: "breath-1", world: "calm", title: "Breathing bubble", icon: "🫧", kind: "breath", flower: false }),
    A({ id: "breath-2", world: "calm", title: "Flower and candle", icon: "🌸", kind: "breath", flower: true }),
    A({ id: "count-5", world: "calm", title: "Count to five", icon: "🖐️", kind: "count5" }),
    A({ id: "squeeze", world: "calm", title: "Squeeze and relax", icon: "✊", kind: "squeeze" }),
    A({ id: "corner", world: "calm", title: "My calm corner", icon: "🏡", kind: "corner" }),
    A({ id: "tools", world: "calm", title: "What helps me?", icon: "🧰", kind: "quiz", items: TOOLS_QUIZ }),
    A({ id: "story-ice", world: "story", title: "The dropped ice cream", icon: "🍦", kind: "quiz", items: STORY_ICE }),
    A({ id: "story-left", world: "story", title: "Left out of the game", icon: "⚽", kind: "quiz", items: STORY_LEFT }),
    A({ id: "story-new", world: "story", title: "The new child", icon: "🎒", kind: "quiz", items: STORY_NEW }),
    A({ id: "story-lose", world: "story", title: "Losing a game", icon: "🎲", kind: "quiz", items: STORY_LOSE }),
    A({ id: "friend-share", world: "friend", title: "Sharing and turns", icon: "🛝", kind: "quiz", items: FRIEND_SHARE }),
    A({ id: "friend-sorry", world: "friend", title: "Saying sorry", icon: "💛", kind: "quiz", items: FRIEND_SORRY }),
    A({ id: "friend-listen", world: "friend", title: "Listening", icon: "👂", kind: "quiz", items: FRIEND_LISTEN }),
    A({ id: "friend-ask", world: "friend", title: "Asking to play", icon: "🏀", kind: "quiz", items: FRIEND_ASK }),
    A({ id: "friend-no", world: "friend", title: "Saying no and asking for help", icon: "🙋", kind: "quiz", items: FRIEND_NO }),
    A({ id: "diary", world: "diary", title: "Today's feeling", icon: "📔", kind: "diary" }),
];

export const STICKERS = ["⭐", "🌈", "🦄", "🐞", "🌻", "🚀", "🍓", "🐳", "🎈", "🦋", "🍀", "🎁", "🐱", "🐶", "🌙", "☀️", "🍪", "🐢", "🦊", "🌸", "🎨", "🧁", "🐝", "🪁", "🐙", "🍉", "🎵"];

export function stickerFor(activityIndex: number): string {
    return STICKERS[activityIndex % STICKERS.length];
}

export const DIARY_STICKERS = ["⭐", "🌈", "🌻", "🦋", "🐶", "🐱", "🌙", "☀️"];

// ---------- interface words ----------

export const UI = {
    title: "Feelings and Friends",
    tagline: "Every feeling is OK. Let's learn their names and what to do.",
    back: "Back to the map",
    next: "Next",
    done: "Well done for taking part!",
    gotSticker: "You got a sticker.",
    readToMe: "Read to me",
    tryAgain: "Let's think again.",
    whichFeeling: "Which feeling is this?",
    whichFace: "Which face shows",
    makeFace: "Make a face that looks",
    looksLike: "This face looks",
    closest: "The closest feeling is",
    sliderTilt: "Eyebrow tilt",
    sliderBrow: "Eyebrow height",
    sliderEye: "Eyes",
    sliderSmile: "Mouth: sad to happy",
    sliderOpen: "Mouth open",
    freePlay: "Move the sliders. Find three different feelings.",
    startBreath: "Start breathing",
    breatheAgain: "Breathe again",
    countTap: "Tap the big number",
    squeezeStart: "Start",
    cornerPrompt: "Pick three things for your calm corner.",
    cornerDone: "Your calm corner is ready. You can go there when feelings get big.",
    thermoPrompt: "How big would this feeling be for you?",
    thermoShow: "That is my answer",
    diaryPrompt: "How do you feel today?",
    diaryStickerPrompt: "Pick a sticker for today.",
    diarySave: "Save today",
    diarySaved: "Saved on this device.",
    diaryLocal: "Your diary stays on this device only. Nothing is sent anywhere.",
    diaryDelete: "Delete my diary",
    diarySure: "Delete all diary pages?",
    diaryYes: "Yes, delete",
    diaryNo: "No, keep it",
    diaryEmpty: "No pages yet.",
    soundOn: "Sound on",
    soundOff: "Sound off",
    voiceOn: "Voice on",
    voiceOff: "Voice off",
    stickers: "My stickers",
    stickersEmpty: "Finish an activity to get your first sticker.",
};

/** Longer lines used inside activities. */
export const LINES = {
    breathFlower: "Breathe in slowly through your nose, like you smell a flower. Breathe out through your mouth, like you blow out a candle.",
    breathBubble: "Breathe in slowly while the bubble grows. Breathe out slowly while it shrinks.",
    breathGentle: "Stop any time. Breathe gently and never push.",
    breathDone: "Lovely breathing. How does your body feel now? You can do this any time.",
    countIntro: "When a feeling gets big, stop. Count to five with slow breaths.",
    squeezeIntro: "Squeeze your hands tight, then let go. Your body learns what relaxed feels like.",
    squeezeInfo: "Squeeze for 5 counts, then relax for 5. Do not squeeze if it hurts.",
    squeezeDone: "Your hands and shoulders can feel soft now. Well done.",
    whyEach: "Why each choice:",
    showMe: "Show me",
    startAgain: "Start again",
};

export const GROWN_UP_TITLE = "A note for grown-ups";
export const GROWN_UP_NOTE = [
    "This game helps children name feelings, notice them in the body and try calming ideas. It is a learning game. It is not a medical tool and it cannot tell you what a child needs.",
    "Play together if you can. Ask, \"What do you think they feel?\" and listen without hurrying. All feelings are welcome. Some choices are kinder than others, and every choice has a reason.",
    "If a child often feels very sad, scared or unsafe, please talk to a trusted adult, a teacher or a doctor.",
    "Progress and the diary stay in this browser on this device. Nothing is sent anywhere. The diary has a delete button.",
];

// ---------- helpers for tests and checks ----------

/** Every piece of child-facing text in this file, so the text rules can be checked in one place. */
export function kidTexts(): string[] {
    const out: string[] = [];
    for (const f of FEELINGS) out.push(f.word, f.clue, f.when, f.help);
    const quizzes: QuizItem[][] = [BODY_1, BODY_2, TOOLS_QUIZ, STORY_ICE, STORY_LEFT, STORY_NEW, STORY_LOSE, FRIEND_SHARE, FRIEND_SORRY, FRIEND_LISTEN, FRIEND_ASK, FRIEND_NO];
    for (const q of quizzes) for (const item of q) {
        out.push(item.prompt);
        for (const o of item.options) out.push(o.text, o.why);
    }
    for (const t of [...THERMO_1, ...THERMO_2]) out.push(t.text);
    for (const l of THERMO_LEVELS) out.push(l.name, l.tip);
    out.push(THERMO_NOTE, SOFT_AGAIN, ...CHEER, ...COUNT_FIVE_STEPS, ...SQUEEZE_STEPS.map((s) => s.text));
    for (const c of CORNER_ITEMS) out.push(c.text, c.why);
    out.push(...Object.values(WORDS), ...Object.values(UI), ...Object.values(LINES));
    for (const w of WORLDS) out.push(w.title, w.blurb);
    for (const a of ACTIVITIES) out.push(a.title);
    return out;
}
