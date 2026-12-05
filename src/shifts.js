import { businessDate, ensure, query, textField } from './shared.js';

const scope = 'branch_id IN (SELECT branch_id FROM staff_scopes WHERE staff_id=?)';
const openDeliveries = "status IN ('assigned','picked_up','out','arrived','failed','return_pending')";
export const sopChecks = ['phoneUsable','vehicleSelected','boxClean','vehicleFuelChecked','handoversReviewed'];
export const pickupChecks = ['pickupSlip','pickupItems','pickupAddress','pickupAmount'];
const savedSop = "(SELECT e.details FROM shift_events e WHERE e.shift_id=s.id AND e.actor=s.rider_id AND e.action IN ('start','sop') ORDER BY e.at DESC,e.rowid DESC LIMIT 1)";
export async function shiftSopComplete(db,id) {
  const row=await query(db,`SELECT ${savedSop} AS details FROM rider_shifts s WHERE s.id=?`,id).first();
  const checks=JSON.parse(row?.details||'{}').sop;
  return sopChecks.every(key=>checks?.[key]===true);
}
function sopDetails(data,user,at) {
  return Object.fromEntries([...sopChecks.map(key=>[key,data[key]===true]),
    ['issue',textField(data.issue,400)],['checkedBy',user.name],['checkedAt',at]]);
}
export async function shifts(db, user) {
  if (user.role === 'production') return null;
  if (user.role === 'packing') {
    const {results} = await query(db,'SELECT rider_id,branch_id FROM rider_shifts WHERE ended_at IS NULL AND ' + scope,user.id).all();
    return { available:results };
  }
  const own = user.role === 'rider';
  const [assets, records, cash, orders] = await db.batch([
    query(db,`SELECT a.*,EXISTS(SELECT 1 FROM rider_shifts s WHERE s.ended_at IS NULL AND a.id IN(s.phone_id,s.vehicle_id)) AS busy
      FROM shift_assets a WHERE active=1 AND ${scope} ORDER BY kind,label`,user.id),
    query(db,`SELECT s.*,p.label AS phone,v.label AS vehicle,u.name AS rider,${savedSop} AS checklist FROM rider_shifts s
      JOIN shift_assets p ON p.id=s.phone_id JOIN shift_assets v ON v.id=s.vehicle_id JOIN staff u ON u.id=s.rider_id
      WHERE s.${scope} AND (?=0 OR s.rider_id=?) ORDER BY s.ended_at IS NULL DESC,s.started_at DESC LIMIT 100`,user.id,Number(own),user.id),
    query(db,`SELECT p.rider_id,o.branch_id,SUM(CASE p.kind WHEN 'handover' THEN -p.amount ELSE p.amount END) AS held
      FROM payment_events p JOIN active_orders o ON o.id=p.order_id WHERE p.verified_at IS NOT NULL AND p.method='cash' AND p.rider_id IS NOT NULL
      AND EXISTS (SELECT 1 FROM staff_scopes x WHERE x.staff_id=? AND x.brand_id=o.brand_id AND x.branch_id=o.branch_id)
      AND (?=0 OR p.rider_id=?) GROUP BY p.rider_id,o.branch_id`,user.id,Number(own),user.id),
    query(db,`SELECT rider_id,branch_id,count(*) AS outstanding FROM active_orders AS orders WHERE ${openDeliveries}
      AND EXISTS (SELECT 1 FROM staff_scopes x WHERE x.staff_id=? AND x.brand_id=orders.brand_id AND x.branch_id=orders.branch_id)
      AND (?=0 OR rider_id=?) GROUP BY rider_id,branch_id`,user.id,Number(own),user.id)
  ]);
  return {assets:assets.results,records:records.results.map(({checklist,...record})=>({...record,sop:JSON.parse(checklist||'{}').sop||null})),cash:cash.results,orders:orders.results};
}

export async function changeShift(db,user,data) {
  const {action} = data;
  const adminAction = ['add','retire','rename'].includes(action);
  ensure(adminAction ? user.role==='admin' : user.role==='rider','This action is outside your workspace.',403);
  const id = textField(data.requestId,80,true);
  ensure(/^[\w-]{8,80}$/.test(id),'Invalid request ID.');
  const existing = await query(db,'SELECT actor,action FROM shift_events WHERE id=?',id).first();
  if (existing) {
    ensure(existing.actor===user.id && existing.action===action,'Request already used.',409);
    return {ok:true};
  }
  const at = new Date().toISOString();
  const branch = textField(data.branchId,80,true);
  ensure(await query(db,'SELECT 1 FROM staff_scopes WHERE staff_id=? AND branch_id=?',user.id,branch).first(),'Branch is outside your scope.',403);
  let shiftId = null, mutation, details;
  if (adminAction) {
    const label = textField(data.label,100,action!=='retire');
    const assetId = action==='add' ? id : textField(data.assetId,80,true);
    details = {branch,assetId,label};
    if (action==='add') {
      ensure(['vehicle','phone'].includes(data.kind),'Choose a phone or vehicle.');
      mutation = query(db,'INSERT INTO shift_assets(id,branch_id,kind,label) VALUES (?,?,?,?)',assetId,branch,data.kind,label);
    } else {
      const asset = await query(db,'SELECT label FROM shift_assets WHERE id=? AND branch_id=? AND active=1',assetId,branch).first();
      ensure(asset,'Asset unavailable.',404);
      details.previousLabel=asset.label;
      mutation=query(db,`UPDATE shift_assets SET label=?,active=? WHERE id=? AND branch_id=? AND label=? AND active=1
        AND NOT EXISTS (SELECT 1 FROM rider_shifts WHERE ended_at IS NULL AND ? IN(phone_id,vehicle_id))`,
      action==='rename'?label:asset.label,Number(action==='rename'),assetId,branch,asset.label,assetId);
    }
  } else {
    ensure(['start','swap','end','sop'].includes(action),'Unknown shift action.');
    shiftId=action==='start'?id:textField(data.shiftId,80,true);
    const current=action==='start'?null:await query(db,'SELECT * FROM rider_shifts WHERE id=? AND rider_id=? AND branch_id=? AND ended_at IS NULL',shiftId,user.id,branch).first();
    if (action!=='start') ensure(current && current.version===data.version,'Your shift changed. Review it again.',409);
    if (action==='end') {
      const note=textField(data.reason,400);
      mutation=query(db,`UPDATE rider_shifts SET ended_at=?,handover=?,version=version+1 WHERE id=? AND version=? AND ended_at IS NULL
        AND (?<>'' OR NOT EXISTS (SELECT 1 FROM active_orders WHERE rider_id=? AND branch_id=? AND ${openDeliveries}))`,
      at,note,shiftId,current.version,note,user.id,branch);
      details={note,phone:current.phone_id,vehicle:current.vehicle_id};
    } else if(action==='sop') {
      details={sop:sopDetails(data,user,at)};
      mutation=query(db,'UPDATE rider_shifts SET version=version+1 WHERE id=? AND version=? AND ended_at IS NULL',shiftId,current.version);
    } else {
      const phone=textField(data.phoneId,80,true), vehicle=textField(data.vehicleId,80,true);
      const eligible=`EXISTS (SELECT 1 FROM shift_assets WHERE id=? AND kind='phone' AND active=1 AND branch_id=?)
        AND EXISTS (SELECT 1 FROM shift_assets WHERE id=? AND kind='vehicle' AND active=1 AND branch_id=?)`;
      details={phone,vehicle};
      if(action==='start') details.sop=sopDetails(data,user,at);
      if (action==='start') mutation=query(db,`INSERT INTO rider_shifts(id,rider_id,branch_id,day,started_at,phone_id,vehicle_id)
        SELECT ?,?,?,?,?,?,? WHERE ${eligible}`,shiftId,user.id,branch,businessDate(new Date(at)),at,phone,vehicle,phone,branch,vehicle,branch);
      else {
        ensure(phone!==current.phone_id || vehicle!==current.vehicle_id,'Select a different phone or vehicle.');
        details.reason=textField(data.reason,400,true);
        details.previousPhone=current.phone_id; details.previousVehicle=current.vehicle_id;
        mutation=query(db,`UPDATE rider_shifts SET phone_id=?,vehicle_id=?,version=version+1 WHERE id=? AND version=? AND ended_at IS NULL AND ${eligible}`,
          phone,vehicle,shiftId,current.version,phone,branch,vehicle,branch);
      }
    }
  }
  try {
    const [changed]=await db.batch([mutation,query(db,'INSERT INTO shift_events SELECT ?,?,?,?,?,? WHERE changes()=1',id,user.id,shiftId,action,at,JSON.stringify(details))]);
    ensure(changed.meta.changes===1,'Review asset availability, shift changes and any outstanding delivery handover.',409);
  } catch(error) {
    if (!/UNIQUE/.test(error.message)) throw error;
    if (await query(db,'SELECT 1 FROM shift_events WHERE id=? AND actor=? AND action=?',id,user.id,action).first()) return {ok:true};
    ensure(false,'The rider or asset is already allocated, or the asset label already exists.',409);
  }
  return {ok:true};
}
