# Hard gate report

`node scripts/hardgate-report.js` re-checks every committed drawing with the
hard gate of [docs/30-hard-gate.md](../../docs/30-hard-gate.md): own engine
(hand and automatic placement, `samples/placement`) and every external
library PoC output (`samples/poc`). [table.md](table.md) gives violation
counts per rule, [report.json](report.json) every violation.
