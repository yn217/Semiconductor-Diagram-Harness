import { writeFileSync } from 'node:fs'
import { png } from '../../../harness/render.js'

const drawings = {
 l2: { title:'L2C2 / Bank 2 admission', nodes:['Requester Q','Dispatch','Bank 2','Ready logic'], edges:[
 [0,1,'request'],[1,2,'Bank 2 request'],[2,1,'Bank 2 full'],[1,0,'pop'],[0,3,'Queue full']],
 facts:['PA[7:6] selects the Bank. Selected Bank full prevents Dispatch from popping the request.',
 'External Ready comes from requester Queue full via Ready logic.'],
 groups:[[0,3,'Requester'],[1,2,'Bank admission']] },
 dma:{title:'DMA2 / Write ordering', nodes:['AW Arbiter','Order FIFO','W MUX','AXI W port'],edges:[
 [0,1,'winner + push'],[1,2,'head → select'],[2,3,'W beat'],[2,1,'last accepted → pop'],[1,0,'full → hold']],
 facts:['New AW winner is appended. W MUX uses the FIFO head.',
 'Only acceptance of the last W beat removes the head.'],groups:[[0,1,'AW admission'],[2,3,'W transfer']] },
 noc:{title:'NoC5 / East output credit',nodes:['Switch Allocator','Credit Counter E','Neighbour credit link','East output'],edges:[
 [0,1,'grant → consume'],[1,0,'credit OK'],[2,1,'return → increment'],[0,3,'registered grant']],
 facts:['The counter tracks free slots per output VC. Zero credit blocks grants for that VC.',
 'Return from the neighbour increments the counter. Same-VC increment and decrement cancel.'],
 groups:[[0,1,'Eligibility and accounting'],[2,3,'East port']] },
}
const cVariants = {
 l2: { ...drawings.l2, nodes: [...drawings.l2.nodes, 'External req0_rdy'], edges: [
  [0,1,'request / bank index = PA[7:6]'],[1,2,'Bank 2 request'],
  [2,1,'Bank 2 full blocks pop when Bank 2 selected'],
  [1,0,'pop'],[0,3,'Requester Queue full'],[3,4,'Ready = NOT Requester Queue full'],
 ], facts: [] },
 noc: { ...drawings.noc, edges: [
  [0,1,'SA grant: decrement selected East output VC'],
  [1,0,'East VC credit = 0: block that VC grant'],
  [2,1,'return: increment signalled VC (same-VC +/− cancel)'],
  [0,3,'registered grant → East output'],
 ], facts: [] },
}
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;')
for (const [name,original] of Object.entries(drawings)) for (const mode of cVariants[name] ? ['a','b','c','d'] : ['a','b','d']) {
  const d = ['c', 'd'].includes(mode) && cVariants[name] ? cVariants[name] : original
  const label = (s,x,y,size=17) => `<text x="${x}" y="${y}" font-size="${size}">${escape(s)}</text>`
  const box = (x,y,w,h,fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="${fill}" stroke="#263c52"/>`
  let body = label(d.title,30,38,24)
  if (mode === 'd') {
    const placed = [...d.groups.flatMap(([a,b]) => [a,b])]
    for (const id of d.nodes.keys()) if (!placed.includes(id)) placed.push(id)
    placed.forEach((node, index) => {
      const x = 30 + (index % 2) * 445
      const y = 62 + Math.floor(index / 2) * 133
      body += box(x,y,410,117,'#eef3f8') + label(d.nodes[node],x+12,y+23,19)
      let line = 0
      d.edges.forEach(([from,to,description],edge) => {
        if (node !== from && node !== to) return
        const direction = node === from ? 'OUT' : 'IN'
        body += label(direction+' '+(edge+1)+'   '+description,x+12,y+47+19*line++,14)
      })
    })
  } else if (mode !== 'b') {
    // One incident row per resource, with each directed connection written in full.
    d.edges.forEach(([s,t,c],i) => {
      const y=77+i*58
      body+=box(30,y,215,38,'#eef3f8')+label(d.nodes[s],43,y+24)
      body+=box(655,y,215,38,'#eef3f8')+label(d.nodes[t],668,y+24)
      body+=`<path d="M245 ${y+25}H650" stroke="#263c52" marker-end="url(#arrow)"/>`+label(c,272,y+18,16)
    })
  } else {
    // One glyph per instance, with matching numbered ports at each end.
    d.groups.forEach(([a,b,g],column) => {
      const x=30+column*445
      body+=box(x,68,410,310,'#f6f8fb')+label(g,x+14,96,20)
      for (const [row,n] of [a,b].entries()) {
        const y=112+row*130
        body+=box(x+14,y,375,115,'white')+label(d.nodes[n],x+27,y+25,19)
        let j=0
        d.edges.forEach(([s,t,c],i) => {
          if(n===s||n===t)body+=label((n===s?'OUT ':'IN  ')+(i+1)+'   '+c,x+29,y+49+19*j++,15)
        })
      }
    })
  }
  if (mode !== 'd') d.facts.forEach((s,i)=>{body+=label(s,30,425+i*25,16)})
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="910" height="480"><defs><marker id="arrow" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6" fill="#263c52"/></marker></defs><rect width="910" height="480" fill="white"/><g font-family="Arial" fill="#152b40">${body}</g></svg>`
  const out=new URL(name+'-'+mode,import.meta.url)
  writeFileSync(new URL(out.href+'.svg'),svg)
  writeFileSync(new URL(out.href+'.png'),png(svg))
}
