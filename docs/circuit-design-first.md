# 回路設計先行仕様（CDS-001〜008）
ユーザー要求: 「他のもまず回路の構成どういうものか更新して」。作図品質のために回路を簡略化しない。
以下の回路別文書は一般的な設計候補・調査チェックリストであり、既存RTL/IRの実装事実ではない。既存仕様を確認して採否・差異を記録する。外部資料未照合のため実装仕様として確定しない。
## 必須工程
- CDS-001 入力分類: 既存RTL/詳細仕様は抽出モード、概略要求は設計モード。既存接続を勝手に変更しない。
- CDS-002 全階層の既存仕様・IRを棚卸しし、仕様不足/IR不足/View省略/描画不良を分離。根拠ファイルとIDを記録。
- CDS-003 方式調査: 公開RTL、論文、規格等を確認し出典・適用範囲・代替方式を記録。箇条書きから直接IR生成しない。
- CDS-004 詳細設計: 機能分解、資源表、port/net、幅、状態遷移、制御、pipeline、並列性、buffer容量、性能、reset/CDC、例外。未確定条件は明示。
- CDS-005 動作検証: 正常、競合、満杯、stall、reset、異常、境界をcycle単位で追跡。必要なモデル・assertion・期待値を作る。
- CDS-006 独立設計レビュー: 要求→資源→接続→動作のtraceability、欠落・過剰・矛盾を確認。資源数だけで合格禁止。未確定の重大事項はBLOCKED。
- CDS-007 設計合格後にCircuit IRへ変換し、全階層照合。概要図と詳細図を区別し、隠した資源への展開先を記録。制御線は基本図で非表示でもIRには保持。
- CDS-008 M1に統合し、設計レビュー不合格は設計工程へ、画像不合格はARP再配置へ戻す。論理変更は承認条件を維持。実AIとfixtureを区別。
## 成果物
requirements.md, architecture.md, microarchitecture.md, resource-table.json, connectivity.json, operation-scenarios.md, assumptions.json, references.md, design-review.json, circuit.json, layout/画像。要求IDと資源ID/Net IDを対応付ける。
## 回路別チェックリスト
- [NoC Router](circuit-architecture/noc-router.md)
- [L2 Cache](circuit-architecture/l2-cache.md)
- [DMA Controller](circuit-architecture/dma.md)
- [AXI Interconnect](circuit-architecture/axi.md)
- [HBM Controller](circuit-architecture/hbm.md)
- [Vector MAC](circuit-architecture/vector-mac.md)
- [Transformer Accelerator](circuit-architecture/transformer.md)
- [OoO CPU Backend](circuit-architecture/ooo-cpu.md)
- [Async FIFO](circuit-architecture/async-fifo.md)
- [Softmax](circuit-architecture/softmax.md)
- [Layer Normalization](circuit-architecture/layernorm.md)
- [Clock/Reset Controller](circuit-architecture/clock-reset.md)
- [Multi-clock Subsystem](circuit-architecture/multi-clock.md)
- [AI SoC](circuit-architecture/ai-soc.md)
- [JPEG Encoder](circuit-architecture/jpeg.md)
## 優先順位
P0: L2/DMA/NoCの実態監査とM1設計工程。続いて全対象の構成詳細化を作図より先に実施。Claudeは工程・検査実装、Astra/Codexは回路仕様作成と独立評価。既存設計を簡略化して通さない。
