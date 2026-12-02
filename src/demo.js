import { query } from './shared.js';

export const demoPassword = 'BakeCafe-demo-26';
export const demoUsers = [
  { id: 'owner', username: 'owner.demo', name: 'Najad Ajmal', role: 'admin', is_owner: 1 },
  { id: 'admin', username: 'admin.demo', name: 'Ansiya', role: 'admin', is_owner: 0 },
  { id: 'demo-admin-third', username: 'adnan.demo', name: 'Adnan', role: 'admin', is_owner: 0 },
  { id: 'packer', username: 'packing.demo', name: 'Packing Controller', role: 'packing', is_owner: 0 },
  { id: 'producer', username: 'production.demo', name: 'Cake Production', role: 'production', is_owner: 0 },
  { id: 'maker', username: 'maker.demo', name: 'Bake Production', role: 'production', is_owner: 0 },
  { id: 'rider-1', username: 'rider1.demo', name: 'Delivery CA29', role: 'rider', is_owner: 0 },
  { id: 'rider-2', username: 'rider2.demo', name: 'Delivery AC69', role: 'rider', is_owner: 0 },
  { id: 'demo-web-controller', username: 'controller.demo', name: 'Web Controller', role: 'controller', is_owner: 0 }
];
// Retain legacy practice logins for orders and shifts already tied to those identities.
const legacyUsers = [
  { id: 'packing-review', username: 'verify.demo', name: 'Leena Paul', role: 'packing', is_owner: 0 },
  { id: 'rider-3', username: 'rider3.demo', name: 'Ravi Menon', role: 'rider', is_owner: 0 }
];
const seededUsers = [...demoUsers, ...legacyUsers];
export const isDemoLogin = username => seededUsers.some(user => user.username === username);
const brandNames = { accadio: 'ACCADIO – The Bake Cafe', caramello: 'Caramello Cakestry', lavanya: 'Lavanya Bakery' };
const branchNames = { central: 'ACCADIO Central Kitchen', caramello: 'Caramello Demo Counter', lavanya: 'Lavanya Demo Counter' };
export async function prepareDemo(db, passwordHash) {
  const ready = await query(db, `SELECT id FROM demo_ready WHERE id=1
    AND EXISTS (SELECT 1 FROM staff WHERE id='demo-admin-third' AND demo=1)
    AND EXISTS (SELECT 1 FROM web_controller_access WHERE demo=1)`).first();
  if (ready) return demoShiftAssets(db);
  const inserts = [
    ...Object.entries(brandNames).map(([id, name]) => query(db, 'INSERT OR IGNORE INTO brands VALUES (?,?)', id, name)),
    ...Object.entries(branchNames).map(([id, name]) => query(db, 'INSERT OR IGNORE INTO branches(id,name) VALUES (?,?)', id, name))
  ];
  for (const user of seededUsers) {
    const role = user.role === 'controller' ? 'packing' : user.role;
    inserts.push(query(db, `INSERT OR IGNORE INTO staff (id,username,name,role,is_owner,password_hash,demo)
      VALUES (?,?,?,?,?,?,1)`, user.id, user.username, user.name, role, user.is_owner, passwordHash));
    inserts.push(query(db, 'UPDATE staff SET name=? WHERE id=? AND username=? AND demo=1 AND role=?',
      user.name, user.id, user.username, role));
    for (const brand of Object.keys(brandNames)) {
      for (const branch of new Set(['central', brand === 'accadio' ? 'central' : brand])) {
        inserts.push(query(db, 'INSERT OR IGNORE INTO staff_scopes VALUES (?,?,?)', user.id, brand, branch));
      }
    }
  }
  inserts.push(query(db, `INSERT OR IGNORE INTO web_controller_access (demo,staff_id)
    SELECT demo,id FROM staff WHERE id='demo-web-controller' AND username='controller.demo' AND demo=1 AND active=1`));
  inserts.push(query(db, 'INSERT OR IGNORE INTO demo_ready (id) VALUES (1)'));
  await db.batch(inserts);
  await demoShiftAssets(db);
}

async function demoShiftAssets(db) {
  const assets = ['phone','vehicle'].flatMap(kind => [1,2,3].map(n => query(db,
    'INSERT OR IGNORE INTO shift_assets(id,branch_id,kind,label) VALUES (?,?,?,?)',
    'demo-'+kind+'-'+n,'central',kind,'Demo '+kind+' '+n)));
  await db.batch(assets);
}
