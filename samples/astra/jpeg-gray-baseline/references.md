# JPEG encoder references

1. **ITU-T T.81 / ISO/IEC 10918-1 (1992/1993):** official [ITU recommendation page](https://www.itu.int/rec/T-REC-T.81/en) and the [W3C-hosted standard PDF](https://www.w3.org/Graphics/JPEG/itu-t81.pdf) used for section lookups.
   - Clauses 4.3 and Annex F cover sequential DCT-based coding; Annex A covers DCT and quantization; Annex B defines markers; Annex C Huffman tables; Annex K gives example/typical tables.
   - Annex F describes zig-zag coefficient order and DC differential prediction; Annex K.1 provides an example luminance quantization matrix; K.3 and K.5 provide typical luminance Huffman tables. Annex K says these are examples, not defaults. Quantization is nearest-integer division. The selected table values and codes are captured in marker-profile.json and must be explicitly serialized.
2. **libjpeg-turbo integer FDCT:** [jfdctint.c source snapshot](https://skia.googlesource.com/external/github.com/libjpeg-turbo/libjpeg-turbo/%2B/f3c3f01d23e5972b1ace7015073e069c642db6c0/jfdctint.c). Documents one 8×8 integer FDCT implementation based on a Loeffler-family method, using 12 multiplies and 32 additions/subtractions per one-dimensional transform. This is an implementation reference, not a normative hardware requirement.
3. **libjpeg-turbo Huffman bit output:** [jchuff.c source snapshot](https://android.googlesource.com/platform/external/libjpeg-turbo/%2B/refs/heads/android13-prebuilt-test/jchuff.c). Shows entropy FF byte stuffing with 00. Marker serialization is kept separate in the proposed architecture.

## Limits

T.81 does not select this hardware pipeline, buffer depth, interface timing, or fixed-point implementation. libjpeg-turbo is one software implementation and its constants/code are not normative hardware requirements. Record decoder/encoder version, license review, test vectors, and bit-exact versus tolerance policy before golden acceptance.

