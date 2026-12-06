/**
 * An IDE window as one component: title bar with traffic-light dots, a file tab and a
 * syntax-highlighted code area. It is a group, so every animation works on it as a whole.
 *
 *     import * as ide from "./plugins/ide.js";
 *
 *     defscene("demo",
 *       play(create("w", ide.ide({ file: "hello.ts", language: "javascript",
 *                                  code: "const x = 1;\nconsole.log(x);" }))),
 *       play(shift("w", [1, 0])));
 *
 * Options: code, file, language, fontSize, at. The window size follows the code.
 */
import * as m from "../clanim/index.js";
import { bbox } from "../clanim/layout.js";
                                                  

export const palette = { window: "#1e1e1e", bar: "#323233", tab: "#1e1e1e", border: "#555555", file: "#cccccc",
  dots: ["#ff5f56", "#ffbd2e", "#27c93f"] };

                          
                                    
                
                                                   
                
                                                                                
                    
                                     
                    
                                               
                
 

/** An IDE window mobject centred on `at`. Its size follows the code. */
export function ide(opts          = {})          {
  const { code = "", file = "untitled", language = "javascript", fontSize = 28, at = [0, 0] } = opts;
  const body = m.code(code, { language, fontSize, z: 2 });
  const [[x0, y0], [x1, y1]] = bbox(body);
  const w = x1 - x0, h = y1 - y0, bar = 0.5;
  const barY = h / 2 + bar / 2;
  const left = -w / 2;
  return m.group([
    m.rectangle({ width: w + 0.2, height: h + bar + 0.1, at: [0, bar / 2], color: palette.border,
      fill: palette.window, fillOpacity: 1, strokeWidth: 2, z: 0 }),
    m.rectangle({ width: w + 0.2, height: bar, at: [0, barY], color: palette.bar,
      fill: palette.bar, fillOpacity: 1, strokeWidth: 0, z: 1 }),
    ...palette.dots.map((c, i) =>
      m.circle({ radius: 0.08, at: [left + 0.15 + i * 0.28, barY], color: c, fill: c, fillOpacity: 1, strokeWidth: 0, z: 2 })),
    m.text(file, { fontSize: 22, color: palette.file, at: [0, barY], z: 2 }),
    body,
  ], { at });
}

m.registerPlugin("clanim.plugin.ide", { ide });
