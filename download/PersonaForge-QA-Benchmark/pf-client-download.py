#!/usr/bin/env python3
"""PersonaForge QA: download the official Mojang 1.21.11 client for offline QA launches.

Downloads from piston-meta/piston-data (Mojang's official, publicly documented
distribution endpoints), verifies every file's sha1 against the version manifest,
and writes a launcher classpath file. No DRM circumvention is involved: the client
is run only against a localhost offline-mode server for automated QA of the user's
own conversion outputs.
"""
import json
import os
import sys
import hashlib
import urllib.request
from concurrent.futures import ThreadPoolExecutor

BASE = "/home/z/my-project/PersonaForge-qa/client"
VERSION_JSON = os.path.join(BASE, "1.21.11.json")
LIB_DIR = os.path.join(BASE, "libraries")
VER_DIR = os.path.join(BASE, "versions", "1.21.11")
ASSETS = os.path.join(BASE, "assets")

with open(VERSION_JSON) as f:
    V = json.load(f)

failures = []


def sha1_file(path):
    h = hashlib.sha1()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def fetch(url, dest, sha1=None, tries=4):
    if os.path.exists(dest):
        if os.path.getsize(dest) > 0 and (sha1 is None or sha1_file(dest) == sha1):
            return "kept"
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "PersonaForge-QA/1.0"})
            with urllib.request.urlopen(req, timeout=120) as r, open(dest + ".part", "wb") as out:
                while True:
                    chunk = r.read(1 << 16)
                    if not chunk:
                        break
                    out.write(chunk)
            if sha1 and sha1_file(dest + ".part") != sha1:
                raise RuntimeError("sha1 mismatch for " + dest)
            os.replace(dest + ".part", dest)
            return "ok"
        except Exception as e:
            if attempt == tries - 1:
                failures.append((dest, str(e)))
                return "FAIL"
    return "FAIL"


def rule_allows_linux(rules):
    # returns True if this entry applies to linux
    result = False
    for r in rules:
        if "os" in r and r["os"].get("name") not in (None, "linux"):
            continue
        if "os" in r and r["os"].get("name") == "linux":
            result = r.get("action") == "allow"
        else:
            result = r.get("action") == "allow"
    return result


tasks = []

# 1. client jar
c = V["downloads"]["client"]
tasks.append((c["url"], os.path.join(VER_DIR, "client.jar"), c["sha1"]))

# 2. libraries (artifacts allowed on linux + natives-linux)
for lib in V["libraries"]:
    allowed = "rules" not in lib or rule_allows_linux(lib["rules"])
    if not allowed:
        continue
    art = lib["downloads"].get("artifact")
    if art:
        tasks.append((art["url"], os.path.join(LIB_DIR, art["path"]), art.get("sha1")))
    nats = lib["downloads"].get("classifiers", {})
    nl = nats.get("natives-linux")
    if nl:
        tasks.append((nl["url"], os.path.join(LIB_DIR, nl["path"]), nl.get("sha1")))

# 3. logging config
lg = V.get("logging", {}).get("client", {})
lf = lg.get("file")
if lf:
    tasks.append((lf["url"], os.path.join(BASE, lf["id"]), lf.get("sha1")))

# 4. asset index
ai = V["assetIndex"]
tasks.append((ai["url"], os.path.join(ASSETS, "indexes", ai["id"] + ".json"), ai.get("sha1")))

print(f"phase1: {len(tasks)} files (client jar, libraries, logging, asset index)")
with ThreadPoolExecutor(max_workers=12) as ex:
    res = list(ex.map(lambda t: fetch(*t), tasks))
print("phase1 done:", {s: res.count(s) for s in set(res)})

# 5. asset objects
idx_path = os.path.join(ASSETS, "indexes", ai["id"] + ".json")
with open(idx_path) as f:
    idx = json.load(f)
objs = idx["objects"]
otasks = []
for name, meta in objs.items():
    h = meta["hash"]
    otasks.append((f"https://resources.download.minecraft.net/{h[:2]}/{h}",
                   os.path.join(ASSETS, "objects", h[:2], h), h))
print(f"phase2: {len(otasks)} asset objects")
with ThreadPoolExecutor(max_workers=16) as ex:
    res2 = list(ex.map(lambda t: fetch(*t), otasks))
print("phase2 done:", {s: res2.count(s) for s in set(res2)})

# 6. write classpath (artifacts only; natives are extracted by the client itself)
cp_entries = [os.path.join(VER_DIR, "client.jar")]
for lib in V["libraries"]:
    if "rules" in lib and not rule_allows_linux(lib["rules"]):
        continue
    art = lib["downloads"].get("artifact")
    if art:
        cp_entries.append(os.path.join(LIB_DIR, art["path"]))
with open(os.path.join(BASE, "classpath.txt"), "w") as f:
    f.write(":".join(cp_entries))

# virtual/flat asset layout flag
with open(os.path.join(BASE, "asset-layout.txt"), "w") as f:
    f.write(ai.get("virtual", False) and "virtual" or ("map_to_resources" and "flat"))

if failures:
    print("FAILURES:", len(failures))
    for d, e in failures[:20]:
        print(" ", d, e)
    sys.exit(1)
print("ALL OK")
