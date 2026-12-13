# Understanding: banked non-blocking L2 cache (4 banks, 2 requesters, 2-way)

Written per docs/35 section 0.5 before the IR (`circuit.json`, built by `examples/build-l2c-v2.js`). Claims are tagged [S#]; the source list is at the end. Untagged statements are my inference and say so. Replaces the model in `examples/l2c`, which is left unchanged; audit findings L1 to L7 are in `docs/circuit-audit.md`.

## 1. Purpose and what the designer wants to check

An L2 cache sits between L1 requesters and memory. It must keep serving hits while earlier misses are outstanding (lockup-free) [S1]. A designer looking at the picture wants to check:

1. The interfaces: upstream request/response with ready (backpressure), downstream memory read, memory write (writeback), fill return and write ack.
2. How an address becomes bank, set and tag: which address bits select the bank, the set and the tag, and that the bit ranges agree with the line size.
3. The arrays: a tag SRAM and a data SRAM per way, plus valid/dirty and replacement state per set [S2].
4. Where the cache can block: MSHR file full, write-back buffer full, and how that stall reaches the requester [S2, S4].
5. The miss path: tag mismatch, MSHR CAM (merge with an in-flight line), memory read, fill, install in the arrays, replay of the waiting request [S1, S2].
6. The eviction path: a dirty victim goes to the write-back buffer; a new miss to a line that is still in that buffer must not read stale memory [S3, S4].
7. Pipeline stages of the lookup.

## 2. Data flow and processing order

Hit: requester queue -> bank select (PA[7:6]) -> dispatch -> bank request register (S0) -> tag, data, valid/dirty and LRU arrays are read in parallel with the set index PA[15:8] (S1) -> tag compare per way, way select (S2) -> word select, response register (S3) -> response arbiter -> response queue. The OpenPiton L2 pipeline has the same shape: stage 1 reads state and tag arrays and CAMs the MSHR, stage 2 selects the way and reads the data array, stage 3 exists for timing because of the data array latency, stage 4 writes output and state [S2]. Stage names S0..S4 in the IR are mine; they follow that shape.
Miss: no tag match -> victim way chosen (invalid way first, otherwise LRU; CVA6 does the same with an LFSR [S5]) -> miss record to the MSHR file; the line CAM looks for an in-flight miss to the same line. A new line takes a free slot (primary miss) and a read command is queued; a miss on a line already in flight is added as a waiter (secondary miss) and issues no memory request [S1, S6]. If the victim is valid and dirty, the line goes to the write-back buffer.
Refill: memory returns line + slot id -> fill demux by bank -> fill queue -> slot decode -> waiting requests are read from the waiters table -> line merged with waiting stores, V and D set, tag/data/state written (the array write arbiter lets the refill win over a store hit) -> waiting read answered through the reply arbiter -> slot freed. CVA6 serves one line miss at a time through a single MSHR and writes a dirty victim back before the refill request [S5]. OpenPiton has an 8-entry MSHR and its pipeline stalls a request whose index matches an in-flight MSHR entry [S2].
Shared resources where requests compete: the per-bank request queue/dispatch (2 requesters), the array write port (refill vs store), the reply path (hit vs refill), the memory read arbiter and memory write arbiter (4 banks to 1).

## 3. Components, why they exist, standard implementation

| Component | Why it exists | Standard implementation |
|---|---|---|
| Bank select | Spread lines over banks so concurrent requests hit different banks | Low-order line-address bits. OpenPiton maps lines to L2 slices by constant strides over the low address bits by default, and software can choose low, middle or high bits [S7, S2]. Here PA[7:6]. |
| Tag SRAM per way, data SRAM per way | One read gives all ways of a set for compare in parallel | OpenPiton: a tag array of 256 entries with 26 bits per way and 4 ways in one entry, a data array of 4096 x 144 (128 data + 16 ECC), one read/write port [S2]. Here: separate 256 x 24 tag and 256 x 512 data per way (my choice; the bank is 2-way). |
| Valid/dirty and LRU array | Replacement and write-back need per-set state | OpenPiton state array: 256 entries x 66 bits; per way valid, dirty, MESI, owner, 4 LRU bits and 2 round-robin bits [S2]. Here: 4 bits (V,D per way) and 1 LRU bit per set, per bank. |
| MSHR file | Remember in-flight misses so the cache keeps serving; merge secondary misses | Kroft: one MSHR per concurrently handled miss, with a comparator over all MSHRs to catch hits on data in transit; one MSHR is a blocking cache and four is near optimal in his analysis [S1]. Later work: primary miss allocates, secondary miss adds a sub-entry [S6]. OpenPiton: 8 entries, 2 state bits + 122 meta-data bits each [S2]. |
| Allocator full / backpressure | The cache must stall when out of resources | RSIM: a request that cannot get a write-back buffer slot for its reply gets no MSHR until space is free [S4]. OpenPiton: stalls when an MSHR entry cannot be allocated (input stage conditions) [S2]. |
| Write-back buffer | Let the refill proceed without waiting for the dirty victim to reach memory | RSIM reserves a write-back buffer slot before sending a request, books it when the reply arrives, and frees it if nothing is replaced [S4]. |
| Miss vs write-back address check | A read miss to a line whose dirty copy is still in the buffer would fetch stale data from memory | The common solutions are to compare against the buffer and either hold the read until the entry drains or forward from the buffer. I did not find a source page that states the policy; this is textbook-level knowledge, not verified. The IR holds the read in the read queue while the buffer holds the same line (assumption). CVA6 sidesteps it with one MSHR and writeback before refill [S5]. |
| Refill / replay | Install the line and answer the waiting requests | Fill queue, slot decode, merge with waiting stores, write arrays and answer [S2 second pipeline, S5]. |
| Array write arbiter | One write port per array | OpenPiton arrays have one read/write port; if a stage of one pipeline is active, the matching stage of the other pipeline is stalled [S2]. |

## 4. What to emphasise, what may be omitted

Emphasise: the top-level interfaces and the full/ready backpressure chain (bank full -> dispatch -> queue pop -> requester ready); four identical banks; inside a bank the separate paths for hit (S0..S3), miss (MSHR) and eviction (write-back buffer); the address split PA[7:6] / PA[15:8] / PA[39:16]; the arrays per way plus valid/dirty and LRU; the write-back buffer address check feeding the MSHR read queue; the refill returning to the arrays and replaying the waiter.
May be omitted from the drawing: control nets (present in the IR, hidden in the picture), clock/reset, ECC bits, byte-lane details, coherence.

## 5. Unknowns and guesses

- The miss-vs-write-back-buffer policy (hold or forward) is not confirmed by any page I read; the IR picks "hold the read".
- OpenPiton's L2 docs mention write-back packets and a write-back guard on its network [S2]; I did not find a write-back buffer in the L2 itself. The L2 here is a private cache with a buffer, as in textbook designs and RSIM [S4]; it is not a copy of OpenPiton.
- The BlackParrot bsg_cache README and the CVA6 data-cache paper PDF could not be read (page 404 / compressed PDF not extracted); the CVA6 facts come from `miss_handler.sv` [S5].
- Kroft's paper text was not opened; the MSHR organisation is from search excerpts [S1] and the primary/secondary split is from the later MICRO 2006 paper [S6], not Kroft 1981.
- Widths (request 200, response 144, memory read 48, write 552, fill 520), MSHR depth 8 with one secondary waiter, WB buffer depth 4, LRU policy and exact stage numbering are my parameters.
- Replacement-state update on refill, read-after-write hazard between a refill write and an in-flight read of the same set, and partial (byte) stores on a miss are not modelled in detail.

## Sources

- [S1] Kroft, Lockup-free instruction fetch/prefetch cache organization (ISCA 1981): https://courses.cs.washington.edu/courses/cse548/05wi/files/Kroft-Lockup-Free-Instruction-Fetch.pdf (search excerpt only) and https://www.cs.auckland.ac.nz/courses/compsci703s1c/resources/Kroft.pdf
- [S2] OpenPiton Microarchitecture Specification, L2 cache (section 5: 64 KB/slice, 4-way, 64 B lines, state/tag/data/directory arrays, 8-entry MSHR, 4-stage and 3-stage pipelines; diagnostic address formats with index PA[13:6]): https://parallel.princeton.edu/openpiton/docs/micro_arch.pdf
- [S3] Hennessy and Patterson, Computer Architecture (write buffers, lockup-free caches): general knowledge, not fetched.
- [S4] RSIM manual, L2 MSHR allocation and write-back buffer (NOMSHR_STALL_WRBBUF_FULL): https://ditec.um.es/gacop/tools/rsim-x86/manuals/html/node106.html
- [S5] CVA6 (OpenHW) miss handler, `core/cache_subsystem/miss_handler.sv`: https://raw.githubusercontent.com/openhwgroup/cva6/master/core/cache_subsystem/miss_handler.sv ; overview https://deepwiki.com/openhwgroup/cva6/2.8-cache-subsystem (rate-limited, not read)
- [S6] Tuck et al., MSHR organisation (MICRO 2006): https://sampa.cs.washington.edu/new/papers/micro06_mshr.pdf (search excerpt only); CMU thesis note on MSHR counts: https://www.cs.cmu.edu/afs/cs.cmu.edu/user/tcm/www/thesis/subsubsection2_10_1_4_1.html
- [S7] OpenPiton home-slice mapping (search results): https://jbalkind.github.io/docs/balkind-op-cacmrh.pdf , https://parallel.princeton.edu/papers/piton-micro-mag-17.pdf

## Address bit check (audit L6)

Line = 64 B, so PA[5:0] is the offset. OpenPiton's slice has 256 sets x 4 ways x 64 B = 64 KB and indexes with PA[13:6] [S2]. The audit's guess that "PA 15:8" was wrong holds for a single slice with no bank bits. In this 4-bank, 2-way, 32 KiB-per-bank cache with banks interleaved at line granularity, bank = PA[7:6] and the in-bank set index (256 sets x 2 ways x 64 B = 32 KiB) is PA[15:8]. So "PA 15:8" is right for the in-bank index if the bank bits are PA[7:6]; it was not drawn in the old model. The tag is PA[39:16], 24 bits for a 40-bit PA (the old 26-bit tag field was 24 + valid + dirty).

## Audit findings: status

| Finding | Status in l2c-v2 |
|---|---|
| L1 no top ports | Fixed: `req0/1`, `req0_rdy/req1_rdy`, `rsp0/1`, `mem_rd`, `mem_wr`, `mem_fill`, `mem_ack`, all connected |
| L2 no full/backpressure | Fixed: `ms_full`, `wb_fullp` -> `stall` -> `bk_full`, `bk_hold`; `t_bNfull` -> dispatch `busy` -> `t_popN` -> `t_rdyN` |
| L3 replacement/dirty/valid storage | Fixed: `vd` (256 x 4) and `lru` (256 x 1) arrays, `lruupd` write path |
| L4 miss vs write-back check | Modelled (`wcam`, `bk_wbhit` -> read queue hold); policy unverified |
| L5 coherence | Not modelled; stated as an assumption |
| L6 address bits | Resolved, see above |
| L7 `retry` label | Renamed `mrec` "Miss record"; no replay claimed there; replay is in Refill |

## IR cross-check

Counts: see builder output (61 instances, 155 nets, 7 modules: L2C2 top, Bank2, Arrays2, Lookup2, Mshr2, WbBuf, Refill2).

| IR resource | Implements |
|---|---|
| `rq0/1`, `rs0/1`, `bs0/1`, `issue`, `reply` (top) | Requester queues, bank select, dispatch with busy, response arbitration (sections 2, 3) |
| `mrd`, `mwr`, `fdemux`, `akdemux` (top) | Memory read/write arbiters, fill and ack demux; `g*` grants return to banks |
| `b0..b3` (Bank2) | Four identical banks |
| `s0`, `array`, `probe`, `miss`, `wbuf`, `install`, `update`, `reply`, `stall` (Bank2) | S0 request FF, arrays, lookup, MSHR file, write-back buffer, refill, write arbiter, reply arbiter, stall logic |
| `split`, `steer`, `delay`, `join`, `tag0/1`, `data0/1`, `vd`, `lru` (Arrays2) | Set decode PA[15:8], write steer, S1 align register, read bundle, per-way tag/data, valid/dirty and LRU arrays |
| `cmp0/1`, `choose`, `select`, `vtag`, `word`, `merge`, `vaddr`, `mrec`, `lrupd`, `result` (Lookup2) | Tag compare, way/victim select, hit data, store merge, victim line, miss record, LRU update, hit FF |
| `cam`, `allocr`, `table`, `pack`, `rq` (Mshr2) | Line CAM, allocator with full, waiters, read command, read queue with hold |
| `fifo`, `wcam`, `ackd` (WbBuf) | Write-back buffer, address check, ack decode |
| `fq`, `dec`, `replay`, `merge`, `word`, `fillff` (Refill2) | Fill queue, slot decode, replay, install merge, response |

Researched but omitted from the IR, and why:
- Coherence, directory, snoop, inclusion with L1 (OpenPiton directory array [S2]): out of scope for a private L2.
- ECC bits and sub-line (16 B) data array organisation [S2]: width detail only.
- Second pipeline for network responses (OpenPiton 3-stage) [S2]: the refill path is the equivalent; stage cycle counts not modelled.
- Single-MSHR CVA6 variant and flush/AMO states [S5]: other configuration.
- Bypass / non-cacheable requests, atomic operations: not modelled.
- Clock, reset, valid/ready per link: omitted.
- Stall of the response queue (credit back from the requester): not modelled; only request-side backpressure.
- Write-back forwarding to a pending read: only the hold policy is drawn.
