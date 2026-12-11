// The rock cycle as a table: (rock, process) -> new rock. This is a simplified model.
export type RockId = "magma" | "sand" | "lime-mud" | "clay" | "granite" | "basalt" | "sandstone" | "limestone" | "shale" | "quartzite" | "marble" | "slate" | "gneiss";
export type ProcessId = "melt" | "cool-slow" | "cool-fast" | "weather" | "bury" | "squeeze";
export type RockClass = "molten" | "loose" | "igneous" | "sedimentary" | "metamorphic";

export interface Rock {
    id: RockId;
    name: string;
    cls: RockClass;
    icon: string;
    color: string;
    note: string;
}

export const ROCKS: Rock[] = [
    { id: "magma", name: "Magma", cls: "molten", icon: "🌋", color: "#ef4444", note: "Melted rock deep underground. At the surface it is called lava." },
    { id: "sand", name: "Sand", cls: "loose", icon: "🏖️", color: "#fcd34d", note: "Tiny grains of quartz and other minerals, worn off bigger rocks." },
    { id: "lime-mud", name: "Lime mud", cls: "loose", icon: "🐚", color: "#e7e5e4", note: "Shell bits and chalky mud on a warm sea floor." },
    { id: "clay", name: "Clay mud", cls: "loose", icon: "🟤", color: "#a8a29e", note: "Very fine mud that settles in calm water." },
    { id: "granite", name: "Granite", cls: "igneous", icon: "🪨", color: "#f9a8d4", note: "Igneous. Magma cooled slowly underground, so the crystals grew big." },
    { id: "basalt", name: "Basalt", cls: "igneous", icon: "⬛", color: "#475569", note: "Igneous. Lava cooled fast at the surface, so the crystals are tiny." },
    { id: "sandstone", name: "Sandstone", cls: "sedimentary", icon: "🟧", color: "#f59e0b", note: "Sedimentary. Sand grains pressed and glued together." },
    { id: "limestone", name: "Limestone", cls: "sedimentary", icon: "⬜", color: "#d6d3d1", note: "Sedimentary. Made of shells and lime. It fizzes in weak acid." },
    { id: "shale", name: "Shale", cls: "sedimentary", icon: "🟫", color: "#78716c", note: "Sedimentary. Mud pressed into thin, crumbly layers." },
    { id: "quartzite", name: "Quartzite", cls: "metamorphic", icon: "🔷", color: "#bae6fd", note: "Metamorphic. Sandstone baked so hard its grains fuse together." },
    { id: "marble", name: "Marble", cls: "metamorphic", icon: "🏛️", color: "#f5f5f4", note: "Metamorphic. Limestone baked and squeezed. Used for statues." },
    { id: "slate", name: "Slate", cls: "metamorphic", icon: "◼️", color: "#334155", note: "Metamorphic. Shale squeezed so it splits into flat sheets (roof tiles)." },
    { id: "gneiss", name: "Gneiss", cls: "metamorphic", icon: "🦓", color: "#a1a1aa", note: "Metamorphic. Crystals squeezed into light and dark stripes." },
];

export interface Process {
    id: ProcessId;
    name: string;
    icon: string;
    blurb: string;
}

export const PROCESSES: Process[] = [
    { id: "melt", name: "Melting", icon: "🔥", blurb: "Rock gets so hot that it melts into magma." },
    { id: "cool-slow", name: "Slow cooling", icon: "🕳️", blurb: "Magma cools slowly deep underground." },
    { id: "cool-fast", name: "Fast cooling", icon: "💨", blurb: "Lava cools quickly at the surface." },
    { id: "weather", name: "Weathering", icon: "🌧️", blurb: "Rain, ice and wind break rock into grains and mud." },
    { id: "bury", name: "Burial", icon: "⏬", blurb: "Layers pile up. The weight presses and glues the grains." },
    { id: "squeeze", name: "Heat and pressure", icon: "🗜️", blurb: "Rock is baked and squeezed, but it does not melt." },
];

export const rockById = (id: RockId): Rock => ROCKS.find((r) => r.id === id)!;
export const processById = (id: ProcessId): Process => PROCESSES.find((p) => p.id === id)!;

const SOLID: RockId[] = ["granite", "basalt", "sandstone", "limestone", "shale", "quartzite", "marble", "slate", "gneiss"];

const WEATHER: Partial<Record<RockId, RockId>> = {
    granite: "sand",
    basalt: "clay",
    sandstone: "sand",
    limestone: "lime-mud",
    shale: "clay",
    quartzite: "sand",
    marble: "lime-mud",
    slate: "clay",
    gneiss: "sand",
};

const BURY: Partial<Record<RockId, RockId>> = { sand: "sandstone", "lime-mud": "limestone", clay: "shale" };

// Slate under even more heat becomes schist and then gneiss. The game skips schist.
const SQUEEZE: Partial<Record<RockId, RockId>> = { sandstone: "quartzite", limestone: "marble", shale: "slate", granite: "gneiss", slate: "gneiss" };

/** The rock after a process, or null when nothing happens */
export function applyProcess(rock: RockId, process: ProcessId): RockId | null {
    switch (process) {
        case "melt":
            return SOLID.includes(rock) ? "magma" : null;
        case "cool-slow":
            return rock === "magma" ? "granite" : null;
        case "cool-fast":
            return rock === "magma" ? "basalt" : null;
        case "weather":
            return WEATHER[rock] ?? null;
        case "bury":
            return BURY[rock] ?? null;
        case "squeeze":
            return SQUEEZE[rock] ?? null;
    }
}

/** Fewest steps from one rock to another, or -1 if it cannot be done */
export function shortestPath(from: RockId, to: RockId): ProcessId[] | null {
    if (from === to) return [];
    const seen = new Map<RockId, ProcessId[]>([[from, []]]);
    const queue: RockId[] = [from];
    while (queue.length) {
        const cur = queue.shift()!;
        for (const p of PROCESSES) {
            const next = applyProcess(cur, p.id);
            if (!next || seen.has(next)) continue;
            const path = [...seen.get(cur)!, p.id];
            if (next === to) return path;
            seen.set(next, path);
            queue.push(next);
        }
    }
    return null;
}
