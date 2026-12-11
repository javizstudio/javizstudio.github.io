// Shared types for the Inventors Storybook.

export const STORY_IDS = [
    "lever", "wheel", "zero", "paper", "compass", "printing", "al-jazari", "pendulum-clock", "steam-engine", "vaccine",
    "camera", "braille", "bicycle", "telephone", "light-bulb", "wiper", "radio", "aeroplane", "fridge", "x-ray",
    "penicillin", "kevlar", "frequency-hopping", "computer", "analytical-engine", "compiler", "internet", "web", "touchscreen", "solar-panel",
] as const;
export type StoryId = (typeof STORY_IDS)[number];

export type Region = "Africa" | "Asia" | "Middle East" | "Europe" | "North America" | "Many places";

export type Quiz = { q: string; options: [string, string, string]; answer: 0 | 1 | 2 };

export type Story = {
    id: StoryId;
    title: string;
    icon: string;
    hue: number;
    /** Year used to place the story on the timeline (negative = BCE). */
    year: number;
    /** The honest range of years the story covers. from <= year <= to. */
    from: number;
    to: number;
    /** Kid-friendly date text with "about" where we are not sure. */
    whenLabel: string;
    place: string;
    region: Region;
    who: string[];
    /** Short name for the "who invented it?" game. Only set when one name is fair to show. */
    matchWho?: string;
    /** Page 1: life before. */
    problem: string;
    /** Page 2: who and when, in plain words, with honesty about many people. */
    whoWhen: string;
    /** Page 3: one true story moment. */
    happened: string;
    /** Page 4: the captions for the animation, one per step. */
    steps: string[];
    /** Page 5: a tiny fact. */
    didYouKnow: string;
    quiz: Quiz;
    /** Said out loud in the animation page when the picture is simplified. */
    modelNote?: string;
};

/** Identity helper. Every story block must carry its own source comments (the tests check this). */
export const story = (s: Story): Story => s;
