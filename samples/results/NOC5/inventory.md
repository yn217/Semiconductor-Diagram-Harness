# Five-port VC mesh router

|定義|資源ID|種別または子定義|表示名|属性|
|---|---|---|---|---|
|NOC5|x|switch|Crossbar|5 x 5|
|NOC5|sa|control|Output RR|5 grants|
|NOC5|iN|Ingress|N input|2 VC x 4|
|NOC5|oN|Egress|N output|credit x 2|
|NOC5|iS|Ingress|S input|2 VC x 4|
|NOC5|oS|Egress|S output|credit x 2|
|NOC5|iW|Ingress|W input|2 VC x 4|
|NOC5|oW|Egress|W output|credit x 2|
|NOC5|iE|Ingress|E input|2 VC x 4|
|NOC5|oE|Egress|E output|credit x 2|
|NOC5|iL|Ingress|L input|2 VC x 4|
|NOC5|oL|Egress|L output|credit x 2|
|Ingress|ff|register|RX FF||
|Ingress|demux|switch|VC demux||
|Ingress|pick|control|Input RR||
|Ingress|mux|switch|VC MUX||
|Ingress|ret|register|Credit FF||
|Ingress|q0|fifo|VC 0|4 x 64|
|Ingress|xy0|compute|XY 0|compare|
|Ingress|q1|fifo|VC 1|4 x 64|
|Ingress|xy1|compute|XY 1|compare|
|Egress|pipe|register|TX FF|64 bit|
|Egress|split|control|Delta|return - grant|
|Egress|ready|control|Pack permit||
|Egress|add0|compute|Update 0|+ / - 1|
|Egress|cnt0|register|Credit 0|0 to 4|
|Egress|nz0|compute|Nonzero 0|> 0|
|Egress|add1|compute|Update 1|+ / - 1|
|Egress|cnt1|register|Credit 1|0 to 4|
|Egress|nz1|compute|Nonzero 1|> 0|
