// Types for the "How Things Work" chapters. Content lives in content-*.ts, the checks in checks.ts.

export type SoundName = "hum" | "click" | "beep" | "whoosh" | "pop" | "buzz" | "tick" | "sizzle" | "chime" | "wrong";

/** One animated step: a tsanim scene (`code` runs after the prelude and the chapter's setup) and a short caption. */
export type Step = {
    caption: string;
    sound?: SoundName;
    code: string;
    /** ids of the objects the caption talks about; the test checks they are on screen at some time in the scene */
    shows: string[];
};

export type Part = { id: string; name: string; icon: string; x: number; y: number; w: number; h: number };
/** A block diagram drawn as SVG (viewBox 0 0 400 220): the player taps a part */
export type Diagram = { parts: Part[]; arrows?: [string, string][] };

export type LabName = "telescope" | "gps" | "aircon";

export type Check =
    | { kind: "order"; prompt: string; /** in the correct order */ items: string[] }
    | { kind: "label"; prompt: string; diagram: Diagram; answer: string; why: string }
    | { kind: "lab"; lab: LabName };

export type Question = { question: string; options: [string, string, string]; answer: 0 | 1 | 2; why: string };

export type Chapter = {
    id: string;
    icon: string;
    title: string;
    blurb: string;
    edge: string;
    /** JavaScript that defines the chapter's drawing helper functions */
    setup: string;
    steps: Step[];
    checks: Check[];
    quiz: [Question, Question, Question];
};
