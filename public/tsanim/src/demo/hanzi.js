/**
 * Examples for the Chinese characters plugin.
 *
 * The stroke data is loaded first (top-level await): in the browser it is fetched from
 * node_modules/hanzi-writer-data, in Node it is read from disk (see plugins/hanzi.ts).
 */
import { defscene, play, create, write, text, rotate, transform, fadeIn, wait, pi, scene, register } from "../clanim/index.js";
import * as zh from "../plugins/hanzi.js";
import * as lessons from "../plugins/hanzi-lessons.js";

const lessonChars = "日月山水火木人口目耳手足心女子大小上下中天田雨云石土门马牛羊鱼鸟虫犬竹米禾瓜刀弓舟车网井册王玉贝衣巾力戈矢皿豆鼎龟象鹿虎龙燕角毛羽齿自首面舌牙骨肉血身老母夫立走见一二三川泉冰电果草飞鸡休林森明好旦灭囚从众尖看本末";
await zh.preload("目日山人木口" + lessonChars);

export const zi = zh.dataMap("目日山人木口");

defscene("hanzi-eye",
  // 目 began as a drawing of an eye, later stood on its end
  play(create("pic", zh.pictogram("eye", { at: [-3.2, 0.2] }))),
  play(write("what", text("an eye", { fontSize: 32, at: [-3.2, -2.2] }))),
  play(rotate("pic", pi / 2)),
  play({ runTime: 1.5 }, transform("pic", zh.character(zi["目"], { at: [-3.2, 0.2], color: "yellow" }))),
  zh.write("mu", zi["目"], { at: [3, 0.2] }),
  play(write("pinyin", text("mù · eye", { fontSize: 36, at: [3, -2.2] }))),
  wait());

defscene("hanzi-pictograms",
  ([["sun", "日", "sun · rì"], ["mountain", "山", "mountain · shān"],
    ["person", "人", "person · rén"], ["tree", "木", "tree · mù"]]                              ).map(([kind, c, meaning], i) => {
    const x = -5.1 + 3.4 * i, pid = `pic${i}`;
    return [
      play({ runTime: 0.8 }, create(pid, zh.pictogram(kind, { size: 2.2, at: [x, 0.8] }))),
      play({ runTime: 1.2 }, transform(pid, zh.character(zi[c], { size: 2.4, at: [x, 0.8], color: "yellow" })),
        fadeIn(`m${i}`, text(meaning, { fontSize: 26, at: [x, -1.3] }), { shift: [0, -0.3] })),
    ];
  }),
  wait());

// --- 106 ready-made lessons: zh-001-ri, zh-002-yue, ... (see hanzi-lessons.ts) ---
export const lessonZi = zh.dataMap(lessonChars);

lessons.all.forEach((e, i) => {
  register(zh.lessonName(i + 1, e), scene(zh.lesson(e, lessonZi, { number: i + 1, voice: true })));
});
