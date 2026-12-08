// Doodle Studio, "Stick-figure poses": the poses. Each pose is only bone directions (see poses.ts), so every figure has
// the same proportions. Angles: 0 = right, 90 = down, 180 = left, -90 = up. Figures face right, unless they are seen
// from the front (then the arms and legs are about the same on both sides).

import { armReach, legReach, type Angles, type FootAngles, type Mood, type Pose, type PoseGroup, type Stance } from "./poses";

export const POSE_GROUPS: { id: PoseGroup; icon: string; title: string; blurb: string }[] = [
    { id: "everyday", icon: "🧍", title: "Everyday", blurb: "Standing, pointing, thinking and carrying." },
    { id: "moving", icon: "🏃", title: "Moving", blurb: "Walk, run, skip and jump." },
    { id: "sports", icon: "⚽", title: "Sports", blurb: "Kick, throw, swim, ski and more." },
    { id: "resting", icon: "🧘", title: "Sitting and resting", blurb: "Sit, kneel, lie down, stretch and yoga." },
    { id: "feelings", icon: "🎉", title: "Feelings and fun", blurb: "Cheer, dance, fly, get scared or bow." },
];

type L = [number, number];
const a = (spine: number, head: number, armFar: L, armNear: L, legFar: L, legNear: L): Angles => ({ spine, head, armFar, armNear, legFar, legNear });
/** How high a lying figure sits: on top of the 22-unit mat drawn in pose-props.ts */
export const MAT_LIFT = 24;
type More = { lift?: number; hipAbove?: number; lying?: boolean; dx?: number; gaze?: number; mood?: Mood; foot?: FootAngles };
const pose = (group: PoseGroup, id: string, name: string, stance: Stance, angles: Angles, tip: string, more: More = {}): Pose => ({ id, name, group, tip, stance, angles, ...more });

// legs for the bike: the pedals are on a small circle round the crank at (10, 100) from the hip
const BIKE_NEAR = legReach([20, 113], -1);
const BIKE_FAR = legReach([0, 87], -1);
const BIKE_HAND_NEAR = armReach([54, 62], 1);
const BIKE_HAND_FAR = armReach([60, 56], 1);
// yoga tree: the foot of the bent leg rests on the inside of the standing leg
const TREE_LEG = legReach([9, 50], -1);
// dancing low: the hands rest on the thighs
const SQUAT_ARM_FAR = armReach([-30, 80], -1);
const SQUAT_ARM_NEAR = armReach([30, 90], 1);

export const POSES: Pose[] = [
    // ---------- standing and everyday ----------
    pose("everyday", "stand", "Stand", "stand", a(-90, -90, [100, 95], [80, 85], [97, 92], [83, 88]), "Stand tall. Keep the spine straight and the arms loose, a little away from the body."),
    pose("everyday", "wave", "Wave hello", "stand", a(-90, -85, [100, 95], [-10, -100], [97, 92], [83, 88]), "One arm up, bent at the elbow. The hand is higher than the head so it can be seen.", { gaze: 8 }),
    pose("everyday", "point", "Point", "stand", a(-86, -82, [105, 100], [-12, -8], [108, 95], [74, 88]), "Make the pointing arm long and straight. The other arm stays down so the long arm stands out."),
    pose("everyday", "hips", "Hands on hips", "stand", a(-90, -90, [150, 60], [30, 120], [102, 92], [78, 88]), "Elbows stick out like two little triangles. The hands meet the body at the waist."),
    pose("everyday", "crossed", "Arms crossed", "stand", a(-90, -88, [100, 15], [80, 195], [100, 92], [80, 88]), "The forearms cross over the chest like an X. Draw the arms across the body, not away from it."),
    pose("everyday", "shrug", "Shrug", "stand", a(-90, -78, [135, -140], [45, -40], [100, 92], [80, 88]), "Elbows low and hands up and out, with the head tipped a little. It says: I don't know!", { gaze: -6 }),
    pose("everyday", "think", "Think", "stand", a(-88, -70, [70, 170], [10, -130], [100, 95], [80, 88]), "A hand by the chin and the head tipped a little. One arm holds up the other elbow.", { gaze: -18 }),
    pose("everyday", "carry", "Carry a box", "stand", a(-92, -88, [40, 5], [50, -5], [100, 93], [78, 88]), "Both arms reach forward and the hands meet under the box. Lean back a tiny bit for balance."),
    pose("everyday", "read", "Read a book", "stand", a(-88, -68, [80, -70], [85, -60], [100, 93], [80, 88]), "Hold the book up in front with both hands. The head tips down and the eyes look at the page.", { gaze: 35 }),
    pose("everyday", "lookup", "Look up", "stand", a(-98, -108, [105, 100], [-55, -50], [100, 93], [80, 88]), "The head tips back and one arm points up, as if there is something bright in the sky.", { gaze: -40 }),

    // ---------- moving ----------
    pose("moving", "walk", "Walk", "stand", a(-88, -88, [65, 75], [115, 105], [112, 105], [65, 95]), "The arm and leg on opposite sides swing together. One heel is down, one foot is back."),
    pose("moving", "run", "Run", "air", a(-68, -70, [145, 70], [50, -40], [115, 170], [25, 100]), "Lean forward when running. Bend the elbows and kick the back foot up, with both feet off the ground.", { lift: 14 }),
    pose("moving", "sprint", "Sprint", "air", a(-55, -58, [160, 120], [20, -60], [140, 185], [10, 95]), "A sprinter leans even more. The front knee is high, the back leg is long and the arms pump hard.", { lift: 22 }),
    pose("moving", "tiptoe", "Tiptoe", "stand", a(-94, -95, [165, 170], [15, 10], [92, 92], [88, 88]), "Stand on the toes: the feet point down. The arms go out wide for balance, like a dancer.", { foot: [92, 88] }),
    pose("moving", "sneak", "Sneak", "stand", a(-60, -52, [100, 60], [40, -20], [125, 85], [45, 100]), "Bend the knees and the back, and keep the head low. A sneaky body is small and slow."),
    pose("moving", "skip", "Skip", "stand", a(-88, -86, [135, 60], [-45, -10], [95, 92], [20, 100]), "One knee jumps up high and the arms swing happily. Skipping is a bouncy walk."),
    pose("moving", "march", "March", "stand", a(-90, -90, [30, 15], [150, 155], [95, 90], [0, 90]), "The thigh goes flat like a shelf and the shin is straight down. The opposite arm swings forward."),
    pose("moving", "jump", "Jump up", "air", a(-90, -92, [-120, -100], [-60, -80], [70, 160], [40, 150]), "In the air the arms reach up and the knees are bent. Keep the figure off the ground line.", { lift: 60 }),
    pose("moving", "land", "Land", "stand", a(-72, -78, [35, 10], [20, 0], [38, 105], [18, 100]), "Bent knees show a jump is starting or ending. The arms go forward for balance.", { gaze: 5 }),
    pose("moving", "hop", "Hop on one foot", "air", a(-90, -90, [-130, -120], [-50, -60], [92, 90], [110, 170]), "One leg is straight, the other is lifted behind. The arms go up and out to keep balance.", { lift: 16 }),

    // ---------- sports ----------
    pose("sports", "kick", "Kick a ball", "stand", a(-98, -95, [20, 0], [150, 140], [92, 92], [18, 8]), "The kicking leg swings straight out in front. The standing leg is straight. The arms balance the kick."),
    pose("sports", "throw", "Throw", "stand", a(-78, -75, [50, 40], [-35, -25], [118, 95], [55, 90]), "The throwing arm goes forward and up. The feet are wide apart and the body leans into the throw."),
    pose("sports", "catch", "Catch", "stand", a(-85, -82, [-20, -28], [-32, -38], [105, 85], [70, 100]), "Both arms reach out for the ball, with the hands together. Soft bent knees say: I'm ready!"),
    pose("sports", "bat", "Swing a bat", "stand", a(-85, -88, [0, -5], [12, 8], [125, 95], [60, 85]), "Both hands hold the bat, arms straight. Put the feet wide apart so the swing is steady."),
    pose("sports", "basket", "Shoot a basket", "air", a(-88, -90, [-45, -95], [-35, -80], [80, 100], [70, 105]), "Both arms go up and the ball goes high over the head. A small jump adds power.", { lift: 24, gaze: -35 }),
    pose("sports", "swim", "Swim", "air", a(-8, -45, [5, 0], [-70, -15], [172, 160], [-170, -155]), "A swimmer lies almost flat. One arm reaches far forward, the other swings over the water.", { lift: 110, gaze: 10 }),
    pose("sports", "bike", "Ride a bike", "air", a(-50, -55, BIKE_HAND_FAR, BIKE_HAND_NEAR, BIKE_FAR, BIKE_NEAR), "Draw the wheels first. The hands go on the handlebar, the seat under the hips and the feet on the pedals.", { hipAbove: 160 }),
    pose("sports", "ski", "Ski", "stand", a(-60, -62, [70, 130], [55, 105], [55, 110], [45, 105]), "Crouch low with the knees bent and the poles held back. Two long skis go under the feet."),
    pose("sports", "skate", "Skate", "stand", a(-78, -80, [170, 175], [10, 5], [88, 90], [130, 160]), "Glide on one leg and lift the other one behind. The arms go out wide to keep balance."),
    pose("sports", "karate", "Karate kick", "stand", a(-105, -98, [-30, -80], [150, 160], [95, 92], [-8, -5]), "Lean away from the kick and make the kicking leg very straight. One fist guards the face."),

    // ---------- sitting and resting ----------
    pose("resting", "sit", "Sit on a chair", "stand", a(-90, -88, [75, 40], [60, 35], [12, 90], [-3, 92]), "A sitting body folds in an L: the thighs are flat, the shins go straight down. The seat is at hip height."),
    pose("resting", "sitcross", "Sit cross-legged", "floor", a(-92, -90, [125, 118], [55, 62], [174, 4], [6, 176]), "The knees point out to the sides and the feet meet in the middle. The hands rest on the knees."),
    pose("resting", "kneel", "Kneel", "floor", a(-90, -85, [100, 90], [60, 20], [90, 180], [0, 90]), "One knee is on the ground and the other foot is flat in front. Keep the back straight.", { foot: [180, null] }),
    pose("resting", "lie", "Lie down", "floor", a(180, 180, [22, 12], [-22, -12], [10, -5], [-10, 5]), "Lying flat, the whole body is one long line. The toes point up and the arms rest at the sides.", { lying: true, lift: MAT_LIFT }),
    pose("resting", "sleep", "Sleep", "floor", a(180, 172, [-165, -15], [-150, -25], [-62, 70], [-50, 60]), "Sleep on your back with the knees up and the hands behind the head. Closed eyes and Zzz say it is sleep.", { lying: true, lift: MAT_LIFT, mood: "sleep" }),
    pose("resting", "stretch", "Side stretch", "stand", a(-76, -66, [150, 60], [-25, -65], [110, 95], [70, 85]), "One arm arcs up and over the head. The body bends like a banana towards the arm."),
    pose("resting", "tree", "Yoga tree", "stand", a(-90, -90, [135, 15], [45, 165], [90, 90], TREE_LEG), "Stand on one leg. The other foot rests on the leg you stand on. The hands meet in front of the chest."),
    pose("resting", "warrior", "Yoga warrior", "stand", a(-90, -90, [180, 180], [0, 0], [129, 129], [35, 90]), "A wide stance: the front knee is bent over the foot, the back leg is straight. The arms stretch out wide.", { gaze: 8 }),
    pose("resting", "toes", "Touch your toes", "stand", a(15, 70, [120, 120], [112, 115], [93, 90], [87, 90]), "Fold at the hips, not in the middle of the back. The head hangs, the arms hang and the knees stay straight."),
    pose("resting", "pushup", "Push-up", "floor", a(-22, -20, [91, 88], [89, 92], [158, 158], [158, 156]), "The body is one straight, slanted line from the head to the heels. The arms are straight and the hands are flat.", { foot: [100, 100] }),

    // ---------- feelings and fun ----------
    pose("feelings", "cheer", "Cheer", "stand", a(-90, -92, [-150, -130], [-30, -50], [108, 95], [72, 85]), "Both arms go up in a big V. Add an open mouth, and you can almost hear it!", { mood: "open", gaze: -10 }),
    pose("feelings", "dance1", "Dance: disco point", "stand", a(-95, -100, [150, 110], [-35, -35], [100, 92], [55, 115]), "One arm points up and the other points down. The hips tilt, with one knee bent. Disco!", { gaze: -20 }),
    pose("feelings", "dance2", "Dance: sprinkler", "stand", a(-88, -95, [-170, -80], [0, -5], [105, 95], [60, 100]), "One arm stretches out like a hose and the other is bent behind the head. Bounce on bent knees."),
    pose("feelings", "dance3", "Dance: low groove", "stand", a(-62, -75, SQUAT_ARM_FAR, SQUAT_ARM_NEAR, [150, 90], [30, 90]), "Bend the knees wide apart and lean forward, with the hands on the thighs. Bounce down and up.", { mood: "open" }),
    pose("feelings", "fly", "Superhero fly", "air", a(-5, -65, [14, 10], [8, 5], [172, 175], [-172, -168]), "The whole body is flat like an arrow. The fist goes forward and the legs trail behind. Add a cape!", { lift: 140, mood: "open" }),
    pose("feelings", "hero", "Superhero stand", "stand", a(-92, -96, [150, 60], [-55, -65], [118, 100], [62, 80]), "Stand wide, chest out and chin up. One fist on the hip and one fist in the air. Add a cape.", { gaze: -12 }),
    pose("feelings", "scared", "Scared", "stand", a(-105, -110, [-10, -160], [-25, -150], [118, 85], [65, 100]), "Lean back away from the scary thing. The hands fly up to the face and the knees are bent.", { mood: "scared", gaze: 20 }),
    pose("feelings", "sad", "Sad", "stand", a(-70, -45, [95, 100], [85, 95], [100, 95], [85, 90]), "Slump! The shoulders drop, the head hangs down and the arms hang loose.", { mood: "sad", gaze: 25 }),
    pose("feelings", "angry", "Angry stomp", "stand", a(-72, -68, [118, 112], [100, 95], [100, 92], [22, 72]), "Lean forward with stiff arms and a lifted knee, ready to stomp. A frown finishes the look.", { mood: "angry", gaze: 5 }),
    pose("feelings", "laugh", "Laugh", "stand", a(-105, -125, [75, 165], [60, 160], [100, 95], [75, 100]), "Lean back with your head up and the hands on your tummy. A big open mouth: ha ha!", { mood: "open", gaze: -25 }),
    pose("feelings", "bow", "Bow", "stand", a(-35, 10, [100, 95], [90, 88], [95, 90], [85, 90]), "Fold forward at the hips with a straight back. The head goes down, the arms hang and the feet stay together.", { gaze: 45 }),
    pose("feelings", "celebrate", "Celebrate", "air", a(-90, -95, [-155, -135], [-25, -40], [150, 155], [30, 25]), "A big jump with the legs in a split and the fists in the air. Hooray!", { lift: 55, mood: "open", gaze: -10 }),
];

export const poseById = (id: string) => POSES.find((p) => p.id === id);
