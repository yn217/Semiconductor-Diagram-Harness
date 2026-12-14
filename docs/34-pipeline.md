# 縦断パイプライン（M1 の最小実装、2026-12-13）

docs/03 のパイプラインと docs/harness-delivery-plan.md の M1 を、1 つの入口で実行する最小実装（`harness/orchestrator.js`）。

```
node harness/cli.js pipeline SPEC.md OUT [--adapter fixture|ai] [--review REVIEW.json] [--max N]
```

## 流れ
INGEST（仕様 Markdown の front matter を読む）→ MODEL（adapter）→ IR の検査（`inspect`）→ 生成（既存の配置、配線、描画、規則検査。自動配置）→ REVIEW（機械検査と独立レビュー）→ FIX（adapter）→ … → 判定。

反復は最大 5 回、時間の上限は 15 分（既定値。docs/03 の初期案）。置き換えられた反復の図は `rejected/` に分ける。

## 判定
- **FAIL:** MUST の規則に FAIL がある、または IR が不正。
- **BLOCKED:** 次のいずれか。MUST の規則に未検査が残る、独立レビューがない・承認されていない、model adapter が未接続、上限に達した。
- **PASS:** 機械検査が通り、かつ独立レビューが最終の `preview.png` を承認した場合のみ。生成側の自己評価だけでは PASS にしない。

## 独立レビューのファイル（`--review`）
```json
{ "reviewer": "astra", "preview_sha256": "<最終 preview.png の sha256>", "verdict": "approve|changes", "findings": [{ "target": "ID", "issue": "...", "severity": "MUST|major|minor", "request": "..." }] }
```
`preview_sha256` が最終画像と一致しない場合は STALE とし、承認として扱わない。MUST、major、critical の指摘があれば CHANGES_REQUESTED とする。

## Adapter
- **fixture:** front matter の `fixture:` が指すディレクトリの `circuit.json` と `operations.json` を使う。manifest には `real_ai: false` と記録し、AI の結果とは区別する。モデルの修正はしない（FIX は停止）。
- **ai:** 実際の AI。接続は未実装で、常に BLOCKED になる（環境変数 `HARNESS_AI_COMMAND` で接続する前提）。

## 成果物
- `manifest.json`: 仕様と IR の sha256、adapter、engine の commit、上限、各工程の時間、各反復の結果、判定と理由
- `report.md`
- `final/`（最終の生成物）、`iter-N/`、`rejected/`

## 現在の結果（fixture adapter、f3fd978）
| 仕様 | 判定 | 理由 |
|---|---|---|
| `specs/dma2.md` | BLOCKED | MUST の FAIL は 0。ただし未検査の MUST 規則が 118 件あり、独立レビューもない |
| `specs/afifo.md` | FAIL | LAY-002（#21） |
| `--adapter ai` | BLOCKED | model が未接続 |

## 未実装
- 実 AI の adapter（仕様 → IR と出典の対応）
- AI による修正要求の適用（FIX）
- 独立レビューの自動依頼（Astra 側の手順は未定義）
- 未検査の MUST 規則（#4）
