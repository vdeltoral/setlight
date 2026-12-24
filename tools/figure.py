# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy", "pillow"]
# ///
"""Make the raw mesh from the MakeHuman base mesh (CC0): uv run tools/figure.py <makehuman folder> [preview.png]
Then run node tools/pack.mjs to write assets/figure.bin.

The folder holds base.obj, default.mhskel, weights.mhw and the four .target files.
Units in the output are feet, y up, facing +z.
"""
import json, struct, sys
from collections import defaultdict
from pathlib import Path
import numpy as np

SRC, OUT = Path(sys.argv[1]), Path(__file__).parent.parent / "tests" / ".cache" / "figure.raw"
HEIGHT = 5.67

verts, faces, group = [], defaultdict(list), None
for line in open(SRC / "base.obj"):
    if line.startswith("v "): verts.append([float(x) for x in line.split()[1:4]])
    elif line.startswith("g "): group = line.split()[1]
    elif line.startswith("f "): faces[group].append([int(t.split("/")[0]) - 1 for t in line.split()[1:]])
V = np.array(verts)
for name, k in (("caucasian-female-young", 1/3), ("asian-female-young", 1/3), ("african-female-young", 1/3), ("universal-female-young-averagemuscle-averageweight", 1)):
    for line in open(SRC / f"{name}.target"):
        if line[0] in "#\n\"": continue
        i, *d = line.split(); V[int(i)] += k * np.array([float(x) for x in d])

sk = json.load(open(SRC / "default.mhskel")); weights = json.load(open(SRC / "weights.mhw"))["weights"]
bones = sk["bones"]; joint = {k: V[v].mean(0) for k, v in sk["joints"].items()}
order = []
def visit(b):
    if b in order: return
    if bones[b]["parent"]: visit(bones[b]["parent"])
    order.append(b)
for b in bones: visit(b)
W = np.zeros((len(V), len(order)))
for j, b in enumerate(order):
    for i, w in weights.get(b, []): W[i, j] = w
W[W.sum(1) == 0, order.index("head")] = 1
W /= W.sum(1, keepdims=True)

def rot(axis, deg):
    a = np.radians(deg); c, s = np.cos(a), np.sin(a)
    return np.array({"x": [[1,0,0],[0,c,-s],[0,s,c]], "y": [[c,0,s],[0,1,0],[-s,0,c]], "z": [[c,-s,0],[s,c,0],[0,0,1]]}[axis])
def both(**k):  # mirrored: y and z rotations flip sides
    out = {}
    for b, rs in k.items():
        out[b + ".L"] = rs; out[b + ".R"] = [(a, d if a == "x" else -d) for a, d in rs]
    return out
def pose(turns):
    M = {}
    for b in order:
        p = M[bones[b]["parent"]] if bones[b]["parent"] else np.eye(4)
        R = np.eye(3)
        for a, d in turns.get(b, []): R = rot(a, d) @ R
        h = joint[bones[b]["head"]]; T = np.eye(4); T[:3, :3] = R; T[:3, 3] = h - R @ h
        M[b] = p @ T
    stack = np.stack([M[b] for b in order]); H = np.c_[V, np.ones(len(V))]
    return np.einsum("vb,bij,vj->vi", W, stack, H)[:, :3], M

def fingers(deg):
    out = {}
    for f in range(2, 6):
        for n in range(1, 4):
            out[f"finger{f}-{n}.L"] = [("z", -deg)]; out[f"finger{f}-{n}.R"] = [("z", deg)]
    return out
POSES = {
    "stand": {
        **both(upperarm01=[("z", -32), ("x", 7)], lowerarm01=[("x", 13)], wrist=[("x", 6)]),
        **fingers(7), "upperleg01.L": [("z", -4)], "foot.L": [("y", 8)],
        "upperleg01.R": [("z", 6), ("x", -5)], "lowerleg01.R": [("x", 6)], "foot.R": [("x", -1), ("y", -9)],
    },
    "stool": {
        **both(upperleg01=[("x", -74), ("z", -4)], lowerleg01=[("x", 81)], foot=[("x", -7)],
               upperarm01=[("z", -34)], lowerarm01=[("x", -4)]), **fingers(8),
    },
    "floor": {
        **both(upperarm01=[("z", -30), ("x", 38)], lowerarm01=[("x", -9)], wrist=[("x", 49)]),
        "upperleg01.L": [("x", -139)], "lowerleg01.L": [("x", 104)], "foot.L": [("x", 35)],
        "upperleg01.R": [("x", -91)], "lowerleg01.R": [("x", 10)],
        "spine03": [("x", -10)], "spine01": [("x", 4)], "neck01": [("x", 6)],
    },
    "lie": {
        **both(upperarm01=[("z", -21), ("x", 20)], lowerarm01=[("x", 28)], wrist=[("x", -9)]), **fingers(4),
        "upperleg01.L": [("x", -48)], "lowerleg01.L": [("x", 108)], "foot.L": [("x", 30)],
        "upperleg01.R": [("x", 5)], "lowerleg01.R": [("x", 2)],
        "neck01": [("x", -17)], "head": [("x", 17)],
    },
}
POSES["chin"] = {**POSES["stand"], "neck03": [("x", -4)], "head": [("x", -6)]}

bone_of = np.array(order)[W.argmax(1)]
# Keep the shoulders and arms exposed so highlights on skin stay visible.
def exposed(i):
    x, y, _ = V[i]
    return y > 3.73 or y < -6.35 or (y > 3.2 and abs(x) > 1.24) or bone_of[i].startswith(("upperarm", "lowerarm", "wrist", "finger", "metacarpal"))

def clothed(f):
    x, y, z = V[f].mean(0)
    neckline = 4.22 + 1.25 * x*x if z > .25 else 4.75 + .8 * x*x
    return -6.85 < y < neckline and (y < 1 or abs(x) < 1.10 + .34 * max(0, 4.8 - y))

body = [f for f in faces["body"] if any(exposed(i) for i in f)]
suit = [f for f in faces["helper-tights"] if clothed(f)]
# The cuts run across rows of quads. Round the borders before subdivision.
seams = defaultdict(int)
for f in suit:
    for a, b in zip(f, f[1:] + f[:1]): seams[tuple(sorted((a,b)))] += 1
hem = defaultdict(list)
for (a,b), count in seams.items():
    if count == 1: hem[a].append(b); hem[b].append(a)
for _ in range(6):
    V[list(hem)] = [.6 * V[i] + .4 * V[ns].mean(0) for i, ns in hem.items()]
# Pulled-back hair: the scalp faces pushed out, plus a bun.
eye_mid = (joint[bones["eye.L"]["head"]] + joint[bones["eye.R"]["head"]]) / 2
crown = V[bone_of == "head"][:, 1].max()
def scalp(i):
    x, y, z = V[i] - eye_mid
    line = .56 + .04 * np.sin(7 * abs(x)) - .29 * x*x - .92 * np.clip(-z - .15, 0, 1.2)
    return bone_of[i] in ("head", "neck03", "neck02") and y > line and not (abs(x) > .72 and y < .35 and z > -1.15)
hair_faces = [f for f in body if all(scalp(i) for i in f)]
hair_ids = sorted({i for f in hair_faces for i in f})
nrm = np.zeros_like(V)
for f in hair_faces:
    n = np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]]); nrm[f] += n / (np.linalg.norm(n) + 1e-9)
count = defaultdict(int)
for f in hair_faces:
    for i in f: count[i] += 1
def add(points, bone):
    global V, W, bone_of
    base = len(V); w = np.zeros((len(points), len(order))); w[:, order.index(bone)] = 1
    V = np.vstack([V, points]); W = np.vstack([W, w]); bone_of = np.r_[bone_of, [bone] * len(points)]
    return base
cap = {}
start = add(np.array([V[i] + nrm[i] / (np.linalg.norm(nrm[i]) + 1e-9) * (.09 if count[i] >= 4 else -.02) for i in hair_ids]), "head")
for k, i in enumerate(hair_ids): cap[i] = start + k
# Smooth the edge of the cap so the hairline is a curve and not the outline of the faces.
near, seen = defaultdict(set), defaultdict(int)
for f in hair_faces:
    for a, b in zip(f, f[1:] + f[:1]): seen[(min(a, b), max(a, b))] += 1
for (a, b), c in seen.items():
    if c == 1: near[a].add(b); near[b].add(a)
edge_ids = [i for i in near if len(near[i]) == 2]; depth = {i: np.linalg.norm(V[i] - eye_mid + [0, 0, .75]) for i in edge_ids}; middle = eye_mid - [0, 0, .75]
for _ in range(14):
    moved = {i: V[cap[i]] * .4 + .3 * sum(V[cap[j]] for j in near[i]) for i in edge_ids}
    for i, q in moved.items(): V[cap[i]] = q
for i in edge_ids:   # back onto the skin
    q = V[cap[i]]; skin = [j for f in body for j in f]; j = min(set(skin), key=lambda j: ((V[j] - q) ** 2).sum()); r = np.linalg.norm(q - middle); V[cap[i]] = middle + (q - middle) / r * (max(r, np.linalg.norm(V[j] - middle)) - .01)
hair = [[cap[i] for i in f] for f in hair_faces]
U, R8 = 14, 9
back = V[bone_of == "head"]; c = np.array([0, eye_mid[1] + .95, back[:, 2].min() - .02])
ring = [[c + np.array([.46*np.sin(np.pi*(r+.5)/R8)*np.cos(2*np.pi*u/U), .42*np.sin(np.pi*(r+.5)/R8)*np.sin(2*np.pi*u/U), -.36*np.cos(np.pi*(r+.5)/R8)]) for u in range(U)] for r in range(R8)]
b0 = add(np.array(ring).reshape(-1, 3), "head")
hair += [[b0+r*U+u, b0+(r+1)*U+u, b0+(r+1)*U+(u+1)%U, b0+r*U+(u+1)%U] for r in range(R8-1) for u in range(U)]
hair += [[b0+u for u in range(U)], [b0+(R8-1)*U+u for u in reversed(range(U))]]
# material: 0 skin, 1 suit, 2 hair, 3 eye
# Only the two inner rows of the upper lash guides sit against the eyelids.
lashes = []
for side in "lr":
    guide = faces[f"helper-{side}-eyelashes-2"]
    start = min(min(f) for f in guide)
    lashes += [f for f in guide if max(f) - start < 67]
parts = [(f, 0) for f in body] + [(f, 1) for f in suit] + [(f, 2) for f in hair + lashes] + [(f, 3) for g in ("helper-l-eye", "helper-r-eye") for f in faces[g]]
print("faces", len(body), len(suit))

def subdivide(P, F, tag):
    """One Catmull-Clark step on quads (and triangles)."""
    fp = np.array([P[f].mean(0) for f in F]); edges, ef = {}, defaultdict(list)
    for k, f in enumerate(F):
        for a, b in zip(f, f[1:] + f[:1]):
            e = (min(a, b), max(a, b)); edges.setdefault(e, len(edges)); ef[e].append(k)
    n, m = len(P), len(F); E = list(edges)
    mid = np.array([(P[a] + P[b]) / 2 for a, b in E]); edge = mid.copy(); border = defaultdict(list)
    fs, es, val = np.zeros_like(P), np.zeros_like(P), np.zeros(n); fc = np.zeros(n)
    for i, e in enumerate(E):
        if len(ef[e]) == 2: edge[i] = (P[e[0]] + P[e[1]] + fp[ef[e][0]] + fp[ef[e][1]]) / 4
        else: border[e[0]].append(mid[i]); border[e[1]].append(mid[i])
        for v in e: es[v] += mid[i]; val[v] += 1
    for k, f in enumerate(F):
        for v in f: fs[v] += fp[k]; fc[v] += 1
    N = P.copy(); ok = fc > 0; q = val[ok][:, None]
    N[ok] = (fs[ok] / fc[ok][:, None] + 2 * es[ok] / q + (q - 3) * P[ok]) / q
    for v, ms in border.items(): N[v] = P[v] * .5 + np.mean(ms, 0) * .5 if len(ms) == 2 else P[v]
    out, t2 = [], []
    for k, f in enumerate(F):
        for i, v in enumerate(f):  # noqa
            a = edges[(min(v, f[(i+1) % len(f)]), max(v, f[(i+1) % len(f)]))]; b = edges[(min(v, f[i-1]), max(v, f[i-1]))]
            out.append([v, n + m + a, n + k, n + m + b]); t2.append(tag[k])
    return np.vstack([N, fp, edge]), out, t2

used = sorted({i for f, _ in parts for i in f}); remap = {v: i for i, v in enumerate(used)}
F = [[remap[i] for i in f] for f, _ in parts]; tag = [t for _, t in parts]
coarse = [[f[0], f[k], f[k+1]] for f in F for k in range(1, len(f)-1)]
feet = [[i for i, v in enumerate(used) if bone_of[v] == "foot." + s] for s in "LR"]
seat = [remap[i] for f in suit for i in f if -2 < V[i, 1] < .4 and V[i, 2] < .28]
result, names = [], []
for name, turns in POSES.items():
    P, M = pose(turns)
    eyes = [(M[f"eye.{s}"] @ np.r_[joint[bones[f"eye.{s}"]["head"]], 1])[:3] for s in "LR"]
    headm = M["head"][:3, :3]
    # Interpolate the elbow's blend weights and exposed arm mask on the same
    # surface as the skin. Both stay registered in every pose and shadow pass.
    forearm = [k for k,b in enumerate(order) if b.endswith(".L") and b.startswith(("lowerarm", "wrist", "finger", "metacarpal"))]
    arm = [k for k,b in enumerate(order) if b.startswith(("upperarm", "lowerarm", "shoulder"))]
    Q, F2, T2 = subdivide(np.c_[P, W[:,forearm].sum(1), W[:,arm].sum(1)][used], F, tag)
    weights = np.round(Q[:, 3:].clip(0, 1) * 255).astype("u1")
    Q = Q[:, :3]
    if name == "stand":
        lo, hi = Q[:, 1].min(), Q[:, 1].max(); scale = HEIGHT / (hi - lo); print("raw height dm", hi - lo)
    nose = P[np.argmax(np.where(np.isin(bone_of, ["head"]) | np.char.startswith(bone_of.astype(str), "special") | np.char.startswith(bone_of.astype(str), "levator"), (V[:, 2]), -9))]
    elbow = (M["lowerarm01.L"] @ np.r_[joint[bones["lowerarm01.L"]["head"]], 1])[:3]
    pts = np.vstack([Q, elbow, eyes, [nose]]) * scale
    fwd = headm @ np.array([0, 0, 1.0]); up = headm @ np.array([0, 1.0, 0])
    if name == "lie":
        R = rot("x", -90); pts = pts @ R.T; fwd, up = R @ fwd, R @ up
    # Hair compresses under the head. It must not lift the whole body.
    solid = np.unique(np.array(F2)[np.array(T2) != 2])
    pts[:, 1] -= pts[solid, 1].min()
    contact = {"stand": .016, "chin": .016, "stool": .008, "floor": .06, "lie": .055}[name]
    pts[:, 1] = np.maximum(0, pts[:, 1] - contact * np.clip(1 - pts[:, 1] / .38, 0, 1))
    pts[:, 0] -= pts[-3:-1, 0].mean()
    foot_z = np.mean([pts[ids, 2].mean() for ids in feet])
    if name == "stand": standing_z = pts[-3:-1, 2].mean() - .15
    if name == "lie": pts[:, 2] -= (pts[-1, 2] + foot_z) / 2
    elif name == "chin": pts[:, 2] -= standing_z
    else: pts[:, 2] -= pts[-3:-1, 2].mean() - .15
    info = {"name": name, "eyes": pts[-3:-1].tolist(), "nose": pts[-1].tolist(),
            "feet": [pts[ids].mean(0).tolist() for ids in feet], "elbow": pts[-4].tolist(),
            "forward": fwd.tolist(), "up": up.tolist()}
    if name == "stool":
        info["seat"] = [0, float(pts[seat, 1].min()), float(pts[seat, 2].mean())]
    names.append(info); result.append(pts[:-4].astype("<f4"))

# triangles, sorted by material
tri = [[], [], [], []]
for f, t in zip(F2, T2): tri[t] += [[f[0], f[1], f[2]], [f[0], f[2], f[3]]]
index = np.array([x for t in tri for x in t], "<u4"); low = np.array(coarse, "<u4"); n = len(result[0])
lo = min(r.min() for r in result); hi = max(r.max() for r in result)
head = json.dumps({"vertices": n, "triangles": [len(t) for t in tri], "coarse": len(low), "poses": names, "lo": float(lo), "hi": float(hi)}).encode()
head += b" " * (-len(head) % 4)
q = [np.round((r - lo) / (hi - lo) * 65535).astype("<u2") for r in result]
blob = struct.pack("<I", len(head)) + head + index.tobytes() + low.tobytes() + weights.tobytes() + b"".join(x.tobytes() for x in q)
OUT.parent.mkdir(exist_ok=True); OUT.write_bytes(blob); print(OUT, len(blob) // 1000, "kB", n, "vertices", [len(t) for t in tri])

if len(sys.argv) > 2:
    from PIL import Image
    S, cells = 460, []
    col = np.zeros(n, int)
    for t in range(4): col[np.unique(np.array(tri[t]))] = t
    pal = np.array([[225,180,150],[90,100,120],[60,45,35],[255,255,255]])
    def view(P, yaw, zoom=None):
        A = P @ rot("y", yaw).T
        T = A[index]; nrm = np.cross(T[:,1]-T[:,0], T[:,2]-T[:,0]); nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-9
        shade = np.clip(nrm @ np.array([.5,.5,.7]), 0, 1) * .8 + .2
        cx, cy, half = zoom or (A[:,0].mean(), (A[:,1].min()+A[:,1].max())/2, 3.1)
        img = np.zeros((S*S, 3)); zb = np.full(S*S, -1e9)
        rng = np.random.default_rng(0)
        for _ in range(14 if zoom else 6):
            r = np.sqrt(rng.random((len(T),1))); s = rng.random((len(T),1)); p = (1-r)*T[:,0] + r*(1-s)*T[:,1] + r*s*T[:,2]
            x = ((p[:,0]-cx)/half*S/2+S/2).astype(int); y = (S/2-(p[:,1]-cy)/half*S/2).astype(int)
            ok = (x>=0)&(x<S)&(y>=0)&(y<S)&(nrm[:,2]>0); i = (y*S+x)[ok]; z = p[ok,2]; o = np.argsort(z)
            i, z, c = i[o], z[o], (pal[col[index[:,0]]]*shade[:,None])[ok][o]
            keep = z > zb[i]; zb[i[keep]] = z[keep]; img[i[keep]] = c[keep]
        return img.reshape(S,S,3).astype("uint8")
    e = np.array(names[0]["eyes"]).mean(0)
    row1 = [view(result[0], 0, (e[0], e[1]-.1, .55)), view(result[0], 40, (0, e[1]-.1, .55)), view(result[0], 0), view(result[0], 60)]
    row2 = [view(result[1], 40), view(result[2], 60), view(result[2], 0), view(result[3], 90)]
    Image.fromarray(np.vstack([np.hstack(row1), np.hstack(row2)])).save(sys.argv[2])
