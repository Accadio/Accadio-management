import { saveInvoiceSnapshot } from './invoice-snapshot.js';
import { shopBrand, shopBrandSQL, shopName } from './shops.js';
import { listFunds } from './funds.js';
import { drafts } from './drafts.js';
import { shifts, shiftSopComplete, pickupChecks } from './shifts.js';
import { addBusinessDays, businessDate, ensure, integer, ledger, orderTotal, query, rolesIn, textField } from './shared.js';

const packing = rolesIn('packing', 'admin');
const production = rolesIn('production', 'admin');
const paymentMethods = ['cash', 'upi', 'bank', 'card', 'prepaid'];
const terminal = new Set(['delivered', 'completed', 'returned', 'cancelled']);
const selectOrders = `SELECT o.*, brands.name AS brand_name, branches.name AS branch_name, booking.name AS booking_name,
  creator.name AS creator_name, rider.name AS rider_name
  FROM active_orders o JOIN brands ON o.brand_id=brands.id JOIN branches ON o.branch_id=branches.id
  JOIN branches booking ON o.booking_branch=booking.id JOIN staff creator ON o.created_by=creator.id
  LEFT JOIN staff rider ON o.rider_id=rider.id`;
const scoped = `(EXISTS (SELECT 1 FROM staff_scopes s WHERE s.staff_id=? AND s.brand_id=o.brand_id AND s.branch_id=o.branch_id
    AND (NOT EXISTS(SELECT 1 FROM staff WHERE id=s.staff_id AND role='production')
      OR EXISTS(SELECT 1 FROM json_each(o.state,'$.lines') item
        WHERE coalesce(json_extract(item.value,'$.productionStaffId'),s.staff_id)=s.staff_id)))
  AND (?='production' OR EXISTS (SELECT 1 FROM staff_scopes s WHERE s.staff_id=? AND s.branch_id=o.booking_branch AND s.brand_id=CASE WHEN json_extract(o.state,'$.shopDispatch')=1
      THEN ${shopBrandSQL('o.booking_branch')} ELSE o.brand_id END)))`;

function staffScope(db, id, brand, branch) {
  return query(db, 'SELECT 1 FROM staff_scopes WHERE staff_id=? AND brand_id=? AND branch_id=?', id, brand, branch).first();
}
async function staffMember(db, id, role, order) {
  const staff = await query(db, `SELECT id,name FROM staff WHERE id=? AND role=? AND active=1 AND NOT EXISTS(SELECT 1 FROM web_controller_access wc WHERE wc.staff_id=staff.id) AND EXISTS
    (SELECT 1 FROM staff_scopes WHERE staff_id=staff.id AND brand_id=? AND branch_id=?) AND (role='production' OR EXISTS
    (SELECT 1 FROM staff_scopes WHERE staff_id=staff.id AND brand_id=? AND branch_id=?))`,
  id, role, order.brand_id, order.branch_id, order.brand_id, order.booking_branch).first();
  ensure(staff, 'Choose an available employee in this order’s branch and brand.');
  return staff;
}
export async function findOrder(db, user, id) {
  const order = await query(db, selectOrders + ' WHERE o.id=? AND ' + scoped + ' AND (?<>\'rider\' OR o.rider_id=?)',
    id, user.id, user.role, user.id, user.role, user.id).first();
  ensure(order, 'Order not found.', 404);
  order.state = JSON.parse(order.state);
  if (order.state.cancellation) order.status = 'cancelled';
  return order;
}
export async function ezzuOrder(db,user,{id,number,branch='',brand='',counter='',next=false,money=false}) {
  const match = next ? "o.status IN ('assigned','picked_up','out','arrived') AND json_extract(o.state,'$.type')='delivery'" :
    id ? 'o.id=?' : 'upper(o.number)=?';
  const values = next ? [] : [id || number];
  const {results}=await query(db,`SELECT o.id,o.number,o.status,o.revision,o.due_at,o.state,b.name AS branch_name,EXISTS(SELECT 1 FROM issued_invoices invoice WHERE invoice.order_id=o.id) AS issued_invoice,
      CASE WHEN ?='admin' AND ?=1 THEN EXISTS(SELECT 1 FROM customer_ledger p
        WHERE p.order_id=o.id AND p.verified_at IS NULL) END AS pending_verification,
      (SELECT json_object('action',a.action,'at',a.at) FROM audit_events a WHERE a.order_id=o.id
        AND a.action IN ('create','submit','accept','assign_maker','revise','edit_booking','ack_revision','line_ready','ack_packing','pack',
          'verify','assign','reassign','accept_pickup','out','arrive','deliver','counter','fail','return_pending','return','complete','cancel_booking','hold')
        AND (?<>'rider' OR a.action IN ('assign','reassign','accept_pickup','out','arrive','deliver','fail','return_pending','return','complete'))
        ORDER BY a.at DESC,a.rowid DESC LIMIT 1) AS last_event,
      CASE WHEN ?='production' THEN (SELECT a.note FROM audit_events a WHERE a.order_id=o.id AND a.action='revise'
        ORDER BY a.at DESC,a.rowid DESC LIMIT 1) END AS cake_revision,
      CASE WHEN ? THEN (SELECT json_group_array(json_object('kind',p.kind,'amount',p.amount,'verified_at',p.verified_at,
        'method',p.method,'rider_id',p.rider_id)) FROM customer_ledger p WHERE p.order_id=o.id) END AS payment_values
    FROM active_orders o JOIN branches b ON b.id=o.branch_id WHERE ${scoped} AND (?<>'rider' OR o.rider_id=?)
      AND (?<>'production' OR (o.status<>'draft' AND COALESCE(json_extract(o.state,'$.cancellation.from'),'')<>'draft'))
      AND (?='' OR o.branch_id=?) AND (?='' OR o.brand_id=?) AND (?='' OR o.booking_branch=?) AND ${match} ORDER BY o.due_at,o.id LIMIT ?`,
    user.role,Number(money),user.role,user.role,Number(money),user.id,user.role,user.id,user.role,user.id,user.role,branch,branch,brand,brand,counter,counter,...values,number?12:1).all();
  if(!results.length) return null;
  if(results.length>1) return {matches:results.map(({id,number,branch_name})=>({id,number,branch_name}))};
  const [row]=results;
  row.state=JSON.parse(row.state);
  if(user.role==='production' && row.state.lines.some(line=>line.productionStaffId)) {
    row.state.lines=row.state.lines.filter(line=>line.productionStaffId===user.id);
    row.cake_revision=null;
  }
  if (row.state.cancellation) row.status='cancelled';
  row.last_event=JSON.parse(row.last_event);
  if (money) row.money=ledger(JSON.parse(row.payment_values),orderTotal(row.state),user.role==='rider'?user.id:null);
  delete row.payment_values;
  return row;
}
// Share the workspace scope with Ezzu. Return only queue fields needed for the reply.
export async function ezzuQueue(db,user,{branch='',brand='',counter='',kind='due'}={}) {
  ensure(['admin','packing','production','rider'].includes(user.role),'Queue access is required.',403);
  const today=businessDate();
  const {results}=await query(db,`WITH eligible AS (
    SELECT o.id,o.number,o.status,o.revision,o.due_at,b.name AS branch_name,o.state,
      CASE WHEN substr(o.due_at,1,10)<? THEN 'overdue'
        WHEN substr(o.due_at,1,10)=? THEN 'today' ELSE 'upcoming' END AS period,
      CASE WHEN ?='admin' THEN EXISTS(SELECT 1 FROM customer_ledger p WHERE p.order_id=o.id AND p.verified_at IS NULL) END AS pending
    FROM active_orders o JOIN branches b ON b.id=o.branch_id JOIN staff creator ON creator.id=o.created_by
    WHERE ${scoped} AND creator.demo=? AND (?='' OR o.branch_id=?) AND (?='' OR o.brand_id=?)
      AND (?='' OR o.booking_branch=?) AND (?<>'rider' OR (o.rider_id=? AND o.status IN
        ('assigned','picked_up','out','arrived','failed','return_pending')))
      AND o.status NOT IN ('draft','delivered','completed','returned')
      AND json_extract(o.state,'$.cancellation') IS NULL
      AND (?<>'branch' OR json_extract(o.state,'$.type')='branch')
      AND (?<>'due' OR substr(o.due_at,1,10)<=?)
      AND (?<>'production' OR o.status IN ('submitted','preparing','hold') OR
        (substr(o.due_at,1,10)=? AND o.status IN ('ready','verified')))
  ), ranked AS (
    SELECT *, count(*) OVER(PARTITION BY period) AS total,
      row_number() OVER(PARTITION BY period ORDER BY due_at,id) AS slot FROM eligible
  ) SELECT * FROM ranked WHERE slot<=10 ORDER BY due_at,id`,
  today,today,user.role,user.id,user.role,user.id,user.demo,branch,branch,brand,brand,counter,counter,user.role,user.id,
  kind,kind,today,user.role,today).all();
  return {today,rows:results.map(({state,...row})=>{
    const saved=JSON.parse(state);
    const lines=saved.lines.filter(line=>user.role!=='production'||!line.productionStaffId||line.productionStaffId===user.id);
    return {...row,type:saved.type,needsAck:saved.needsAck,packed:Boolean(saved.check?.packerId),
      shortage:lines.some(line=>line.transfer?.short),
      awaitingReceipt:lines.some(line=>(line.transfer?.sent||0)>(line.transfer?.received||0)+(line.transfer?.short||0)+(line.transfer?.closed||0)),
      lines:lines.map(line=>({product:line.product||line.flavour,ready:line.ready,
        started:line.productionStaffId?Boolean(line.preparationStartedAt):row.status!=='submitted',
        transfer:line.transfer,quantity:line.quantity,unit:line.unit}))};
  })};
}

export async function ezzuHistory(db,user,order) {
  const {results}=await query(db,`SELECT at,action FROM audit_events
    WHERE order_id=? AND (?<>'rider' OR (at>=? AND action IN
      ('assign','reassign','accept_pickup','out','arrive','deliver','fail','return_pending','return','complete')))
      AND (?<>'production' OR action NOT IN ('receipt','handover','verify_payment','refund','allocate','edit_payment'))
      AND (?=0 OR actor_id=? OR action IN ('create','submit','cancel_booking','verify'))
    ORDER BY at DESC,rowid DESC LIMIT 10`,
  order.id,user.role,order.state.dispatch?.assignedAt||'',user.role,
  Number(user.role==='production'&&order.state.lines.some(line=>line.productionStaffId)),user.id).all();
  return results;
}

export async function ezzuPendingVerification(db,user,{branch,brand,counter,completedOnly=true}){
  ensure(user.role==='admin','Admin access is required.',403);
  const {results}=await query(db,`SELECT o.id,o.number,b.name AS branch_name,COUNT(*) AS pending,
      COUNT(*) OVER() AS total_orders
    FROM active_orders o JOIN branches b ON b.id=o.branch_id JOIN customer_ledger p ON p.order_id=o.id
    WHERE ${scoped} AND (?=0 OR o.status IN ('delivered','completed'))
      AND json_extract(o.state,'$.cancellation') IS NULL AND p.kind='receipt' AND p.verified_at IS NULL
      AND (?='' OR o.branch_id=?) AND (?='' OR o.brand_id=?) AND (?='' OR o.booking_branch=?)
    GROUP BY o.id ORDER BY o.due_at,o.number LIMIT 8`,
    user.id,user.role,user.id,Number(completedOnly),branch,branch,brand,brand,counter,counter).all();
  return results;
}

export async function ezzuLedgerSummary(db,user,branch,brand) {
  ensure(user.role==='admin','Admin access is required.',403);
  const today=businessDate();
  const {results}=await query(db,`SELECT b.name AS branch,
      SUM(CASE WHEN p.method='upi' AND p.rider_id IS NULL
        AND date(p.verified_at,'+05:30')=? THEN CASE p.kind WHEN 'receipt' THEN p.amount WHEN 'refund' THEN -p.amount ELSE 0 END ELSE 0 END) AS directUpi,
      SUM(CASE WHEN p.method='cash' AND p.rider_id IS NOT NULL
        THEN CASE p.kind WHEN 'receipt' THEN p.amount WHEN 'handover' THEN -p.amount ELSE 0 END ELSE 0 END) AS riderCash
    FROM customer_ledger p JOIN active_orders o ON o.id=p.order_id JOIN branches b ON b.id=o.branch_id
    WHERE p.verified_at IS NOT NULL AND ${scoped} AND (?='' OR o.branch_id=?) AND (?='' OR o.brand_id=?)
    GROUP BY b.id,b.name ORDER BY b.name`,
    today,user.id,user.role,user.id,branch,branch,brand,brand).all();
  return {today,rows:results};
}
export async function ezzuBranches(db,user,branchId) {
  if (user.role!=='admin') return [];
  const {results}=await query(db,`SELECT b.id,b.name,b.opening_hours FROM branches b WHERE (?='' OR b.id=?)
    AND EXISTS(SELECT 1 FROM staff_scopes WHERE staff_id=? AND branch_id=b.id)
    AND NOT EXISTS(SELECT 1 FROM staff_scopes s WHERE s.branch_id=b.id AND NOT EXISTS(
      SELECT 1 FROM staff_scopes mine WHERE mine.staff_id=? AND mine.branch_id=s.branch_id AND mine.brand_id=s.brand_id))
    AND NOT EXISTS(SELECT 1 FROM staff_scopes s JOIN staff owner ON owner.id=s.staff_id WHERE s.branch_id=b.id AND owner.demo<>?)`,
  branchId,branchId,user.id,user.id,user.demo).all();
  return results;
}
function presentOrder(order, user, payments, events = [], readyEvidence = []) {
  const { state, ...record } = order;
  record.branch_name=shopName(record.branch_id,record.branch_name);
  record.booking_name=shopName(record.booking_branch,record.booking_name);
  if (user.role === 'rider') {
    return {
      ...record, state: { type: state.type, recipient: state.recipient, contact: state.contact, address: state.address,
        landmark: state.landmark, instructions: state.instructions, dispatch: state.dispatch, delivery: state.delivery,
        deliveryFailure: state.deliveryFailure,
        lines: state.lines.map(({ id, product, flavour, weight, quantity, shape,unit,packaging }) => ({ id,product,flavour,weight,quantity,shape,unit,packaging })) },
      money: {...ledger(payments, orderTotal(state), user.id),advance:payments.filter(p=>p.kind==='receipt'&&p.verified_at&&p.is_advance).reduce((sum,p)=>sum+p.amount,0)},
      payments: payments.filter(payment => payment.rider_id === user.id || payment.reported_by === user.id),
      events: events.filter(event => ['assign', 'reassign', 'accept_pickup', 'out', 'arrive', 'deliver', 'fail', 'return_pending', 'return', 'complete'].includes(event.action)),
      evidence: readyEvidence.filter(item => item.kind === 'delivery')
    };
  }
  const result = { ...record, state, money: ledger(payments, orderTotal(state)), payments, events, evidence: readyEvidence };
  if (user.role === 'production') {
    const { contact, recipient, address, landmark, instructions, dispatch, delivery, discount, deliveryCharge, ...productionState } = state;
    const targeted = state.lines.some(line=>line.productionStaffId);
    const lines = state.lines.filter(line=>!targeted || !line.productionStaffId || line.productionStaffId===user.id)
      .map(({ price, ...line }) => line);
    const { invoice_number, packing_number, ...productionRecord } = record;
    const { customer, ...workState } = productionState;
    return { ...productionRecord, state: { ...workState, lines, instructions }, payments: [], evidence: readyEvidence.filter(item => item.kind === 'design'),
      events: events.filter(event => targeted
        ? ['create','submit','cancel_booking','verify'].includes(event.action) || event.actor_id===user.id
        : !['receipt','handover','verify_payment','refund','allocate','invoice_version','document_invoice'].includes(event.action))
        .map(({actor_id,...event})=>event) };
  }
  return result;
}
export async function reportOrders(db,user,from,until){
  ensure([from,until].every(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)) && until>=from && Date.parse(until)-Date.parse(from)<=732*86400000,'Invalid comparison period.');
  const args=[user.id,user.role,user.id,user.role,user.id,user.role,from,until];
  const where=scoped+" AND (?<>'rider' OR o.rider_id=?) AND (?<>'production' OR o.status<>'draft') AND json_extract(o.state,'$.cancellation') IS NULL AND substr(o.due_at,1,10) BETWEEN ? AND ?";
  const [orders,payments]=await db.batch([query(db,selectOrders+' WHERE '+where,...args),
    query(db,"SELECT p.* FROM customer_ledger p JOIN active_orders o ON o.id=p.order_id WHERE "+where+" AND ?<>'production'",...args,user.role)]);
  const byOrder=Object.groupBy(payments.results,p=>p.order_id);
  return orders.results.map(o=>presentOrder({...o,state:JSON.parse(o.state)},user,byOrder[o.id]||[]));
}
export async function ownerDailyLedger(db,user,day,{brand,branch,counter}) {
  ensure(user.role==='admin','Admin access is required.',403);
  const {results}=await query(db,`WITH allowed AS (
    SELECT o.* FROM active_orders o WHERE ${scoped}
      AND (?='' OR o.brand_id=?) AND (?='' OR o.branch_id=?) AND (?='' OR o.booking_branch=?)
      AND coalesce(json_extract(o.state,'$.shopDispatch'),0)=0
  ), balances AS (
    SELECT o.id,
      sum(CASE WHEN p.verified_at IS NOT NULL THEN (CASE p.kind WHEN 'receipt' THEN p.amount WHEN 'refund' THEN -p.amount ELSE 0 END) ELSE 0 END) AS paid,
      sum(CASE WHEN date(p.verified_at,'+330 minutes')=? THEN (CASE p.kind WHEN 'receipt' THEN p.amount WHEN 'refund' THEN -p.amount ELSE 0 END) ELSE 0 END) AS collected,
      sum(CASE WHEN p.verified_at IS NOT NULL AND p.method='cash' AND p.rider_id IS NOT NULL
        THEN (CASE p.kind WHEN 'receipt' THEN p.amount WHEN 'handover' THEN -p.amount ELSE 0 END) ELSE 0 END) AS riderCash
    FROM allowed o LEFT JOIN customer_ledger p ON p.order_id=o.id GROUP BY o.id
  )
  SELECT o.booking_branch AS shop,o.brand_id,b.name,
    sum(EXISTS(SELECT 1 FROM audit_events a WHERE a.order_id=o.id AND a.action='deliver' AND date(a.at,'+330 minutes')=?)) AS deliveries,
    sum(EXISTS(SELECT 1 FROM audit_events a WHERE a.order_id=o.id AND a.action='return' AND date(a.at,'+330 minutes')=?)) AS returned,
    sum(p.collected) AS collections,sum(p.riderCash) AS riderCash,
    sum(CASE WHEN o.invoice_number IS NOT NULL AND o.status NOT IN ('draft','cancelled')
      THEN max(0,coalesce((SELECT sum(json_extract(value,'$.price')*json_extract(value,'$.quantity')) FROM json_each(o.state,'$.lines')),0)
        +coalesce(json_extract(o.state,'$.deliveryCharge'),0)-coalesce(json_extract(o.state,'$.discount'),0)-p.paid) ELSE 0 END) AS outstanding
    FROM allowed o JOIN branches b ON b.id=o.booking_branch JOIN balances p ON p.id=o.id
    GROUP BY o.booking_branch,o.brand_id,b.name ORDER BY b.name`,
    user.id,user.role,user.id,brand,brand,branch,branch,counter,counter,day,day,day).all();
  return results.map(row=>({...row,name:shopName(row.shop,row.name)}));
}
export async function workspace(db, user) {
  const today = businessDate();
  const results = await db.batch([
    query(db, `WITH authorised AS (` + selectOrders + ' WHERE ' + scoped + ` AND (?<>'rider' OR o.rider_id=?)
      AND (?<>'production' OR o.status<>'draft'))
      SELECT * FROM authorised WHERE (status NOT IN ('completed','delivered','returned') AND json_extract(state,'$.cancellation') IS NULL)
        OR substr(due_at,1,10)=? OR id IN (SELECT id FROM authorised ORDER BY due_at DESC,created_at DESC LIMIT 250)
      ORDER BY due_at DESC,created_at DESC`,user.id,user.role,user.id,user.role,user.id,user.role,today),
    query(db, `SELECT DISTINCT s.brand_id,s.branch_id,brands.name AS brand,branches.name AS branch,
      branches.address AS branch_address,branches.contact AS branch_contact,branches.opening_hours AS branch_hours,branches.location_kind
      FROM staff_scopes s JOIN brands ON s.brand_id=brands.id JOIN branches ON s.branch_id=branches.id WHERE s.staff_id=? ORDER BY s.branch_id`, user.id),
    query(db, `SELECT DISTINCT staff.id,staff.name,staff.role,s.brand_id,s.branch_id FROM staff
      JOIN staff_scopes s ON s.staff_id=staff.id JOIN staff_scopes mine ON mine.staff_id=? AND mine.brand_id=s.brand_id AND mine.branch_id=s.branch_id
      WHERE staff.active=1 AND NOT EXISTS(SELECT 1 FROM web_controller_access wc WHERE wc.staff_id=staff.id) AND staff.role IN ('production','rider') AND ?<>'rider' ORDER BY staff.name`, user.id, user.role),
    query(db, `SELECT p.*, EXISTS(SELECT 1 FROM audit_events a WHERE a.id=p.id AND (a.note='Advance reported. Verification pending.' OR a.action='allocate')) AS is_advance, reporter.role AS reporter_role, reporter.name AS reporter_name, verifier.name AS verifier_name FROM customer_ledger p
      JOIN active_orders o ON p.order_id=o.id JOIN staff reporter ON reporter.id=p.reported_by
      LEFT JOIN staff verifier ON verifier.id=p.verified_by WHERE ` + scoped + " AND (?<>'rider' OR o.rider_id=?)",
    user.id, user.role, user.id, user.role, user.id),
    query(db, 'SELECT alert_id FROM alert_acknowledgements WHERE staff_id=?', user.id),
    query(db,`SELECT n.* FROM order_notifications n JOIN active_orders o ON o.id=n.order_id WHERE `+scoped+`
      AND n.audience=? AND n.recipient IN ('',?) AND (?<>'rider' OR (o.rider_id=? AND n.at>=json_extract(o.state,'$.dispatch.assignedAt')))
      ORDER BY n.at DESC`,user.id,user.role,user.id,user.role,user.id,user.role,user.id)
  ]);
  const paymentsByOrder = Object.groupBy(results[3].results, payment => payment.order_id);
  const deadline=user.role==='production'?(await query(db,'SELECT deadline_minutes FROM business_settings WHERE demo=?',user.demo).first())?.deadline_minutes??60:60;
  const acknowledged = new Set(results[4].results.map(row => row.alert_id));
  const notifications=Object.groupBy(results[5].results,n=>n.order_id);
  const alerts = [];
  const orders = results[0].results.map(order => {
    order.state = JSON.parse(order.state);
    if (order.state.cancellation) order.status = 'cancelled';
    const presented = presentOrder(order, user, paymentsByOrder[order.id] ?? []);
    const notices=notifications[order.id]||[];
    for(const n of notices){
      if (order.status === 'cancelled' && n.type !== 'cancelled') continue;
      const id=order.id+':event:'+n.event_id;
      alerts.push({id,type:n.type,message:n.message,orderId:order.id,number:order.number,acknowledged:acknowledged.has(id)});
    }
    const add = (type, message, token=order.revision) => {
      if(notices.some(n=>n.type===type))return;
      const id = order.id + ':' + type + ':' + token;
      alerts.push({ id, type, message, orderId: order.id, number: order.number, acknowledged: acknowledged.has(id) });
    };
    if(user.role==='production' && order.status !== 'cancelled'){
      if(order.status==='submitted') add('submitted','New order · accept for Production.');
      for(const line of order.state.lines.filter(l=>l.assigneeId===user.id && !l.ready))
        add('maker','Assigned cake · record preparation.',line.id+':'+order.revision);
      const until=Date.parse(order.due_at)-Date.now();
      if(['submitted','preparing'].includes(order.status)&&until>0&&until<=deadline*60000) add('deadline','Due within '+deadline+' minutes · check preparation.');
    }
    if(user.role==='rider' && ['assigned','out'].includes(order.status))
      add(order.status,order.status==='assigned'?'Assigned delivery · accept pickup.':'Dispatched · confirm arrival.',order.state.dispatch?.assignedAt || order.revision);
    if(packing(user) && order.status==='hold') add('hold','Order on hold · review the reason and arrange rework.');
    if(user.role==='admin'){
      for(const payment of presented.payments.filter(p=>!p.verified_at)) add('payment','Payment pending · review the ledger.',payment.id);
      for(const line of order.state.lines.filter(l=>l.transfer?.short)) add('shortage','Branch shortage · reconcile the transfer.',line.id+':'+line.transfer.short);
    }
    if (packing(user) && order.status === 'ready') add('ready', 'Ready for Packing');
    if (production(user) && order.state.needsAck) add('revision', 'Updated specifications require acknowledgement');
    if (user.role !== 'rider' && !terminal.has(order.status) && order.status !== 'draft') {
      if ((order.state.designOrder || order.state.bulkOrder) && order.due_at.slice(0, 10) === addBusinessDays(today, 2)) add('design', 'Design or bulk order due in two days');
      if (Date.parse(order.due_at) < Date.now()) add('overdue', 'Order is past its due time');
    }
    if (packing(user) && ['failed', 'return_pending'].includes(order.status)) add('failed', 'Delivery needs follow-up');
    if (user.role === 'admin' && presented.money.cashHeld > 0 && order.state.delivery &&
        Date.now() - Date.parse(order.state.delivery.at) > 172_800_000) add('cash', 'Rider settlement is more than two days overdue');
    return presented;
  });
  return { today, orders, funds:await listFunds(db,user), drafts:packing(user)?await drafts(db,user):[], shifts:await shifts(db,user), scopes: results[1].results.map(scope=>({...scope,branch:shopName(scope.branch_id,scope.branch)})), staff: results[2].results, alerts };
}
export async function detail(db, user, id) {
  const order = await findOrder(db, user, id);
  ensure(user.role !== 'production' || (order.status !== 'draft' && order.state.cancellation?.from !== 'draft'), 'Order not found.', 404);
  const [payments, events, evidence, reservations] = await db.batch([
    query(db, `SELECT p.*, EXISTS(SELECT 1 FROM audit_events a WHERE a.id=p.id AND (a.note='Advance reported. Verification pending.' OR a.action='allocate')) AS is_advance, reporter.role AS reporter_role, reporter.name AS reporter_name, verifier.name AS verifier_name FROM customer_ledger p
      JOIN staff reporter ON reporter.id=p.reported_by LEFT JOIN staff verifier ON verifier.id=p.verified_by WHERE p.order_id=? ORDER BY reported_at`, id),
    query(db, `SELECT a.id,a.actor_id,a.actor_name,a.action,a.revision,
      CASE WHEN a.action='invoice_version' THEN json_extract(a.note,'$.reason') ELSE a.note END AS note,a.at,r.actor_role
      FROM audit_events a LEFT JOIN order_event_roles r ON r.event_id=a.id WHERE a.order_id=? ORDER BY a.at DESC,a.rowid DESC`, id),
    query(db, 'SELECT id,kind,mime,created_at FROM evidence WHERE order_id=? ORDER BY created_at', id),
    query(db,'SELECT r.line_id,r.quantity,l.batch_reference,l.expires_on,l.quantity-l.reserved-l.consumed AS available FROM cake_reservations r JOIN finished_cake_lots l ON l.id=r.lot_id WHERE r.order_id=? AND r.released_at IS NULL AND ?<>\'rider\'',id,user.role)
  ]);
  const presented=presentOrder(order, user, payments.results, events.results, evidence.results);
  return {...presented,reservations:reservations.results.filter(r=>presented.state.lines.some(line=>line.id===r.line_id))};
}
function orderDueAt(data) {
  const dueDate = textField(data.dueDate, 10, true);
  const dueTime = textField(data.dueTime, 5, true);
  ensure(/^\d{4}-\d{2}-\d{2}$/.test(dueDate) && /^\d{2}:\d{2}$/.test(dueTime) &&
    Number(dueTime.slice(0, 2)) < 24 && Number(dueTime.slice(3)) < 60, 'Choose a valid due date and time.');
  const dueAt = dueDate + 'T' + dueTime + ':00+05:30';
  ensure(Number.isFinite(Date.parse(dueAt)) && businessDate(new Date(dueAt)) === dueDate, 'Choose a valid due date.');
  return dueAt;
}
function orderInput(data) {
  ensure(['delivery', 'pickup', 'branch'].includes(data.type), 'Choose an order type.');
  const dueAt = orderDueAt(data);
  ensure(Array.isArray(data.lines) && data.lines.length >= 1 && data.lines.length <= 12, 'Add between 1 and 12 cake lines.');
  const shopDispatch=data.type==='branch' && data.shopDispatch===true;
  const transfer = data.type==='branch' && (shopDispatch || data.lines.some(line=>line.product || line.productionStaffId || line.unit));
  const routedCustomer=data.type!=='branch' && data.lines.some(line=>line.section);
  const lines = data.lines.map(line => ({
    id: crypto.randomUUID(),
    ...(transfer ? { product:textField(line.product,80,true), unit:textField(line.unit,35,true),
      ...(shopDispatch ? {section:textField(line.section,16,true), workVersion:0} :
        {productionStaffId:textField(line.productionStaffId,80,true)}) } : {}),
    ...(routedCustomer?{section:textField(line.section,16,true),product:textField(line.product,80,line.section==='bake')||'Cake',unit:line.section==='bake'?'pieces':'cakes'}:{}),
    flavour: textField(transfer || (routedCustomer&&line.section==='bake') ? line.flavour || line.product : line.flavour, 80, true),
    weight: textField(line.weight, 35, !transfer && line.section!=='bake'),
    quantity: integer(line.quantity, 1, 500, 'quantity'), shape: textField(line.shape, 80), design: textField(line.design, 300),
    inscription: textField(line.inscription, 250), accessories: textField(line.accessories, 180), packaging: textField(line.packaging, 180),
    price: integer(transfer ? 0 : line.price, 0, 100_000_000, 'unit price'), ready: false
  }));
  const customer = textField(data.customer, 120, !transfer);
  const state = {
    type: data.type, ...(shopDispatch && {shopDispatch}), customer, recipient: textField(data.recipient, 120) || customer, contact: textField(data.contact, 40),
    address: textField(data.address, 350, data.type === 'delivery'), landmark: textField(data.landmark, 250), instructions: textField(data.instructions, 350),
    designOrder: data.designOrder === true, bulkOrder: data.bulkOrder === true, lines,
    deliveryCharge: integer(shopDispatch?0:data.deliveryCharge ?? 0, 0, 10_000_000, 'delivery charge'), discount: integer(shopDispatch?0:data.discount ?? 0, 0, 50_000_000, 'discount'),
    acceptedBy: '', needsAck: false, check: null, dispatch: null, delivery: null, production: {}
  };
  ensure(orderTotal(state) >= 0, 'The discount exceeds the order amount.');
  return { state, dueAt };
}
function validId(value) {
  return /^[a-zA-Z0-9_-]{8,80}$/.test(value ?? '');
}
function audit(db, id, orderId, user, action, revision, note, at) {
  return query(db, 'INSERT INTO audit_events VALUES (?,?,?,?,?,?,?,?)', id, orderId, user.id, user.name, action, revision, note, at);
}
export async function createOrder(db, user, data) {
  ensure(packing(user), 'Packing access is required.', 403);
  ensure(validId(data.requestId), 'Invalid request ID.');
  const previous = await query(db, 'SELECT actor_id,order_id,action FROM audit_events WHERE id=?', data.requestId).first();
  if (previous) {
    ensure(previous.actor_id === user.id && previous.action === 'create', 'This request ID was already used.', 409);
    return detail(db, user, previous.order_id);
  }
  const { state, dueAt } = orderInput(data);
  const branch = textField(data.branch, 30, true);
  const booking = textField(data.bookingBranch, 30, true);
  const brand=state.shopDispatch?shopBrand(branch):textField(data.brand,30,true);
  const destinationBrand=state.shopDispatch?shopBrand(booking):brand;
  ensure(brand && destinationBrand,'Choose two of the three shops.');
  ensure(await staffScope(db, user.id, brand, branch) && await staffScope(db, user.id, destinationBrand, booking), 'This branch or brand is outside your scope.', 403);
  if(state.type==='branch')ensure(branch!==booking,'Select different supplying and receiving branches.');
  if(state.shopDispatch || state.lines.some(line=>line.section)) {
    const teams={cake:'cake production',bake:'bake production'};
    const sectionIds=new Map();
    for(const section of new Set(state.lines.map(line=>line.section))) {
      ensure(Object.hasOwn(teams,section),'Choose Cake Production or Bake Production.');
      const {results}=await query(db,`SELECT staff.id FROM staff JOIN staff_scopes s ON s.staff_id=staff.id
        WHERE staff.active=1 AND staff.demo=? AND staff.role='production' AND lower(staff.name)=?
        AND s.brand_id=? AND s.branch_id=? LIMIT 2`,user.demo,teams[section],brand,branch).all();
      ensure(results.length===1,'Ask Admin to assign '+teams[section]+' to the sending shop.',409);
      sectionIds.set(section,results[0].id);
    }
    for(const line of state.lines)line.productionStaffId=sectionIds.get(line.section);
  }
  const targeted=state.lines.some(line=>line.productionStaffId);
  if(targeted) {
    if(state.type==='branch'){
      const receiving=await query(db,'SELECT name FROM branches WHERE id=?',booking).first();
      state.customer=shopName(booking,receiving.name);
      state.recipient=state.customer;
    }
    const assignments=new Map();
    for(const staffId of new Set(state.lines.map(line=>line.productionStaffId)))
      assignments.set(staffId,await staffMember(db,staffId,'production',{brand_id:brand,branch_id:branch,booking_branch:booking}));
    for(const line of state.lines) {
      line.assigneeId=line.productionStaffId;
      line.assigneeName=assignments.get(line.productionStaffId).name;
    }
  }
  const duplicate = state.type==='branch' ? null : await query(db, `SELECT number FROM active_orders WHERE brand_id=? AND booking_branch=?
    AND json_extract(state,'$.cancellation') IS NULL
    AND substr(due_at,1,10)=? AND lower(json_extract(state,'$.customer'))=lower(?) LIMIT 1`,
  brand, booking, dueAt.slice(0, 10), state.customer).first();
  ensure(!duplicate || data.confirmDuplicate === true, 'Possible duplicate ' + (duplicate?.number ?? '') + '. Review it or confirm the duplicate warning.', 409);
  const at = new Date().toISOString();
  const submitted = data.sendToProduction===true || state.type==='branch' && !targeted;
  if (submitted) state.submittedAt = at;
  const id = crypto.randomUUID();
  const number = 'AC-' + crypto.randomUUID().slice(0, 8).toUpperCase();
  const invoiceNumber=submitted && state.type!=='branch'?'INV-'+number.slice(3):null;
  const statements = [
    query(db, `INSERT INTO orders (id,number,brand_id,branch_id,booking_branch,status,state,due_at,created_by,created_at,updated_at,invoice_number)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE (COALESCE((SELECT version FROM booking_drafts WHERE id=? AND actor=?),0)=?
      AND NOT EXISTS(SELECT 1 FROM booking_drafts WHERE id=? AND actor<>?) AND NOT EXISTS(SELECT 1 FROM retired_booking_requests WHERE id=?) AND NOT EXISTS(SELECT 1 FROM removal_log WHERE kind='draft' AND record_id=?))`, id, number, brand, branch, booking, submitted?'submitted':'draft', JSON.stringify(state), dueAt, user.id, at, at,invoiceNumber,
      data.requestId,user.id,data.draftVersion??0,data.requestId,user.id,data.requestId,data.requestId),
    audit(db, data.requestId, id, user, 'create', 1, state.shopDispatch?'Shop dispatch created.':duplicate ? 'Order booked after confirming duplicate warning for ' + duplicate.number + '.' : 'Order booked.', at)
  ];
  if(invoiceNumber)statements.push(saveInvoiceSnapshot(db,{id,revision:1,state,due_at:dueAt},user,at,'Issued on submission.',data.requestId));
  if(submitted) {
    const eventId=crypto.randomUUID();
    statements.push(audit(db,eventId,id,user,'submit',1,'Available in the Production queue.',at));
    for(const recipient of targeted ? new Set(state.lines.map(line=>line.productionStaffId)) : [''])
      statements.push(query(db,'INSERT INTO order_notifications VALUES(?,?,?,?,?,?,?)',eventId,id,'production',recipient,
        'submitted',state.shopDispatch?'New Shop Dispatch · review your assigned items.':'Submitted · review the Production sheet.',at));
  }
  const advance = integer(data.advance ?? 0, 0, orderTotal(state), 'advance');
  if (advance) {
    const event = crypto.randomUUID();
    const method = textField(data.advanceMethod, 20, true);
    ensure(paymentMethods.includes(method), 'Choose a valid advance payment method.');
    const reference = method === 'cash' ? event : textField(data.advanceReference, 120, true);
    statements.push(audit(db, event, id, user, 'receipt', 1, 'Advance reported. Verification pending.', at),
      query(db, `INSERT INTO payment_events (id,order_id,kind,method,amount,reported_by,reference,reported_at) VALUES (?,?,?,?,?,?,?,?)`,
      event, id, 'receipt', method, advance, user.id, reference, at),
      query(db,'INSERT INTO order_notifications VALUES(?,?,?,?,?,?,?)',event,id,'admin','','payment','Advance recorded · awaiting verification.',at));
  }
  statements.push(query(db,'DELETE FROM booking_drafts WHERE id=? AND actor=? AND version=?',data.requestId,user.id,data.draftVersion??0));
  try { await db.batch(statements); }
  catch(error) {
    const retry=await query(db,"SELECT order_id FROM audit_events WHERE id=? AND actor_id=? AND action='create'",data.requestId,user.id).first();
    if (retry) return detail(db,user,retry.order_id);
    ensure(!/FOREIGN KEY/.test(error.message),'Draft changed. Reopen it before booking.',409);
    throw error;
  }
  return detail(db, user, id);
}
function assertAction(allowed, states, user, order) {
  ensure(allowed(user), 'Your workspace cannot perform this action.', 403);
  ensure(states.includes(order.status), 'This action does not match the current order status.', 409);
}
const onlyRider = rolesIn('rider');
const staffPayment = rolesIn('admin', 'packing', 'rider');

function prepareLine(state, id) {
  const line = state.lines.find(item => item.id === id);
  ensure(line, 'Choose an order line.');
  return line;
}
function eventNotices(order,action,recipient){
  const notices=[];
  const add=(audience,type,message,to='')=>notices.push({audience,type,message,to});
  if(action==='submit') {
    for(const assignee of order.state.lines.some(line=>line.productionStaffId)?new Set(order.state.lines.map(line=>line.productionStaffId)):[''])
      add('production','submitted',order.state.shopDispatch?'New Shop Dispatch · review your assigned items.':'Submitted · review the Production sheet.',assignee);
  }
  if(action==='edit_booking' && order.status!=='draft') {
    add('production','revision','Order revised · check the new due time and instructions.');
    if(order.state.acceptedBy) add('packing','revision','Order revised · review the booking before dispatch.');
  }
  if(action==='cancel_booking' && order.status!=='draft') add('production','cancelled','Order cancelled · stop work on this booking.');
  if(action==='cancel_booking' && order.status!=='draft') add('packing','cancelled','Order cancelled · stop fulfilment.');
  if(action==='cancel_booking') add('admin','cancelled','Order cancelled · review the reason in the timeline.');
  if(action==='assign_maker') add('production','maker','Assigned cake · review your preparation work.',recipient);
  if(action==='revise') add('production','revision','Specifications changed · review the revision.');
  if(action==='line_ready' && order.state.shopDispatch)
    add('packing','ready','Shop Dispatch item ready · check the prepared quantity.');
  if(action==='line_ready' && order.status==='ready' && !order.state.shopDispatch) add('packing','ready','Ready for Packing · verify the cakes.');
  if(action==='correct_preparation') add('packing','revision','Preparation details corrected · review the cake record.');
  if(['hold','release_hold','fail','return_pending','return'].includes(action))
    add('packing',action==='fail'||action==='return_pending'?'failed':action,'Order exception · review the timeline and coordinate handover.');
  if(['assign','reassign','out'].includes(action))
    add('rider',order.status,action==='out'?'Dispatched · confirm arrival.':'Assignment changed · open My Deliveries.',order.rider_id);
  const adminEvents = {
    receipt:['payment','Payment recorded · awaiting verification.'],
    edit_payment:['payment','Payment corrected · review the pending entry.'],
    verify_payment:['verified_payment','Ledger entry verified · view the updated balance.'],
    refund:['payment','Refund recorded · review verification.'],
    handover:['payment','Cash handover recorded · verify the settlement.'],
    fail:['failed','Delivery failed · review the exception.'],
    return_pending:['failed','Return requested · review the handover.'],
    deliver:['delivered','Delivery completed · review the order and balance.'],
    counter:['delivered','Counter handover completed · review the order and balance.'],
    complete:['completed','Order marked completed · view the order history.']
  };
  if(adminEvents[action]) add('admin',...adminEvents[action]);
  return notices;
}
function updateOrder(db, order, user, action, requestId, note, at, extras = [], shift = null, recipient = '') {
  const id = order.id;
  return db.batch([
    query(db, `UPDATE orders SET status=?,state=?,revision=?,rider_id=?,version=version+1,updated_at=?,
      invoice_number=?,packing_number=?,due_at=? WHERE id=? AND version=? AND
      (? IS NULL OR EXISTS(SELECT 1 FROM rider_shifts s WHERE s.id=? AND s.version=? AND s.ended_at IS NULL))`,
    order.status, JSON.stringify(order.state), order.revision, order.rider_id, at, order.invoice_number,
    order.packing_number, order.due_at, id, order.version,shift?.id??null,shift?.id??null,shift?.version??null),
    query(db, `INSERT INTO audit_events SELECT ?,?,?,?,?,?,?,? WHERE changes()=1 RETURNING id`,
      requestId, id, user.id, user.name, action, order.revision, note, at),
    ...eventNotices(order,action,recipient).map(n=>query(db,`INSERT OR IGNORE INTO order_notifications
      SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM audit_events WHERE id=? AND order_id=?)`,
      requestId,id,n.audience,n.to,n.type,n.message,at,requestId,id)),
    ...extras
  ]);
}
export async function changeOrder(db, user, id, data, retry=true) {
  ensure(validId(data.requestId), 'Invalid request ID.');
  const order = await findOrder(db, user, id);
  const previous = await query(db, 'SELECT actor_id,order_id,action FROM audit_events WHERE id=?', data.requestId).first();
  if (previous) {
    ensure(previous.actor_id === user.id && previous.order_id === id && previous.action === data.action, 'This request ID was already used.', 409);
    return detail(db, user, id);
  }
  ensure(order.status !== 'cancelled' || data.action==='archive_order', 'This order was cancelled.', 409);
  const shopLine=order.state.shopDispatch && ['accept','line_ready','shop_check','branch_send'].includes(data.action) &&
    order.state.lines.find(line=>line.id===data.lineId);
  const lineMatches=shopLine && Number.isInteger(data.workVersion) && data.workVersion===(shopLine.workVersion||0);
  ensure(shopLine && data.workVersion!==undefined ? lineMatches : data.version===order.version,
    'Someone updated this record. Reopen it before continuing.',409);
  ensure(!order.state.shopDispatch || !['pack','verify','reset_packing','branch_receive','branch_resolve','assign','reassign',
    'receipt','handover','verify_payment','edit_payment','refund','allocate','hold','release_hold','revise'].includes(data.action),
    'Use the item actions on this shop dispatch.',409);
  const at = new Date().toISOString();
  const { state } = order;
  const action = data.action;
  const routedBranch = state.lines.some(line=>line.productionStaffId);
  if(routedBranch && user.role==='production' && data.lineId) {
    const line=prepareLine(state,data.lineId);
    ensure(!line.productionStaffId || line.productionStaffId===user.id,'This line belongs to a different Production account.',403);
  }
  const previousStatus = order.status;
  const previousRevision=order.revision;
  let note = '', shift=null;
  const extras = [];
  switch (action) {
    case 'edit_booking': {
      assertAction(packing, ['draft','submitted','preparing','ready','hold','verified'], user, order);
      ensure(['draft','submitted'].includes(order.status) || user.role==='admin','Admin access is required to revise an order after production starts.',403);
      ensure(!state.lines.some(line=>line.transfer?.sent),'A branch transfer is already in progress.',409);
      const reason = textField(data.reason, 250, order.status!=='draft');
      const dueAt = orderDueAt(data);
      const dueChanged = dueAt!==order.due_at;
      const reservation = await query(db,'SELECT 1 FROM cake_reservations WHERE order_id=? AND released_at IS NULL',id).first();
      ensure(!reservation || dueAt === order.due_at, 'Release reserved cakes before changing the due time.', 409);
      note = 'Booking details updated. Due time (IST): ' + order.due_at + ' → ' + dueAt + '. ' + reason;
      order.due_at = dueAt;
      state.contact = textField(data.contact, 40);
      state.instructions = textField(data.instructions, 350);
      if (state.type === 'delivery') {
        state.address = textField(data.address, 350, true);
        state.recipient = textField(data.recipient, 120, true);
        state.landmark = textField(data.landmark, 250);
      }
      if(order.status!=='draft') {
        order.revision++;
        state.check = null;
        if(order.status==='verified') order.status='ready';
        if(dueChanged)state.scheduleChange={revision:order.revision,note};
        if(dueChanged && state.acceptedBy) {
          state.needsAck = true;
          if(order.status==='ready') order.status='preparing';
        }
      }
      break;
    }
    case 'archive_order': {
      assertAction(rolesIn('admin'),['completed','returned','cancelled','delivered'],user,order);
      ensure(!state.archive && data.orderNumber===order.number,'Confirm the order number and check it is still active.');
      note='Archived from the default order list. '+textField(data.reason,250,true);
      state.archive={at,by:user.id};
      if(state.cancellation)order.status=state.cancellation.from;
      break;
    }
    case 'cancel_booking': {
      assertAction(rolesIn('admin'), ['draft','submitted','preparing','hold','ready'], user, order);
      ensure(data.orderNumber === order.number, 'Enter the order number to confirm cancellation.');
      const reason = textField(data.reason, 250, true);
      const payment = await query(db,'SELECT 1 FROM customer_ledger WHERE order_id=? LIMIT 1',id).first();
      ensure(!payment, 'This booking has a recorded payment. Resolve it before cancellation.', 409);
      state.cancellation = { from:order.status, at, by:user.name, reason };
      note = 'Booking cancelled. ' + reason;
      extras.push(
        query(db,`UPDATE finished_cake_lots SET reserved=reserved-(
          SELECT sum(quantity) FROM cake_reservations WHERE order_id=? AND lot_id=finished_cake_lots.id AND released_at IS NULL
        ) WHERE id IN (SELECT lot_id FROM cake_reservations WHERE order_id=? AND released_at IS NULL)
        AND EXISTS(SELECT 1 FROM audit_events WHERE id=? AND order_id=?)`,id,id,data.requestId,id),
        query(db,`UPDATE cake_reservations SET released_by=?,released_at=?
          WHERE order_id=? AND released_at IS NULL AND EXISTS(SELECT 1 FROM audit_events WHERE id=? AND order_id=?)`,user.id,at,id,data.requestId,id)
      );
      break;
    }
    case 'submit':
      assertAction(packing, ['draft'], user, order);
      order.status = 'submitted';
      state.submittedAt = at;
      if(state.type!=='branch')order.invoice_number??='INV-'+order.number.slice(3);
      note = 'Available in the Production queue.';
      break;
    case 'accept':
      if(routedBranch){
        assertAction(rolesIn('production'), ['submitted','preparing'], user, order);
        const line=prepareLine(state,data.lineId);
        ensure(!line.preparationStartedAt && !line.ready,'This line is already being prepared.',409);
        line.preparationStartedAt=at;
        order.status='preparing';
        state.acceptedAt ||= at;
        state.acceptedBy ||= user.name;
        note='Started preparation for '+line.product+'.';
        break;
      }
      assertAction(production, ['submitted'], user, order);
      order.status = 'preparing';
      state.acceptedBy = user.name;
      state.acceptedAt = at;
      note = 'Production accepted the order.';
      break;
    case 'assign_maker': {
      assertAction(production, ['preparing'], user, order);
      ensure(!state.needsAck, 'Acknowledge the current revision first.', 409);
      const line = prepareLine(state, data.lineId);
      ensure(!line.ready, 'This line is already ready.', 409);
      ensure(!routedBranch,'This branch line is already routed to its Production account.',409);
      const maker = await staffMember(db, textField(data.staffId, 80, true), 'production', order);
      if (line.assigneeId) {
        const reason = textField(data.reason, 200, true);
        note = line.flavour + ' reassigned from ' + line.assigneeName + ' to ' + maker.name + '. ' + reason;
      } else {
        line.originalAssigneeId = maker.id;
        line.originalAssignee = maker.name;
        note = line.flavour + ' assigned to ' + maker.name + '.';
      }
      line.assigneeId = maker.id;
      line.assigneeName = maker.name;
      break;
    }
    case 'wastage': {
      assertAction(rolesIn('production'),['preparing','hold'],user,order);
      const line=prepareLine(state,data.lineId), count=integer(data.quantity,1,500,'wastage quantity');
      line.wastage=(line.wastage||0)+count;
      note='Wastage: '+count+' × '+line.flavour+'. '+textField(data.reason,200,true);
      break;
    }
    case 'line_ready': {
      assertAction(production, ['preparing'], user, order);
      ensure(user.role === 'production', 'The Production employee who made the cake must record it.', 403);
      ensure(!state.needsAck, 'Acknowledge the current revision first.', 409);
      const line = prepareLine(state, data.lineId);
      ensure(!line.ready, 'This line is already ready.', 409);
      ensure(line.assigneeId, 'Assign a Production employee before recording preparation.');
      if(routedBranch)ensure(line.preparationStartedAt,'Start preparing this line first.',409);
      if (line.assigneeId !== user.id) note = ' Prepared by a different employee. ' + textField(data.reason, 200);
      ensure(data.qc === true, 'Confirm the line’s quality check.');
      line.batch = textField(data.batch ?? line.batch, 90);
      line.ingredients = textField(data.ingredients ?? line.ingredients, 500);
      line.makerId = user.id;
      line.makerName = user.name;
      if (state.shopDispatch) {
        const qty=integer(data.quantity,1,line.quantity-(line.preparedQuantity||0),'prepared quantity');
        line.preparedQuantity=(line.preparedQuantity||0)+qty;
        line.ready=line.preparedQuantity===line.quantity;
        line.qualityReleasedAt=at;
        if(state.lines.every(item=>item.ready))order.status='ready';
        note='Prepared '+qty+' '+line.unit+' · '+line.product+'.';
        break;
      }
      line.ready = true;
      line.qualityReleasedAt = at;
      if (state.lines.every(item => item.ready)) order.status = 'ready';
      note = line.flavour + (line.batch?' released from batch '+line.batch:' released') + '.' + note + (order.status === 'ready' ? ' All lines ready for Packing.' : '');
      break;
    }
    case 'revise': {
      ensure(!state.lines.some(l=>l.transfer?.sent),'A branch transfer is already in progress.',409);
      assertAction(packing, ['draft', 'submitted', 'preparing', 'ready', 'hold', 'verified'], user, order);
      const line = prepareLine(state, data.lineId);
      const reason = textField(data.reason, 220, true);
      const changes = [
        ['inscription','Cake message',textField(data.inscription ?? line.inscription,250)],
        ['weight','Weight',textField(data.weight ?? line.weight,35,true)],
        ['design','Design',textField(data.design ?? line.design,300)]
      ].filter(([field,,value])=>value!==(line[field] ?? ''));
      ensure(changes.length,'Change the cake message, weight or design before saving a revision.');
      if (changes.some(([field])=>field==='weight')) {
        const reservation=await query(db,'SELECT 1 FROM cake_reservations WHERE order_id=? AND line_id=? AND released_at IS NULL',id,line.id).first();
        ensure(!reservation,'Release reserved stock before changing the weight.',409);
      }
      note = line.flavour + ' · ' + changes.map(([field,label,value])=>label+': '+(line[field]||'(blank)')+' → '+(value||'(blank)')).join(' · ') + '. '+reason;
      for(const [field,,value] of changes) line[field]=value;
      line.ready = false;
      line.qualityReleasedAt = null;
      order.revision++;
      line.workChange={revision:order.revision,note};
      state.check = null;
      if (state.acceptedBy) {
        order.status = 'preparing';
        state.needsAck = true;
      }
      break;
    }
    case 'correct_preparation': {
      assertAction(production, ['preparing','ready'], user, order);
      const line = prepareLine(state, data.lineId);
      ensure(line.ready && !state.check?.packerId, 'Preparation corrections must be made before packing checks.',409);
      ensure(user.role === 'admin' || line.makerId === user.id, 'Only the maker or Admin can correct this preparation record.',403);
      const reason = textField(data.reason, 250, true);
      const batch = textField(data.batch, 90);
      const ingredients = textField(data.ingredients, 500);
      ensure(batch !== (line.batch ?? '') || ingredients !== (line.ingredients ?? ''), 'Change a preparation detail before saving.');
      note = 'Corrected preparation details for ' + line.flavour + '. Previous batch: ' + (line.batch || '(blank)') +
        '. Previous ingredient lots: ' + (line.ingredients || '(blank)') + '. ' + reason;
      line.batch = batch;
      line.ingredients = ingredients;
      break;
    }
    case 'ack_revision':
      assertAction(production, ['preparing'], user, order);
      ensure(state.needsAck, 'There is no revision to acknowledge.', 409);
      state.needsAck = false;
      if (state.lines.every(line=>line.ready)) order.status='ready';
      note = 'Production acknowledged revision ' + order.revision + '.';
      break;
    case 'pack':
      assertAction(packing, ['ready'], user, order);
      ensure((data.checked === true || ['packingItems','packingMaterials','packingHandover'].every(key=>data[key]===true)) && !state.needsAck && state.lines.every(line => line.ready), 'Confirm the cake, packaging and released batch checks.');
      ensure(!state.check?.packerId, 'Packing checks are already recorded.', 409);
      state.check = { packer: user.name, packerId: user.id, revision: order.revision, packedAt: at,
        checklist:{items:data.packingItems===true,materials:data.packingMaterials===true,handover:data.packingHandover===true} };
      note = 'Cake and packaging checked against revision ' + order.revision + '.';
      break;
    case 'ack_packing':
      assertAction(packing, ['ready'], user, order);
      ensure(!state.needsAck && state.packingAcknowledged?.revision!==order.revision,
        'This handoff was already acknowledged or is pending a Production review.',409);
      state.packingAcknowledged = { at, by:user.name, revision:order.revision };
      note = 'Acknowledged the Packing handoff for revision ' + order.revision + '.';
      break;
    case 'verify':
      assertAction(packing, ['ready'], user, order);
      ensure(data.checked === true && state.check?.revision === order.revision, 'Packing must check the current revision first.');
      Object.assign(state.check, { verifier: user.name, verifierId: user.id, at });
      order.status = 'verified';
      if(state.type!=='branch')order.invoice_number ??= 'INV-' + order.number.slice(3);
      order.packing_number ??= 'PK-' + order.number.slice(3);
      note = 'Packing verification recorded. Documents available.';
      break;
    case 'reset_packing':
      assertAction(packing, ['ready'], user, order);
      ensure(state.check?.packerId, 'There are no packing checks to reset.',409);
      ensure(user.role === 'admin' || state.check.packerId === user.id, 'Only the checker or Admin can reset packing checks.',403);
      note = 'Reset packing checks recorded by ' + state.check.packer + '. ' + textField(data.reason,250,true);
      state.check = null;
      break;
    case 'hold':
      assertAction(packing, ['ready'], user, order);
      order.status = 'hold';
      state.check = null;
      note = textField(data.reason, 250, true);
      break;
    case 'release_hold': {
      assertAction(production, ['hold'], user, order);
      const line = prepareLine(state, data.lineId);
      line.ready = false;
      line.qualityReleasedAt = null;
      order.status = 'preparing';
      note = 'Returned to preparation for ' + line.flavour + '. ' + textField(data.reason, 250, true);
      break;
    }
    case 'assign':
    case 'reassign': {
      assertAction(packing, action === 'assign' ? ['verified'] : ['assigned', 'failed'], user, order);
      ensure(state.type === 'delivery' && state.check?.verifier, 'Only verified delivery orders can be assigned.');
      const rider = await staffMember(db, textField(data.staffId, 80, true), 'rider', order);
      ensure(rider.id !== order.rider_id, 'Choose a different rider.');
      if (action === 'reassign') {
        ensure(!state.dispatch?.pickedUpAt, 'Complete the recorded return before changing custody.', 409);
        note = 'Reassigned from ' + (order.rider_name ?? 'previous rider') + ' to ' + rider.name + '. ' + textField(data.reason, 250, true);
      } else {
        note = 'Assigned to ' + rider.name + '.';
      }
      ensure(data.confirmed === true && data.checks === true, 'Confirm the customer details and vehicle/box checks.');
      const receipts = await query(db, 'SELECT * FROM customer_ledger WHERE order_id=?', id).all();
      ensure(!data.collectionMethod||['cash','upi'].includes(data.collectionMethod),'Choose Cash or Company UPI.');
      state.dispatch = { assignedBy: user.name, assignedAt: at, confirmed: true,
        collectionMethod:data.collectionMethod||state.dispatch?.collectionMethod,
        vehicle: textField(data.vehicle, 100, true), checks: true, collectible: ledger(receipts.results, orderTotal(state)).due };
      order.rider_id = rider.id;
      order.status = 'assigned';
      break;
    }
    case 'accept_pickup':
      assertAction(onlyRider, ['assigned'], user, order);
      shift=await query(db,`SELECT s.id,s.version,s.phone_id,s.vehicle_id,v.label AS vehicle FROM rider_shifts s
        JOIN shift_assets v ON v.id=s.vehicle_id WHERE s.rider_id=? AND s.branch_id=? AND s.ended_at IS NULL`,user.id,order.branch_id).first();
      ensure(shift,'Start a shift at '+order.branch_name+' with the company phone and vehicle before accepting pickup.',409);
      ensure(await shiftSopComplete(db,shift.id),'Complete the checklist under My Shift before accepting pickup.',409);
      ensure(pickupChecks.every(key=>data[key]===true),'Confirm each pickup check for this order.');
      state.dispatch.pickupChecklist=Object.fromEntries(pickupChecks.map(key=>[key,true]));
      Object.assign(state.dispatch,{shiftId:shift.id,phoneId:shift.phone_id,vehicleId:shift.vehicle_id,actualVehicle:shift.vehicle});
      state.dispatch.pickedUpAt = at;
      state.dispatch.pickedUpBy = user.name;
      order.status = 'picked_up';
      note = 'Rider accepted custody from ' + state.dispatch.assignedBy + '.';
      break;
    case 'out':
      assertAction(onlyRider, ['picked_up'], user, order);
      order.status = 'out';
      note = 'Rider started the delivery.';
      break;
    case 'arrive':
      assertAction(onlyRider, ['out'], user, order);
      order.status = 'arrived';
      note = 'Rider arrived at the delivery address.';
      break;
    case 'shop_check': {
      assertAction(packing,['preparing','ready'],user,order);
      ensure(state.shopDispatch && !state.needsAck,'Choose a Shop Dispatch without a pending revision.');
      const line=prepareLine(state,data.lineId);
      const qty=integer(data.quantity,1,(line.preparedQuantity||0)-(line.checkedQuantity||0),'checked quantity');
      ensure(data.checked===true,'Confirm the packing check.');
      line.checkedQuantity=(line.checkedQuantity||0)+qty;
      note='Checked '+qty+' '+line.unit+' · '+line.product+'.';
      break;
    }
    case 'shop_complete':
      assertAction(packing,['verified'],user,order);
      ensure(state.shopDispatch && state.lines.every(line=>line.transfer?.sent===line.quantity),'Dispatch all requested quantities first.',409);
      order.status='completed';
      note='Shop dispatch completed.';
      break;
    case 'branch_send':
    case 'branch_receive':
    case 'branch_resolve': {
      assertAction(packing,state.shopDispatch?['preparing','ready']:['verified'],user,order);
      ensure(state.type==='branch','Choose a branch order.');
      const line=prepareLine(state,data.lineId);
      const movement=line.transfer ??= {sent:0,received:0,short:0};
      if(state.shopDispatch) {
        ensure(!state.needsAck,'Acknowledge the current revision first.',409);
        const qty=integer(data.quantity,1,(line.checkedQuantity||0)-movement.sent,'dispatch quantity');
        movement.sent+=qty;
        if(state.lines.every(item=>item.transfer?.sent===item.quantity)){
          order.status='verified';
          state.shopDispatchedAt=at;
        }
        note='Dispatched '+qty+' '+line.unit+' · '+line.product+' to '+shopName(order.booking_branch,order.booking_name)+'.';
        break;
      }
      if(action==='branch_send'){
        const qty=integer(data.quantity,1,line.quantity-movement.sent,'dispatch quantity');
        movement.sent+=qty;note='Dispatched '+qty+' × '+(line.product || line.flavour)+' to '+order.booking_name;
      }else if(action==='branch_resolve'){
        const reason=textField(data.reason,250,true);
        const qty=integer(data.quantity,1,movement.short,'shortage resolution quantity');
        movement.short-=qty;
        if(data.resolution==='received') movement.received+=qty;
        else {
          ensure(data.resolution==='closed','Choose how the shortage was resolved.');
          movement.closed=(movement.closed||0)+qty;
        }
        note='Resolved shortage of '+qty+' × '+(line.product || line.flavour)+'. '+reason;
      }else{
        const pending=movement.sent-movement.received-movement.short-(movement.closed||0);
        const qty=integer(data.quantity,0,pending,'received quantity');
        const short=integer(data.short??0,0,pending-qty,'shortage');
        ensure(qty+short>0,'Enter the received quantity or shortage.');
        const reason=textField(data.reason,250,short>0);
        movement.received+=qty;movement.short+=short;
        note='Received '+qty+' × '+line.flavour+'; shortage '+short+'. '+reason;
      }
      if(state.lines.every(l=>l.transfer && l.transfer.received+(l.transfer.closed||0)===l.quantity))
        order.status='completed';
      break;
    }
    case 'deliver':
    case 'counter': {
      assertAction(action === 'deliver' ? onlyRider : packing, action === 'deliver' ? ['arrived'] : ['verified'], user, order);
      ensure(action === 'deliver' || state.type === 'pickup', 'A rider must record a delivery.', 403);
      const receiver = textField(data.receiver, 120, true);
      const method = data.evidenceId ? 'photo' : 'confirmation';
      if (data.evidenceId) {
        const evidence = await query(db, "SELECT id FROM evidence WHERE id=? AND order_id=? AND kind='delivery' AND uploaded_by=?",
          data.evidenceId, id, user.id).first();
        ensure(evidence, 'Upload a proof photo for this order.');
      }
      ensure(data.confirmed === true, 'Confirm handover to the receiver.');
      state.delivery = { receiver, method, evidenceId: data.evidenceId || null, at };
      order.status = 'delivered';
      note = 'Handover confirmed by ' + user.name + '. Receiver: ' + receiver + '.';
      break;
    }
    case 'fail':
      assertAction(onlyRider, ['assigned', 'picked_up', 'out', 'arrived'], user, order);
      order.status = 'failed';
      if (data.failureType) {
        ensure(['No answer','Wrong address','Customer refused','Damage','Other'].includes(data.failureType),'Choose a valid failure reason.');
        state.deliveryFailure = { type:data.failureType, at };
      }
      note = (data.failureType ? data.failureType + ' · ' : '') + textField(data.reason, 250, true);
      break;
    case 'return_pending':
      assertAction(onlyRider, ['failed'], user, order);
      ensure(state.dispatch?.pickedUpAt, 'There is no rider custody to return.');
      order.status = 'return_pending';
      note = 'Rider requested return handover. ' + textField(data.reason, 200, true);
      break;
    case 'return':
      assertAction(packing, ['return_pending'], user, order);
      ensure(data.checked === true, 'Confirm returned goods were inspected.');
      order.status = 'returned';
      note = 'Packing received and inspected the return. ' + textField(data.reason, 200, true);
      break;
    case 'complete':
      assertAction(packing, ['delivered'], user, order);
      order.status = 'completed';
      note = 'Fulfilment completed independently of payment.';
      break;
    case 'allocate': {
      ensure(user.role==='admin' && order.invoice_number,'An issued customer invoice and Admin access are required.',403);
      const f=await query(db,'SELECT * FROM customer_funds WHERE id=? AND verified_at IS NOT NULL AND brand_id=? AND branch_id=?',
        data.fundId,order.brand_id,order.booking_branch).first();
      ensure(f && f.customer===state.customer,'Select a verified advance for this customer and billing branch.');
      const p=(await query(db,'SELECT * FROM customer_ledger WHERE order_id=?',id).all()).results;
      const m=ledger(p,orderTotal(state));
      const amount=integer(data.amount,1,Math.min(f.available,m.due-m.pending),'allocation');
      extras.push(query(db,`UPDATE customer_funds SET available=available-? WHERE id=? AND EXISTS(SELECT 1 FROM audit_events WHERE id=?)`,amount,f.id,data.requestId),
        query(db,`INSERT INTO fund_allocations SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM audit_events WHERE id=?)`,data.requestId,f.id,id,amount,data.requestId));
      note='Verified advance '+f.reference+' allocated to '+order.invoice_number+'.';break;
    }
    case 'refund': {
      ensure(user.role==='admin' && order.invoice_number,'An issued customer invoice and Admin access are required.',403);
      const source=await query(db,"SELECT * FROM customer_ledger WHERE order_id=? AND id=? AND kind='receipt' AND verified_at IS NOT NULL",id,data.paymentId).first();
      ensure(source,'Choose a verified receipt.');
      const used=await query(db,'SELECT coalesce(sum(amount),0) AS total FROM receipt_refunds WHERE source_id=?',source.id).first();
      const amount=integer(data.amount,1,source.amount-used.total,'refund amount');
      const reason=textField(data.reason,250,true),reference=textField(data.reference,120,true);
      extras.push(query(db,`INSERT INTO receipt_refunds(id,order_id,source_id,method,reference,reason,amount,reported_by,reported_at)
        SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM audit_events WHERE id=?)`,
      data.requestId,id,source.id,source.method,reference,reason,amount,user.id,at,data.requestId));
      note='Company refund reported against '+source.reference+'. '+reason;break;
    }
    case 'receipt':
    case 'handover':
    case 'edit_payment':
    case 'verify_payment':
      note = await paymentAction(db, order, user, data, at, extras) ?? (action === 'verify_payment' ? 'Verified payment entry.' :
        action === 'handover' ? 'Cash handover reported. Verification pending.' : data.advance===true?'Advance reported. Verification pending.':'Customer payment reported. Verification pending.');
      break;
    default:
      ensure(false, 'Unknown order action.', 404);
  }
  if (order.status==='ready' && previousStatus!=='ready') state.readyForPackingAt = at;
  if(order.invoice_number && state.type!=='branch' && (action==='submit' || order.revision!==previousRevision))
    extras.push(saveInvoiceSnapshot(db,order,user,at,action==='submit'?'Issued on submission.':note,data.requestId));
  if(shopLine)shopLine.workVersion=(shopLine.workVersion||0)+1;
  const results = await updateOrder(db, order, user, action, data.requestId, note, at, extras,shift,data.staffId);
  if(!results[1].results[0] && retry && lineMatches)return changeOrder(db,user,id,data,false);
  ensure(results[1].results[0]?.id===data.requestId, 'Someone updated this order. Reopen it before continuing.', 409);
  return detail(db, user, id);
}

async function paymentAction(db, order, user, data, at, extras) {
  const { action, requestId } = data;
  ensure(staffPayment(user), 'Your workspace cannot manage payment entries.', 403);
  ensure(order.status !== 'returned' || action !== 'receipt', 'Returned orders require an authorised adjustment.', 409);
  const all = (await query(db, 'SELECT * FROM customer_ledger WHERE order_id=?', order.id).all()).results;
  if (action === 'edit_payment') {
    const payment = all.find(item => item.id === data.paymentId && item.kind === 'receipt');
    ensure(payment && !payment.verified_at, 'Only pending receipts can be edited.',409);
    ensure(user.role==='rider' && payment.reported_by===user.id,
      'Only the reporting rider can edit this pending receipt.',403);
    const reason = textField(data.reason,250,true);
    const amount = integer(data.amount,1,1_000_000_000,'payment amount');
    ensure(['cash','upi'].includes(data.method),'Choose Cash or UPI.');
    const totals = ledger(all.filter(item=>item.id!==payment.id),orderTotal(order.state));
    ensure(amount<=totals.due-totals.pending,'The payment exceeds the unreported balance.');
    const reference = data.method==='cash' ? (textField(data.reference,120)||payment.id) : textField(data.reference,120,true);
    extras.push(query(db,`UPDATE payment_events SET method=?,amount=?,reference=?,rider_id=?
      WHERE id=? AND verified_at IS NULL AND EXISTS(SELECT 1 FROM audit_events WHERE id=? AND order_id=?)`,
      data.method,amount,reference,data.method==='cash'?payment.reported_by:null,payment.id,requestId,order.id));
    return 'Corrected pending receipt. Previous amount (paise): '+payment.amount+' · '+payment.method+' · '+payment.reference+'. '+reason;
  }
  if (action === 'verify_payment') {
    ensure(packing(user), 'Verification requires Packing or Admin/Owner access.', 403);
    const payment = all.find(item => item.id === data.paymentId);
    ensure(payment && !payment.verified_at, 'This payment is no longer pending verification.', 409);
    ensure(user.role==='admin' || payment.reported_by !== user.id, 'Another authorised employee must verify this entry.', 403);
    const table=payment.kind==='refund'?'receipt_refunds':'payment_events';
    if(payment.kind==='receipt' && (await query(db,'SELECT role FROM staff WHERE id=?',payment.reported_by).first())?.role==='rider')
      ensure(user.role==='admin','Admin must verify a rider payment.',403);
    if(payment.kind==='refund')ensure(user.role==='admin','Admin access is required to verify a refund.',403);
    extras.push(query(db, 'UPDATE '+table+' SET verified_by=?,verified_at=? WHERE id=? AND EXISTS (SELECT 1 FROM audit_events WHERE id=?)',
      user.id, at, payment.id, requestId));
    return;
  }
  const isHandover = action === 'handover';
  const amount = integer(data.amount, 1, 1_000_000_000, 'payment amount');
  const method = isHandover ? 'cash' : data.method;
  ensure((user.role==='rider'?['cash','upi']:paymentMethods).includes(method), 'Choose a payment method.');
  let rider = null;
  if (user.role === 'rider') {
    ensure(['picked_up', 'out', 'arrived', 'delivered', 'completed', 'failed', 'return_pending', 'returned'].includes(order.status) && order.state.dispatch?.pickedUpAt,
      'Accept custody before recording a collection.', 409);
    rider = method === 'cash' ? user.id : null;
  }
  if (isHandover) {
    ensure(user.role === 'rider', 'The collecting rider must report cash handover.', 403);
    const money = ledger(all, orderTotal(order.state), user.id);
    ensure(amount <= money.cashHeld - money.pendingSettlement, 'The handover exceeds your verified cash balance.');
  } else {
    const receipts = all.filter(item => item.kind === 'receipt');
    if (data.advance === true) ensure(!rider && ['draft', 'submitted', 'preparing', 'ready', 'hold', 'verified'].includes(order.status),
      'Advances are recorded before dispatch.', 409);
    ensure(amount <= orderTotal(order.state) + all.filter(p=>p.kind==='refund'&&p.verified_at).reduce((n,p)=>n+p.amount,0) - receipts.reduce((sum, item) => sum + item.amount, 0), 'The payment exceeds the unreported balance.');
  }
  const reference = method === 'cash' ? (textField(data.reference, 120) || requestId) : textField(data.reference, 120, true);
  const referenceUsed = method !== 'cash' && await query(db, 'SELECT id FROM payment_events WHERE kind=\'receipt\' AND method=? AND reference=?', method, reference).first();
  ensure(!referenceUsed, 'This payment reference was already recorded.', 409);
  extras.push(query(db, `INSERT INTO payment_events (id,order_id,kind,method,amount,reported_by,rider_id,reference,reported_at)
    SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM audit_events WHERE id=?)`,
  requestId, order.id, action, method, amount, user.id, rider, reference, at, requestId));
}
