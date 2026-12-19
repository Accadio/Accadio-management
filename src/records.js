import { analyticsExport } from './analytics-export.js';
import { findOrder } from './orders.js';
import { ensure, query, textField } from './shared.js';

const reportScope=`demo=? AND NOT EXISTS(SELECT 1 FROM json_each(saved_reports.scopes) sc
  WHERE NOT EXISTS(SELECT 1 FROM staff_scopes s WHERE s.staff_id=? AND s.brand_id=json_extract(sc.value,'$[0]')
    AND s.branch_id=json_extract(sc.value,'$[1]')))`;
const draftScope=`EXISTS(SELECT 1 FROM staff WHERE staff.id=booking_drafts.actor AND demo=?)
  AND EXISTS(SELECT 1 FROM staff_scopes WHERE staff_id=? AND brand_id=json_extract(body,'$.brand') AND branch_id=json_extract(body,'$.branch'))
  AND EXISTS(SELECT 1 FROM staff_scopes WHERE staff_id=? AND brand_id=json_extract(body,'$.brand') AND branch_id=json_extract(body,'$.bookingBranch'))`;
const admin=user=>ensure(user.role==='admin','Admin access required.',403);
export async function manageableDrafts(db,user){
  admin(user);
  return (await query(db,`SELECT id,version,json_extract(body,'$.customer') AS customer FROM booking_drafts WHERE ${draftScope} ORDER BY updated_at DESC`,
    user.demo,user.id,user.id).all()).results;
}
export async function listReports(db,user){
  admin(user);
  return (await query(db,`SELECT id,label,format,created_at FROM saved_reports WHERE ${reportScope} ORDER BY created_at DESC`,user.demo,user.id).all()).results;
}
export async function savedReport(db,user,id){
  admin(user);
  const report=await query(db,`SELECT label,format,file FROM saved_reports WHERE id=? AND ${reportScope}`,id,user.demo,user.id).first();
  ensure(report,'Report unavailable.',404);
  return report;
}
export async function saveReport(db,user,data){
  admin(user);
  const id=data.requestId,format=data.format;
  ensure(typeof id==='string' && /^[a-f0-9-]{36}$/.test(id) && ['pdf','xlsx'].includes(format),'Invalid report request.');
  const label=textField(data.label,100,true);
  const params=new URLSearchParams(data.filters);
  params.set('format',format);
  const existing=await query(db,'SELECT actor_id FROM saved_reports WHERE id=?',id).first();
  if(existing){ensure(existing.actor_id===user.id,'Request unavailable.',409);return {id};}
  const scopes=(await query(db,'SELECT brand_id,branch_id FROM staff_scopes WHERE staff_id=? ORDER BY brand_id,branch_id',user.id).all()).results;
  const bytes=await analyticsExport(db,user,params);
  ensure(bytes.length<=1024*1024,'Report exceeds 1 MB. Choose a shorter period.');
  const access=JSON.stringify(scopes.map(s=>[s.brand_id,s.branch_id]));
  const inserted=await query(db,`INSERT OR IGNORE INTO saved_reports
    SELECT ?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM staff WHERE id=? AND active=1 AND role='admin')
    AND ?=(SELECT json_group_array(json_array(brand_id,branch_id)) FROM (SELECT brand_id,branch_id FROM staff_scopes WHERE staff_id=? ORDER BY brand_id,branch_id))
    AND NOT EXISTS(SELECT 1 FROM removal_log WHERE kind='report' AND record_id=?)`,
    id,label,format,user.demo,access,user.id,new Date().toISOString(),bytes,user.id,access,user.id,id).run();
  if(!inserted.meta.changes)ensure((await query(db,'SELECT actor_id FROM saved_reports WHERE id=?',id).first())?.actor_id===user.id,'Report or staff access changed.',409);
  return {id};
}

export async function removeRecord(db,user,data){
  admin(user);
  const {kind,id,version}=data;
  ensure(['draft','report','order'].includes(kind),'Invalid record kind.');
  const at=new Date().toISOString(), requestId=data.requestId;
  ensure(typeof requestId==='string' && /^[a-f0-9-]{36}$/.test(requestId),'Invalid removal request.');
  const prior=await query(db,'SELECT * FROM removal_log WHERE id=?',requestId).first();
  if(prior){ensure(prior.kind===kind && prior.record_id===id && prior.actor_id===user.id,'Request already used.',409);return {ok:true};}
  const reason=textField(data.reason,250,true);
  let label, action;
  if(kind==='draft'){
    const item=await query(db,`SELECT json_extract(body,'$.customer') AS name FROM booking_drafts WHERE id=? AND ${draftScope}`,id,user.demo,user.id,user.id).first();
    ensure(item,'Draft unavailable.',404);label=item.name||'Untitled booking';
    action=query(db,`DELETE FROM booking_drafts WHERE id=? AND version=? AND ${draftScope}`,id,version,user.demo,user.id,user.id);
  }else if(kind==='report'){
    const item=await query(db,`SELECT label FROM saved_reports WHERE id=? AND ${reportScope}`,id,user.demo,user.id).first();
    ensure(item,'Report unavailable.',404);label=item.label;
    action=query(db,`DELETE FROM saved_reports WHERE id=? AND ${reportScope}`,id,user.demo,user.id);
  }else{
    const order=await findOrder(db,user,id);
    ensure(order.status==='draft' && !order.invoice_number,'Only an unprocessed draft can be deleted.',409);
    label=order.number;
    // References to payments, stock, tickets, evidence or later events keep the draft intact.
    const safe=await query(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM audit_events WHERE order_id=? AND action<>'create')
      AND NOT EXISTS(SELECT 1 FROM evidence WHERE order_id=?) AND NOT EXISTS(SELECT 1 FROM bug_reports WHERE order_id=?)
      AND NOT EXISTS(SELECT 1 FROM cake_reservations WHERE order_id=?)`,id,id,id,id).first();
    ensure(safe,'This order has linked activity. Keep its history and use the applicable cancellation workflow.',409);
    ensure(data.confirm===label,'Enter the exact record name to confirm.');
    const [log]=await db.batch([
      query(db,`INSERT INTO removal_log SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM orders WHERE id=? AND version=? AND status='draft')
        AND NOT EXISTS(SELECT 1 FROM evidence WHERE order_id=?) AND NOT EXISTS(SELECT 1 FROM bug_reports WHERE order_id=?)`,
        requestId,kind,id,label,user.id,at,reason,id,version,id,id),
      query(db,"INSERT INTO retired_booking_requests SELECT id,? FROM audit_events WHERE order_id=? AND action='create' AND EXISTS(SELECT 1 FROM removal_log WHERE id=?)",requestId,id,requestId),
      query(db,"DELETE FROM audit_events WHERE order_id=? AND action='create' AND EXISTS(SELECT 1 FROM removal_log WHERE id=?)",id,requestId),
      query(db,'DELETE FROM orders WHERE id=? AND EXISTS(SELECT 1 FROM removal_log WHERE id=?)',id,requestId)
    ]);
    ensure(log.meta.changes,'Draft changed. Reopen it before deleting.',409);
    return {ok:true};
  }
  ensure(data.confirm===label,'Enter the exact record name to confirm.');
  const [removed]=await db.batch([action,query(db,'INSERT INTO removal_log SELECT ?,?,?,?,?,?,? WHERE changes()=1',
    requestId,kind,id,label,user.id,at,reason)]);
  ensure(removed.meta.changes,'Record changed. Reopen it before deleting.',409);
  return {ok:true};
}
