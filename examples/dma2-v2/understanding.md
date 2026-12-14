# Understanding: 2-channel scatter/gather DMA (DMA2 v2)

Written per docs/35 section 0.5 before the IR (`circuit.json`, built by `examples/build-dma2-v2.js`). Claims are tagged [S#]; sources at the end. Untagged statements are my inference. This replaces `examples/dma2` (not modified), whose faults are in docs/circuit-audit.md section 2.

## 1. Purpose and what the designer wants to check

A scatter/gather DMA moves data between memory regions without the CPU. Software builds a linked list of descriptors in memory (source, destination, length, next pointer), writes the first descriptor's address to a register, and the DMA walks the chain by itself [S1, S2]. A designer looking at the picture wants to check:

1. Control path: CSR doorbell, and interrupt/status at the other end.
2. Descriptor fetch is a real AXI read on the same master port as data, with the next-pointer loop [S1, S3].
3. The five AXI channels (AR, R, AW, W, B) as separate paths, with W ordering visible (W follows the AW grant order; W has no ID).
4. Burst splitting: a transfer is cut at 4 KB boundaries and max burst length [S1].
5. Outstanding-transaction tracking: read IDs carry a slot, R beats may return out of order across IDs, a reorder buffer restores order, a scoreboard releases slots [S1 (in-flight depth), inference for the slot scheme].
6. Completion: status written back to the descriptor, then done event and interrupt [S3].

## 2. Data flow and processing order

1. Software writes HEAD (descriptor address) in the CSR; the write starts the channel [S1: a nonzero `desc_addr` starts fetch; S3: writing TAILDESC starts fetch].
2. The fetch engine issues an AR (2 beats of 128 b = one 256-bit descriptor), assembles the R beats, extracts `next` and checks for the end marker (all ones) [S1]. The descriptor goes to a queue (prefetch depth, cf. iDMA `NSpeculation` = 4 [S1]); the pointer register is reloaded from `next` (chain loop).
3. A descriptor fork hands the transfer (src, dst, length) to the burst splitter and the descriptor metadata (address, flags) to the retire block.
4. The splitter cuts the transfer into bursts (4 KB, 16 beats), allocates a slot from a free list (the slot is part of the AXI ID), emits AR, and emits tickets: one to the reorder buffer (slot, beats), one to the write generator (dst address, beats, slot, last), one to retire (issue order).
5. R beats return with the slot in the ID; the reorder buffer stores them, marks a burst complete on RLAST, and drains bursts in issue order into a data buffer (read/write decoupling, like the iDMA dataflow element [S1]).
6. The write generator makes AW from its ticket and W beats from the data buffer. AW and W are separate channels; at the top, a W order queue records the channel of each granted AW so that the W mux follows AW grant order.
7. B responses return; retire keeps two flags per slot (read drained, B received), commits in issue order, and releases the slot.
8. After the last burst of a descriptor, retire writes a status word to the descriptor (AW+W), waits for its B, then raises `done`. The CSR sets status and drives the interrupt.

Parallel: channel 0 and channel 1 run independently; read and write of different bursts overlap (up to 8 reads in flight per channel). Shared resources that compete: AR arbiter, AW arbiter (and the W mux that follows it), the single R/B return paths (demux by channel ID bit), and inside a channel the AR bus (descriptor fetch has priority over data read in my model).

## 3. Components, why they exist, standard implementation

| Component | Why | Standard implementation |
|---|---|---|
| CSR (decode, HEAD regs, IRQ enable, status, IRQ combine) | Control plane; doorbell and completion | iDMA frontend has its own small register file with `desc_addr` (starts) and a status register (busy) [S1]. AXI DMA has CURDESC/TAILDESC, DMACR (run/stop, IOC_IrqEn, Err_IrqEn), DMASR [S3]. |
| Descriptor fetch engine (FSM, pointer mux/reg, AR gen, assembler, next extractor) | Scatter/gather headline feature | iDMA: 256-bit descriptor {flags, length, next, src, dst}; reads over AXI; `next` all ones ends the chain; speculation prefetches ahead [S1]. AXI DMA: dedicated SG read/write master fetching and updating descriptors [S3]. |
| Descriptor queue and fork | Decouple fetch from transfer; deliver to both the splitter and retire | Input/pending FIFOs in iDMA frontend (depths 8) [S1]. The fork is my structure. |
| Burst splitter (ctx, split, advance) | AXI bursts must not cross 4 KB and are limited in length | iDMA legalizer (burst reshaper): state machines track remaining bytes and address, split at 4096 B pages, max 256 beats for AXI [S2]. I use 16 beats and one common splitter for read and write; iDMA has one per side [S2] (see unknowns). |
| Slot free list and priority pick | ID allocation bounds the outstanding reads | Kept from the old DMA2 (8 free bits, priority encode). iDMA's source says only that in-flight depth is configured (`NumAxInFlight`) and does not describe ID allocation [S2]. So the scheme is mine. |
| Reorder buffer, burst-complete bits, issue-order queue, drain | R beats of different IDs may interleave; the write side needs them in order | Kept from the old DMA2. AXI allows reordering across IDs and keeps order within an ID [AXI, inference from general knowledge; not read from a spec page]. iDMA does not need a ROB because it issues one stream; the ROB is a design choice of DMA2. |
| Data buffer (decoupling FIFO) | Read and write run at different rates | iDMA: dataflow element with a FIFO per byte lane between read and write shifters [S2]. Mine is one 129-bit FIFO. |
| AW generator and ticket queue, W generator and count queue | AW from the descriptor-derived burst; W beats counted for WLAST | Two parallel FIFOs from the same ticket: my structure. iDMA can hold AW until the first R beat (channel coupler) [S2]; not modelled. |
| Channel AR mux, AW mux, W mux (descriptor/status vs data) | Descriptor reads and status writes share the channel's AXI ports | My structure. In AXI DMA the SG engine has its own AXI master [S3]; here shared to show one master port. |
| Top AR arbiter, AW arbiter, W order queue, W mux, R/B demux | Two channels share one AXI master | Round-robin arbitration; W follows AW order via a FIFO of decisions (PULP axi_mux style [S4]). Responses routed by the ID's channel bit (PULP prepends a manager index to the ID [S4]). |
| Retire (B decode, seen flags, order queue, both-seen, accumulator, meta queue, write-back FSM, status generator) | Slot release rule; descriptor completion and status | Scoreboard idea kept from old DMA2. Status write-back: AXI DMA updates the descriptor status field (bytes transferred, SOF/EOF, completed) [S3]. iDMA's page describes no write-back (polling and per-descriptor `irq` only) [S1]. |

## 4. What to emphasise, what may be omitted

Emphasise: the five AXI channels as separate buses on one shared master port; descriptor fetch as an AR/R path with its chain loop; the read pipeline (splitter, slot, ROB) as a loop through memory and back (slot release loop); W order queue next to the AW arbiter; the two identical channels (repetition); the hierarchy Chan > {Fetch, Issue, Rob, WrGen, Retire}; control nets (doorbell, grant, wlast, release, stall, done) distinguishable from data.

May be omitted: VALID/READY, clock/reset, AxCACHE/PROT/QOS/LOCK sub-signals (folded into the AR/AW width), descriptor flags decoding, CDC.

## 5. Unknowns and guesses

- AXI DMA PG021: the pages I fetched [S3] give SG-mode registers (CURDESC, TAILDESC, DMACR, DMASR), SOF/EOF, ring descriptors and per-descriptor status, but not the status bit layout, the delay interrupt, or error behaviour. My status word content (Cmplt, error, bytes) is a guess modelled on that. Descriptor format is PULP's, not AMD's.
- iDMA arXiv paper [S5]: the PDF could not be read through my fetch tool; I used the abstract only. Outstanding-transaction handling comes from the backend page [S2], which says nothing about ID allocation.
- iDMA has a separate legalizer state machine per side plus barrel shifters for misalignment [S2]. I use one splitter and no shifter and assume source and destination alignment match (assumption in the IR).
- iDMA's frontend page is marked as partly AI-generated [S1]; details such as bit positions are not used in the IR except the descriptor field list and end marker.
- 16-beat maximum burst, 48-bit address, 128-bit data, 5-bit ID, queue depths, slot count 8 (kept from the old DMA2) are my parameter choices.
- Status write-back AW/W is issued after all bursts complete so no in-channel W order queue is needed; this is a simplification of mine. A real design could overlap it.
- AXI ordering rules (W in AW order in AXI4, reorder across IDs) I know from general knowledge and from PULP's FIFO design [S4]; I did not read the ARM specification text.
- Not modelled: error recovery (abort/continue as in iDMA error handler [S2]), zero-length rejection, QoS between channels, descriptor-level interrupt coalescing.

## Sources

- [S1] PULP iDMA descriptor frontend: https://danielkellerm.github.io/iDMA/architecture/frontend/descriptor/
- [S2] PULP iDMA backend: https://danielkellerm.github.io/iDMA/architecture/backend/
- [S3] AMD PG021 AXI DMA: https://docs.amd.com/r/en-US/pg021_axi_dma/Core-Overview , https://docs.amd.com/r/en-US/pg021_axi_dma/Scatter-Gather-Descriptor , https://docs.amd.com/r/en-US/pg021_axi_dma/Scatter/Gather-Mode
- [S4] PULP axi_mux / axi_xbar (read for examples/axi-xbar): https://github.com/pulp-platform/axi/blob/master/doc/axi_mux.md
- [S5] iDMA paper abstract (full PDF not readable): https://arxiv.org/abs/2305.05240
- Also read: iDMA midend (ND, mp_split; not used in the IR): https://danielkellerm.github.io/iDMA/architecture/midend/

## IR cross-check

Counts: 8 modules, 64 instances, 147 nets, 56 module ports. Top DMA2V2 has 8 ports (csr_req, csr_rsp, irq, m_ar, m_r, m_aw, m_w, m_b).

| IR instance(s) | Implements |
|---|---|
| DMA2V2: `csr`, `ch0`, `ch1` | CSR; two channels (module `Chan`) |
| DMA2V2: `ar_arb`, `r_dmx`, `aw_arb`, `w_ord`, `w_mux`, `b_dmx`; group `g_axi` | Shared AXI master: AR arbiter, R demux, AW arbiter, W order queue and mux, B demux |
| Csr: `dec`, `head0/1`, `ie`, `sts`, `irqg`, `rmux` | Register decode, doorbell/HEAD, IRQ enable, status, IRQ combine, read mux |
| Chan: `fetch` (Fetch), `dq`, `fork` | Descriptor fetch, descriptor queue, fork |
| Chan: `issue` (Issue), `rob` (Rob), `wr` (WrGen), `ret` (Retire) | Splitter and slots, reorder buffer, write generator, retire |
| Chan: `armux`, `rsplit`, `awmux`, `wmux` | Descriptor vs data on AR; R split by isDesc; status vs data on AW and W |
| Fetch: `run`, `pmux`, `ptr`, `argen`, `arff`, `asm`, `nx`, `pack` | Fetch FSM, head/next mux, pointer, AR gen, AR FF, assembler, next extractor, pack |
| Issue: `ctx`, `split`, `adv`, `free`, `pick`, `pack`, `arff` | Transfer context, burst splitter, advance, free list, priority, pack tickets, AR FF |
| Rob: `rdec`, `rob`, `valid`, `order`, `drain`, `pack`, `skid` | R decode, buffer, complete bits, order queue, drain, pack, skid |
| WrGen: `tq`, `wq`, `awg`, `awff`, `dbuf`, `wgen`, `wff` | AW ticket queue, W count queue, AW gen/FF, data buffer, W gen/FF |
| Retire: `bdec`, `seen`, `order`, `both`, `acc`, `mq`, `wbfsm`, `wbgen` | B decode, flags, order queue, both-seen, status accumulator, meta queue, write-back FSM, status AW/W |
| Control nets | `k0/k1`, `awgnt`, `wsel`, `wlast`, `release`, `stall`, `dfull`, `wbsel`, `done`, `dn0/dn1`, `selh`, `go`, `endf`, `lastc`, `rel` |

Items in the old DMA2 not carried over: the 256-to-128 downsizer (`pair`, `sel`, `phase`, `add`): bus widths are equal now, so no downsizer is needed. Items in this note without an IR element: barrel shifter, error handler, channel coupler (iDMA), delay interrupt (PG021); omitted for the reasons in section 5. No dangling ports or dead-end FIFOs: every instance port and module port is on a net (checked by script).
