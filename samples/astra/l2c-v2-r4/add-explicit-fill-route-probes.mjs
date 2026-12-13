import fs from 'node:fs'
const file='samples/astra/l2c-v2-r4/artifacts/plan-engine-c1/repro-input/placement.json'
const p=JSON.parse(fs.readFileSync(file,'utf8'))
p.via.t_b2fill=[[712,130],[1220,130],[1220,700],[1120,700]]
p.via.t_b3fill=[[736,150],[1260,150],[1260,930],[1120,930]]
p.id='l2_r4_c1_two_explicit_fill_corridors'
fs.writeFileSync(file,JSON.stringify(p,null,2)+'\n')
const probe={base_variant:'prepare-current-engine-plan-probe.mjs',router:'current main orthogonal Engine; auto-route all unspecified Nets',explicit_routes:{t_b2fill:{source:'fdemux.o2',sink:'b2.fill',source_pin:[712,110],sink_pin:[1120,738],waypoints:p.via.t_b2fill,bends:4},t_b3fill:{source:'fdemux.o3',sink:'b3.fill',source_pin:[736,110],sink_pin:[1120,968],waypoints:p.via.t_b3fill,bends:4}},separate_net_corridors:true,reason:'Keep each independent Net on a distinct source corridor; no shared electrical junction is introduced.'}
fs.writeFileSync('samples/astra/l2c-v2-r4/artifacts/plan-engine-c1/explicit-fill-route-probe.json',JSON.stringify(probe,null,2)+'\n')
console.log(JSON.stringify(probe,null,2))
