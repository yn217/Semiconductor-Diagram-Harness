# 実用アルゴリズム・回路方式のベンチマーク
目的: 単純MAC反復だけでなく、既知の機能・動作仕様を持つ回路で記号、階層、配線、FF段数、動作説明を評価する。以下は候補であり実装済みではない。
| 分類 | 候補 |
|---|---|
| FIFO | synchronous, asynchronous Gray CDC, FWFT, skid, elastic, register FIFO, width conversion, multiport, packet commit/rollback, shared free-list, virtual channel, reorder buffer |
| Handshake | valid/ready pipeline, request/ack, 2-phase toggle, 4-phase, credit flow control, fork/join, AXI register slice/width converter/clock converter/crossbar, out-of-order response |
| Image/video | JPEG encoder/decoder, PNG decoder, bilinear/bicubic, Sobel, Gaussian, Bayer demosaic, histogram equalization, CLAHE, H.264 intra/deblock, motion estimation |
| DSP/math | FIR, IIR, CIC, FFT/IFFT, CORDIC, systolic array, transpose, softmax, layer norm, floating-point FMA/divider, Newton-Raphson |
| Coding/communication | 8b/10b, 64b/66b scrambler, parallel CRC32, SECDED, BCH, Reed-Solomon, Viterbi, LDPC, AES128, SHA256, LZ77, Huffman |
| CPU/memory | cache/MSHR, TLB/page walk, issue queue, ROB, LSU/store forwarding, DMA, NoC router |
## 優先実装評価セット
1. Async FIFO: binary/Gray pointer, synchronizer, full/empty, RAM; write/read/full/wrap/CDC。CDC FF数と通常pipelineを区別。
2. Valid/ready elastic pipeline + skid buffer: bypass/hold/stall/recovery、複数パスFF、制御依存の可視化は別view。
3. Width conversion packet FIFO: slice/concat、部分word、packet境界、backpressure。
4. JPEG baseline sequential encoder: 色変換（採用時）、MCU buffer、row/column DCT、transpose RAM、quantization、zigzag、DC differential、AC run-length、Huffman、bit packer、byte stuffing。DCT詳細とentropy詳細を同一親から部分展開。仕様に応じてheader/marker生成も含める。
5. Radix-2 FFT: butterfly、twiddle ROM、stage、bit reversal（選択した方式に応じる）、固定小数点精度。交差とFF段数。
6. FP FMA: exponent compare、alignment、multiply、add、normalize、round、special case、複数経路の整合。対象formatと丸めを先に定義。
7. SECDED/parallel CRC: XOR network、bit mapping、規格記号、分岐。
8. Viterbi decoder: branch metric、ACS、survivor memory、traceback。
9. AXI clock/width converter: 5 channel、独立backpressure、CDC、burst/IDの対応。
## 受入
ALG-001 MUST: 各fixtureはアルゴリズム仕様、実装方式、parameter、正解elaborated IR、期待動作、基本図、部分/全展開図、動作overlay、検査結果を持つ。既知アルゴリズム名だけから回路を捏造しない。
ALG-002 MUST: 機能検証用reference model/test vectorを用意し、作図検査と機能検証を区別。規格準拠を主張する場合は対象版・範囲を記録。
ALG-003 MUST: 制御線は通常Datapath図で非表示とするが、handshakeの理解に必要な状態・条件は動作説明または専用viewで示す。元IRは保持する。
ALG-004 MUST: 正常動作だけでなくstall、full/empty、wrap、例外、可変長、反復、境界条件等の該当ケースを含む。動作図は固定基本図を減光し再利用。
ALG-005 MUST: docs/21の深階層suiteと並行して実施し、単純例の合格で代替しない。初期優先順は提案でありユーザー承認・実測で調整する。


フロー制御重点suiteはdocs/23 FC-001〜008を適用する。


追加62ケースはsamples/specs/の5追加ファイルを参照。docs/24の登録・独立レビューを適用する。
