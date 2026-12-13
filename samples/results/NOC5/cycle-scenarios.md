# NOC5 cycle-oriented scenarios

**Status:** expected-behavior vectors derived from the virtual design contract in [spec.md](spec.md); not RTL simulation results or a signoff reference. Evaluation source commit: main `8a59010`. Inputs, output coordinates, and VC state below are illustrative; they do not change the five-port design.

## Scenario A — disjoint transfers proceed in parallel

Initial conditions: W input VC0 has a head flit targeting E; N input VC1 has a head flit targeting S; both selected outputs have positive credit; no other input requests those outputs.

| Arbitration interval | Required observable result |
|---|---|
| Route decode | W/VC0 requests E and N/VC1 requests S. |
| Grant | E grants W/VC0 and S grants N/VC1 in the same cycle. |
| Pop/launch | Only the two granted input FIFOs pop; E and S TX paths launch their own corresponding flits. |
| Credit update | E/VC0 and S/VC1 decrement independently by one; no credit counter for another VC or output changes. |

The crossbar is therefore not globally single-issue: two disjoint output transfers may occur in one cycle.

## Scenario B — same-output conflict with a single VC0 credit

Initial conditions: W/VC0 and L/VC0 both request E; E/VC0 credit is 1; E/VC1 credit is 4; output priority is W. No other request affects E.

| Cycle | Required observable result |
|---|---|
| `t` | W wins E/VC0. W pops and launches; L remains queued. E/VC0 credit changes 1→0. E/VC1 remains 4. |
| `t+1` before a usable VC0 return | L still cannot launch. A VC1 return, if present, must not enable VC0. |
| Credit return sampled | Returned VC0 credit enters the one-stage Credit FF. It is not immediately reusable in the same sampling interval. |
| After the return reaches the count state | E/VC0 becomes eligible again. L may then win E and pop once; no second copy of W is emitted. |

The exact cycle label for the final grant depends on the edge convention of the Credit FF and counter, which is not elaborated in the diagram. Preserve the specified one-stage return delay and the invariant that a zero-credit VC cannot launch. Do not claim a fixed end-to-end latency.

## Scenario C — coordinate decode and local ejection

For router coordinate `(2,1)`, a head flit with destination `(2,1)` must request L. Destination `(4,1)` requests E under X-first routing. Destination `(2,0)` requests N or S according to the documented coordinate orientation; that orientation is not stated and must be fixed in the design contract before accepting a directional golden vector.

## Required negative checks

- Two inputs must never be granted the same output in one cycle.
- One input must never pop two VCs in one cycle.
- A no-credit request must not consume the input FIFO or launch TX.
- Returning credit to output/VC X must not alter any other output/VC count.
- A held losing request must remain available until a later grant.

## Coverage / unresolved items

- Covers disjoint parallel transfers, same-output conflict, per-VC isolation, and delayed credit reuse.
- The interface's exact valid/ready timing, reset release, coordinate orientation, packet encoding, and response to credit underflow/overflow remain unspecified.
- These vectors are behavioral expectations, not results from simulation or a formal model. Bind them to a cycle-accurate reference before claiming protocol correctness.

