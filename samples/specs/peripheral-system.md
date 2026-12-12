# 追加サンプル: peripheral-system

全件PLANNED。数値は評価用提案。各IDを独立caseとし、docs/24に従い詳細spec、正解IR、基本/部分/全展開図、動作図、検査証跡を登録する。既存caseと類似する場合も指定された構成差を評価する。未確定の幅・FF・protocol・reset・物理条件は先に確定し、推測でPASSにしない。

| ID | 回路 | 必須内部構成・初期条件 | 動作図・負例 |
|---|---|---|---|
| PS01 | UART | TX/RX shift、baud counter、FIFO | framing、overrun |
| PS02 | SPI controller | TX/RX FIFO、shift、clock divider | mode、stall |
| PS03 | I2C controller | open-drain、bit engine、arbitration | clock stretching、NACK |
| PS04 | Interrupt controller | 32 source、pending、priority、claim/complete | 同時割込、mask |
| PS05 | Timer/watchdog | counter、compare、prescaler、CDC | timeout、reload |
| PS06 | Trace buffer | timestamp、event mux、compression、ring RAM | wrap、overflow |
| PS07 | Performance monitor | event select、counter bank、snapshot | 同時event、overflow |
| PS08 | Peripheral DMA subsystem | DMA、UART/SPI FIFO、threshold handshake、bus bridge | chunk転送、停止 |
| PS09 | Shared peripheral SRAM | 複数logical queue、allocation、arbiter | 容量競合、再設定 |
| PS10 | SoC low-power subsystem | AON、clock/reset/power manager、DMA quiesce | sleep/wake、未完了転送 |
