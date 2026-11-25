import { ensure, orderTotal, query } from './shared.js';
import { findOrder } from './orders.js';
import { pdfRegister, workbook } from './exports.js';

export async function invoice(db,user,id) {
  ensure(['packing','admin','rider'].includes(user.role),'Invoice access is required.',403);
  const order=await findOrder(db,user,id);
  const row=await query(db,'SELECT * FROM issued_invoices WHERE order_id=?',id).first();
  ensure(row,'This order does not have an issued invoice.',409);
  const document=JSON.parse(row.document);
  const total=orderTotal(document.state);
  document.money={total,verified:document.verified,due:total-document.verified};
  const receipts=await query(db,`SELECT id,method,kind,amount,verified_at,reference,reported_at,rider_id,reported_by
    FROM customer_ledger WHERE order_id=? ORDER BY reported_at,id`,id).all();
  const collected=receipts.results.filter(p=>p.kind==='receipt');
  const sum=list=>list.reduce((n,p)=>n+p.amount,0);
  const paid=sum(collected.filter(p=>p.verified_at))-sum(receipts.results.filter(p=>p.kind==='refund'&&p.verified_at));
  return {document,issuedAt:row.issued_at,origin:row.origin,revision:row.revision,
    current:{total,verified:paid,due:total-paid,pending:sum(collected.filter(p=>!p.verified_at))},
    entries:receipts.results.filter(p=>user.role!=='rider'||p.rider_id===user.id||p.reported_by===user.id)
      .map(({rider_id,reported_by,...entry})=>entry)};
}
const rupees=n=>'INR '+(n/100).toFixed(2);
export function invoicePdf(data) {
  const d=data.document,s=d.state;
  return pdfRegister('Customer Invoice '+d.invoice_number,[d.brand_name+' · '+d.booking_name,'Order '+d.number,
    'Billed to '+s.customer,'Issued '+data.issuedAt, ...s.lines.map(l=>l.flavour+' · '+l.weight+' × '+l.quantity+'   '+rupees(l.quantity*l.price)),
    'Delivery '+rupees(s.deliveryCharge),'Discount '+rupees(s.discount),'Total '+rupees(d.money.total),
    'Verified at issue '+rupees(d.money.verified),'Balance at issue '+rupees(d.money.due)]);
}

export async function invoiceReport(db,user,params) {
  ensure(['packing','admin'].includes(user.role),'Invoice report access is required.',403);
  const arg=k=>params.get(k)||'';
  const filter=[],args=[user.id,user.id];
  for(const [k,column,op] of [['branch','o.branch_id','='],['brand','o.brand_id','='],['from',"date(i.issued_at,'+330 minutes')",'>='],['until',"date(i.issued_at,'+330 minutes')",'<=']]) {
    if(arg(k)){filter.push(column+op+'?');args.push(arg(k));}
  }
  if(arg('ref')) {
    filter.push("(instr(lower(i.number||' '||o.number),lower(?))>0 OR EXISTS(SELECT 1 FROM customer_ledger p WHERE p.order_id=o.id AND instr(lower(p.reference),lower(?))>0))");
    args.push(arg('ref'),arg('ref'));
  }
  if(arg('method')){
    filter.push("EXISTS(SELECT 1 FROM customer_ledger p WHERE p.order_id=o.id AND p.kind='receipt' AND p.method=?)");args.push(arg('method'));
  }
  const results=await query(db,`SELECT i.order_id,i.number,i.issued_at,i.document,o.number AS reference,
    coalesce(sum(CASE WHEN p.kind='refund' AND p.verified_at IS NOT NULL THEN -p.amount WHEN p.kind='receipt' AND p.verified_at IS NOT NULL THEN p.amount END),0) AS paid,
    coalesce(sum(CASE WHEN p.kind='receipt' AND p.verified_at IS NULL THEN p.amount END),0) AS pending
    FROM issued_invoices i JOIN orders o ON o.id=i.order_id LEFT JOIN customer_ledger p ON p.order_id=o.id
    WHERE EXISTS(SELECT 1 FROM staff_scopes x WHERE x.staff_id=? AND x.brand_id=o.brand_id AND x.branch_id=o.branch_id)
    AND EXISTS(SELECT 1 FROM staff_scopes x WHERE x.staff_id=? AND x.brand_id=o.brand_id AND x.branch_id=o.booking_branch)
    ${filter.length?'AND '+filter.join(' AND '):''} GROUP BY i.order_id ORDER BY i.issued_at DESC,i.number`,...args).all();
  const rows=results.results.map(({document,...row})=>{
    const total=orderTotal(JSON.parse(document).state);
    return {...row,total,due:total-row.paid};
  }).filter(row=>!arg('status') || (arg('status')==='paid'?row.due===0:arg('status')==='pending'?row.pending>0:row.due>0));
  const totals=Object.fromEntries(['total','paid','pending','due'].map(k=>[k,rows.reduce((n,r)=>n+r[k],0)]));
  return {rows,totals,generatedAt:new Date().toISOString()};
}
export async function reportBytes(report,format) {
  const columns=['Billed INR','Verified INR','Pending INR','Due INR'];
  const amounts=r=>[r.total,r.paid,r.pending,r.due].map(n=>n/100);
  const rows=[['Invoice report',report.generatedAt],['Invoice','Order','Issued (UTC)',...columns],
    ...report.rows.map(r=>[r.number,r.reference,r.issued_at,...amounts(r)]),['Total','','',...amounts(report.totals)]];
  return format==='xlsx'?workbook(rows):pdfRegister('Invoice report',[report.generatedAt,
    ...report.rows.flatMap(r=>[r.number+' · '+r.reference+' · '+r.issued_at.slice(0,10),columns.map((c,i)=>c+' '+amounts(r)[i].toFixed(2)).join('     ')]),
    'Totals',columns.map((c,i)=>c+' '+amounts(report.totals)[i].toFixed(2)).join('     ')]);
}
