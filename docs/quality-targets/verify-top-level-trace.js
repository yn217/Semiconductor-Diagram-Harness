#!/usr/bin/env node
// Targeted source-trace audit for the DMA2/NoC5 quality-target summaries.
// It checks the top-level fixture endpoint mapping; it does not verify RTL behavior.
'use strict';

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const dma = require('../../examples/dma2-v2-r2/circuit.json');
const noc = require('../../examples/noc5-v2-r2/circuit.json');

const top = circuit => circuit.modules.find(module => module.id === circuit.top_module_id);
const endpoint = (instance, port) => `${instance ?? 'boundary'}.${port}`;
const netMap = circuit => new Map(top(circuit).nets.map(net => [net.id, net]));

function verifyNet(map, id, source, sinks) {
  const net = map.get(id);
  assert(net, `missing net ${id}`);
  assert.equal(endpoint(net.source.instance_id, net.source.port_id), source, `${id} source`);
  assert.deepEqual(
    net.sinks.map(sink => endpoint(sink.instance_id, sink.port_id)).sort(),
    sinks.slice().sort(),
    `${id} sinks`,
  );
}

function verifyInventory(circuit, expectedStats, expectedOccurrences) {
  const modules = new Map(circuit.modules.map(module => [module.id, module]));
  for (const [id, instances, nets] of expectedStats) {
    const module = modules.get(id);
    assert(module, `missing module ${id}`);
    assert.equal(module.instances.length, instances, `${id} definition instance count`);
    assert.equal(module.nets.length, nets, `${id} definition Net count`);
  }
  let occurrences = 0;
  function walk(moduleId) {
    for (const instance of modules.get(moduleId).instances) {
      occurrences++;
      if (instance.module_ref) walk(instance.module_ref);
    }
  }
  walk(circuit.top_module_id);
  assert.equal(occurrences, expectedOccurrences, `${circuit.revision} recursive occurrence count`);
}

verifyInventory(dma, [
  ['DMA2V2', 9, 44], ['Chan', 19, 64], ['Csr', 7, 22], ['Fetch', 8, 19],
  ['Issue', 8, 27], ['Rob', 8, 23], ['WrGen', 6, 23], ['Retire', 9, 35],
], 132);
verifyInventory(noc, [
  ['NOC5', 24, 122], ['InputUnit', 18, 42], ['OutputUnit', 5, 10],
  ['VcAlloc', 20, 70], ['SwAlloc', 20, 70],
], 179);

const dm = netMap(dma);
const expectedDma = new Map();
const addDma = (id, src, ...dst) => expectedDma.set(id, [src, dst]);
addDma('csr_req', endpoint(null, 'csr_req'), endpoint('csr', 'req'));
addDma('csr_rsp', endpoint('csr', 'rsp'), endpoint(null, 'csr_rsp'));
addDma('irq', endpoint('csr', 'irq'), endpoint(null, 'irq'));
for (let ch = 0; ch < 2; ch++) {
  addDma(`hd${ch}`, endpoint('csr', `hd${ch}`), endpoint(`ch${ch}`, 'head'));
  addDma(`k${ch}`, endpoint('csr', `k${ch}`), endpoint(`ch${ch}`, 'kick'));
  addDma(`dn${ch}`, endpoint(`ch${ch}`, 'done'), endpoint('csr', `dn${ch}`));
  addDma(`bz${ch}`, endpoint(`ch${ch}`, 'busy'), endpoint('csr', `busy${ch}`));
  addDma(`ar${ch}`, endpoint(`ch${ch}`, 'ar'), endpoint('ar_arb', `i${ch}`));
  addDma(`arv${ch}`, endpoint(`ch${ch}`, 'arv'), endpoint('ar_arb', `v${ch}`));
  addDma(`arg${ch}`, endpoint('ar_arb', `g${ch}`), endpoint(`ch${ch}`, 'argnt'));
  addDma(`r${ch}`, endpoint('r_dmx', `o${ch}`), endpoint(`ch${ch}`, 'r'));
  addDma(`aw${ch}`, endpoint(`ch${ch}`, 'aw'), endpoint('aw_arb', `i${ch}`));
  addDma(`awv${ch}`, endpoint(`ch${ch}`, 'awv'), endpoint('aw_arb', `v${ch}`));
  addDma(`awg${ch}`, endpoint('aw_arb', `g${ch}`), endpoint(`ch${ch}`, 'awgnt'));
  addDma(`w${ch}`, endpoint(`ch${ch}`, 'w'), endpoint('w_mux', `i${ch}`));
  addDma(`wv${ch}`, endpoint(`ch${ch}`, 'wv'), endpoint('w_mux', `v${ch}`));
  addDma(`wa${ch}`, endpoint('w_mux', `a${ch}`), endpoint(`ch${ch}`, 'wacc'));
  addDma(`b${ch}`, endpoint('b_dmx', `o${ch}`), endpoint(`ch${ch}`, 'b'));
}
addDma('m_ar', endpoint('ar_arb', 'o'), endpoint(null, 'm_ar'));
addDma('m_r', endpoint(null, 'm_r'), endpoint('r_dmx', 'r'));
addDma('m_aw', endpoint('aw_arb', 'o'), endpoint(null, 'm_aw'));
addDma('awpush', endpoint('aw_arb', 'push'), endpoint('w_ord', 'push'));
addDma('gch', endpoint('aw_arb', 'gch'), endpoint('w_ord', 'in'));
addDma('awhold', endpoint('w_ord', 'full'), endpoint('aw_arb', 'hold'));
addDma('wsel', endpoint('w_ord', 'out'), endpoint('w_mux', 'sel'));
addDma('wemp', endpoint('w_ord', 'empty'), endpoint('w_mux', 'emp'));
addDma('wlast', endpoint('w_mux', 'wlast'), endpoint('w_ord', 'pop'));
addDma('m_w', endpoint('w_mux', 'o'), endpoint(null, 'm_w'));
addDma('m_b', endpoint(null, 'm_b'), endpoint('b_dmx', 'b'));
assert.equal(top(dma).nets.length, 44);
assert.deepEqual([...dm.keys()].sort(), [...expectedDma.keys()].sort(), 'DMA2 top-level net inventory');
for (const [id, [src, dst]] of expectedDma) verifyNet(dm, id, src, dst);

const nm = netMap(noc);
const ports = ['N', 'E', 'S', 'W', 'L'];
assert.equal(top(noc).nets.length, 122);
for (let index = 0; index < ports.length; index++) {
  const port = ports[index];
  const iu = `iu${port}`;
  const ou = `ou${port}`;
  const check = (id, src, ...dst) => verifyNet(nm, id, src, dst);
  check(`rx${port}`, endpoint(null, `rx${port}`), endpoint(iu, 'rx'));
  check(`rxv${port}`, endpoint(null, `rxv${port}`), endpoint(iu, 'rx_v'));
  check(`tx${port}`, endpoint(ou, 'tx'), endpoint(null, `tx${port}`));
  check(`txv${port}`, endpoint(ou, 'tx_v'), endpoint(null, `txv${port}`));
  check(`cin${port}`, endpoint(null, `cin${port}`), endpoint(ou, 'credit_in'));
  check(`cout${port}`, endpoint(iu, 'credit_out'), endpoint(null, `cout${port}`));
  check(`ovf${port}`, endpoint(iu, 'ovf'), endpoint(null, `ovf${port}`));
  check(`xin${port}`, endpoint(iu, 'xin'), endpoint('xbar', `in${index}`));
  check(`xo${port}`, endpoint('xbar', `out${index}`), endpoint(ou, 'flit'));
  check(`vfree${port}`, endpoint(ou, 'vc_free'), endpoint('va', `free${index}`));
  check(`valloc${port}`, endpoint('va', `alloc${index}`), endpoint(ou, 'alloc'));
  check(`crok${port}`, endpoint(ou, 'cred_ok'), endpoint('sa', `cr${index}`));
  check(`sagnt${port}`, endpoint('sa', `gnt${index}`), endpoint(iu, 'sa_gnt'));
  check(`sadec${port}`, endpoint('sa', `dec${index}`), endpoint(ou, 'dec_vc'));
  check(`xsel${port}`, endpoint('sa', `xsel${index}`), endpoint(`sxr${port}`, 'd'));
  check(`xselr${port}`, endpoint(`sxr${port}`, 'q'), endpoint('xbar', `s${index}`));
  check(`gv${port}`, endpoint('sa', `gv${index}`), endpoint(`gvr${port}`, 'd'));
  check(`gvr${port}`, endpoint(`gvr${port}`, 'q'), endpoint(ou, 'grant'));
  for (let vc = 0; vc < 2; vc++) {
    check(`vareq${port}_${vc}`, endpoint(iu, `va_req${vc}`), endpoint('va', `rq${index}_${vc}`));
    check(`vagnt${port}_${vc}`, endpoint('va', `gnt${index}_${vc}`), endpoint(iu, `va_gnt${vc}`));
    check(`sareq${port}_${vc}`, endpoint(iu, `sa_req${vc}`), endpoint('sa', `rq${index}_${vc}`));
  }
}
verifyNet(nm, 'coord_in', endpoint(null, 'coord_in'), [endpoint('coord', 'd')]);
verifyNet(nm, 'coord', endpoint('coord', 'q'), ports.map(port => endpoint(`iu${port}`, 'coord')));
console.log('PASS Circuit IR trace/inventory: DMA2 44/44 top Nets, 132 recursive instance occurrences; NoC5 122/122 top Nets, 179 recursive occurrences.');
