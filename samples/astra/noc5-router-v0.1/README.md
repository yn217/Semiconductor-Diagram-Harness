# NOC5 synthetic router evaluation case

**Status: contract draft; not a production router, reviewed protocol, Circuit IR, or generated diagram.** This is a complex-design probe intended to expose whether the harness can represent and draw a complete five-port, two-VC router. It must not be simplified to the upstream `examples/noc` ingress-only sketch.

Read `contract-v0.1.md` before implementation. `requirements.md`, `resource-inventory.json`, and `operation-scenarios.md` define the proposed evaluation surface. A reference model and endpoint-complete Circuit IR are still required before diagram evaluation.

The case is intentionally single-clock and single-flit to isolate router arbitration, credits, repeated queues, hierarchy, and layout. No area/timing/physical feasibility is claimed.
