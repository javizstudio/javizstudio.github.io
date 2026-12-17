import { Suspense } from "react";
import LabTerminal from "../components/LabTerminal";

export const metadata = { title: "Lab Terminal — Javiz" };

export default function LabTerminalPage() {
    return (
        <Suspense fallback={<p className="p-6 text-muted-foreground">Loading the terminal…</p>}>
            <LabTerminal />
        </Suspense>
    );
}
