# MCS-OP08 trace-to-Circuit-IR binding audit

Date: 2026-12-14  
Status: **candidate synthetic-model crosswalk; not production Operation IR**

## Reproduction

From repository root:

```powershell
node samples/astra/multiclock-noc/audit-op08-event-bindings.mjs
```

The script resolves every referenced module, instance, port and Net ID against `samples/astra/multiclock-noc/circuit.json`, and asserts exact event predicates against the saved MCS-OP08 JSONL log. It records full SHA-256 values and source events in [binding-audit.json](binding-audit.json).

- Circuit revision/hash: `mcs1-hierarchical-proposal-0.1` / `49f6e354aa6c2da24ec9bd01ea94526eea23aa9d103f548327c7376f1f9e3515`
- Event-log SHA-256: `82e9b4d024ccc21d4898d45cec91ce5edadcd3afdcbe489eb1670c4aed0627f4`
- Log source: handwritten synthetic reference model. It is not RTL or a simulator that loads the Circuit IR.

## Exact synthetic trace facts

| Time | Event | Exact observation |
|---:|---|---|
| 30 ns | `no_credit_hold` | `h2r_vc1`, E/VC1, head `RT-4-vc1` held |
| 30 ns | `downstream_credit_return` | E/VC1, flit `RT-0-vc1` |
| 31 ns | `credit_count_update` | E/VC1, `available = 1` |
| 31 ns | `read_take` | Same head `RT-4-vc1` dequeued from `h2r_vc1`, route E/VC1 |
| 72 ns | `fifo_state` | `r2h_vc0.full = true` |
| 74 ns | `read_take` | `h2r_vc1` dequeues `RT-15-vc1` toward N while `r2h_vc0` is full |
| 86 ns | `read_take` | `r2h_vc0` dequeues `RT-0-vc0` toward Local |

The Circuit IR binding maps these to HostBridge instances (`h2r_vc1`, `r2h_vc0`), NOC3 resources (`east_output_credit_bank`, `east_output_rr`, `local_input_vc_rr`, `north_output_rr`, `crossbar_3x3`), and cross-scope data/control Nets such as `MCS1.local_in_vc1_data`, `NOC3.north_grant_to_crossbar`, and `MCS1.host_rx_ready_by_vc`. Each referenced identifier is checked for existence, kind, width and endpoint records are copied from the IR into the JSON.

## Evidence limits and correction

Event-to-IR correspondence is a proposed semantic crosswalk because the synthetic log carries no module, Instance, Port or Net IDs. Circuit adjacency makes candidate paths explicit but cannot prove which physical route or arbiter grant the model used.

The log's event types do not include host-ready changes, arbiter grant-state samples, or output valid/ready handshakes. The earlier rejected source-mapped illustration's phrase “host ready returns” after 85 ns is not backed by an event in this log. Only a dequeue at 86 ns is confirmed. The event log supports VC1 dequeue progress while the modeled Local VC0 egress FIFO is full, but does not independently prove an RTL backpressure behavior.

Production `operations.json` is still empty. The production overlay renderer cannot reveal selected hidden-control Nets, and the NOC3 base is not visually accepted. Therefore this audit generates no overlay image and does not treat the rejected direct-SVG experiment as a valid Operation View. The next production-capability gate remains: accepted base layout, simulator/model events carrying stable IR references, typed control/state overlay, and same-geometry multi-state renders.
