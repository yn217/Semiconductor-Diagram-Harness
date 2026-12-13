import fs from 'node:fs'
import path from 'node:path'

function measure(file) {
  const audit = JSON.parse(fs.readFileSync(file, 'utf8'))
  const segments=[]
  let length=0, bends=0
  for (const net of audit.net_map) {
    const pts=net.path_points
    for(let i=1;i<pts.length;i++){
      const [x1,y1]=pts[i-1],[x2,y2]=pts[i]
      segments.push({net:net.net_id,a:[x1,y1],b:[x2,y2],horizontal:y1===y2,vertical:x1===x2})
      length += Math.abs(x2-x1)+Math.abs(y2-y1)
      if(i>1){
        const [x0,y0]=pts[i-2]
        if(!((x0===x1&&x1===x2)||(y0===y1&&y1===y2))) bends++
      }
    }
  }
  const intersections=new Map()
  for(let i=0;i<segments.length;i++) for(let j=i+1;j<segments.length;j++){
    const p=segments[i],q=segments[j]
    if(p.net===q.net) continue
    let x,y
    if(p.horizontal&&q.vertical){x=q.a[0];y=p.a[1]}
    else if(p.vertical&&q.horizontal){x=p.a[0];y=q.a[1]}
    else continue
    const within=(v,a,b)=>v>=Math.min(a,b)&&v<=Math.max(a,b)
    if(!within(x,p.a[0],p.b[0])||!within(x,q.a[0],q.b[0])||!within(y,p.a[1],p.b[1])||!within(y,q.a[1],q.b[1]))continue
    const key=[x,y,...[p.net,q.net].sort()].join('|')
    intersections.set(key,{x,y,nets:[p.net,q.net].sort()})
  }
  const crossings=[...intersections.values()]
  const pairCounts={}
  for(const c of crossings){const k=c.nets.join(' × ');pairCounts[k]=(pairCounts[k]??0)+1}
  return {source_sha256:audit.source_sha256,module:audit.module,source_nets:audit.source_nets,endpoint_ids_match_ir:audit.endpoint_ids_match_ir,orthogonal_paths:audit.orthogonal_paths,segments:segments.length,bends,total_manhattan_length:length,distinct_cross_net_intersections:crossings.length,intersections:crossings,crossing_pairs:pairCounts,scope_note:'Counts geometric cross-Net intersections of route centerlines. No intersection is treated as electrically joined; shared declared terminals are not excluded by this metric. Does not detect block/pin/text overlap or line clearance.'}
}
const files=process.argv.slice(2)
if(!files.length) throw new Error('Usage: node audit-direct-routes.mjs <source-audit.json> [more audits]')
for(const file of files){
  const result=measure(file)
  const target=path.join(path.dirname(file),'geometry-audit.json')
  fs.writeFileSync(target,JSON.stringify(result,null,2)+'\n')
  console.log(JSON.stringify({file,target,bends:result.bends,length:result.total_manhattan_length,crossings:result.distinct_cross_net_intersections,crossing_pairs:result.crossing_pairs}))
}
