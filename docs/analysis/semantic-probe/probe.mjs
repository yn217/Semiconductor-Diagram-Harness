// Research probe. Synthetic one-step examples, no claim about RTL execution.
import { elaborate } from '../../../harness/occurrences.js'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url)))
for (const file of process.argv.slice(2)) {
  const c = read(file)
  const ir = read('../../../examples/' + c.fixture + '/circuit.json')
  assert.equal(ir.revision, c.revision)
  const graph = elaborate(ir)
  assert(graph.leaves.some(i => i.id === c.state))
  const ids = new Map(graph.nets.map(n => [n.id, n]))
  const roles = new Set()
  for (const [op, id, peer] of c.rules) {
    roles.add(op)
    const net = ids.get(id)
    assert(net, id)
    const check = (n, from, to) => {
      if (from) assert.equal(n.source.instance_id, from)
      assert(n.sinks.some(s => s.instance_id === to), n.id)
    }
    switch (op) {
      case 'enqueue':
        check(ids.get(peer), null, c.state)
        check(net, ids.get(peer).source.instance_id, c.state)
        break
      case 'dequeue': case 'increment': case 'decrement':
        check(net, null, c.state)
        break
      case 'enable': case 'block': case 'select':
        check(net, c.state, peer)
        break
      default: throw Error(op)
    }
  }
  for (const o of c.observations) {
    if (roles.has('enqueue') && roles.has('dequeue')) {
      assert(!o.pop || o.before.length)
      const next = o.before.slice(Number(o.pop))
      if (o.push !== null) next.push(o.push)
      assert.deepEqual(next, o.after)
    } else if (roles.has('increment') && roles.has('decrement')) {
      assert(o.before >= o.decrement)
      assert.equal(o.before + o.increment - o.decrement, o.after)
    } else throw Error('unsupported transition')
  }
  console.log(c.state, c.rules.length, 'structural relations,', c.observations.length, 'synthetic transitions')
}
