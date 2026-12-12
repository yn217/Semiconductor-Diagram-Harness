# Semiconductor Diagram Harness

半導体設計者が実務で使える階層型マイクロアーキテクチャ図を、AIで生成・検査・改善する基盤。

**複雑な回路を簡単な回路に見せるのではなく、複雑な回路のまま理解しやすくする。**

フローチャートや製品紹介用の概略図ではなく、実在するハードウェア資源、データパス、階層、機能グループ、バス幅、帯域、レイテンシー、物理配置を扱う。制御線は標準表示から除外する。

## 文書
- [議論・要求の整理](docs/00-design-decisions.md)
- [作図仕様](docs/01-diagram-spec.md)
- [データ・性能・物理仕様](docs/02-data-physical-spec.md)
- [ハーネス実装仕様](docs/03-harness-spec.md)
- [品質評価・標準図集](docs/04-quality-benchmarks.md)
- [開発計画](docs/05-roadmap.md)
- [AI Skill](skills/architecture-diagram/SKILL.md)
- [エージェント指示](AGENTS.md)

## 状態
初期仕様策定段階。実装・検証済みの機能はまだない。数値閾値や技術選定は初期案であり、標準図による評価後に確定する。

## 詳細仕様（第2回レビュー追記）
- [06-compact-layout-spec](docs/06-compact-layout-spec.md)
- [07-datapath-flow-spec](docs/07-datapath-flow-spec.md)
- [08-hierarchy-grouping-spec](docs/08-hierarchy-grouping-spec.md)
- [09-physical-layout-spec](docs/09-physical-layout-spec.md)
- [10-symbol-library-spec](docs/10-symbol-library-spec.md)
- [11-routing-spec](docs/11-routing-spec.md)
- [12-operation-overlay-spec](docs/12-operation-overlay-spec.md)
- [13-golden-reference-spec](docs/13-golden-reference-spec.md)
- [14-rule-compliance-spec](docs/14-rule-compliance-spec.md)
- [15-external-references](docs/15-external-references.md)
- [16-data-schema-spec](docs/16-data-schema-spec.md)
- [17-implementation-test-spec](docs/17-implementation-test-spec.md)
- [18-requirements-traceability](docs/18-requirements-traceability.md)

- [19-gate-level-pipeline-spec](docs/19-gate-level-pipeline-spec.md)


- [20-complex-diagram-review](docs/20-complex-diagram-review.md) — 実画像レビュー・複雑回路受入仕様


- [21-deep-instance-hierarchy-spec](docs/21-deep-instance-hierarchy-spec.md) — 深い階層の早期必須評価


- [22-algorithm-benchmark-catalog](docs/22-algorithm-benchmark-catalog.md) — FIFO・Handshake・JPEG等の実用回路評価


- [23-flow-control-benchmark-spec](docs/23-flow-control-benchmark-spec.md) — FIFO・Credit・Backpressure重点評価


## 追加サンプル62件
- [FIFO/flow control 16件](samples/specs/flow-control-extended.md)
- [Memory/interconnect 12件](samples/specs/memory-interconnect.md)
- [Clock/power/CDC 10件](samples/specs/clock-power-cdc.md)
- [CPU/gate/DSP 14件](samples/specs/cpu-gate-dsp.md)
- [Peripheral/system 10件](samples/specs/peripheral-system.md)
全件PLANNED。docs/24に従い登録・独立レビューする。


- [25-structural-layout-quality](docs/25-structural-layout-quality.md) — MAC/L2画像レビューに基づく構造認識・配置改善（優先）
