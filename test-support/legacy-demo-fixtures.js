import { addBusinessDays, businessDate, query } from '../src/shared.js';

import { demoUsers } from "../src/demo.js";
const scenarios = [
  ['1048', 'Asha Demo', 'Chocolate Truffle', 'delivery', 'preparing', '11:30', 'accadio', null, 185000],
  ['1047', 'Rohan Demo', 'Red Velvet', 'delivery', 'ready', '13:00', 'caramello', null, 145000],
  ['1046', 'Maya Demo', 'Vanilla Berry', 'delivery', 'assigned', '14:30', 'accadio', 'rider-1', 120000],
  ['1045', 'Tara Demo', 'Butterscotch', 'delivery', 'completed', '10:15', 'accadio', 'rider-2', 100000],
  ['1044', 'Naveen Demo', 'Classic Chocolate', 'delivery', 'completed', '09:30', 'accadio', 'rider-1', 100000],
  ['1043', 'Diya Demo', 'Pistachio Rose', 'pickup', 'submitted', '17:00', 'caramello', null, 220000],
  ['1042', 'Lavanya Demo Counter', 'Black Forest', 'branch', 'verified', '16:30', 'lavanya', null, 90000],
  ['1041', 'Mira Demo', 'Mango Mousse', 'delivery', 'submitted', '15:00', 'accadio', null, 180000]
];
export async function seedLegacyDemoFixtures(db) {
  const now = new Date().toISOString();
  const today = businessDate();
  const inserts = [];
  for (const [suffix, customer, flavour, type, status, time, brand, rider, price] of scenarios) {
    const id = 'demo-' + suffix;
    const scopeBranch = brand === 'accadio' ? 'central' : brand;
    const prepared = !['submitted', 'preparing'].includes(status);
    const verified = ['verified', 'assigned', 'completed'].includes(status);
    const dueAt = (suffix === '1041' ? addBusinessDays(today, 2) : today) + 'T' + time + ':00+05:30';
    const state = {
      type, customer, recipient: customer, contact: '', address: type === 'delivery' ? 'Fictional bakery delivery address' : '',
      landmark: '', instructions: '', designOrder: suffix === '1041', bulkOrder: false, deliveryCharge: 0, discount: 0,
      acceptedBy: status !== 'submitted' ? 'Devika Raj' : '', needsAck: false,
      check: verified ? { packer: 'Meera Nair', packerId: 'packer', verifier: 'Anu George', verifierId: 'owner', revision: 1, at: now } : null,
      dispatch: rider ? { assignedBy: 'Meera Nair', assignedAt: now, confirmed: true, collectible: price, vehicle: 'Demo vehicle', checks: true, ...(status === 'completed' ? { pickedUpAt: now, pickedUpBy: demoUsers.find(user => user.id === rider).name } : {}) } : null,
      delivery: status === 'completed' ? { receiver: customer, method: 'confirmation', at: now } : null,
      production: {},
      lines: [{
        id: 'line-' + suffix, flavour, weight: '1 kg', quantity: 1, shape: 'Round', design: '',
        inscription: suffix === '1048' ? 'Happy Birthday, Asha!' : '', accessories: '', packaging: '', price,
        assigneeId: status !== 'submitted' ? 'maker' : '', assigneeName: status !== 'submitted' ? 'Ishan Roy' : '',
        makerId: prepared ? 'maker' : '', makerName: prepared ? 'Ishan Roy' : '',
        batch: prepared ? 'DEMO-B' + suffix : '', ready: prepared
      }]
    };
    inserts.push(query(db, `INSERT OR IGNORE INTO orders
      (id,number,brand_id,branch_id,booking_branch,status,state,due_at,created_by,rider_id,created_at,updated_at,invoice_number,packing_number)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, 'AC-' + suffix, brand, 'central', scopeBranch, status,
    JSON.stringify(state), dueAt, 'packer', rider, now, now, verified ? 'INV-' + suffix : null, verified ? 'PK-' + suffix : null));
    inserts.push(query(db, 'INSERT OR IGNORE INTO audit_events VALUES (?,?,?,?,?,?,?,?)',
      id + '-created', id, 'packer', 'Meera Nair', 'create', 1, 'Fictional order booked for the demonstration.', now));
  }
  for (const [id, kind, method, amount, rider, reporter, name] of [
    ['demo-upi', 'receipt', 'upi', 60000, null, 'packer', 'Meera Nair'],
    ['demo-cash', 'receipt', 'cash', 40000, 'rider-1', 'rider-1', 'Arun Varghese'],
    ['demo-handover', 'handover', 'cash', 25000, 'rider-1', 'rider-1', 'Arun Varghese']
  ]) {
    inserts.push(query(db, 'INSERT OR IGNORE INTO audit_events VALUES (?,?,?,?,?,?,?,?)',
      id, 'demo-1044', reporter, name, kind, 1, 'Fictional payment activity.', now));
    inserts.push(query(db, 'INSERT OR IGNORE INTO payment_events VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      id, 'demo-1044', kind, method, amount, reporter, rider, id, now, 'owner', now));
  }
  await db.batch(inserts);
}

