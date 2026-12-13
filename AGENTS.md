# Agent instructions

最初に README.md と docs/00-design-decisions.md を読み、関連仕様を確認する。最新ユーザー要求を優先する。Skillは skills/architecture-diagram/SKILL.md。

- 実在資源・階層・データ接続を保持し、フローチャート化しない。
- 標準図の制御線は非表示。四方向配置、点線機能Group、最小余白を優先。
- 仕様・実装・テスト・Goldenを整合させ、ルールIDで追跡する。
- 数値の仮定と測定を区別し、物理推定をSignoffと呼ばない。
- 既存成果を破壊せず、無断の論理変更を行わない。
- 検査未実装や失敗を隠さない。変更後はローカルテストと画像レビューを実施し、結果を記録。
- 実装言語・外部依存・大規模変更は根拠を記録し、未決定事項を勝手に確定しない。

詳細仕様 docs/06〜17 と要求追跡 docs/18 を参照する。全必須ルールの検査証跡を docs/14 に従って管理し、未検査の必須項目がある場合はPASS禁止。


## 要求原文・設計意図の必須参照
作図・仕様改訂・レビュー前に [要求原文](docs/user-requirements/original-discussions.md)、[設計意図](docs/user-requirements/design-intent.md)、[不採用事例](docs/user-requirements/rejected-approaches.md)、[作図ハンドブック](docs/drawing-handbook/README.md)、[要求トレーサビリティ](docs/traceability/requirements-matrix.md) を確認する。原文を短い規則で置き換えない。回路理解と機能分類を配置より先に行い、機械検査と画像レビューとユーザー承認を区別する。既存規範との矛盾は明示し、独断で緩和しない。変更ごとに要求IDと受入証拠を記録する。
