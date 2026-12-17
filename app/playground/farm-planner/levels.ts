// Farm Planner levels: seven worlds of time-management ideas on a farm.
// Checked against (see also schedule.ts): Eisenhower matrix, CPM, EDD/SPT/WSPT, Pareto, Parkinson (URLs in schedule.ts).
import { SOL } from "./solutions";
import type { Job, Objective, Problem, Quad, Schedule } from "./schedule";
import { weather } from "./weather";

export type Quiz = { q: string; options: [string, string, string]; answer: number };
export type Kind = "schedule" | "matrix" | "cpm";

export type Level = Problem & {
    id: string;
    world: number;
    title: string;
    kind: Kind;
    story: string;
    goalText: string;
    hint: string;
    learned: string;
    quiz: Quiz;
    labels: string[]; // slots + 1 clock labels
    objective: Objective;
    target: number; // pass when the objective is at least (score) or at most (all others) this
    must: string[] | "all";
    start?: Schedule; // a plan that is already on the board when the level opens
    compare?: boolean; // show the EDD / SPT comparison tools
    expands?: boolean; // cards start at their longest size (work fills the time it is given)
    showCpm?: boolean;
    great?: number; // best known value when the optimiser does not cover this objective
};

export type World = { title: string; icon: string; blurb: string };

export const WORLDS: World[] = [
    { title: "Make a plan", icon: "🗒️", blurb: "List the jobs, guess how long they take, and put them in time blocks." },
    { title: "Priorities", icon: "⚖️", blurb: "Urgent is not the same as important. Learn to choose, and to say no." },
    { title: "Order matters", icon: "🔗", blurb: "Some jobs must wait for others. Find the critical path." },
    { title: "Deadlines", icon: "⏰", blurb: "One worker, many due dates. Which job goes first?" },
    { title: "Many hands", icon: "🚜", blurb: "Several workers, one tractor, and the part that holds everything up." },
    { title: "The unexpected", icon: "🌧️", blurb: "Rain, delays and jobs that grow. Leave room and replan." },
    { title: "Habits", icon: "🌅", blurb: "A daily routine, your energy, and a review of the week." },
];

// ---------- small helpers ----------

/** Clock labels for `n` one-hour slots starting at `from` o'clock: n + 1 labels. */
export const hrs = (from: number, n: number) => Array.from({ length: n + 1 }, (_, i) => `${from + i}:00`);
/** Labels for several days of `perDay` hours each. */
export const dayHrs = (days: string[], from: number, perDay: number) => {
    const out: string[] = [];
    days.forEach((d) => {
        for (let h = 0; h < perDay; h++) out.push(`${d} ${from + h}:00`);
    });
    out.push(`${days[days.length - 1]} ${from + perDay}:00`);
    return out;
};

export function parseSchedule(text: string): Schedule {
    const s: Schedule = {};
    for (const part of text.split(/\s+/).filter(Boolean)) {
        const [id, start, lane, dur] = part.split(":");
        s[id] = { start: Number(start), lane: Number(lane ?? 0), ...(dur ? { dur: Number(dur) } : {}) };
    }
    return s;
}
export const formatSchedule = (s: Schedule) =>
    Object.entries(s)
        .sort((a, b) => a[1].start - b[1].start || a[1].lane - b[1].lane)
        .map(([id, e]) => `${id}:${e.start}:${e.lane}${e.dur !== undefined ? `:${e.dur}` : ""}`)
        .join(" ");

const J = (id: string, name: string, icon: string, dur: number, kind: string, value: number, extra: Partial<Job> = {}): Job => ({ id, name, icon, dur, kind, value, ...extra });
/** A card for the matrix levels. */
const M = (id: string, name: string, icon: string, quad: Quad, why: string): Job => ({ id, name, icon, dur: 1, kind: "task", value: 0, quad, why });

type Draft = Omit<Level, "slots" | "rain" | "switchCost" | "resources" | "seed" | "lanes" | "kind" | "must" | "objective" | "target"> &
    Partial<Pick<Level, "lanes" | "kind" | "must" | "objective" | "target" | "seed" | "switchCost" | "rain">>;

function make(d: Draft): Level {
    const slots = d.labels.length - 1;
    const resources = [...new Set(d.jobs.flatMap((j) => j.needs ?? []))];
    const kind = d.kind ?? "schedule";
    const objective = d.objective ?? "score";
    const gen = SOL[d.id];
    const base: Level = {
        ...d,
        kind,
        slots,
        lanes: d.lanes ?? 1,
        rain: d.rain ?? new Array<boolean>(slots).fill(false),
        switchCost: d.switchCost ?? 0,
        resources,
        seed: d.seed ?? 1,
        objective,
        must: d.must ?? "all",
        target: d.target ?? gen?.target ?? 0,
    };
    return base;
}

const rainFor = (seed: number, slots: number) => weather(seed, slots, 0.2, 0.6);

// ---------- the levels ----------

export const LEVELS: Level[] = [
    // ===== World 1: Make a plan =====
    make({
        id: "plan-list",
        world: 0,
        title: "The to-do list",
        story: "Saturday morning. Five small jobs wait on the farm. If you write them down and guess the time, you can see that they fit.",
        goalText: "Put all five jobs on the board between 6:00 and 12:00. No overlaps.",
        hint: "Add up the hours first. Five jobs take 6 hours and the morning has 6. Nothing can be wasted.",
        learned: "A plan starts with a list and a time guess for each job. Adding the guesses shows if the day is possible.",
        quiz: { q: "Why guess how long each job takes?", options: ["To see if everything fits in the day", "To make the list look longer", "Because farms always run late"], answer: 0 },
        labels: hrs(6, 6),
        jobs: [J("milk", "Milk the cows", "🐄", 1, "barn", 10), J("hens", "Feed the hens", "🐔", 1, "barn", 6), J("eggs", "Collect eggs", "🥚", 1, "barn", 6), J("water", "Water the garden", "💧", 2, "field", 8), J("fence", "Mend the fence", "🔧", 1, "field", 5)],
    }),
    make({
        id: "plan-blocks",
        world: 0,
        title: "Time blocks",
        story: "Some jobs only work at certain times. The milk is best early, and the egg stall is only open from 9:00 to 12:00.",
        goalText: "Plan all six jobs. Milk before 8:00. Run the egg stall inside its opening hours (the green band shows it).",
        hint: "Tap a card to see its allowed time as a green band. Fix the jobs with a window first, then fill the gaps.",
        learned: "A time block is a slot with a name on it. Fix the jobs that have a set time first, then fit the flexible ones around them.",
        quiz: { q: "Which jobs do you place first?", options: ["The ones with a fixed time window", "The shortest ones", "The ones you like best"], answer: 0 },
        labels: hrs(6, 8),
        jobs: [J("milk", "Milk the cows", "🐄", 1, "barn", 10, { window: [0, 2] }), J("pigs", "Feed the pigs", "🐖", 1, "barn", 6), J("hay", "Stack hay bales", "🌾", 2, "field", 7), J("stall", "Run the egg stall", "🧺", 2, "market", 12, { window: [3, 6] }), J("eggs", "Collect eggs", "🥚", 1, "barn", 6), J("weeds", "Pull weeds", "🌿", 1, "field", 4)],
    }),
    make({
        id: "plan-helpers",
        world: 0,
        title: "Two helpers",
        story: "Your cousin Max came to help. Two workers can do two jobs at the same time. Ten hours of work, but you want to be done early.",
        goalText: "Plan all seven jobs on two workers and finish by 12:00. Finishing at 11:00 is perfect.",
        hint: "Ten hours of work shared by two workers is five hours each. Try to keep both rows busy.",
        learned: "More hands means jobs can run in parallel. The day ends when the busiest worker finishes, so share the work evenly.",
        quiz: { q: "Ten hours of work, two equal workers. What is the shortest possible day?", options: ["Ten hours", "Five hours", "Two hours"], answer: 1 },
        labels: hrs(6, 6),
        lanes: 2,
        objective: "makespan",
        jobs: [J("a", "Pick apples", "🍎", 2, "field", 5), J("b", "Clean the barn", "🧹", 2, "barn", 5), J("c", "Pack the eggs", "🥚", 2, "barn", 5), J("d", "Feed the pigs", "🐖", 1, "barn", 5), J("e", "Water the beans", "💧", 1, "field", 5), J("f", "Oil the gate", "🛠️", 1, "field", 5), J("g", "Brush the horse", "🐴", 1, "barn", 5)],
    }),
    make({
        id: "plan-market",
        world: 0,
        title: "Fresh for the shop",
        story: "The shop wants fresh milk by 9:00. Milk spoils the moment it is late. Milk first, then bottle it, then deliver.",
        goalText: "Plan all six jobs. The milk has to reach the shop by 9:00, or it spoils.",
        hint: "The milk chain is milk, bottle, deliver. Put the whole chain first. The rest can wait.",
        learned: "A deadline works backwards. Start with the job that must be done by a given time, then place everything it needs before it.",
        quiz: { q: "The shop needs milk by 9:00. When do you plan the milking?", options: ["Early enough for bottling and the trip", "At 9:00 sharp", "After lunch"], answer: 0 },
        labels: hrs(6, 7),
        jobs: [J("milk", "Milk the cows", "🐄", 1, "barn", 10), J("bottle", "Bottle the milk", "🍼", 1, "barn", 8, { deps: ["milk"] }), J("shop", "Deliver to the shop", "🚚", 1, "market", 14, { deps: ["bottle"], deadline: 3, decay: 14 }), J("eggs", "Collect eggs", "🥚", 1, "barn", 5), J("garden", "Water the garden", "💧", 2, "field", 6), J("fence", "Mend the fence", "🔧", 1, "field", 3)],
    }),

    // ===== World 2: Priorities =====
    make({
        id: "pri-matrix-1",
        world: 1,
        title: "Urgent or important?",
        story: "A job is urgent if it needs you now. It is important if it matters for what you want. These are not the same. Sort the cards.",
        goalText: "Drop each card into the right box of the Eisenhower matrix.",
        hint: "Ask two questions. Does it matter a lot? Does it need to happen very soon? Both yes means do it now.",
        learned: "The Eisenhower matrix sorts jobs by urgent and important. Do the urgent and important ones now. Plan the important ones that are not urgent. Hand off the urgent ones that are not important. Drop the rest.",
        quiz: { q: "A job is important but not urgent. What do you do?", options: ["Give it a date and plan it", "Ignore it", "Hand it to someone else"], answer: 0 },
        kind: "matrix",
        labels: ["", ""],
        jobs: [
            M("cow", "A cow is limping badly", "🐄", "do", "It hurts the animal and it cannot wait."),
            M("seed", "Plan next year's crops", "🌱", "plan", "It matters a lot, but it has no deadline today."),
            M("parcel", "Collect a neighbour's parcel", "📦", "hand", "It feels urgent, but someone else can do it."),
            M("memes", "Scroll funny farm videos", "📱", "drop", "Not urgent and not important."),
            M("roof", "The barn roof leaks, storm tonight", "⛈️", "do", "The storm is coming and the hay is at stake."),
            M("tractor", "Service the tractor before spring", "🔧", "plan", "Important, and there is still time."),
        ],
    }),
    make({
        id: "pri-matrix-2",
        world: 1,
        title: "Trickier cards",
        story: "Some cards are tempting. A beeping phone feels urgent, but is it important? Look at each one carefully.",
        goalText: "Sort all eight cards into the matrix.",
        hint: "Phone pings and post often feel urgent but are not important. Saving money has no deadline but matters a lot.",
        learned: "Most of the important work is never urgent, so it needs a date on the calendar or it never happens.",
        quiz: { q: "Which kind of job is the easiest to forget?", options: ["Urgent and important", "Important but not urgent", "Urgent but not important"], answer: 1 },
        kind: "matrix",
        labels: ["", ""],
        jobs: [
            M("tax", "Tax forms are due in two days", "🧾", "do", "A fine is coming, and only you can sign."),
            M("irrig", "Learn a better way to water", "💧", "plan", "It saves water for years, but no one is waiting."),
            M("text", "Answer a text about a flyer", "✉️", "hand", "Quick to feel urgent, easy for a helper."),
            M("gnome", "Repaint the garden gnome", "🧙", "drop", "Nice, but it changes nothing."),
            M("lamb", "Vet visit for the lambs is on Friday", "🐑", "do", "The date is close and the lambs matter."),
            M("save", "Put money aside each month", "💰", "plan", "It matters for the future and it has no alarm clock."),
            M("leaflets", "Sort the leaflets in the post", "📬", "hand", "Someone else can read them and tell you the news."),
            M("colour", "Check new tractor paint colours", "🎨", "drop", "Fun, and it does not change the farm."),
        ],
    }),
    make({
        id: "pri-first",
        world: 1,
        title: "Important first",
        story: "A storm hits at 14:00. You have 8 hours and 11 hours of jobs. Do the important ones first.",
        goalText: "Score at least 50 points. The roof and the sick cow come first.",
        hint: "Points per hour show what is worth your time. The roof (20) and the cow (15) are urgent. Skip the low-point jobs.",
        learned: "When time is short, protect the important jobs first. The small jobs go in the gaps, or not at all.",
        quiz: { q: "You can't do everything. What goes on the board first?", options: ["The most important jobs", "The easiest jobs", "The jobs you started yesterday"], answer: 0 },
        labels: hrs(8, 8),
        objective: "score",
        must: [],
        jobs: [J("roof", "Fix the barn roof", "🏠", 3, "barn", 20, { deadline: 6, decay: 20 }), J("cow", "Check the sick cow", "🐄", 1, "barn", 15, { deadline: 2, decay: 15 }), J("mail", "Reply to catalogue emails", "✉️", 2, "office", 2), J("gnome", "Paint the gnome", "🧙", 2, "field", 1), J("feed", "Order winter feed", "🌾", 1, "office", 9), J("seeds", "Sort seed packets", "🌱", 2, "barn", 6)],
    }),
    make({
        id: "pri-8020",
        world: 1,
        title: "The 80/20 idea",
        story: "Often a few jobs bring most of the result. This is the Pareto idea, a rule of thumb and not a law. Find the vital few.",
        goalText: "You have 6 hours. Choose the jobs that earn the most points.",
        hint: "Each job takes 2 hours, so only three fit. Two cards are worth much more than the rest.",
        learned: "The Pareto principle says that roughly 80% of the results often come from 20% of the causes. It is a rule of thumb, so check your own numbers.",
        quiz: { q: "In a list of seven jobs, two bring most of the value. What do you do first?", options: ["The two big ones", "The seven in order", "The easiest five"], answer: 0 },
        labels: hrs(8, 6),
        must: [],
        jobs: [J("cheese", "Sell cheese at the market", "🧀", 2, "market", 40), J("pump", "Fix the broken water pump", "⛲", 2, "field", 38), J("barn", "Sweep the barn", "🧹", 2, "barn", 6), J("tools", "Sort the tools", "🧰", 2, "barn", 5), J("sign", "Polish the farm sign", "🪧", 2, "market", 4), J("shelf", "Rearrange the shelf", "📚", 2, "barn", 3), J("jars", "Label the jars", "🏷️", 2, "barn", 2)],
    }),
    make({
        id: "pri-no",
        world: 1,
        title: "Learn to say no",
        story: "Everyone wants something today. You have 8 hours, and the asks add up to 22. A good plan includes the word no.",
        goalText: "Choose the jobs that earn the most points in 8 hours. Leave the rest.",
        hint: "Compare points per hour, then check that your choice fills the day. A big job can be worth less than two small ones.",
        learned: "Saying no to some jobs is how you keep your promises on the rest. Pick the work with the best value for your hours.",
        quiz: { q: "Your day is full and someone asks for one more thing. What is a good answer?", options: ["Yes, and stay late", "Not today, maybe next week", "Yes, but do it badly"], answer: 1 },
        labels: hrs(8, 8),
        must: [],
        jobs: [J("a", "Rebuild the chicken run", "🐔", 4, "field", 14), J("b", "Make the weekly cheese", "🧀", 3, "barn", 10), J("c", "Paint the shop front", "🎨", 3, "market", 9), J("d", "Check the beehives", "🐝", 2, "field", 7), J("e", "Help at the neighbour's party", "🎉", 5, "market", 12), J("f", "Redo the old shed roof", "🏚️", 4, "barn", 5), J("g", "Answer a fan letter", "💌", 1, "office", 2)],
    }),

    // ===== World 3: Order matters =====
    make({
        id: "ord-chain",
        world: 2,
        title: "Plough, plant, water",
        story: "You can't plant before you plough, or water seeds that are not in the ground. The cards are in the wrong order on purpose.",
        goalText: "Plan all jobs in the right order. Everything must be done by 12:00.",
        hint: "Arrows of order: buy seeds and plough, then plant, then water. Tap a card to see what it needs.",
        learned: "A dependency says that one job must finish before another can start. Break the order and the plan fails, even if nothing overlaps.",
        quiz: { q: "What happens if you plant before the plough has finished?", options: ["The plan is broken", "The crop grows faster", "Nothing, it is fine"], answer: 0 },
        labels: hrs(6, 6),
        objective: "makespan",
        jobs: [J("water", "Water the seedlings", "💧", 1, "field", 6, { deps: ["plant"] }), J("plant", "Plant the seeds", "🌱", 1, "field", 8, { deps: ["plough", "seeds"] }), J("fence", "Mend the fence", "🔧", 1, "field", 3), J("plough", "Plough the field", "🚜", 2, "field", 6), J("seeds", "Buy seeds", "🛍️", 1, "market", 4)],
    }),
    make({
        id: "ord-cpm-1",
        world: 2,
        title: "Find the critical path",
        story: "To fill the hay loft you cut hay, dry it, fix the loft door, then stack. Drying and the door can happen at the same time.",
        goalText: "Tap the jobs that make up the critical path and type how many hours the whole project takes.",
        hint: "Add up each route from start to end. The longest route sets the time. Jobs on it have no slack.",
        learned: "The critical path is the longest chain of dependent jobs. It sets the shortest time for the whole project. Jobs off that path have slack.",
        quiz: { q: "What is slack?", options: ["How long a job can slip without delaying the project", "A rest day", "Extra workers"], answer: 0 },
        kind: "cpm",
        showCpm: true,
        labels: ["", ""],
        jobs: [J("hay", "Cut the hay", "🌾", 3, "field", 0), J("dry", "Dry the hay", "☀️", 4, "field", 0, { deps: ["hay"] }), J("door", "Fix the loft door", "🚪", 2, "barn", 0, { deps: ["hay"] }), J("stack", "Stack the loft", "🏠", 5, "barn", 0, { deps: ["dry", "door"] })],
    }),
    make({
        id: "ord-cpm-2",
        world: 2,
        title: "Jam day",
        story: "You are making jam. Some jobs run side by side. Watch out: sometimes two routes are tied for longest.",
        goalText: "Mark every job on a critical path and give the project length in hours.",
        hint: "Check each route. If two routes have the same length, both are critical.",
        learned: "A project can have more than one critical path. Slow down any job on any of them and the end moves later.",
        quiz: { q: "Two routes are both the longest. What is true?", options: ["Both are critical", "Only the first is critical", "Neither is critical"], answer: 0 },
        kind: "cpm",
        showCpm: true,
        labels: ["", ""],
        jobs: [J("pick", "Pick the berries", "🍓", 3, "field", 0), J("jars", "Buy the jars", "🫙", 2, "market", 0), J("wash", "Wash the jars", "🧼", 1, "barn", 0, { deps: ["jars"] }), J("boil", "Boil the jam", "🍯", 4, "barn", 0, { deps: ["pick", "wash"] }), J("label", "Print the labels", "🏷️", 1, "barn", 0, { deps: ["jars"] }), J("pack", "Pack the boxes", "📦", 2, "barn", 0, { deps: ["boil", "label"] })],
    }),
    make({
        id: "ord-workers",
        world: 2,
        title: "More workers, same end",
        story: "The hay job again, but now with two workers. Will they finish faster than the critical path?",
        goalText: "Plan all four jobs on two workers. Finish as early as you can.",
        hint: "Put the long route on one worker. The door can go to the other worker while the hay dries.",
        learned: "No number of workers can beat the critical path. Extra people only help with jobs that can run at the same time.",
        quiz: { q: "Would a third worker finish the hay project sooner?", options: ["No, the critical path sets the time", "Yes, by a lot", "Yes, but only on Mondays"], answer: 0 },
        labels: hrs(6, 12),
        lanes: 2,
        objective: "makespan",
        jobs: [J("stack", "Stack the loft", "🏠", 5, "barn", 5, { deps: ["dry", "door"] }), J("hay", "Cut the hay", "🌾", 3, "barn", 5), J("door", "Fix the loft door", "🚪", 2, "barn", 5, { deps: ["hay"] }), J("dry", "Dry the hay", "☀️", 4, "barn", 5, { deps: ["hay"] })],
    }),
    make({
        id: "ord-slack",
        world: 2,
        title: "Spend the slack",
        story: "Jam day with two workers. The label printing has slack. Use it, but do not touch the critical jobs.",
        goalText: "Plan all six jobs on two workers and finish in 9 hours.",
        hint: "Keep the critical jobs (berries, jars, washing, boiling, packing) in a straight line. Put the labels in the gap.",
        learned: "Slack is free time on jobs off the critical path. Use it for flexibility, and never let a critical job wait.",
        quiz: { q: "Which job can you delay the most without a problem?", options: ["One with lots of slack", "One on the critical path", "The longest job"], answer: 0 },
        labels: hrs(6, 10),
        lanes: 2,
        objective: "makespan",
        jobs: [J("pick", "Pick the berries", "🍓", 3, "barn", 5), J("jars", "Buy the jars", "🫙", 2, "barn", 5), J("wash", "Wash the jars", "🧼", 1, "barn", 5, { deps: ["jars"] }), J("boil", "Boil the jam", "🍯", 4, "barn", 5, { deps: ["pick", "wash"] }), J("label", "Print the labels", "🏷️", 1, "barn", 5, { deps: ["jars"] }), J("pack", "Pack the boxes", "📦", 2, "barn", 5, { deps: ["boil", "label"] })],
    }),
    make({
        id: "ord-cpm-3",
        world: 2,
        title: "Raise the barn",
        story: "A bigger project. The timber takes six days to arrive, but you can order it early. Try the delay buttons to see what a slip does.",
        goalText: "Find the critical path of the barn project and the total time in days.",
        hint: "Use the delay button on a job. If the project gets longer, the job is critical.",
        learned: "Delay a critical job and the whole project moves. Delay a job with slack by less than its slack and nothing changes.",
        quiz: { q: "The timber is late by 2 days but it has 3 days of slack. What happens?", options: ["The project is not delayed", "The project is 2 days late", "The project is 3 days late"], answer: 0 },
        kind: "cpm",
        showCpm: true,
        labels: ["", ""],
        jobs: [J("site", "Clear the site", "🧱", 2, "field", 0), J("found", "Dig the foundation", "⛏️", 3, "field", 0, { deps: ["site"] }), J("frame", "Raise the frame", "🪵", 5, "field", 0, { deps: ["found"] }), J("wood", "Order the timber", "📝", 1, "office", 0), J("deliver", "Timber delivery", "🚚", 6, "office", 0, { deps: ["wood"] }), J("roof", "Build the roof", "🏠", 4, "field", 0, { deps: ["frame", "deliver"] }), J("walls", "Build the walls", "🧱", 3, "field", 0, { deps: ["frame"] }), J("paint", "Paint it red", "🎨", 2, "field", 0, { deps: ["walls", "roof"] })],
    }),

    // ===== World 4: Deadlines =====
    make({
        id: "dl-edd",
        world: 3,
        title: "Due dates first",
        story: "One worker, five jobs, five different due times. Late is bad, and the worst lateness counts. Put the job due soonest first.",
        goalText: "Keep the biggest lateness at 3 hours or less (1 is the best possible). Compare with the auto-plan buttons.",
        hint: "Sort by due time. Earliest due date first is called EDD and it minimises the largest lateness.",
        learned: "With one worker and all jobs ready, doing the earliest due date first minimises the largest lateness. This is Jackson's rule (EDD).",
        quiz: { q: "Which order minimises the largest lateness on one worker?", options: ["Earliest due date first", "Shortest job first", "Longest job first"], answer: 0 },
        labels: hrs(6, 12),
        objective: "maxLateness",
        compare: true,
        jobs: [J("mow", "Mow the lawn", "🌿", 3, "field", 5, { deadline: 6 }), J("straw", "Pick strawberries", "🍓", 2, "field", 5, { deadline: 3 }), J("eggs", "Pack the eggs", "🥚", 1, "barn", 5, { deadline: 5 }), J("fence", "Fix the fence", "🔧", 4, "field", 5, { deadline: 10 }), J("milk", "Deliver the milk", "🥛", 1, "market", 5, { deadline: 2 })],
    }),
    make({
        id: "dl-spt",
        world: 3,
        title: "Shortest job first",
        story: "Six customers wait at the gate. Each one leaves happy only when their own job is done. You want the average wait to be short.",
        goalText: "Make the total of all finishing times (the sum) 33 or less. 28 is the best possible.",
        hint: "Do the quick jobs first. A long job at the front makes everyone wait for it.",
        learned: "To minimise the average time that jobs wait (their total completion time), do the shortest job first. This is the SPT rule.",
        quiz: { q: "Which rule gives the smallest average wait for jobs that are all ready now?", options: ["Shortest job first", "Longest job first", "Random order"], answer: 0 },
        labels: hrs(6, 10),
        objective: "totalCompletion",
        compare: true,
        jobs: [J("a", "Sharpen the plough", "🔧", 3, "barn", 5), J("b", "Grease the gate", "🚪", 1, "barn", 5), J("c", "Shoe the horse", "🐴", 2, "barn", 5), J("d", "Fill the trough", "💧", 1, "barn", 5), J("e", "Fix the wheel", "🛞", 2, "barn", 5), J("f", "Brush the dog", "🐕", 1, "barn", 5)],
    }),
    make({
        id: "dl-wspt",
        world: 3,
        title: "Who matters more?",
        story: "The customers are not equal. A restaurant order has weight 4, a friend has weight 1. A long wait for a heavy customer costs more.",
        goalText: "Get the weighted total (weight times finish time, added up) to 90 or less. Lower is better.",
        hint: "Divide the hours by the weight. The smallest ratio goes first.",
        learned: "With weights, order by hours divided by weight, smallest first. This is the weighted shortest processing time rule (Smith's rule).",
        quiz: { q: "A job takes 4 hours and has weight 4. Another takes 1 hour and has weight 1. Which goes first?", options: ["They tie", "The 4 hour job", "The 1 hour job"], answer: 0 },
        labels: hrs(6, 11),
        objective: "weighted",
        compare: true,
        jobs: [J("a", "Hotel cheese order", "🧀", 4, "barn", 5, { weight: 4 }), J("b", "Friend's egg box", "🥚", 1, "barn", 5, { weight: 1 }), J("c", "Restaurant milk", "🥛", 2, "barn", 5, { weight: 4 }), J("d", "School apples", "🍎", 3, "barn", 5, { weight: 3 }), J("e", "Neighbour's honey", "🍯", 1, "barn", 5, { weight: 2 })],
    }),
    make({
        id: "dl-spoil",
        world: 3,
        title: "Crops that spoil",
        story: "Some crops are worth less each hour they wait. Strawberries spoil fast. Corn waits well.",
        goalText: "Earn at least 40 points.",
        hint: "A crop that loses points quickly goes first, unless it is worth little. Try a few orders.",
        learned: "When value drops with time, the job that loses the most per hour of waiting goes first. Check the costs of waiting, not only the due dates.",
        quiz: { q: "Which crop do you pick first?", options: ["The one that spoils fastest", "The one that is nearest to the barn", "The biggest field"], answer: 0 },
        labels: hrs(6, 10),
        must: [],
        jobs: [J("straw", "Pick strawberries", "🍓", 2, "field", 14, { deadline: 3, decay: 14 }), J("peas", "Pick peas", "🫛", 2, "field", 10, { deadline: 4, decay: 5 }), J("lettuce", "Cut lettuce", "🥬", 1, "field", 6, { deadline: 2, decay: 6 }), J("tomato", "Pick tomatoes", "🍅", 3, "field", 12, { deadline: 7, decay: 4 }), J("corn", "Cut the corn", "🌽", 3, "field", 9, { deadline: 10, decay: 3 })],
    }),
    make({
        id: "dl-late",
        world: 3,
        title: "Too many deadlines",
        story: "Six jobs each have a hard deadline, and they cannot all be on time. It is better to finish some jobs well than all of them late.",
        goalText: "Earn at least 25 points. Late jobs earn nothing.",
        hint: "If you drop one long job, several short ones may now be on time. Count what you save.",
        learned: "When a deadline cannot be met, drop the job that costs the most time for the least value. Late work that earns nothing is a waste.",
        quiz: { q: "A big job will make three smaller jobs late. What do you do?", options: ["Consider dropping the big job", "Do it first anyway", "Do half of everything"], answer: 0 },
        labels: hrs(6, 9),
        must: [],
        jobs: [J("a", "Bake the bread", "🍞", 3, "barn", 12, { deadline: 4, decay: 12 }), J("b", "Pack the eggs", "🥚", 1, "barn", 5, { deadline: 2, decay: 5 }), J("c", "Pick the apples", "🍎", 4, "field", 14, { deadline: 6, decay: 14 }), J("d", "Bottle the milk", "🍼", 1, "barn", 6, { deadline: 3, decay: 6 }), J("e", "Wash the cart", "🛒", 2, "barn", 4, { deadline: 8, decay: 4 }), J("f", "Weigh the honey", "🍯", 2, "barn", 7, { deadline: 5, decay: 7 })],
    }),

    // ===== World 5: Many hands =====
    make({
        id: "hand-two",
        world: 4,
        title: "Share the work",
        story: "Two workers, seven jobs. Try to give both the same amount of work.",
        goalText: "Finish all jobs in 12 hours or less. Eleven is perfect.",
        hint: "The jobs add up to 22 hours. Two workers can do 11 hours each if you split them evenly.",
        learned: "With parallel workers, the finishing time is set by the busiest one. An even split is the best split.",
        quiz: { q: "22 hours of work on two workers. What is the best finishing time?", options: ["11 hours", "22 hours", "8 hours"], answer: 0 },
        labels: hrs(6, 13),
        lanes: 2,
        objective: "makespan",
        jobs: [J("a", "Harvest the wheat", "🌾", 5, "field", 5), J("b", "Clean the pig pens", "🐖", 4, "barn", 5), J("c", "Mend the barn door", "🚪", 3, "barn", 5), J("d", "Dig the ditch", "⛏️", 3, "field", 5), J("e", "Wash the cart", "🛒", 2, "barn", 5), J("f", "Pack apples", "🍎", 2, "barn", 5), J("g", "Sweep the yard", "🧹", 3, "field", 5)],
    }),
    make({
        id: "hand-tractor",
        world: 4,
        title: "One tractor",
        story: "Three workers, but only one tractor. Four jobs need it, and the tractor can do only one job at a time.",
        goalText: "Plan all eight jobs on three workers and finish in 11 hours or less. Ten is perfect.",
        hint: "Look at the tractor row. It must stay busy without gaps. The other jobs fill in around it.",
        learned: "A shared resource limits the plan. When only one tractor exists, all jobs that need it must take turns, no matter how many workers you have.",
        quiz: { q: "Four tractor jobs take 10 hours in total. How short can the day be, even with ten workers?", options: ["10 hours", "5 hours", "1 hour"], answer: 0 },
        labels: hrs(6, 12),
        lanes: 3,
        objective: "makespan",
        jobs: [J("plough", "Plough the north field", "🚜", 3, "field", 5, { needs: ["tractor"] }), J("harrow", "Harrow the south field", "🚜", 2, "field", 5, { needs: ["tractor"] }), J("drill", "Sow the barley", "🚜", 2, "field", 5, { needs: ["tractor"] }), J("hay", "Turn the hay", "🚜", 3, "field", 5, { needs: ["tractor"] }), J("feed", "Feed the animals", "🐄", 1, "barn", 5), J("fence", "Fix the fence", "🔧", 2, "field", 5), J("eggs", "Pack the eggs", "🥚", 1, "barn", 5), J("clean", "Clean the barn", "🧹", 2, "barn", 5)],
    }),
    make({
        id: "hand-bottleneck",
        world: 4,
        title: "Find the bottleneck",
        story: "Four workers, one tractor. Each tractor job has a hand job that follows it. What really sets the finishing time?",
        goalText: "Plan all eight jobs on four workers. Finish in 10 hours or less. Nine is perfect.",
        hint: "Keep the tractor busy from the first hour. The last tractor job should have a short follow-up.",
        learned: "The bottleneck is the resource that limits the whole system. Adding workers does nothing until you make the bottleneck faster or use it better.",
        quiz: { q: "The tractor is the bottleneck. Which change helps most?", options: ["Keep the tractor busy all day", "Hire two more workers", "Buy a second bucket"], answer: 0 },
        labels: hrs(6, 12),
        lanes: 4,
        objective: "makespan",
        jobs: [J("plough", "Plough", "🚜", 3, "field", 5, { needs: ["tractor"] }), J("sow", "Sow by hand", "🌱", 1, "field", 5, { deps: ["plough"] }), J("harrow", "Harrow", "🚜", 2, "field", 5, { needs: ["tractor"] }), J("rake", "Rake the edges", "🍂", 1, "field", 5, { deps: ["harrow"] }), J("spray", "Spray", "🚜", 2, "field", 5, { needs: ["tractor"] }), J("wash", "Wash the sprayer", "🧼", 1, "field", 5, { deps: ["spray"] }), J("haul", "Haul manure", "🚜", 1, "field", 5, { needs: ["tractor"] }), J("stack", "Stack the pile", "💩", 1, "field", 5, { deps: ["haul"] })],
    }),
    make({
        id: "hand-batch",
        world: 4,
        title: "Batch similar jobs",
        story: "Walking between the barn, the field and the market costs 1 hour each time you change place. Group jobs that happen in the same place.",
        goalText: "Plan all six jobs for one worker. Finish in 9 hours or less. Eight is perfect. Leave a gap when you change place.",
        hint: "Put the two barn jobs together, then the two field jobs, then the two market jobs. Two changes cost two hours.",
        learned: "Switching between kinds of work has a cost. Batching similar jobs together saves the setup and travel time.",
        quiz: { q: "Six 1-hour jobs in 3 places, 1 hour to switch. What is the best day length?", options: ["8 hours", "6 hours", "11 hours"], answer: 0 },
        labels: hrs(6, 12),
        switchCost: 1,
        objective: "makespan",
        jobs: [J("b1", "Milk the cows", "🐄", 1, "barn", 5), J("f1", "Water the beans", "💧", 1, "field", 5), J("m1", "Sell the cheese", "🧀", 1, "market", 5), J("b2", "Feed the hens", "🐔", 1, "barn", 5), J("f2", "Pull the weeds", "🌿", 1, "field", 5), J("m2", "Buy new seed", "🛍️", 1, "market", 5)],
    }),
    make({
        id: "hand-cart",
        world: 4,
        title: "Market day",
        story: "The market cart leaves at 12:00 and goes only on Saturday. Both workers need it for loading. Everything must be ready before the cart leaves.",
        goalText: "Earn at least 45 points. The cart is one resource, so loading takes turns.",
        hint: "Pack the goods first, then load. The loading needs the cart, and so does the drive to the market.",
        learned: "A fixed departure is a hard deadline. Plan backwards from it, and keep the shared resource for the jobs that need it.",
        quiz: { q: "The cart leaves at 12:00 and loading takes 1 hour. When must the goods be packed?", options: ["By 11:00", "By 12:00", "By 13:00"], answer: 0 },
        labels: hrs(6, 8),
        lanes: 2,
        must: [],
        jobs: [J("eggs", "Pack the eggs", "🥚", 2, "barn", 8, { deadline: 5, decay: 8 }), J("cheese", "Pack the cheese", "🧀", 3, "barn", 12, { deadline: 5, decay: 12 }), J("bread", "Bake the bread", "🍞", 3, "barn", 9, { deadline: 5, decay: 9 }), J("load", "Load the cart", "🛒", 1, "barn", 10, { deps: ["eggs", "cheese"], needs: ["cart"], deadline: 6, decay: 10 }), J("drive", "Drive to the market", "🚚", 2, "market", 14, { deps: ["load"], needs: ["cart"], deadline: 8, decay: 14 })],
    }),

    // ===== World 6: The unexpected =====
    make({
        id: "unx-rain",
        world: 5,
        title: "Rain on the plan",
        story: "The forecast shows rain (blue hours). Jobs outside cannot be done in the rain. Look at the rain row.",
        goalText: "Plan all six jobs. Outside jobs must stay out of the rain.",
        hint: "Put the indoor jobs in the wet hours, and the outdoor jobs in the dry hours.",
        learned: "Check the forecast before you commit. Put the jobs that need good weather in the dry slots, and the others in the wet ones.",
        quiz: { q: "It will rain from 8:00 to 10:00. Which job goes there?", options: ["An indoor job", "Spraying the crops", "Cutting hay"], answer: 0 },
        labels: hrs(6, 9),
        seed: 3,
        rain: rainFor(4, 9),
        jobs: [J("hay", "Cut the hay", "🌾", 2, "field", 8, { outdoor: true }), J("spray", "Spray the apples", "🍎", 1, "field", 6, { outdoor: true }), J("plant", "Plant the beans", "🌱", 2, "field", 8, { outdoor: true }), J("cheese", "Make cheese", "🧀", 2, "barn", 8), J("clean", "Clean the barn", "🧹", 1, "barn", 4), J("books", "Do the accounts", "🧾", 1, "office", 4)],
    }),
    make({
        id: "unx-replan",
        world: 5,
        title: "The forecast changed",
        story: "This morning's plan was fine for the old forecast. Then the weather changed. Replan quickly.",
        goalText: "Fix the plan so all outdoor jobs are dry and everything is still done.",
        hint: "Find the cards with a red outline. Move them out of the rain. Keep the order of jobs that depend on each other.",
        learned: "A plan is a guess. When something changes, replan the parts that are broken and keep the rest.",
        quiz: { q: "The forecast changes. What do you do?", options: ["Replan the affected jobs", "Ignore it and hope", "Cancel the whole day"], answer: 0 },
        labels: hrs(6, 9),
        seed: 5,
        rain: rainFor(5, 9),
        start: parseSchedule("plough:0:0 plant:2:0 hay:3:0 clean:5:0 feed:6:0"),
        jobs: [J("plough", "Plough the field", "🚜", 2, "field", 8, { outdoor: true }), J("plant", "Plant the seeds", "🌱", 1, "field", 8, { outdoor: true, deps: ["plough"] }), J("hay", "Cut the hay", "🌾", 2, "field", 8, { outdoor: true }), J("clean", "Clean the barn", "🧹", 1, "barn", 4), J("feed", "Feed the animals", "🐄", 1, "barn", 6)],
    }),
    make({
        id: "unx-buffer",
        world: 5,
        title: "Leave a buffer",
        story: "The tractor repair might take longer, and so might loading. The delivery at 14:00 is fixed. Press Run to see what happens.",
        goalText: "Nothing may be late after the week runs. Plan with time to spare before the 14:00 delivery.",
        hint: "Worst case: the repair takes 2 hours more and the loading 1 hour more. Finish the planned work earlier than the delivery by that much.",
        learned: "Estimates are often too short. A buffer is time you leave on purpose before a fixed deadline, so a small delay does not become a late delivery.",
        quiz: { q: "A job might run 3 hours over. The deadline is fixed. What is a smart plan?", options: ["Finish it early with room for the extra 3 hours", "Start it at the last minute", "Skip the job"], answer: 0 },
        labels: hrs(6, 10),
        seed: 11,
        objective: "robust",
        target: 99,
        great: 9,
        jobs: [J("fix", "Repair the tractor", "🔧", 2, "barn", 8, { risk: 2 }), J("load", "Load the truck", "📦", 2, "barn", 8, { deps: ["fix"], risk: 1 }), J("deliver", "Deliver at 14:00", "🚚", 1, "market", 20, { deps: ["load"], window: [8, 9], deadline: 9 })],
    }),
    make({
        id: "unx-parkinson",
        world: 5,
        title: "Work fills the time",
        story: "Parkinson's observation: work expands to fill the time you give it. These two small jobs start as 4-hour blocks. They need much less.",
        goalText: "Fit all five jobs into the day (7 hours or less). Shrink the cards that are bigger than the work needs.",
        hint: "Tap a card and use the − button to make it shorter. Emails and the diary need only 1 hour.",
        learned: "Parkinson's law is a funny observation: a task grows to fill the time you give it. A smaller time box keeps small jobs small.",
        quiz: { q: "A 15 minute job gets a free afternoon. What often happens?", options: ["It takes the whole afternoon", "It gets finished in 5 minutes", "It disappears"], answer: 0 },
        labels: hrs(8, 8),
        objective: "makespan",
        expands: true,
        jobs: [J("mail", "Answer the emails", "✉️", 1, "office", 5, { flex: [1, 4] }), J("diary", "Write the farm diary", "📓", 1, "office", 4, { flex: [1, 4] }), J("milk", "Milk the cows", "🐄", 1, "barn", 10), J("fence", "Fix the fence", "🔧", 2, "field", 8), J("feed", "Feed the hens", "🐔", 1, "barn", 5)],
    }),
    make({
        id: "unx-timebox",
        world: 5,
        title: "Set a time box",
        story: "A time box is a fixed block you give to a job. Too long and it grows. Too short and it overruns into the vet visit at 12:00.",
        goalText: "Give the report and the shed a box that fits what they need (2 hours each). Nothing may be late when the week runs.",
        hint: "The real work takes 2 hours for both. A 1 hour box overruns. A 4 hour box wastes the day.",
        learned: "Timeboxing sets a fixed time for a task. Estimate honestly, set the box a little above the estimate, and stop when it ends.",
        quiz: { q: "A job truly needs 2 hours. What box is best?", options: ["About 2 hours", "1 hour", "A whole day"], answer: 0 },
        labels: hrs(8, 8),
        objective: "robust",
        target: 99,
        great: 7,
        expands: true,
        jobs: [J("vet", "Vet visit at 12:00", "🩺", 1, "barn", 12, { window: [4, 5], deadline: 5 }), J("report", "Write the report", "📝", 1, "office", 6, { flex: [1, 4], need: 2 }), J("shed", "Tidy the shed", "🏚️", 1, "field", 5, { flex: [1, 4], need: 2 }), J("milk", "Milk the cows", "🐄", 1, "barn", 10), J("feed", "Feed the hens", "🐔", 1, "barn", 6)],
    }),

    // ===== World 7: Habits =====
    make({
        id: "hab-routine",
        world: 6,
        title: "A daily routine",
        story: "Good days have a rhythm. Milking at 6:00 and 18:00, the same every day. Build the routine around them.",
        goalText: "Plan all eight jobs. Milk at 6:00 and at 18:00. The stall opens 10:00 to 14:00.",
        hint: "Place the two milkings and the stall first, because they have fixed times. Fill the rest in the gaps.",
        learned: "A routine fixes the jobs that repeat at the same time. That frees your head for the rest of the day.",
        quiz: { q: "Why do fixed daily times help?", options: ["You don't have to decide every day", "They make the day longer", "They are required by law"], answer: 0 },
        labels: hrs(6, 14),
        jobs: [J("m1", "Morning milking", "🐄", 1, "barn", 10, { window: [0, 1] }), J("m2", "Evening milking", "🐄", 1, "barn", 10, { window: [12, 13] }), J("feed", "Feed the hens", "🐔", 1, "barn", 5, { window: [0, 4] }), J("eggs", "Collect the eggs", "🥚", 1, "barn", 5, { release: 3 }), J("stall", "Run the stall", "🧺", 3, "market", 12, { window: [4, 8] }), J("fix", "Repair the gate", "🔧", 3, "field", 7), J("lunch", "Lunch break", "🥪", 1, "home", 6, { window: [5, 9] }), J("plan", "Plan tomorrow", "🗒️", 1, "home", 8, { window: [13, 14] })],
    }),
    make({
        id: "hab-energy",
        world: 6,
        title: "Use your energy",
        story: "In the morning you are fresh. Hard thinking jobs go best then. In this game, hard jobs only earn points before 11:00.",
        goalText: "Plan all six jobs. The hard ones (🧠) must be done before 11:00.",
        hint: "Tap a hard card to see the green band. Put easy chores in the afternoon.",
        learned: "People have high and low energy times. Do the hard jobs when you are fresh and keep easy chores for the tired hours.",
        quiz: { q: "When do you do the hardest job?", options: ["When you have the most energy", "At the end of the day", "When someone is watching"], answer: 0 },
        labels: hrs(7, 10),
        jobs: [J("books", "🧠 Do the accounts", "🧾", 2, "office", 10, { window: [0, 4] }), J("pump", "🧠 Fix the pump", "⛲", 2, "field", 10, { window: [0, 4] }), J("apples", "Pick the apples", "🍎", 2, "field", 5), J("clean", "Sweep the yard", "🧹", 2, "field", 3), J("chat", "Chat with a neighbour", "☕", 1, "home", 3), J("feed", "Feed the hens", "🐔", 1, "barn", 4)],
    }),
    make({
        id: "hab-days",
        world: 6,
        title: "Plan three days",
        story: "A week is a pattern of days. Milk every morning, cheese on Monday, the market on Wednesday afternoon.",
        goalText: "Plan all seven jobs across Monday to Wednesday. Milk each morning at 8:00. The market is on Wednesday from 11:00 to 14:00.",
        hint: "Cheese comes before packing, packing before the market. Put the market first, since it has a fixed day.",
        learned: "Plan the week from the fixed points. Recurring jobs go in first, then the one-off jobs fit in around them.",
        quiz: { q: "Which do you put in your week first?", options: ["Fixed and repeating jobs", "Jobs with no deadline", "Whatever feels fun"], answer: 0 },
        labels: dayHrs(["Mon", "Tue", "Wed"], 8, 6),
        jobs: [J("m1", "Milk (Mon)", "🐄", 1, "barn", 6, { window: [0, 1] }), J("m2", "Milk (Tue)", "🐄", 1, "barn", 6, { window: [6, 7] }), J("m3", "Milk (Wed)", "🐄", 1, "barn", 6, { window: [12, 13] }), J("cheese", "Make the cheese", "🧀", 4, "barn", 10), J("pack", "Pack the cheese", "📦", 1, "barn", 6, { deps: ["cheese"] }), J("market", "Sell at the market", "🧺", 3, "market", 14, { deps: ["pack"], window: [15, 18] }), J("plough", "Plough the field", "🚜", 3, "field", 8)],
    }),
    make({
        id: "hab-review",
        world: 6,
        title: "Review the week",
        story: "Last week's plan is on the board and it went badly. Two jobs were late. Look at what went wrong and plan next week better.",
        goalText: "Replan to reach the target score with no late jobs.",
        hint: "Find the jobs marked late. Move the urgent job earlier, and let the job with the long deadline wait.",
        learned: "A weekly review asks what went well, what went wrong, and what to change. Then you make the next plan with that in mind.",
        quiz: { q: "A job was late last week. What is a good review question?", options: ["What made it late, and what will I change?", "Who is to blame?", "Can I forget it?"], answer: 0 },
        labels: hrs(8, 10),
        start: parseSchedule("clean:0:0 cheese:2:0 order:5:0 hay:6:0 books:9:0"),
        jobs: [J("clean", "Clean the dairy", "🧹", 2, "barn", 4, { deadline: 10, decay: 2 }), J("cheese", "Make the cheese", "🧀", 3, "barn", 14, { deadline: 4, decay: 14 }), J("order", "Order the feed", "🌾", 1, "office", 8, { deadline: 3, decay: 8 }), J("hay", "Turn the hay", "🚜", 2, "field", 10, { deadline: 7, decay: 5 }), J("books", "Do the accounts", "🧾", 1, "office", 5, { deadline: 10, decay: 1 })],
    }),
];

export const levelById = (id: string) => LEVELS.find((l) => l.id === id);
