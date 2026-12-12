"""PoC: OR-Tools CP-SAT port alignment with variable SEL height.

Input (stdin, JSON): {nodes:[{id,x,w,y,h,group,sel}], pins:{key:[node,side,rel]},
edges:[[srcKey,dstKey]], pitches:[16,24,32], gap_same, gap_other, weight_bend,
weight_height}.  For a node with sel=true its two left pins sit at centre
+-pitch/2 and the height is pitch+16 (the symbol keeps its slim width).
Output (stdout, JSON): {status, y:{id:top}, pitch:{id:p}, straight, edges, ms}.
Columns = nodes whose x ranges overlap; their vertical order is kept.
"""
import json, sys, time
from ortools.sat.python import cp_model

d = json.load(sys.stdin)
t0 = time.time()
m = cp_model.CpModel()
nodes = {n['id']: n for n in d['nodes']}
lo = int(min(n['y'] for n in nodes.values())) - 400
hi = int(max(n['y'] + n['h'] for n in nodes.values())) + 400
Y = {i: m.NewIntVar(lo, hi, 'y_' + i) for i in nodes}
H, P = {}, {}
for i, n in nodes.items():
    if n['sel']:
        choice = [m.NewBoolVar(f'p{p}_{i}') for p in d['pitches']]
        m.AddExactlyOne(choice)
        P[i] = sum(p * c for p, c in zip(d['pitches'], choice))
        H[i] = P[i] + 16
        n['choice'] = choice
    else:
        H[i] = int(n['h'])

# Non-overlap inside each column, original order kept.
ids = sorted(nodes, key=lambda i: nodes[i]['y'])
for a_i, a in enumerate(ids):
    for b in ids[a_i + 1:]:
        A, B = nodes[a], nodes[b]
        same = A['group'] and A['group'] == B['group']
        # Containers: a grouped node occupies its group's x range, so groups
        # keep their order against everything that overlaps the frame.
        ax, aw = (A['x'], A['w']) if same or not A['group'] else d['frames'][A['group']]
        bx, bw = (B['x'], B['w']) if same or not B['group'] else d['frames'][B['group']]
        if ax < bx + bw and bx < ax + aw and (same or A['y'] + A['h'] <= B['y']):
            m.Add(Y[b] >= Y[a] + H[a] + (d['gap_same'] if same else d['gap_other']))


def pin_y(key):
    node, side, rel = d['pins'][key]
    n = nodes[node]
    if n['sel'] and side == 'left':
        # rel < 0: upper input (centre - pitch/2), rel > 0: lower input
        return Y[node] * 2 + H[node] + (-P[node] if rel < 0 else P[node]), 2
    if n['sel'] and side == 'right':
        return Y[node] * 2 + H[node], 2
    if side == 'bottom':
        return (Y[node] + H[node]) * 2, 2
    if side == 'top':
        return Y[node] * 2, 2
    return Y[node] * 2 + int(round(rel * 2)), 2


straight = []
for s, t in d['edges']:
    if d['pins'][s][1] != 'right' or d['pins'][t][1] != 'left':
        continue
    a, _ = pin_y(s)
    b, _ = pin_y(t)
    z = m.NewBoolVar(f's_{s}_{t}')
    m.Add(a == b).OnlyEnforceIf(z)
    straight.append(z)

top = m.NewIntVar(lo, hi, 'top')
bot = m.NewIntVar(lo, hi, 'bot')
for i in nodes:
    m.Add(top <= Y[i])
    m.Add(bot >= Y[i] + H[i])
extra = sum(P[i] for i in P)
m.Maximize(d['weight_bend'] * sum(straight) - d['weight_height'] * (bot - top) - extra)

solver = cp_model.CpSolver()
solver.parameters.max_time_in_seconds = d.get('seconds', 20)
solver.parameters.num_workers = 1  # deterministic
solver.parameters.random_seed = 0
st = solver.Solve(m)
ok = st in (cp_model.OPTIMAL, cp_model.FEASIBLE)
out = {'status': solver.StatusName(st), 'ms': int((time.time() - t0) * 1000)}
if ok:
    out['y'] = {i: solver.Value(Y[i]) for i in nodes}
    out['pitch'] = {i: solver.Value(P[i]) for i in P}
    out['straight'] = int(sum(solver.Value(z) for z in straight))
    out['edges'] = len(straight)
print(json.dumps(out))
