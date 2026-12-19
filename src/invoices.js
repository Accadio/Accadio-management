import { ensure, orderTotal, query } from './shared.js';
import { findOrder } from './orders.js';
import { pdfTable, workbook } from './exports.js';

export async function invoice(db,user,id,requestedRevision) {
  ensure(['packing','admin','rider'].includes(user.role),'Invoice access is required.',403);
  const order=await findOrder(db,user,id);
  const row=await query(db,'SELECT * FROM issued_invoices WHERE order_id=?',id).first();
  ensure(row,'This order does not have an issued invoice.',409);
  ensure(!order.state.shopDispatch,'Shop Dispatch uses the internal slip.',409);
  const document=JSON.parse(row.document);
  const {results:history}=await query(db,`SELECT revision,at,actor_name, note FROM audit_events WHERE order_id=?
    AND action='invoice_version' ORDER BY revision ASC,at ASC`,id).all();
  const versions=history.map(event=>{
    const {due,reason,state,issuer}=JSON.parse(event.note);
    return {...event,reason,due,state,issuer};
  });
  if(!versions.some(v=>v.revision===row.revision))
    versions.unshift({revision:row.revision,at:row.issued_at,reason:'Original invoice',due:document.due_at,state:document.state});
  const latest=versions.at(-1);
  const chosen=requestedRevision===null||requestedRevision===undefined?latest:versions.find(v=>String(v.revision)===requestedRevision);
  ensure(chosen,'Invoice version not found.',404);
  const currentDocument={...document,due_at:chosen.due,created_at:order.created_at,state:chosen.state,
    branch_id:order.booking_branch,revision:chosen.revision,issuer:chosen.issuer||document.issuer};
  const total=orderTotal(document.state);
  document.money={total,verified:document.verified,due:total-document.verified};
  const receipts=await query(db,`SELECT id,method,kind,amount,verified_at,reference,reported_at,rider_id,reported_by
    FROM customer_ledger WHERE order_id=? ORDER BY reported_at,id`,id).all();
  const entries=receipts.results.filter(p=>!requestedRevision||p.reported_at<=chosen.at)
    .map(p=>requestedRevision&&p.verified_at>chosen.at?{...p,verified_at:null}:p);
  const collected=entries.filter(p=>p.kind==='receipt');
  const sum=list=>list.reduce((n,p)=>n+p.amount,0);
  const paid=sum(collected.filter(p=>p.verified_at))-sum(entries.filter(p=>p.kind==='refund'&&p.verified_at));
  const currentTotal=orderTotal(chosen.state);
  return {document,currentDocument,issuedAt:row.issued_at,origin:row.origin,revision:chosen.revision,
    cancelled:order.status==='cancelled',latestRevision:latest.revision, versions:versions.map(({revision,at,reason,actor_name})=>({revision,at,reason,actor_name})),
    current:{total:currentTotal,verified:paid,due:Math.max(0,currentTotal-paid),pending:sum(collected.filter(p=>!p.verified_at))},
    entries:entries.filter(p=>user.role!=='rider'||p.rider_id===user.id||p.reported_by===user.id)
      .map(({rider_id,reported_by,...entry})=>entry)};
}

export async function invoiceReport(db,user,params) {
  ensure(['packing','admin'].includes(user.role),'Invoice report access is required.',403);
  const arg=k=>params.get(k)||'';
  const filter=[],args=[user.id,user.id];
  for(const [k,column,op] of [['counter','o.booking_branch','='],['branch','o.branch_id','='],['brand','o.brand_id','='],['from',"date(i.issued_at,'+330 minutes')",'>='],['until',"date(i.issued_at,'+330 minutes')",'<=']]) {
    if(arg(k)){filter.push(column+op+'?');args.push(arg(k));}
  }
  if(arg('ref')) {
    filter.push("(instr(lower(i.number||' '||o.number||' '||coalesce(json_extract(o.state,'$.customer'),'')),lower(?))>0 OR EXISTS(SELECT 1 FROM customer_ledger p WHERE p.order_id=o.id AND instr(lower(p.reference),lower(?))>0))");
    args.push(arg('ref'),arg('ref'));
  }
  if(arg('method')){
    filter.push("EXISTS(SELECT 1 FROM customer_ledger p WHERE p.order_id=o.id AND p.kind='receipt' AND p.method=?)");args.push(arg('method'));
  }
  const results=await query(db,`SELECT i.order_id,i.number,i.issued_at,i.document,o.number AS reference,
    (SELECT json_extract(a.note,'$.state') FROM audit_events a WHERE a.order_id=o.id AND a.action='invoice_version' ORDER BY a.revision DESC,a.at DESC LIMIT 1) AS revised,
    coalesce(sum(CASE WHEN p.kind='refund' AND p.verified_at IS NOT NULL THEN -p.amount WHEN p.kind='receipt' AND p.verified_at IS NOT NULL THEN p.amount END),0) AS paid,
    coalesce(sum(CASE WHEN p.kind='receipt' AND p.verified_at IS NULL THEN p.amount END),0) AS pending
    FROM issued_invoices i JOIN active_orders o ON o.id=i.order_id LEFT JOIN customer_ledger p ON p.order_id=o.id
    WHERE EXISTS(SELECT 1 FROM staff_scopes x WHERE x.staff_id=? AND x.brand_id=o.brand_id AND x.branch_id=o.branch_id)
    AND EXISTS(SELECT 1 FROM staff_scopes x WHERE x.staff_id=? AND x.brand_id=o.brand_id AND x.branch_id=o.booking_branch)
    ${filter.length?'AND '+filter.join(' AND '):''} GROUP BY i.order_id ORDER BY i.issued_at DESC,i.number`,...args).all();
  const rows=results.results.map(({document,revised,...row})=>{
    const state=revised?JSON.parse(revised):JSON.parse(document).state;
    const total=orderTotal(state);
    const items=state.lines.map(line=>line.quantity+' × '+(line.product||line.flavour)).join(', ');
    return {...row,items,total,due:Math.max(0,total-row.paid)};
  }).filter(row=>!arg('status') || (arg('status')==='paid'?row.due===0:arg('status')==='pending'?row.pending>0:row.due>0));
  const totals=Object.fromEntries(['total','paid','pending','due'].map(k=>[k,rows.reduce((n,r)=>n+r[k],0)]));
  return {rows,totals,criteria:Object.fromEntries(['from','until','brand','branch','counter','status','method','ref'].map(k=>[k,arg(k)||'All'])),generatedAt:new Date().toISOString()};
}
export async function reportBytes(report,format) {
  const columns=['Billed INR','Verified INR','Pending INR','Due INR'];
  const amounts=r=>[r.total,r.paid,r.pending,r.due].map(n=>n/100);
  const filters=Object.entries(report.criteria).map(([k,v])=>k+' = '+v).join('   ');
  const header=['Invoice','Order / items','Issued (UTC)',...columns];
  const rows=[...report.rows.map(r=>[r.number,r.reference+' · '+r.items,new Date(r.issued_at),...amounts(r)]),['Total','','',...amounts(report.totals)]];
  return format==='xlsx'?workbook([['Invoice report',new Date(report.generatedAt)],[filters],header,...rows]):
    pdfTable('ACCADIO · Invoice report',['Generated '+report.generatedAt,filters],header,rows);
}
