import { query } from './shared.js';

export const demoPassword = 'BakeCafe-demo-26';
export const demoUsers = [
  { id: 'owner', username: 'owner.demo', name: 'Anu George', role: 'admin', is_owner: 1 },
  { id: 'admin', username: 'admin.demo', name: 'Kiran Joseph', role: 'admin', is_owner: 0 },
  { id: 'packer', username: 'packing.demo', name: 'Meera Nair', role: 'packing', is_owner: 0 },
  { id: 'packing-review', username: 'verify.demo', name: 'Leena Paul', role: 'packing', is_owner: 0 },
  { id: 'producer', username: 'production.demo', name: 'Devika Raj', role: 'production', is_owner: 0 },
  { id: 'maker', username: 'maker.demo', name: 'Ishan Roy', role: 'production', is_owner: 0 },
  { id: 'rider-1', username: 'rider1.demo', name: 'Arun Varghese', role: 'rider', is_owner: 0 },
  { id: 'rider-2', username: 'rider2.demo', name: 'Nila Thomas', role: 'rider', is_owner: 0 },
  { id: 'rider-3', username: 'rider3.demo', name: 'Ravi Menon', role: 'rider', is_owner: 0 }
];
const brandNames = { accadio: 'ACCADIO – The Bake Cafe', caramello: 'Caramello Cakestry', lavanya: 'Lavanya Bakery' };
const branchNames = { central: 'ACCADIO Central Kitchen', caramello: 'Caramello Demo Counter', lavanya: 'Lavanya Demo Counter' };
export async function prepareDemo(db, passwordHash) {
  if (await query(db, 'SELECT id FROM demo_ready WHERE id=1').first()) return demoShiftAssets(db);
  const inserts = [
    ...Object.entries(brandNames).map(([id, name]) => query(db, 'INSERT OR IGNORE INTO brands VALUES (?,?)', id, name)),
    ...Object.entries(branchNames).map(([id, name]) => query(db, 'INSERT OR IGNORE INTO branches(id,name) VALUES (?,?)', id, name))
  ];
  for (const user of demoUsers) {
    inserts.push(query(db, `INSERT OR IGNORE INTO staff (id,username,name,role,is_owner,password_hash,demo)
      VALUES (?,?,?,?,?,?,1)`, user.id, user.username, user.name, user.role, user.is_owner, passwordHash));
    for (const brand of Object.keys(brandNames)) {
      for (const branch of new Set(['central', brand === 'accadio' ? 'central' : brand])) {
        inserts.push(query(db, 'INSERT OR IGNORE INTO staff_scopes VALUES (?,?,?)', user.id, brand, branch));
      }
    }
  }
  inserts.push(query(db, 'INSERT OR IGNORE INTO demo_ready VALUES (1)'));
  await db.batch(inserts);
  await demoShiftAssets(db);
}

async function demoShiftAssets(db) {
  const assets = ['phone','vehicle'].flatMap(kind => [1,2,3].map(n => query(db,
    'INSERT OR IGNORE INTO shift_assets(id,branch_id,kind,label) VALUES (?,?,?,?)',
    'demo-'+kind+'-'+n,'central',kind,'Demo '+kind+' '+n)));
  await db.batch(assets);
}
