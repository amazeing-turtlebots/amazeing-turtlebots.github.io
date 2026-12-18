"""Browser driver for the simulator: the same loop as maze_pusher/sim/runner.py, run in short chunks
so the page can stream frames and stop a run. The mission and simulator code are unchanged."""
import json

from maze_pusher import geometry, maze, motion, planner
from maze_pusher.mission import Mission
from maze_pusher.sim import world
from maze_pusher.sim.world import MazeSim

CONTROL_PERIOD = 0.05   # 20 Hz, as in runner.py and mission_node
MAX_TIME = 600.0        # same limit as runner.run
FRAME_EVERY = 3         # physics steps (0.06 s of sim time) between frames sent to the page

# Speed-up only: skip the separating-axis test when the two bounding boxes are apart.
# Polygons with separated bounding boxes can't overlap, so overlap() would return None anyway.
# Bounding boxes are cached per array (walls never change), which keeps numpy calls, slow in the
# browser, to a few per step.
_overlap = geometry.overlap
_boxes = {}


def _bbox(p):
    hit = _boxes.get(id(p))
    if hit is not None and hit[0] is p:
        return hit[1]
    pts = p.tolist()
    xs, ys = [q[0] for q in pts], [q[1] for q in pts]
    bb = (min(xs), max(xs), min(ys), max(ys))
    if len(_boxes) > 512:
        _boxes.clear()
    _boxes[id(p)] = (p, bb)
    return bb


def _fast_overlap(a, b):
    ax0, ax1, ay0, ay1 = _bbox(a)
    bx0, bx1, by0, by1 = _bbox(b)
    if ax1 < bx0 or bx1 < ax0 or ay1 < by0 or by1 < ay0:
        return None
    return _overlap(a, b)


world.overlap = _fast_overlap

# same seven constants as sim/evaluate.py scales for the noise sweep
NOISE_NAMES = ["PUSH_SLIP", "ODOM_SCALE_STD", "AMCL_XY_STD", "AMCL_THETA_STD",
               "TAG_XY_STD", "TAG_YAW_STD", "ROTATION_NOISE"]
BASE = {name: getattr(world, name) for name in NOISE_NAMES}
STATES = ["LOCALIZE", "LOCALIZE_WAIT", "FIND_BOXES", "LOOKOUT", "PLAN", "DRIVE_TO_PUSH", "PUSH", "CHECK",
          "LEAVE", "RECOVER", "DONE", "UNSOLVABLE", "FAILED"]

_run = None


def _cell(c):
    return None if c is None else tuple(c)


def check(cfg_json):
    """What A* says before running: number of pushes, or None if no plan exists."""
    cfg = json.loads(cfg_json)
    block, obstacle, leave = cfg["block"], cfg["obstacle"], cfg["leave"]
    moves = planner.plan(maze.START, _cell(block), _cell(obstacle), exit=maze.EXIT if leave else None)
    return json.dumps(None if moves is None else planner.count_pushes(moves))


def start(cfg_json):
    global _run
    cfg = json.loads(cfg_json)
    block, obstacle, leave, seed, noise = cfg["block"], cfg["obstacle"], cfg["leave"], cfg["seed"], cfg["noise"]
    for name in NOISE_NAMES:
        setattr(world, name, BASE[name] * noise)
    maze.LAYOUTS["web"] = {"block": _cell(block), "obstacle": _cell(obstacle), "leave": bool(leave)}
    sim = MazeSim("web", seed=int(seed))
    mission = Mission(expect_obstacle=obstacle is not None, leave=bool(leave))
    _run = {"sim": sim, "mission": mission, "next_control": 0.0, "steps": 0}
    return json.dumps(_frame())


def _frame():
    sim, mission = _run["sim"], _run["mission"]
    r = sim.robot
    f = [round(sim.time, 2), round(r.x, 4), round(r.y, 4), round(r.theta, 3), STATES.index(mission.state)
         if mission.state in STATES else 0]
    for name in ("block", "obstacle"):
        b = sim.boxes.get(name)
        f += [round(b.x, 4), round(b.y, 4), round(b.psi, 3)] if b else [None, None, None]
    return f


def advance(n_steps):
    """Run up to n_steps physics steps. Returns frames, and the outcome once the mission ends."""
    sim, mission = _run["sim"], _run["mission"]
    frames = []
    for _ in range(n_steps):
        if sim.time >= MAX_TIME or mission.result:
            break
        if sim.time >= _run["next_control"]:
            _run["next_control"] += CONTROL_PERIOD
            v, w = mission.update(sim.time, sim.odom(), sim.amcl_pose(), sim.tag_detections(),
                                  motion.rear_gap(sim.lidar_points()))
            sim.cmd_vel(v, w)
        sim.step()
        _run["steps"] += 1
        if _run["steps"] % FRAME_EVERY == 0:
            frames.append(_frame())
    out = {"frames": frames, "done": False}
    if sim.time >= MAX_TIME or mission.result:
        sim.cmd_vel(0.0, 0.0)
        frames.append(_frame())
        error = sim.block_error() if "block" in sim.boxes else None
        out.update(done=True, result=mission.result or "TIMEOUT", pushes=mission.pushes,
                   error=None if error is None else round(error, 4),
                   end_cell=list(maze.cell_of(sim.robot.x, sim.robot.y)), time=round(sim.time, 1))
    return json.dumps(out)
