# Dual scatter/gather DMA

|定義|資源ID|種別または子定義|表示名|属性|
|---|---|---|---|---|
|DMA2|ar|switch|Read RR|2 to 1|
|DMA2|rq|fifo|Read cmd|4 x 48|
|DMA2|r|fifo|R beats|4 x 264|
|DMA2|rd|switch|R ID|1 to 2|
|DMA2|wa|switch|Write RR|lock pair|
|DMA2|wq|fifo|Write cmd|4 x 176|
|DMA2|b|fifo|B status|4 x 8|
|DMA2|bd|switch|B ID|1 to 2|
|DMA2|desc0|fifo|Desc 0|4 x 128|
|DMA2|a0|Issue|AGU 0|8 slots|
|DMA2|s0|Stream|Stream 0|256 to 128|
|DMA2|c0|Retire|Retire 0|join pair|
|DMA2|done0|fifo|Done 0|4 x 16|
|DMA2|desc1|fifo|Desc 1|4 x 128|
|DMA2|a1|Issue|AGU 1|8 slots|
|DMA2|s1|Stream|Stream 1|256 to 128|
|DMA2|c1|Retire|Retire 1|join pair|
|DMA2|done1|fifo|Done 1|4 x 16|
|Issue|ctx|register|Context|128 bits|
|Issue|inc|compute|Advance|+32 B|
|Issue|left|compute|Remaining|count - 1|
|Issue|free|memory|Free IDs|8 x 1|
|Issue|pick|control|Priority|encode|
|Issue|join|compute|Pack|ID + PA|
|Issue|ar|register|AR FF||
|Issue|meta|fifo|Ticket Q|8 x 64|
|Stream|order|fifo|Order Q|8 x 64|
|Stream|rob|memory|R buffer|8 x 264|
|Stream|valid|control|Head valid||
|Stream|pair|register|Pair FF|328 bits|
|Stream|sel|switch|Half MUX|2 to 1|
|Stream|phase|register|Phase FF||
|Stream|add|compute|Write PA|+0 / +16|
|Stream|pack|compute|Attach ID||
|Stream|skid|fifo|Skid|2 x 176|
|Stream|ready|register|Ready FF||
|Retire|meta|memory|Cookie RAM|8 x 64|
|Retire|decode|compute|Decode B||
|Retire|seen|memory|Beat mask|8 x 2|
|Retire|both|control|Both seen||
|Retire|order|fifo|Slot order|8 x 3|
|Retire|head|compute|In-order pop||
|Retire|end|register|Done FF||
