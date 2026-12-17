// In the Pyodide build of OpenCV, a failed check inside a cv2 function (an even kernel size, a picture with the wrong number of channels,
// a matrix of the wrong shape) is a C++ exception that Python cannot catch. Pyodide calls it a fatal error and the interpreter cannot be used
// again, so the worker has to be restarted. This turns the raw fatal message into a friendly sentence for the player.

export type Fatal = { line: number | null; text: string };

const HINTS: [RegExp, string][] = [
    [/ksize[^]*% 2 == 1|ksize % 2 == 1/, "The kernel size must be an odd number, like 3, 5 or 7."],
    [/Invalid number of channels|channels/, "The picture has the wrong number of channels for this function. A gray picture has 1 channel and a colour picture has 3. Convert it with cv2.cvtColor."],
    [/FindContours supports only CV_8UC1/, "findContours needs a single-channel black and white picture. Convert to gray and threshold first."],
    [/inRange/, "The lower and upper bounds need one number for every channel of the picture (three for a colour or HSV picture)."],
    [/inv_scale_x|dsize/, "Check the size you gave. It must not be (0, 0)."],
    [/warpAffine/, "The matrix for warpAffine must be 2 by 3 and float32 or float64."],
    [/warpPerspective|getPerspectiveTransform/, "Perspective functions need four points (float32) and a 3 by 3 matrix."],
    [/Unknown\/unsupported color conversion/, "That colour conversion code does not exist. Use a code such as cv2.COLOR_BGR2GRAY."],
    [/Unsupported format|depth|type/, "The picture has a type this function cannot use. Check .dtype and the number of channels."],
];

/** The message of a Pyodide fatal error (or any text with an OpenCV error in it) as a short friendly text. line comes from js.ocvLine, set by the harness. */
export function describeFatal(message: string, line: number | null = null): Fatal {
    const flat = message.replace(/\s+/g, " ");
    const m = /error: (\(-?\d+:[^)]*\))\s*(.*)/.exec(flat);
    const code = m ? m[1] : "";
    const rest = m ? m[2] : (/CppException (.*)/.exec(flat)?.[1] ?? flat);
    const beforeFn = /^(.*?) in function '/.exec(rest);
    let detail = (beforeFn ? beforeFn[1] : rest).trim();
    if (!detail) detail = /' > ([^>:]*)/.exec(rest)?.[1]?.trim() ?? "";
    if (detail.length > 160) detail = detail.slice(0, 160) + "...";
    const hint = HINTS.find(([re]) => re.test(flat))?.[1];
    return { line: line && line > 0 ? line : null, text: `${line && line > 0 ? `line ${line}: ` : ""}OpenCV stopped: ${code} ${detail}`.trim() + (hint ? `\n(${hint})` : "") };
}
