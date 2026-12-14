import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const circuit = JSON.parse(fs.readFileSync(path.join(dir, 'circuit.json'), 'utf8'));
const operations = JSON.parse(fs.readFileSync(path.join(dir, 'operations.json'), 'utf8'));
const top = circuit.modules.find((module) => module.id === circuit.top_module_id);
const topModule = top;
const findNet = (module, id) => {
  const net = module.nets.find((candidate) => candidate.id === id);
  return net ? { source: net.source, sinks: net.sinks } : null;
};
const findPorts = (id) => top.instances.find((instance) => instance.id === id)?.ports.map((port) => port.id) ?? [];

const audit = {
  revision: circuit.revision,
  top_module_id: circuit.top_module_id,
  external_w_channel_ports: top.ports.filter((port) => /^(m_w|.*wready|.*w_ready)/i.test(port.id)),
  any_external_ready_ports: top.ports.filter((port) => /ready/i.test(port.id)),
  aw_arbiter_ports: findPorts('aw_arb'),
  w_mux_ports: findPorts('w_mux'),
  w_order_fifo_ports: findPorts('w_ord'),
  relevant_top_nets: Object.fromEntries(
    ['awhold', 'awpush', 'wsel', 'wemp', 'wlast', 'wa0', 'wa1', 'm_w']
      .map((id) => [id, findNet(topModule, id)])),
  operation_scenarios: Object.keys(operations),
  operation_record_shape: '[net_id, prose_description] tuples',
  external_axi_ready_modelled: false,
  source_assumption: circuit.assumptions.find((assumption) => /external AXI READY/i.test(assumption)),
};
process.stdout.write(`${JSON.stringify(audit, null, 2)}\n`);
