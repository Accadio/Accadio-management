import { listBugReports } from './bug-reports.js';
import { controllerHealth, controllerOrders } from './control.js';
import { ezzuQueue } from './orders.js';
import { listReadyStock } from './stock.js';
import { businessDate } from './shared.js';

const pick = (lang, labels) => labels[lang] || labels[0];
const link = (label, action) => ({label,action});
const time = new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',hour:'numeric',minute:'2-digit'});

export const queueLinks = {
  admin:link('Orders','nav:orders'),
  packing:link('Order Queue','nav:orders'),
  production:link('Production Sheet','nav:orders'),
  rider:link('My Deliveries','nav:delivery'),
  controller:link('Control Centre','nav:home')
};
const statuses = {
  submitted:['Submitted','Submitted','സമർപ്പിച്ചു'], preparing:['In preparation','Preparation-il','തയ്യാറാക്കുന്നു'],
  ready:['Ready to Pack','Ready to Pack','പാക്കിങ്ങിന് തയ്യാർ'], verified:['Packing verified','Packing verify cheythu','പാക്കിങ് പരിശോധിച്ചു'],
  hold:['On hold','Hold-il','താൽക്കാലികമായി നിർത്തി'], assigned:['Assigned','Assign cheythu','നിയോഗിച്ചു'],
  picked_up:['Picked up','Pickup kazhinju','കൈപ്പറ്റി'], out:['Out for delivery','Delivery purappettu','ഡെലിവറിക്ക് പുറപ്പെട്ടു'],
  arrived:['Rider arrived','Rider ethi','റൈഡർ എത്തി'], failed:['Delivery failed','Delivery fail aayi','ഡെലിവറി പരാജയപ്പെട്ടു'],
  return_pending:['Return pending','Return baaki','തിരികെ നൽകാനുണ്ട്']
};

function packingNext(row) {
  if(row.status==='ready')return [row.packed?'Verify packing':'Record packing checks','order:'];
  if(row.status==='verified' && row.type==='delivery')return ['Assign Rider','dispatch:'];
  if(row.status==='verified' && row.type==='pickup')return ['Confirm counter handover','order:'];
  if(row.status==='verified')return [row.shortage?'Resolve shortage':row.awaitingReceipt?'Record receipt':'Dispatch items','order:'];
  return {submitted:['Waiting for Production acceptance'],preparing:['Waiting for Production'],
    hold:['Waiting for Production correction'],assigned:['Waiting for rider pickup'],picked_up:['Waiting for delivery'],
    out:['Waiting for delivery'],arrived:['Waiting for delivery confirmation'],failed:['Review failed delivery','order:'],
    return_pending:['Receive and inspect return','order:']}[row.status] || [];
}

export function queueIntent(question, role) {
  const q=question.toLowerCase();
  if(/\bhow (?:do|can|to)\b|engane|എങ്ങനെ/.test(q))return '';
  if(role!=='rider' && /\b(?:branch (?:orders?|transfers?)|shop dispatch(?:es)?)\b|ബ്രാഞ്ച് ഓർഡർ/.test(q) &&
      /show|list|open|due|pending|today|\?|ethra|inn[ua]|ഇന്ന്|എത്ര/.test(q))return 'branch';
  if(/\b(?:orders?|deliveries|cakes?|work)\b|ഓർഡർ|ഡെലിവറി|കേക്ക്|ജോലി/.test(q) &&
     /\b(?:today|overdue|due (?:orders|work|deliveries)|inn[uai]|innathe|innathekk|innu)\b|ഇന്ന|കുടിശ്ശിക/.test(q))return 'due';
  if(role==='rider' && /\b(?:my|own|assigned)\b.{0,35}\bdeliveries\b/.test(q))return 'deliveries';
  return '';
}

export function unavailableRecords(lang, destination, orders=true) {
  const labels=orders?["I couldn’t load your orders right now.","Ippo orders load cheyyan pattiyilla.","ഇപ്പോൾ ഓർഡറുകൾ ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല."]:
    ["I couldn’t load these records right now.","Ippo records load cheyyan pattiyilla.","ഇപ്പോൾ രേഖകൾ ലഭ്യമാക്കാൻ കഴിഞ്ഞില്ല."];
  return {text:pick(lang,labels),links:[destination],retry:true,noFeedback:true};
}

export async function queueAnswer(db,user,scope,kind,lang) {
  const destination=kind==='branch'?link('Shop Dispatch','nav:branch'):queueLinks[user.role];
  let result;
  try {
    result=await ezzuQueue(db,user,{...scope,kind});
  } catch {
    return unavailableRecords(lang,destination);
  }
  const {rows,today}=result;
  const links=[destination];
  const text=[];
  if(kind==='due' && !rows.some(row=>row.period==='today')) {
    text.push(pick(lang,['You have no orders due today.','Innu due aaya orders illa.','ഇന്ന് പൂർത്തിയാക്കാനുള്ള ഓർഡറുകളില്ല.']));
  } else if(!rows.length) {
    text.push(pick(lang,kind==='branch'?['No open branch orders in this view.','Ee view-il open branch orders illa.','ഈ കാഴ്ചയിൽ തുറന്ന ബ്രാഞ്ച് ഓർഡറുകളില്ല.']:
      ['You have no active assigned deliveries.','Active assigned deliveries illa.','നിയോഗിച്ച സജീവ ഡെലിവറികളില്ല.']));
  }
  for(const period of ['today','overdue','upcoming']) {
    const group=rows.filter(row=>row.period===period);
    if(!group.length)continue;
    const heading=period==='overdue'?pick(lang,['Overdue from earlier dates','Mun divasangalile overdue orders','മുൻ തീയതികളിൽ വൈകിയ ഓർഡറുകൾ']):
      period==='upcoming'?pick(lang,['Upcoming','Varunna orders','വരാനുള്ളത്']):
      kind==='branch'?pick(lang,['Open branch orders','Open branch orders','തുറന്ന ബ്രാഞ്ച് ഓർഡറുകൾ']):
      kind==='deliveries'?pick(lang,['Active assigned deliveries','Active assigned deliveries','നിയോഗിച്ച സജീവ ഡെലിവറികൾ']):
      pick(lang,['Due today','Innu due','ഇന്ന് പൂർത്തിയാക്കേണ്ടത്']);
    text.push(heading+' · '+group[0].total+(kind==='due'&&period==='today'?' · '+today+' IST':''));
    for(const row of group) {
      const clock=time.format(new Date(row.due_at))+' IST';
      const date=row.due_at.slice(0,10);
      const [next,route]=user.role==='packing'?packingNext(row):[];
      const detail=[row.number,date===today?clock:date+' · '+clock,pick(lang,statuses[row.status]||[row.status])];
      if(user.role!=='rider')detail.push(row.branch_name);
      if(user.role==='production'||kind==='branch') {
        const products=row.lines.map(line=>line.product+(user.role==='production'?' ('+pick(lang,line.ready?
          ['Ready','Ready','തയ്യാർ']:line.started?statuses.preparing:statuses.submitted)+')':''));
        detail.push(products.join(', '));
      }
      if(row.pending)detail.push(pick(lang,['Payment awaiting verification','Payment verify cheyyan baaki','പണമടവ് സ്ഥിരീകരിക്കാനുണ്ട്']));
      if(next)detail.push(next);
      text.push(detail.filter(Boolean).join(' · '));
      links.push(link('Open Order '+row.number,'order:'+row.id));
      if(route)links.push(link(next+' · '+row.number,route+row.id));
    }
    if(group[0].total>group.length)text.push(pick(lang,['Open the queue for more orders.','Baaki orders queue-il kaanam.','കൂടുതൽ ഓർഡറുകൾ ക്യൂവിൽ കാണാം.']));
  }
  const single=rows.length===1 && rows[0].total===1 ? rows[0]:null;
  return {text:text.join('\n'),links,recordSource:true,clearOrder:!single,
    ...(single&&{orderId:single.id,orderNumber:single.number})};
}

export async function stockAnswer(db,user,{branch,brand},lang) {
  const destination=link('Ready Stock','nav:stock');
  if(user.role==='rider')return {text:pick(lang,['Ready Stock is available to Production, Packing and Admin.',
    'Ready Stock Production, Packing, Admin workspaces-il aanu.','Ready Stock Production, Packing, Admin വർക്ക്‌സ്‌പേസുകളിലാണ്.']),links:[queueLinks.rider]};
  try {
    const {lots}=await (await listReadyStock(db,user)).json();
    const visible=lots.filter(lot=>(!branch||branch===lot.branch_id)&&(!brand||brand===lot.brand_id)&&lot.expires_on>=businessDate());
    const rows=visible.filter(lot=>lot.available>0);
    const heading=pick(lang,['Available Ready Stock','Available Ready Stock','ലഭ്യമായ Ready Stock']);
    return {recordSource:true,links:[destination],text:rows.length?[heading,...rows.slice(0,10).map(lot=>
      lot.branch+' · '+lot.batch_reference+' · '+lot.flavour+' · '+lot.weight+' · '+lot.available+' '+pick(lang,['available','available','ലഭ്യം'])+
      ' · '+lot.reserved+' '+pick(lang,['reserved','reserved','നീക്കിവെച്ചത്'])+' · '+lot.expires_on),
      ...(rows.length>10?[pick(lang,['Open Ready Stock for more batches.','Baaki batches Ready Stock-il kaanam.','കൂടുതൽ ബാച്ചുകൾ Ready Stock-ൽ കാണാം.'])]:[])].join('\n'):
      pick(lang,['No available unexpired batches in this view.','Ee view-il available batches illa.','ഈ കാഴ്ചയിൽ കാലാവധി കഴിയാത്ത ലഭ്യമായ ബാച്ചുകളില്ല.'])};
  } catch {
    return unavailableRecords(lang,destination,false);
  }
}

export async function controllerAnswer(env,user,question,lang,{id,number}) {
  const health=link('Control Centre','nav:home'),sync=link('Order Sync','nav:sync'),reports=link('Problem Reports','nav:bug-reports');
  try {
    if(/\b(?:payments?|revenue|balances?|receivables|cash|invoices?|finance)\b|പണം|ബാലൻസ്/.test(question))
      return {text:pick(lang,['Payment records are handled in Admin. I can check saved handoffs and website issues here.',
        'Payment records Admin-il aanu. Ivide handoff-um website issues-um check cheyyam.','പണമിടപാട് രേഖകൾ Admin-ലാണ്. ഇവിടെ കൈമാറ്റവും വെബ്സൈറ്റ് പ്രശ്നങ്ങളും പരിശോധിക്കാം.']),links:[sync]};
    if(/\b(?:problem|bug|ticket|issues?)\b|പ്രശ്നം/.test(question) && !/health|database|connectivity/.test(question)){
      const records=await (await listBugReports(env.DB,user)).json();
      const open=records.filter(row=>row.status!=='Resolved');
      return {recordSource:true,links:[reports],text:open.length?[pick(lang,['Open problem reports','Open problem reports','തുറന്ന പ്രശ്ന റിപ്പോർട്ടുകൾ']),
        ...open.slice(0,8).map(row=>row.id.slice(0,8).toUpperCase()+' · '+row.status)].join('\n'):
        pick(lang,['No open problem reports in your scope.','Ningalude scope-il open problem reports illa.','നിങ്ങളുടെ പരിധിയിൽ തുറന്ന പ്രശ്ന റിപ്പോർട്ടുകളില്ല.'])};
    }
    if((id||number||/\bsync\b|handoff|dispatch|order status|ഓർഡർ/.test(question)||queueIntent(question,'controller')) && !/health|database|connectivity/.test(question)){
      let records=await controllerOrders(env.DB,user,{id,number});
      if(!id && !number && queueIntent(question,'controller'))records=records.filter(row=>
        row.due_at.startsWith(businessDate()) && Boolean(statuses[row.status]));
      if(number&&records.length>1)return {recordSource:true,text:pick(lang,['Which branch’s order do you mean?',
        'Ethu branch-inte order aanu?','ഏത് ശാഖയിലെ ഓർഡറാണ് ഉദ്ദേശിച്ചത്?']),links:records.map(row=>link(row.number+' · '+row.branch,'ask-order:'+row.id))};
      if(!records.length)return {recordSource:true,clearOrder:true,text:pick(lang,['No matching order in your Control Centre view.',
        'Control Centre view-il matching order illa.','Control Centre കാഴ്ചയിൽ ഒത്ത ഓർഡർ ലഭ്യമല്ല.']),links:[sync]};
      return {recordSource:true,links:[sync,...records.slice(0,8).map(row=>link('Open Order '+row.number,'control-order:'+row.id))],
        text:[pick(lang,['Saved order handoffs','Save cheytha order handoffs','രേഖപ്പെടുത്തിയ ഓർഡർ കൈമാറ്റങ്ങൾ']),
          ...records.slice(0,8).map(row=>[row.number,row.branch,pick(lang,statuses[row.status]||[row.status]),row.last_event?.at&&(row.last_event.action.replaceAll('_',' ')+' · '+time.format(new Date(row.last_event.at))+' IST')].filter(Boolean).join(' · '))].join('\n'),
        ...(records.length===1&&{orderId:records[0].id,orderNumber:records[0].number})};
    }
    const info=await controllerHealth(env,user);
    return {recordSource:true,links:[health,sync,reports],text:[pick(lang,['Connected to ACCADIO database','ACCADIO database connect aayi','ACCADIO ഡാറ്റാബേസുമായി ബന്ധപ്പെട്ടു'])+
      ' · '+time.format(new Date(info.checkedAt))+' IST',
      pick(lang,['Delayed acknowledgments','Pending acknowledgments','വൈകിയ സ്ഥിരീകരണങ്ങൾ'])+' · '+info.waiting,
      pick(lang,['Notification failures reported','Reported notification failures','റിപ്പോർട്ട് ചെയ്ത അറിയിപ്പ് പിഴവുകൾ'])+' · '+info.notificationFailures,
      pick(lang,['Order update delivery','Order update delivery','ഓർഡർ അപ്ഡേറ്റ് കൈമാറ്റം'])+' · '+info.syncDelivery,
      'Ezzu · '+info.assistant].join('\n')};
  } catch {
    return unavailableRecords(lang,health,false);
  }
}
