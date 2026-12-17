import type { ComponentType } from "react";
import type { StoryId } from "../../inventors/types";
import type { SceneProps } from "./scene-types";
import { AlJazariScene, CompassScene, LeverScene, PaperScene, PendulumScene, PrintingScene, SteamScene, VaccineScene, WheelScene, ZeroScene } from "./scenes-a";
import { AeroplaneScene, BicycleScene, BrailleScene, CameraScene, FridgeScene, LightBulbScene, RadioScene, TelephoneScene, WiperScene, XrayScene } from "./scenes-b";
import { AnalyticalScene, CompilerScene, ComputerScene, HoppingScene, InternetScene, KevlarScene, PenicillinScene, SolarScene, TouchScene, WebScene } from "./scenes-c";

/** One animated scene for every story. TypeScript checks that none is missing. */
export const SCENES: Record<StoryId, ComponentType<SceneProps>> = {
    lever: LeverScene,
    wheel: WheelScene,
    zero: ZeroScene,
    paper: PaperScene,
    compass: CompassScene,
    printing: PrintingScene,
    "al-jazari": AlJazariScene,
    "pendulum-clock": PendulumScene,
    "steam-engine": SteamScene,
    vaccine: VaccineScene,
    camera: CameraScene,
    braille: BrailleScene,
    bicycle: BicycleScene,
    telephone: TelephoneScene,
    "light-bulb": LightBulbScene,
    wiper: WiperScene,
    radio: RadioScene,
    aeroplane: AeroplaneScene,
    fridge: FridgeScene,
    "x-ray": XrayScene,
    penicillin: PenicillinScene,
    kevlar: KevlarScene,
    "frequency-hopping": HoppingScene,
    computer: ComputerScene,
    "analytical-engine": AnalyticalScene,
    compiler: CompilerScene,
    internet: InternetScene,
    web: WebScene,
    touchscreen: TouchScene,
    "solar-panel": SolarScene,
};
