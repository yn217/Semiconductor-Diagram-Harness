# L2C route rejection diagnostic

This diagnostic reruns the L2C fixture in a disposable copy of the harness with counters added only to the copied `findRoute()` implementation. Production source was not modified. No SVG/PNG was emitted because every placement candidate failed.

- Fixture: `samples/results/L2C` (14 instances, 22 Nets)
- Circuit JSON SHA-256: `74724a16c1785e3597b7def7df98aefe8af0b1c1507d1ba9fe2e256ca87867c3`
- Instrumented harness revision: `fa5a4c2c66ce0dba5701c02dd0073ba5f41fac3c`
- Failed route IDs: `cmd3` (5 calls), `cmd1` (15 calls)
- Reproduction: `node samples/astra/gate-simd8/diagnose-router-rejections.mjs samples/results/L2C samples/astra/l2-diagram-planning/artifacts/router-diagnostic-L2C-fa5a4c2 cmd1,cmd3,req1,fill1`

| Rejected route candidates | Count | Share |
|---|---:|---:|
| Obstacle collision | 14,255 | 80.7% |
| Crossing clearance | 644 | 3.6% |
| Short segment | 2,339 | 13.2% |
| Parallel wire overlap | 242 | 1.4% |
| Non-orthogonal | 183 | 1.0% |
| **Total** | **17,663** | **100%** |

The counts identify why route search candidates were rejected; they do not prove that the placement engine alone is at fault. The instrumentation observes the combined state after placement, pins, group-boundary occupancy, and previously accepted wires. It does not separate placement constraints from finite router candidate coverage. A spread structured candidate also failed with `node overlap ret mem`.

This is a synthetic fixture, not RTL-validated. It demonstrates a failure mode on L2C, but not visual quality because no image exists. The complete raw diagnostics are in `diagnostic.json`.
