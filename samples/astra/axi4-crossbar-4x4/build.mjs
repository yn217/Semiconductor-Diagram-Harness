import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir=path.dirname(fileURLToPath(import.meta.url)), instances=[], nets=[], ports=[], sourceUse=new Set(),sinkUse=new Set()
const p=(id,direction,width_bits,kind='data',extra={})=>({id,direction,width_bits,kind,...extra})
const add=(id,label,type,ps,detail='')=>instances.push({id,label,type,ports:ps,...(detail?{detail}:{})})
const end=(ref)=>{const [instance_id,port_id]=ref.split('.');return{instance_id:instance_id==='@'?null:instance_id,port_id}}
const wire=(id,width,source,sinks,kind='data')=>{
  if(!sinks.length)throw Error(`${id}: no sinks`)
  const s=end(source),sk=`${s.instance_id??'@'}.${s.port_id}`
  if(sourceUse.has(sk))throw Error(`${sk}: duplicate driver`);sourceUse.add(sk)
  for(const ref of sinks){const e=end(ref),k=`${e.instance_id??'@'}.${e.port_id}`;if(sinkUse.has(k))throw Error(`${k}: duplicate load`);sinkUse.add(k)}
  nets.push({id,kind,physical_width_bits:width,payload_width_bits:width,source:s,sinks:sinks.map(end)})
}
const fifo=(id,label,width,detail)=>add(id,label,'fifo',[p('d','in',width),p('q','out',width)],detail)
const arb=(id,label,width,owners,detail)=>add(id,label,'switch',[...owners.map((x)=>p(`i_${x}`,'in',width)),p('q','out',width)],detail)
const manager=(m)=>{
  ports.push(p(`m${m}_aw`,'in',52),p(`m${m}_w`,'in',145),p(`m${m}_b`,'out',6),p(`m${m}_ar`,'in',52),p(`m${m}_r`,'out',135))
}
for(let m=0;m<4;m++)manager(m)
for(let s=0;s<4;s++){
  const dw=s<2?128:64, wwidth=dw+Math.ceil(dw/8)+1, rwidth=dw+6+2+1
  ports.push(p(`s${s}_aw`,'out',54),p(`s${s}_w`,'out',wwidth),p(`s${s}_b`,'in',8),p(`s${s}_ar`,'out',54),p(`s${s}_r`,'in',rwidth))
}

// Manager ingress elasticity and AW/AR decode; decoder output appends the manager tag to each ID.
for(let m=0;m<4;m++){
  fifo(`m${m}_awq`,`M${m} AW ingress FIFO`,52,'Accepted AW payload queue; handshake/capacity are abstracted in this payload topology.')
  fifo(`m${m}_wq`,`M${m} W ingress FIFO`,145,'W payload queue preserves the manager stream order.')
  fifo(`m${m}_arq`,`M${m} AR ingress FIFO`,52,'Accepted AR payload queue; handshake/capacity are abstracted in this payload topology.')
  add(`m${m}_aw_decode`,`M${m} AW address decode and ID extension`,'compute',[p('aw','in',52),...Array.from({length:4},(_,s)=>p(`s${s}`,'out',54)),p('error','out',54),p('route_tag','out',11)],'Decode the non-overlapping 1GiB target windows; extend ID with manager index; route_tag={target[2:0],LEN[7:0]} enters the same manager AW-order queue; target 4 means DECERR responder.')
  add(`m${m}_ar_decode`,`M${m} AR address decode and ID extension`,'compute',[p('ar','in',52),...Array.from({length:4},(_,s)=>p(`s${s}`,'out',54)),p('error','out',54)],'Same window decode and manager ID extension for reads; unmatched addresses route to DECERR responder.')
  fifo(`m${m}_aw_routeq`,`M${m} AW-order target/length FIFO`,11,'Enqueue only on accepted AW; dequeue at WLAST. AXI4 has no WID, so this ordered token associates W data with the accepted AW stream.')
  add(`m${m}_w_router`,`M${m} ordered W target router`,'switch',[p('w','in',145),p('route','in',11),...Array.from({length:4},(_,s)=>p(`s${s}`,'out',145)),p('error','out',145)],'Head route token selects exactly one target for the current burst; retain target until WLAST. Target 4 drains writes to the DECERR responder. No W reordering is allowed within a manager.')
  wire(`m${m}_aw_in`,52,`@.m${m}_aw`,[`m${m}_awq.d`]);wire(`m${m}_aw_q`,52,`m${m}_awq.q`,[`m${m}_aw_decode.aw`])
  wire(`m${m}_w_in`,145,`@.m${m}_w`,[`m${m}_wq.d`]);wire(`m${m}_w_q`,145,`m${m}_wq.q`,[`m${m}_w_router.w`])
  wire(`m${m}_ar_in`,52,`@.m${m}_ar`,[`m${m}_arq.d`]);wire(`m${m}_ar_q`,52,`m${m}_arq.q`,[`m${m}_ar_decode.ar`])
  wire(`m${m}_route_tag`,11,`m${m}_aw_decode.route_tag`,[`m${m}_aw_routeq.d`]);wire(`m${m}_route_head`,11,`m${m}_aw_routeq.q`,[`m${m}_w_router.route`])
}

// Four independent target address arbiters and four target W arbiters; each target can accept traffic independently.
for(let s=0;s<4;s++){
  arb(`s${s}_aw_arb`,`S${s} AW round-robin arbiter`,54,[0,1,2,3],`Arbitrates the four decoded manager requests for this target; one accepted address per arbitration grant.`)
  arb(`s${s}_ar_arb`,`S${s} AR round-robin arbiter`,54,[0,1,2,3],`Independent from AW and from the other targets.`)
  arb(`s${s}_w_arb`,`S${s} W round-robin arbiter`,145,[0,1,2,3],`Selects among manager streams whose ordered AW route token names this target; retain grant through WLAST.`)
  add(`s${s}_w_width`,`S${s} W width adapter`,'compute',[p('wide','in',145),p('narrow','out',s<2?145:73)],s<2?'128-bit target bypass adapter; byte strobes and WLAST pass through.':'128-to-64-bit beat adapter; exact split/strobe behavior for unaligned or narrow transfers remains unspecified.')
  add(`s${s}_b_demux`,`S${s} B response ID demultiplexer`,'switch',[p('b','in',8),...Array.from({length:4},(_,m)=>p(`m${m}`,'out',6))],'Select manager from extended ID[5:4], strip manager tag, preserve original ID[3:0] and RESP.')
  const dw=s<2?128:64,rw=dw+9
  add(`s${s}_r_width`,`S${s} R width adapter`,'compute',[p('narrow','in',rw),p('wide','out',137)],s<2?'128-bit target bypass adapter.':'64-to-128-bit read assembly adapter; exact narrow/unaligned semantics remain unspecified.')
  add(`s${s}_r_demux`,`S${s} R response ID demultiplexer`,'switch',[p('r','in',137),...Array.from({length:4},(_,m)=>p(`m${m}`,'out',135))],'Select manager from extended ID[5:4], strip tag, preserve original ID, RESP, data and RLAST.')
  wire(`s${s}_aw_out`,54,`s${s}_aw_arb.q`,[`@.s${s}_aw`]);wire(`s${s}_ar_out`,54,`s${s}_ar_arb.q`,[`@.s${s}_ar`])
  wire(`s${s}_w_adapter_in`,145,`s${s}_w_arb.q`,[`s${s}_w_width.wide`]);wire(`s${s}_w_out`,s<2?145:73,`s${s}_w_width.narrow`,[`@.s${s}_w`])
  wire(`s${s}_b_in`,8,`@.s${s}_b`,[`s${s}_b_demux.b`]);wire(`s${s}_r_in`,rw,`@.s${s}_r`,[`s${s}_r_width.narrow`]);wire(`s${s}_r_adapter_out`,137,`s${s}_r_width.wide`,[`s${s}_r_demux.r`])
}

// Unmapped addresses route to one serialized DECERR endpoint; writes are drained in AW order before DECERR B.
arb('error_aw_arb','DECERR AW arbiter',54,[0,1,2,3],'Serializes unmapped write requests and retains extended ID and LEN.')
arb('error_ar_arb','DECERR AR arbiter',54,[0,1,2,3],'Serializes unmapped read requests and retains extended ID and LEN.')
arb('error_w_arb','DECERR W drain arbiter',145,[0,1,2,3],'Drains W bursts selected by per-manager AW-order route token; errors do not backpressure indefinitely.')
add('decerr_responder','AXI DECERR responder','control',[p('aw','in',54),p('ar','in',54),p('w','in',145),p('b','out',8),p('r','out',137)],'One serialized error resource. Returns DECERR; consumes write data through WLAST; emits zero-data read beats for ARLEN+1 and preserves extended IDs. Exact response timing is unspecified.')
add('error_b_demux','DECERR B response ID demultiplexer','switch',[p('b','in',8),...Array.from({length:4},(_,m)=>p(`m${m}`,'out',6))],'Route DECERR B by extended manager tag and strip tag.')
add('error_r_demux','DECERR R response ID demultiplexer','switch',[p('r','in',137),...Array.from({length:4},(_,m)=>p(`m${m}`,'out',135))],'Route DECERR R by extended manager tag and strip tag.')
wire('error_aw_in',54,'error_aw_arb.q',['decerr_responder.aw']);wire('error_ar_in',54,'error_ar_arb.q',['decerr_responder.ar']);wire('error_w_in',145,'error_w_arb.q',['decerr_responder.w'])
wire('error_b_out',8,'decerr_responder.b',['error_b_demux.b']);wire('error_r_out',137,'decerr_responder.r',['error_r_demux.r'])

// Bind decoded requests and W routes to target arbitration inputs. The ordered route queue, not WID, owns write association.
for(let m=0;m<4;m++)for(let s=0;s<4;s++){
  wire(`m${m}_aw_to_s${s}`,54,`m${m}_aw_decode.s${s}`,[`s${s}_aw_arb.i_${m}`])
  wire(`m${m}_ar_to_s${s}`,54,`m${m}_ar_decode.s${s}`,[`s${s}_ar_arb.i_${m}`])
  wire(`m${m}_w_to_s${s}`,145,`m${m}_w_router.s${s}`,[`s${s}_w_arb.i_${m}`])
}
for(let m=0;m<4;m++){
  wire(`m${m}_aw_to_error`,54,`m${m}_aw_decode.error`,[`error_aw_arb.i_${m}`])
  wire(`m${m}_ar_to_error`,54,`m${m}_ar_decode.error`,[`error_ar_arb.i_${m}`])
  wire(`m${m}_w_to_error`,145,`m${m}_w_router.error`,[`error_w_arb.i_${m}`])
}

// Return paths merge independent target responses per manager. Per-manager queues retain response under backpressure.
for(let m=0;m<4;m++){
  arb(`m${m}_b_arb`,`M${m} B response merge`,6,[0,1,2,3,4],'Arbitrates independent target and DECERR response queues; same-ID order must be preserved by the concrete implementation.')
  arb(`m${m}_r_arb`,`M${m} R response merge`,135,[0,1,2,3,4],'Merges read beats from different targets and DECERR; response routing is by extended ID, with same-ID ordering preserved.')
  fifo(`m${m}_bq`,`M${m} B response FIFO`,6,'Elastic response staging; hold payload while manager is not ready.')
  fifo(`m${m}_rq`,`M${m} R response FIFO`,135,'Elastic response staging; hold data/ID/RESP/LAST while manager is not ready.')
  wire(`m${m}_b_merge`,6,`m${m}_b_arb.q`,[`m${m}_bq.d`]);wire(`m${m}_b_out`,6,`m${m}_bq.q`,[`@.m${m}_b`])
  wire(`m${m}_r_merge`,135,`m${m}_r_arb.q`,[`m${m}_rq.d`]);wire(`m${m}_r_out`,135,`m${m}_rq.q`,[`@.m${m}_r`])
}
for(let s=0;s<4;s++)for(let m=0;m<4;m++){
  wire(`s${s}_b_to_m${m}`,6,`s${s}_b_demux.m${m}`,[`m${m}_b_arb.i_${s}`])
  wire(`s${s}_r_to_m${m}`,135,`s${s}_r_demux.m${m}`,[`m${m}_r_arb.i_${s}`])
}
for(let m=0;m<4;m++){
  wire(`error_b_to_m${m}`,6,`error_b_demux.m${m}`,[`m${m}_b_arb.i_4`])
  wire(`error_r_to_m${m}`,135,`error_r_demux.m${m}`,[`m${m}_r_arb.i_4`])
}

const groups=[]
for(let m=0;m<4;m++)groups.push({id:`manager_${m}`,label:`Manager ${m} ingress and response path`,reason:'Repeated manager-side ingress queues, address decode/ID extension, AW-order W routing, and response holding.',member_ids:[`m${m}_awq`,`m${m}_wq`,`m${m}_arq`,`m${m}_aw_decode`,`m${m}_ar_decode`,`m${m}_aw_routeq`,`m${m}_w_router`,`m${m}_b_arb`,`m${m}_r_arb`,`m${m}_bq`,`m${m}_rq`]})
for(let s=0;s<4;s++)groups.push({id:`subordinate_${s}`,label:`Subordinate ${s} channel path`,reason:'Repeated target-side independent address/data arbitration, width conversion, and ID-based response routing.',member_ids:[`s${s}_aw_arb`,`s${s}_ar_arb`,`s${s}_w_arb`,`s${s}_w_width`,`s${s}_b_demux`,`s${s}_r_width`,`s${s}_r_demux`]})
groups.push({id:'decerr_path',label:'Unmapped-address error path',reason:'One shared DECERR responder with separate AW/W/AR acceptance and B/R return routing.',member_ids:['error_aw_arb','error_ar_arb','error_w_arb','decerr_responder','error_b_demux','error_r_demux']})
if(groups.flatMap(g=>g.member_ids).length!==instances.length)throw Error('group inventory does not match resources')

const pm=new Map();for(const x of instances)for(const q of x.ports)pm.set(`${x.id}.${q.id}`,q);for(const q of ports)pm.set(`@.${q.id}`,q)
for(const n of nets){const s=pm.get(`${n.source.instance_id??'@'}.${n.source.port_id}`);if(!s||s.direction!==(n.source.instance_id?'out':'in')||s.width_bits!==n.physical_width_bits)throw Error(`${n.id}: source mismatch`);for(const e of n.sinks){const d=pm.get(`${e.instance_id??'@'}.${e.port_id}`);if(!d||d.direction!==(e.instance_id?'in':'out')||d.width_bits!==n.physical_width_bits)throw Error(`${n.id}: sink mismatch ${e.instance_id}.${e.port_id}`)}}
for(const [k,q]of pm){const src=q.direction===(k.startsWith('@.')?'in':'out');if(src?!sourceUse.has(k):!sinkUse.has(k))throw Error(`unconnected ${k}`)}
const ops={
  SameTargetWriteConflict:[['m0_aw_in m0_aw_q m0_aw_to_s1 m2_aw_in m2_aw_q m2_aw_to_s1 s1_aw_out','M0 and M2 contend for S1; per-target AW arbitration serializes address acceptance.'],['m0_route_tag m0_route_head m0_w_to_s1 s1_w_adapter_in s1_w_out','M0 W beats follow its accepted AW order and target route token.']],
  ParallelReadWidthConversion:[['m0_ar_in m0_ar_q m0_ar_to_s0 s0_ar_out s0_r_in s0_r_adapter_out s0_r_to_m0 m0_r_merge m0_r_out','A 128-bit read to S0 proceeds independently of M2 traffic to a 64-bit target.'],['m2_ar_in m2_ar_q m2_ar_to_s3 s3_ar_out s3_r_in s3_r_adapter_out s3_r_to_m2 m2_r_merge m2_r_out','S3 response is assembled to the internal 128-bit path and routed by extended ID.']],
  OutOfOrderIDs:[['m0_aw_to_s0 m0_aw_to_s2 s0_b_in s0_b_to_m0 s2_b_in s2_b_to_m0 m0_b_merge m0_b_out','Distinct extended IDs may return from different targets out of order; same-ID order is an implementation constraint.']],
  DecodeError:[['m3_aw_q m3_aw_to_error m3_route_tag m3_w_to_error error_aw_in error_w_in error_b_out error_b_to_m3','An unmapped write reaches the serialized DECERR responder, drains its W burst, and returns B to the owning manager.'],['m3_ar_q m3_ar_to_error error_ar_in error_r_out error_r_to_m3','An unmapped read returns zero-data DECERR beats to the owning manager.']],
}
const circuit={schema_version:'0.1',revision:'axi4x4-v1',source:'Synthetic AXI4 crossbar evaluation proposal; see spec.md and references.md',assumptions:['Payload topology view omits explicit VALID/READY wires; queue/arbiter details describe their handshake contracts.','Four 40-bit manager ports; upper address bits [39:32] must be zero; four windows cover [31:0].','AXI4 W has no WID; each manager AW-order route FIFO retains target until corresponding WLAST.','Two 128-bit and two 64-bit targets; target IDs are extended from 4 to 6 bits by appending manager tag.','Same-ID ordering, precise burst splitting/assembly, unaligned transfer semantics, error responder implementation and timing are unspecified.','All channels share one 1 GHz synchronous reset domain; no CDC.'],top_module_id:'axi4_crossbar_4x4',modules:[{id:'axi4_crossbar_4x4',name:'AXI4 Crossbar / 4 managers × 4 subordinates',instances,ports,nets,groups:groups.map(g=>({...g,parent_module_id:'axi4_crossbar_4x4'}))}]}
fs.writeFileSync(path.join(dir,'circuit.json'),JSON.stringify(circuit,null,2)+'\n');fs.writeFileSync(path.join(dir,'operations.json'),JSON.stringify(ops,null,2)+'\n');fs.writeFileSync(path.join(dir,'resource-inventory.json'),JSON.stringify({fixture:'axi4x4-v1',status:'synthetic proposal; not golden',instance_count:instances.length,net_count:nets.length,top_port_count:ports.length,subordinate_widths_bits:[128,128,64,64],groups:groups.map(g=>({id:g.id,count:g.member_ids.length,members:g.member_ids})),operation_scenarios:Object.keys(ops)},null,2)+'\n');console.log(JSON.stringify({instances:instances.length,nets:nets.length,top_ports:ports.length,groups:groups.length,operations:Object.keys(ops)},null,2))
