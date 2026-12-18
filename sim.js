// "Try it": runs our mission + simulator Python code in the browser (sim-worker.js) and plays the run back.
(function () {
  const root = document.getElementById("sandbox");
  if (!root || !window.MazeDraw) return;
  const D = window.MazeDraw, M = D.M;
  const CELL = M.cell_m, S = D.U / CELL;                     // drawing units per metre
  const X = (x) => D.cx(0) + x * S;                           // grid frame (m) -> drawing
  const Y = (y) => D.PAD + (D.N - 0.5) * D.U - y * S;
  const BODY = { front: 0.04, back: 0.098, half: 0.089 };     // settings.py
  const CUBE = 0.0508, CAM_X = 0.115, FOV = Math.PI / 3, RANGE = [0.15, 1.0];
  const STATE = ["Localizing", "Localizing", "Searching for cubes", "Searching for cubes", "Planning",
    "Driving to the push position", "Pushing", "Backing up to verify the push", "Driving to the exit", "Recovering",
    "Done", "Unsolvable", "Failed"];
  const PRESETS = {
    L1: { block: [1, 1], obstacle: null, leave: false },
    L3: { block: [1, 1], obstacle: [1, 2], leave: false },
    L4: { block: [0, 0], obstacle: null, leave: false },
    L5: { block: [1, 1], obstacle: [2, 2], leave: true },
  };
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const svg = root.querySelector("svg");
  const status = root.querySelector(".sim-status");
  const clock = root.querySelector(".sim-clock");
  const tabs = root.querySelectorAll(".layouts button");
  const place = root.querySelector(".sim-place");
  const placeBtns = place.querySelectorAll("[data-piece]");
  const leaveBox = root.querySelector("#sim-leave");
  const noise = root.querySelector("#sim-noise"), noiseOut = root.querySelector("#sim-noise-out");
  const seed = root.querySelector("#sim-seed");
  const speedBtns = root.querySelectorAll("[data-speed]");
  const loadBtn = root.querySelector("[data-act=load]");
  const runBtn = root.querySelector("[data-act=run]");
  const stopBtn = root.querySelector("[data-act=stop]");

  let cfg = { ...PRESETS.L3 }, layout = "L3", piece = "block", speed = 25;
  let worker = null, ready = false, runId = 0, frames = [], done = null, playT = 0, raf = 0, last = 0;
  let layer = null, checkKey = "";

  // ---------- drawing ----------
  function drawMaze() {
    const g = D.base(svg, { labels: layout === "custom", exit: cfg.leave });
    if (cfg.leave) svg.setAttribute("viewBox", `0 -44 ${D.W} ${D.H + 44}`);   // room for the robot in the exit gap
    const clip = D.el("clipPath", { id: "sim-clip" }, D.el("defs", {}, g));
    D.el("rect", { x: D.kx(0), y: D.ky(D.N), width: D.N * D.U, height: D.N * D.U }, clip);
    layer = D.el("g", { "pointer-events": "none" }, g);
    if (layout === "custom") {
      // clickable cells for placing the cubes
      for (let c = 0; c < D.N; c++) for (let r = 0; r < D.N; r++) {
        const start = D.same([c, r], M.start);
        const rect = D.el("rect", { x: D.kx(c), y: D.ky(r + 1), width: D.U, height: D.U, fill: "transparent", class: start ? "" : "sim-cell" }, g);
        if (!start) rect.addEventListener("click", () => placeAt([c, r]));
      }
      g.appendChild(layer);
    }
    drawFrame(frames.length ? frameAt(playT) : null);
  }

  function rectPts(x, y, th, x0, x1, y0, y1) {
    const c = Math.cos(th), s = Math.sin(th);
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([u, v]) => `${X(x + c * u - s * v)},${Y(y + s * u + c * v)}`).join(" ");
  }

  function drawCube(x, y, psi, color, name) {
    const h = CUBE / 2 * 1.25;   // drawn 25% larger than life so it reads at this size
    const p = D.el("polygon", { points: rectPts(x, y, psi, -h, h, -h, h), fill: color }, layer);
    D.el("title", {}, p).textContent = name;
  }

  function drawRobot(x, y, th) {
    const c = Math.cos(th), s = Math.sin(th);
    // camera view, as in the simulator: 60 degrees, 0.15 to 1.0 m from the lens
    const lx = x + c * CAM_X, ly = y + s * CAM_X;
    const a0 = th - FOV / 2, a1 = th + FOV / 2, [r0, r1] = RANGE;
    const P = (a, r) => `${X(lx + r * Math.cos(a))},${Y(ly + r * Math.sin(a))}`;
    D.el("path", { d: `M${P(a0, r0)} L${P(a0, r1)} A${r1 * S},${r1 * S} 0 0 0 ${P(a1, r1)} L${P(a1, r0)} A${r0 * S},${r0 * S} 0 0 1 ${P(a0, r0)}Z`,
      fill: "var(--ink)", "fill-opacity": 0.07, stroke: "none", "clip-path": "url(#sim-clip)" }, layer);
    const body = D.el("polygon", { points: rectPts(x, y, th, -BODY.back, BODY.front, -BODY.half, BODY.half),
      fill: "var(--robot)", stroke: "var(--robot-edge)", "stroke-width": 2 }, layer);
    D.el("title", {}, body).textContent = "robot";
    D.el("line", { x1: X(x), y1: Y(y), x2: X(x + c * 0.07), y2: Y(y + s * 0.07), stroke: "var(--robot-edge)", "stroke-width": 3.5 }, layer);
  }

  function drawFrame(f) {
    layer.innerHTML = "";
    if (!f) {   // before a run: the layout at its start
      if (cfg.obstacle) drawCube(cfg.obstacle[0] * CELL, cfg.obstacle[1] * CELL, 0, "var(--obstacle)", "obstacle");
      if (cfg.block) drawCube(cfg.block[0] * CELL, cfg.block[1] * CELL, 0, "var(--block)", "block");
      drawRobot(M.start[0] * CELL, M.start[1] * CELL, 0);
      return;
    }
    if (f[8] !== null) drawCube(f[8], f[9], f[10], "var(--obstacle)", "obstacle");
    if (f[5] !== null) drawCube(f[5], f[6], f[7], "var(--block)", "block");
    drawRobot(f[1], f[2], f[3]);
  }

  // frame f: [t, x, y, theta, state, bx, by, bpsi, ox, oy, opsi]
  function frameAt(t) {
    let lo = 0, hi = frames.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (frames[mid][0] <= t) lo = mid; else hi = mid - 1; }
    return frames[lo];
  }

  // ---------- text ----------
  const fmtTime = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  function setStatus(text) { status.textContent = text; }
  function outcomeText(o) {
    if (o.result === "DONE") {
      let s = `Done. The block ended ${(o.error * 100).toFixed(1)} cm from the target center`;
      s += o.error <= 0.05 ? ", within the 5 cm tolerance." : ", outside the 5 cm tolerance.";
      if (cfg.leave) s += D.same(o.end_cell, M.exit) ? " The robot exited through the north gap." : " The robot did not reach the exit.";
      return s;
    }
    if (o.result === "UNSOLVABLE") return `Reported unsolvable after ${o.pushes} push${o.pushes === 1 ? "" : "es"}.`;
    if (o.result === "TIMEOUT") return "Stopped at the 10-minute limit without finishing.";
    return `Mission failed after ${o.pushes} push${o.pushes === 1 ? "" : "es"}.`;
  }
  function describeSetup(pushes) {
    if (!cfg.block) return "Click a cell to place the block.";
    if (pushes === undefined) return "";
    return pushes === null ? "No plan exists for this layout, so the robot should report it unsolvable."
      : `A* finds a plan with ${pushes} push${pushes === 1 ? "" : "es"}. Press Run to watch the robot find the ${cfg.obstacle ? "cubes" : "block"} and carry out the plan.`;
  }

  // ---------- controls ----------
  function selectLayout(name) {
    stopRun(); frames = []; done = null; layout = name;
    if (name !== "custom") cfg = { ...PRESETS[name] };
    tabs.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.layout === name)));
    place.hidden = name !== "custom";
    leaveBox.checked = cfg.leave;
    clock.textContent = "";
    drawMaze(); refreshSetup();
  }
  function placeAt(cell) {
    if (frames.length) { stopRun(); frames = []; done = null; }
    const other = piece === "block" ? "obstacle" : "block";
    if (D.same(cfg[other], cell)) cfg[other] = null;
    cfg[piece] = D.same(cfg[piece], cell) ? null : cell;
    drawMaze(); refreshSetup();
  }
  function refreshSetup() {
    runBtn.disabled = !ready || !cfg.block;
    if (!ready) return;
    if (!cfg.block) return setStatus(describeSetup());
    checkKey = JSON.stringify(cfg);
    worker.postMessage({ type: "check", key: checkKey, block: cfg.block, obstacle: cfg.obstacle, leave: cfg.leave });
  }

  function load() {
    loadBtn.disabled = true; loadBtn.textContent = "Loading…";
    setStatus("Downloading Python (Pyodide) and our code. This takes a few seconds the first time.");
    worker = new Worker("sim-worker.js");
    worker.onmessage = onMessage;
    worker.onerror = (e) => { setStatus("The simulator could not start in this browser: " + e.message); loadBtn.textContent = "Load failed"; };
    worker.postMessage({ type: "init" });
  }

  function onMessage({ data }) {
    if (data.type === "ready") {
      ready = true; loadBtn.hidden = true; runBtn.hidden = stopBtn.hidden = false;
      refreshSetup();
    } else if (data.type === "check") {
      if (data.key === checkKey && !frames.length) setStatus(describeSetup(data.pushes));
    } else if (data.type === "frames") {
      if (data.id !== runId) return;
      for (const f of data.frames) frames.push(f);
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    } else if (data.type === "done") {
      if (data.id === runId) done = data.out;
    } else if (data.type === "error") {
      setStatus("Simulator error: " + data.message);
    }
  }

  function run() {
    if (!ready || !cfg.block) return;
    stopRun(true);
    runId += 1; frames = []; done = null; playT = 0;
    runBtn.textContent = "Run again"; stopBtn.disabled = false;
    setStatus("Starting…");
    worker.postMessage({ type: "run", id: runId, cfg: { ...cfg, seed: Number(seed.value) || 0, noise: Number(noise.value) } });
  }

  function stopRun(silent) {
    if (worker && ready) worker.postMessage({ type: "stop" });
    runId += 1;
    if (raf) cancelAnimationFrame(raf); raf = 0;
    stopBtn.disabled = true;
    if (!silent && frames.length && !done) setStatus(`Stopped at ${fmtTime(playT)}.`);
  }

  function tick(now) {
    const dt = Math.min(0.25, (now - last) / 1000); last = now;
    const end = frames[frames.length - 1][0];
    playT = reduce ? end : Math.min(end, playT + dt * speed);
    const f = frameAt(playT);
    drawFrame(f);
    clock.textContent = `${fmtTime(f[0])} sim time`;
    if (done && playT >= done.time - 1e-6 || done && playT >= end) {
      setStatus(outcomeText(done)); stopBtn.disabled = true; raf = 0; return;
    }
    setStatus(STATE[f[4]] + "…");
    raf = requestAnimationFrame(tick);
  }

  tabs.forEach((b) => b.addEventListener("click", () => selectLayout(b.dataset.layout)));
  placeBtns.forEach((b) => b.addEventListener("click", () => {
    piece = b.dataset.piece;
    placeBtns.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  }));
  root.querySelector("[data-act=clear]").addEventListener("click", () => { stopRun(true); frames = []; cfg.block = cfg.obstacle = null; drawMaze(); refreshSetup(); });
  leaveBox.addEventListener("change", () => { if (layout !== "custom") return; stopRun(true); frames = []; cfg.leave = leaveBox.checked; drawMaze(); refreshSetup(); });
  noise.addEventListener("input", () => { noiseOut.textContent = `${Number(noise.value).toFixed(1)}×`; });
  speedBtns.forEach((b) => b.addEventListener("click", () => {
    speed = Number(b.dataset.speed);
    speedBtns.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  }));
  loadBtn.addEventListener("click", load);
  runBtn.addEventListener("click", run);
  stopBtn.addEventListener("click", () => stopRun(false));

  selectLayout("L3");
})();
