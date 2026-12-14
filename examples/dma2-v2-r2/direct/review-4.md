# review-4 (independent image review, dma2-v2-r2 direct)

PNG sha256 are in review-4.json. Phase 1 (review-4-phase1.json) was committed before phase 2.

## Verdict per sheet
| sheet | accuracy | guessed | MUST/major | verdict |
|---|---|---|---|---|
| top | 5/5 = 100% | 0% | major: text 4.8 pt; legend colour language differs from chan | changes |
| chan-data | 6/6 = 100% | 0% | major: legend contradicts drawing; 5.2 pt | changes |
| chan-flow | 11/12 = 91.7% | 16.7% | major: awvd/agd, wvo, omissions not listed, legend, 5.2 pt | changes |
| rob | 2/2 = 100% | 0% | none (minor only) | approve |

Overall 24/25 = 96%, guessed 8%. Partial: F2 (I added a false sink awdec.advd to awvd), F11 (wvo only partly traced).

## (i) Contradictions and omissions
No drawing/circuit contradiction found. The only reader errors came from lane ambiguity (F2). Omissions: top states them (arv/awv/wv/bz) but points to the SVG; chan-flow says "except the declared omissions" without listing them on the picture (MAJOR below).

## (ii)/(iii) Defects
MAJOR
1. chan-flow awvd/agd (x1040-1130,y520-830): two parallel verticals, awdec.advd looks fed by awvd. Reader gets the sink of awvd wrong. Level wire/pins.
2. chan-flow wvo: runs along the wdec left edge across wbsel/advd/advs lanes, exits the frame; cannot tell if wdec.vo is fed. Level wire.
3. chan-flow completeness claim without the omission list on the picture. Reader assumes wr/rob/issue have no more inputs. Level view/concept.
4. Legend (chan sheets, vs top): legend says address = green, data bus/data signal = blue, control = grey dashed. Chan uses green for read data, orange for write data and address, blue for descriptor fetch, coloured dashes for control, and a second wire-colour table. Top draws addresses blue (hd green). Reader reads green as address and cannot carry colours from top to chan. Unused entries (memory, expanded instance, arbiter glyph, group). Level view.
5. Text size fitted to A4 landscape (277x190 mm): top 4.8 pt (near-square sheet, height limited), chan sheets 5.2 pt, rob 6.3 pt for the smallest 12-unit labels. Net names and widths cannot be read in print on top and chan. Level view.
MINOR
- chan-data: ret/wr/issue boxes large for 2-4 lines; bottom frame strip empty; rd crosses rar next to the fetch pin; rdone 4 bends crossing wtick.
- chan-flow: mux stub labels struck by mux edges; fork drawn with no wire; arsel 4-bend detour crossing arvo; FIFO ticks over dq pin labels.
- top: m_aw runs on red group border; w1 label on border; w_mux pins unnamed (wlast, wa0, wa1 distinguishable only by routing); unused legend entries; empty band under title.
- rob: bottom loops (sfull, pop, clv, stall, rslot) stack 3-4 lanes; unused legend entries.
- Symbols vs docs/38 s7: muxes slim, arbiters rectangles with RR glyph, no wide trapezoids: conforms. Open circles are stub marks explained by legend, not edit ports.
Absolute bar: top near (fix text/legend), chan-data near, chan-flow not yet, rob yes.

## Earlier complaints (rounds/base2-chan-data, base2-chan-flow)
- Empty space in boxes: not fixed (ret/wr/issue about same size); rob partly.
- Bends: partly (sa, daw, sw simple; rdone, arsel, rd still 3-4).
- Selectors looking unconnected: partly (dotted stubs plus legend; circles still read as open ends).
- Hard-to-follow data flow: fixed on chan-data, partly on chan-flow.
- Late wires threaded through gaps: partly (wvo, agd/awvd, rdone).

## review-3 majors
1. wlast/emp/wa corridor: fixed. 2. meta label near wtick: fixed. 3. dq/issue/hor lanes: fixed (ldp with both sinks traced, hold clear).
