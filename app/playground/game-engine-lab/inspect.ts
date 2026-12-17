// Helpers for mission checks: look at what the learner's scene put on the screen.
import { ArcadeSprite, Group, Image, Rectangle, Text, TilemapLayer, type Game, type GameObject } from "./engine";

export const objects = (g: Game): GameObject[] => g.current?.children ?? [];
export const images = (g: Game, key?: string): Image[] => objects(g).filter((o): o is Image => o instanceof Image && (key === undefined || o.texture.key === key));
export const bodies = (g: Game, key?: string): ArcadeSprite[] => images(g, key).filter((o): o is ArcadeSprite => o instanceof ArcadeSprite);
export const alive = <T extends GameObject>(list: T[]): T[] => list.filter((o) => o.active && o.visible && !o.destroyed);
export const texts = (g: Game): Text[] => objects(g).filter((o): o is Text => o instanceof Text && o.visible && !o.destroyed);
export const textValues = (g: Game): string[] => texts(g).map((t) => t.text);
export const hasText = (g: Game, re: RegExp): boolean => textValues(g).some((t) => re.test(t));
export const rects = (g: Game): Rectangle[] => objects(g).filter((o): o is Rectangle => o instanceof Rectangle && !o.destroyed);
export const layers = (g: Game): TilemapLayer[] => objects(g).filter((o): o is TilemapLayer => o instanceof TilemapLayer);
export const sceneKey = (g: Game): string => g.current?.key ?? "";
export { Group };
