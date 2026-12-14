# NoC5 回路理解に基づく基本図の構想案

日付: 2026-12-14  
対象IR: Claude PR #15 の `examples/noc5-v2-r2/circuit.json` (`noc5v2-2`)  
参照監査: [noc5-circuit-understanding-audit-2026-12-14.md](./noc5-circuit-understanding-audit-2026-12-14.md)

## 位置付けと制約

以下は、添付された5-port図の「完成図」を一つに決める前に比較する**手動の構想図**であり、ハーネスの自動生成結果ではない。画像の見栄え比較に使うためのView候補であって、全Netを描いた電気回路図ではない。Circuit IRの資源や接続を削除する提案でもない。

IRには5つのInputUnit (`iuN/E/S/W/L`)、5つのOutputUnit (`ouN/E/S/W/L`)、共有VC allocator (`va`)、共有switch allocator (`sa`)、5×5 crossbar (`xbar`)、各出力方向のselect/grant register (`sxr*`, `gvr*`)がある。InputUnit内部には2 VC分のFIFOと状態/route logicがあり、OutputUnitにはVC state、credit counter、TX registerがある。外側図では同型資源を配列として畳み、Instance ID対応を保持する。

**接続上の注意:** selectとgrantはそれぞれ5方向分の5-bit/1-bit registerとしてIRにある。これらのNet sinkはtop portとして定義されており、IRは内部 `xbar`/`ou*` portへの接続を明示していない。一般的な構成から欠落Netを補って線を引かず、外側図では「SA/ST制御レジスタ群」として境界を保つ。完全な結線図にするにはIR修正または仕様根拠が必要。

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
  IN -->|flit / VC request| VA
  IN -->|per-flit requests| SA
  OUT -. free output VC .-> VA
  OUT -. per-VC credit eligibility .-> SA
  VA -. output-VC allocation .-> IN
  SA -. grant / select .-> PIPE
  PIPE -->|registered select| XB
  IN -->|flit| XB
  XB -->|selected flit| OUT
  GNT -. registered grant .-> OUT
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
    WIN[IU W · VC0/VC1 FIFO + RC] --- WOUT[OU W · VC state + credit + TX]
    LIN[IU L · VC0/VC1 FIFO + RC] --- LOUT[OU L · VC state + credit + TX]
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
    EIN[IU E · VC0/VC1 FIFO + RC] --- EOUT[OU E · VC state + credit + TX]
    SIN[IU S · VC0/VC1 FIFO + RC] --- SOUT[OU S · VC state + credit + TX]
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
  VA -. requests / free VC .- NIN
  VA -. requests / free VC .- EIN
  VA -. requests / free VC .- SIN
  VA -. requests / free VC .- WIN
  VA -. requests / free VC .- LIN
  SA -. requests / credit .- NIN
  SA -. requests / credit .- EIN
  SA -. requests / credit .- SIN
  SA -. requests / credit .- WIN
  SA -. requests / credit .- LIN
  SA --> SR --> XB
```

配置判断: 各Port GroupはView上のGroupであり、IRの階層moduleではない。矢印は「このPort側の資源」という対応を示す概念線なので、InputUnitから同じ方向のOutputUnitへ物理接続する意味にしない。個別接続版では各 `iu*` と `ou*` のcrossbar portをNet表に従って展開する。

## 候補C — パイプライン段と5-port反復を主題にする

狙い: NoC設計レビューで必要なBW/RC/VA/SA/ST/LT順序とSA→ST register境界を最初に読めるようにする。方向ごとのI/Oを5行にそろえ、中央に共有Stageを配置する。これはArchitecture OverviewよりPipeline Viewに向く。

```mermaid
flowchart LR
  subgraph PORTS[5 repeated port lanes: N / E / S / W / L]
    direction TB
    P1[RX → InputUnit<br/>BW + per-VC FIFO + RC]
    P2[RX → InputUnit<br/>BW + per-VC FIFO + RC]
    P3[RX → InputUnit<br/>BW + per-VC FIFO + RC]
    P4[RX → InputUnit<br/>BW + per-VC FIFO + RC]
    P5[RX → InputUnit<br/>BW + per-VC FIFO + RC]
  end
  VA[VA<br/>head flit / packet VC allocation]
  SA[SA<br/>per-flit input/output arbitration<br/>credit eligible]
  REG[SA→ST boundary<br/>flit register + select[5] + grant[5]]
  XBAR{{ST<br/>5 × 5 Crossbar}}
  O[5 OutputUnits<br/>VC state + per-VC credits + TX/LT]
  C[Router coordinate]
  P1 -->|head/request| VA
  P2 -->|head/request| VA
  P3 -->|head/request| VA
  P4 -->|head/request| VA
  P5 -->|head/request| VA
  VA -->|allocation state| P1
  VA -->|allocation state| P2
  VA -->|allocation state| P3
  VA -->|allocation state| P4
  VA -->|allocation state| P5
  P1 -->|flit/request| SA
  P2 -->|flit/request| SA
  P3 -->|flit/request| SA
  P4 -->|flit/request| SA
  P5 -->|flit/request| SA
  O -. credit / free VC .-> VA
  O -. credit eligibility .-> SA
  SA --> REG --> XBAR --> O
  C -. coordinates used by RC in each InputUnit .-> PORTS
```

配置判断: Stageを横に並べるのは本案の意図であり、他のViewへ一律に適用しない。入力VC FIFO、route state、output credit counterを独立資源として残し、各5組の反復を展開可能にする。現IRの `str` と `sxr*`/`gvr*` の端点関係に不明点があるため、図中の「flit register + select + grant」は機能的Stage表現であり、完全なNet結線を証明しない。

## 比較と暫定判断

| 観点 | A: Crossbar中心 | B: Port Group | C: Pipeline View |
|---|---|---|---|
| 主目的 | Architecture Overview | Port/方向資源の対応 | パイプライン動作理解 |
| 反復Portの見せ方 | 左右にInput/Output群 | 方向単位で局所Group | 5本の同型lane |
| Shared VA/SA | Input/Outputとの間 | 中央Core内 | Stage列の中央 |
| register群 | SA→ST境界に集約 | Core内に集約 | flit/select/grant境界として集約 |
| Creditの意味 | SA/VA eligibility依存 | 各OutputUnitとAllocator依存 | SA許可条件として明示 |
| 主なリスク | 共有制御の線が込み合う | Portの入出力が直結に見える | 全体概要としては処理列に見えやすい |

現時点では、**Aを基本構成図候補、CをPipeline View候補、BをPort詳細View候補**として残すのが妥当。いずれも画像化・IR端点照合・独立画像レビュー前の構想段階で、承認済み完成図ではない。見た目の優劣や配線品質について、未描画のMermaidから合格判定はしない。

## 残る確認事項 / Gate

1. 各概念の各矢印をCircuit IRのNet ID・source/sink portへ対応づけ、誤った暗黙接続を除去する。
2. IRで欠けている `sxr*`/`gvr*` 内部境界やSA→ST対応は、仕様根拠を取得するまでUNKNOWNのままにする。
3. 同一IRから3案を実際にSVG/PNG化し、接続正確性と可読性を別々にレビューする。これは手動目標図であり、自動生成の成果と混同しない。
4. それぞれの候補で、本文の長い制御Net一覧に依存せずに、VC FIFO、RC座標、VA/SA、credit、select/grant boundaryの役割を読み取れるか確認する。
5. 回路理解が独立承認され、候補図が選ばれるまでは当該ViewをOverlayの固定基本図として採用しない。

元の監査はNoC5のfixture/IRとPR #15実行記録を調べたもので、RTL対応は未検証。これら3案も同じIRに基づくため、誤ったIRを独立レビューで見抜いた証拠にはならない。
