import { RACES } from "./sc-races";
import { SYNCS } from "./sc-sync";
import { JUC } from "./sc-juc";
import { MODERN } from "./sc-modern";
import type { Scenario, Settings } from "./types";

export type { Scenario, Settings, SettingDef } from "./types";

export const SCENARIOS: Record<string, Scenario> = Object.fromEntries([...RACES, ...SYNCS, ...JUC, ...MODERN].map((s) => [s.id, s]));

export const defaultSettings = (sc: Scenario): Settings => Object.fromEntries(sc.settings.map((d) => [d.key, d.default]));
