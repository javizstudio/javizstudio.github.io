// Doodle Studio, "More shading": cross-hatching (two layers at different angles), stippling (dots: closer dots are
// darker) and where a shadow falls when the light moves. Cross-hatching uses the same shading steps as the older
// "Pencil shading" world. Stippling uses a new step: the child taps dots in a region.

import type { Lesson } from "./lessons";
import { INK, WHITE, YELLOW, circle, line, lune, oval, poly, rect, shade, solid, step, stipple, NONE, type World } from "./kit";

export const SHADING2_WORLD: World = { icon: "🌗", title: "More shading", blurb: "Cross-hatching for dark parts, dots for soft shade, and where a shadow falls when the light moves." };

export function shading2Lessons(world: number): Lesson[] {
    const bottle = rect(210, 110, 180, 240);
    const sunStep = step("Two suns: one on the left, one on the right.", [circle(60, 60, 70), circle(540, 60, 70)], solid(YELLOW, 3, "#ca8a04"));
    return [
        {
            id: "sh2-cross",
            world,
            icon: "🧴",
            title: "Cross-hatching a bottle",
            skill: "Two layers of lines at different angles make the darkest parts",
            tip: "Light parts get no lines or one layer. Dark parts get a second layer that crosses the first one. The more the lines cross, the darker it looks. Keep each layer's lines parallel.",
            steps: [
                step("A bottle: a tall rectangle.", [bottle], solid(WHITE)),
                step("The top: a flat oval.", [oval(300, 110, 180, 44)], solid(WHITE)),
                step("The light is on the left. Shade the right half with / lines: one layer.", [], NONE, { shade: shade(rect(300, 112, 90, 238), [45, 0.55]), text: { x: 120, y: 60, t: "light from the left", size: 18 } }),
                step("The edge on the right is the darkest. Add \\ lines on top: cross-hatching!", [], NONE, { shade: shade(rect(345, 112, 45, 238), [45, 0.6], [135, 0.55]) }),
                step("The shadow on the ground, to the right: flat lines.", [], NONE, { shade: shade(poly([210, 352], [390, 352], [530, 396], [350, 396]), [0, 0.6]) }),
                step("A line for the table.", [line(40, 352, 560, 352)], { stroke: INK, weight: 3 }),
            ],
        },
        {
            id: "sh2-dots-scale",
            world,
            icon: "⚫",
            title: "Dots: light to dark",
            skill: "Stippling: closer dots look darker",
            tip: "Stippling is shading with dots only. Tap your pencil down, lift it, tap again. Few dots far apart look light. Many dots close together look dark. Spread them evenly, with no gaps.",
            steps: [
                step("A square for the light shade.", [rect(70, 150, 90, 90)], { stroke: INK, weight: 3 }),
                step("Tap a few dots inside it. Keep them far apart.", [], NONE, { stipple: stipple(rect(70, 150, 90, 90), 2), text: { x: 115, y: 270, t: "light", size: 18 } }),
                step("A square for the middle shade.", [rect(255, 150, 90, 90)], { stroke: INK, weight: 3 }),
                step("More dots, closer together.", [], NONE, { stipple: stipple(rect(255, 150, 90, 90), 4), text: { x: 300, y: 270, t: "medium", size: 18 } }),
                step("A square for the dark shade.", [rect(440, 150, 90, 90)], { stroke: INK, weight: 3 }),
                step("Lots of dots, very close. Tap, tap, tap!", [], NONE, { stipple: stipple(rect(440, 150, 90, 90), 6), text: { x: 485, y: 270, t: "dark", size: 18 } }),
            ],
        },
        {
            id: "sh2-dots-ball",
            world,
            icon: "🎱",
            title: "A ball made of dots",
            skill: "Dots for a round ball and its shadow",
            tip: "Put the most dots where it is darkest: away from the light, and in the cast shadow. Leave the side facing the light empty. Dots can look soft, like a photo in a newspaper.",
            steps: [
                step("The ground: a flat line.", [line(50, 330, 550, 330)], { stroke: INK, weight: 3 }),
                step("A ball sitting on the ground. The light is on the left.", [circle(300, 230, 200)], solid(WHITE), { text: { x: 300, y: 50, t: "light from the left", size: 18 } }),
                step("Light dots on the right side of the ball.", [], NONE, { stipple: stipple(lune(300, 230, 100, 0.35, "right"), 3) }),
                step("More dots near the right edge: this is the darkest part.", [], NONE, { stipple: stipple(lune(300, 230, 100, 0.7, "right"), 9) }),
                step("The cast shadow on the ground, to the right.", [], NONE, { stipple: stipple(oval(420, 345, 220, 36), 6) }),
                step("The sun that lights the ball.", [circle(60, 60, 70)], solid(YELLOW, 3, "#ca8a04")),
            ],
        },
        {
            id: "sh2-light",
            world,
            icon: "💡",
            title: "Where does the shadow fall?",
            skill: "The shadow is always on the side away from the light",
            tip: "Find the light first. The side of an object that faces the light stays bright. The other side is dark, and the shadow on the ground goes AWAY from the light. Move the light and the shadow moves too.",
            steps: [
                step("The ground.", [line(30, 330, 570, 330)], { stroke: INK, weight: 3 }),
                step("Two balls on the ground, the same size.", [circle(130, 260, 140), circle(470, 260, 140)], solid(WHITE)),
                sunStep,
                step("Light from the LEFT. Shade the right side of the left ball.", [], NONE, { shade: shade(lune(130, 260, 70, 0.35, "right"), [45, 0.6]), text: { x: 130, y: 150, t: "light from the left", size: 17 } }),
                step("Light from the RIGHT. Shade the left side of the right ball.", [], NONE, { shade: shade(lune(470, 260, 70, 0.35, "left"), [135, 0.6]), text: { x: 470, y: 150, t: "light from the right", size: 17 } }),
                step("The left ball's shadow falls to the right.", [], NONE, { shade: shade(poly([140, 332], [280, 332], [300, 380], [160, 380]), [70, 0.5]) }),
                step("The right ball's shadow falls to the left.", [], NONE, { shade: shade(poly([320, 332], [460, 332], [440, 380], [300, 380]), [110, 0.5]) }),
            ],
        },
    ];
}
