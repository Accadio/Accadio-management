import { ensure, query, textField } from './shared.js';

export async function createLocation(db,user,data){
  ensure(user.role==='admin','Admin access required.',403);
  const {kind,requestId,anchorBrand,anchorBranch}=data;
  ensure(['brand','branch','counter'].includes(kind) && typeof requestId==='string' && /^[a-f0-9-]{36}$/.test(requestId),'Invalid location request.');
  const name=textField(data.name,100,true);
  const prior=await query(db,'SELECT actor,kind FROM location_creations WHERE id=?',requestId).first();
  if(prior){ensure(prior.actor===user.id && prior.kind===kind,'Request already used.',409);return;}
  const scope=await query(db,'SELECT 1 FROM staff_scopes WHERE staff_id=? AND brand_id=? AND branch_id=?',user.id,anchorBrand,anchorBranch).first();
  ensure(scope,'Choose an existing authorised brand and location.',403);
  const id=crypto.randomUUID().replaceAll('-','').slice(0,28);
  const brand=kind==='brand'?id:anchorBrand, branch=kind==='brand'?anchorBranch:id;
  const table=kind==='brand'?'brands':'branches';
  const column=kind==='brand'?'brand_id':'branch_id';
  const duplicate=await query(db,`SELECT 1 FROM ${table} d JOIN staff_scopes s ON s.${column}=d.id
    WHERE s.staff_id=? AND lower(d.name)=lower(?)`,user.id,name).first();
  ensure(!duplicate,'A location or brand with this name already exists in your directory.',409);
  const insert=kind==='brand'?query(db,'INSERT INTO brands(id,name) VALUES(?,?)',id,name):
    query(db,'INSERT INTO branches(id,name,location_kind) VALUES(?,?,?)',id,name,kind);
  await db.batch([insert,query(db,`INSERT INTO staff_scopes
    SELECT s.staff_id,?,? FROM staff_scopes s JOIN staff a ON a.id=s.staff_id
    WHERE a.role='admin' AND a.demo=? AND s.brand_id=? AND s.branch_id=?`,brand,branch,user.demo,anchorBrand,anchorBranch),
    query(db,'INSERT INTO location_creations VALUES(?,?,?,?,?,?)',requestId,user.id,kind,brand,branch,new Date().toISOString())]);
}
export async function saveDefaults(db,user,data){
  ensure(['admin','controller'].includes(user.role),'Admin access required.',403);
  const {brand,branch}=data,minutes=Number(data.deadline);
  ensure([15,30,60,120].includes(minutes),'Choose a supported alert time.');
  const clear=brand==='' && branch==='';
  const [result]=await db.batch([query(db,`INSERT INTO business_settings(demo,business_name,printer_width,default_brand,default_location,deadline_minutes)
    SELECT ?,'ACCADIO','A4',?,?,? WHERE ? OR EXISTS(SELECT 1 FROM staff_scopes WHERE staff_id=? AND brand_id=? AND branch_id=?)
    ON CONFLICT(demo) DO UPDATE SET default_brand=excluded.default_brand,default_location=excluded.default_location,deadline_minutes=excluded.deadline_minutes`,
    user.demo,clear?null:brand,clear?null:branch,minutes,Number(clear),user.id,brand,branch),
    query(db,`INSERT INTO control_audit SELECT ?,?,?,?,?,? WHERE changes()=1`,crypto.randomUUID(),user.demo,user.id,
      'Booking and alert defaults saved','Business Settings',new Date().toISOString())]);
  ensure(result.meta.changes,'Choose an authorised default location.',403);
}
