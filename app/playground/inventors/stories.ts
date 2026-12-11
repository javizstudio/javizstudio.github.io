// Puts the three story files together and adds the timeline, page helpers and narration text.
import { STORIES_A } from "./stories-a";
import { STORIES_B } from "./stories-b";
import { STORIES_C } from "./stories-c";
import type { Story, StoryId } from "./types";

export const STORIES: Story[] = [...STORIES_A, ...STORIES_B, ...STORIES_C];

export const storyById = (id: string): Story | undefined => STORIES.find((s) => s.id === id);

/** Oldest first. Ties are broken by id so the order never changes. */
export const timeline = (list: Story[] = STORIES): Story[] => [...list].sort((a, b) => a.year - b.year || a.id.localeCompare(b.id));

export const formatYear = (y: number): string => (y < 0 ? `${-y} BCE` : `${y} CE`);

export const PAGES = ["problem", "who", "happened", "how", "quiz"] as const;
export type PageKey = (typeof PAGES)[number];
export const PAGE_TITLES: Record<PageKey, string> = {
    problem: "Life before",
    who: "Who and when",
    happened: "What happened",
    how: "How it works",
    quiz: "Did you know?",
};

/** What the voice reads on each page. */
export function narration(s: Story, page: PageKey): string {
    switch (page) {
        case "problem":
            return `${s.title}. ${s.problem}`;
        case "who":
            return `${s.whoWhen} Where: ${s.place}. When: ${s.whenLabel}.`;
        case "happened":
            return s.happened;
        case "how":
            return s.steps.join(" ");
        case "quiz":
            return `Did you know? ${s.didYouKnow} Now a question. ${s.quiz.q}`;
    }
}

export const stickerCount = (earned: StoryId[]): number => new Set(earned).size;
