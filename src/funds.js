import {ensure,integer,query,textField} from './shared.js';

export async function listFunds(db,user) {
  if(user.role!=='admin')return [];
  return (await query(db,`SELECT f.* FROM customer_funds f JOIN staff_scopes s ON s.staff_id=? AND s.brand_id=f.brand_id AND s.branch_id=f.branch_id
    ORDER BY reported_at DESC`,user.id).all()).results;
}
export async function changeFund(db,user,data) {
  ensure(user.role==='admin','Admin access is required.',403);
  const id=textField(data.id,80,true);
  const at=new Date().toISOString();
  if(data.action==='verify'){
    const r=await query(db,`UPDATE customer_funds SET verified_by=?,verified_at=? WHERE id=? AND verified_by IS NULL AND reported_by<>?
      AND EXISTS(SELECT 1 FROM staff_scopes s WHERE s.staff_id=? AND s.brand_id=customer_funds.brand_id AND s.branch_id=customer_funds.branch_id)`,user.id,at,id,user.id,user.id).run();
    if(!r.meta.changes)ensure((await listFunds(db,user)).some(f=>f.id===id&&f.verified_by===user.id),'An independent authorised person must verify this advance.',403);
    return {ok:true};
  }
  ensure(data.action==='report'&&/^[\w-]{8,80}$/.test(id),'Invalid advance.');
  const amount=integer(data.amount,1,100000000,'amount');
  const customer=textField(data.customer,120,true),method=textField(data.method,16,true),reference=textField(data.reference,120,true);
  ensure(['cash','upi','bank','card','prepaid'].includes(method),'Choose a payment method.');
  const existing=(await listFunds(db,user)).find(f=>f.id===id);
  if(existing){ensure(existing.reported_by===user.id,'Request already used.',409);return {ok:true};}
  const r=await query(db,`INSERT INTO customer_funds(id,brand_id,branch_id,customer,method,reference,amount,available,reported_by,reported_at)
    SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM staff_scopes WHERE staff_id=? AND brand_id=? AND branch_id=?)`,
  id,data.brand,data.branch,customer,method,reference,amount,amount,user.id,at,user.id,data.brand,data.branch).run();
  ensure(r.meta.changes===1,'Branch or brand is outside your scope.',403);
  return {ok:true};
}
