"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DRILLS, drillById } from "../sketch-academy/drills";
import { makeThumb, parseProgress, recordScore, addToGallery, removeFromGallery, dayKey, emptyProgress, SAVE_KEY, type Progress } from "../sketch-academy/store";
import { PH, PW } from "../sketch-academy/paper";
import DrillView from "./sketch/DrillView";
import Home from "./sketch/Home";
import { SketchSound } from "./sketch/sound";

export default function SketchAcademy() {
    const [progress, setProgress] = useState<Progress>(emptyProgress);
    const [loaded, setLoaded] = useState(false);
    const [today, setToday] = useState("2000-01-01");
    const [drillId, setDrillId] = useState<string | null>(null);
    const [soundOn, setSoundOn] = useState(false);
    const sound = useRef<SketchSound | null>(null);

    // read the saved progress after the first paint (never during render)
    useEffect(() => {
        const t = setTimeout(() => {
            const p = parseProgress(localStorage.getItem(SAVE_KEY));
            setProgress(p);
            setToday(dayKey(new Date()));
            setLoaded(true);
            if (p.sound) setSoundOn(false);
        }, 0);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (!loaded) return;
        try {
            localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
        } catch {
            /* storage full or blocked: the drawing still works */
        }
    }, [progress, loaded]);
    useEffect(() => {
        const s = sound.current;
        return () => s?.close();
    }, []);

    const engine = () => (sound.current ??= new SketchSound());
    const toggleSound = useCallback(() => {
        const s = engine();
        if (s.on) {
            s.disable();
            setSoundOn(false);
        } else {
            s.enable();
            setSoundOn(true);
        }
    }, []);

    const index = drillId ? DRILLS.findIndex((d) => d.id === drillId) : -1;
    const drill = drillId ? drillById(drillId) : undefined;

    if (drill) {
        return (
            <DrillView
                key={drill.id}
                drill={drill}
                index={index}
                total={DRILLS.length}
                best={progress.best[drill.id] ?? 0}
                sound={engine()}
                soundOn={soundOn}
                onSound={toggleSound}
                onResult={(score) => setProgress((p) => recordScore(p, drill.id, score, dayKey(new Date())))}
                onSave={(values) => setProgress((p) => addToGallery(p, { id: `${Date.now()}`, title: drill.title, day: dayKey(new Date()), g: makeThumb(values, PW, PH) }))}
                onBack={() => setDrillId(null)}
                onPrev={index > 0 ? () => setDrillId(DRILLS[index - 1].id) : null}
                onNext={index < DRILLS.length - 1 ? () => setDrillId(DRILLS[index + 1].id) : null}
            />
        );
    }
    return <Home progress={progress} today={today} onOpen={setDrillId} onDeleteGallery={(id) => setProgress((p) => removeFromGallery(p, id))} />;
}
