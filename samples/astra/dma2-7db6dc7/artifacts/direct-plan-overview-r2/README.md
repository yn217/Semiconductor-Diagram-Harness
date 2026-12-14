# DMA2 direct overview R2

Reproduce from repository root:

```powershell
node samples/astra/dma2-7db6dc7/render-direct-plan-overview-r2.mjs
```

This is a separate variant; R1 remains unchanged. The renderer checks complete 20/20 Net classification and exact per-channel Net endpoints, including `release0: c0.release → a0.release` and `release1: c1.release → a1.release`, each a 3-bit control Net with matching endpoint port contracts. The two release controls are displayed as dashed semantic relation glyphs, explicitly labeled as not physical routes. Exact source mapping and rendered image hashes are in `net-mapping.json`.

Image-only blind review: **CONDITIONAL**. The added control relation is understandable and correctly distinguishes the two Retire→AGU pairs. Remaining issues are long read-return/write-beat routes, crossings between channel rows, and small labels that are hard to associate at fit-to-page scale. Review does not verify source connectivity.

PNG SHA-256: `B788FF1B57336947D78293D3584B2545DDA2BDC16A6E13152560EFE18B9B1D9E`.

This iteration fixes a specific semantic omission, but does not pass overall visual acceptance. It is a synthetic top-level overview, not protocol sign-off or a production Engine result.
