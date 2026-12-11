// Machine hunt: pictures full of things. Some are simple machines, some are not.

export type Machine = "lever" | "wheel" | "pulley" | "ramp" | "wedge" | "screw" | "gears";

export type HuntItem = { id: string; name: string; emoji: string; machine: Machine | null; why: string };
export type HuntScene = { id: string; title: string; bg: string; items: HuntItem[] };

export const SCENES: HuntScene[] = [
    {
        id: "kitchen",
        title: "The kitchen",
        bg: "#fef3c7",
        items: [
            { id: "scissors", name: "Scissors", emoji: "✂️", machine: "lever", why: "Two levers joined at a pivot." },
            { id: "knife", name: "Knife", emoji: "🔪", machine: "wedge", why: "The thin edge is a wedge." },
            { id: "nutcracker", name: "Nutcracker", emoji: "🌰", machine: "lever", why: "A lever with the nut between the pivot and your hand." },
            { id: "tap", name: "Tap handle", emoji: "🚰", machine: "wheel", why: "A big handle turns a small spindle." },
            { id: "opener", name: "Bottle opener", emoji: "🍾", machine: "lever", why: "It pries the cap up around a pivot." },
            { id: "jar", name: "Jam jar lid", emoji: "🍯", machine: "screw", why: "The lid has a thread, a ramp wrapped round the jar." },
            { id: "apple", name: "Apple", emoji: "🍎", machine: null, why: "Just fruit." },
            { id: "milk", name: "Milk", emoji: "🥛", machine: null, why: "Just a drink." },
            { id: "bread", name: "Bread", emoji: "🍞", machine: null, why: "Just food." },
            { id: "pan", name: "Frying pan", emoji: "🍳", machine: null, why: "A pan has no moving parts." },
            { id: "ice", name: "Ice cube", emoji: "🧊", machine: null, why: "Just ice." },
            { id: "banana", name: "Banana", emoji: "🍌", machine: null, why: "Just fruit." },
        ],
    },
    {
        id: "playground",
        title: "The playground",
        bg: "#dcfce7",
        items: [
            { id: "slide", name: "Slide", emoji: "🛝", machine: "ramp", why: "A slide is a ramp." },
            { id: "seesaw", name: "Seesaw", emoji: "⚖️", machine: "lever", why: "A plank on a pivot." },
            { id: "wramp", name: "Wheelchair ramp", emoji: "♿", machine: "ramp", why: "A gentle ramp makes the climb easier." },
            { id: "merry", name: "Merry-go-round", emoji: "🎠", machine: "wheel", why: "A wheel that turns on an axle." },
            { id: "flag", name: "Flag pole rope", emoji: "🚩", machine: "pulley", why: "A rope over a pulley raises the flag." },
            { id: "ball", name: "Ball", emoji: "⚽", machine: null, why: "A ball is not a machine." },
            { id: "tree", name: "Tree", emoji: "🌳", machine: null, why: "A tree is not a machine." },
            { id: "kite", name: "Kite", emoji: "🪁", machine: null, why: "A kite has no moving parts." },
            { id: "dog", name: "Dog", emoji: "🐕", machine: null, why: "A dog is a friend, not a machine." },
            { id: "castle", name: "Sandcastle", emoji: "🏰", machine: null, why: "Just sand." },
            { id: "bench", name: "Bench", emoji: "🪑", machine: null, why: "A bench stays still." },
            { id: "icecream", name: "Ice cream", emoji: "🍦", machine: null, why: "Yummy, but not a machine." },
        ],
    },
    {
        id: "garage",
        title: "The garage",
        bg: "#e2e8f0",
        items: [
            { id: "bolt", name: "Bolt", emoji: "🔩", machine: "screw", why: "A thread winds round it like a ramp." },
            { id: "clamp", name: "G-clamp", emoji: "🗜️", machine: "screw", why: "A turning screw squeezes the jaws." },
            { id: "bulb", name: "Light bulb", emoji: "💡", machine: "screw", why: "The metal base has a screw thread." },
            { id: "axe", name: "Axe", emoji: "🪓", machine: "wedge", why: "The blade is a wedge." },
            { id: "driver", name: "Screwdriver", emoji: "🪛", machine: "wheel", why: "A fat handle turns a thin shaft." },
            { id: "hoist", name: "Chain hoist", emoji: "⛓️", machine: "pulley", why: "Pulleys and a chain lift an engine." },
            { id: "car", name: "Car", emoji: "🚗", machine: null, why: "A car is made of many machines, but it is not one simple machine." },
            { id: "oil", name: "Oil drum", emoji: "🛢️", machine: null, why: "A container." },
            { id: "ladder", name: "Ladder", emoji: "🪜", machine: null, why: "A ladder just leans on the wall." },
            { id: "paint", name: "Paint bucket", emoji: "🪣", machine: null, why: "A container." },
            { id: "torch", name: "Torch", emoji: "🔦", machine: null, why: "A torch makes light." },
            { id: "box", name: "Box", emoji: "📦", machine: null, why: "A box is not a machine." },
        ],
    },
];

export const sceneById = (id: string) => SCENES.find((s) => s.id === id);
/** Ids of the items in the scene that are the given machine */
export const itemsOf = (sceneId: string, machine: Machine) => (sceneById(sceneId)?.items ?? []).filter((i) => i.machine === machine).map((i) => i.id);
