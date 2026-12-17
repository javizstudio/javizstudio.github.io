// Simple Machines: the 32 levels. Pure data, checked by machines.test.ts.
import type { LeverParts, Side, Dir } from "./physics";
import type { Signal } from "./contraption";
import type { Machine } from "./hunt-data";

export type { Machine } from "./hunt-data";

export const MACHINES: Record<Machine, { name: string; emoji: string; rule: string }> = {
    lever: { name: "Lever", emoji: "⚖️", rule: "A stiff bar that turns on a pivot." },
    wheel: { name: "Wheel and axle", emoji: "☸️", rule: "A big wheel fixed to a small axle." },
    pulley: { name: "Pulley", emoji: "🪝", rule: "A wheel with a rope round it." },
    ramp: { name: "Inclined plane", emoji: "📐", rule: "A slope that you slide or roll things up." },
    wedge: { name: "Wedge", emoji: "🔺", rule: "Two ramps back to back that split or cut things." },
    screw: { name: "Screw", emoji: "🔩", rule: "A ramp wrapped round a pole." },
    gears: { name: "Gears", emoji: "⚙️", rule: "Wheels with teeth that turn each other." },
};

export type LeverExample = { name: string; emoji: string; parts: LeverParts; cls: 1 | 2 | 3 };

type Base = { id: string; world: number; title: string; story: string; tip: string };
type Slider = { min: number; max: number; step: number; start: number };

export type Level = Base &
    (
        | ({ kind: "seesaw"; left: Side[]; names: string[]; rightW: number; who: string } & Slider)
        | { kind: "pickkid"; left: Side; leftName: string; rightD: number; kids: number[] }
        | ({ kind: "fulcrum"; plank: number; loadKg: number; maxPush: number } & Slider)
        | { kind: "sort"; items: LeverExample[] }
        | ({ kind: "wheel"; axle: number; load: number; maxEffort: number; thing: string } & Slider) // sizes in cm
        | { kind: "pulley"; loadKg: number; maxEffort: number; lift: number; needDown: boolean }
        | ({ kind: "ramp"; height: number; loadKg: number; maxPush: number } & Slider)
        | ({ kind: "wedge"; length: number; split: number; maxPush: number; thing: string } & Slider) // sizes in cm
        | ({ kind: "screw"; radius: number; load: number; maxEffort: number; depth: number; thing: string } & Slider) // sizes in mm
        | { kind: "gears"; driver: { teeth: number; rpm: number; dir: Dir }; outs: number[]; slots: number; idlers: number[]; goal: { dir: Dir; rpm: number } }
        | { kind: "multi"; thing: string; options: Machine[]; answer: Machine[] }
        | { kind: "hunt"; scene: string; target: Machine }
        | { kind: "build"; start: Signal; slots: number; pool: string[]; mustUse: string[] }
    );

export const WORLDS = [
    { icon: "⚖️", title: "Levers", blurb: "A lever turns on a pivot (the fulcrum). Effort × effort distance = load × load distance. A longer arm needs less push but moves further." },
    { icon: "☸️", title: "Wheel and axle", blurb: "A big wheel on a small axle. The force is multiplied by the wheel radius ÷ the axle radius." },
    { icon: "🪝", title: "Pulleys", blurb: "Count the rope pieces that hold up the load. That number is how many times the pulley multiplies your pull." },
    { icon: "📐", title: "Ramp, wedge and screw", blurb: "A long gentle slope needs a small push. A wedge and a screw are ramps in disguise." },
    { icon: "⚙️", title: "Gears and bikes", blurb: "Meshing gears turn opposite ways. The speed follows the teeth. Big machines mix many simple ones." },
    { icon: "🔎", title: "Machine hunt", blurb: "Simple machines hide everywhere. Tap the ones you can find." },
    { icon: "🔔", title: "Contraptions", blurb: "Chain machines so that each one sets off the next, until the bell rings." },
];

const L = (parts: LeverParts, cls: 1 | 2 | 3, name: string, emoji: string): LeverExample => ({ name, emoji, parts, cls });

export const LEVELS: Level[] = [
    // ---------- 0: levers ----------
    { id: "see-1", world: 0, kind: "seesaw", title: "Balance the seesaw", story: "Mia weighs 30 kg and sits 2 m from the middle. Slide Sam (also 30 kg) to the spot where the seesaw balances.", tip: "Same weight, same distance. Weight × distance must match on both sides.", left: [{ w: 30, d: 2 }], names: ["Mia"], rightW: 30, who: "Sam", min: 0.5, max: 4, step: 0.5, start: 1 },
    { id: "see-2", world: 0, kind: "seesaw", title: "A lighter friend", story: "Big brother Leo weighs 40 kg and sits 1.5 m out. Little Zoe weighs only 20 kg. Where must Zoe sit?", tip: "40 × 1.5 = 60, so 20 × d = 60 and d = 3 m. The lighter kid sits further out.", left: [{ w: 40, d: 1.5 }], names: ["Leo"], rightW: 20, who: "Zoe", min: 0.5, max: 4, step: 0.5, start: 1 },
    { id: "see-3", world: 0, kind: "pickkid", title: "Pick the right kid", story: "Ava weighs 36 kg and sits 2 m out. A new friend will sit 3 m out on the other side. Who balances the seesaw?", tip: "36 × 2 = 72 and 72 ÷ 3 = 24 kg. A longer arm lets a lighter kid balance a heavier one.", left: { w: 36, d: 2 }, leftName: "Ava", rightD: 3, kids: [20, 24, 30, 36] },
    { id: "see-4", world: 0, kind: "seesaw", title: "Two kids on one side", story: "Ben (30 kg) sits 2 m out and Cara (20 kg) sits 1 m out on the same side. Max weighs 40 kg. Where does Max sit?", tip: "Add the turning power of each side: 30 × 2 + 20 × 1 = 80. Then 40 × d = 80, so d = 2 m.", left: [{ w: 30, d: 2 }, { w: 20, d: 1 }], names: ["Ben", "Cara"], rightW: 40, who: "Max", min: 0.5, max: 4, step: 0.5, start: 1 },
    { id: "ful-1", world: 0, kind: "fulcrum", title: "Lift the rock", story: "Bolt the robot wants to move a 50 kg rock. Bolt can push with 150 N at most. Slide the fulcrum so the push is small enough.", tip: "Put the fulcrum close to the rock. The long arm gives a big advantage, but you push down much further.", plank: 4, loadKg: 50, maxPush: 150, min: 0.25, max: 3.75, step: 0.25, start: 2 },
    { id: "ful-2", world: 0, kind: "fulcrum", title: "A bigger rock", story: "Now the rock weighs 80 kg and Bolt can only push with 100 N. Find the one spot that works.", tip: "Push × long arm = rock × short arm. A short arm near the rock means a tiny push.", plank: 4, loadKg: 80, maxPush: 100, min: 0.25, max: 3.75, step: 0.25, start: 2 },
    {
        id: "cls-1", world: 0, kind: "sort", title: "Three kinds of lever (1)", story: "Levers come in three classes. Class 1: the pivot is in the middle. Class 2: the load is in the middle. Class 3: your effort is in the middle. Tap each example to give it a class.",
        tip: "Seesaw: pivot in the middle. Wheelbarrow: the load sits between the wheel and your hands. Tweezers: your fingers push in the middle.",
        items: [L({ fulcrum: 5, effort: 9, load: 1 }, 1, "Seesaw", "⚖️"), L({ fulcrum: 0, effort: 9, load: 3 }, 2, "Wheelbarrow", "🛞"), L({ fulcrum: 0, effort: 5, load: 9 }, 3, "Tweezers", "🤏")],
    },
    {
        id: "cls-2", world: 0, kind: "sort", title: "Three kinds of lever (2)", story: "Four more everyday levers. Where are the pivot, the load and your effort?",
        tip: "Class 3 levers do not make your push bigger, but they make the end move far and fast. Your arm is one: the elbow is the pivot and the biceps pull in the middle.",
        items: [L({ fulcrum: 3, effort: 9, load: 0.5 }, 1, "Crowbar on a stone", "🔧"), L({ fulcrum: 0, effort: 8, load: 2 }, 2, "Nutcracker", "🌰"), L({ fulcrum: 1, effort: 3, load: 10 }, 3, "Fishing rod", "🎣"), L({ fulcrum: 0, effort: 1.5, load: 9 }, 3, "Your arm", "💪")],
    },
    // ---------- 1: wheel and axle ----------
    { id: "whl-1", world: 1, kind: "wheel", title: "The stuck door knob", story: "Pip the puppy's door is stuck. The latch fights back with 30 N at the 1 cm axle. Make the knob big enough that a turn needs only 6 N.", tip: "Force at the rim = force at the axle × axle radius ÷ wheel radius. A 5 cm knob gives 30 × 1 ÷ 5 = 6 N.", thing: "door knob", axle: 1, load: 30, maxEffort: 6, min: 1, max: 8, step: 0.5, start: 1 },
    { id: "whl-2", world: 1, kind: "wheel", title: "Steer the truck", story: "A heavy truck needs 40 N at the 2 cm steering column. Mum can turn with 8 N. How wide must the steering wheel be?", tip: "Radius ratio 10 ÷ 2 = 5, so 40 ÷ 5 = 8 N. The rim moves 5 times further than the column.", thing: "steering wheel", axle: 2, load: 40, maxEffort: 8, min: 2, max: 20, step: 1, start: 2 },
    { id: "whl-3", world: 1, kind: "wheel", title: "A stubborn screw", story: "Dad needs a screwdriver for a stuck screw. The shaft has a radius of 0.5 cm and the screw fights back with 24 N. He can twist with 3 N. How fat must the handle be?", tip: "A fat handle is a big wheel on a thin axle. 24 × 0.5 ÷ 4 = 3 N, so the handle needs a radius of 4 cm or more.", thing: "screwdriver", axle: 0.5, load: 24, maxEffort: 3, min: 0.5, max: 6, step: 0.5, start: 0.5 },
    // ---------- 2: pulleys ----------
    { id: "pul-1", world: 2, kind: "pulley", title: "Raise the flag", story: "Time to raise the school flag (2 kg)! Pulling down is easier than pulling up. Set up the rope so you pull down.", tip: "A fixed pulley does not make the pull smaller. It only changes the direction, so you can use your weight.", loadKg: 2, maxEffort: 25, lift: 3, needDown: true },
    { id: "pul-2", world: 2, kind: "pulley", title: "A movable pulley", story: "Kai can pull 350 N. The box weighs 60 kg (588 N). Add pulleys that ride on the box.", tip: "A movable pulley is held up by 2 rope pieces. Each carries half the weight, so you pull 294 N but pull twice as much rope.", loadKg: 60, maxEffort: 350, lift: 2, needDown: false },
    { id: "pul-3", world: 2, kind: "pulley", title: "A heavy crate", story: "The crate weighs 120 kg (1176 N) and Kai can still only pull 300 N. How many rope pieces must hold the crate?", tip: "1176 ÷ 300 is almost 4, so you need 4 rope pieces or more. Two movable pulleys give 4.", loadKg: 120, maxEffort: 300, lift: 2, needDown: false },
    { id: "pul-4", world: 2, kind: "pulley", title: "Block and tackle", story: "A piano of 200 kg (1960 N) must go up. You can pull 300 N. Tie the rope end to the piano to get an extra piece.", tip: "1960 ÷ 300 is about 6.5, so you need 7 pieces. Three movable pulleys give 6, and tying the rope to the load adds the 7th.", loadKg: 200, maxEffort: 300, lift: 2, needDown: false },
    // ---------- 3: ramp, wedge, screw ----------
    { id: "rmp-1", world: 3, kind: "ramp", title: "Cart to the truck", story: "Bolt must push a 40 kg cart up to a truck bed 1.2 m high. Bolt can push 100 N. Drag the foot of the ramp to make it long enough.", tip: "Push = weight × height ÷ length. A ramp 5 m long needs about 94 N. You push further, but less hard. Friction adds a bit more in real life.", height: 1.2, loadKg: 40, maxPush: 100, min: 1.5, max: 8, step: 0.5, start: 1.5 },
    { id: "rmp-2", world: 3, kind: "ramp", title: "Roll the barrel", story: "A 100 kg barrel must reach a 1 m high platform. The push limit is 150 N. How long is the ramp?", tip: "980 N × 1 m ÷ 7 m = 140 N. The ramp's mechanical advantage is length ÷ height = 7.", height: 1, loadKg: 100, maxPush: 150, min: 1.5, max: 8, step: 0.5, start: 1.5 },
    { id: "wdg-1", world: 3, kind: "wedge", title: "Split the log", story: "To split a log you need 600 N pushing the wood apart. Pip can swing with 120 N along a 12 cm blade. How thin must the axe blade be at the top?", tip: "A wedge's advantage is length ÷ width. 12 ÷ 2 = 6 times, so 600 ÷ 6 = 100 N. A thin wedge splits wood easily.", thing: "axe", length: 12, split: 600, maxPush: 120, min: 0.5, max: 8, step: 0.5, start: 8 },
    { id: "wdg-2", world: 3, kind: "wedge", title: "A sharp knife", story: "Slicing a tomato needs 40 N of splitting force. Your finger can push 10 N along a 4 cm blade. How wide can the blade be?", tip: "Advantage = 4 ÷ 1 = 4, so 40 ÷ 4 = 10 N. That is why sharp knives cut so well.", thing: "knife", length: 4, split: 40, maxPush: 10, min: 0.5, max: 4, step: 0.5, start: 4 },
    { id: "scr-1", world: 3, kind: "screw", title: "The jam jar lid", story: "A lid with a 30 mm radius must press down with 300 N to seal. Your fingers can twist with 4 N at the rim. Choose the thread pitch (the gap between threads).", tip: "A screw is a ramp wrapped round a pole. Advantage = circumference ÷ pitch. A finer pitch means a bigger advantage, but more turns.", thing: "jar lid", radius: 30, load: 300, maxEffort: 4, depth: 10, min: 1, max: 10, step: 0.5, start: 10 },
    { id: "scr-2", world: 3, kind: "screw", title: "The strong bolt", story: "A bolt of 8 mm radius must clamp with 600 N. Dad twists the spanner with only 20 N at the bolt's edge. How fine must the thread be?", tip: "Circumference 50.3 mm ÷ pitch 1.5 mm is about 33. So 600 ÷ 33 is about 18 N. Fine threads mean many turns.", thing: "bolt", radius: 8, load: 600, maxEffort: 20, depth: 12, min: 0.5, max: 4, step: 0.25, start: 4 },
    // ---------- 4: gears and compound machines ----------
    { id: "gear-1", world: 4, kind: "gears", title: "Turn the right way", story: "The red gear turns clockwise. The last gear must turn clockwise too, at the same speed. Add a gear in the middle.", tip: "Gears that mesh turn in opposite directions. A middle gear (an idler) flips the direction once more, but it does not change the speed.", driver: { teeth: 20, rpm: 60, dir: "cw" }, outs: [20, 10, 40], slots: 1, idlers: [10, 20, 30], goal: { dir: "cw", rpm: 60 } },
    { id: "gear-2", world: 4, kind: "gears", title: "Faster and the same way", story: "The red gear (30 teeth) turns at 40 turns a minute. The last gear must turn clockwise at 120 turns a minute.", tip: "Speed out = speed in × teeth in ÷ teeth out. 40 × 30 ÷ 10 = 120. A small gear driven by a big one spins fast.", driver: { teeth: 30, rpm: 40, dir: "cw" }, outs: [10, 15, 30], slots: 2, idlers: [10, 20], goal: { dir: "cw", rpm: 120 } },
    { id: "gear-3", world: 4, kind: "gears", title: "Slow and strong", story: "The red gear (12 teeth) spins at 120. You want the last gear to turn anticlockwise at only 40, so it has more turning force.", tip: "12 ÷ 36 = one third, so 120 becomes 40. The speed drops to a third and the turning force goes up three times.", driver: { teeth: 12, rpm: 120, dir: "cw" }, outs: [12, 24, 36], slots: 2, idlers: [12, 24], goal: { dir: "ccw", rpm: 40 } },
    { id: "bike", world: 4, kind: "multi", title: "The bicycle", story: "Look at the bike. Which machines can you find in the picture? Pick all of them.", tip: "Wheels and pedals are wheel and axle. The chain joins two toothed gears. Brake handles are levers. A bike has screws too, in its bolts.", thing: "bicycle", options: ["lever", "wheel", "pulley", "ramp", "wedge", "screw", "gears"], answer: ["lever", "wheel", "gears"] },
    { id: "opener", world: 4, kind: "multi", title: "The can opener", story: "A hand can opener cuts round a tin lid. Pick the three simple machines that make it work.", tip: "The handles are levers, the sharp wheel is a wedge and the turning knob is a wheel and axle. Many openers also hide a pair of gears.", thing: "can opener", options: ["lever", "wheel", "pulley", "ramp", "wedge", "screw"], answer: ["lever", "wheel", "wedge"] },
    // ---------- 5: machine hunt ----------
    { id: "hunt-k", world: 5, kind: "hunt", title: "Hunt in the kitchen", story: "Find every lever in the kitchen. Careful: some tools look like levers but are not.", tip: "Scissors, a nutcracker and a bottle opener all turn on a pivot. The knife is a wedge.", scene: "kitchen", target: "lever" },
    { id: "hunt-p", world: 5, kind: "hunt", title: "Hunt in the playground", story: "Find every inclined plane (ramp) on the playground.", tip: "A slide and a wheelchair ramp are both slopes. They help you change height gently.", scene: "playground", target: "ramp" },
    { id: "hunt-g", world: 5, kind: "hunt", title: "Hunt in the garage", story: "Find every screw in the garage. Look for things with a thread.", tip: "Bolts, G-clamps and light bulb bases all have a thread, which is a ramp wrapped round a pole.", scene: "garage", target: "screw" },
    // ---------- 6: contraptions ----------
    { id: "con-1", world: 6, kind: "build", title: "Ring the bell", story: "Tap the start button and make a ball roll all the way to the bell. Use the ramp and the lever.", tip: "A ramp turns a push into a rolling ball. The lever turns the ball's hit into a push for the bell.", start: "push", slots: 2, pool: ["ramp", "lever", "pulley", "dominoes"], mustUse: ["ramp", "lever"] },
    { id: "con-2", world: 6, kind: "build", title: "A falling weight", story: "Start with a push and end with a ring, using exactly 4 pieces. Two of them must be the wedge and the pulley. Watch out for decoys.", tip: "Push, then drop, then pull, then spin, then push: every piece hands a different action to the next.", start: "push", slots: 4, pool: ["ramp", "lever", "wedge", "pulley", "wheel", "screw", "gears"], mustUse: ["wedge", "pulley"] },
    { id: "con-3", world: 6, kind: "build", title: "The great chain reaction", story: "Build a Rube Goldberg machine with 7 pieces. It must use all six simple machines, so the ramp, lever, wedge, pulley, wheel and axle and the screw.", tip: "This is how a big contraption works: a long chain of small machines, each starting the next.", start: "push", slots: 7, pool: ["ramp", "lever", "wedge", "pulley", "wheel", "gears", "screw", "dominoes"], mustUse: ["ramp", "lever", "wedge", "pulley", "wheel", "screw"] },
];
