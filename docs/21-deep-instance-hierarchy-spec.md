# 深いインスタンス階層・大規模回路の必須評価
## 背景
提示画像 MAC tile / Two parallel lanes は8資源・7接続、曲がり0の基礎例。MAC内部は非展開であり、深い階層の能力を証明しない。単純例の追加を優先せず、以下を早期の設計・実装ゲートとする。
## IR
DH-001 MUST: Module定義と elaborated instance occurrence を分離。各occurrenceは安定ID、親ID、module定義ID、完全階層パス、generate index、解決済parameter、port bindingを保持。同一moduleの別instanceを混同しない。Net/Port/FF参照はoccurrenceで修飾する。
DH-002 MUST: parameter依存幅、generate、配列、slice/concat、signed属性、階層境界の接続を解決する。未解決は明示し、再帰的な不正階層を拒否。RTL elaboration結果を入力可能にする。
DH-003 MUST: 階層境界を横断する経路を追跡し、親子portの幅・方向・bit mappingを照合。制御線の非表示はIR削除ではない。FF段数はoccurrenceごとに集計し、固定/可変Latency、CDC、Feedbackを区別する。
## 表示
DH-004 MUST: 同じIRから概要、個別module、選択instanceの部分展開、全展開を生成。部分展開では親側の接続と兄弟instanceを維持し、境界portを対応付ける。階層パス、展開状態、非展開内部資源数を明示。動作overlayは各固定layoutに紐付ける。
DH-005 MUST: 実線階層と点線機能groupを区別。内部配線は可能な限り内部に収める。単なる入出力portは境界端子とし、独立資源箱にしない。演算記号、bit slice/concat、signed/unsigned、Latency要約を適切な詳細度で表示する。
DH-006 MUST: bottom-upで子の必要寸法とport候補を求め、top-downで親の接続・物理制約を反映し、境界port整列と局所再配置を反復。階層ごとに独立最適化して親側の曲がりを増やさない。固定制約、接続、規格記号を保持する。
DH-007 MUST: 全展開図はSVGで拡大可能にし、読めない縮小や自動的な階層折り畳みを合格手段としない。表示対象資源数、非表示理由、最大階層深さ、交差、曲がり、面積、時間、メモリを報告する。
## 早期必須fixture（初期目標、資源数は展開後）
- H1: 5階層以上、100資源以上のL2 cache subsystem。bank/tag/data、MSHR、refill/writeback、共有arbiter、異なるparameterの同一module、階層横断FF比較。
- H2: 6階層以上、300資源以上のAI accelerator subsystem。DMA、NoC、cluster、tile、lane、MAC、共有/局所SRAM、幅変換、feedback、複数動作。
- H3: 8階層以上、500資源以上のstress fixture。generate array、異なる幅、複数共有資源、深い境界接続、固定macro、複数clock domain。単なる同型反復だけで条件を満たさない。
各fixtureは先に仕様と正解elaborated IRを定義。深さはrootを0としたinstance edge数。資源数はleaf occurrence数とし、module枠・port・groupを加算しない。部分展開図はH1で50以上のleafを同時表示する初期目標。全展開も保存する。
DH-008 MUST: H1の正解IR、部分展開、全展開、接続検査を最小実装段階から実施し、単純fixtureだけでPhase完了にしない。H2/H3は配置配線段階の必須評価。数値は初期提案であり実測後に承認を得て調整する。
DH-009 MUST: 同一module別instance混同、parameter幅不一致、階層port欠落、bit mapping誤り、階層横断FF不足、無断折り畳みを負例として検出。未実施はNOT_CHECKED。元RTL/IRなしの画像だけで合格としない。
