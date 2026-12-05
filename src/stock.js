import { shopName } from './shops.js';
import { findOrder } from './orders.js';
import { body, businessDate, ensure, integer, output, query, textField } from './shared.js';

const validId = value => typeof value === 'string' && /^[a-z0-9_-]{8,80}$/i.test(value);
const key = value => value.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();
const weightKey=value=>key(value).replaceAll(' ','');
const canReserveCakeLine = line => !line.product || (/^(?:custom |design )?cake$/i.test(line.product) &&
  /^(?:cake|cakes|piece|pieces|pcs?)$/i.test(line.unit) && Boolean(line.weight));
const reservable = new Set(['submitted','preparing','ready','verified']);
const usableThrough = order => [businessDate(),order.due_at.slice(0,10)].sort()[1];
const lotVersion = 'json_array(flavour,weight,batch_reference,quantity,expires_on)';

function authorize(user) {
  ensure(['admin','packing','production'].includes(user.role), 'Stock access is required.', 403);
}

export async function listReadyStock(db, user) {
  authorize(user);
  const [lots, reservations] = await db.batch([
    query(db, `SELECT lot.id,lot.brand_id,lot.branch_id,lot.flavour,lot.weight,lot.batch_reference,lot.quantity,lot.reserved,lot.consumed,lot.quantity-lot.reserved-lot.consumed AS available,
      lot.released_at,lot.expires_on,maker.name AS maker,brands.name AS brand,branches.name AS branch,
      ${lotVersion} AS version,lot.prepared_by=? AND NOT EXISTS(SELECT 1 FROM cake_reservations WHERE lot_id=lot.id) AS editable
      FROM finished_cake_lots lot JOIN staff maker ON maker.id=lot.prepared_by
      JOIN brands ON brands.id=lot.brand_id JOIN branches ON branches.id=lot.branch_id
      JOIN staff_scopes mine ON mine.staff_id=? AND mine.brand_id=lot.brand_id AND mine.branch_id=lot.branch_id
      ORDER BY lot.expires_on,lot.released_at,lot.id LIMIT 250`,user.id,user.id),
    query(db, `SELECT r.id,r.line_id,r.lot_id,r.quantity,r.order_id,o.number AS reference,r.revision,
      r.inscription,json_extract(line.value,'$.inscription') AS current_inscription
      FROM cake_reservations r JOIN active_orders o ON o.id=r.order_id
      LEFT JOIN json_each(o.state,'$.lines') line ON json_extract(line.value,'$.id')=r.line_id
      WHERE r.released_at IS NULL AND EXISTS (
        SELECT 1 FROM staff_scopes s WHERE s.staff_id=? AND s.brand_id=o.brand_id AND s.branch_id=o.branch_id
      ) AND EXISTS (
        SELECT 1 FROM staff_scopes s WHERE s.staff_id=? AND s.brand_id=o.brand_id AND s.branch_id=o.booking_branch
      ) ORDER BY r.reserved_at DESC LIMIT 500`,user.id,user.id)
  ]);
  return output({ lots:lots.results.map(lot=>({...lot,branch:shopName(lot.branch_id,lot.branch)})),reservations:reservations.results });
}

export async function recordCakeLot(request, db, user) {
  ensure(user.role === 'production', 'Production access is required to release a finished cake batch.', 403);
  const data = await body(request);
  ensure(validId(data.requestId), 'Invalid request ID.');
  const brandId = textField(data.brandId,80,true);
  const branchId = textField(data.branchId,80,true);
  const flavour = textField(data.flavour,80,true);
  const weight = textField(data.weight,35,true);
  const batch = textField(data.batch,90,true);
  const quantity = integer(data.quantity,1,500,'quantity');
  const expiry = textField(data.expiry,10,true);
  const date = new Date(expiry + 'T12:00:00+05:30');
  ensure(/^\d{4}-\d{2}-\d{2}$/.test(expiry) && Number.isFinite(date.valueOf()) && businessDate(date) === expiry && expiry >= businessDate(),
    'Choose a valid expiry date today or later.');
  ensure(data.qc === true, 'Confirm quality release before adding cakes to ready stock.');
  const scoped = await query(db,'SELECT 1 FROM staff_scopes WHERE staff_id=? AND brand_id=? AND branch_id=?',
    user.id,brandId,branchId).first();
  ensure(scoped,'This branch or brand is outside your scope.',403);
  if (data.lotId) {
    ensure(validId(data.lotId),'Invalid batch ID.');
    const lot = await query(db,`SELECT * FROM finished_cake_lots WHERE id=? AND prepared_by=? AND brand_id=? AND branch_id=?`,
      data.lotId,user.id,brandId,branchId).first();
    ensure(lot,'Only the Production employee who recorded the batch can edit it.',403);
    const result = await query(db,`UPDATE finished_cake_lots
      SET flavour=?,weight=?,flavour_key=?,weight_key=?,batch_reference=?,quantity=?,expires_on=?
      WHERE id=? AND reserved=0 AND ${lotVersion}=?
      AND NOT EXISTS(SELECT 1 FROM cake_reservations WHERE lot_id=?)
      AND NOT EXISTS(SELECT 1 FROM finished_cake_lots AS other
        WHERE other.id<>? AND other.brand_id=? AND other.branch_id=?
        AND lower(trim(other.batch_reference))=lower(trim(?)) AND other.flavour_key=? AND replace(other.weight_key,' ','')=?)`,
      flavour,weight,key(flavour),key(weight),batch,quantity,expiry,data.lotId,data.version,
      data.lotId,data.lotId,brandId,branchId,batch,key(flavour),weightKey(weight)).run();
    ensure(result.meta.changes===1,'The batch changed, has reservation history, or duplicates another batch. Reopen Ready Stock.',409);
    return output({id:data.lotId});
  }
  await query(db, `INSERT OR IGNORE INTO finished_cake_lots
    (id,brand_id,branch_id,flavour,weight,flavour_key,weight_key,batch_reference,quantity,prepared_by,released_at,expires_on)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM finished_cake_lots
      WHERE brand_id=? AND branch_id=? AND lower(trim(batch_reference))=lower(trim(?)) AND flavour_key=? AND replace(weight_key,' ','')=?)`, data.requestId,brandId,branchId,flavour,weight,key(flavour),key(weight),batch,quantity,user.id,new Date().toISOString(),expiry,brandId,branchId,batch,key(flavour),weightKey(weight)).run();
  const lot = await query(db,'SELECT id,prepared_by FROM finished_cake_lots WHERE id=?',data.requestId).first();
  ensure(lot,'This batch, cake and weight already exist at this location.',409);
  ensure(lot.prepared_by === user.id,'This request ID was already used.',409);
  return output({ id:lot.id },201);
}
function orderLine(order, lineId) {
  const line = order.state.lines.find(candidate => candidate.id === lineId);
  ensure(line,'Order line not found.',404);
  return line;
}
export async function availableForLine(db,user,id,lineId) {
  authorize(user);
  const order = await findOrder(db,user,id);
  ensure(user.role !== 'production' || order.status !== 'draft','Order not found.',404);
  const line = orderLine(order,lineId);
  const active = await query(db, `SELECT r.id,r.quantity,l.flavour,l.weight,l.batch_reference
    FROM cake_reservations r JOIN finished_cake_lots l ON l.id=r.lot_id WHERE r.order_id=? AND r.line_id=? AND r.released_at IS NULL`,id,line.id).first();
  if (active || order.state.type==='branch' || !canReserveCakeLine(line) || !reservable.has(order.status) || order.state.needsAck) return output({ active, lots:[] });
  const lots = await query(db, `SELECT id,flavour,weight,batch_reference,expires_on,quantity-reserved-consumed AS available
    FROM finished_cake_lots WHERE brand_id=? AND branch_id=? AND flavour_key=? AND replace(weight_key,' ','')=?
    AND expires_on>=? AND quantity-reserved-consumed>=? ORDER BY expires_on,released_at,id LIMIT 1`,
  order.brand_id,order.branch_id,key(line.flavour),weightKey(line.weight),usableThrough(order),line.quantity).all();
  return output({ active, lots:lots.results });
}
export async function reserveCake(request, db, user, id) {
  ensure(['packing','admin'].includes(user.role),'Packing or Admin access is required to reserve cakes.',403);
  const data = await body(request);
  ensure(validId(data.requestId) && validId(data.lotId),'Invalid reservation ID.');
  ensure(data.confirmed === true,'Confirm the flavour, weight and quantity for this order line.');
  const order = await findOrder(db,user,id);
  ensure(user.role !== 'production' || order.status !== 'draft','Order not found.',404);
  const previous = await query(db,'SELECT order_id,lot_id,line_id,quantity,reserved_by FROM cake_reservations WHERE id=?',data.requestId).first();
  if (previous) {
    ensure(previous.order_id === id && previous.reserved_by === user.id && previous.lot_id === data.lotId && previous.line_id === data.lineId && (data.quantity == null || previous.quantity === data.quantity),
      'This request ID was already used.',409);
    return output({ id:data.requestId });
  }
  const line = orderLine(order,data.lineId);
  ensure(order.state.type!=='branch','Reserve Ready Stock against a customer order.',409);
  ensure(!line.transfer?.sent,'This line has already begun dispatch.',409);
  ensure(canReserveCakeLine(line),'Ready Stock is available for matching cake lines.',409);
  ensure(reservable.has(order.status) && !order.state.needsAck && order.version === data.version,'Reopen the current order before reserving stock.',409);
  const quantity = integer(data.quantity ?? line.quantity,1,line.quantity,'reservation quantity');
  const at = new Date().toISOString();
  const [created] = await db.batch([
    query(db, `INSERT INTO cake_reservations (id,lot_id,order_id,line_id,quantity,revision,inscription,reserved_by,reserved_at)
      SELECT ?,l.id,o.id,?,?,?,?,?,? FROM finished_cake_lots l JOIN active_orders o ON o.id=?
      WHERE l.id=? AND o.version=? AND l.brand_id=o.brand_id AND l.branch_id=o.branch_id
      AND l.flavour_key=? AND replace(l.weight_key,' ','')=? AND l.expires_on>=? AND l.quantity-l.reserved-l.consumed>=?
      AND NOT EXISTS (SELECT 1 FROM cake_reservations r WHERE r.order_id=o.id AND r.line_id=? AND r.released_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM finished_cake_lots older
        WHERE older.brand_id=l.brand_id AND older.branch_id=l.branch_id AND older.flavour_key=l.flavour_key AND replace(older.weight_key,' ','')=replace(l.weight_key,' ','')
        AND older.expires_on>=? AND older.quantity-older.reserved-older.consumed>=?
        AND (older.expires_on,older.released_at,older.id)<(l.expires_on,l.released_at,l.id))`,
    data.requestId,line.id,quantity,order.revision,line.inscription ?? '',user.id,at,id,data.lotId,order.version,key(line.flavour),weightKey(line.weight),usableThrough(order),quantity,line.id,usableThrough(order),quantity),
    query(db,'UPDATE finished_cake_lots SET reserved=reserved+? WHERE id=? AND changes()=1',quantity,data.lotId),
    query(db,'UPDATE orders SET version=version+1,updated_at=? WHERE id=? AND changes()=1',at,id),
    query(db,'INSERT INTO audit_events SELECT ?,?,?,?,?,?,?,? WHERE changes()=1',
      data.requestId,id,user.id,user.name,'reserve_cake',order.revision,quantity + ' × ' + line.flavour + ' reserved from ready stock.',at)
  ]);
  ensure(created.meta.changes === 1,'The cake is unavailable or the order changed. Refresh ready stock.',409);
  return output({ id:data.requestId },201);
}

export async function releaseCake(request, db, user, id) {
  ensure(['packing','admin'].includes(user.role),'Packing or Admin access is required to release reservations.',403);
  const data = await body(request);
  ensure(validId(data.requestId) && validId(data.reservationId),'Invalid reservation ID.');
  const order = await findOrder(db,user,id);
  ensure(user.role !== 'production' || order.status !== 'draft','Order not found.',404);
  const reservation = await query(db,'SELECT * FROM cake_reservations WHERE id=? AND order_id=?',data.reservationId,id).first();
  ensure(reservation,'Reservation not found.',404);
  const previous = await query(db,'SELECT order_id,actor_id,action FROM audit_events WHERE id=?',data.requestId).first();
  if (previous) {
    ensure(previous.order_id === id && previous.actor_id === user.id && previous.action === 'release_cake','This request ID was already used.',409);
    return output({ id:reservation.id });
  }
  ensure((reservable.has(order.status) || order.status === 'hold') && !reservation.released_at && order.version === data.version,
    'Only a current reservation before dispatch can be released.',409);
  ensure(!orderLine(order,reservation.line_id).transfer?.sent,'This line has already begun dispatch.',409);
  const reason = textField(data.reason,220,true);
  const at = new Date().toISOString();
  const [released] = await db.batch([
    query(db, `UPDATE cake_reservations SET released_by=?,released_at=? WHERE id=? AND released_at IS NULL
      AND EXISTS (SELECT 1 FROM active_orders WHERE id=? AND version=?)`,user.id,at,reservation.id,id,order.version),
    query(db,'UPDATE finished_cake_lots SET reserved=reserved-? WHERE id=? AND changes()=1',reservation.quantity,reservation.lot_id),
    query(db,'UPDATE orders SET version=version+1,updated_at=? WHERE id=? AND changes()=1',at,id),
    query(db,'INSERT INTO audit_events SELECT ?,?,?,?,?,?,?,? WHERE changes()=1',
      data.requestId,id,user.id,user.name,'release_cake',order.revision,reason,at)
  ]);
  ensure(released.meta.changes === 1,'The reservation or order changed. Refresh before releasing stock.',409);
  return output({ id:reservation.id });
}
