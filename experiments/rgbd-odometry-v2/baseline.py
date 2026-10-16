"""Pinned, immutable original v1 helpers; no source mutation or threshold overrides."""
import hashlib
import importlib.util
from pathlib import Path
import sys

DIRECTORY = Path(__file__).resolve().parent.parent / "rgbd-odometry"
PINS = {"odometry.py": "43691101c595f9483696201e5b4cfe28b017eeb59398655f34617c6810498728",
        "replay.py": "ab9ee57714642e28d2343d7de51f2c3ead47f7ffe0d20b773379788fae1942e5",
        "acquire.py": "682bfefd87753a793949f5da54377914ac42f4fe0310b324d954047336115719"}


def load(name):
    path = DIRECTORY / name
    if hashlib.sha256(path.read_bytes()).hexdigest() != PINS[name]:
        raise ValueError("Immutable v1 dependency changed")
    module_name = "walkthu_rgbd_v1_" + path.stem
    if module_name in sys.modules:
        return sys.modules[module_name]
    spec = importlib.util.spec_from_file_location(module_name, path)
    module = importlib.util.module_from_spec(spec)
    # V1 replay imports these short local module names; aliases remain inside this process.
    if name == "replay.py":
        sys.modules["acquire"] = load("acquire.py")
        sys.modules["odometry"] = load("odometry.py")
    sys.modules[module_name] = module
    spec.loader.exec_module(module)
    return module


v1 = load("odometry.py")
acquisition = load("acquire.py")
replay = load("replay.py")
