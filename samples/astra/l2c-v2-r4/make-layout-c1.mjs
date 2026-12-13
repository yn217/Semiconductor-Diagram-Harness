import fs from 'node:fs'
import crypto from 'node:crypto'
const dir='samples/astra/l2c-v2-r4'
const circuit=JSON.parse(fs.readFileSync(dir+'/circuit.json','utf8'))
const source=fs.readFileSync(dir+'/circuit.json')
const coordinates={boundary_req0:[0,420],boundary_req1:[0,680],boundary_rsp0:[2300,610],boundary_rsp1:[2300,830],boundary_mem_rd:[2300,310],boundary_mem_wr:[2300,1010],boundary_mem_fill:[900,40],boundary_mem_ack:[900,1320],rq0:[100,420],rdy0:[280,420],bs0:[450,420],rq1:[100,680],rdy1:[280,680],bs1:[450,680],issue:[680,550],rp_issue:[680,800],fdemux:[1120,100],b0:[1120,310],b1:[1120,540],b2:[1120,770],b3:[1120,1000],akdemux:[1120,1240],mrd:[1600,310],rp_mrd:[1600,470],reply:[1600,680],rp_reply:[1600,840],mwr:[1600,1010],rp_mwr:[1600,1170],rs0:[1970,610],rsv0:[2130,610],rs1:[1970,830],rsv1:[2130,830]}
const blocks=Object.fromEntries(Object.entries(coordinates).map(([id,[x,y]])=>[id,{x,y}]))
const ports={}
const side=(id, ids, face) => ids.forEach((port_id,index)=>ports[`${id}.${port_id}`]={side:face,order:index})
for(const id of ['rq0','rq1']) {side(id,['in'],'left');side(id,['out'],'right')}
for(const id of ['bs0','bs1']) side(id,['req'],'left')
side('issue',['in0','in1'],'left');side('issue',['req0','req1','req2','req3'],'right');side('issue',['ptr'],'bottom');side('issue',['nptr'],'top')
for(let i=0;i<4;i++){const id='b'+i;side(id,['req'],'left');side(id,['fill'],'top');side(id,['ack'],'bottom');side(id,['mrq','mwb','rsp'],'right')}
side('fdemux',['in'],'left');side('fdemux',['o0','o1','o2','o3'],'bottom');side('akdemux',['in'],'left');side('akdemux',['o0','o1','o2','o3'],'top')
side('mrd',['i0','i1','i2','i3'],'left');side('mrd',['o'],'right');side('mrd',['ptr'],'bottom');side('mrd',['nptr'],'top');side('mwr',['i0','i1','i2','i3'],'left');side('mwr',['o'],'right');side('mwr',['ptr'],'bottom');side('mwr',['nptr'],'top')
side('reply',['rsp0','rsp1','rsp2','rsp3'],'left');side('reply',['out0','out1'],'right');side('reply',['ptr'],'bottom');side('reply',['nptr'],'top')
for(const id of ['rs0','rs1']) {side(id,['in'],'left');side(id,['out'],'right')}
for(const id of ['rp_issue','rp_reply','rp_mrd','rp_mwr']) {side(id,['d'],'left');side(id,['q'],'right')}
const plan={schema:'layout-plan/0.1',circuit_revision:circuit.revision,module:circuit.top_module_id,candidate_id:'codex-l2c-r4-c1-vertical-bank-array',restart:'cold',strategy:'Concept-led vertical Bank array with dedicated left ingress, top refill, right memory, and lower response/ack regions.',intent:'Exercise Diagram Architect intent through plan-apply; preserve the accepted IR and place shared resources around the four Bank instances.',risk:'The 560-bit writeback and 144-bit response paths may still exceed Router channel capacity; initial execution probe, not a quality claim.',blocks,relative:[],groups:{},ports,route_order:['t_memwr','t_memrd','t_memfill','t_b0mwb','t_b1mwb','t_b2mwb','t_b3mwb','t_b0mrq','t_b1mrq','t_b2mrq','t_b3mrq','t_b0rsp','t_b1rsp','t_b2rsp','t_b3rsp'],view:{mode:'detail',expand:[]}}
fs.writeFileSync(dir+'/layout-plan-c1.json',JSON.stringify(plan,null,2)+'\n')
console.log('Wrote C1 layout plan; source SHA-256 '+crypto.createHash('sha256').update(source).digest('hex'))
