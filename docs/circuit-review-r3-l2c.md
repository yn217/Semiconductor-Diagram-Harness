# 独立回路レビュー: l2c-v2-r3（2026-12-13）

対象: `examples/l2c-v2-r3`（circuit.json 全 7 モジュール、understanding.md、r3-changes.md）。基準: docs/36（CSC-001..009）、docs/circuit-review-r2-dma2-l2c.md の N-L1..N-L6。レビュー担当は r3 の作成者ではない。回路、examples、仕様、ハーネスは編集していない。ID は `Module:net`、インスタンスは `Module.inst`。

方法: circuit.json を直接読み、ネットの source/sinks とインスタンスの port/detail を確認した。r3-changes.md と understanding.md が引用する ID を全件、IR と照合した（欠落なし。`Refill2.merge` は旧名の言及のみ）。86 インスタンス、296 ネットは作成者の申告と一致した。シミュレーションは行っていない。トレースと到達性の議論は IR の静的読みによる。

## 1. 結論

**判定: r4 が必要（needs r4）。** N-L1..N-L6 と CSC-003/009 の修正は、指摘された形では IR 上で成立している。新たな deadlock は構成できなかった。一方、r2 からの既存欠陥で、r3 でも見落とされている major が 1 件ある（R3-1: secondary miss が 2 つ目の victim way を予約し、解除されない）。修正は局所的で、設計の作り直しは要らない。

## 2. r2 指摘の修正検証

| 指摘 | 判定 | IR 上の根拠 |
|---|---|---|
| N-L1（major） | 修正済み | `Bank2.ifs` の `ins` は `Bank2:bk_go` のみ。S0 要求は entry にならない。`Bank2.rbcmp` のポートは `rw`（`Bank2:bk_refwr`）と `ents`（`Bank2:bk_ents`）だけで、`q0` を持たない。`Bank2:bk_query` の sink は `array`, `ifs.q0`, `sscmp.q0`, `rcmp.q0`, `miss.chk` で、`rbcmp` にはつながらない。`Bank2:bk_blk` は `Refill2:rf_blk` のみ。S0 の要求は refill をブロックできない。 |
| N-L2（major） | 修正済み | `Refill2.m0`（`rf_data`+`rf_w0` -> `rf_l0`）、`Refill2.m1`（`rf_l0`+`rf_w0`+`rf_w1` -> `rf_upd`）。`Refill2.word` は `rf_l0`（sel=0）と `rf_upd`（sel=1）を取る。`rf_sel` は `rctl.sel`。 |
| N-L3（major） | 修正済み | `Arrays2.lru` の書き込み元は `Arrays2.lrua` の `wa`/`wd`/`we`（`ar_lwa`, `ar_lrw`, `ar_lwe`）のみ。`lrua` は `ar_lwr`（steer 経由の配列書き込み、`ar_wv`）と `ar_lqo`（`lq`）の 2 入力で、配列書き込みが勝つ。`tp`（`ar_lqp`）が `lq.pop`。`steer` から LRU 直結経路は消えた。 |
| N-L4（minor） | 修正済み（R3-2 の細部あり） | `Bank2.rage`: `bk_wreq`, `bk_rreq`, `bk_rfire` -> `bk_rstv` -> `adm.rstv`。 |
| N-L5（minor） | 修正済み（文書） | assumption 4 と `Bank2.rsq` の detail に 5 + 3 <= 8 を明記。下の 3.4 で値を再確認した。 |
| N-L6（minor） | 修正済み | `Mshr2.snd`（`ms_rqe0`, `ms_wt` -> `ms_rqe`）。`Mshr2.rq.wt` は 8 bit の entry ごとの待ちタグ。 |
| CSC-009 | 修正済み | `L2C2.rp_issue/rp_reply/rp_mrd/rp_mwr` の `en` は `t_ise/t_rpe/t_mre/t_mwe`（各アービタの `fire`）。`d` は `nptr`、`q` は `ptr` に戻る。無条件ロードなし。 |
| CSC-003（LRU, rage） | 修正済み | 上記 `lrua`。`rage` の detail に「clear wins」と明記。 |

## 3. Deadlock 解析（N-L1 の核心）

### 3.1 S0 で止まる原因と解除条件

S0 の要求 X が止まる原因は `Bank2.adm` の入力で尽きる（`mfree`/`mfull`, `wfree`/`wfull`, `infl`, `npend`, `sset`, `wcf`, `rfull`, `lqf`, `rcf`, `rstv`）。各原因について、解除に必要な事象が X 自身に依存しないかを調べた。

| 停止原因 | 解除の事象 | X への依存 | 判定 |
|---|---|---|---|
| `npend`（`bk_pq`） | refill の beat 0 が `ar_pclr` で pending を消す。refill の条件は `rf_fe`, `rf_blk`, `rf_wg`, `rf_rg`。`blk` は `rbcmp(refwr, ents)` で X を含まない。`wg`/`rg` は S1..S3 の store/hit の有無だけで決まり、最大 3 サイクルで落ちる。 | なし | OK |
| `wcf`（`bk_wcf`） | 同一ラインの fill が来て refill が走り、最後の beat で `ms_done` が waiter 数を消す。 | なし | OK |
| `sset` | S1..S3 の同一 set 要求が `bk_fin` で抜ける。S1..S3 より後ろは止まらない。 | なし | OK |
| `rcf` | refill の beat 0 が `fire` したサイクルだけ 1 サイクル待つ。`bk_rfire` は `adm` に依存しない（`install.fire` は `fe`/`blk`/`wg`/`rg` のみ）。ループなし。 | なし | OK |
| `mfree`/`mfull` | `ms_done`（refill 完了）。refill は fill を要する。fill は Read Q の読み出しが memory へ出ることを要する。 | なし | OK（下記 3.2） |
| `wfree`/`wfull` | `wb_fx`（ack）。 | なし | OK |
| `rfull`（rsq 5 以上） | top の `t_b*rsg` による pop。 | 外部（要求元の response queue） | OK（仮定、R3-5） |
| `lqf` | `lrua` が `wv`=0 のサイクルに `lq` を pop。 | なし（S1..S3 が drain すれば `wv`=0） | OK（下記 3.3） |
| `rstv` | refill の `fire` で `rage` が 0 になる。 | なし | OK |

どの解除条件も、X を `ifs` に入れる、または X の `adm` 通過を待つ、という経路を持たない。r2 の N-L1 の形の deadlock は消えている。

### 3.2 構成を試みた deadlock と結果

1. **npend と store hit の競合**: set s の両 way が pending、X が S0 で待つ。S3 の store hit が `sv` を立て続ける間は `wg`=0 で refill が負ける。しかし store hit は S1..S3 の既存要求に限られ、X は admitted でないため新規の store は入らない。3 サイクルで `sv` が落ちる。さらに `rage` が 8 で `rstv` を立てて止める。PASS。
2. **wcf と refill 待ち**: 3 つ目の要求 X が `wcf` で止まる。refill は X ではなく fill を待つ。fill は先に発行済みの read の応答であり、X に依存しない。PASS。
3. **refill が S1..S3 の同 set 要求に止められる**: `blk` は `ents`（admitted のみ）で決まり、最大 3 サイクルで抜ける。S3 の要求は MSHR/WB/rsq/lq の credit を admission で確保済み（`mfree`/`wfree` > `infl`、`rsq` 5 + 3、`lq` 3 + 3）なので、S1 以降で満杯を理由に止まる経路がない。PASS。
4. **rcmp の 1 サイクル待ち**: `bk_rcf` が立つのは `fire` と同じ set のサイクルだけ。`fire` は 1 つの fill につき 1 回。fq は最大 8 個なので、X の待ちは有限。`fire` -> `rcf` -> `adm` の経路は一方向で、`adm` -> `fire` の逆経路はない（`bk_go` の sink は `ifs.ins` のみ）。PASS。
5. **rcf と ents の競合（窓）**: X が t-1 に admitted なら `ifs` は t で X を持ち、`blk` が refill を止める。X が t で admitted になるサイクルに refill が `fire` するなら `rcf` が X を 1 サイクル止める。窓なし。SRAM の読み出し（S0 のアドレスで毎サイクル）と refill の書き込みが同じ set で同じサイクルに起きる事象は、この 2 つで排除されている。PASS。
6. **lq 満杯と admission**: `lq.full` は 3 件で立つ。admission は件数 2 以下で通り、S1..S3 の 3 件が積んでも 5 以下で深さ 6 に収まる。`lq` は `wv`=0 のときだけ pop される。`wv`=1 が続く場合（store が毎サイクル別 set に当たる）は、`lqf` が admission を止めて S1..S3 を drain し、`wv`=0 になって pop が進む。refill による `wv`=1 は fill の個数で有限。PASS（スループットは落ちる）。
7. **rage の相互作用**: `rage` が 8 で `rstv` を立てると admission が止まり、S1..S3 が 3 サイクルで抜けて refill が両アービタで勝つ。`rstv` と `lqf`/`rcf` は互いの解除条件ではない。ただし beat 1 の待ちが `rsq` の満杯（外部 pop 待ち）の場合、`rage` は beat 1 の間も数え続ける（R3-2）。admission が止まるだけで deadlock にはならない。PASS（細部は R3-2）。
8. **refill 飢餓（beat 1 側）**: beat 1 は `rg` を要し、`rg` は hit がなく `rsq` が満杯でないときに出る。hit は S1..S3 の既存要求のみ。3 サイクル後に `hv`=0。PASS。
9. **資源の循環**: Read Q の待ちタグ（`wt`）は WB の `fx` で解除。WB の `fx` は ack。ack は memory write の grant による。memory write は MSHR/Read Q/admission に依存しない。MSHR 解放は refill、refill は fill、fill は Read Q の送出（`snd` は待ちタグの entry を飛ばす）による。循環なし。fill と ack は別チャネルで、`mem_fill_rdy` は fq 満杯のときだけ落ちる。fq の深さは MSHR 数と同じ 8 で、refill は fq の外に依存しないため、このバックプレッシャは永続しない。PASS。

結論: 構成できた deadlock はない。ただし、R3-1 は pending bit の永続的な漏れを生み、set が 1 way 相当に縮退する（deadlock ではなく機能欠陥）。

### 3.3 LRU touch queue（N-L3 の追加確認）

- `lrua` は `wv`=1 で配列書き込みを選び、`wv`=0 かつ `lq` が空でなければ touch を pop する。`we` = `wv` or `tp`。`wv` と `tp` は排他。
- 古い touch が新しい refill の LRU 値を後から上書きしうる。LRU はヒントとして文書化済みで、正しさには影響しない（victim が最適でなくなるだけ）。許容。
- `lq` の深さ 6、`full` を 3 で立てる。push は 1 サイクルに最大 1（`bk_fin`）。件数 <= 2 での admission 後、最悪 5 件。溢れない。

### 3.4 Response Q（N-L5）の再確認

`rfull` は 5 件で立つ。hit の push は `rfull` に関係なく通り（hit 優先）、refill の push は `rfull`=0 のときだけ。最悪は 4 件の状態で refill が 1 回 push（5 件）、その後に S1..S3 の 3 件が push（8 件）。深さ 8 に収まる。push は `reply` の 1 出力で 1 サイクル 1 回。成立。

## 4. シナリオ追跡（understanding.md 2.1 の 11 件）

| # | シナリオ | 結果 | 備考 |
|---|---|---|---|
| 1 | Read hit | PASS | ID 列を IR で確認。`bk_fin` -> `ifs.fin` と `ar_lruv`。 |
| 2 | Read miss、MSHR 確保、memory read | PASS（R3-1 の注記） | primary の経路は成立。`lk_rsv` -> `bk_rsv` -> `ar_pset`。 |
| 3 | 2 waiter の program order refill | **FAIL（R3-1）** | データ順序（N-L2）は PASS。ただし waiter 1（secondary）が S3 で 2 つ目の victim way を予約する（下記）。 |
| 4 | Dirty eviction | PASS | `lk_evict` -> `bk_vvalid` -> `wbuf.push`、ack で `wb_fx`。 |
| 5 | WB 中の line への miss | PASS | `wb_hitn` -> `ms_wbw`、`wb_fx` -> `ms_wfr`。`snd` で空判定。 |
| 6 | MSHR 満杯の stall | PASS | `ms_full` -> `bk_mfull` -> `adm` -> `bk_stall` -> `t_b*full` -> `issue.busy*`。 |
| 7 | store hit と refill、飢餓の上限 | PASS | `rage` の経路は成立。細部は R3-2。 |
| 8 | アービタとポインタ（CSC-009） | PASS | 4 つのポインタとも `en`=`fire`。 |
| 9 | 同一 set の競合 | PASS | `sscmp`、`rbcmp`、`rcmp` の入力を確認。 |
| 10 | S0 stall の解除（N-L1） | PASS | 上記 3 章。 |
| 11 | LRU の 2 書き込み元 | PASS | 上記 3.3。 |

追加で自分が実行したシナリオ。

- **A. 2 waiter、store -> load（同一 word）**: `m0` が store 0 を適用して `rf_l0`、`m1` が store 1 なしで `rf_upd`（= `rf_l0`）。beat 1 の load は `rf_upd` から store 0 を見る。PASS。
- **B. 2 waiter、load -> store（同一 word）**: beat 0 は `rf_l0`（fill そのまま）。store 1 は `rf_upd` にのみ入る。load は store 1 を見ない。PASS（N-L2 の再現ケース）。
- **C. rcnt の変化**: `rcnt` は refill の発火前に S3 の merge で 1 から 2 になりうるが、その間 `blk` が refill を止めている。S3 の merge は `bk_fin` と同じサイクルに `wc` を更新する。refill が見る `rcnt` は常に確定値。PASS。
- **D. secondary miss の副作用（R3-1）**: set s に line L の primary miss（way 0 が pending）。L への 2 つ目の要求 X が admission を通る（`wcf` は件数 1 では立たない）。S3 で X は tag 不一致、`Lookup2.choose` は非 pending の way 1 を victim に選ぶ。`Lookup2.rsvg` は `lk_ms` で way 1 の pending を立て（`bk_rsv` -> `ar_pset`）、`vvalid` は way 1 が dirty なら WB に push する。MSHR は X を secondary として merge するだけで、`allocr` の `hit` は Lookup に戻らない。refill の `ar_pclr` は primary の way 0 だけを消す。way 1 の pending は永久に残る。**FAIL**。

## 5. CSC 表

| CSC | 判定 | 根拠 |
|---|---|---|
| 001 FIFO | PASS | `lq`（push `ar_lruv`、pop `ar_lqp`、full `ar_lqf`、empty `ar_lqe`）を追加。他は r2 と同じ。 |
| 002 Arbiter | PASS | `lrua` の敗者（touch）は `lq` に残る。`update`、`reply` は r2 と同じ。 |
| 003 複数書き込み元 | PASS（注記あり） | `lru` は `lrua` 1 つだけ。`rage` は counter 例外を detail に明記。`Mshr2.wc` は `new`/`inc`/`clr` の 3 書き込み口で同時更新の規則が書かれていない。直列化（`sset`/`blk`）により同時にならないが、detail に 1 行足すとよい（R3-4）。 |
| 004 状態ビットの set/clear | **FAIL** | `pnd` の set 経路（`ar_pset`）は secondary miss でも動くが、clear は primary の way しか消さない（R3-1）。 |
| 005 Stall が確保前の全段に届く | PASS | admission は S0 のみ。`lq`（`lqf`）、`rsq`、MSHR、WB の credit を確保前に見る。 |
| 006 選択と段 | PASS | `delay` が要求と pending を SRAM 遅延に揃える。`rcf` が S0 の読み出し窓を塞ぐ。 |
| 007 極性 | PASS（注記あり） | `lrua.te` と `rctl.fe` の極性が IR に書かれていない。ネットは `lq.empty`、`fq.empty` から来る。意味は empty=1 のはずだが、port 名は読み手に有効/空の区別を与えない（R3-3）。 |
| 008 文書と Net | PASS（注記あり） | 引用 ID は全件存在。understanding の「beat 0 が fire」は、`bk_rfire` を 4 か所（`update`, `reply`, `rage`, `rcmp`）が同じ意味で使うと読めるが、`reply` は beat 1 でも使う（R3-2）。 |
| 009 ポインタ enable | PASS | 4 つとも `en`=`fire`。無条件ロードなし。 |

## 6. 新規指摘

| ID | 種別 | 重大度 | 対象 | 内容 | 修正案 |
|---|---|---|---|---|---|
| R3-1 | CIRCUIT | major | `Lookup2.choose`（`ms`）, `Lookup2.rsvg`, `Lookup2:lk_rsv`, `Lookup2:lk_evict`, `Bank2:bk_rsv`, `Bank2:bk_vvalid`, `Arrays2:ar_pset`, `Arrays2:ar_pclr`, `Mshr2.cam`/`allocr` | secondary miss（line が MSHR 中の 2 つ目の要求）が primary と同じく victim way の pending を立て、dirty なら WB にも push する。primary の way 0 が pending のとき、secondary は非 pending の way 1 を選ぶ。refill の `pclr` は primary の way しか消さないので、way 1 の pending は永久に残る。結果: その set が 1 way に縮退する、無関係な line の不要な write-back が WB を消費する、secondary の miss record が持つ `way` が使われない。r2 でも同じ（r2 の L8 の PASS は経路の存在だけを見た）。CSC-004 に反する。deadlock には至らない: 両 way が pending なら `npend` が止め、primary の refill が 1 つ解除する。 | `allocr` の `hit`（merge）を `Mshr2` の出力として `Lookup2` に戻し、`rsvg.ms`、`vvalid`、`choose` の victim 選択を primary miss（merge=0）のときだけ有効にする。secondary は pending も WB も使わない。admission の WB credit は保守的なままで変更不要。 |
| R3-2 | CIRCUIT | minor | `Bank2.rage`, `Refill2.rctl`（`fire`）, `Bank2:bk_rfire`, `Bank2:bk_rreq` | (a) `rage` は `rreq`（beat 1 の要求）を `fire` なしの待ちとして数えるが、`fire` は beat 0 のみ。beat 1 の通過でクリアされず、次の refill の開始値が 1 以上になる（`rstv` が早く立つだけで無害）。(b) 4 bit カウンタに飽和の記述がない。beat 1 が `rsq` 満杯（外部 pop 待ち）で長く待つと 15 から 0 に回り、`rstv` が落ちる。(c) `bk_rfire` を `reply.fire` も使う。`fire` が beat 0 のみなのか各 beat なのかが IR で曖昧。 | `rage` の入力を `wreq` のみにする、または beat 1 の grant でクリアし、8 で飽和と明記する。`fire` の定義（beat 0）を `install` の detail に 1 文足す。 |
| R3-3 | CIRCUIT | minor | `Arrays2.lrua`（`te`）, `Refill2.rctl`（`fe`） | 入力の極性が port 名と detail から決まらない（ネットは empty）。 | detail に「te = touch queue empty (1 = nothing to pop)」「fe = fill queue empty」と書く。 |
| R3-4 | CIRCUIT | minor | `Mshr2.wc` | `new`, `inc`, `clr` の 3 書き込み元で、同時更新時の規則が未記載。直列化により到達不能（`inc` は refill 前の S3、`clr` は refill 後）。 | detail に到達不能の理由と優先（clr 勝ち）を書く。 |
| R3-5 | CIRCUIT | minor | assumptions | 解除条件のうち 1 つ（`rsq` の pop）は、要求元が response を要求の受理と無関係に消費することに依存する。IR の仮定に書かれていない。また、2 要求元が 1 bank の dispatch を共有するため、bank の stall は他要求元を巻き込む（head-of-line）。 | assumption に 1 行足す。 |
| R3-6 | DRAWING | minor | `generate --auto` | 作成者の報告どおり、配置で `no feasible placement`（`t_memwr` など）。回路の問題ではなく、86 インスタンスの bank が自動経路で解けない。 | 作図側で扱う。 |

注: R3-1 は r3 が導入したものではないが、r3 が検証対象とした経路（understanding 2.1 の 3）に含まれており、独立レビューの対象である。

## 7. 作成者の申告との差

- 「No independent review of r3 yet」は正しい。本書が最初の独立レビュー。
- 「CSC-001..009 の validator は存在しない」: 同意。本書の CSC 判定は手動トレースによる。
- 「Thresholds are the author's choice」: 3.3 と 3.4 で、5 + 3 <= 8 と 3 + 3 <= 6 が成立することを確認した。値の選択に誤りはない。

## 8. 判定

| revision | 判定 | 理由 |
|---|---|---|
| l2c-v2-r3 | **needs r4** | N-L1..N-L6、CSC-003/009 は修正を確認した。新規の deadlock は構成できなかった。R3-1（secondary miss が pending way を漏らす）が major で未修正。R3-2..R3-5 は minor で r4 と一緒に直せる。 |

r4 の最小変更: `Mshr2` から merge 信号を出し、`Lookup2` の `rsvg`、`vvalid`、victim 選択を primary miss に限る（R3-1）。あわせて R3-2..R3-4 の detail を直す。
