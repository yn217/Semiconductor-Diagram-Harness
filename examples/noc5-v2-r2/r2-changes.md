# noc5-v2 r2: changes against r1 (docs/36 section 3)

Review: docs/circuit-review-axi-noc5.md. Builder: `examples/build-noc5-v2-r2.js`.

| Finding | Change | Nets / instances | Status |
|---|---|---|---|
| NOC-1 buffer valid/empty/full, push enable, link valid | FIFO gets `we`, `empty`, `full`. Link valid bit in and out (`rxv{P}`, `txv{P}`), registered with the flit (`ff`, `txv`). Demux gets `v` and emits `we0/we1`. `empty` feeds the state logic. `full` feeds an overflow guard with a top output `ovf{P}`. | InputUnit: `q{v}.we/empty/full`, `ff.rx_v/flit_v`, `demux.v/we{v}`, `ovfc`, nets `rxv`, `flitv`, `we{v}`, `empty{v}`, `full{v}`, `ovf`; OutputUnit `txv`, `tx_v`; top `rxv{P}`, `txv{P}`, `ovf{P}` | Fixed |
| NOC-2 VA cand/gnt widths | Per-VC: `cand{i}_{v}` (10 b per input VC) and `win{j}_{w}` (10 b per output VC); s1 gets 10 grant inputs, s2 gets 10 candidate inputs and 2 grant outputs. | VcAlloc: `s1_i.cand0/1`, `s1_i.g{o}_{w}`, `s2_j.c{i}_{u}`, `s2_j.gnt0/1`; nets `cand{i}_{v}`, `win{j}_{w}` | Fixed |
| NOC-3 cred_ok/SA select | Documented only: `cred.ok` is a per-VC flag, the SA request carries the out VC. Detail text now says ok = 1 when count > 0 and ovc of the winner goes to the output arbiter (`ia.ovc` -> `oa.v{x}`). | `iovc{i}`, `cred` detail | Documented |
| NOC-4 VC state hidden in detail | State split into `st{v}` (next-state/request logic) and `cx{v}` (state register: state, held port, held out VC), with `rc_en` gating RC. | InputUnit: `st{v}`, `cx{v}`, nets `nctx{v}`, `ctx{v}`, `rcen{v}` | Fixed |
| NOC-5 pipeline tags only | SA and ST separated: flit register `str` in the input unit, crossbar select register `sxr{P}` and grant register `gvr{P}` at the top. Credit decrement moved to the SA grant (`oa.dec` -> `sadec{P}` -> `dec_vc`), so the next SA sees the new count (no double grant on the last credit). | InputUnit `str`, `stp`; top `sxr{P}`, `gvr{P}`, `xselr{P}`, `gvr{P}` net, `sadec{P}`; SwAlloc `oa.dec`, `ia.ovc` | Fixed |
| NOC-6 tail to next head hand-off | Documented: on `pop` the state logic goes to idle and the next head is handled from idle one cycle later (understanding.md T2). Not structurally enforced. | `st{v}`, `ctx{v}` | Documented |
| NOC-7 arbiter pointer state | Pointer registers for every arbiter, fed back through `ptr`/`nptr`: VA stage 1 and 2 (`r1_i`, `r2_i`), SA input and output (`iar{i}`, `oar{i}`). | VcAlloc `p1n/p1q/p2n/p2q`; SwAlloc `ipn/ipq/opn/opq` | Fixed |
| NOC-8 inc/dec in the same cycle | Documented in `cred` detail and assumptions: simultaneous inc and dec cancel; initial value 4 is in assumptions. No structure added. | `cred` | Documented |
| NOC-9 hidden credit/arbitration nets | DRAWING item; not changed in the IR. | - | Not an IR issue |
| NOC-10 spec text | Reviewer found no contradiction; spec gets an "r2 additions" section. | specs/noc5-v2-r2.md | Done |

CSC status: CSC-001 both buffers have push (we), pop, full, empty, all connected (script check; `full` consumer is the overflow guard). CSC-002 arbiters return per-requester grants (`ogn`, `win`, `gnt`) and the loser has no grant and holds. CSC-003 no multi-writer storage without select (`cred` has inc/dec strobes, documented as cancelling; this is the one place a reviewer may disagree). CSC-004 `vst` set by `alloc`, cleared by `tail`; credit counter dec/inc. CSC-005 credit check at SA precedes the grant. CSC-006 select, grant and flit are registered together (`sxr`, `gvr`, `str`). CSC-007 polarity in assumptions. CSC-008 traces in understanding.md section 2a. No automatic CSC validator exists in harness/; checked by hand and by an external script.

Counts: NOC5 24 inst / 122 nets / 36 ports; InputUnit 18 / 42 / 13; OutputUnit 5 / 10 / 9; VcAlloc 20 / 70 / 30; SwAlloc 20 / 70 / 35 (r1: 14/92/21, 14/26/11, 4/9/7, 10/40/30, 10/40/30).
