// Plate boundaries and volcanoes. Both are simplified models of what happens at real boundaries.
export type PlateKind = "ocean" | "continent";
export type Motion = "still" | "apart" | "together" | "slide";
export type Feature = "ridge" | "rift-valley" | "trench" | "volcanic-arc" | "island-arc" | "fold-mountains" | "transform-fault";

export const FEATURE_NAMES: Record<Feature, string> = {
    ridge: "Mid-ocean ridge",
    "rift-valley": "Rift valley",
    trench: "Deep ocean trench",
    "volcanic-arc": "Volcano chain on the coast",
    "island-arc": "Chain of volcanic islands",
    "fold-mountains": "Folded mountains",
    "transform-fault": "Fault with big earthquakes",
};

export const FEATURE_EXAMPLES: Record<Feature, string> = {
    ridge: "Mid-Atlantic Ridge",
    "rift-valley": "East African Rift",
    trench: "Mariana Trench",
    "volcanic-arc": "the Andes",
    "island-arc": "Japan and the Aleutians",
    "fold-mountains": "the Himalayas",
    "transform-fault": "the San Andreas Fault",
};

export function boundaryFeatures(motion: Motion, a: PlateKind, b: PlateKind): Feature[] {
    const continents = [a, b].filter((k) => k === "continent").length;
    switch (motion) {
        case "still":
            return [];
        case "apart":
            return continents === 0 ? ["ridge"] : ["rift-valley"];
        case "together":
            if (continents === 2) return ["fold-mountains"];
            if (continents === 1) return ["trench", "volcanic-arc"];
            return ["trench", "island-arc"];
        case "slide":
            return ["transform-fault"];
    }
}

/** Distance in km that a plate moves: cm per year times years */
export function driftKm(cmPerYear: number, years: number): number {
    return (cmPerYear * years) / 100000;
}

export interface Speed {
    what: string;
    cmPerYear: string;
}

export const PLATE_SPEEDS: Speed[] = [
    { what: "Mid-Atlantic Ridge (the two sides together)", cmPerYear: "about 2.5" },
    { what: "India moving into Asia", cmPerYear: "about 4 to 5" },
    { what: "Pacific plate", cmPerYear: "about 7 to 10" },
    { what: "Fastest spreading (East Pacific Rise)", cmPerYear: "up to about 15" },
    { what: "Your fingernails grow", cmPerYear: "about 3.5" },
];

// ---------- volcanoes ----------
export type VolcanoType = "shield" | "stratovolcano" | "cinder-cone";
export type Viscosity = "low" | "medium" | "high";
export type Amount = "small" | "large";

export interface VolcanoInfo {
    id: VolcanoType;
    name: string;
    shape: string;
    example: string;
    erupts: string;
}

export const VOLCANOES: VolcanoInfo[] = [
    { id: "shield", name: "Shield volcano", shape: "wide and gentle, like a shield lying down", example: "Mauna Loa, Hawaii", erupts: "Runny lava flows far. Eruptions are mostly calm." },
    { id: "stratovolcano", name: "Stratovolcano", shape: "tall and steep, built of lava and ash layers", example: "Mount Fuji, Japan", erupts: "Thick magma traps gas. Eruptions can be explosive." },
    { id: "cinder-cone", name: "Cinder cone", shape: "small, steep cone of loose cinders", example: "Paricutin, Mexico (born in 1943)", erupts: "A short burst of gassy lava that breaks into cinders." },
];

/** Silica (SiO2) makes magma thick. Basalt has about 45 to 52%, andesite about 57 to 63%, rhyolite 70% or more. */
export function viscosityOf(silicaPercent: number): Viscosity {
    if (silicaPercent <= 52) return "low";
    if (silicaPercent <= 63) return "medium";
    return "high";
}

export function volcanoFor(silicaPercent: number, amount: Amount): VolcanoType {
    if (amount === "small") return "cinder-cone";
    return viscosityOf(silicaPercent) === "low" ? "shield" : "stratovolcano";
}
