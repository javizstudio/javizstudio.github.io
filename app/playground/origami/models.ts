// All origami models, basics first, then in order of difficulty.
import { BASICS } from "./models-basics";
import { EASY } from "./models-easy";
import { LATE } from "./models-late";
import { MID } from "./models-mid";
import type { Model } from "./model-core";

export const ALL: Model[] = [...BASICS, ...EASY, ...MID, ...LATE];
