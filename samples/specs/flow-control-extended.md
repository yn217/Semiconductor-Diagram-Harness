# 追加サンプル: flow-control-extended

全件PLANNED。数値は評価用提案。各IDを独立caseとし、docs/24に従い詳細spec、正解IR、基本/部分/全展開図、動作図、検査証跡を登録する。既存caseと類似する場合も指定された構成差を評価する。未確定の幅・FF・protocol・reset・物理条件は先に確定し、推測でPASSにしない。

| ID | 回路 | 必須内部構成・初期条件 | 動作図・負例 |
|---|---|---|---|
| FC7 | 同期FIFO | 32bit×16、RAM、read/write pointer、occupancy、full/empty | 同時read/write、wrap、full |
| FC8 | FWFT FIFO | 64bit×8、prefetch FF、RAM、出力保持 | empty→valid、stall |
| FC9 | Fall-through FIFO | 32bit×4、bypass SEL、保持FF | 直通、退避、満杯 |
| FC10 | Shared FIFO | 4 queue、64 entry共有RAM、free list、head/tail | 割当、解放、競合 |
| FC11 | Packet rollback FIFO | 64bit×32、speculative/commit pointer | commit、abort、wrap |
| FC12 | Multiport FIFO | 2 write/2 read、bank RAM、arbiter | 同時アクセス、競合 |
| FC13 | Credit aggregation | 4 VC、credit返却集約、counter、return FIFO | 同時返却、枯渇 |
| FC14 | Credit CDC | 非同期link、Gray counterまたはasync return FIFO、reset契約 | 周波数差、wrap、再初期化 |
| FC15 | Fork/join | 3分岐、各branch elastic buffer、join | 片側stall、順序整合 |
| FC16 | Outstanding tracker | 16 entry、ID table、response match、free list | 順不同応答、満杯 |
| FC17 | Reorder buffer | 16 entry、completion bitmap、head pointer | 順不同完了、順序retire |
| FC18 | 2-phase handshake | toggle FF、2FF同期、保持register | 往復、reset |
| FC19 | 4-phase handshake | req/ack同期、data hold | assert/deassert、停止 |
| FC20 | On/off flow control | high/low watermark、stop/resume pipeline | hysteresis、in-flight |
| FC21 | Packet arbiter | 4 input FIFO、packet lock、round robin | packet途中stall、公平性 |
| FC22 | Multicast buffer | 4 destination、pending bitmap、shared data | 部分受信、遅い受信先 |
