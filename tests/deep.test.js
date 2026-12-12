import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {inspect} from '../harness/model.js'
import {elaborate,comparisons} from '../harness/occurrences.js'
import {expand,coverage} from '../harness/expanded.js'
const read=(name='circuit')=>JSON.parse(readFileSync('examples/h1/'+name+'.json'))
test('T17 DH-001/003 H1: exact paths, dimensions and FF identity',()=>{
 const c=read(),g=elaborate(c)
 assert.equal(g.leaves.length,106)
 assert.equal(g.paths.length,132)
 assert.equal(g.max_depth,5)
 const reports=comparisons(g,c.expansion.comparisons)
 assert.equal(reports.length,4)
 for(const [i,r] of reports.entries()){
  const b='L2/bank'+i
  const m=g.modules.find(m=>m.path===b)
  assert.equal(m.parameters.BANK_ID,i)
  assert.equal(m.generate_index,i)
  assert.equal(m.count,26)
  assert.equal(r.status,'MATCH')
  for(const role of ['ticket','address']){
   const p=r.paths.find(p=>p.port==='bank'+i+'_'+role)
   assert.deepEqual(p.ff,[1,2,3].map(k=>b+'/context/'+role+'/ff'+k))
   assert.equal(p.nets.length,10)
  }
  const tag=g.paths.find(p=>p.sink.instance_id===b+'/lookup/arrays/tag/ram')
  assert.equal(tag.source.port_id,'bank'+i+'_tag')
  assert.equal(tag.segments.length,5)
 }
})
test('T17 DH-004/008/009: partial view keeps siblings, reject hidden or duplicated leaves',()=>{
 const c=read(),g=elaborate(c)
 const full=expand(g),part=expand(g,c.expansion.partial)
 assert.equal(full.metrics.visible_leaves,106)
 assert.equal(full.metrics.visible_nets,316)
 assert.equal(part.metrics.visible_leaves,54)
 assert.equal(part.metrics.hidden_leaves,52)
 assert.deepEqual(part.metrics.folded,['L2/bank2','L2/bank3'])
 assert.match(part.svg,/data-net="L2\/issue_bank2_tag"/)
 assert.throws(()=>coverage(g,full.metrics,part.svg),/leaf coverage/)
 assert.throws(()=>coverage(g,full.metrics,full.svg.replace('data-leaf="L2/issue"','data-leaf="L2/arb"')),/leaf coverage/)
})
test('T17 DH-002/009: invalid specialization, signedness, pin, bit mapping',()=>{
 for(const [edit,error] of [
  [n=>n.parameters.LINE=256,/parameter width/],
  [n=>n.ports[0].signed=true,/binding/],
  [n=>n.ports[0].bit_map=[1,0],/bit mapping/],
  [n=>n.ports.pop(),/boundary/]
 ]){
 const c=read()
 edit(c.modules.find(m=>m.id==='L2').instances[2])
 assert.throws(()=>{inspect(c,read('placement'));elaborate(c)},error)
 }
})
test('T17 DH-009: swapping equal-width banks must fail even if stages agree',()=>{
 const c=read(),nets=c.modules.find(m=>m.id==='L2').nets
 const [a,b]=[0,1].map(i=>nets.find(n=>n.id==='bank'+i+'_outticket'))
 ;[a.sinks,b.sinks]=[b.sinks,a.sinks]
 inspect(c,read('placement'))
 assert.throws(()=>comparisons(elaborate(c),c.expansion.comparisons),/wrong occurrence/)
})
test('T17 DH-009: omit one real FF and rewire its endpoints',()=>{
 const c=read(),m=c.modules.find(m=>m.id==='ticket')
 const removed=m.instances.pop()
 const q=m.nets.pop()
 m.nets.at(-1).sinks=q.sinks
 m.groups[0].member_ids.pop()
 const p=read('placement')
 delete p.modules.ticket.centers[removed.id]
 inspect(c,p)
 const results=comparisons(elaborate(c),c.expansion.comparisons)
 assert.ok(results.every(r=>r.status==='MISMATCH'&&r.spread===1&&r.paths.some(p=>p.delta===-1)))
})

