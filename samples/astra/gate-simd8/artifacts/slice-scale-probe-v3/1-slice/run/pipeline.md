# FF段数検査

起点直後を0段とする。合流資源自体は含めない。UNKNOWN の段数は探索済み区間のみ。

## alu8 / latency_bit0 — MATCH

![合流点別の比較](quality/path-1.svg)

Launch → muxfinal0　core　Bit slice 0 candidate paths to final operation select　Synchronous reset inactive; operation controls sampled with data

基準 2段、最大段差 0

|合流端子|経路|FF列|段数|期待|差|判定|理由|
|---|---|---|---:|---:|---:|---|---|
|one|a_in0 → a_q0 → not_d0 → not_q0 → hi_q0|a_ff0 → not_ff0|2|2|0|MATCH||
|one|b_in0 → b_q0 → xor_d0 → xor_q0 → hi_q0|b_ff0 → xor_ff0|2|2|0|MATCH||
|one|a_in0 → a_q0 → xor_d0 → xor_q0 → hi_q0|a_ff0 → xor_ff0|2|2|0|MATCH||
|zero|b_in0 → b_q0 → or_d0 → or_q0 → lo_q0|b_ff0 → or_ff0|2|2|0|MATCH||
|zero|a_in0 → a_q0 → or_d0 → or_q0 → lo_q0|a_ff0 → or_ff0|2|2|0|MATCH||
|zero|b_in0 → b_q0 → and_d0 → and_q0 → lo_q0|b_ff0 → and_ff0|2|2|0|MATCH||
|zero|a_in0 → a_q0 → and_d0 → and_q0 → lo_q0|a_ff0 → and_ff0|2|2|0|MATCH||
