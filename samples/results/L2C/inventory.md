# L2 / 128 KiB nonblocking cache

|定義|資源ID|種別または子定義|表示名|属性|
|---|---|---|---|---|
|L2C|issue|switch|Bank dispatch|2 x 4 RR|
|L2C|reply|switch|Response|4 x 2 RR|
|L2C|mem|switch|Memory arb|4 to 1|
|L2C|fill|switch|Fill demux|1 to 4|
|L2C|cmd|fifo|Mem Q|4 x 560|
|L2C|ret|fifo|Return Q|4 x 520|
|L2C|req0|fifo|Req 0|4 x 200|
|L2C|out0|fifo|Rsp 0|4 x 144|
|L2C|req1|fifo|Req 1|4 x 200|
|L2C|out1|fifo|Rsp 1|4 x 144|
|L2C|b0|Bank|Bank 0|32 KiB|
|L2C|b1|Bank|Bank 1|32 KiB|
|L2C|b2|Bank|Bank 2|32 KiB|
|L2C|b3|Bank|Bank 3|32 KiB|
|Bank|launch|register|Req FF|200 bit|
|Bank|array|Arrays|Tag + data|2 ways|
|Bank|probe|Lookup|Lookup|hit / victim|
|Bank|miss|Miss|Miss unit|8 slots|
|Bank|victim|Evict|Eviction|dirty only|
|Bank|install|Install|Refill|line + ID|
|Bank|update|switch|Write arb|560 bit|
|Bank|reply|switch|Reply arb|144 bit|
|Bank|lower|switch|WB priority|560 bit|
|Arrays|split|compute|Set decode|PA 15:8|
|Arrays|steer|switch|Write steer|way / set|
|Arrays|delay|register|Req align|200 bit|
|Arrays|join|compute|Read bundle|2 ways + req|
|Arrays|tag0|memory|Tag 0|256 x 26|
|Arrays|data0|memory|Data 0|256 x 512|
|Arrays|tag1|memory|Tag 1|256 x 26|
|Arrays|data1|memory|Data 1|256 x 512|
|Lookup|unpack|compute|Unpack|1276 bit|
|Lookup|cmp0|compute|Tag EQ 0|valid + tag|
|Lookup|cmp1|compute|Tag EQ 1|valid + tag|
|Lookup|choose|control|Way select|RR victim|
|Lookup|select|switch|Line select|hit / victim|
|Lookup|word|compute|Word mux|512 to 128|
|Lookup|merge|compute|Byte merge|16 lanes|
|Lookup|addr|compute|Victim PA|old tag + set|
|Lookup|retry|compute|Miss record|way + request|
|Lookup|result|register|Hit FF|144 bit|
|Miss|match|compute|Line CAM|8 x 34|
|Miss|reserve|control|Allocator|8 slots|
|Miss|table|memory|Waiters|8 x 416|
|Miss|packet|compute|Read pack|PA + slot|
|Miss|queue|fifo|Read Q|4 x 560|
|Evict|hold|register|Victim FF|560 bit|
|Evict|fifo|fifo|WB FIFO|4 x 560|
|Install|buffer|fifo|Fill queue|4 x 520|
|Install|split|compute|Decode ID|bank + slot|
|Install|merge|compute|Store merge|byte mask|
|Install|replay|switch|Replay mux|2 waiters|
|Install|word|compute|Word mux|512 to 128|
|Install|reply|register|Fill FF|144 bit|
