"use client";

import Link from "next/link";
import { WORLDS, missions, rankFor, worldStart } from "../neetcode-path/missions";
import PythonCourse from "./PythonCourse";

export default function NeetCodePath() {
    return (
        <PythonCourse
            icon="🧠"
            title="NeetCode Path"
            saveKey="neetcode-path-progress-v1"
            worlds={WORLDS}
            missions={missions}
            rankFor={rankFor}
            worldStart={worldStart}
            doneHeading="You're a NeetCode Master!"
            fileName="solution.py"
            link={
                <Link href="/playground/advanced-ds" className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    🏗 Advanced data structures
                </Link>
            }
            doneActions={
                <Link href="/playground/advanced-ds" className="btn-chunky btn-chunky-primary">
                    🏗 Advanced data structures
                </Link>
            }
        />
    );
}
