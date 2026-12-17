// Minerals: the ten Mohs reference minerals plus a few common ones used as mystery samples.
export type Lustre = "metallic" | "glassy" | "pearly" | "silky" | "brilliant";
export type Streak = "white" | "black" | "grey-black" | "red-brown" | "greenish-black" | "yellow" | "pale green" | "none (too hard)";

export interface Mineral {
    id: string;
    name: string;
    hardness: number;
    streak: Streak;
    lustre: Lustre;
    color: string;
    looks: string;
    mohs?: number; // 1 to 10 when it is a reference mineral
}

export const MINERALS: Mineral[] = [
    { id: "talc", name: "Talc", hardness: 1, streak: "white", lustre: "pearly", color: "#d9f99d", looks: "soft, soapy, pale green", mohs: 1 },
    { id: "graphite", name: "Graphite", hardness: 1.5, streak: "black", lustre: "metallic", color: "#52525b", looks: "dark grey, greasy, marks paper", },
    { id: "gypsum", name: "Gypsum", hardness: 2, streak: "white", lustre: "silky", color: "#f5f5f4", looks: "white, fibrous", mohs: 2 },
    { id: "galena", name: "Galena", hardness: 2.5, streak: "grey-black", lustre: "metallic", color: "#94a3b8", looks: "heavy silver-grey cubes" },
    { id: "halite", name: "Halite", hardness: 2.5, streak: "white", lustre: "glassy", color: "#e0f2fe", looks: "clear or white cubes (rock salt)" },
    { id: "gold", name: "Gold", hardness: 2.5, streak: "yellow", lustre: "metallic", color: "#eab308", looks: "yellow, shiny, very heavy" },
    { id: "calcite", name: "Calcite", hardness: 3, streak: "white", lustre: "glassy", color: "#fde68a", looks: "white or honey, fizzes in vinegar", mohs: 3 },
    { id: "malachite", name: "Malachite", hardness: 3.5, streak: "pale green", lustre: "silky", color: "#16a34a", looks: "bright green bands" },
    { id: "fluorite", name: "Fluorite", hardness: 4, streak: "white", lustre: "glassy", color: "#a78bfa", looks: "purple or green cubes", mohs: 4 },
    { id: "apatite", name: "Apatite", hardness: 5, streak: "white", lustre: "glassy", color: "#38bdf8", looks: "blue-green or brown crystals", mohs: 5 },
    { id: "hematite", name: "Hematite", hardness: 5.5, streak: "red-brown", lustre: "metallic", color: "#7f1d1d", looks: "dark grey, but leaves a red-brown line" },
    { id: "magnetite", name: "Magnetite", hardness: 6, streak: "black", lustre: "metallic", color: "#27272a", looks: "black, sticks to a magnet" },
    { id: "orthoclase", name: "Orthoclase", hardness: 6, streak: "white", lustre: "glassy", color: "#fdba74", looks: "pink or cream feldspar", mohs: 6 },
    { id: "pyrite", name: "Pyrite", hardness: 6.5, streak: "greenish-black", lustre: "metallic", color: "#ca8a04", looks: "brassy yellow cubes (fool's gold)" },
    { id: "quartz", name: "Quartz", hardness: 7, streak: "white", lustre: "glassy", color: "#e9d5ff", looks: "clear or milky six-sided crystals", mohs: 7 },
    { id: "topaz", name: "Topaz", hardness: 8, streak: "none (too hard)", lustre: "glassy", color: "#fbbf24", looks: "golden or clear crystals", mohs: 8 },
    { id: "corundum", name: "Corundum", hardness: 9, streak: "none (too hard)", lustre: "glassy", color: "#f43f5e", looks: "ruby red or sapphire blue", mohs: 9 },
    { id: "diamond", name: "Diamond", hardness: 10, streak: "none (too hard)", lustre: "brilliant", color: "#bae6fd", looks: "clear, sparkly, very hard", mohs: 10 },
];

// Hardness values were rounded to the nearest half step. Real minerals vary a little.
export const mineralById = (id: string): Mineral => MINERALS.find((m) => m.id === id)!;
/** The ten Mohs reference minerals, softest first */
export const MOHS: Mineral[] = MINERALS.filter((m) => m.mohs).sort((a, b) => a.mohs! - b.mohs!);

export interface Tool {
    id: string;
    name: string;
    icon: string;
    hardness: number;
}

/** Everyday scratchers plus the ten reference minerals */
export const TOOLS: Tool[] = [
    { id: "fingernail", name: "Fingernail", icon: "💅", hardness: 2.5 },
    { id: "coin", name: "Copper coin", icon: "🪙", hardness: 3.5 },
    { id: "nail", name: "Steel nail", icon: "📌", hardness: 5.5 },
    { id: "glass", name: "Glass plate", icon: "🪟", hardness: 5.5 },
    { id: "file", name: "Steel file", icon: "🔧", hardness: 6.5 },
    ...MOHS.map((m) => ({ id: m.id, name: m.name, icon: "💎", hardness: m.hardness })),
];

export const toolById = (id: string): Tool => TOOLS.find((t) => t.id === id)!;

/** Does the harder one leave a scratch? Equal hardness leaves no clear scratch. */
export function scratches(toolHardness: number, sampleHardness: number): boolean {
    return toolHardness > sampleHardness;
}

/** Everything the three bench tests can tell you about a sample */
export function benchClues(m: Mineral): { scratchedBy: string[]; notScratchedBy: string[]; streak: Streak; lustre: Lustre } {
    const scratchedBy = TOOLS.filter((t) => scratches(t.hardness, m.hardness)).map((t) => t.id);
    const notScratchedBy = TOOLS.filter((t) => !scratches(t.hardness, m.hardness)).map((t) => t.id);
    return { scratchedBy, notScratchedBy, streak: m.streak, lustre: m.lustre };
}

/** Which minerals in a list behave exactly like the sample in every bench test? */
export function lookAlikes(sample: Mineral, list: string[]): string[] {
    const c = benchClues(sample);
    return list.filter((id) => {
        const o = mineralById(id);
        const oc = benchClues(o);
        return o.streak === c.streak && o.lustre === c.lustre && JSON.stringify(oc.scratchedBy) === JSON.stringify(c.scratchedBy);
    });
}

/** The softest reference mineral that scratches the sample, or null if even diamond cannot */
export function softestScratcher(sample: Mineral): Mineral | null {
    return MOHS.find((m) => scratches(m.hardness, sample.hardness)) ?? null;
}
