import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const dir=path.dirname(fileURLToPath(import.meta.url))
export function decodeAddress(address){
  if(!Number.isSafeInteger(address)||address<0||address>0xffff_ffff)return {target:4,error:'DECERR'}
  return {target:(address>>>30)&3,error:null}
}
export function extendId(manager,id){if(manager<0||manager>3||id<0||id>15)throw Error('bad ID');return(manager<<4)|id}
export function stripId(id){return {manager:(id>>>4)&3,id:id&15}}
export function routeW(tokens,lastBits){
  const q=tokens.map(t=>({...t,remaining:t.len+1})),r=[]
  for(const last of lastBits){if(!q.length)throw Error('W without accepted AW');const h=q[0];r.push(h.target);h.remaining--;if(Boolean(last)!==(h.remaining===0))throw Error('WLAST disagrees with accepted AWLEN');if(last)q.shift()}
  if(q.length)throw Error('incomplete W burst in vector')
  return r
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const addresses=[0,0x3fff_ffff,0x4000_0000,0x7fff_ffff,0x8000_0000,0xbfff_ffff,0xc000_0000,0xffff_ffff,0x1_0000_0000]
  const cases={decode:addresses.map(address=>({address:`0x${address.toString(16).padStart(8,'0')}`, ...decodeAddress(address)})),ids:[{manager:0,id:3},{manager:2,id:7},{manager:3,id:15}].map(v=>({input:v,extended:extendId(v.manager,v.id),returned:stripId(extendId(v.manager,v.id))})),w_order:{accepted_aw:[{target:2,len:1},{target:0,len:0}],wlast:[false,true,true],expected_targets:routeW([{target:2,len:1},{target:0,len:0}],[false,true,true])}}
  fs.writeFileSync(path.join(dir,'golden-vectors.json'),JSON.stringify({status:'reference-model-only; not RTL golden',revision:'axi4x4-v1',cases},null,2)+'\n');console.log(JSON.stringify(cases,null,2))
}
