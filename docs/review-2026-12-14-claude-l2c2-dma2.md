# Claude作図レビュー 2026-12-14
対象: ユーザー提示8画像（L2C2 5枚、DMA2 Chan control 2案、ROB 1枚）。画像のみのレビュー。生成commit、手動/自動、IR、RTLとの一致は未確認。正式承認ではない。QFR-007〜010に従う。
## 総評
以前の孤立資源・縦積み図より、機能別分割、反復整列、直交配線、制御の可視化が良い。特にL2C2 front/memoryとROBは目標図候補。全図を同一品質と扱わない。L2C2 overviewとDMA controlは再構成が必要。
## 画像別所見・受入条件
1. L2C2 overview: 4 Bankの反復行と6 interfaceの色分けは良い。しかしBankが6個の箱に分断され、内部回路のように見える。Bank境界とinterface proxyを明示し、同一instanceの投影であることを示す。4本の独立Netを示すbundleの分岐・矢印・indexが上下端で密集。端子順序、分岐間隔、ラベル位置を再設計。凡例が回路領域を占有。上位図は構造優先、詳細handshakeは別sheet。外部I/Oの下向き/上向き配置は概要図の左→右原則との整合を検討。
2. Front: 4 BankとDispatch/Responseの直線整列は採用候補。RR pointerの局所帰還も良い。req payloadとaccept/pushの契約、req valid/empty極性、dispatchのbank write成立条件を原資料で確認。RR pointer 4bitが符号化かone-hotか確認（誤りと断定しない）。長文ルールは短い注記＋詳細仕様参照へ。
3. Memory: 4 panelの反復は良い。Fill/Ackだけ右→左で他panelと逆。入力左・出力右の案を比較し、同一Bank位置維持を優先する場合は理由を記録。ID bit未定義の注記は保持し仕様gapとして管理。mem_rd/wr READY未モデル化を実装済みと扱わない。demuxのSEL/valid/ready機能を端子と詳細図で明示。
4. Bank data: 主要資源と制御の関係が以前より見える。一方Lookup/Refillの巨大箱、左側hazardの縦幹線、長い帰還、外部portの散在、凡例の占有が課題。hit/miss/refill/writebackの機能領域を整理し、主データ左→右、帰還専用corridorを比較。Request FF→Arrays→Lookupのstage境界、MSHR/WB/Refillの内部状態は詳細図で根拠付き展開。1279/547/416/552/560等の幅・field pack、外部portの方向、stall/go sheet間対応をIR/仕様で照合。画像だけで誤幅と断定しない。
5. Admission: 資源状態→Admission→stall/goの構成は明快。C/H/R分類は有用だが箱内文字だけで論理条件が読めない。比較器、AND/OR、極性、in-flight countとの関係、refill ageの閾値/更新条件を詳細図または式で明示。仕様にない式は捏造しない。stall分岐とsheet4のhold/full対応を検査。
6. DMA Chan control A（色付き・個別配置）: 色で経路識別が改善、局所arbitration配置もBより追いやすい。ただし境界に直接終端する信号、MUXの向き/SEL端子、AW/W制御線の右側集中、ret/issue/holdの帰還を整理。データsheetとの位置変更が明記されているため同一基本図overlayには使えない。別Viewとして安定IDとsheet参照を必須化。
7. DMA Chan control B（灰色・共通配置）: 同じ位置の利点はあるが、長い破線、交差、孤立r split/fork、低コントラスト、端子名不足で読解困難。Aを視認性候補、Bを座標固定候補として別評価。共通配置は目的ではなく制約。基本図overlayは固定、独立control viewは再配置可。省略信号は対応sheet/portを明示し、実接続と注釈を区別。
8. ROB: rdec→rob→pack→skidの直線データパスと下側in-order releaseは良い。robの128bit記憶と131bit entry/beat、129bit pack、beat index/last/errの格納・生成根拠を確認。validのclr/clv、drain popとclearのタイミング、skid push/read enable、xfer accept/stall、rdone 5bitの意味を照合。port labelを明確化。データと制御を同色にする場合は線種・太さで区別し、色なしでも読めること。
## 共通改善
- 上位階層はinstance境界、下位は回路記号・端子・状態を使い分ける。文章で配線や論理の代替をしない。凡例を簡潔にし、説明は別の仕様へ。
- sheet間の同一instance/Net/portをstable IDで追跡。off-sheet flagに相手sheetと端子を付与。全Netの表示/省略/集約/別sheet coverageを検査。独立Viewの座標差と同一Viewのoperation overlay固定を区別。
- 反復lane/Bankの同寸法・同順序・同端子配置、bundleのindex対応、矢印/ラベル衝突、方向、線幅、色覚/mono、縮小表示を評価。手動目標図と自動生成を区別。
- 画像を見ただけで接続、幅、極性、cycleの正しさを承認しない。仕様gapはUNKNOWN/BLOCKED。独立readback必須項目100%、Hard Gate維持。
- 次の実験はL2C2 front/memory/ROBを暫定品質参照にし、overviewとDMA controlの構造案を比較。既存の良い図を破壊しない。個別座標ハードコード禁止。生成commit/IR/View/Layout/hash/画像/レビューを保存しQFR-009で比較。