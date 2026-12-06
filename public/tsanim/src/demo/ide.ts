/** Example for the IDE plugin. */
import { defscene, play, create, shift, write, title } from "../clanim/index.ts";
import * as ide from "../plugins/ide.ts";

defscene("ide-window",
  play(write("title", title("An IDE component", { fontSize: 40 }))),
  play(create("w", ide.ide({
    file: "hello.ts", language: "javascript", at: [0, -0.5],
    code: "function greet(name) {\n  return `Hello, ${name}`;\n}\n\nconsole.log(greet(\"clanim\"));",
  }))),
  play(shift("w", [0.5, 0])));
