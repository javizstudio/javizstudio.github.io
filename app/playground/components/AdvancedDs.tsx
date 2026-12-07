"use client";

import Link from "next/link";
import { WORLDS, missions, rankFor, worldStart } from "../advanced-ds/missions";
import PythonCourse from "./PythonCourse";

export default function AdvancedDs() {
    return (
        <PythonCourse
            icon="🏗"
            title="Advanced Data Structures"
            saveKey="advanced-ds-progress-v1"
            worlds={WORLDS}
            missions={missions}
            rankFor={rankFor}
            worldStart={worldStart}
            doneHeading="You're an Advanced DS Master!"
            fileName="structures.py"
            link={
                <Link href="/playground/neetcode-path" className="rounded-full border-2 border-border bg-card px-3 py-1 text-sm font-semibold hover:bg-accent">
                    🧠 NeetCode Path
                </Link>
            }
            doneActions={
                <Link href="/playground/neetcode-path" className="btn-chunky btn-chunky-primary">
                    🧠 NeetCode Path
                </Link>
            }
        />
    );
}
