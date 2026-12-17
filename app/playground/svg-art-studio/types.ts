import type { SimMission } from "../components/sim/types";
import type { Check } from "./mhelp";

export type AssetName = "player" | "coin" | "enemy" | "platform" | "ground" | "sky" | "heart" | "flag";

export type SvgMission = SimMission & {
    /** "code": type SVG. "path": the first <path> can also be moved with the mouse or finger. */
    editor: "code" | "path";
    hint: string;
    starter: string;
    solution: string;
    check: Check;
    /** Saved to the library when the mission is passed */
    asset?: AssetName;
};

export const svgWrap = (vb: string, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">\n${body}\n</svg>`;
