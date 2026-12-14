# NoC5 回路理解に基づく基本図の構想案

日付: 2026-12-14  
対象IR: Claude PR #15 の `examples/noc5-v2-r2/circuit.json` (`noc5v2-2`)  
参照監査: [noc5-circuit-understanding-audit-2026-12-14.md](./noc5-circuit-understanding-audit-2026-12-14.md)

## 位置付けと制約

以下は、添付された5-port図の「完成図」を一つに決める前に比較する**手動の構想図**であり、ハーネスの自動生成結果ではない。画像の見栄え比較に使うためのView候補であって、全Netを描いた電気回路図ではない。Circuit IRの資源や接続を削除する提案でもない。

IRには5つのInputUnit (`iuN/E/S/W/L`)、5つのOutputUnit (`ouN/E/S/W/L`)、共有VC allocator (`va`)、共有switch allocator (`sa`)、5×5 crossbar (`xbar`)、各出力方向のselect/grant register (`sxr*`, `gvr*`)がある。InputUnit内部には2 VC分のFIFOと状態/route logicがあり、OutputUnitにはVC state、credit counter、TX registerがある。外側図では同型資源を配列として畳み、Instance ID対応を保持する。

**IRで確認した境界:** 各方向 `P ∈ {N,E,S,W,L}` について `sa.xselP → sxrP.d → sxrP.q → xbar.sP`、`sa.gvP → gvrP.d → gvrP.q → ouP.grant`、`sa.gntP → iuP.sa_gnt`。入力flitは `iuP.xin → xbar.inP`、Crossbar出力は `xbar.outP → ouP.flit`。VA制御は `iuP.va_req[VC] → va.rq*`、`va.gnt* → iuP.va_gnt[VC]`、`ouP.vc_free → va.free*`、`va.alloc* → ouP.alloc`。SA制御は `iuP.sa_req[VC] → sa.rq*`、`ouP.cred_ok → sa.cr*`。本書の図はこれらを要約するView構想であり、個別Netをすべて描く結線図ではない。

Mermaidの線は信号種別と機能的依存を示す概念線であり、個別Net、幅、Fanout、電気的接続点を完全には表現しない。線の交点は接続を意味しない。最終候補を回路図として承認する前に、同一IRの端点表と照合し、欠落・追加・短絡がないことを確認する。

## 候補A — 共有Crossbar中心、port資源を左右に反復

狙い: 主データ経路を左から右に保ち、Allocatorをその選択対象の近傍に置く。Select/Grant register群はCrossbarの直前・直後にまとめる。入力VC資源とcredit管理を、独立した上部制御列として孤立させない。

```mermaid
flowchart LR
  subgraph IN[Ingress ports — 5 repeated InputUnits]
    direction TB
    IUN[IU N · 2 VC FIFOs + RC/state]
    IUE[IU E · 2 VC FIFOs + RC/state]
    IUS[IU S · 2 VC FIFOs + RC/state]
    IUW[IU W · 2 VC FIFOs + RC/state]
    IUL[IU L · 2 VC FIFOs + RC/state]
  end
  subgraph ALLOC[Allocation]
    direction TB
    VA[VC Allocator · packet/head VC reservation]
    SA[Switch Allocator · per-flit grant + credit eligibility]
  end
  subgraph PIPE[SA → ST boundary]
    direction TB
    SEL[Crossbar Select Reg ×5 · sxrN/E/S/W/L]
    GNT[Output Grant Reg ×5 · gvrN/E/S/W/L]
  end
  XB{{5 × 5 Crossbar}}
  subgraph OUT[Egress ports — 5 repeated OutputUnits]
    direction TB
    OUN[OU N · VC state + credits + TX]
    OUE[OU E · VC state + credits + TX]
    OUS[OU S · VC state + credits + TX]
    OUW[OU W · VC state + credits + TX]
    OUL[OU L · VC state + credits + TX]
  end
  COORD[Router coordinate]
  COORD -. XY coordinate .-> IN
  IN -. va_req × 10 .-> VA
  OUT -. vc_free × 5 .-> VA
  VA -. va_gnt × 10 .-> IN
  VA -. alloc × 5 .-> OUT
  IN -. sa_req × 10 .-> SA
  OUT -. cred_ok × 5 .-> SA
  SA -. sa_gnt × 5 .-> IN
  SA -->|xselP| SEL -->|xselrP| XB
  SA -->|gvP| GNT -->|gvrP| OUT
  IN -->|xinP / selected flit| XB
  XB -->|xoP / selected flit| OUT
```

配置判断: `va`はhead/packetのOutput VC予約、`sa`はper-flitのcrossbar grantという異なる仕事なので記号・ラベルを分ける。control線は全Fanoutをこの概要図へ展開せず、allocatorとの依存だけ示す。詳細図では各N/E/S/W/LとVCに開く。

## 候補B — Portごとの局所グループをCrossbarの周囲へ配置

狙い: 方向の規則性を第一に見せる。各PortのInputUnitとOutputUnit、credit/VC状態を一つのPort列に揃え、共有AllocatorとCrossbarを中央に置く。基本図としてのコンパクトさより、方向別の資源対応を優先する。

```mermaid
flowchart TB
  subgraph N[North port group]
    direction LR
    NIN[IU N · VC0/VC1 FIFO + RC]
    NOUT[OU N · VC state + credit + TX]
  end
  subgraph WEST[West and local port groups]
    direction LR
    WIN[IU W · VC0/VC1 FIFO + RC]
    WOUT[OU W · VC state + credit + TX]
    LIN[IU L · VC0/VC1 FIFO + RC]
    LOUT[OU L · VC state + credit + TX]
  end
  subgraph CORE[Shared router fabric]
    direction LR
    VA[VC allocator]
    SA[Switch allocator]
    SR[SA→ST register bank<br/>select ×5 + grant ×5]
    XB{{5 × 5 Crossbar}}
  end
  subgraph EAST[East and south port groups]
    direction LR
    EIN[IU E · VC0/VC1 FIFO + RC]
    EOUT[OU E · VC state + credit + TX]
    SIN[IU S · VC0/VC1 FIFO + RC]
    SOUT[OU S · VC state + credit + TX]
  end
  NIN -->|flit| XB
  WIN -->|flit| XB
  LIN -->|flit| XB
  EIN -->|flit| XB
  SIN -->|flit| XB
  XB --> NOUT
  XB --> WOUT
  XB --> LOUT
  XB --> EOUT
  XB --> SOUT
  NIN -. vareq ×2 .-> VA
  EIN -. vareq ×2 .-> VA
  SIN -. vareq ×2 .-> VA
  WIN -. vareq ×2 .-> VA
  LIN -. vareq ×2 .-> VA
  NOUT -. vfree .-> VA
  EOUT -. vfree .-> VA
  SOUT -. vfree .-> VA
  WOUT -. vfree .-> VA
  LOUT -. vfree .-> VA
  VA -. vagnt ×2 .-> NIN
  VA -. vagnt ×2 .-> EIN
  VA -. vagnt ×2 .-> SIN
  VA -. vagnt ×2 .-> WIN
  VA -. vagnt ×2 .-> LIN
  VA -. valloc .-> NOUT
  VA -. valloc .-> EOUT
  VA -. valloc .-> SOUT
  VA -. valloc .-> WOUT
  VA -. valloc .-> LOUT
  NIN -. sareq ×2 .-> SA
  EIN -. sareq ×2 .-> SA
  SIN -. sareq ×2 .-> SA
  WIN -. sareq ×2 .-> SA
  LIN -. sareq ×2 .-> SA
  NOUT -. crok .-> SA
  EOUT -. crok .-> SA
  SOUT -. crok .-> SA
  WOUT -. crok .-> SA
  LOUT -. crok .-> SA
  SA -. sagnt .-> NIN
  SA -. sagnt .-> EIN
  SA -. sagnt .-> SIN
  SA -. sagnt .-> WIN
  SA -. sagnt .-> LIN
  SA -->|xselP| SR -->|xselrP| XB
  SA -->|gvP| SR -. registered grant .-> NOUT
  SR -. registered grant .-> EOUT
  SR -. registered grant .-> SOUT
  SR -. registered grant .-> WOUT
  SR -. registered grant .-> LOUT
  NIN -->|xinP flit| XB
  EIN -->|xinP flit| XB
  SIN -->|xinP flit| XB
  WIN -->|xinP flit| XB
  LIN -->|xinP flit| XB
  XB -->|xoP flit| NOUT
  XB -->|xoP flit| EOUT
  XB -->|xoP flit| SOUT
  XB -->|xoP flit| WOUT
  XB -->|xoP flit| LOUT
```

配置判断: 各Port GroupはView上のGroupであり、IRの階層moduleではない。矢印は「このPort側の資源」という対応を示す概念線なので、InputUnitから同じ方向のOutputUnitへ物理接続する意味にしない。個別接続版では各 `iu*` と `ou*` のcrossbar portをNet表に従って展開する。

## 候補C — パイプライン段と5-port反復を主題にする

狙い: NoC設計レビューで必要なBW/RC/VA/SA/ST/LT順序とSA→ST register境界を最初に読めるようにする。方向ごとのI/Oを5行にそろえ、中央に共有Stageを配置する。これはArchitecture OverviewよりPipeline Viewに向く。

```mermaid
flowchart LR
  subgraph PORTS[5 repeated port lanes: N / E / S / W / L]
    direction TB
    P1[InputUnit ×5<br/>BW + VC FIFO + RC + str flit register]
  end
  VA[VA<br/>head flit / packet VC allocation]
  SA[SA<br/>per-flit input/output arbitration<br/>credit eligible]
  SR[Select registers ×5<br/>sa.xselP → sxrP → xbar.sP]
  GR[Grant registers ×5<br/>sa.gvP → gvrP → ouP.grant]
  XBAR{{ST<br/>5 × 5 Crossbar}}
  O[5 OutputUnits<br/>VC state + per-VC credits + TX/LT]
  C[Router coordinate]
  P1 -. va_req .-> VA
  O -. vc_free .-> VA
  VA -. va_gnt .-> P1
  VA -. valloc .-> O
  P1 -. sa_req .-> SA
  O -. cred_ok .-> SA
  SA -. sa_gnt .-> P1
  SA -->|xselP| SR -->|xselrP| XBAR
  SA -->|gvP| GR -. registered grant .-> O
  P1 -->|iuP.xin after str| XBAR -->|xbar.xoP| O
  C -. coordinates used by RC in each InputUnit .-> PORTS
```

配置判断: Stageを横に並べるのは本案の意図であり、他のViewへ一律に適用しない。入力VC FIFO/route state、OutputUnit credit counter、IU内の `str` flit register、方向別 `sxr*`/`gvr*` を別資源として残し、各5組を展開可能にする。IR端点は確認済みだが、cycle-edgeの実装意味はfixture仕様の範囲でありRTL実証ではない。

## 比較と暫定判断

| 観点 | A: Crossbar中心 | B: Port Group | C: Pipeline View |
|---|---|---|---|
| 主目的 | Architecture Overview | Port/方向資源の対応 | パイプライン動作理解 |
| 反復Portの見せ方 | 左右にInput/Output群 | 方向単位で局所Group | 5本の同型lane |
| Shared VA/SA | Input/Outputとの間 | 中央Core内 | Stage列の中央 |
| register群 | SA→ST境界に集約 | Core内に集約 | IU flit registerとselect/grantを別群で表示 |
| Creditの意味 | SA/VA eligibility依存 | 各OutputUnitとAllocator依存 | SA許可条件として明示 |
| 主なリスク | 共有制御の線が込み合う | Portの入出力が直結に見える | 全体概要としては処理列に見えやすい |

現時点では、**Aを基本構成図候補、CをPipeline View候補、BをPort詳細View候補**として残すのが妥当。いずれも画像化・IR端点照合・独立画像レビュー前の構想段階で、承認済み完成図ではない。見た目の優劣や配線品質について、未描画のMermaidから合格判定はしない。

## 独立IR照合で修正した点

別レビュー担当が概念図と `examples/noc5-v2-r2/circuit.json` を照合し、初稿の誤りを指摘した。作成者側でもClaude worktreeのIR endpointを再取得し確認した。現IRで確定できるのは、方向別 `xselP → sxrP → xbar.sP`、`gvP → gvrP → ouP.grant`、`sagntP → iuP.sa_gnt`、`iuP.xin → xbar.inP`、`xbar.outP → ouP.flit`、およびVA/SA request・grant・credit/free/allocの端点である。これに合わせてMermaidの誤解を招く双方向/直列矢印と「top portで未接続」という誤記を修正した。

これは**IR端点照合**であり、見た目の独立レビューではない。また参照したものは研究fixtureのIRであり、RTLとcycle-level動作が一致することを証明しない。図を実際にレンダリングした候補画像も未作成なので、候補の可読性は未評価のまま。

## 残る確認事項 / Gate

1. 概念の省略線を個別のCircuit IR Net ID・source/sink portへ展開し、5方向とVCごとの対応を検証する。
2. Net端点（`xselP`/`xselrP`, `gvP`/`gvrP`, `sagntP`, `xinP`/`xoP`、VA/SAのrequest・grant・credit）はIRで照合済み。個別の全配線を配置候補に描く際は、この対応表に基づきIDを保持する。cycle-edge semanticsやRTL実装一致は別途確認し、現状UNKNOWNとする。
3. 同一IRから3案を実際にSVG/PNG化し、接続正確性と可読性を別々にレビューする。これは手動目標図であり、自動生成の成果と混同しない。
4. それぞれの候補で、本文の長い制御Net一覧に依存せずに、VC FIFO、RC座標、VA/SA、credit、select/grant boundaryの役割を読み取れるか確認する。
5. 回路理解が独立承認され、候補図が選ばれるまでは当該ViewをOverlayの固定基本図として採用しない。

元の監査はNoC5のfixture/IRとPR #15実行記録を調べたもので、RTL対応は未検証。これら3案も同じIRに基づくため、誤ったIRを独立レビューで見抜いた証拠にはならない。
