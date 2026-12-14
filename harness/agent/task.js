// Task state machine + Coordinator enforcement (docs/35 section 4.6).
// States: CONCEPT -> PLAN -> EXECUTE -> REVIEW -> DIAGNOSE -> (PLAN|CONCEPT|DONE|BLOCKED|FAIL).
// Over-limit operations are refused with a reason; the model's own names for
// a cause are never used: cause identity = routing_failure.region + cause.
export const STATES = ['CONCEPT', 'PLAN', 'EXECUTE', 'REVIEW', 'DIAGNOSE', 'DONE', 'BLOCKED', 'FAIL']
export const TERMINAL = ['DONE', 'BLOCKED', 'FAIL']
const NEXT = {
  CONCEPT: ['CONCEPT', 'PLAN'],
  PLAN: ['PLAN', 'EXECUTE', 'CONCEPT'],
  EXECUTE: ['REVIEW', 'DIAGNOSE'],
  REVIEW: ['DIAGNOSE'],
  DIAGNOSE: ['PLAN', 'CONCEPT', 'DONE', 'BLOCKED', 'FAIL'],
  DONE: [], BLOCKED: [], FAIL: [],
}
const CELL = 80
// Identity of a failure cause: quantised region centre + cause (not names).
export function causeKey(rf) {
  if (!rf?.region || !rf.cause) return null
  const r = rf.region
  const cx = Math.round((r.x + r.w / 2) / CELL), cy = Math.round((r.y + r.h / 2) / CELL)
  return rf.cause + '@' + cx + ',' + cy
}

export class Task {
  constructor(budget = {}, clock = () => performance.now()) {
    this.budget = { max_iterations: 5, max_candidates: 6, time_ms: 15 * 60 * 1000, max_fixes_per_cause: 2, ...budget }
    this.clock = clock
    this.t0 = clock()
    this.state = 'CONCEPT'
    this.iterations = 0 // EXECUTE entries
    this.candidates = new Set()
    this.fixes = {} // causeKey -> number of same-candidate fixes (DIAGNOSE -> PLAN)
    this.lastCause = null
    this.history = [{ state: 'CONCEPT', at_ms: 0 }]
  }
  elapsed() { return Math.round(this.clock() - this.t0) }
  // Returns { ok } or { ok:false, reason }; mutates only when ok.
  enter(to, info = {}) {
    if (TERMINAL.includes(this.state)) return { ok: false, reason: 'task is terminal (' + this.state + ')' }
    if (!NEXT[this.state].includes(to)) return { ok: false, reason: 'transition ' + this.state + ' -> ' + to + ' is not allowed' }
    if (!TERMINAL.includes(to) && this.elapsed() > this.budget.time_ms) return { ok: false, reason: 'time budget exhausted (' + this.budget.time_ms + ' ms)' }
    if (to === 'EXECUTE' && this.iterations >= this.budget.max_iterations) return { ok: false, reason: 'max iterations reached (' + this.budget.max_iterations + ')' }
    if (to === 'PLAN') {
      const id = info.candidate_id
      if (id && !this.candidates.has(id) && this.candidates.size >= this.budget.max_candidates) return { ok: false, reason: 'max candidates reached (' + this.budget.max_candidates + ')' }
      // Revising after a diagnosis is a same-cause fix (L1/L2). A cold restart goes through CONCEPT.
      if (this.state === 'DIAGNOSE' && this.lastCause) {
        const n = this.fixes[this.lastCause] ?? 0
        if (n >= this.budget.max_fixes_per_cause) return { ok: false, reason: 'max fixes for cause ' + this.lastCause + ' reached (' + n + '/' + this.budget.max_fixes_per_cause + '); return to CONCEPT with a different strategy' }
        this.fixes[this.lastCause] = n + 1
      }
      if (id) this.candidates.add(id)
    }
    if (to === 'EXECUTE') this.iterations++
    if (to === 'DIAGNOSE') this.lastCause = causeKey(info.routing_failure)
    this.state = to
    this.history.push({ state: to, at_ms: this.elapsed() })
    return { ok: true }
  }
  // Resume from a snapshot: elapsed time and counters of the earlier segment still count.
  restore(sn) {
    this.state = TERMINAL.includes(sn.state) ? 'DIAGNOSE' : sn.state
    this.iterations = sn.iterations
    this.candidates = new Set(sn.candidates)
    this.fixes = sn.fixes ?? {}
    this.lastCause = sn.lastCause ?? null
    this.t0 = this.clock() - sn.elapsed_ms
  }
  snapshot() {
    return { lastCause: this.lastCause, state: this.state, iterations: this.iterations, candidates: [...this.candidates], fixes: this.fixes, elapsed_ms: this.elapsed(), budget: this.budget }
  }
}
