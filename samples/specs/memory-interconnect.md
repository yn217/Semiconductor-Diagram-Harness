# 追加サンプル: memory-interconnect

全件PLANNED。数値は評価用提案。各IDを独立caseとし、docs/24に従い詳細spec、正解IR、基本/部分/全展開図、動作図、検査証跡を登録する。既存caseと類似する場合も指定された構成差を評価する。未確定の幅・FF・protocol・reset・物理条件は先に確定し、推測でPASSにしない。

| ID | 回路 | 必須内部構成・初期条件 | 動作図・負例 |
|---|---|---|---|
| MI01 | Banked SRAM | 8 bank、4 requester、address decode、bank arbiter、response mux | bank conflict、並列アクセス |
| MI02 | ECC SRAM RMW | 64+8bit、syndrome、correct、byte merge、encode | partial write、訂正 |
| MI03 | Scatter gather DMA | descriptor fetch、address generator、read/write queues | chain、stall、error |
| MI04 | 2D DMA | stride、line counter、burst split、FIFO | 行境界、非整列 |
| MI05 | AXI crossbar | 4 master×4 slave、ID routing、AW/W association | 競合、応答順序 |
| MI06 | AXI burst splitter | 4KB境界、address/length、response merge | 境界、error |
| MI07 | DDR scheduler | bank state、row hit、command queue、timing counters | row conflict、refresh |
| MI08 | HBM channel fabric | 8 channel、address interleave、request queues | 帯域偏り、競合 |
| MI09 | Cache coherence directory | 4 agent、directory RAM、snoop queues | read shared、invalidate |
| MI10 | TLB page walker | 4-level walk、PTE cache、miss queue | hit、fault、並列miss |
| MI11 | Memory scrubber | address scan、ECC、RMW arbiter | 訂正、通常アクセス競合 |
| MI12 | Scratchpad ping-pong | 2 bank、DMA/compute ownership | bank swap、stall |
