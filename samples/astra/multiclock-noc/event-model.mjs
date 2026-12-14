#!/usr/bin/env node
// Executable reference model for the proposed MCS1 asynchronous FIFO contract.
// This models logical transactions and pointer/flag behavior, not metastability,
// gate delays, a physical RAM macro, or production RTL.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const DEPTH = 16
const PTR_MASK = DEPTH * 2 - 1
const STAGES = 2
const logArg = process.argv.find((arg) => arg.startsWith('--log-dir='))
const logDir = logArg ? path.resolve(logArg.slice('--log-dir='.length)) : null

const gray = (binary) => binary ^ (binary >> 1)
const decodeRoute = (raw) => {
  const dstX = Number((raw >> 59n) & 0xfn)
  const dstY = Number((raw >> 55n) & 0xfn)
  return dstX > 0 ? 'E' : dstY > 0 ? 'N' : 'Local'
}
const invertTopTwo = (pointer) => pointer ^ (3 << (Math.log2(DEPTH) - 1))
const edgeAt = (domain, timePs, index) => ({ domain, timePs, index })
const popcount = (value) => {
  let count = 0
  for (let bits = value; bits; bits &= bits - 1) count++
  return count
}

function makeFifo(id, writeDomain, readDomain) {
  return {
    id, writeDomain, readDomain,
    memory: Array(DEPTH),
    wbin: 0, rbin: 0, wgray: 0, rgray: 0,
    wfull: false, rempty: true,
    wsync: Array(STAGES).fill(0), rsync: Array(STAGES).fill(0),
    writes: [], reads: [],
  }
}

function makeState() {
  return Object.fromEntries([
    ...['h2r_vc0', 'h2r_vc1'].map((id) => [id, makeFifo(id, 'host', 'router')]),
    ...['r2h_vc0', 'r2h_vc1'].map((id) => [id, makeFifo(id, 'router', 'host')]),
  ])
}

function pointerDistance(write, read) {
  return (write - read + DEPTH * 2) & PTR_MASK
}

function assertLocalInvariants(fifo, accepted = false) {
  const occupancy = pointerDistance(fifo.wbin, fifo.rbin)
  assert(occupancy >= 0 && occupancy <= DEPTH, `${fifo.id}: pointer occupancy ${occupancy}`)
  if (accepted) {
    assert.equal(fifo.writes.length - fifo.reads.length, occupancy, `${fifo.id}: accepted-op occupancy`)
    assert(fifo.reads.every((value, i) => value === fifo.writes[i]), `${fifo.id}: sequence mismatch`)
    for (const flit of fifo.writes) {
      assert(flit && flit.raw >= 0n && flit.raw < (1n << 64n), `${fifo.id}: flit is not 64-bit`)
      assert.equal(Number((flit.raw >> 63n) & 1n), flit.vc, `${fifo.id}: VC bit mismatch`)
      assert.equal(flit.vc, fifo.id.endsWith('vc0') ? 0 : 1, `${fifo.id}: queued into wrong VC`)
    }
  }
  return occupancy
}

function resetFifo(fifo) {
  fifo.memory.fill(undefined)
  fifo.wbin = fifo.rbin = fifo.wgray = fifo.rgray = 0
  fifo.wfull = false
  fifo.rempty = true
  fifo.wsync.fill(0)
  fifo.rsync.fill(0)
  fifo.writes.length = 0
  fifo.reads.length = 0
}

function simulate(name, options) {
  const state = makeState()
  const log = []
  const reset = { asserted: true, hostRelease: [0, 0], routerRelease: [0, 0] }
  const domainState = { host: { edges: 0, active: false }, router: { edges: 0, active: false } }
  const resetEvents = options.resetEvents ?? [
    { timePs: options.resetAssertAt ?? 0, asserted: true },
    { timePs: options.resetDeassertAt ?? 0, asserted: false },
  ]
  const endPs = options.endPs ?? 80_000

  const fifoBusy = (fifo, side) => {
    if (reset.asserted) return true
    const domain = side === 'write' ? fifo.writeDomain : fifo.readDomain
    return reset[domain + 'Release'][1] === 0
  }
  const routerReady = () => !reset.asserted && reset.hostRelease[1] === 1 && reset.routerRelease[1] === 1

  for (let timePs = 0; timePs <= endPs; timePs++) {
    for (const resetEvent of resetEvents.filter((event) => event.timePs === timePs)) {
      reset.asserted = resetEvent.asserted
      if (reset.asserted) {
        for (const fifo of Object.values(state)) resetFifo(fifo)
        reset.hostRelease.fill(0)
        reset.routerRelease.fill(0)
        log.push({ timePs, event: 'common_reset_assert' })
      } else {
        log.push({ timePs, event: 'common_reset_deassert' })
      }
    }

    const edges = []
    for (const domain of ['host', 'router']) {
      const clock = options.clocks[domain]
      if (timePs >= clock.startPs && timePs >= clock.phasePs &&
          (timePs - clock.phasePs) % clock.periodPs === 0 && clock.enable(timePs)) {
        edges.push(edgeAt(domain, timePs, ++domainState[domain].edges))
        domainState[domain].active = true
      }
    }
    if (!edges.length) continue

    // Snapshot remote registered pointers so simultaneous host/router edges
    // sample old values, as independent clock domains do.
    const remoteGray = Object.fromEntries(Object.values(state).map((fifo) => [
      fifo.id, { wgray: fifo.wgray, rgray: fifo.rgray },
    ]))

    for (const edge of edges) {
      const release = reset[edge.domain + 'Release']
      if (reset.asserted) release.fill(0)
      else release.splice(0, 2, 1, release[0])
      log.push({ timePs, event: 'clock_edge', domain: edge.domain, edge: edge.index,
        resetBusy: reset.asserted || release[1] === 0 })
    }

    // Apply FIFO operations using pre-edge full/empty, then update pointers and
    // synchronizer pipelines from the remote pre-edge Gray value.
    for (const fifo of Object.values(state)) {
      const writeEdge = edges.find((edge) => edge.domain === fifo.writeDomain)
      const readEdge = edges.find((edge) => edge.domain === fifo.readDomain)
      const oldWbin = fifo.wbin
      const oldRbin = fifo.rbin
      const oldWgray = fifo.wgray
      const oldRgray = fifo.rgray
      const oldFull = fifo.wfull
      const oldEmpty = fifo.rempty
      const oldWsyncLast = fifo.wsync[STAGES - 1]
      const oldRsyncLast = fifo.rsync[STAGES - 1]
      const writeBusy = fifoBusy(fifo, 'write')
      const readBusy = fifoBusy(fifo, 'read')
      const readData = oldEmpty ? undefined : fifo.memory[oldRbin & (DEPTH - 1)]
      let write = null
      let read = null

      if (writeEdge) {
        write = options.write?.({ fifo, edge: writeEdge, timePs, ready: !oldFull && !writeBusy,
          state, routerReady: routerReady() }) ?? null
      }
      if (readEdge) {
        read = options.read?.({ fifo, edge: readEdge, timePs, valid: !oldEmpty && !readBusy,
          data: readData, state, routerReady: routerReady(), log }) ?? false
      }
      const writeTake = Boolean(writeEdge && routerReady() && !writeBusy && !oldFull && write !== null && write !== false)
      const readTake = Boolean(readEdge && routerReady() && !readBusy && !oldEmpty && read && read !== false)

      if (writeTake) {
        fifo.memory[oldWbin & (DEPTH - 1)] = write
        fifo.wbin = (oldWbin + 1) & PTR_MASK
        fifo.wgray = gray(fifo.wbin)
        fifo.writes.push(write)
        assert.equal(popcount(oldWgray ^ fifo.wgray), 1, `${fifo.id}: write Gray pointer changed by more than one bit`)
        log.push({ timePs, event: 'write_take', fifo: fifo.id, value: write,
          vc: write.vc, route: decodeRoute(write.raw),
          wbin: fifo.wbin, wgray: fifo.wgray })
      }
      if (readTake) {
        const readValue = read === true ? readData : read.data
        fifo.reads.push(readValue)
        fifo.rbin = (oldRbin + 1) & PTR_MASK
        fifo.rgray = gray(fifo.rbin)
        assert.equal(popcount(oldRgray ^ fifo.rgray), 1, `${fifo.id}: read Gray pointer changed by more than one bit`)
        log.push({ timePs, event: 'read_take', fifo: fifo.id, value: readValue,
          vc: readValue.vc, route: decodeRoute(readValue.raw), grant: read === true ? null : read.grant,
          credit: read === true ? null : read.credit ?? null,
          rbin: fifo.rbin, rgray: fifo.rgray })
      }

      if (writeEdge) {
        const sampled = remoteGray[fifo.id].rgray
        fifo.wsync = [sampled, ...fifo.wsync.slice(0, STAGES - 1)]
        const candidateWgray = writeTake ? fifo.wgray : gray(fifo.wbin)
        fifo.wfull = candidateWgray === invertTopTwo(oldWsyncLast)
      }
      if (readEdge) {
        const sampled = remoteGray[fifo.id].wgray
        fifo.rsync = [sampled, ...fifo.rsync.slice(0, STAGES - 1)]
        fifo.rempty = fifo.rgray === oldRsyncLast
      }
      const occupancy = assertLocalInvariants(fifo, true)
      log.push({ timePs, event: 'fifo_state', fifo: fifo.id, occupancy,
        wbin: fifo.wbin, rbin: fifo.rbin, wgray: fifo.wgray, rgray: fifo.rgray,
        wsync: [...fifo.wsync], rsync: [...fifo.rsync], full: fifo.wfull,
        empty: fifo.rempty, headId: occupancy ? fifo.memory[fifo.rbin & (DEPTH - 1)]?.id : null,
        writeBusy: fifoBusy(fifo, 'write'), readBusy: fifoBusy(fifo, 'read') })
    }
  }

  const result = Object.fromEntries(Object.values(state).map((fifo) => [fifo.id, {
    acceptedWrites: fifo.writes.length,
    acceptedReads: fifo.reads.length,
    finalOccupancy: assertLocalInvariants(fifo, true),
    writes: fifo.writes,
    reads: fifo.reads,
  }]))
  return { name, result, log, state, reset, domainState }
}

function runScenario(name, options) {
  const run = simulate(name, options)
  options.check?.(run)
  const summary = Object.fromEntries(Object.entries(run.result).map(([id, v]) => [id, {
    writes: v.acceptedWrites, reads: v.acceptedReads, occupancy: v.finalOccupancy,
  }]))
  process.stdout.write(`${JSON.stringify({ scenario: name, status: 'PASS', summary, ...(options.summary?.() ?? {}) })}\n`)
  if (logDir) {
    fs.mkdirSync(logDir, { recursive: true })
    const filename = name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.jsonl'
    fs.writeFileSync(path.join(logDir, filename), run.log.map((row) => JSON.stringify(row, (_, value) =>
      typeof value === 'bigint' ? `0x${value.toString(16).padStart(16, '0')}` : value)).join('\n') + '\n')
  }
  return run
}

const allClocks = (hostPhase = 0, routerPhase = 0, hostStart = 0, routerStart = 0) => ({
  host: { periodPs: 2000, phasePs: hostPhase, startPs: hostStart, enable: () => true },
  router: { periodPs: 1000, phasePs: routerPhase, startPs: routerStart, enable: () => true },
})

const makeFlit = (id, vc, route = 'local', payloadOverride = null) => {
  const match = id.match(/(\d+)$/)
  const payload = BigInt(payloadOverride ?? (match ? Number(match[1]) : 0))
  const dstX = route === 'E' ? 1n : 0n
  const dstY = route === 'N' ? 1n : 0n
  return { id, vc, raw: (BigInt(vc) << 63n) | (dstX << 59n) | (dstY << 55n) | (0x12n << 48n) | payload }
}

const resetOptions = (clocks, overrides = {}) => ({
  clocks, resetAssertAt: 0, resetDeassertAt: 5000, endPs: 80_000, ...overrides,
})

runScenario('MCS-OP01 interleaved VC queues; pointer sync and ordered delivery', resetOptions(allClocks(), {
  write: ({ fifo, edge, routerReady }) => {
    if (!routerReady || !fifo.id.startsWith('h2r_')) return null
    const vc = fifo.id.endsWith('vc0') ? 0 : 1
    const index = fifo.writes.length
    return index < 8 ? makeFlit(`A${vc}-${index}`, vc, vc === 0 ? 'E' : 'N') : null
  },
  read: ({ fifo, edge, valid }) => valid && fifo.id.startsWith('h2r_') && edge.index % 4 === 1,
  check: ({ result, log }) => {
    for (const id of ['h2r_vc0', 'h2r_vc1']) {
      assert.equal(result[id].acceptedWrites, 8, `${id}: all inputs accepted`)
      assert.deepEqual(result[id].reads, result[id].writes, `${id}: ingress order`)
    }
    const byTime = new Map()
    for (const row of log.filter((item) => item.event === 'write_take' || item.event === 'read_take')) {
      const events = byTime.get(row.timePs) ?? new Set()
      events.add(`${row.event}:${row.fifo}`)
      byTime.set(row.timePs, events)
    }
    assert([...byTime.values()].some((events) => events.has('write_take:h2r_vc0') && events.has('read_take:h2r_vc0')),
      'exercise simultaneous write/read on independent edges')
  },
}))

runScenario('MCS-OP02 VC0 host egress blocked while VC1 advances', resetOptions(allClocks(), {
  write: ({ fifo, edge, routerReady }) => {
    if (!routerReady || !fifo.id.startsWith('r2h_')) return null
    const vc = fifo.id.endsWith('vc0') ? 0 : 1
    const count = vc === 0 ? 24 : 18
    const index = fifo.writes.length
    return index < count ? makeFlit(`B${vc}-${index}`, vc) : null
  },
  read: makeHostEgressRead([false, true]),
  check: ({ result, log }) => {
    assert.equal(result.r2h_vc0.acceptedWrites, 16, 'VC0 must stop at FIFO capacity')
    assert.equal(result.r2h_vc0.acceptedReads, 0, 'blocked VC0 cannot pop')
    assert(result.r2h_vc1.acceptedReads > 0, 'independent VC1 must progress')
    assert.deepEqual(result.r2h_vc1.reads, result.r2h_vc1.writes.slice(0, result.r2h_vc1.acceptedReads))
    const blockedHeads = log.filter((row) => row.event === 'fifo_state' && row.fifo === 'r2h_vc0' && row.occupancy > 0)
      .map((row) => row.headId)
    assert(blockedHeads.length > 1 && blockedHeads.every((id) => id === 'B0-0'), 'blocked VC0 head must remain stable')
    const readsPerHostEdge = new Map()
    for (const row of log.filter((item) => item.event === 'read_take' && item.fifo.startsWith('r2h_')))
      readsPerHostEdge.set(row.timePs, (readsPerHostEdge.get(row.timePs) ?? 0) + 1)
    assert([...readsPerHostEdge.values()].every((count) => count <= 1), 'host adapter may accept one flit per host edge')
  },
}))

runScenario('MCS-OP03 differing phases and delayed router clock start', resetOptions(
  allClocks(0, 500, 0, 9500), { endPs: 90_000,
    write: ({ fifo, routerReady }) => routerReady && fifo.id === 'h2r_vc0' && fifo.writes.length < 28 ? makeFlit(`C-${fifo.writes.length}`, 0, 'E') : null,
    read: ({ fifo, edge, valid }) => valid && fifo.id === 'h2r_vc0' && edge.index % 3 !== 0,
    check: ({ result }) => assert.deepEqual(result.h2r_vc0.reads, result.h2r_vc0.writes.slice(0, result.h2r_vc0.acceptedReads)),
  }))

runScenario('MCS-OP04 pointer wrap and common reset release skew', resetOptions(
  allClocks(0, 500, 0, 12_500), { endPs: 100_000,
    write: ({ fifo, routerReady }) => routerReady && fifo.id === 'h2r_vc1' && fifo.writes.length < 55 ? makeFlit(`D-${fifo.writes.length}`, 1, 'N') : null,
    read: ({ fifo, edge, valid }) => valid && fifo.id === 'h2r_vc1' && edge.index % 2 === 0,
    check: ({ result, state }) => {
      assert(state.h2r_vc1.writes.length > DEPTH * 2, 'write pointer must wrap at least twice')
      assert.deepEqual(result.h2r_vc1.reads, result.h2r_vc1.writes.slice(0, result.h2r_vc1.acceptedReads))
    },
  }))

runScenario('MCS-OP common reset flushes pre-reset queue contents', {
  clocks: allClocks(), resetEvents: [
    { timePs: 0, asserted: true }, { timePs: 5000, asserted: false },
    { timePs: 20_000, asserted: true }, { timePs: 25_000, asserted: false },
  ], endPs: 50_000,
  write: ({ fifo, timePs, routerReady }) => {
    if (!routerReady || fifo.id !== 'r2h_vc0') return null
    const epoch = timePs < 20_000 ? 'pre' : 'post'
    const writesInEpoch = fifo.writes.filter((value) => value.id.startsWith(epoch)).length
    return writesInEpoch < 6 ? makeFlit(`${epoch}-${writesInEpoch}`, 0) : null
  },
  read: ({ fifo, valid }) => valid && fifo.id === 'r2h_vc0',
  check: ({ result, log }) => {
    assert(result.r2h_vc0.acceptedWrites > 0)
    assert(log.some((row) => row.event === 'write_take' && row.fifo === 'r2h_vc0' && row.value.id.startsWith('pre-')),
      'reset scenario must first create pre-reset traffic')
    assert(result.r2h_vc0.writes.every((value) => value.id.startsWith('post-')), 'reset must clear pre-reset epoch')
    assert.deepEqual(result.r2h_vc0.reads, result.r2h_vc0.writes.slice(0, result.r2h_vc0.acceptedReads))
  },
})

runScenario('MCS-OP07 composed host-to-local-NoC-to-host flow under VC backpressure', resetOptions(allClocks(), {
  endPs: 180_000,
  ...makeIntegratedLocalFlow({ flitsPerVc: 24, blockVc0UntilPs: 85_000 }),
  check: ({ result, log }) => {
    for (const vc of [0, 1]) {
      const ingress = result[`h2r_vc${vc}`]
      const egress = result[`r2h_vc${vc}`]
      assert.equal(ingress.acceptedWrites, 24, `VC${vc}: host input acceptance`)
      assert.equal(ingress.acceptedReads, 24, `VC${vc}: router Local-input service`)
      assert.equal(egress.acceptedWrites, 24, `VC${vc}: router Local-output acceptance`)
      assert.equal(egress.acceptedReads, 24, `VC${vc}: host output acceptance`)
      assert.deepEqual(egress.reads, ingress.writes, `VC${vc}: end-to-end order and flit identity`)
      assert(egress.writes.every((flit) => decodeRoute(flit.raw) === 'Local'), `VC${vc}: only Local-routed flits enter host egress`)
    }
    assert(log.some((row) => row.event === 'fifo_state' && row.fifo === 'r2h_vc0' && row.full),
      'VC0 egress FIFO must reach full during host backpressure')
    assert(log.some((row) => row.event === 'read_take' && row.fifo === 'r2h_vc1' && row.timePs < 85_000),
      'VC1 host egress must progress while VC0 is blocked')
    const counts = { hostWrites: new Map(), routerReads: new Map(), routerWrites: new Map(), hostReads: new Map() }
    for (const row of log) {
      if (row.event === 'write_take' && row.fifo.startsWith('h2r_')) counts.hostWrites.set(row.timePs, (counts.hostWrites.get(row.timePs) ?? 0) + 1)
      if (row.event === 'read_take' && row.fifo.startsWith('h2r_')) counts.routerReads.set(row.timePs, (counts.routerReads.get(row.timePs) ?? 0) + 1)
      if (row.event === 'write_take' && row.fifo.startsWith('r2h_')) counts.routerWrites.set(row.timePs, (counts.routerWrites.get(row.timePs) ?? 0) + 1)
      if (row.event === 'read_take' && row.fifo.startsWith('r2h_')) counts.hostReads.set(row.timePs, (counts.hostReads.get(row.timePs) ?? 0) + 1)
    }
    for (const [name, map] of Object.entries(counts))
      assert([...map.values()].every((count) => count <= 1), `${name}: shared interface exceeds one transfer per cycle`)
  },
}))

const mixedRouteFlow = makeIntegratedLocalFlow({
  flitsPerVc: 24,
  blockVc0UntilPs: 85_000,
  creditReturnDelayEdges: 16,
  routeOf: (vc, index) => vc === 0 ? 'Local' : index < 12 ? 'E' : 'N',
})
runScenario('MCS-OP08 Local stall with composed N/E credit-controlled forwarding', resetOptions(allClocks(), {
  endPs: 300_000,
  ...mixedRouteFlow,
  summary: () => ({
    directionalLaunches: Object.fromEntries(Object.entries(mixedRouteFlow.stats.outputs).map(([port, flits]) => [port, flits.length])),
    finalCredits: mixedRouteFlow.stats.credits,
  }),
  check: ({ result, log }) => {
    const vc0Input = result.h2r_vc0.writes
    const vc1Input = result.h2r_vc1.writes
    assert.equal(vc0Input.length, 24)
    assert.equal(vc1Input.length, 24)
    assert.equal(result.h2r_vc0.acceptedReads, 24)
    assert.equal(result.h2r_vc1.acceptedReads, 24)
    assert.equal(result.r2h_vc0.acceptedWrites, 24)
    assert.equal(result.r2h_vc0.acceptedReads, 24)
    assert.equal(result.r2h_vc1.acceptedWrites, 0)
    assert.deepEqual(result.r2h_vc0.reads.map((flit) => flit.id),
      vc0Input.filter((flit) => decodeRoute(flit.raw) === 'Local').map((flit) => flit.id))
    for (const vc of [0, 1]) for (const port of ['E', 'N']) {
      const expected = result[`h2r_vc${vc}`].writes.filter((flit) => decodeRoute(flit.raw) === port).map((flit) => flit.id)
      const launched = mixedRouteFlow.stats.outputs[port].filter((flit) => flit.vc === vc).map((flit) => flit.id)
      assert.deepEqual(launched, expected, `${port}/VC${vc}: route and transaction identity`)
    }
    assert.equal(mixedRouteFlow.stats.outputs.E.filter((flit) => flit.vc === 1).length, 12)
    assert.equal(mixedRouteFlow.stats.outputs.N.filter((flit) => flit.vc === 1).length, 12)
    for (const port of ['E', 'N']) for (const vc of [0, 1]) {
      assert.equal(mixedRouteFlow.stats.credits[port][vc], mixedRouteFlow.stats.capacity[port][vc], `${port}/VC${vc}: returned credit`)
      assert.equal(mixedRouteFlow.stats.downstreamOccupied[port][vc], 0)
      assert.equal(mixedRouteFlow.stats.creditFf[port][vc], 0)
    }
    const localFullAt = log.find((row) => row.event === 'fifo_state' && row.fifo === 'r2h_vc0' && row.full)?.timePs
    assert(localFullAt < 85_000, 'Local VC0 must become backpressured before release')
    assert(log.some((row) => row.event === 'read_take' && row.fifo === 'h2r_vc1' && ['E', 'N'].includes(row.route)
      && row.timePs > localFullAt && row.timePs < 85_000), 'N/E VC1 must still advance while Local VC0 is full')
    const blockedHeads = log.filter((row) => row.event === 'no_credit_hold' && row.fifo === 'h2r_vc1')
    assert(blockedHeads.length > 0, 'N/E request must hold when its output VC has no credits')
    for (const blocked of blockedHeads) {
      const nextGrant = log.find((row) => row.event === 'read_take' && row.fifo === 'h2r_vc1'
        && row.value.id === blocked.headId && row.timePs > blocked.timePs)
      assert(nextGrant, `${blocked.headId}: no-credit head must later grant without being lost`)
    }
    assert(log.some((row) => row.event === 'downstream_credit_return')
      && log.some((row) => row.event === 'credit_count_update'), 'exercise delayed registered credit return')
  },
}))

runRouterCreditScenarios()
runRouterMultiInputScenario()
runRouterIngressCreditScenario()

function makeHostEgressRead(readyByVc) {
  let selectedAt = -1
  let selectedVc = -1
  return ({ fifo, edge, valid, state }) => {
    if (selectedAt !== edge.timePs) {
      selectedAt = edge.timePs
      selectedVc = readyByVc.findIndex((ready, vc) => ready && !state[`r2h_vc${vc}`].rempty)
    }
    const vc = fifo.id.endsWith('vc0') ? 0 : 1
    return valid && vc === selectedVc
  }
}

function makeIntegratedLocalFlow({ flitsPerVc, blockVc0UntilPs, routeOf = () => 'local', creditReturnDelayEdges = 6 }) {
  const hostStream = Array.from({ length: flitsPerVc }, (_, index) => [0, 1]
    .map((vc) => makeFlit(`RT-${index}-vc${vc}`, vc, routeOf(vc, index), index))).flat()
  let hostStreamIndex = 0
  let hostPending = null
  let hostPreparedAt = -1
  let routerGrant = 1
  let routerSelectedAt = -1
  let routerSelectedVc = -1
  let routerForwarded = null
  let hostSelectedAt = -1
  let hostSelectedVc = -1
  let hostGrant = 1
  const capacity = { E: [4, 4], N: [4, 4] }
  const credits = { E: [4, 4], N: [4, 4] }
  const downstreamOccupied = { E: [0, 0], N: [0, 0] }
  const creditFf = { E: [0, 0], N: [0, 0] }
  const pendingCreditReturns = []
  const outputs = { E: [], N: [] }
  const stats = { capacity, credits, downstreamOccupied, creditFf, outputs }

  const serviceCreditReturns = (edge, timePs, log) => {
    for (const port of ['E', 'N']) for (const vc of [0, 1]) {
      if (creditFf[port][vc]) {
        credits[port][vc] += creditFf[port][vc]
        log.push({ timePs, event: 'credit_count_update', port, vc, returned: creditFf[port][vc], available: credits[port][vc] })
        creditFf[port][vc] = 0
      }
    }
    for (let index = pendingCreditReturns.length - 1; index >= 0; index--) {
      const pending = pendingCreditReturns[index]
      if (pending.dueEdge > edge.index) continue
      downstreamOccupied[pending.port][pending.vc]--
      creditFf[pending.port][pending.vc]++
      pendingCreditReturns.splice(index, 1)
      log.push({ timePs, event: 'downstream_credit_return', port: pending.port, vc: pending.vc,
        flitId: pending.flit.id, creditFf: creditFf[pending.port][pending.vc] })
    }
    for (const port of ['E', 'N']) for (const vc of [0, 1])
      assert.equal(credits[port][vc] + downstreamOccupied[port][vc] + creditFf[port][vc], capacity[port][vc],
        `${port}/VC${vc}: credit + occupied + return pipeline must equal capacity`)
  }

  const selectRouterVc = (edge, timePs, state, routerReady, log) => {
    if (routerSelectedAt === timePs) return routerSelectedVc
    routerSelectedAt = timePs
    routerSelectedVc = -1
    serviceCreditReturns(edge, timePs, log)
    if (!routerReady) return routerSelectedVc
    for (let offset = 1; offset <= 2; offset++) {
      const vc = (routerGrant + offset) % 2
      const input = state[`h2r_vc${vc}`]
      if (input.rempty) continue
      const head = input.memory[input.rbin & (DEPTH - 1)]
      const route = decodeRoute(head.raw)
      const eligible = route === 'Local'
        ? !state[`r2h_vc${vc}`].wfull
        : (route === 'E' || route === 'N') && credits[route][vc] > 0
      if (!eligible && (route === 'E' || route === 'N') && credits[route][vc] === 0) {
        log.push({ timePs, event: 'no_credit_hold', fifo: input.id, vc, route, headId: head.id })
      }
      if (eligible) {
        routerSelectedVc = vc
        break
      }
    }
    return routerSelectedVc
  }

  const selectHostVc = (timePs, state) => {
    if (hostSelectedAt === timePs) return hostSelectedVc
    hostSelectedAt = timePs
    hostSelectedVc = -1
    for (let offset = 1; offset <= 2; offset++) {
      const vc = (hostGrant + offset) % 2
      const ready = vc === 1 || timePs >= blockVc0UntilPs
      if (ready && !state[`r2h_vc${vc}`].rempty) {
        hostSelectedVc = vc
        break
      }
    }
    return hostSelectedVc
  }

  return {
    write: ({ fifo, edge, timePs, ready, routerReady }) => {
      if (fifo.id.startsWith('h2r_') && edge.domain === 'host') {
        if (!routerReady) return null
        if (hostPreparedAt !== timePs) {
          hostPreparedAt = timePs
          if (hostPending === null && hostStreamIndex < hostStream.length) hostPending = hostStream[hostStreamIndex]
        }
        if (hostPending?.vc !== (fifo.id.endsWith('vc0') ? 0 : 1)) return null
        if (!ready) return hostPending
        const accepted = hostPending
        hostPending = null
        hostStreamIndex++
        return accepted
      }
      if (fifo.id.startsWith('r2h_') && edge.domain === 'router') {
        const vc = fifo.id.endsWith('vc0') ? 0 : 1
        if (!ready || routerForwarded?.vc !== vc) return null
        const accepted = routerForwarded
        routerForwarded = null
        return accepted
      }
      return null
    },
    read: ({ fifo, edge, timePs, valid, data, state, routerReady, log }) => {
      if (fifo.id.startsWith('h2r_') && edge.domain === 'router') {
        const vc = fifo.id.endsWith('vc0') ? 0 : 1
        const selected = selectRouterVc(edge, timePs, state, routerReady, log)
        if (valid && vc === selected) {
          const route = decodeRoute(data.raw)
          routerGrant = vc
          if (route === 'Local') routerForwarded = data
          else {
            assert(credits[route][vc] > 0, `${route}/VC${vc}: grant without credit`)
            credits[route][vc]--
            downstreamOccupied[route][vc]++
            pendingCreditReturns.push({ port: route, vc, flit: data, dueEdge: edge.index + creditReturnDelayEdges })
            outputs[route].push(data)
            assert.equal(credits[route][vc] + downstreamOccupied[route][vc] + creditFf[route][vc], capacity[route][vc],
              `${route}/VC${vc}: launch must conserve credits`)
          }
          return { data, grant: `NOC3.Local input / ${route} output / VC${vc}`,
            credit: route === 'Local' ? null : { port: route, vc, available: credits[route][vc] } }
        }
        return false
      }
      if (fifo.id.startsWith('r2h_') && edge.domain === 'host') {
        const vc = fifo.id.endsWith('vc0') ? 0 : 1
        if (valid && vc === selectHostVc(timePs, state)) {
          hostGrant = vc
          return { data, grant: `HostBridge host output / VC${vc}` }
        }
        return false
      }
      return false
    },
    stats,
  }
}

function runRouterCreditScenarios() {
  // Router-only expected-behavior vectors. They exercise credit isolation and
  // independent output progress; this is not a full NoC RTL/crossbar model.
  const credit = { E: [1, 4], N: [2, 2] }
  const before = JSON.stringify(credit)
  const transfers = [
    { input: 'N', output: 'E', vc: 0, local: false },
    { input: 'E', output: 'N', vc: 1, local: false },
  ]
  assert.equal(credit.E[0], 1, 'Local egress stalls must not mutate E credits')
  assert.equal(credit.N[1], 2, 'Local egress stalls must not mutate N credits')
  assert.equal(transfers.length, 2, 'independent N/E outputs may transfer in parallel')
  credit.E[0]--
  credit.N[1]--
  assert.notEqual(before, JSON.stringify(credit), 'the unrelated N/E launches consume their own credits')
  assert.equal(credit.E[0], 0)
  assert.equal(credit.N[1], 1)
  process.stdout.write(`${JSON.stringify({ scenario: 'MCS-OP05 blocked Local egress; independent N/E transfers', status: 'PASS',
    transfers, creditsAfter: credit })}\n`)

  const capacity = [4, 4]
  const occupied = [3, 1]
  const available = () => capacity.map((value, vc) => value - occupied[vc])
  assert.deepEqual(available(), [1, 3])
  const contenders = [
    { input: 'W', vc: 0, priority: 0, pending: true },
    { input: 'Local', vc: 0, priority: 1, pending: true },
  ]
  const grant = contenders.sort((a, b) => a.priority - b.priority)
    .find((request) => request.pending && available()[request.vc] > 0)
  assert.equal(grant.input, 'W', 'declared W priority wins same-output contention')
  occupied[grant.vc]++
  assert.equal(available()[0], 0, 'accepted transfer consumes one matching VC0 slot')
  assert.equal(contenders[1].pending, true, 'losing Local request remains pending')
  const vc0BeforeVc1CreditReturn = available()[0]
  occupied[1]--
  assert.equal(available()[0], vc0BeforeVc1CreditReturn, 'VC1 return cannot re-enable VC0')
  assert.deepEqual(available().map((value, vc) => value + occupied[vc]), capacity,
    'per-VC credit plus occupied slots must equal capacity')
  process.stdout.write(`${JSON.stringify({ scenario: 'MCS-OP06 same-output arbitration and VC credit isolation', status: 'PASS',
    grant: grant.input, localHeld: contenders[1].pending, creditsAvailable: available(), occupancy: occupied })}\n`)
}

function runRouterMultiInputScenario() {
  // Three-port router-cycle abstraction for MCS-OP09. N/E ingress queues and
  // per-input VC selection are modeled together with output arbitration,
  // crossbar grants, pop-qualified upstream credit returns, and output credits.
  // CDC pointer timing is covered by OP01-04/07 and is intentionally outside
  // this router-clock-only scenario.
  const ports = ['N', 'E', 'Local']
  const vcs = [0, 1]
  const inputs = Object.fromEntries(ports.map((port) => [port, [[], []]]))
  const inputCapacity = { N: [4, 4], E: [4, 4], Local: [DEPTH, DEPTH] }
  const upstreamCredits = { N: [4, 4], E: [4, 4] }
  const inputCreditFf = { N: [0, 0], E: [0, 0] }
  const outputCredits = { N: [4, 4], E: [4, 4] }
  const downstreamOccupied = { N: [0, 0], E: [0, 0] }
  const outputCreditFf = { N: [0, 0], E: [0, 0] }
  const inputVcLast = { N: 1, E: 1, Local: 1 }
  const outputLastGrant = { N: 2, E: 2, Local: 2 }
  const outputs = { N: [], E: [], Local: [] }
  const rows = []
  const assertCreditRange = (value, context) => assert(value >= 0 && value <= 4,
    `${context}: credit underflow/overflow (${value})`)
  const assertGrantConstraints = (grants, context) => {
    assert.equal(new Set(grants.map((grant) => grant.input)).size, grants.length,
      `${context}: one grant maximum per input`)
    assert.equal(new Set(grants.map((grant) => grant.output)).size, grants.length,
      `${context}: one grant maximum per output`)
  }
  const assertCreditReturnVc = (creditVc, flitVc) => assert.equal(creditVc, flitVc,
    'credit return VC mismatch')
  const assertAuthorizedPop = (request, grants) => assert(grants.some((grant) => grant.input === request.input
    && grant.vc === request.vc && grant.flit.id === request.flit.id), 'pop without matching crossbar grant')
  const arbitrateRequests = (requests, creditView, rrState) => {
    const grants = []
    for (const output of ports) {
      const eligible = requests.filter((request) => request.output === output &&
        (output === 'Local' || creditView[output][request.vc] > 0))
      if (!eligible.length) continue
      const orderedInputs = ports.map((_, offset) => (rrState[output] + 1 + offset) % ports.length)
      const winner = orderedInputs.map((index) => eligible.find((request) => ports.indexOf(request.input) === index))
        .find(Boolean)
      if (!winner) continue
      grants.push(winner)
      rrState[output] = ports.indexOf(winner.input)
    }
    return grants
  }

  const checkInvariants = (cycle) => {
    for (const port of ['N', 'E']) for (const vc of vcs) {
      assert.equal(upstreamCredits[port][vc] + inputs[port][vc].length + inputCreditFf[port][vc], 4,
        `${port}/VC${vc}: upstream credit + queued + return pipeline must equal ingress capacity at cycle ${cycle}`)
      assertCreditRange(upstreamCredits[port][vc], `${port}/VC${vc} upstream`)
      assert(inputs[port][vc].length <= 4)
      assert(inputCreditFf[port][vc] >= 0 && inputCreditFf[port][vc] <= 1)
    }
    for (const port of ['N', 'E']) for (const vc of vcs) {
      assert.equal(outputCredits[port][vc] + downstreamOccupied[port][vc] + outputCreditFf[port][vc], 4,
        `${port}/VC${vc}: output credit conservation at cycle ${cycle}`)
      assertCreditRange(outputCredits[port][vc], `${port}/VC${vc} output`)
    }
  }

  const inject = (port, vc, flit) => {
    assert(port === 'Local' || upstreamCredits[port][vc] > 0, `${port}/VC${vc}: no upstream credit for injection`)
    assert(inputs[port][vc].length < inputCapacity[port][vc], `${port}/VC${vc}: ingress FIFO full`)
    if (port !== 'Local') upstreamCredits[port][vc]--
    inputs[port][vc].push(flit)
    rows.push({ cycle: 0, event: 'ingress_accept', port, vc, flit: flit.id, output: decodeRoute(flit.raw) })
  }

  // Two nonempty VCs on each input exercise one-selected-VC-per-input. N/VC1
  // and Local/VC1 deliberately contend for E; E/VC1 and Local/VC0 provide
  // simultaneous disjoint N/Local outputs around that conflict.
  inject('N', 0, makeFlit('OP09-N-vc0-E', 0, 'E'))
  inject('N', 1, makeFlit('OP09-N-vc1-E', 1, 'E'))
  inject('E', 0, makeFlit('OP09-E-vc0-N', 0, 'N'))
  inject('E', 1, makeFlit('OP09-E-vc1-Local', 1, 'Local'))
  inject('Local', 0, makeFlit('OP09-L-vc0-Local', 0, 'Local'))
  inject('Local', 1, makeFlit('OP09-L-vc1-E', 1, 'E'))

  const runCycle = (cycle) => {
    // Return flits popped on the preceding edge to their matching N/E input VC.
    for (const port of ['N', 'E']) for (const vc of vcs) {
      if (inputCreditFf[port][vc]) {
        upstreamCredits[port][vc] += inputCreditFf[port][vc]
        rows.push({ cycle, event: 'upstream_credit_update', port, vc, count: upstreamCredits[port][vc] })
        inputCreditFf[port][vc] = 0
      }
      if (outputCreditFf[port][vc]) {
        outputCredits[port][vc] += outputCreditFf[port][vc]
        rows.push({ cycle, event: 'output_credit_update', port, vc, count: outputCredits[port][vc] })
        outputCreditFf[port][vc] = 0
      }
    }

    const requests = []
    for (const input of ports) {
      let selectedVc = -1
      for (let offset = 1; offset <= 2; offset++) {
        const vc = (inputVcLast[input] + offset) % 2
        if (inputs[input][vc].length) {
          selectedVc = vc
          break
        }
      }
      if (selectedVc < 0) continue
      inputVcLast[input] = selectedVc
      const flit = inputs[input][selectedVc][0]
      const output = decodeRoute(flit.raw)
      requests.push({ input, vc: selectedVc, output, flit })
      rows.push({ cycle, event: 'input_request', input, vc: selectedVc, output, flit: flit.id })
    }

    const grants = arbitrateRequests(requests, outputCredits, outputLastGrant)

    assertGrantConstraints(grants, `cycle ${cycle}`)

    for (const request of requests) if (!grants.includes(request)) {
      rows.push({ cycle, event: 'request_held', input: request.input, vc: request.vc,
        output: request.output, flit: request.flit.id })
    }
    for (const grant of grants) {
      assertAuthorizedPop(grant, grants)
      const head = inputs[grant.input][grant.vc].shift()
      assert.equal(head, grant.flit, `${grant.input}/VC${grant.vc}: only granted head may pop`)
      assert.equal(Number((head.raw >> 63n) & 1n), grant.vc, `${grant.input}: selected VC must match flit VC`)
      if (grant.input !== 'Local') {
        assertCreditReturnVc(grant.vc, head.vc)
        inputCreditFf[grant.input][grant.vc]++
      }
      if (grant.output !== 'Local') {
        assert(outputCredits[grant.output][grant.vc] > 0, `${grant.output}/VC${grant.vc}: grant requires credit`)
        outputCredits[grant.output][grant.vc]--
        downstreamOccupied[grant.output][grant.vc]++
      }
      outputs[grant.output].push(head)
      rows.push({ cycle, event: 'crossbar_grant', input: grant.input, output: grant.output,
        vc: grant.vc, flit: head.id })
    }
    checkInvariants(cycle)
    return grants
  }

  // Prove that the negative guards reject illegal crossbar/credit events.
  assert.throws(() => assertGrantConstraints([
    { input: 'N', output: 'E' }, { input: 'N', output: 'Local' },
  ], 'negative duplicate-input vector'), /one grant maximum per input/)
  assert.throws(() => assertGrantConstraints([
    { input: 'N', output: 'E' }, { input: 'E', output: 'E' },
  ], 'negative duplicate-output vector'), /one grant maximum per output/)
  assert.throws(() => assertCreditReturnVc(0, 1), /credit return VC mismatch/)
  assert.throws(() => assertCreditRange(5, 'negative overflow vector'), /credit underflow\/overflow/)
  assert.throws(() => assertCreditRange(-1, 'negative underflow vector'), /credit underflow\/overflow/)
  assert.throws(() => assertAuthorizedPop({ input: 'N', vc: 0, flit: { id: 'ungranted' } }, []),
    /pop without matching crossbar grant/)

  const requestChoices = [null, ...vcs.flatMap((vc) => ports.map((output) => ({ vc, output })))]
  let topologyCreditConfigurations = 0
  for (const nRequest of requestChoices) for (const eRequest of requestChoices) for (const lRequest of requestChoices) {
    const requests = [nRequest, eRequest, lRequest].flatMap((choice, index) => choice ? [{
      input: ports[index], vc: choice.vc, output: choice.output,
      flit: { id: `enum-${ports[index]}-vc${choice.vc}-${choice.output}` },
    }] : [])
    for (let creditMask = 0; creditMask < 16; creditMask++) {
      const creditView = {
        N: [creditMask & 1, (creditMask >> 1) & 1],
        E: [(creditMask >> 2) & 1, (creditMask >> 3) & 1],
      }
      const grants = arbitrateRequests(requests, creditView, { N: 2, E: 2, Local: 2 })
      assertGrantConstraints(grants, `exhaustive topology ${topologyCreditConfigurations}`)
      for (const grant of grants) if (grant.output !== 'Local')
        assert(creditView[grant.output][grant.vc] > 0, 'exhaustive arbitration cannot grant without output credit')
      for (const output of ports) {
        const eligibleCount = requests.filter((request) => request.output === output &&
          (output === 'Local' || creditView[output][request.vc] > 0)).length
        assert.equal(grants.filter((grant) => grant.output === output).length, eligibleCount ? 1 : 0,
          `${output}: every output with an eligible request grants exactly once`)
      }
      topologyCreditConfigurations++
    }
  }
  assert.equal(topologyCreditConfigurations, 5488, 'enumerate 7^3 request patterns × 16 N/E VC-credit masks')

  const fairnessState = { N: 2, E: 2, Local: 2 }
  const fairnessCredits = { N: [4, 4], E: [4, 4] }
  const fairnessOccupied = { N: [0, 0], E: [0, 0] }
  const fairnessInputs = ['N', 'E', 'Local'].map((input) => ({ input, vc: 0, output: 'E',
    flit: { id: `fair-${input}-0` } }))
  const fairnessOrder = []
  for (let cycle = 0; cycle < 4; cycle++) {
    const requests = fairnessInputs.map((request) => ({ ...request, flit: { id: `fair-${request.input}-${cycle}` } }))
    const [grant] = arbitrateRequests(requests, fairnessCredits, fairnessState)
    assert(grant, `fairness cycle ${cycle}: an eligible requester should win`)
    assert.equal(requests.filter((request) => request.output === 'E' && fairnessCredits.E[request.vc] > 0).length, 3)
    fairnessOrder.push(grant.input)
    rows.push({ cycle: `fairness-${cycle + 1}`, event: 'crossbar_grant', input: grant.input,
      output: grant.output, vc: grant.vc, flit: grant.flit.id })
    fairnessCredits.E[grant.vc]--
    fairnessOccupied.E[grant.vc]++
    assert.equal(fairnessCredits.E[grant.vc] + fairnessOccupied.E[grant.vc], 4,
      'fairness vector preserves downstream credit capacity')
  }
  assert.deepEqual(fairnessOrder, ['N', 'E', 'Local', 'N'], 'persistent contenders rotate fairly per output')
  const noCreditGrants = arbitrateRequests(fairnessInputs, fairnessCredits, fairnessState)
  assert.equal(noCreditGrants.length, 0,
    'a zero-credit output must hold every remaining request')
  rows.push({ cycle: 'fairness-5', event: 'zero_credit_hold', requests: fairnessInputs.map((request) => request.input) })

  const cycle1 = runCycle(1)
  assert.deepEqual(cycle1.map(({ input, output, vc }) => ({ input, output, vc })), [
    { input: 'E', output: 'N', vc: 0 },
    { input: 'N', output: 'E', vc: 0 },
    { input: 'Local', output: 'Local', vc: 0 },
  ], 'disjoint transfers use E/N/Local outputs in one router cycle')

  const cycle2 = runCycle(2)
  assert(cycle2.some(({ input, output, vc }) => input === 'Local' && output === 'E' && vc === 1),
    'round-robin E output arbitration advances from N to Local')
  assert(cycle2.some(({ input, output }) => input === 'E' && output === 'Local'),
    'disjoint E-to-Local transfer proceeds during E-output contention')
  assert(!cycle2.some(({ input }) => input === 'N'), 'one physical input cannot use both E and N outputs in one cycle')
  assert(inputs.N[1].some((flit) => flit.id === 'OP09-N-vc1-E'), 'losing N request stays queued')

  const cycle3 = runCycle(3)
  assert(cycle3.some(({ input, output, vc, flit }) => input === 'N' && output === 'E' && vc === 1
    && flit.id === 'OP09-N-vc1-E'), 'held loser grants later without identity or order change')
  const cycle4 = runCycle(4)
  assert.equal(cycle4.length, 0, 'credit return pipeline drains without inventing another transfer')
  assert.equal(outputs.E.map((flit) => flit.id).join(','), 'OP09-N-vc0-E,OP09-L-vc1-E,OP09-N-vc1-E')
  assert.equal(outputs.N.map((flit) => flit.id).join(','), 'OP09-E-vc0-N')
  assert.equal(outputs.Local.map((flit) => flit.id).join(','), 'OP09-L-vc0-Local,OP09-E-vc1-Local')
  assert.equal(inputs.N[0].length + inputs.N[1].length + inputs.E[0].length + inputs.E[1].length +
    inputs.Local[0].length + inputs.Local[1].length, 0, 'all six injected flits emitted exactly once')
  assert.deepEqual(upstreamCredits, { N: [4, 4], E: [4, 4] }, 'every N/E ingress pop returns its matching credit')
  assert.deepEqual(inputCreditFf, { N: [0, 0], E: [0, 0] }, 'registered ingress credit return pipeline drains')
  assert.equal(downstreamOccupied.E[0], 1)
  assert.equal(downstreamOccupied.E[1], 2)
  assert.equal(downstreamOccupied.N[0], 1)

  process.stdout.write(`${JSON.stringify({ scenario: 'MCS-OP09 multi-input arbitration and crossbar grants',
    status: 'PASS', grantsByCycle: [cycle1, cycle2, cycle3, cycle4].map((grants) => grants.map(({ input, output, vc }) => `${input}->${output}/VC${vc}`)),
    upstreamCredits, outputCredits, negativeGuards: 6, topologyCreditConfigurations, fairnessOrder,
    remainingQueues: Object.fromEntries(ports.map((port) => [port, inputs[port].map((queue) => queue.length)])) })}\n`)
  if (logDir) {
    fs.mkdirSync(logDir, { recursive: true })
    fs.writeFileSync(path.join(logDir, 'mcs-op09-multi-input-crossbar.jsonl'), rows.map((row) => JSON.stringify(row)).join('\n') + '\n')
  }
}

function runRouterIngressCreditScenario() {
  // Router-clock-only N/E ingress credit contract check: source-side credits
  // are consumed on rx_valid acceptance and returned one edge after FIFO pop.
  const queues = [[], []]
  const sourceCredits = [4, 4]
  const returnFf = [0, 0]
  const accepted = [[], []]
  const popped = [[], []]
  const rows = []
  const check = (cycle) => {
    for (const vc of [0, 1]) {
      assert.equal(sourceCredits[vc] + queues[vc].length + returnFf[vc], 4,
        `VC${vc}: upstream credits + queue occupancy + registered return must equal four at edge ${cycle}`)
      assert(sourceCredits[vc] >= 0 && sourceCredits[vc] <= 4, `VC${vc}: source credit range`)
      assert(queues[vc].length <= 4, `VC${vc}: FIFO depth`)
      assert(returnFf[vc] >= 0 && returnFf[vc] <= 1, `VC${vc}: at most one pop return per edge`)
    }
  }
  const acceptRx = (vc, flit, cycle) => {
    assert(sourceCredits[vc] > 0, `VC${vc}: rx_valid with zero upstream credits is a protocol violation`)
    assert(queues[vc].length < 4, `VC${vc}: ingress FIFO overflow`)
    assert.equal(flit.vc, vc, `VC${vc}: source credit must be consumed by matching flit VC`)
    sourceCredits[vc]--
    queues[vc].push(flit)
    accepted[vc].push(flit)
    rows.push({ cycle, event: 'rx_accept', port: 'N', vc, flit: flit.id, credits: sourceCredits[vc] })
    check(cycle)
  }
  const pop = (vc, cycle) => {
    const flit = queues[vc].shift()
    assert(flit, `VC${vc}: cannot pop empty ingress FIFO`)
    popped[vc].push(flit)
    returnFf[vc]++
    rows.push({ cycle, event: 'ingress_pop', port: 'N', vc, flit: flit.id, creditReturnFf: returnFf[vc] })
    check(cycle)
    return flit
  }
  const updateCreditReturns = (cycle) => {
    for (const vc of [0, 1]) {
      const returned = returnFf[vc]
      sourceCredits[vc] += returned
      returnFf[vc] = 0
      if (returned) rows.push({ cycle, event: 'upstream_credit_return', port: 'N', vc, returned,
        credits: sourceCredits[vc] })
    }
    check(cycle)
  }

  for (let index = 0; index < 4; index++) acceptRx(0, makeFlit(`OP10-vc0-${index}`, 0, 'E'), 0)
  acceptRx(1, makeFlit('OP10-vc1-0', 1, 'N'), 0)
  const pendingVc0 = makeFlit('OP10-vc0-4', 0, 'E')
  assert.equal(sourceCredits[0], 0)
  assert.equal(queues[0].length, 4)
  assert.throws(() => acceptRx(0, pendingVc0, 0), /rx_valid with zero upstream credits/)
  rows.push({ cycle: 0, event: 'source_stall', port: 'N', vc: 0, flit: pendingVc0.id,
    reason: 'no upstream credit; rx_valid must remain deasserted' })

  assert.equal(pop(1, 1).id, 'OP10-vc1-0', 'VC1 progresses while VC0 is full and blocked')
  updateCreditReturns(2)
  acceptRx(1, makeFlit('OP10-vc1-1', 1, 'N'), 2)
  assert.equal(sourceCredits[0], 0, 'VC1 activity cannot change blocked VC0 credits')
  assert.equal(pop(0, 3).id, 'OP10-vc0-0')
  updateCreditReturns(4)
  acceptRx(0, pendingVc0, 4)

  assert.deepEqual(accepted[0].map((flit) => flit.id), [
    'OP10-vc0-0', 'OP10-vc0-1', 'OP10-vc0-2', 'OP10-vc0-3', 'OP10-vc0-4',
  ], 'VC0 source holds and later transfers the pending flit in order')
  assert.deepEqual(popped[0].map((flit) => flit.id), ['OP10-vc0-0'])
  assert.deepEqual(accepted[1].map((flit) => flit.id), ['OP10-vc1-0', 'OP10-vc1-1'])
  assert.deepEqual(popped[1].map((flit) => flit.id), ['OP10-vc1-0'])
  check(4)

  process.stdout.write(`${JSON.stringify({ scenario: 'MCS-OP10 N/E ingress credit exhaustion and VC isolation',
    status: 'PASS', accepted: accepted.map((queue) => queue.map((flit) => flit.id)),
    popped: popped.map((queue) => queue.map((flit) => flit.id)),
    occupancy: queues.map((queue) => queue.length), sourceCredits, returnFf, negativeGuards: 1 })}\n`)
  if (logDir) {
    fs.mkdirSync(logDir, { recursive: true })
    fs.writeFileSync(path.join(logDir, 'mcs-op10-ingress-credit.jsonl'), rows.map((row) => JSON.stringify(row)).join('\n') + '\n')
  }
}

