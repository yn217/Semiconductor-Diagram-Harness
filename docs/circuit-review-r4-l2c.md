# 独立回路レビュー: l2c-v2-r4（2026-12-13）

対象: `examples/l2c-v2-r4`（circuit.json 全 7 モジュール、understanding.md、r4-changes.md）。基準: docs/36（CSC-001..009）、docs/circuit-review-r3-l2c.md（R3-1..R3-5）。レビュー担当は r4 の作成者ではない。回路、examples、仕様、ハーネスは編集していない。ID は `Module:net`、インスタンスは `Module.inst`。

方法: circuit.json を直接読み、ネットの source/sinks とインスタンスの port/detail を確認した。r3 と r4 の IR を機械的に差分し（インスタンス、ネット、ポート、detail）、変更が r4-changes.md の申告範囲に収まることを確認した（申告外のネット変更なし）。86 インスタンス、303 ネットは申告と一致。シミュレーションは行っていない。トレースと到達性の議論は IR の静的読みによる。

## 1. 結論

**判定: accept r4。** R3-1..R3-5 は IR 上で成立している。R3-1（major）は構造的に閉じ、primary が立てた pending bit だけを refill が消す経路になった。R3-4 の「clr と inc は同じ entry を指さない」という主張に反例は構成できなかった（4 章）。新たな deadlock は構成できなかった。新規指摘（7 章）はすべて minor で、IR の記述の曖昧さと表現上の問題であり、次の revision で detail に 1 行ずつ足せば足りる。r5 を必須とする欠陥はない。

## 2. R3 指摘の修正検証

| 指摘 | 判定 | IR 上の根拠 |
|---|---|---|
| R3-1（major） | 修正済み | `Mshr2:ms_merge`（source `allocr.merge`）の sink は `wc.inc` と境界ポート `sec`。`Bank2:bk_sec`（`miss.sec` -> `probe.sec`）-> `Lookup2:lk_sec` -> `choose.sec`, `lrupd.sec`。`choose.pm`（`Lookup2:lk_pm`）の sink は `rsvg.pm` のみ。`rsvg` は r3 の `ms` 入力から `pm` 入力に変わり、`Lookup2:lk_ms` の sink は `mrec.ms` のみ。`Lookup2:lk_evict`（`choose.evict`）-> `Bank2:bk_vvalid` -> `wbuf.push`。`lrupd.tchv` -> `Lookup2:lk_tchv` -> `Bank2:bk_tchv` -> `array.lruv` -> `Arrays2:ar_lruv` -> `lq.push`。`Bank2:bk_fin` の sink は `ifs.fin` のみ（r3 の `array.lruv` は外れた）。 |
| R3-2（minor） | 修正済み | 2.2 章。 |
| R3-3（minor） | 修正済み（文書） | `Arrays2.lrua` の detail に te/wv/tp/we の極性、`Refill2.rctl` の detail に fe/wg/rg/blk の極性。ネットは `Arrays2:ar_lqe`（`lq.empty`）、`Refill2:rf_fe`（`fq.empty`）で、detail の記述と一致。 |
| R3-4（minor） | 規則の記述は成立、機構ではない | `Mshr2.wc` の detail に 3 項の同時更新規則。4 章で反例を探して見つからなかった。ただし根拠のいくつかは IR のネットではなく detail の主張（R4-2, R4-4）。 |
| R3-5（minor） | 修正済み（文書） | assumptions 11 番、understanding 2.1 の 13 番。IR の機構ではなく環境への要求。解除条件の追跡（3 章）はこの要求に依存。 |

### 2.1 R3-1 の追跡（secondary miss）

シナリオ: set s、line L への primary A（way w を victim）、続いて L への B。

1. A（S3）: `Lookup2:lk_ms`=1 -> `lk_miss`/`lk_mv` -> `Bank2:bk_miss`/`bk_mv` -> `Mshr2:ms_alloc` -> `cam.hit`=0（`Mshr2:ms_hit`）-> `allocr.new`（`Mshr2:ms_new`）。`Mshr2:ms_merge`=0 なので `Bank2:bk_sec`=0 -> `Lookup2:lk_sec`=0 -> `choose.pm`=1 -> `rsvg` が `Lookup2:lk_rsv` -> `Bank2:bk_rsv` -> `Arrays2:ar_pset` -> `pnd.sset`（way w）。dirty なら `lk_evict` -> `bk_vvalid` -> `wbuf.push`。`lk_tchv`=1 -> `ar_lruv` -> `lq.push`（victim way の touch）。
2. A が `bk_fin` で S3 を抜けると `ifs` から消え、`sscmp` が B を通す。`Arrays2:ar_pnd` は way w のみ pending なので `adm.npend` は立たない（両 way pending のときだけ）。B は `wcf`（count 1 < 2）も通る。
3. B（S2）: way w は `cmp.pn` で pending のため一致しない。他 way は別 tag。`lk_ms`=1。
4. B（S3）: `lk_mv`=1 -> `ms_alloc` -> `cam.hit`=1 -> `allocr.merge`=1 -> `wc.inc`（count 2、`table` の secondary 書き込み）と `ms_merge` -> `bk_sec` -> `lk_sec`=1 -> `choose.pm`=0, `choose.evict`=0, `lrupd.tchv`=0。したがって `lk_rsv` は enable なし、`bk_vvalid`=0（WB の credit は消費されない）、`lq.push` なし。`ms_new`=0 なので `rq.push` もなし（追加の memory read なし）。
5. 後始末: A の fill が来て refill が `Arrays2:ar_pclr` -> `pnd.sclr` で way w を消す。set 経路（`rsvg` のみが書く）と clear 経路（`ar_pclr`）が 1 対 1 に対応する。**primary の pending bit を消すこと**を way の出所で確認した: set 側の way は `Lookup2:lk_way`（`choose.way` -> `rsvg.way` と `mrec.way`）で、`mrec.way` が miss record として MSHR `table` の primary 側に入る。clear 側は refill の write（`Refill2:rf_upd` -> `Bank2:bk_refwr` -> `update` -> `steer`）。write の way がどの waiter の miss record から取られるかは IR に明記されていない（R4-3）。primary（w0）から取る前提なら一致する。secondary の way は `table` の secondary 側に書かれるが無視される、と detail にある。

**組合せループ**: 信号の依存は `choose.ms`/`choose.way`（eq、tv、pn、lru のみに依存）-> `mrec` -> `mv` -> `miss.mv` -> `cam.hit` -> `allocr.merge` -> `sec` -> `choose.sec` -> `pm`/`evict`、`lrupd.tchv`。`ms` と `way` は `sec` に依存しないので、信号レベルではループなし。ただし IR 上は `Lookup2.choose` が `sec` 入力と `ms`/`way` 出力を同一インスタンスに持ち、`Bank2` でも `probe` -> `miss` -> `probe` の閉路がある。静的なループ検出器は誤検出する（R4-1）。

**副作用の取りこぼしの確認**: hit の要求は `mv`=0 なので `allocr.merge`=0、`sec`=0、`tchv`=1（hit の touch は残る）。primary miss の touch は victim way に対して残る。作成者の追加変更（secondary は LRU touch を積まない）は妥当。secondary の `way` は無視される値で、それを touch すると無関係な way の LRU を乱す。積まない方が正しい。LRU はヒントなので、`lq` の credit が減るだけで悪影響はない。

### 2.2 R3-2: rage の飽和とクリア、f0/beat の分離

| 項目 | IR | 判定 |
|---|---|---|
| `f0` の sink | `Refill2:rf_f0` -> `Bank2:bk_rfire` -> `update.f0`, `rcmp.f0` | OK。array 書き込み commit（`cv`=sv or f0）と S0 の遅延検査は beat 0 のみ。 |
| `beat` の sink | `Refill2:rf_beat` -> `Bank2:bk_rbeat` -> `reply.beat`, `rage.beat` | OK。Fill FF の受理と age クリアは毎 beat。 |
| `f0` と beat 0 の一致 | `rctl` detail: beat 0 は fe=0, blk=0, wg=1, rg=1 の同時成立で発火し、`f0` は `beat` を含意 | OK。array 書き込みと beat 0 の応答は同じサイクル。片方だけ先に進むことはない。 |
| 飽和 | `rage` detail: 4 bit、8 で保持し wrap しない、`rstv` = count >= 8 | 記述上 OK（IR のポートは `wreq`, `rreq`, `beat`, `rstv` のみ。飽和は detail の主張）。 |
| クリア優先 | detail に「clear wins over increment」 | OK（CSC-003 の counter 例外として明記）。 |
| beat 1 | `rreq` は各 beat の応答待ちで立ち、`beat` でクリア。beat 1 の待ちも数えられ、自身の `beat` でクリアされる | OK。r3 の (a)(b)(c) は解消。 |
| `rcmp` の入力 | r3 の `fire` が `f0` に変わった（`Bank2.rcmp` のポート差分） | OK。beat 1 は array を書かないので S0 の読み出しと衝突しない。 |

`Refill2:rf_fire` と `Refill2/fire` ポートは削除され、`rf_f0`、`rf_beat` に置き換わった。dangling なし。残る曖昧さ: `wreq`/`rreq` が `blk`=1 の間も立つかどうか（R4-2）。

## 3. Deadlock の再確認（r4 の変更後）

r3 の 3.1 の表の各行（`npend`, `wcf`, `sset`, `rcf`, `mfree`, `wfree`, `rfull`, `lqf`, `rstv`）を r4 で再確認した。解除条件が X 自身に依存する経路は生じていない。r4 で変わった点のみ記す。

1. **secondary miss は pending を増やさない。** r3 の「1 line に 2 本の pending が立つ」縮退が消え、`npend` が立つのは「異なる 2 line が in flight」のときだけになった。deadlock 条件は緩む方向。
2. **`sec` は `adm` に入らない。** `Bank2.adm` のポートは r3 と同じ。`sec` -> `bk_stall` の経路はないので、admission とのループは生じない。
3. **`bk_rfire` が `f0` になった。** `rcmp` -> `adm.rcf` は `f0` のみに依存し、`f0` は `fe`, `blk`, `wg`, `rg` で決まる。`adm` に依存しない。`blk` の入力は `rbcmp(refwr, ents)` で S0 を含まない。N-L1 の構造は保たれている。
4. **`lq` の push が減った**（secondary は積まない）。`lqf` の閾値 3 + 3 <= 6 は余裕が増える方向。
5. **WB の push が減った**（secondary は積まない）。`wfree` > `infl` の admission は保守的なまま。
6. 構成を試みた反例:
   - 両 way が異なる line L（way 0）と M（way 1）で pending のとき、L への 2 つ目の要求 B は `npend` で S0 に止まる。B は merge できる要求だが止まる。解除は L または M の refill であり、B に依存しない。fill は先に発行された read の応答。deadlock なし（性能のみ、R4-5）。
   - `rstv` が立った状態で beat 1 が `rfull`（外部の pop 待ち）で待つ。admission が止まり続けるが、requester が応答を drain する前提（R3-5）で解除される。前提を外すと止まる。これは文書化済みの環境要求。
   - 同 set の要求が連続して `ents` を占める場合の refill 飢餓: 要求が `ifs` から消えたサイクルには `ents` が空になる。そのサイクルに `wg`/`rg` が取れなければ待つが、`rage` が数え、8 で `rstv` が admission を止める。`wreq` が `blk` 待ちの間も立つなら成立する（R4-2）。
7. 資源の循環（Read Q の wait tag、WB の ack、MSHR、fq）は r3 の 3.2 の 9 と同じで、r4 で変更なし。

構成できた deadlock はない。

## 4. R3-4: `Mshr2.wc` の clr と inc が同じ entry を指さないという主張

作成者の主張: (1) new と inc は排他、(2) clr と new は同じ entry を指さない、(3) clr と inc は同じ entry を指さない（merge は refill beat 0 より前、done は最後の beat）。反例を探した。

**(1)** `ms_new`（`allocr.new`）と `ms_merge`（`allocr.merge`）は同じ `allocr` の出力で、`new` は mv かつ `hit`=0、`merge` は mv かつ `hit`=1（detail）。排他は構造から出る。S3 は 1 サイクルに 1 要求。

**(3) の反例探索。** inc が entry E に当たるには、S3 の要求 B が E の line L に CAM hit する必要がある。clr が E に当たるのは `Mshr2:ms_done`（`Bank2:bk_done` = `rctl.last`）のサイクル。同一サイクルに起きる必要がある。

| 試行 | 構成 | 結果 |
|---|---|---|
| a. 単一 waiter（count=1）で done が beat 0 | done は beat 0 の f0 と同じサイクル t。B が S3 で merge するには B が `ents` に含まれる。`rbcmp(refwr, ents)` は同 set の entry があれば `blk`=1 にして f0 を止める。B は L と同 set（同じ line）なので f0 は t に発火できない | 成立しない |
| b. B が S0 にいて f0 と同サイクル | `rcf` が B を 1 サイクル止める。B は t に admit されず、S3 に届かない | 成立しない |
| c. B が t-1 に admit され S1 にいる | `ifs.ins` で次サイクルから `ents` に入る。t の `ents` に B がいるので `blk`=1 | 成立しない |
| d. 2 waiter（count=2）で done が beat 1 | beat 1 は `blk` を見ない（detail: blk は beat 0 の条件）。ただし count=2 の entry への要求は `wfc`（qhit かつ qfull）で S0 から admit されない。count が 1 から 2 に上がるのは B の merge 自身で、その後 f0 まで B 以外の同 line 要求は S0 で止まる | 成立しない |
| e. count=1 で f0 を待つ間に B と C が連続して merge | C が S0 を通る時点で count=2 かつ qhit なので止まる（B が S3 にいる間は `sscmp` でも止まる） | 成立しない |
| f. done の後に同 entry へ merge | done 後は line は array にあり hit。entry は解放済みで CAM は不一致 | 成立しない |
| g. 別 line の要求が同 entry を指す | CAM は line 全体（tag + set）の一致。別 line が同 entry に hit することはない | 成立しない |

**結論**: 反例は構成できなかった。主張は成立する。ただし成立には次の 3 つの前提が要る。

- (P1) `ifs.ents` は S3 にいる要求を、その S3 のサイクル中は保持する（`fin` による除去は次サイクルに効く）。`Bank2.ifs` の detail は「remove on S3 finish (fin)」とあるだけで、サイクルの前後を書いていない。`cnt`（S1..S3 の件数）を admission の `infl` に使っている点から、S3 を含むという読みは整合する。
- (P2) `rctl.last`（done）は beat が受理されたサイクルのみ立つ strobe である。`last` が受理前（`rreq` 待ちの間）に立つなら、単一 waiter では f0 より前に done が出て、試行 a の前提が崩れる。detail は「last and fq pop at the last beat」とだけ書く。
- (P3) `allocr` は、同サイクルに解放される slot を new で割り当てない。detail は「from the next cycle」と書くが、free list の更新タイミングは IR からは読めない。admission の `mfree` > `infl` は slot の存在を保証するが、どの slot かは保証しない。

なお、clr と inc が**異なる** entry を同一サイクルに指す場合（refill の最後の beat と、別 set の要求の merge）は普通に起きる。`wc` は 3 つの書き込み口を別アドレスに同時に使える構造でなければならない。IR のタイプは `memory`、書き込みポートは 3 つあるが、この同時性は書かれていない（R4-4）。

## 5. シナリオ追跡

understanding.md 2.1 の 13 件を IR 上でたどった。

| # | シナリオ | 結果 | 備考 |
|---|---|---|---|
| 1 | Read hit | PASS | `bk_fin` -> `ifs.fin` と、`lk_tchv` -> `bk_tchv` -> `ar_lruv`（touch）が分離されていることを確認。 |
| 2 | Read miss, primary | PASS | `lk_pm` -> `rsvg` -> `lk_rsv` -> `bk_rsv` -> `ar_pset`。`ms_new` -> `rq.push`、`ms_cmd` -> `ms_read`。 |
| 3 | 2 waiter の順序 | PASS | `m0`/`m1`/`word` は r3 から変更なし（差分なし）。waiter 1 は secondary として merge されるのみで、way は予約されない。 |
| 4 | Dirty eviction | PASS | `lk_evict` は primary のみ。 |
| 5 | WB 中の line への miss | PASS（R4-3） | `ms_wbw` -> `rq.wset`。「secondary は wait tag を立てない」は `new` との AND のネットがなく、detail の主張のみ。 |
| 6 | MSHR 満杯 | PASS | r3 から変更なし。 |
| 7 | store hit と refill の競合、飢餓の上限 | PASS（R4-2 の注記） | 2.2 章。 |
| 8 | アービタ pointer | PASS | 変更なし。 |
| 9 | 同 set の競合 | PASS | `rcmp` は `f0` のみ。 |
| 10 | S0 stall の解除 | PASS | 3 章。 |
| 11 | LRU の 2 書き込み元 | PASS | `lrua` は変更なし。 |
| 12 | Secondary miss | PASS | 2.1 章。 |
| 13 | requester 契約 | PASS（環境への要求） | 機構ではない。 |

## 6. CSC 表

| CSC | 判定 | 根拠 |
|---|---|---|
| 001 FIFO | PASS | `lq` に push（`ar_lruv`）、pop（`ar_lqp`）、full（`ar_lqf`）、empty（`ar_lqe`）。`lq.push` の駆動が `tchv` に変わっただけ。 |
| 002 Arbiter | PASS | 変更なし。 |
| 003 複数書き込み元 | PASS（注記あり） | `wc` の 3 項の規則を確認（4 章）。`rage` は counter 例外。`update`/`reply` の入力が `f0`/`beat` に変わった以外は同じ。同一 entry の排他は成立。異 entry の同時書き込みの記述がない（R4-4）。 |
| 004 状態ビットの set/clear | PASS | `pnd`: set は `ar_pset`（primary のみ）、clear は `ar_pclr`。1 対 1。wait tag: set は `ms_wbw`（new のみ、主張）、clear は `ms_wfr`。waiter count: new/inc/clr。 |
| 005 Stall の到達 | PASS | admission は S0 のみ。`sec` は stall に関与しない。 |
| 006 選択と段 | PASS | `sec` は S3 の miss record と同じ段（`mrec`, `rsvg`, `lrupd` が S3 の要求を使う）。`sec` を生む CAM も S3 の alloc ポート。 |
| 007 極性 | PASS | `lrua.te`、`rctl.fe`、`wg`/`rg`/`blk`、`sec`/`pm`/`tchv` の極性を detail と understanding に明記。ネットの source（`lq.empty` 等）と一致。 |
| 008 文書と Net | PASS（注記あり） | understanding.md が引用する ID を抜き取りで照合（欠落なし）。detail の主張でネットの裏付けがないもの: `rq.wset` と `new` の gating、`rage` の飽和（R4-2, R4-3）。 |
| 009 ポインタ enable | PASS | 変更なし。 |

## 7. 新規指摘

| ID | 種別 | 重大度 | 対象 | 内容 | 修正案 |
|---|---|---|---|---|---|
| R4-1 | CIRCUIT | minor | `Lookup2.choose`, `Bank2.probe`/`Bank2.miss` | `choose` が `sec` 入力と `ms`/`way` 出力を同一インスタンスに持つ。信号の依存にループはない（detail が明記）が、インスタンスグラフには `choose` -> `mrec` -> `mv` -> `miss` -> `sec` -> `choose`、`Bank2` では `probe` -> `miss` -> `probe` の閉路ができる。静的なループ検出で誤検出し、閉路を持つ図の配置・経路にも影響する。 | `choose` を「way 選択（ms, way, hit）」と「pm/evict ゲート（sec 入力）」の 2 インスタンスに分け、依存を構造に反映する。 |
| R4-2 | CIRCUIT | minor | `Refill2.rctl`, `Bank2.rage` | (a) `last`/`pop` が beat 受理のサイクルのみ立つ strobe であると書かれていない（4 章 P2）。(b) `wreq`/`rreq` が `blk`=1 の間も立つかが書かれていない。立たなければ、同 set の要求に `blk` で止められる間は `rage` が数えず、`rstv` の飢餓上限が働かない可能性がある。 | `rctl` の detail に「last/pop は beat 受理と同じサイクル」「wreq は fe=0 の間 blk に関わらず立つ」を 1 行ずつ足す。 |
| R4-3 | CIRCUIT | minor | `Mshr2.rq`（`ms_wbw`）, `Refill2.m1`（write の way） | (a) 「secondary は wait tag を立てない」は detail の主張で、`ms_wbw` と `ms_new` の AND がネットにない。`rq` が `wset` を push なしに解釈すると、secondary の WB hit で誤った entry に tag を立てる。(b) refill の write の way が primary（w0）の miss record から取られることが書かれていない（2.1 章 5）。secondary の way は無視される値なので、w1 から取ると誤った way を書き、pending bit が消えない。 | (a) `rq.wset` の detail に「push と同サイクルの要求にのみ効く」を主語にした記述か、AND の独立ゲートを追加する。(b) `m1` の detail に「way は w0 から」と明記する。 |
| R4-4 | CIRCUIT | minor | `Mshr2.wc`, `Mshr2.allocr` | 同一 entry の規則は書かれているが、異なる entry への同時書き込み（clr、inc、new が別 entry）が可能であることが書かれていない。`wc` は 3 write port 相当が要る。同サイクルに解放される slot が new に割り当てられないこと（4 章 P3）も IR から読めない。 | `wc` の detail に「3 書き込み口は別 entry に同時に書ける」、`allocr` の detail に「解放は次サイクルから割り当て可能」を足す。 |
| R4-5 | CIRCUIT | minor（性能） | `Bank2.adm`（`npend`） | 両 way が異なる 2 line で pending のとき、merge だけで済む secondary 候補（way を要しない）も `npend` で S0 に止まる。deadlock ではない（3 章）。r3 の設計を踏襲した保守的な選択。 | 必要なら `npend` を「qhit=0（primary になる要求）のときのみ」に限る。r4 では不要。 |
| R4-6 | DRAWING | minor | `generate --auto` | 作成者の報告どおり layout が `no feasible placement`。R3-6 の継続。回路の問題ではない。 | 作図側。 |

## 8. 作成者の申告との差

- 「No independent review of r4 yet」は正しい。本書が最初の独立レビュー。
- 「validator が存在しない」: 同意。CSC 判定は手動トレースと IR 差分による。
- 「R3-4 は規則を述べただけで機構ではない」: 同意。4 章で反例を探して見つからなかったが、P1..P3 の前提が IR の detail に依存する。
- 303 ネット、86 インスタンス、`sec`/`f0`/`beat`/`tchv`/`pm` の追加は IR と一致。申告外の変更はない。

## 9. Benchmark scope（このモデルが何でないか）

- **検証済み RTL ではない。** 静的な IR と散文の detail からなる回路記述であり、HDL、シミュレーション、形式検証の対象になっていない。本書の判定も静的な読みと手動トレースによる。
- **メモリ側の READY を持たない。** memory は granted な `mem_rd`/`mem_wr` をすべて受け付ける前提。fill の速度は fq の深さ（= MSHR 数）で上限が決まる。
- **エラー応答、coherence、byte 単位の部分 store（miss 時の 16 lane merge を超えるもの）、reset、clock domain を持たない。**
- **サイクル数、性能、スループットを主張しない。** stage 名 S0..S4 は作者の選択。
- **閾値は作者の選択。** response queue 5（深さ 8）、LRU touch queue 3（深さ 6）、refill age 8、MSHR 8 entry（waiter 2）、WB 4 entry は導出された値ではなく、credit の式（5 + 3 <= 8 等）を満たすことだけが確認されている。
- **同時更新規則や gating の一部は detail の主張であり、ネットで裏付けられていない**（4 章 P1..P3、R4-2..R4-4）。
- 複雑回路ベンチマークとしての位置づけ: 「接続が閉じ、主要シナリオを net ID 列で追跡でき、独立レビューを経た回路記述」であって、実装の正しさの証明ではない。
