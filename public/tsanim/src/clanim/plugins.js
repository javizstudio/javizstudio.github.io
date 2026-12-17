/**
 * The plugin registry. A plugin module calls registerPlugin so the playground can offer its
 * functions too: registerPlugin("clanim.plugin.chess", { board, move }, { alias: "chess" }).
 */
import { atom } from "./util.js";

/** module name -> { functionName: fn }; read by the playground (clanim/sandbox). */
export const plugins = atom                                     ({});

/** module name -> the short name used in the playground (default: the last name part). */
export const pluginAliases = atom                        ({});

export function registerPlugin(moduleName        , publics                     , { alias }                     = {})       {
  if (alias) pluginAliases.swap(m => ({ ...m, [moduleName]: alias }));
  plugins.swap(m => ({ ...m, [moduleName]: publics }));
}
