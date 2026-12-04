// Shapes shared by the simulator games (EKS Captain, Docker Captain).

export type SimLine = { kind: "cmd" | "out" | "err" | "info"; text: string };

export type SimWorld = { icon: string; title: string; summary: string };

/** What the shared UI needs to show a mission. Each game adds its own fields (check, solve…). */
export type SimMission = {
    id: string;
    world: number;
    icon: string;
    title: string;
    story: string;
    goal: string;
    learned: string;
    quiz: { question: string; options: string[]; answer: number };
};

export type Rank = { icon: string; title: string };

export type Phase = "play" | "quiz" | "done";

export const fmtTime = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
