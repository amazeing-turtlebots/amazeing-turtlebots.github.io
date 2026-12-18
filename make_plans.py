import json, sys, time
from maze_pusher import maze, planner

def states_of(start, moves):
    robot, block, obst = start
    out = [{"robot": robot, "block": block, "obstacle": obst, "move": None}]
    for m in moves:
        nxt = maze.neighbor(robot, m.direction)
        if m.kind == "push":
            beyond = maze.neighbor(nxt, m.direction)
            if m.box == "block": block = beyond
            else: obst = beyond
        robot = nxt
        out.append({"robot": robot, "block": block, "obstacle": obst,
                    "move": {"kind": m.kind, "dir": m.direction, "box": m.box}})
    return out

def reachable(start, exit=None):
    seen = {start}; stack = [start]
    while stack:
        s = stack.pop()
        for _, n, _ in planner._moves(s, exit):
            if n not in seen: seen.add(n); stack.append(n)
    return len(seen)

res = {"walls": maze.WALLS, "start": maze.START, "target": maze.TARGET, "exit": maze.EXIT, "size": maze.SIZE, "cell_m": maze.CELL, "layouts": {}}
for name in ["L1", "L3", "L4", "L5"]:
    L = maze.LAYOUTS[name]
    ex = maze.EXIT if L.get("leave") else None
    start = (maze.START, L["block"], L["obstacle"])
    t = time.perf_counter(); moves = planner.plan(*start, exit=ex); dt = (time.perf_counter() - t) * 1000
    res["layouts"][name] = {"block": L["block"], "obstacle": L["obstacle"], "leave": bool(L.get("leave")),
        "plan_text": planner.describe(moves), "pushes": None if moves is None else planner.count_pushes(moves),
        "cost": None if moves is None else sum(planner.PUSH_COST if m.kind == "push" else planner.WALK_COST for m in moves),
        "ms": round(dt, 3), "reachable_states": reachable(start, ex),
        "steps": None if moves is None else states_of(start, moves)}
    print(name, planner.describe(moves), f"{dt:.2f} ms", "reachable", reachable(start, ex), file=sys.stderr)
json.dump(res, open(sys.argv[1], "w"), indent=1)
