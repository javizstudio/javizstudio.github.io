import type { Program } from "./engine";

export type Settings = Record<string, string>;
export type SettingDef = { key: string; label: string; options: { value: string; label: string }[]; default: string };
export type Scenario = {
    id: string;
    title: string;
    intro: string;
    settings: SettingDef[];
    build: (s: Settings) => Program;
};
export const opts = (...o: [string, string][]) => o.map(([value, label]) => ({ value, label }));
