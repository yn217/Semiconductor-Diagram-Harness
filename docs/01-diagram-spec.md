# 作図仕様 v0.1

MUSTは必須、SHOULDは推奨。閾値は初期プロファイル。

## 1. 表現対象
- ARCH-001 MUST: Module/Instance、SRAM、FIFO、Register、MUX、演算器、Comparator、Arbiter、Crossbar等の実在資源を描く。条件分岐の菱形や開始/終了記号を用いない。
- ARCH-002 MUST: 共有資源を動作ごとに複製しない。並列処理は実際の並列資源、反復はArrayやFeedbackで示す。
- ARCH-003 MUST: データ、アドレス等の設計判断に必要な情報を保持し、標準図はデータパス中心。Ready/Valid/Enable/Select/Clock/Reset等の制御線は非表示。必要なScheduler/FSM等の資源は残す。
- ARCH-004 MUST: データ接続の方向と処理順序を示す。順序番号は動作別Overlayで使用し、並列・分岐・反復を無理に直列化しない。
- ARCH-005 MUST: Pipeline FF、メモリ容量・Bank・Port、FIFO幅・深さを設計上必要な粒度で示す。未確定はTBD。
- ARCH-006 SHOULD: 一箱一主要機能。独立機能が4以上なら分割または階層化。ラベルは原則1〜2行。説明文を箱に詰めない。

## 2. 階層とグループ
- HIER-001 MUST: Chip→Subsystem→Module→Datapath→必要時Logic。各図は対象階層を明示し、親子Port対応を維持。
- HIER-002 MUST: 実際のModule境界は実線、同一階層の機能グループは点線。グループはRTL階層を変更しない。
- HIER-003 MUST: グループは同一親の資源を参照し、交差するグループは禁止。包含は許容。重複所属は意味情報として保持し、表示は別ビュー等で解決。
- HIER-004 SHOULD: グループ名は左上に小さく置き、巨大な見出し領域を作らない。Input Buffering、Address Generation、Operand Storage、Arithmetic、Accumulation、Memory Access等の意味で分類。
- HIER-005: Hard Macroは二重枠を候補とし、凡例を付ける。配色だけに意味を依存させない。

## 3. 配置・配線
- LAY-001 MUST: 左→右を強制せず四辺Portを利用。物理近接、高帯域、低Latency、Feedback、配線長を優先。
- LAY-002 MUST: 直交配線を基本とし、不要な曲げ・交差・迂回を減らす。接続分岐は明示的Junction、非接続交差は区別する。
- LAY-003 MUST: 文字・枠・無関係な配線・資源の意図しない重なりゼロ。Port以外から資源を貫通しない。
- LAY-004 SHOULD: 文字実測とPort数から最小枠を決定。任意の等サイズ化や過剰な余白を避ける。物理寸法指定やArray整列は例外。
- LAY-005 SHOULD: 12px文字の初期値として左右padding 3〜5px、上下2〜3px、グループ4〜6px、ブロック間12〜20px、平行配線間6px。必要な配線チャネルは確保し、文字縮小で解決しない。
- LAY-006 SHOULD: 角丸・影・グラデーションを避ける。基本線幅0.8〜1px。表示倍率に依存しない判定は基準SVG座標で行う。
- LAY-007 MUST: 固定座標、Macro形状、Port制約を尊重。制約衝突時は報告し、勝手に回路変更しない。
- LAY-008 SHOULD: 面積、配線長、曲げ、交差、混雑を多目的最適化。縦横比は対象回路に合わせる。

## 4. 色・線幅
初期候補: Datapath橙、Register緑、Memory紫、Interface桃、Control資源青、Clock/Reset黄、外部灰。淡い塗りと濃い文字・線、凡例、白黒でも識別可能な記号を使用。バス線幅候補: 1bit=1px、2〜8=1.7、9〜32=2.5、33〜64=3.5、65〜128=4.5、129以上=6。実際のビット幅をラベルに記載し、物理配線幅とは区別する。

## 5. 表示ビュー
基本図は階層型Datapath。Bandwidth、Latency、Physical、Clock/CDC、Operationを追加ビューとする。表示切替は座標・基本配線を変えない。別の物理配置案は別Layout IDとし、同一図の表示切替と区別する。

## 6. 動作説明
- OVL-001 MUST: 基本図を固定し、動作ごとに既存Net/Instance IDを参照する。
- OVL-002 MUST: 動作矢印を実配線からずらす。基本図を減光し動作矢印を最も目立たせる。初期値は基本図の塗り・枠・配線 opacity 0.30（許容0.20〜0.45）、動作矢印 0.82（許容0.65〜0.85）、動作番号・説明文字 1.0、offset 6〜12px、幅6〜10px。数値だけで合格とせず、背景・線色・文字色との合成結果で基本構造の判別と動作矢印の優位を確認する。動作対象外の経路を強調しない。衝突時は経路を調整する（2026-12 改訂: 旧値 opacity 0.35〜0.55 を廃止）。
- OVL-003 MUST: 基本図に動作矢印・吹き出しを混入させない。動作図の注釈は短く、番号と説明の対応を明示。
- OVL-004 MUST: Read/Write/Stall/Retry等の各動作で共有資源を同一位置に保つ。存在しない接続を作らない。
