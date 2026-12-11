// Earth's layers. Depths are standard textbook values; temperatures are rounded ranges (they are estimates).
export type LayerId = "crust" | "mantle" | "outer-core" | "inner-core";

export interface Layer {
    id: LayerId;
    name: string;
    from: number; // km below the surface where the layer starts
    to: number; // km below the surface where it ends
    tempFrom: number; // °C at the top of the layer
    tempTo: number; // °C at the bottom of the layer
    state: string;
    made: string;
    color: string;
}

export const EARTH_RADIUS_KM = 6371;

export const LAYERS: Layer[] = [
    { id: "crust", name: "Crust", from: 0, to: 35, tempFrom: 15, tempTo: 900, state: "solid rock", made: "Light rock such as granite and basalt. Under oceans it is only about 7 km thick.", color: "#a16207" },
    { id: "mantle", name: "Mantle", from: 35, to: 2900, tempFrom: 900, tempTo: 3700, state: "hot solid rock that flows very slowly", made: "Dense rock rich in iron and magnesium. It is about 84% of Earth's volume.", color: "#ea580c" },
    { id: "outer-core", name: "Outer core", from: 2900, to: 5150, tempFrom: 4000, tempTo: 5000, state: "liquid", made: "Liquid iron and nickel. Its slow swirling makes Earth's magnetic field.", color: "#facc15" },
    { id: "inner-core", name: "Inner core", from: 5150, to: EARTH_RADIUS_KM, tempFrom: 5200, tempTo: 5400, state: "solid (squeezed so hard it cannot melt)", made: "A ball of solid iron and nickel, about as hot as the surface of the Sun.", color: "#fef3c7" },
];

export function clampDepth(depth: number): number {
    return Math.min(EARTH_RADIUS_KM, Math.max(0, depth));
}

export function layerAt(depth: number): Layer {
    const d = clampDepth(depth);
    return LAYERS.find((l) => d >= l.from && d < l.to) ?? LAYERS[LAYERS.length - 1];
}

/** Straight-line guess of the temperature inside a layer */
export function tempAt(depth: number): number {
    const d = clampDepth(depth);
    const l = layerAt(d);
    return Math.round(l.tempFrom + ((l.tempTo - l.tempFrom) * (d - l.from)) / (l.to - l.from));
}

export const thickness = (l: Layer) => l.to - l.from;
