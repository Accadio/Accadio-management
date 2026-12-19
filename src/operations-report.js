import { reportOrders, ownerDailyLedger } from './orders.js';
import { pdfTable } from './exports.js';
import { businessDate, ensure } from './shared.js';
import { matchesAnalytics } from './analytics-model.js';

const stages = {
  draft:['Draft','Packing'],submitted:['Sent to Production','Production'],preparing:['Preparing','Production'],
  hold:['On hold','Production'],ready:['Ready to Pack','Packing'],verified:['Packing verified','Packing'],
  assigned:['Assigned','Delivery Riders'],picked_up:['Picked up','Delivery Riders'],out:['Out for delivery','Delivery Riders'],
  arrived:['At destination','Delivery Riders'],delivered:['Delivered','Packing'],completed:['Completed','—'],
  failed:['Delivery failed','Packing'],return_pending:['Return pending','Packing'],returned:['Returned','—'],cancelled:['Cancelled','—']
};
const amount = n => (n/100).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
function orderStage(order) {
  if (order.state.shopDispatch && order.state.lines.some(line=> (line.preparedQuantity||0)>(line.transfer?.sent||0)) &&
    ['preparing','ready'].includes(order.status)) return [stages[order.status][0],'Packing / Production'];
  return stages[order.status] || [order.status,'—'];
}

export async function operationsPdf(db,user,params,owner) {
  ensure(owner?user.role==='admin':['admin','packing','production'].includes(user.role),'Report access is required.',403);
  const day=params.get('day')||businessDate();
  const criteria=Object.fromEntries(['brand','branch','counter','status','q','time','weight'].map(key=>[key,params.get(key)||'']));
  const orders=(await reportOrders(db,user,day,day)).filter(order=>order.state.lines.length && matchesAnalytics(order,criteria) &&
    (!criteria.time||order.due_at.slice(11,16)<=criteria.time) && (!criteria.weight||order.state.lines.some(line=>line.weight?.toLowerCase().includes(criteria.weight.toLowerCase()))))
    .sort((a,b)=>a.due_at.localeCompare(b.due_at)||a.number.localeCompare(b.number));
  const metadata=['Due date '+day+' IST · Generated '+new Date().toISOString(),
    Object.entries(criteria).filter(([,value])=>value).map(([key,value])=>key+' '+value).join(' · ')||'All authorised shops'];
  if(!owner) return pdfTable('ACCADIO · Orders due',metadata,
    ['Order','Due (IST)','Shop / destination','Items','Stage','Next team'],
    orders.map(order=>[order.number,order.due_at.slice(11,16),
      order.state.shopDispatch?order.branch_name+' → '+order.booking_name:order.booking_name,
      order.state.lines.map(line=>line.quantity+' × '+(line.product||line.flavour)).join(', '),...orderStage(order)]));
  const ledger=await ownerDailyLedger(db,user,day,criteria);
  const shops=Object.groupBy(orders,o=>JSON.stringify([o.booking_branch,o.brand_id]));
  const ledgers=Object.groupBy(ledger,r=>JSON.stringify([r.shop,r.brand_id]));
  const rows=[];
  const groups=[...new Set([...Object.keys(shops),...Object.keys(ledgers)])];
  for(const key of groups) {
    const source=shops[key]||[], cash=ledgers[key]?.[0];
    const sample=source[0];
    const name=sample?.booking_name||cash.name;
    const counts=Object.entries(Object.groupBy(source,o=>orderStage(o)[0])).map(([stage,orders])=>stage+' '+orders.length).join(', ');
    const shortage=source.reduce((sum,o)=>sum+o.state.lines.reduce((n,line)=>n+(line.transfer?.short||0),0),0);
    rows.push([name,counts||'—',cash?.deliveries||0,amount(cash?.collections||0),amount(cash?.outstanding||0),
      amount(cash?.riderCash||0), (cash?.returned||0)+' / '+shortage]);
  }
  return pdfTable('ACCADIO · Daily Owner Report',[
    ...metadata,'Orders and shortage figures by due date. Delivery, return and collection figures by event date.',
    'Outstanding and rider cash are current balances. All currency values are INR.'
  ],['Issuing shop','Orders by stage','Delivered','Verified collected','Outstanding','Rider cash','Returns / short'],rows);
}
