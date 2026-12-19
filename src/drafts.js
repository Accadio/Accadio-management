import { shopBrand, shopBrandSQL } from './shops.js';
import {ensure,query,textField} from './shared.js';
export async function drafts(db,user,id) {
  ensure(['admin','packing'].includes(user.role),'Packing access is required.',403);
  const where=`actor=? AND EXISTS(SELECT 1 FROM staff_scopes WHERE staff_id=actor AND branch_id=json_extract(body,'$.branch') AND brand_id=json_extract(body,'$.brand'))
    AND EXISTS(SELECT 1 FROM staff_scopes WHERE staff_id=actor AND branch_id=json_extract(body,'$.bookingBranch') AND brand_id=CASE WHEN json_extract(body,'$.kind')='shop'
      THEN ${shopBrandSQL("json_extract(body,'$.bookingBranch')")} ELSE json_extract(body,'$.brand') END)`;
  if(id){
    const row=await query(db,'SELECT id,version,body FROM booking_drafts WHERE '+where+' AND id=?',user.id,id).first();
    ensure(row,'Draft unavailable.',404);
    return {...row,body:JSON.parse(row.body)};
  }
  return (await query(db,`SELECT id,version,updated_at,json_extract(body,'$.customer') AS customer,json_extract(body,'$.kind') AS kind FROM booking_drafts WHERE ${where} ORDER BY updated_at DESC`,user.id).all()).results;
}
export async function saveDraft(db,user,data) {
  ensure(['admin','packing'].includes(user.role),'Packing access is required.',403);
  const {id,version,body}=data;
  ensure(/^[\w-]{8,80}$/.test(id)&&Number.isSafeInteger(version)&&version>=0,'Invalid draft.');
  ensure(body && Array.isArray(body.fields)&&body.fields.length<=350 && Number.isInteger(body.lines)&&body.lines>=1&&body.lines<=12,'Invalid draft fields.');
  for(const f of body.fields) {textField(f.name,40,true);textField(f.value,500);}
  const destinationBrand=body.kind==='shop'?shopBrand(body.bookingBranch):body.brand;
  if(body.kind==='shop')ensure(destinationBrand && body.brand===shopBrand(body.branch) && body.branch!==body.bookingBranch,'Choose different sending and destination shops.');
  const encoded=JSON.stringify(body);
  const result=await query(db,`INSERT INTO booking_drafts(id,actor,body,updated_at)
    SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM staff_scopes WHERE staff_id=? AND brand_id=? AND branch_id=?)
    AND EXISTS(SELECT 1 FROM staff_scopes WHERE staff_id=? AND brand_id=? AND branch_id=?)
    AND NOT EXISTS(SELECT 1 FROM removal_log WHERE kind='draft' AND record_id=?) AND NOT EXISTS(SELECT 1 FROM retired_booking_requests WHERE id=?) AND NOT EXISTS(SELECT 1 FROM audit_events WHERE id=?) AND (?=0 OR EXISTS(SELECT 1 FROM booking_drafts WHERE id=? AND actor=? AND version=?))
    ON CONFLICT(id) DO UPDATE SET body=excluded.body,updated_at=excluded.updated_at,version=version+1
    WHERE actor=excluded.actor AND version=? RETURNING version`,
  id,user.id,encoded,new Date().toISOString(),user.id,body.brand,body.branch,user.id,destinationBrand,body.bookingBranch,id,id,id,version,id,user.id,version,version).first();
  ensure(result,'Draft changed or is outside your scope. Reopen it before saving.',409);
  return result;
}
