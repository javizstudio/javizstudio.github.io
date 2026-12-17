// All the chapters, in the order of the gallery, and the code each animated step sends to the tsanim engine.
import { aircon, fridge } from "./content-cool";
import { camera, led, microwave, motor, solar, speaker } from "./content-power";
import { gps, phone, telescope, wifi } from "./content-wave";
import { PRELUDE } from "./scene-kit";
import type { Chapter } from "./types";

export const chapters: Chapter[] = [aircon, phone, telescope, fridge, microwave, motor, speaker, camera, gps, wifi, solar, led];

/** The full tsanim code of one step: the shared helpers, the chapter's helpers, then the step's scene */
export const sceneCode = (chapter: Chapter, step: number): string => `${PRELUDE}\n${chapter.setup}\n${chapter.steps[step].code}`;
