"""Copy the simulator's Python files from the code repo into sim/bundle.json for the in-browser simulator.

    python3 make_sim_bundle.py path/to/code-repo [commit]

Files are read with `git show` at the given commit (default HEAD), so the bundle matches a real commit.
"""
import json, os, subprocess, sys

FILES = ["__init__.py", "settings.py", "geometry.py", "maze.py", "planner.py", "motion.py",
         "box_estimator.py", "mission.py", "sim/__init__.py", "sim/world.py", "sim/runner.py"]

repo = sys.argv[1]
ref = sys.argv[2] if len(sys.argv) > 2 else "HEAD"
git = lambda *a: subprocess.run(["git", "-C", repo, *a], check=True, capture_output=True, text=True).stdout
commit = git("rev-parse", "--short", ref).strip()
files = {f: git("show", f"{ref}:src/maze_pusher/maze_pusher/{f}") for f in FILES}
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sim", "bundle.json")
os.makedirs(os.path.dirname(out), exist_ok=True)
json.dump({"commit": commit, "files": files}, open(out, "w"))
print(f"{out}: {len(files)} files from {commit}, {sum(map(len, files.values())) / 1024:.1f} KB")
