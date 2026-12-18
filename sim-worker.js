/* Runs our Python mission + simulator (sim/bundle.json, sim/driver.py) in Pyodide, off the main thread. */
const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.28.3/full/";
importScripts(PYODIDE + "pyodide.js");

let py = null;
let runId = 0;       // bumped on every new run or stop, so an old loop quits
const CHUNK = 400;   // physics steps per call (8 s of sim time)

async function init() {
  py = await loadPyodide({ indexURL: PYODIDE });
  await py.loadPackage("numpy");
  const [bundle, driver] = await Promise.all([
    fetch("sim/bundle.json").then(r => r.json()),
    fetch("sim/driver.py").then(r => r.text()),
  ]);
  const root = "/home/pyodide/";
  py.FS.mkdirTree(root + "maze_pusher/sim");
  for (const [name, text] of Object.entries(bundle.files)) py.FS.writeFile(root + "maze_pusher/" + name, text);
  py.FS.writeFile(root + "driver.py", driver);
  py.runPython("import sys; sys.path.insert(0, '/home/pyodide'); import driver");
  return bundle.commit;
}

const call = (fn, ...args) => JSON.parse(py.globals.get("driver")[fn](...args));

async function run(id, cfg) {
  postMessage({ type: "frames", id, frames: [call("start", JSON.stringify(cfg))] });
  while (id === runId) {
    const out = call("advance", CHUNK);
    postMessage({ type: "frames", id, frames: out.frames });
    if (out.done) { postMessage({ type: "done", id, out }); return; }
    await new Promise(r => setTimeout(r, 0));   // let a stop message in
  }
}

let ready = null;
onmessage = async ({ data }) => {
  try {
    if (data.type === "init") {
      ready = ready || init();
      postMessage({ type: "ready", commit: await ready });
    } else if (data.type === "check") {
      await ready;
      postMessage({ type: "check", key: data.key, pushes: call("check", JSON.stringify({ block: data.block, obstacle: data.obstacle, leave: data.leave })) });
    } else if (data.type === "run") {
      await ready;
      runId = data.id;
      run(data.id, data.cfg).catch((err) => postMessage({ type: "error", message: String(err && err.message || err) }));
    } else if (data.type === "stop") {
      runId = -1;
    }
  } catch (err) {
    postMessage({ type: "error", message: String(err && err.message || err) });
  }
};
