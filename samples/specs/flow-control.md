# サンプル作図指示
数値は初期fixture案であり製品仕様ではない。各行を独立caseとして作成し、未定事項をspec.mdで確定してからIRを生成する。元仕様にない回路を追加しない。docs/21〜23および24に従う。
FC1 registered ready: 4段、64bit、各段2 entry、ready返却1cy/段。各段のmain/skid FF、SEL、valid保持を展開。連続、stall、退避、再開。
FC2 credit link: 256bit、1GHz、forward4cy、消費/返却生成2cy、return4cy、RX depth 8/16比較、1 credit/beat。TX counter、両方向FF、RX FIFO。8 credit時理想25.6GB/s、16時32GB/s。枯渇、同時返却、reset。
FC3 almost full: 64bit、depth16、forward3cy、stop return2cy、停止反応1cy、最大1beat/cy。閾値到達時の既存in-flightを含む最大6beatの仮定をcycle表で検証、閾値10を初期候補とする。
FC4 async FIFO: 32bit×16、独立clock、5bit binary/Gray pointer、各方向2FF、dual-port RAM、full/empty、wrap、reset契約。
FC5 NoC: 5port×2VC、64bit flit、各VC4entry、2 router hop、route/VC allocation/switch arbitration/crossbar、credit per VC。競合、HOL、枯渇、回復。
FC6 packet width conversion: 32→128bit、16 output entries、byte mask/last、部分word flush、stall、creditはoutput entry単位。
追加個別例: sync FIFO、FWFT、fall-through、register FIFO、multiport、packet rollback、shared free-list、reorder buffer、2/4-phase handshake、fork/join、on/off、reservation、outstanding、AXI register slice。各々容量・同時動作・境界条件を先に確定。
