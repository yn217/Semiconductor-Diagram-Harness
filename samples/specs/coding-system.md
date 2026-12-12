# サンプル作図指示
数値は初期fixture案であり製品仕様ではない。各行を独立caseとして作成し、未定事項をspec.mdで確定してからIRを生成する。元仕様にない回路を追加しない。docs/21〜23および24に従う。
SECDED: 64bit data+8 parity、encode/syndrome/correct、single/double error、bit mapping。CRC32: 32bit parallel update、polynomial/bit order/init/final XORを確定、XOR networkを展開。
Viterbi: K=7 rate1/2、64state、branch metric、ACS、survivor RAM、traceback、metric幅/renormalization/traceback長を定義。
AXI clock/width converter: AXI4、5channel、64→128bit、独立clock、各channel FIFO、burst/ID/response/byte strobe、未対応transactionを明記。stall、unaligned対応範囲、reset。
追加個別例: 8b/10b、64b/66b、BCH、Reed-Solomon、LDPC、AES128、SHA256、LZ77、Huffman、TLB/page walk、issue queue、ROB、LSU、DMA、L2 cache、NoC、MAC tile、Transformer。規格版・実装範囲を固定。
