# FC2・FC3 伝搬遅延と容量　評価記録

評価対象 [cd83824](https://github.com/yn217/Semiconductor-Diagram-Harness/commit/cd8382430eb140a3d5d21c5ac444c3b79404ab9a)。2026-12-13、Windows、Node 24.18.0、Arial、自動配置。各ディレクトリは CLI の抜粋。diagram.svg と preview.png は base.svg と base.png に変更。元のファイル名とSHA-256は manifest.json にある。手動配置はない。

|ケース|最初の100サイクルの理想送信|停止条件ありの送信|最大占有|負例|
|---|---:|---:|---:|---|
|[FC2-8](../results/FC2-8/review.md)|80語、25.6 GB/s|64語、20.48 GB/s|8|c8の過剰発行で負残量|
|[FC2-16](../results/FC2-16/review.md)|100語、32 GB/s|86語、27.52 GB/s|16|c10の二重返却、c5の片側リセットで保存則違反|
|[FC3](../results/FC3/review.md)|上限8 GB/s|82語、6.56 GB/s|16|閾値11でc19に17語目|

## サイクル表の読み方

c は0始まり。send、rx、consume は順に送出、受信FIFO到着、消費の通し番号。空欄は動作なし。tx_head は更新直後に保持する次語、occupied は受信保持数、flying は送信済み未到着数。signal は送信側に届いた返却または停止、return_stages は左から送信側に近い段の順。available は残クレジット。最初の100サイクルで測定し、最後に保持中の語は受理されるまで維持してから排出する。全160サイクルで順序、排出、送信停止時の安定性、容量とクレジット保存を確認した。送信FIFOの内部ポインタやRTLをシミュレートしたものではない。

## 再現

[p1 の手順](p1-cd83824/README.md) で cd83824 のスナップショットを準備する。入力と表は既に保存してある。再作成する場合のみリポジトリ直下で `node samples/astra/links.mjs` を実行する。再生成先は空のディレクトリを使う。

```powershell
$root=(Get-Location).Path
Push-Location runs/check-cd83824
foreach($id in 'FC2-8','FC2-16','FC3'){
  node harness/cli.js generate "$root/samples/results/$id" "runs/$id" --auto
  Write-Output "$id exit=$LASTEXITCODE"
}
Pop-Location
```

## Claudeへの引継ぎ

重大 C01。制御専用ビューがなく、返却パスの方向・段数・送信再開の原因を図で検証できない。標準図の制御線非表示は維持する。別表示で同じ資源座標のまま制御を識別できる線種で出し、返却を受けるサイクルと新規送出の関係を明記する。FC2-8では c8、9 に新規発行なし、c10に返却と発行が同時。FC3では c16〜33 に送出なし、c34に再開。これに反する動作図を拒否すること。停止を表すために架空のデータ転送を追加しない。

評価状態は CHANGES_REQUIRED。3図とも終了2。FC-001〜008 は全て NOT_CHECKED であり、参照計算が通っても図の機能的な合格には使わない。次回は C01 の修正後に制御ビューを再評価し、FC1 のメイン・スキッド退避とFC4の独立クロック境界を評価する。
