import { reportOrders } from './orders.js';
import { matchesAnalytics, metricsFor } from './analytics-model.js';
import { workbook, pdfTable } from './exports.js';
import { ensure } from './shared.js';

export async function analyticsExport(db,user,params){
  const from=params.get('from'),until=params.get('until');
  ensure(Date.parse(until)-Date.parse(from)<=365*86400000,'Choose a period of at most 366 days.');
  const criteria=Object.fromEntries(['brand','branch','counter','status','q'].map(k=>[k,params.get(k)||'']));
  const records=(await reportOrders(db,user,from,until)).filter(o=>matchesAnalytics(o,criteria)).sort((a,b)=>a.due_at.localeCompare(b.due_at)||a.number.localeCompare(b.number));
  const metrics=metricsFor(user.role), totals=metrics.map(()=>0);
  const rows=records.map(o=>{
    const values=metrics.map(([,measure,currency],i)=>{
      const n=Number(measure(o)); totals[i]+=n; return currency?n/100:n;
    });
    return [o.number,new Date(o.due_at.slice(0,10)),...values];
  });
  const headings=['Order','Due date',...metrics.map(([label,,currency])=>label+(currency?' (INR)':''))];
  const summary=['Total','',...totals.map((n,i)=>metrics[i][2]?n/100:n)];
  const filters=Object.entries(criteria).map(([key,value])=>key+' = '+(value||'All')).join('   ');
  const generated=new Date(), title='ACCADIO · Reports & Analytics';
  if(params.get('format')==='xlsx') return workbook([[title],['From',new Date(from),'To',new Date(until)],['Generated (UTC)',generated],[filters],headings,...rows,summary]);
  return pdfTable(title,[from+' to '+until+'   ·   Generated '+generated.toISOString(),filters],headings,[...rows,summary]);
}
