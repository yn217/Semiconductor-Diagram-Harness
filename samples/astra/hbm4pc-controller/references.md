# HBM controller case references

1. AMD, [HBM Topology, PG313](https://docs.amd.com/r/en-US/pg313-network-on-chip/HBM-Topology): states that an HBM stack has eight 128-bit channels and that the controller accesses two semi-independent 64-bit pseudo-channels with shared command/address/control; burst length is 4 in pseudo-channel mode. This is an implementation/product guide and is used only to ground the pseudo-channel boundary and width in the synthetic case.
2. Intel, [High Bandwidth Memory (HBM2) Interface FPGA IP User Guide](https://www.intel.com/programmable/technical-pdfs/683189.pdf): states that HBM2 pseudo-channel mode uses 64-bit data and BL4, with each BL4 transaction carrying 4×64 bits (256 bits / 32 bytes). The guide also describes out-of-order scheduling and read-data reordering as available controller features. This is product IP behavior, not a universal requirement for this case.

No exact device, vendor IP configuration, JEDEC speed bin, timing table, or proprietary RTL is assumed. The 1 GHz example and queue depths in `spec.md` are evaluation assumptions, not values from these references.
