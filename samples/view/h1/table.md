# h1 上位図の表示候補

再生成: `node scripts/view-compare.js h1 samples/view/h1`

| id | drawn_wires | circuit_nets | bundles | area | width | height | total_length | total_bends | crossings | hard_gate | ifb_violations | stretched | ms |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| A-detail-hand | 56 | 56 | 0 | 587797.5 | 452.5 | 1299 | 8946 | 0 | 0 | LEGAL | 0 | issue 33:1, arb 28:1, bank0 5.8:1, bank1 5.8:1, bank2 5.8:1, bank3 5.8:1 | 136 |
| A-detail-auto | 56 | 56 | 0 | 443555 | 332.5 | 1334 | 5586 | 0 | 0 | LEGAL | 0 | issue 33.6:1, arb 28.5:1, bank0 6.3:1, bank1 6.3:1, bank2 6.3:1, bank3 6.3:1 | 3696 |
| B-interface | 8 | 56 | 8 | 47479 | 300.5 | 158 | 670 | 0 | 0 | LEGAL | 0 | - | 1114 |
| C-functional | 24 | 56 | 24 | 192723 | 340.5 | 566 | 2490 | 0 | 0 | LEGAL | 0 | issue 13.9:1, arb 11.8:1 | 1392 |
| B-partial-bank0 | 20 | 56 | 6 | 156275 | 332.5 | 470 | 1995 | 0 | 0 | LEGAL | 0 | issue 11.5:1, arb 9.7:1, bank0 6.3:1 | 1299 |

`stretched` は VIEW-004（Port 数だけで 4:1 を超えて伸びた箱）。

## 未実装の候補

| 候補 | 内容 | 状態 |
|---|---|---|
| D | 4 Bank の 2×2 配置 | Bank Array の二次元配置候補の生成は未実装（P2）。手置きでは作らない |
| E | 選択 Bank の内部展開（部分階層）と Bundle の併用 | expanded.js の部分展開は Detail の配線で描く。Bundle との併用は未実装 |
| F | 物理近接を考慮した配置 | H1 に Floorplan データがないため NOT_CHECKED |
