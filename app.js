// Maze drawings, the plan player, and the section highlight in the top bar.
// The maze and the plans come from plans.js, which is generated from our code.

(function () {
  const M = window.MAZE;
  const NS = "http://www.w3.org/2000/svg";
  const U = 100;            // one cell in drawing units
  const PAD = 46;           // room around the grid for the start and exit marks
  const N = M.size;
  const W = N * U + 2 * PAD;
  const H = N * U + 2 * PAD;
  const DIRS = { N: [0, 1], E: [1, 0], S: [0, -1], W: [-1, 0] };
  const DIR_WORD = { N: "north", E: "east", S: "south", W: "west" };
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Cell (c, r): column c from the west, row r from the south.
  const cx = (c) => PAD + c * U + U / 2;
  const cy = (r) => PAD + (N - 1 - Math.min(r, N - 0.5)) * U + U / 2;  // the exit sits in the top gap
  const kx = (i) => PAD + i * U;          // grid corner i
  const ky = (j) => PAD + (N - j) * U;    // grid corner j
  const fmt = (cell) => `(${cell[0]}, ${cell[1]})`;
  const same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];

  function el(name, attrs, parent) {
    const e = document.createElementNS(NS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  function base(svg, opts) {
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = "";
    const g = el("g", {}, svg);
    for (let c = 0; c < N; c++) {
      for (let r = 0; r < N; r++) {
        el("rect", { x: kx(c), y: ky(r + 1), width: U, height: U, fill: "var(--floor)", stroke: "var(--grid)", "stroke-width": 1.5 }, g);
        if (opts.labels) {
          const t = el("text", { x: kx(c) + 7, y: ky(r) - 8, "font-family": "var(--plain)", "font-size": 13, fill: "var(--graphite)" }, g);
          t.textContent = `${c},${r}`;
        }
      }
    }
    // Target cell.
    const [tc, tr] = M.target;
    el("rect", { x: kx(tc), y: ky(tr + 1), width: U, height: U, fill: "var(--target-fill)" }, g);
    const tt = el("text", { x: kx(tc) + U / 2, y: ky(tr + 1) + 24, "text-anchor": "middle", "font-family": "var(--plain)", "font-size": 15, fill: "var(--ink)" }, g);
    tt.textContent = "Target";
    // Walls.
    for (const [[i0, j0], [i1, j1]] of M.walls) {
      el("line", { x1: kx(i0), y1: ky(j0), x2: kx(i1), y2: ky(j1), stroke: "#000", "stroke-width": 7, "stroke-linecap": "square" }, g);
    }
    // Start and exit marks, outside the walls.
    const s = M.start;
    const st = el("text", { x: cx(s[0]), y: H - 14, "text-anchor": "middle", "font-family": "var(--plain)", "font-size": 17, fill: "var(--ink)" }, g);
    st.textContent = "Start";
    if (opts.exit) {
      const e = M.exit;
      const et = el("text", { x: kx(e[0] + 1) + 10, y: 32, "text-anchor": "start", "font-family": "var(--plain)", "font-size": 17, fill: "var(--ink)" }, g);
      et.textContent = "Exit";
    }
    return g;
  }

  function box(parent, cell, color, label) {
    const g = el("g", { class: "piece" }, parent);
    const x = cx(cell[0]), y = cy(cell[1]);
    g.style.transform = `translate(${x}px, ${y}px)`;
    el("rect", { x: -19, y: -19, width: 38, height: 38, fill: color }, g);
    const t = el("text", { x: 0, y: 6, "text-anchor": "middle", "font-family": "var(--plain)", "font-size": 17, "font-weight": 700, fill: label === "obstacle" ? "var(--ink)" : "#fff" }, g);
    t.textContent = label === "block" ? "B" : "O";
    if (label) el("title", {}, g).textContent = label;
    return g;
  }

  function robot(parent, cell, dir) {
    const g = el("g", { class: "piece" }, parent);
    const ang = { E: 0, N: -90, W: 180, S: 90 }[dir || "E"];
    g.style.transform = `translate(${cx(cell[0])}px, ${cy(cell[1])}px) rotate(${ang}deg)`;
    el("circle", { r: 27, fill: "var(--robot)", stroke: "var(--robot-edge)", "stroke-width": 2.5 }, g);
    el("line", { x1: 0, y1: 0, x2: 27, y2: 0, stroke: "var(--robot-edge)", "stroke-width": 4 }, g);
    el("title", {}, g).textContent = "robot";
    return g;
  }

  // Draw where things start, for the small layout pictures.
  function drawStart(svg, name) {
    const L = M.layouts[name];
    const g = base(svg, { labels: false, exit: L.leave });
    if (L.obstacle) box(g, L.obstacle, "var(--obstacle)", "obstacle");
    box(g, L.block, "var(--block)", "block");
    robot(g, M.start, "E");
  }

  document.querySelectorAll("svg[data-layout]").forEach((svg) => drawStart(svg, svg.dataset.layout));

  // Maze plan in Hardware, with cell coordinates, compass, and overall size.
  document.querySelectorAll("svg[data-plan]").forEach((svg) => {
    const g = base(svg, { labels: true, exit: true });
    robot(g, M.start, "E");
    svg.setAttribute("viewBox", `0 0 ${W} ${H + 58}`);
    const ox = 408, oy = 34;
    el("line", { x1: ox, y1: oy, x2: ox, y2: 14, stroke: "var(--graphite)", "stroke-width": 1.6 }, g);
    el("polyline", { points: `${ox - 3.5},18 ${ox},13 ${ox + 3.5},18`, fill: "none", stroke: "var(--graphite)", "stroke-width": 1.6 }, g);
    el("line", { x1: ox, y1: oy, x2: ox + 20, y2: oy, stroke: "var(--graphite)", "stroke-width": 1.6 }, g);
    el("polyline", { points: `${ox + 16},${oy - 3.5} ${ox + 21},${oy} ${ox + 16},${oy + 3.5}`, fill: "none", stroke: "var(--graphite)", "stroke-width": 1.6 }, g);
    const nt = el("text", { x: ox - 7, y: 24, "text-anchor": "end", "font-family": "var(--plain)", "font-size": 13, fill: "var(--ink)" }, g);
    nt.textContent = "N (+y)";
    const et = el("text", { x: ox + 25, y: oy + 4, "text-anchor": "start", "font-family": "var(--plain)", "font-size": 13, fill: "var(--ink)" }, g);
    et.textContent = "E (+x)";
    const y = H + 16;
    el("line", { x1: kx(0), y1: y, x2: kx(N), y2: y, stroke: "var(--graphite)", "stroke-width": 1.5 }, g);
    [kx(0), kx(N)].forEach((x) => el("line", { x1: x, y1: y - 7, x2: x, y2: y + 7, stroke: "var(--graphite)", "stroke-width": 1.5 }, g));
    const t = el("text", { x: W / 2, y: y + 30, "text-anchor": "middle", "font-family": "var(--plain)", "font-size": 17, fill: "var(--ink)" }, g);
    t.textContent = "4 cells × 16 in (40.6 cm) = 64 in (1.63 m)";
  });

  // Shared with sim.js, so the simulator draws the same maze.
  window.MazeDraw = { M, U, PAD, N, W, H, el, base, box, robot, cx, cy, kx, ky, fmt, same };

  // The plan player.

  const player = document.getElementById("player");
  if (!player) return;
  const svg = player.querySelector("svg");
  const text = player.querySelector(".step-text");
  const count = player.querySelector(".step-count");
  const back = player.querySelector("[data-act=back]");
  const next = player.querySelector("[data-act=next]");
  const play = player.querySelector("[data-act=play]");
  const range = player.querySelector("input[type=range]");
  const tabs = player.querySelectorAll(".layouts button");

  let name = "L3", k = 0, timer = null;

  // Build a readable summary like "drive east, north, and west; push obstacle north; ..."
  function planWords(steps) {
    const groups = [];
    for (let i = 1; i < steps.length; i++) {
      const m = steps[i].move, key = m.kind === "walk" ? "drive" : `push the ${m.box}`;
      if (!groups.length || groups[groups.length - 1].key !== key) groups.push({ key, dirs: [] });
      groups[groups.length - 1].dirs.push(DIR_WORD[m.dir]);
    }
    const list = (d) => {
      if (d.length === 1) return d[0];
      if (d.length === 2) return `${d[0]} and ${d[1]}`;
      return `${d.slice(0, -1).join(", ")}, and ${d[d.length - 1]}`;
    };
    const parts = groups.map((g) => `${g.key} ${list(g.dirs)}`);
    return parts.join("; ");
  }

  function describe(L, i) {
    const steps = L.steps;
    if (!steps) {
      return `The block starts in the corner at ${fmt(L.block)}, with no space behind it to push from. ` +
        `A* exhausts all ${L.reachable_states} reachable states without reaching the target, ` +
        `so the robot stops and reports it unsolvable without pushing anything.`;
    }
    if (i === 0) {
      const what = L.obstacle
        ? `Block at ${fmt(L.block)}, obstacle at ${fmt(L.obstacle)}.`
        : `Block at ${fmt(L.block)} (no obstacle).`;
      const note = name === "L5"
        ? " This assumes both positions are known; in a real L5 run, the robot pushes the obstacle during search before it sees the block."
        : "";
      return `${what} Optimal A* plan: ${planWords(L.steps)}.${note} Use Next or Play to step through it.`;
    }
    const s = steps[i], prev = steps[i - 1], m = s.move;
    let out;
    if (m.kind === "walk") {
      out = `Drive ${DIR_WORD[m.dir]} to ${fmt(s.robot)}.`;
      if (L.leave && same(s.robot, M.exit)) out = `Exit through the north gap to ${fmt(s.robot)}. Done.`;
    } else {
      const from = m.box === "block" ? prev.block : prev.obstacle;
      const to = m.box === "block" ? s.block : s.obstacle;
      out = `Push the ${m.box} ${DIR_WORD[m.dir]} from ${fmt(from)} to ${fmt(to)}; the robot moves into ${fmt(from)}.`;
      if (m.box === "obstacle" && name === "L5") {
        out += " In a full L5 run, the block is still hidden here, so the search fallback makes this same push before A* runs.";
      } else if (m.box === "obstacle") {
        out += " The obstacle sits in the only cell the robot can push the block south from, so it has to move first.";
      }
      if (m.box === "block" && same(s.block, M.target)) out += " The block is now on the target.";
    }
    return out;
  }

  function render() {
    const L = M.layouts[name];
    const steps = L.steps;
    const g = base(svg, { labels: true, exit: L.leave });
    const n = steps ? steps.length - 1 : 0;
    const s = steps ? steps[k] : { robot: M.start, block: L.block, obstacle: L.obstacle, move: null };

    if (steps && k > 0) {
      // The robot's path so far: dashed for walking, solid for pushing.
      for (let i = 1; i <= k; i++) {
        const a = steps[i - 1].robot, b = steps[i].robot, push = steps[i].move.kind === "push";
        el("line", {
          x1: cx(a[0]), y1: cy(a[1]), x2: cx(b[0]), y2: cy(b[1]),
          stroke: "var(--path)", "stroke-width": push ? 9 : 4, "stroke-linecap": "round",
          "stroke-dasharray": push ? "none" : "2 10", opacity: i === k ? 1 : 0.55,
        }, g);
      }
    }
    if (s.obstacle) box(g, s.obstacle, "var(--obstacle)", "obstacle");
    box(g, s.block, "var(--block)", "block");
    robot(g, s.robot, s.move ? s.move.dir : "E");

    text.textContent = describe(L, k);
    if (steps) {
      let drives = 0, pushes = 0;
      for (let i = 1; i <= k; i++) steps[i].move.kind === "push" ? pushes++ : drives++;
      count.textContent = `Move ${k} of ${n}, cost ${drives + 3 * pushes} of ${L.cost} (${drives} drive${drives === 1 ? "" : "s"}, ${pushes} push${pushes === 1 ? "" : "es"})`;
    } else {
      count.textContent = `No plan: all ${L.reachable_states} reachable states explored`;
    }
    range.max = n; range.value = k; range.disabled = !steps;
    range.setAttribute("aria-valuetext", steps ? `Move ${k} of ${n}` : "No plan");
    back.disabled = k === 0;
    next.disabled = !steps || k === n;
    play.disabled = !steps;
    tabs.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.layout === name)));
  }

  function stop() { if (timer) { clearInterval(timer); timer = null; play.textContent = "Play"; text.setAttribute("aria-live", "polite"); } }

  back.addEventListener("click", () => { stop(); k = Math.max(0, k - 1); render(); });
  next.addEventListener("click", () => { stop(); k++; render(); });
  range.addEventListener("input", () => { stop(); k = Number(range.value); render(); });
  play.addEventListener("click", () => {
    if (timer) return stop();
    const L = M.layouts[name];
    if (k >= L.steps.length - 1) k = 0;
    play.textContent = "Pause";
    text.setAttribute("aria-live", "off");
    render();
    timer = setInterval(() => {
      k++; render();
      if (k >= L.steps.length - 1) stop();
    }, reduce ? 2600 : 1500);
  });
  tabs.forEach((b) => b.addEventListener("click", () => { stop(); name = b.dataset.layout; k = 0; render(); }));
  render();
})();

// Underline the section you are reading in the top bar.
(function () {
  const links = new Map();
  document.querySelectorAll(".bar nav a").forEach((a) => links.set(a.getAttribute("href").slice(1), a));
  const sections = [...document.querySelectorAll("main section[id]")];
  let queued = false;
  const nav = document.querySelector(".bar nav");
  const update = () => {
    queued = false;
    const line = window.innerHeight * 0.45;
    let current = null;
    sections.forEach((s) => { if (s.getBoundingClientRect().top <= line) current = s.id; });
    links.forEach((a, id) => {
      if (id !== current) return a.removeAttribute("aria-current");
      if (a.hasAttribute("aria-current")) return;
      a.setAttribute("aria-current", "true");
      const n = nav.getBoundingClientRect(), r = a.getBoundingClientRect();
      if (r.left < n.left || r.right > n.right - 32) nav.scrollLeft += r.left - n.left - 16;
    });
  };
  window.addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
  window.addEventListener("resize", update);
  update();
})();

// The hero video: a pause button, and no autoplay for people who ask for less motion.
(function () {
  const v = document.getElementById("hero-video");
  const b = document.getElementById("hero-toggle");
  if (!v || !b) return;
  const set = () => { b.textContent = v.paused ? "Play video" : "Pause video"; };
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    v.removeAttribute("autoplay"); v.pause();
    document.querySelectorAll("video[autoplay]").forEach((x) => { x.removeAttribute("autoplay"); x.pause(); x.controls = true; });
  }
  b.addEventListener("click", () => { v.paused ? v.play() : v.pause(); });
  v.addEventListener("play", set); v.addEventListener("pause", set);
  set();
})();

// The four simulator clips: one button pauses or plays them all.
(function () {
  const vids = [...document.querySelectorAll('video[src^="media/sim-"]')];
  const b = document.getElementById("sim-toggle");
  if (!b || !vids.length) return;
  const set = () => { b.textContent = vids.every((v) => v.paused) ? "Play videos" : "Pause videos"; };
  b.addEventListener("click", () => { const go = vids.every((v) => v.paused); vids.forEach((v) => (go ? v.play() : v.pause())); });
  vids.forEach((v) => { v.addEventListener("play", set); v.addEventListener("pause", set); });
  set();
})();

// Links into a closed drop-down open it first.
(function () {
  function openFor(hash) {
    if (!hash || hash.length < 2) return;
    const t = document.getElementById(decodeURIComponent(hash.slice(1)));
    for (let d = t && t.closest("details"); d; d = d.parentElement && d.parentElement.closest("details")) d.open = true;
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    if (a) openFor(a.getAttribute("href"));
  });
  window.addEventListener("hashchange", () => openFor(location.hash));
  openFor(location.hash);
})();
