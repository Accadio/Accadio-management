import { shopBrandSQL } from './shops.js';
import { askProvider, providerConfig } from './ezzu-provider.js';
import { body, ensure, output, query, textField } from './shared.js';

export const controlAudit=(db,user,action,target)=>query(db,'INSERT INTO control_audit VALUES(?,?,?,?,?,?)',
  crypto.randomUUID(),user.demo,user.id,action,target,new Date().toISOString());

const scope=`creator.demo=? AND
  EXISTS(SELECT 1 FROM staff_scopes s WHERE s.staff_id=? AND s.brand_id=o.brand_id AND s.branch_id=o.branch_id)
  AND EXISTS(SELECT 1 FROM staff_scopes s WHERE s.staff_id=? AND s.branch_id=o.booking_branch AND s.brand_id=CASE WHEN json_extract(o.state,'$.shopDispatch')=1
    THEN ${shopBrandSQL('o.booking_branch')} ELSE o.brand_id END)`;
const next = {
  draft:['Packing','Submit order'],submitted:['Production','Accept order'],preparing:['Production','Finish preparation'],
  hold:['Production','Resolve packing hold'],ready:['Packing','Check or verify packing'],verified:['Packing','Arrange handover'],
  assigned:['Delivery Riders','Acknowledge pickup'],picked_up:['Delivery Riders','Start delivery'],
  out:['Delivery Riders','Deliver order'],arrived:['Delivery Riders','Record delivery'],failed:['Packing','Review delivery exception'],
  return_pending:['Packing','Confirm returned items'],delivered:['Admin','Review payment or settlement']
};
const queues={
  admin:Object.keys(next), packing:['draft','ready','hold','verified','assigned','failed','return_pending'],
  production:['submitted','preparing','hold','ready'], rider:['assigned','picked_up','out','arrived','failed','return_pending']
};

export async function controllerOrders(db,user,{id='',number='',role='',rider=''}={}){
  const {results}=await query(db,`SELECT o.id,o.number,o.status,o.due_at,o.updated_at,branch.name AS branch,
    EXISTS(SELECT 1 FROM customer_ledger p WHERE p.order_id=o.id AND p.kind='receipt' AND p.verified_at IS NULL) AS pending_payment,
    (SELECT COALESCE(SUM(CASE WHEN p.kind='receipt' THEN p.amount WHEN p.kind='handover' THEN -p.amount ELSE 0 END),0)
      FROM customer_ledger p WHERE p.order_id=o.id AND p.rider_id IS NOT NULL AND p.method='cash' AND p.verified_at IS NOT NULL)>0 AS cash_handover,
    EXISTS(SELECT 1 FROM cake_reservations r WHERE r.order_id=o.id AND r.released_at IS NULL) AS reserved,
    EXISTS(SELECT 1 FROM json_each(o.state,'$.lines') WHERE json_extract(value,'$.transfer.short')>0) AS shortage,
    CASE WHEN json_extract(o.state,'$.packingAcknowledged.revision')=o.revision THEN json_extract(o.state,'$.packingAcknowledged.at') END AS packing_ack,
    json_extract(o.state,'$.dispatch.pickedUpAt') AS rider_ack,
    (SELECT json_object('action',a.action,'at',a.at,'actor',a.actor_name) FROM audit_events a
      WHERE a.order_id=o.id ORDER BY a.at DESC,a.rowid DESC LIMIT 1) AS last_event
    FROM active_orders o JOIN staff creator ON creator.id=o.created_by JOIN branches branch ON branch.id=o.branch_id
    WHERE ${scope} AND (?='' OR o.id=?) AND (?='' OR o.rider_id=?) AND (?='' OR upper(o.number)=?)
    AND (?='' OR o.status IN (SELECT value FROM json_each(?)))
    AND json_extract(o.state,'$.cancellation') IS NULL ORDER BY o.updated_at DESC LIMIT 200`,
    user.demo,user.id,user.id,id,id,rider,rider,number,number,role,JSON.stringify(queues[role]||[])).all();
  return results.map(row=>{
    const [team,action]=row.pending_payment&&['delivered','completed'].includes(row.status)?['Admin','Verify payment']:
      next[row.status]||['—','No pending handoff'];
    return {...row,team,action,last_event:JSON.parse(row.last_event)};
  });
}

export async function controllerHealth(env,user){
  const db=env.DB;
    const orders=await controllerOrders(db,user);
    const provider=providerConfig(env);
    const failures=await query(db,`SELECT COUNT(*) AS count,MAX(f.failed_at) AS last FROM device_notification_failure f
      JOIN staff a ON a.id=f.staff_id WHERE a.demo=? AND (a.id=? OR EXISTS(SELECT 1 FROM staff_scopes theirs
        JOIN staff_scopes mine ON mine.staff_id=? AND theirs.brand_id=mine.brand_id AND theirs.branch_id=mine.branch_id
        WHERE theirs.staff_id=a.id))`,user.demo,user.id,user.id).first();
    return {checkedAt:new Date().toISOString(),connection:'Connected to ACCADIO database',
      waiting:orders.filter(o=>(o.status==='ready'&&!o.packing_ack||o.status==='assigned'&&!o.rider_ack)
        && Date.now()-Date.parse(o.updated_at)>900000).length,
      notificationDelivery:failures.count?failures.count+' accounts reported a delivery error':'Not checked',
      notificationFailures:failures.count,notificationFailureAt:failures.last,syncDelivery:'Not checked',
      assistant:provider.configured?'Not checked':provider.diagnostic==='key-missing'?'API key missing':'Configuration issue'};
}

export async function controlRoute(request,env,user,path){
  ensure(user.role==='controller','Web Controller access is required.',403);
  const db=env.DB;
  if(path==='/api/control/health' && request.method==='GET') return output(await controllerHealth(env,user));
  if(path==='/api/control/ezzu' && request.method==='POST'){
    const result=await askProvider(env,user,{question:'Reply with OK only.',clientSignal:request.signal});
    return output({state:result.state,diagnostic:result.diagnostic,checkedAt:new Date().toISOString()});
  }
  if(path==='/api/control/defaults' && request.method==='POST'){
    const data=await body(request);
    ensure(typeof data.enabled==='boolean','Choose whether device alerts are offered.');
    await db.batch([
      query(db,`INSERT INTO business_settings(demo,business_name,printer_width,device_notifications) VALUES(?,'ACCADIO','A4',?)
        ON CONFLICT(demo) DO UPDATE SET device_notifications=excluded.device_notifications`,user.demo,Number(data.enabled)),
      controlAudit(db,user,'Device notification default changed',data.enabled?'Enabled':'Off')
    ]);
    return output({ok:true});
  }
  if(path==='/api/control/preview' && request.method==='POST'){
    const data=await body(request);
    if(data.exit===true){
      await controlAudit(db,user,'Exited read-only workspace','').run();
      return output({ok:true});
    }
    ensure(Object.hasOwn(queues,data.role),'Choose an operational workspace.');
    const rider=textField(data.rider,80,data.role==='rider');
    if(data.role==='rider'){
      ensure(await query(db,`SELECT 1 FROM staff a JOIN staff_scopes theirs ON theirs.staff_id=a.id
        JOIN staff_scopes mine ON mine.staff_id=? AND mine.brand_id=theirs.brand_id AND mine.branch_id=theirs.branch_id
        WHERE a.id=? AND a.demo=? AND a.active=1 AND a.role='rider'`,user.id,rider,user.demo).first(),'Choose an authorised rider.',403);
    }
    const orders=await controllerOrders(db,user,{role:data.role,rider:data.role==='rider'?rider:''});
    await controlAudit(db,user,'Opened read-only workspace',data.role+(rider?' · '+rider:'')).run();
    return output({orders});
  }
  if(path==='/api/control/audit' && request.method==='GET'){
    const {results}=await query(db,`SELECT c.action,c.target,c.at,a.name AS actor FROM control_audit c
      JOIN staff a ON a.id=c.actor_id WHERE c.demo=? AND c.actor_id=? ORDER BY c.at DESC LIMIT 50`,user.demo,user.id).all();
    return output(results);
  }
  if(path==='/api/control/orders' && request.method==='GET'){
    const id=new URL(request.url).searchParams.get('id')||'';
    const rows=await controllerOrders(db,user,{id});
    if(!id)return output(rows);
    ensure(rows.length,'Order not found.',404);
    const {results:timeline}=await query(db,`SELECT action,at,actor_name AS actor FROM audit_events
      WHERE order_id=? ORDER BY at DESC,rowid DESC LIMIT 100`,id).all();
    return output({...rows[0],timeline});
  }
  ensure(false,'Page not found.',404);
}
