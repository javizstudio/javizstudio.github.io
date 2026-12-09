// All Stay Safe activities. Plain data, no React.
// Wording follows NSPCC "Talk PANTS", NHTSA and RoSPA road advice, NFPA and fire service escape advice,
// and Childline / UK child internet safety advice. See notes.ts for the list of sources.
import type { Service } from "./countries";

export type Option = { id: string; icon: string; text: string; right: boolean; why: string };
export type Round = { prompt: string; options: Option[] };

export type Spot = { id: string; thing: string; x: number; y: number; r: number; hazard: boolean; label: string; why: string };
export type SortItem = { id: string; icon: string; text: string; side: string; why: string };
export type Step = { id: string; icon: string; text: string; why: string };

export type Body =
    | { kind: "choose"; rounds: Round[]; scene?: "fire" }
    | { kind: "hazards"; scene: "kitchen" | "living"; prompt: string; spots: Spot[] }
    | { kind: "sort"; prompt: string; left: { side: string; icon: string; label: string }; right: { side: string; icon: string; label: string }; items: SortItem[] }
    | { kind: "order"; prompt: string; steps: Step[] }
    | { kind: "cross"; mode: "free" | "lights"; prompt: string }
    | { kind: "circle"; prompt: string; items: SortItem[] }
    | { kind: "phone-dial"; prompt: string; needs: Service[] }
    | { kind: "phone-call"; prompt: string; need: Service; rounds: Round[] };

export type Activity = {
    id: string;
    world: number;
    title: string;
    icon: string;
    intro: string; // what Pip says first
    learned: string; // one line to remember
    alarm?: boolean; // plays the smoke alarm sample button
    body: Body;
};

export type World = { id: string; icon: string; title: string; blurb: string; colour: string };

export const WORLDS: World[] = [
    { id: "road", icon: "🚦", title: "Road safety", blurb: "Cross the street with Pip. Stop, look and listen.", colour: "#f59e0b" },
    { id: "home", icon: "🏠", title: "Safe at home", blurb: "Spot the tricky things. Know what to do if an alarm beeps.", colour: "#ef4444" },
    { id: "water", icon: "🏖️", title: "Water and sun", blurb: "Splash safely and stay sun smart.", colour: "#0ea5e9" },
    { id: "online", icon: "💻", title: "Online safety", blurb: "Keep private things private. Tell a grown-up if it feels wrong.", colour: "#8b5cf6" },
    { id: "body", icon: "🧡", title: "My body and my helpers", blurb: "My body is mine. I know who can help me.", colour: "#ec4899" },
    { id: "help", icon: "📞", title: "Getting help", blurb: "Learn when and how to call. Practise on a pretend phone.", colour: "#10b981" },
];

const o = (id: string, icon: string, text: string, right: boolean, why: string): Option => ({ id, icon, text, right, why });

export const ACTIVITIES: Activity[] = [
    // ---------------------------------------------------------------- 0 road
    {
        id: "road-place",
        world: 0,
        title: "A safe place to cross",
        icon: "🚸",
        intro: "Hi, I am Pip! Max and I want to cross the road. Let's pick a good spot.",
        learned: "Cross at a crossing or lights. If there is none, pick a clear, straight spot.",
        body: {
            kind: "choose",
            rounds: [
                {
                    prompt: "Where is the safest place to cross?",
                    options: [
                        o("a", "🚦", "At the crossing with lights", true, "Yes! Drivers can see the crossing and know to stop."),
                        o("b", "🚗", "Between two parked cars", false, "Drivers cannot see you there. Pick a place where everyone can see you."),
                        o("c", "↪️", "Just round a bend", false, "Cars come round a bend fast. Pick a straight, clear place."),
                    ],
                },
                {
                    prompt: "There is no crossing nearby. What is the best choice?",
                    options: [
                        o("a", "👀", "A quiet, straight spot with a clear view", true, "Yes! You can see far, and drivers can see you."),
                        o("b", "🌳", "Behind a big bush", false, "A bush hides you. Pick a spot with a clear view."),
                        o("c", "🏃", "Run across as fast as I can", false, "Running can make you trip. Walk, and keep looking."),
                    ],
                },
            ],
        },
    },
    {
        id: "road-look",
        world: 0,
        title: "Stop, look, listen",
        icon: "👀",
        intro: "Let's cross the quiet street. Stop at the kerb. Then look and listen.",
        learned: "Stop at the kerb. Look all ways. Listen. Keep looking while you cross.",
        body: { kind: "cross", mode: "free", prompt: "Help Max cross. Wait for a clear road, then press Go." },
    },
    {
        id: "road-lights",
        world: 0,
        title: "The green person",
        icon: "🚥",
        intro: "This crossing has lights. The red person says wait. The green person says go.",
        learned: "Press the button. Wait for the green person. Still look before you walk.",
        body: { kind: "cross", mode: "lights", prompt: "Wait for the green person. Do not start when it flashes." },
    },
    {
        id: "road-hand",
        world: 0,
        title: "Hold a grown-up's hand",
        icon: "🤝",
        intro: "Near roads, we stay close to a grown-up. Let's see how.",
        learned: "Hold a grown-up's hand near roads and in car parks.",
        body: {
            kind: "choose",
            rounds: [
                {
                    prompt: "The road is busy. What do you do?",
                    options: [
                        o("a", "🤝", "Hold a grown-up's hand", true, "Yes! Holding hands keeps you together."),
                        o("b", "🦸", "Walk alone, I am big now", false, "Even big kids stay close to a grown-up on busy roads."),
                        o("c", "👋", "Let go to wave at a friend", false, "Wave with your other hand. Keep holding on."),
                    ],
                },
                {
                    prompt: "You walk through a car park. What is safest?",
                    options: [
                        o("a", "🅿️", "Hold hands and walk, never run", true, "Yes! Cars can move in car parks, so we stay close."),
                        o("b", "🏃", "Run ahead to the car", false, "Drivers might not see you. Stay with your grown-up."),
                        o("c", "🎈", "Play between the cars", false, "Parked cars hide you. Car parks are not for playing."),
                    ],
                },
            ],
        },
    },
    {
        id: "road-seen",
        world: 0,
        title: "Be seen",
        icon: "🧥",
        intro: "It is getting dark. Drivers need to see us. What helps?",
        learned: "Bright and shiny things help drivers see you. A light helps even more.",
        body: {
            kind: "choose",
            rounds: [
                {
                    prompt: "It is dark and rainy. What should Max wear?",
                    options: [
                        o("a", "🟡", "A bright coat with shiny stripes", true, "Yes! Bright and shiny colours show up well."),
                        o("b", "⚫", "A black hoodie", false, "Dark clothes are hard to see at night."),
                        o("c", "🔵", "A dark blue coat", false, "Dark colours blend in with the night."),
                    ],
                },
                {
                    prompt: "What else helps you be seen?",
                    options: [
                        o("a", "🔦", "A torch or a light that shines", true, "Yes! A light tells drivers where you are."),
                        o("b", "🙈", "Walking in the dark with no light", false, "Drivers cannot see you. Carry a light."),
                        o("c", "🎧", "Loud headphones", false, "Loud sound hides the noise of cars. Keep your ears free."),
                    ],
                },
            ],
        },
    },
    {
        id: "road-belt",
        world: 0,
        title: "Seat belts and boosters",
        icon: "🚗",
        intro: "Time for a car trip. First, we buckle up!",
        learned: "Buckle up on every trip. Use a booster until the belt fits you.",
        body: {
            kind: "choose",
            rounds: [
                {
                    prompt: "When do you wear a seat belt?",
                    options: [
                        o("a", "✅", "Every trip, even a short one", true, "Yes! Short trips need a belt too."),
                        o("b", "🛣️", "Only on long trips", false, "Short trips need a belt too."),
                        o("c", "😴", "Only when I feel sleepy", false, "A belt keeps you safe all the time."),
                    ],
                },
                {
                    prompt: "Who needs a booster seat?",
                    options: [
                        o("a", "📏", "Children until the belt fits them", true, "Yes! A booster lifts you so the belt sits right."),
                        o("b", "🙅", "Nobody does", false, "A booster helps the belt fit smaller children."),
                        o("c", "👶", "Only tiny babies", false, "Children need a booster for longer. Ask a grown-up when the belt fits."),
                    ],
                },
                {
                    prompt: "Where does the belt go?",
                    options: [
                        o("a", "🎗️", "Flat across my chest and lap", true, "Yes! That is where the belt works best."),
                        o("b", "💪", "Under my arm", false, "The belt should go over your shoulder and chest."),
                        o("c", "🪑", "Behind my back", false, "A belt behind you cannot help. Wear it across your chest."),
                    ],
                },
            ],
        },
    },
    {
        id: "road-helmet",
        world: 0,
        title: "Bike helmets",
        icon: "🚲",
        intro: "Max is going for a bike ride. Let's check the helmet.",
        learned: "Wear a helmet every ride. Flat on your head, strap snug.",
        body: {
            kind: "choose",
            rounds: [
                {
                    prompt: "When do you wear a helmet?",
                    options: [
                        o("a", "⛑️", "Every time I ride a bike or scooter", true, "Yes! Every ride, short or long."),
                        o("b", "🐢", "Only when I ride fast", false, "Wear it on slow rides too."),
                        o("c", "👀", "Only when someone is watching", false, "A helmet is for you, every time."),
                    ],
                },
                {
                    prompt: "How should the helmet sit?",
                    options: [
                        o("a", "📐", "Flat on my head, strap snug", true, "Yes! Level and snug, so it stays on."),
                        o("b", "🎩", "Pushed back on my head", false, "Pull it down level, so it covers your forehead."),
                        o("c", "🪢", "With the strap loose", false, "A loose strap lets it slip. Ask a grown-up to tighten it."),
                    ],
                },
            ],
        },
    },
    // ---------------------------------------------------------------- 1 home
    {
        id: "home-kitchen",
        world: 1,
        title: "Kitchen check",
        icon: "🍳",
        intro: "Let's be safety detectives! Tap the things that are not safe.",
        learned: "Pan handles point in. Hot things stay away from the edge. Medicines and cleaners go up high.",
        body: {
            kind: "hazards",
            scene: "kitchen",
            prompt: "Find the 4 things that need a grown-up to fix.",
            spots: [
                { id: "pan", thing: "pan", x: 300, y: 118, r: 32, hazard: true, label: "Pan", why: "The pan handle sticks out. A grown-up should turn it inwards." },
                { id: "kettle", thing: "kettle", x: 210, y: 128, r: 24, hazard: true, label: "Kettle", why: "A hot kettle at the edge. Stay away and ask a grown-up." },
                { id: "spray", thing: "spray", x: 60, y: 216, r: 24, hazard: true, label: "Cleaner", why: "Cleaning products go up high or in a locked cupboard." },
                { id: "pills", thing: "pills", x: 90, y: 140, r: 18, hazard: true, label: "Medicine", why: "Medicines go up high. Only a grown-up gives medicine." },
                { id: "fruit", thing: "fruit", x: 150, y: 140, r: 22, hazard: false, label: "Fruit bowl", why: "A fruit bowl is fine. Yummy and safe." },
                { id: "teddy", thing: "teddy", x: 340, y: 216, r: 24, hazard: false, label: "Teddy", why: "Teddy is fine on the chair." },
                { id: "cupboard", thing: "cupboard", x: 80, y: 45, r: 40, hazard: false, label: "High cupboard", why: "A high, closed cupboard is a good place for medicines." },
                { id: "cat", thing: "cat", x: 200, y: 226, r: 24, hazard: false, label: "Cat", why: "The cat is a friend. Be gentle with pets." },
                { id: "clock", thing: "clock", x: 210, y: 42, r: 20, hazard: false, label: "Clock", why: "A clock on the wall is fine." },
            ],
        },
    },
    {
        id: "home-living",
        world: 1,
        title: "Living room check",
        icon: "🛋️",
        intro: "A baby lives here. What could be a problem for a little one?",
        learned: "Sockets are only for plugs. Babies need gates at stairs and no small things on the floor.",
        body: {
            kind: "hazards",
            scene: "living",
            prompt: "Find the 4 things to tell a grown-up about.",
            spots: [
                { id: "stairs", thing: "stairs", x: 330, y: 84, r: 40, hazard: true, label: "Stairs", why: "No gate at the top of the stairs. Tell a grown-up to close it." },
                { id: "beads", thing: "beads", x: 230, y: 226, r: 22, hazard: true, label: "Small things", why: "Small things can go in a baby's mouth. Tell a grown-up." },
                { id: "socket", thing: "socket", x: 150, y: 140, r: 20, hazard: true, label: "Socket", why: "Only plugs go in sockets. Never poke things in. Tell a grown-up." },
                { id: "heater", thing: "heater", x: 60, y: 140, r: 26, hazard: true, label: "Heater", why: "Clothes on a heater are not safe. Keep things away from heaters." },
                { id: "sofa", thing: "sofa", x: 110, y: 192, r: 38, hazard: false, label: "Sofa", why: "The sofa is fine." },
                { id: "books", thing: "books", x: 200, y: 70, r: 34, hazard: false, label: "Books", why: "Books are great. They are fine there." },
                { id: "frame", thing: "frame", x: 262, y: 48, r: 20, hazard: false, label: "Picture", why: "A picture on the wall is fine." },
                { id: "toybox", thing: "toybox", x: 300, y: 218, r: 26, hazard: false, label: "Toy box", why: "A toy box with a lid is a tidy place for toys." },
            ],
        },
    },
    {
        id: "home-medicine",
        world: 1,
        title: "Medicines and cleaners",
        icon: "💊",
        intro: "Some things look like sweets or drinks, but they are not. Let's see.",
        learned: "Never taste medicine or cleaners. Tell a grown-up if you find some.",
        body: {
            kind: "choose",
            rounds: [
                {
                    prompt: "You find a bottle of tablets. What do you do?",
                    options: [
                        o("a", "🗣️", "Leave it and tell a grown-up", true, "Yes! A grown-up will put it away."),
                        o("b", "👅", "Taste one, they look like sweets", false, "Medicine can make you poorly. Only a grown-up gives medicine."),
                        o("c", "🤝", "Share them with a friend", false, "Never share medicine. Tell a grown-up."),
                    ],
                },
                {
                    prompt: "Where do cleaning products live?",
                    options: [
                        o("a", "🔒", "High up or in a locked cupboard", true, "Yes! Out of reach keeps little ones safe."),
                        o("b", "🧸", "In the toy box", false, "Cleaners are not toys. They live up high."),
                        o("c", "⬇️", "On the floor", false, "Little hands can reach the floor. Keep them up high."),
                    ],
                },
            ],
        },
    },
    {
        id: "home-hot",
        world: 1,
        title: "Hot water and kettles",
        icon: "☕",
        intro: "Hot water is very hot. Let's stay careful.",
        learned: "Ask a grown-up for hot drinks and baths. Keep hot things away from edges.",
        body: {
            kind: "choose",
            rounds: [
                {
                    prompt: "The kettle just boiled. What do you do?",
                    options: [
                        o("a", "🙋", "Ask a grown-up to pour", true, "Yes! Grown-ups handle hot water."),
                        o("b", "🫖", "Pour it myself", false, "Hot water is too risky. Ask a grown-up."),
                        o("c", "🚶", "Carry the kettle to the table", false, "Never carry a hot kettle. Ask a grown-up."),
                    ],
                },
                {
                    prompt: "A bath is being run. Who checks the water?",
                    options: [
                        o("a", "🛁", "A grown-up checks it is just warm", true, "Yes! A grown-up checks the water first."),
                        o("b", "🦶", "I test it with my toe", false, "Let a grown-up check it first."),
                        o("c", "🔥", "I turn on only the hot tap", false, "Hot taps get very hot. Ask a grown-up."),
                    ],
                },
                {
                    prompt: "A hot drink is on the table. What is safest?",
                    options: [
                        o("a", "↔️", "Keep it back from the edge, out of reach of little ones", true, "Yes! Away from the edge is safer."),
                        o("b", "🧺", "Put it on the floor", false, "Little ones and pets can reach the floor."),
                        o("c", "👶", "Hold it while carrying a baby", false, "Never hold hot drinks near a baby."),
                    ],
                },
            ],
        },
    },
    {
        id: "home-alarm",
        world: 1,
        title: "Smoke alarm: what first?",
        icon: "🔔",
        alarm: true,
        intro: "A smoke alarm beeps to help us. Press the bell to hear a short beep. Then put the steps in order.",
        learned: "Get out, stay out, and call for help from outside.",
        body: {
            kind: "order",
            prompt: "Tap the steps in the right order.",
            steps: [
                { id: "stop", icon: "🛑", text: "The alarm beeps. Stop playing.", why: "Listen to the alarm. It is telling us to go." },
                { id: "low", icon: "🐛", text: "Walk or crawl low to the way out.", why: "The air near the floor is clearer if there is smoke." },
                { id: "out", icon: "🚪", text: "Go outside to the meeting place.", why: "Everyone meets in one spot, so we know all are safe." },
                { id: "call", icon: "📞", text: "Call for help from outside.", why: "Make the call once you are out." },
                { id: "stay", icon: "🧍", text: "Stay out. Never go back in.", why: "Firefighters will help with anything left inside." },
            ],
        },
    },
    {
        id: "home-fire",
        world: 1,
        title: "Fire escape",
        icon: "🧯",
        alarm: true,
        intro: "Let's practise getting out of the house. This is only practice, and you will do great.",
        learned: "Never hide. Crawl low under smoke. Get out, stay out, call from outside.",
        body: {
            kind: "choose",
            scene: "fire",
            rounds: [
                {
                    prompt: "The alarm beeps. You are in your room. What now?",
                    options: [
                        o("a", "🚶", "Stop and head for the way out", true, "Yes! Leave straight away."),
                        o("b", "🛏️", "Hide under the bed", false, "Never hide. Grown-ups and firefighters could not find you."),
                        o("c", "🧸", "Pack my toys first", false, "Leave the toys. You are the most important."),
                    ],
                },
                {
                    prompt: "There is smoke in the hall. How do you move?",
                    options: [
                        o("a", "🐛", "Stay low and crawl", true, "Yes! The air is clearer near the floor."),
                        o("b", "🧍", "Stand tall and walk", false, "Smoke rises. Stay low where the air is clearer."),
                        o("c", "⏳", "Wait here for a while", false, "Do not wait. Keep moving to the way out."),
                    ],
                },
                {
                    prompt: "You reach the front door. What now?",
                    options: [
                        o("a", "🌳", "Go out to the meeting place", true, "Yes! Meet everyone outside."),
                        o("b", "🐱", "Go back to find my cat", false, "Tell the firefighters about your pet. They will help."),
                        o("c", "🗄️", "Look in a cupboard", false, "Keep going. Get outside."),
                    ],
                },
                {
                    prompt: "You are outside. What now?",
                    options: [
                        o("a", "📞", "Stay out and call for help", true, "Yes! Get out, stay out, call from outside."),
                        o("b", "🚪", "Go back in to check", false, "Never go back in. Firefighters will check."),
                        o("c", "⚽", "Play in the garden", false, "Stay at the meeting place until help comes."),
                    ],
                },
            ],
        },
    },
    // ---------------------------------------------------------------- 2 water and sun
    {
        id: "water-lifeguard",
        world: 2,
        title: "Swim where we can see you",
        icon: "🏊",
        intro: "Splashing is fun! We swim where a grown-up or lifeguard can see us.",
        learned: "Swim where a lifeguard or grown-up can see you. Get out when you are asked.",
        body: {
            kind: "choose",
            rounds: [
                {
                    prompt: "Where is the best place to swim?",
                    options: [
                        o("a", "🛟", "Where a lifeguard can see me", true, "Yes! Helpers can watch over you."),
                        o("b", "🪨", "Behind the rocks, away from everyone", false, "Nobody could see you there. Swim where you can be seen."),
                        o("c", "🌊", "Far out where it is quiet", false, "Stay close to the shore, where you can be seen."),
                    ],
                },
                {
                    prompt: "A grown-up says, 'Out of the water, please.' What do you do?",
                    options: [
                        o("a", "🚶", "Get out and listen", true, "Yes! They are looking after you."),
                        o("b", "⏱️", "Stay in for one more minute", false, "Get out straight away when you are asked."),
                        o("c", "🏊", "Swim away from them", false, "Come to them and listen."),
                    ],
                },
            ],
        },
    },
    {
        id: "water-buddy",
        world: 2,
        title: "Never swim alone",
        icon: "👯",
        intro: "Is it safe, or not safe? Choose for each picture card.",
        learned: "Always swim with a grown-up watching. Never swim alone.",
        body: {
            kind: "sort",
            prompt: "Is this a safe way to swim?",
            left: { side: "safe", icon: "✅", label: "Safe" },
            right: { side: "unsafe", icon: "🛑", label: "Not safe" },
            items: [
                { id: "a", icon: "👨‍👧", text: "Swim with a grown-up watching", side: "safe", why: "Yes! A grown-up is there to help." },
                { id: "b", icon: "🛟", text: "Swim where a lifeguard is on duty", side: "safe", why: "Yes! The lifeguard can see everyone." },
                { id: "c", icon: "🦺", text: "Wear a float when a grown-up says so", side: "safe", why: "Yes! Floats help when a grown-up says to use them." },
                { id: "d", icon: "🏞️", text: "Swim alone at the lake", side: "unsafe", why: "Never swim alone. Always have a grown-up with you." },
                { id: "e", icon: "🤫", text: "Swim when nobody knows where I am", side: "unsafe", why: "Always tell a grown-up and swim with them." },
                { id: "f", icon: "🦘", text: "Jump in where I cannot see the bottom", side: "unsafe", why: "Ask a grown-up first. Water can be deeper than it looks." },
            ],
        },
    },
    {
        id: "water-sun",
        world: 2,
        title: "Sun smart",
        icon: "🧢",
        intro: "The sun is lovely, but strong. How do we look after our skin?",
        learned: "Hat, cream, shade and a shirt. Take care when the sun is strongest.",
        body: {
            kind: "sort",
            prompt: "Is this sun smart?",
            left: { side: "smart", icon: "😎", label: "Sun smart" },
            right: { side: "notsmart", icon: "🥵", label: "Not sun smart" },
            items: [
                { id: "a", icon: "🧢", text: "Wear a sun hat", side: "smart", why: "Yes! A hat shades your face." },
                { id: "b", icon: "🧴", text: "Put on sun cream", side: "smart", why: "Yes! Ask a grown-up to help, and put it on again later." },
                { id: "c", icon: "🌴", text: "Sit in the shade at midday", side: "smart", why: "Yes! The sun is strongest around the middle of the day." },
                { id: "d", icon: "👕", text: "Wear a light shirt with sleeves", side: "smart", why: "Yes! Clothes cover your skin." },
                { id: "e", icon: "☀️", text: "Play in the hot sun all day with no hat", side: "notsmart", why: "Too much sun is bad for your skin. Use shade and a hat." },
                { id: "f", icon: "☁️", text: "Skip the cream because it is cloudy", side: "notsmart", why: "The sun can still be strong on cloudy days." },
            ],
        },
    },
    {
        id: "water-drink",
        world: 2,
        title: "Drink water",
        icon: "🥤",
        intro: "Hot days make us thirsty. Water helps our bodies.",
        learned: "Sip water often on hot days. Tell a grown-up if you feel dizzy.",
        body: {
            kind: "choose",
            rounds: [
                {
                    prompt: "It is hot and you feel thirsty. What helps most?",
                    options: [
                        o("a", "💧", "A drink of water", true, "Yes! Water is best."),
                        o("b", "🥤", "Only a fizzy drink", false, "Fizzy drinks are not the best. Water is better."),
                        o("c", "🤐", "Nothing, I will wait", false, "Do not wait. Sip water."),
                    ],
                },
                {
                    prompt: "When do you sip water on a hot day?",
                    options: [
                        o("a", "🔁", "Little and often, and when I play", true, "Yes! Sip often, even if you do not feel thirsty."),
                        o("b", "😩", "Only when I feel very tired", false, "Sip before you feel tired."),
                        o("c", "🙅", "Never, I am fine", false, "Hot days need water."),
                    ],
                },
                {
                    prompt: "You feel dizzy and very hot. What do you do?",
                    options: [
                        o("a", "🌴", "Go to the shade, sip water, tell a grown-up", true, "Yes! A grown-up can help you cool down."),
                        o("b", "🏃", "Keep running around", false, "Rest in the shade and tell a grown-up."),
                        o("c", "🤐", "Say nothing", false, "Always tell a grown-up if you feel unwell."),
                    ],
                },
            ],
        },
    },
    // ---------------------------------------------------------------- 3 online
    {
        id: "online-private",
        world: 3,
        title: "Private or OK to share?",
        icon: "🔒",
        intro: "Some things are private. We keep them to ourselves online.",
        learned: "Keep your full name, address, school, phone and passwords private.",
        body: {
            kind: "sort",
            prompt: "Keep it private, or OK to share?",
            left: { side: "private", icon: "🔒", label: "Keep private" },
            right: { side: "share", icon: "💬", label: "OK to share" },
            items: [
                { id: "a", icon: "🪪", text: "My full name", side: "private", why: "Keep your full name private. A nickname is better." },
                { id: "b", icon: "🏠", text: "My home address", side: "private", why: "Never share where you live." },
                { id: "c", icon: "🏫", text: "My school name", side: "private", why: "Keep your school private. It shows where you are." },
                { id: "d", icon: "🔑", text: "My password", side: "private", why: "Passwords are secret. Only share with a parent or carer." },
                { id: "e", icon: "📱", text: "My phone number", side: "private", why: "Keep your phone number private." },
                { id: "f", icon: "🎨", text: "My favourite colour", side: "share", why: "That is fine to share." },
                { id: "g", icon: "🦁", text: "My favourite animal", side: "share", why: "That is fine to share." },
                { id: "h", icon: "😂", text: "A joke I like", side: "share", why: "Jokes are fine to share." },
            ],
        },
    },
    {
        id: "online-tell",
        world: 3,
        title: "Tell a grown-up",
        icon: "🗣️",
        intro: "Sometimes something online feels wrong. You are never in trouble for telling.",
        learned: "If something online feels wrong or strange, tell a grown-up you trust.",
        body: {
            kind: "choose",
            rounds: [
                {
                    prompt: "A message makes your tummy feel funny. What now?",
                    options: [
                        o("a", "🗣️", "Tell a grown-up I trust", true, "Yes! Telling is always the right thing."),
                        o("b", "🤫", "Keep it to myself", false, "Do not keep it secret. A grown-up can help."),
                        o("c", "💬", "Write back to them", false, "Do not reply. Show a grown-up."),
                    ],
                },
                {
                    prompt: "You see a picture that looks yucky or strange.",
                    options: [
                        o("a", "🙋", "Close it and tell a grown-up", true, "Yes! You will not be in trouble."),
                        o("b", "👀", "Look at more like it", false, "Close it and tell a grown-up."),
                        o("c", "📤", "Send it to my friends", false, "Do not pass it on. Tell a grown-up."),
                    ],
                },
            ],
        },
    },
    {
        id: "online-who",
        world: 3,
        title: "Who is it really?",
        icon: "🎭",
        intro: "People online may not be who they say. Let's think about it.",
        learned: "Online friends may not be who they say. Do not share details or meet up.",
        body: {
            kind: "choose",
            rounds: [
                {
                    prompt: "A new online friend says they are ten, like you.",
                    options: [
                        o("a", "🤔", "They might be someone else", true, "Yes! People online may not be who they say."),
                        o("b", "✅", "It must be true", false, "You cannot be sure online."),
                        o("c", "😊", "They seem nice, so it is OK", false, "Nice words do not show who someone is."),
                    ],
                },
                {
                    prompt: "They ask where you live. What do you do?",
                    options: [
                        o("a", "🙅", "Do not answer. Tell a grown-up", true, "Yes! Keep your address private."),
                        o("b", "🏠", "Tell them my street", false, "A little bit can still help them find you."),
                        o("c", "🌆", "Tell them just my town", false, "Even your town is private."),
                    ],
                },
                {
                    prompt: "They ask to meet up or chat somewhere private.",
                    options: [
                        o("a", "🛑", "Say no and tell a grown-up", true, "Yes! Always tell a grown-up."),
                        o("b", "🤫", "Say yes and keep it secret", false, "Never keep it secret. Tell a grown-up."),
                        o("c", "🚶", "Go and see", false, "Never meet an online friend alone."),
                    ],
                },
            ],
        },
    },
    {
        id: "online-kind",
        world: 3,
        title: "Kind words online",
        icon: "💛",
        intro: "Words online can make people smile or feel sad. Let's choose kind ones.",
        learned: "Use kind words online. If someone is unkind, tell a grown-up.",
        body: {
            kind: "sort",
            prompt: "Kind or unkind?",
            left: { side: "kind", icon: "💛", label: "Kind" },
            right: { side: "unkind", icon: "🚫", label: "Unkind" },
            items: [
                { id: "a", icon: "👏", text: "Great job!", side: "kind", why: "Yes, kind words help others feel good." },
                { id: "b", icon: "🎮", text: "Want to play together?", side: "kind", why: "Yes, inviting someone is kind." },
                { id: "c", icon: "🖼️", text: "I like your drawing", side: "kind", why: "Yes, a kind comment." },
                { id: "d", icon: "🙏", text: "Thanks for helping me", side: "kind", why: "Yes, thanks are kind." },
                { id: "e", icon: "👎", text: "You are rubbish at this", side: "unkind", why: "Unkind words can hurt feelings. Choose kind words." },
                { id: "f", icon: "🚷", text: "Nobody likes you", side: "unkind", why: "Unkind. Tell a grown-up if you see this." },
                { id: "g", icon: "🙊", text: "You cannot play with us", side: "unkind", why: "Leaving people out is unkind." },
            ],
        },
    },
    {
        id: "online-ask",
        world: 3,
        title: "Ask before you tap",
        icon: "🛒",
        intro: "Downloads and buying need a grown-up. Let's practise asking.",
        learned: "Ask a grown-up before you download, buy or click a pop-up.",
        body: {
            kind: "choose",
            rounds: [
                {
                    prompt: "A game says 'Download now!' What do you do?",
                    options: [
                        o("a", "🙋", "Ask a grown-up first", true, "Yes! A grown-up can check it is safe."),
                        o("b", "👆", "Tap yes quickly", false, "Wait. Ask a grown-up first."),
                        o("c", "📥", "Download it, it looks fun", false, "It might not be safe. Ask first."),
                    ],
                },
                {
                    prompt: "A game asks you to buy coins.",
                    options: [
                        o("a", "🙋", "Ask a grown-up. Never buy alone", true, "Yes! Buying is for grown-ups."),
                        o("b", "💳", "Use the card from the drawer", false, "Never use a card without asking."),
                        o("c", "🪙", "Buy a few, it is only small", false, "Even small things cost money. Ask first."),
                    ],
                },
                {
                    prompt: "A pop-up says you won a prize!",
                    options: [
                        o("a", "🛑", "Close it and tell a grown-up", true, "Yes! Pop-ups like this are tricks."),
                        o("b", "🎁", "Click to get the prize", false, "Do not click. It is a trick."),
                        o("c", "⌨️", "Type my address to get it", false, "Never type your address. Tell a grown-up."),
                    ],
                },
            ],
        },
    },
    // ---------------------------------------------------------------- 4 body
    {
        id: "body-mine",
        world: 4,
        title: "My body is mine",
        icon: "🧍",
        intro: "Your body belongs to you. Let's learn what that means.",
        learned: "My body belongs to me. Parts covered by underwear are private.",
        body: {
            kind: "choose",
            rounds: [
                {
                    prompt: "Whose body is it?",
                    options: [
                        o("a", "🙋", "Mine. My body belongs to me", true, "Yes! You are the boss of your body."),
                        o("b", "👥", "Everybody's", false, "No, it is yours."),
                        o("c", "🧑‍🤝‍🧑", "Whoever is bigger", false, "No, size does not matter. It is yours."),
                    ],
                },
                {
                    prompt: "Someone asks for a hug. You do not want one.",
                    options: [
                        o("a", "✋", "I can say no thanks. A wave or high five is fine", true, "Yes! You choose how to say hello."),
                        o("b", "🤗", "I have to hug", false, "You do not have to. It is your choice."),
                        o("c", "😠", "I must shout at them", false, "A calm, clear no is enough."),
                    ],
                },
                {
                    prompt: "Which parts are private?",
                    options: [
                        o("a", "🩲", "The parts covered by underwear", true, "Yes! Privates are private."),
                        o("b", "🖐️", "My hands", false, "Hands are not private parts. Private parts are covered by underwear."),
                        o("c", "👂", "My ears", false, "Ears are not private parts. Private parts are covered by underwear."),
                    ],
                },
            ],
        },
    },
    {
        id: "body-touch",
        world: 4,
        title: "OK and not OK",
        icon: "🙂",
        intro: "Some things are OK. Some are not. You can always tell a grown-up you trust.",
        learned: "No one should ask to see or touch your private parts. Say no and tell someone.",
        body: {
            kind: "sort",
            prompt: "Is this OK, or not OK?",
            left: { side: "ok", icon: "🙂", label: "OK" },
            right: { side: "notok", icon: "🛑", label: "Not OK, tell" },
            items: [
                { id: "a", icon: "🖐️", text: "A high five from a friend", side: "ok", why: "Yes, that is fine." },
                { id: "b", icon: "🤗", text: "A hug from family when I want one", side: "ok", why: "Yes, you chose it." },
                { id: "c", icon: "🩺", text: "A doctor checks me with my grown-up there", side: "ok", why: "Yes, a doctor can help when your grown-up is with you." },
                { id: "d", icon: "👀", text: "Someone asks to see my private parts", side: "notok", why: "Not OK. Say no, go away, tell a grown-up you trust." },
                { id: "e", icon: "🛑", text: "Someone asks me to touch their private parts", side: "notok", why: "Not OK. Say no, go away, tell a grown-up you trust." },
                { id: "f", icon: "😖", text: "Tickling goes on after I say stop", side: "notok", why: "Not OK. Stop means stop. Tell a grown-up." },
                { id: "g", icon: "😟", text: "A touch that makes me feel worried", side: "notok", why: "Trust your feelings. Tell a grown-up you trust." },
            ],
        },
    },
    {
        id: "body-secrets",
        world: 4,
        title: "Surprises and secrets",
        icon: "🎁",
        intro: "Surprises are fun and end soon. Some secrets feel worrying. Which is which?",
        learned: "Happy surprises are fine. Never keep a secret that worries you.",
        body: {
            kind: "sort",
            prompt: "A happy surprise, or a worry secret?",
            left: { side: "surprise", icon: "🎁", label: "Happy surprise" },
            right: { side: "worry", icon: "💬", label: "Worry secret, tell" },
            items: [
                { id: "a", icon: "🎂", text: "A surprise party for Gran", side: "surprise", why: "Yes! Everyone finds out soon, and it makes people happy." },
                { id: "b", icon: "🎁", text: "A present hidden until birthday", side: "surprise", why: "Yes! It is a happy surprise." },
                { id: "c", icon: "🖍️", text: "A drawing for Mum, kept secret for now", side: "surprise", why: "Yes! A happy surprise." },
                { id: "d", icon: "😟", text: "A secret that makes my tummy feel funny", side: "worry", why: "Tell a grown-up you trust. Worry secrets are not for keeping." },
                { id: "e", icon: "🤐", text: "'Do not tell your mum or dad'", side: "worry", why: "Tell a grown-up you trust. Good secrets do not need hiding from them." },
                { id: "f", icon: "🍬", text: "A gift, and 'keep it a secret'", side: "worry", why: "Tell a grown-up you trust. This is not a happy surprise." },
                { id: "g", icon: "🙁", text: "A secret that I was told never to tell", side: "worry", why: "Tell a grown-up you trust. You can always tell." },
            ],
        },
    },
    {
        id: "body-circle",
        world: 4,
        title: "My trusted circle",
        icon: "⭕",
        intro: "Trusted grown-ups help us when we are worried. Drag them into your circle.",
        learned: "Think of the grown-ups you trust. You can tell them anything. Keep telling until someone listens.",
        body: {
            kind: "circle",
            prompt: "Drag the people you could trust into the circle.",
            items: [
                { id: "a", icon: "👩", text: "Mum or Dad", side: "in", why: "Yes! A parent or carer is a trusted helper." },
                { id: "b", icon: "👵", text: "Gran or Grandad", side: "in", why: "Yes, if you trust them, they can help." },
                { id: "c", icon: "👩‍🏫", text: "My teacher", side: "in", why: "Yes! Teachers help children every day." },
                { id: "d", icon: "🧑‍⚕️", text: "My doctor or nurse", side: "in", why: "Yes! They help children stay well." },
                { id: "e", icon: "👮", text: "A police officer", side: "in", why: "Yes! Police help children who need it." },
                { id: "f", icon: "🧑‍🍳", text: "My carer at home", side: "in", why: "Yes! They look after you." },
                { id: "g", icon: "🧑‍💻", text: "Someone I only met online", side: "out", why: "Not yet. People online may not be who they say." },
                { id: "h", icon: "🚶", text: "A stranger at the park", side: "out", why: "A stranger is not in your circle. Stay with your grown-up." },
                { id: "i", icon: "🤫", text: "Someone who asks for secrets", side: "out", why: "Helpers do not ask you to keep worry secrets." },
            ],
        },
    },
    {
        id: "body-say",
        world: 4,
        title: "Say no, go, tell",
        icon: "🗣️",
        intro: "If something feels wrong, you can do three things. Let's put them in order.",
        learned: "Say no. Get away. Tell a grown-up you trust. Keep telling until someone listens.",
        body: {
            kind: "order",
            prompt: "Tap the steps in the right order.",
            steps: [
                { id: "no", icon: "🛑", text: "Say 'No, stop' in a strong voice.", why: "You have the right to say no." },
                { id: "go", icon: "🏃", text: "Go away to a safe place.", why: "Move to somewhere with people you know." },
                { id: "tell", icon: "🗣️", text: "Tell a grown-up you trust.", why: "They will listen and help." },
                { id: "again", icon: "🔁", text: "Keep telling until someone listens.", why: "It is never your fault, and you can ask for help again." },
            ],
        },
    },
    // ---------------------------------------------------------------- 5 help
    {
        id: "help-when",
        world: 5,
        title: "When do we call?",
        icon: "🆘",
        intro: "Emergency numbers are only for real emergencies. Which ones are they?",
        learned: "Call for fire, danger, or someone hurt who will not wake up. Do not call for fun.",
        body: {
            kind: "sort",
            prompt: "Do we call for help now?",
            left: { side: "call", icon: "📞", label: "Call now" },
            right: { side: "nocall", icon: "🙂", label: "No need to call" },
            items: [
                { id: "a", icon: "🏠", text: "There is a fire in the house", side: "call", why: "Yes! Get out first, then call from outside." },
                { id: "b", icon: "😴", text: "Someone is hurt and will not wake up", side: "call", why: "Yes! Call right away." },
                { id: "c", icon: "⚠️", text: "Someone is in danger and needs help now", side: "call", why: "Yes! Call right away." },
                { id: "d", icon: "💨", text: "Smoke is coming from a building", side: "call", why: "Yes! Tell the emergency service." },
                { id: "e", icon: "🧸", text: "I lost my toy", side: "nocall", why: "Ask a grown-up to help look. Emergency lines are only for emergencies." },
                { id: "f", icon: "🥱", text: "I am bored", side: "nocall", why: "Calling for fun stops help reaching people who need it." },
                { id: "g", icon: "🍪", text: "My brother took my snack", side: "nocall", why: "Tell a grown-up. This is not an emergency." },
            ],
        },
    },
    {
        id: "help-say",
        world: 5,
        title: "What to say",
        icon: "🗨️",
        intro: "On a call, the operator will ask you things. Be ready to say them calmly.",
        learned: "Say your name, where you are, and what happened. Stay on the line.",
        body: {
            kind: "order",
            prompt: "Tap the things to say, in order.",
            steps: [
                { id: "name", icon: "🙋", text: "Say your name.", why: "It helps the operator talk to you." },
                { id: "where", icon: "📍", text: "Say where you are.", why: "Helpers need to know where to go." },
                { id: "what", icon: "🗨️", text: "Say what happened.", why: "Keep it short and clear." },
                { id: "stay", icon: "☎️", text: "Stay on the phone and listen.", why: "The operator may have more questions or tips." },
            ],
        },
    },
    {
        id: "help-dial",
        world: 5,
        title: "The pretend phone",
        icon: "📱",
        intro: "This phone is pretend. It never calls anyone. Find your country's number.",
        learned: "Know the emergency number for where you live. Only call for real emergencies.",
        body: { kind: "phone-dial", prompt: "Press the numbers, then Call, for each helper.", needs: ["fire", "ambulance", "police"] },
    },
    {
        id: "help-call",
        world: 5,
        title: "Practise a pretend call",
        icon: "☎️",
        intro: "Let's practise a whole call. Gran is on the floor and will not wake up. Stay calm.",
        learned: "Stay calm, answer the questions, and stay on the line until help comes.",
        body: {
            kind: "phone-call",
            prompt: "Dial the number for an ambulance. Then answer the operator.",
            need: "ambulance",
            rounds: [
                {
                    prompt: "Operator: 'Hello, emergency. What is your name?'",
                    options: [
                        o("a", "🙋", "My name is Sam.", true, "Great. A clear name helps."),
                        o("b", "🤐", "I do not want to say.", false, "It is OK to say your name. It helps them help you."),
                        o("c", "📵", "I will hang up.", false, "Stay on the phone. The operator is there to help."),
                    ],
                },
                {
                    prompt: "Operator: 'Where are you, Sam?'",
                    options: [
                        o("a", "📍", "I am at 12 Oak Road, the red door.", true, "Great. A clear place helps helpers find you."),
                        o("b", "🤷", "Somewhere.", false, "Say as much as you can. A road name or a landmark helps."),
                        o("c", "🙈", "I will not say.", false, "The operator needs to know where to send help."),
                    ],
                },
                {
                    prompt: "Operator: 'What has happened?'",
                    options: [
                        o("a", "🗨️", "Gran fell and will not wake up.", true, "Great. Short and clear."),
                        o("b", "😄", "Nothing, I am just testing.", false, "Only call for real emergencies. This is a pretend one."),
                        o("c", "🤪", "I like your voice.", false, "Tell them what happened. Keep it short."),
                    ],
                },
                {
                    prompt: "Operator: 'Help is on the way. Please stay on the phone.'",
                    options: [
                        o("a", "☎️", "OK, I will stay and listen.", true, "Well done! Stay calm and listen."),
                        o("b", "📵", "Bye!", false, "Stay on the line until the operator says it is OK."),
                        o("c", "🏃", "I will go and play.", false, "Stay on the phone and listen."),
                    ],
                },
            ],
        },
    },
];

export function activityById(id: string): Activity | undefined {
    return ACTIVITIES.find((a) => a.id === id);
}

/** All the text a child can see in an activity (used by the text checks) */
export function textsOf(a: Activity): string[] {
    const out: string[] = [a.title, a.intro, a.learned];
    const b = a.body;
    if ("prompt" in b) out.push(b.prompt);
    const rounds = (rs: Round[]) => rs.forEach((r) => out.push(r.prompt, ...r.options.flatMap((x) => [x.text, x.why])));
    if (b.kind === "choose" || b.kind === "phone-call") rounds(b.rounds);
    if (b.kind === "hazards") b.spots.forEach((s) => out.push(s.label, s.why));
    if (b.kind === "sort") out.push(b.left.label, b.right.label, ...b.items.flatMap((i) => [i.text, i.why]));
    if (b.kind === "circle") b.items.forEach((i) => out.push(i.text, i.why));
    if (b.kind === "order") b.steps.forEach((s) => out.push(s.text, s.why));
    return out;
}
