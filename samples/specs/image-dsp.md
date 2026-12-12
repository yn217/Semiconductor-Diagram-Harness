# サンプル作図指示
数値は初期fixture案であり製品仕様ではない。各行を独立caseとして作成し、未定事項をspec.mdで確定してからIRを生成する。元仕様にない回路を追加しない。docs/21〜23および24に従う。
JPEG baseline encoder: 8bit grayscale、8×8 block、row DCT→transpose RAM→column DCT→quantization→zigzag→DC differential/AC RLE→Huffman→bit packer→byte stuffing。係数精度、丸め、table、marker範囲を先に固定。DCTとentropyを同一親で部分展開、全展開、zero block、長いzero run、stall。カラー版はRGB/YCbCr、subsampling、MCU bufferを追加。
FFT: 16point radix-2 DIT、4stage、complex signed fixed point、twiddle ROM、bit reversal、butterfly内MUL/ADD/SUB/FF、各stage精度とscaleを定義。impulse、tone、overflow。
FP FMA: binary32、単一丸めRNE、unpack/special、exponent compare、alignment、multiply、add、normalize、round、pack。例外経路と通常経路のFF整合、cancel、NaN/Inf/subnormal。
追加個別例: JPEG decoder、PNG decoder、bilinear/bicubic、Sobel、Gaussian、Bayer、histogram、CLAHE、H.264 intra/deblock、motion estimation、FIR/IIR/CIC、CORDIC、systolic、transpose、softmax、layer norm、FP divider、Newton-Raphson。各々固定小数点/境界/メモリ/反復仕様を確定。
