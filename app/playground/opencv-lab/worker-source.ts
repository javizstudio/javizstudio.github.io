// The Web Worker that runs the player's Python. Real Python, NumPy and OpenCV (Pyodide) live here, so an endless loop can be stopped
// by throwing the worker away, without freezing the page. A failed OpenCV check is a fatal Pyodide error: the worker reports it and the page restarts it.
import { HARNESS } from "./harness";

export const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/";
/** What the first load downloads: numpy 11.96 MB + opencv-python 49.45 MB (wheels), plus Pyodide itself */
export const DOWNLOAD_NOTE = "about 62 MB the first time (OpenCV alone is 49 MB), then your browser keeps it";

export const WORKER_SOURCE = `
importScripts(${JSON.stringify(PYODIDE + "pyodide.js")});
const ready = loadPyodide({ indexURL: ${JSON.stringify(PYODIDE)} }).then(async (py) => {
  await py.loadPackage(["numpy", "opencv-python"]);
  py.runPython(${JSON.stringify(HARNESS)});
  postMessage({ type: "ready" });
  return py;
});
ready.catch((e) => postMessage({ type: "failed", message: String(e) }));
onmessage = async (e) => {
  const py = await ready;
  py.globals.set("_req", JSON.stringify(e.data));
  self.ocvLine = 0;
  try {
    postMessage({ type: "result", op: e.data.op, run: JSON.parse(py.runPython("handle_json(_req)")) });
  } catch (err) {
    postMessage({ type: "fatal", message: String((err && err.message) || err), line: self.ocvLine || 0 });
  }
};
`;
