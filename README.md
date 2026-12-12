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
