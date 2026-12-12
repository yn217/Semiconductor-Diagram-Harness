# 追加サンプル: cpu-gate-dsp

全件PLANNED。数値は評価用提案。各IDを独立caseとし、docs/24に従い詳細spec、正解IR、基本/部分/全展開図、動作図、検査証跡を登録する。既存caseと類似する場合も指定された構成差を評価する。未確定の幅・FF・protocol・reset・物理条件は先に確定し、推測でPASSにしない。

| ID | 回路 | 必須内部構成・初期条件 | 動作図・負例 |
|---|---|---|---|
| CG01 | Bypass network | 4 producer、3 consumer、tag compare、priority SEL | forward、hazard |
| CG02 | Issue queue | 16 entry、wakeup compare、select arbiter | 同時wakeup、競合 |
| CG03 | Register renaming | map table、free list、checkpoint | rename、rollback |
| CG04 | Store forwarding | 8 entry、address/byte compare、merge | 部分一致、stall |
| CG05 | Branch predictor | BTB、BHT、RAS、update path | hit、mispredict |
| CG06 | Barrel shifter | 32bit、5段SEL、符号拡張 | shift/rotate、境界 |
| CG07 | Leading zero counter | 32bit、階層OR、priority encode | zero、各位置 |
| CG08 | Prefix adder | 32bit、generate/propagate、prefix tree | carry、overflow |
| CG09 | Pipeline alignment | 3経路、2/3/4FF、補償FF、SEL | 段数一致/不一致負例 |
| CG10 | Fixed point divider | restoring、shift/subtract、feedback | zero divisor、反復 |
| CG11 | Polyphase FIR | 4 phase、係数RAM、delay line、MAC | phase切替、stall |
| CG12 | Streaming convolution | 3×3、line buffer、window、9 MAC | 境界、連続画素 |
| CG13 | Max pooling | 2×2、比較木、line buffer | 境界、stride |
| CG14 | Attention tile | QK MAC、online softmax、V accumulation、SRAM | tile更新、mask、stall |
