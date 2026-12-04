import { htmlText as safe, premiumInvoiceMarkup } from './invoice-layout.js';
import qrcode from 'qrcode-generator';
import { detail } from './orders.js';
import { invoice } from './invoices.js';
import { ensure,query } from './shared.js';
import { shopName } from './shops.js';

const names={invoice:'Customer Invoice',production:'Production Slip',packing:'Packing Slip',delivery:'Delivery Slip'};
const stamp=value=>value&&new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(value))+' IST';
const rupees=value=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2}).format(value/100);
const value=(label,actual)=>actual?label+' · '+actual:'';
const entry=(title,lines=[])=>({title,lines:lines.filter(Boolean)});
const copyAction=kind=>'document_'+kind;
const workChanges=new Set(['revise','edit_booking','correct_preparation']);
const readyStatuses=new Set(['ready','verified','assigned','picked_up','out','arrived','delivered','completed','failed','return_pending','returned']);
const moneyStatus=m=>m.due<=0?'Paid':m.verified>0?'Part Paid':'Balance Due';

const fields=(pairs)=>pairs.filter(([,v])=>Boolean(v));
function invoiceDetails(order,payment,issuer,revision,cancelled) {
  const state=order.state;
  const m=payment||{total:0,verified:0,due:0};
  return {
    header:fields([['Order reference',order.number],['Issued',stamp(order.issued_at)],['Due',stamp(order.due_at)],
      ['Revision',String(revision||order.revision||1)],['Record status',cancelled?'Cancelled':'']]),
    customer:{name:state.customer,lines:fields([['Recipient',state.recipient!==state.customer?state.recipient:''],
      ['Phone',state.contact],['Address',state.address],['Landmark',state.landmark]])},
    items:state.lines.map(line=>({name:line.product||line.flavour,quantity:line.quantity,price:rupees(line.price),amount:rupees(line.price*line.quantity),
      details:fields([['',[line.product&&line.flavour!==line.product?line.flavour:'',line.weight,line.shape].filter(Boolean).join(' · ')],
        ['Cake message',line.inscription],['Design',line.design],['Add-ons',line.accessories]])})),
    totals:fields([['Delivery charge',state.deliveryCharge?rupees(state.deliveryCharge):''],
      ['Discount',state.discount?rupees(state.discount):''],['Total',rupees(m.total)],['Verified payments',rupees(m.verified)],
      ['Recorded, awaiting verification',m.pending?rupees(m.pending):'']]),
    balance:rupees(m.due),status:moneyStatus(m),footer:[issuer?.address,issuer?.contact,issuer?.paymentDetails].filter(Boolean)
  };
}
function items(order,kind) {
  return order.state.lines.map(line=>{
    const {product,flavour,weight,shape,quantity,unit,price,inscription,design,accessories,packaging,batch,section}=line;
    const unitLabel=quantity===1?({cakes:'cake',pieces:'piece',packs:'pack',trays:'tray'})[unit]||unit:unit;
    const title=(product||flavour||'Item')+' × '+quantity+(unitLabel?' '+unitLabel:'');
    return entry(title,[
      [product&&flavour!==product?flavour:'',weight,shape].filter(Boolean).join(' · '),
      kind==='invoice'?rupees(price)+' each · '+rupees(price*quantity):'',
      kind==='production'?value('Production',section==='bake'?'Bake Production':section==='cake'?'Cake Production':line.assigneeName):'',
      kind!=='invoice'&&line.ready?'Prepared':'',
      kind==='production'?value('Prepared by',line.makerName):'',
      kind==='production'?value('Batch',batch):'',kind==='production'?value('Preparation notes',line.ingredients):'',
      kind==='production'&&line.preparedQuantity!==undefined?'Prepared quantity · '+line.preparedQuantity:'',
      value('Cake message',inscription),value('Design',design),value('Add-ons',accessories),kind!=='invoice'?value('Handling',packaging):'',
      kind==='packing'?value('Batch',batch):'',
      kind==='packing'&&order.state.type==='branch'?'Requested '+quantity+' · Packed '+(line.checkedQuantity||0)+
        ' · Dispatched '+(line.transfer?.sent||0)+(line.transfer?.short?' · Shortage '+line.transfer.short:''):'',
      kind==='packing'?'Prepared quantity · '+(line.preparedQuantity??(line.ready?line.quantity:0)):'',
      kind==='packing'?(order.reservations||[]).filter(r=>r.line_id===line.id).map(r=>
        'Ready Stock · '+r.quantity+' reserved · '+r.batch_reference+' · expires '+r.expires_on).join('\n'):''

    ]);
  });
}
export function documentModel(order,kind,{payment,revision,changes=[],reprint=false,issuer,designReference=false,sample=false,cancelled=false}={}) {
  const s=order.state, internal=s.type==='branch';
  const id=order.id;
  const issuerName=kind==='invoice'?shopName(order.branch_id,issuer?.name||order.booking_name||order.brand_name||'Accadio The Bake Cafe'):order.branch_name||order.brand_name;
  const heading=kind==='invoice'?order.invoice_number:order.number;
  const blocks=[entry(heading,[
    kind==='invoice'?value('Order',order.number):kind==='packing'?value('Packing slip',order.packing_number):'',value('Due',stamp(order.due_at)),kind==='invoice'?value('Issued',stamp(order.issued_at)):'',
    'Revision '+(revision||order.revision||1),kind==='production'&&s.needsAck?'Revision acknowledgment required':'',cancelled?'Cancelled':'',value('Booked',stamp(order.created_at)),
    kind!=='invoice'&&!internal?value('Originating shop',order.booking_name):'',
    kind!=='invoice'&&(s.designOrder||s.bulkOrder)?'Priority · '+[s.designOrder?'Design order':'',s.bulkOrder?'Bulk order':''].filter(Boolean).join(' / '):'',
    kind==='production'&&order.status?value('Preparation status',({submitted:'Sent to Production',preparing:'Preparing',ready:'Ready to Pack'})[order.status]||order.status.replaceAll('_',' ')):''
  ])];
  if(kind==='invoice' && issuer)blocks.push(entry('',[issuer.address,issuer.contact]));
  if(internal)blocks.push(entry('Shop Dispatch',[value('Sending shop',order.branch_name),value('Destination shop',order.booking_name)]));
  else if(kind==='invoice'||kind==='delivery')blocks.push(entry(kind==='invoice'?'Customer':'Handoff',[
    s.customer,value('Recipient',s.recipient!==s.customer?s.recipient:''),value('Contact',s.contact),value('Delivery address',s.address),
    value('Landmark',s.landmark),kind==='delivery'?value('Handling instructions',s.instructions):''
  ]));
  if(kind==='production'&&internal&&s.instructions)blocks.push(entry('Preparation instructions',[s.instructions]));
  if(kind==='production' && changes.length)blocks.push(entry('Revision changes',changes));
  if(designReference && kind==='production')blocks.push(entry('Design reference',[ 'Reference image attached. Open this order in ACCADIO to view it.' ]));
  if(kind==='delivery')blocks.push(entry('Items for handover',[
    'Item count · '+s.lines.reduce((sum,line)=>sum+line.quantity,0),
    ...s.lines.map(line=>[line.quantity+' × '+(line.product||line.flavour),line.packaging].filter(Boolean).join(' · '))
  ]));
  else blocks.push(...items(order,kind));
  if(kind==='invoice'&&payment)blocks.push(entry(moneyStatus(payment),[
    s.deliveryCharge?value('Delivery charge',rupees(s.deliveryCharge)):'',
    s.discount?value('Discount',rupees(s.discount)):'',
    'Total · '+rupees(payment.total),'Verified payments · '+rupees(payment.verified),
    payment.pending?'Payment recorded, awaiting verification · '+rupees(payment.pending):'',
    'Balance due · '+rupees(payment.due),issuer?.paymentDetails
  ]));
  if(kind==='packing'){
    const packed=s.check||{}, ready=s.shopDispatch?s.lines.filter(l=>l.checkedQuantity):[];
    blocks.push(entry('Packing checklist',[
      (packed.checklist?.items?'[x] ':'[ ] ')+'Item count and inscription verified',
      (packed.checklist?.materials?'[x] ':'[ ] ')+'Packaging and accessories checked',
      (packed.checklist?.handover?'[x] ':'[ ] ')+'Ready for handover',
      value('Packed by',packed.packer),value('Packed',stamp(packed.packedAt)),
      value('Verified by',packed.verifier),value('Verified',stamp(packed.at)),
      order.status==='hold'?'On hold · Review the order before packing.':'',
      ...ready.map(l=>l.product+' · '+l.checkedQuantity+' checked'),
      'Packing check: __________________','Handoff: _______________________'
    ]));
  }
  if(kind==='delivery'){
    blocks.push(entry('Pickup and customer handover',[
      value('Assigned rider',order.rider_name),value('Dispatch',stamp(s.dispatch?.assignedAt)),
      value('Picked up',stamp(s.dispatch?.pickedUpAt)),value('Delivery result',s.delivery?.receiver&&'Delivered to '+s.delivery.receiver),
      value('Delivery exception',s.deliveryFailure?.reason),
      '□ Delivery Slip matched to items','□ Address and amount checked','□ Customer handover complete',
      'Rider / time: ____________________','Recipient / result: __________________'
    ]));
    if(!internal&&payment)blocks.push(entry('Collection',[
      'Verified advance · '+rupees(payment.advance||0),'Still to collect · '+rupees(Math.max(0,payment.due||0)),
      value('Collection method',s.dispatch?.collectionMethod==='upi'?'Company UPI':s.dispatch?.collectionMethod==='cash'?'Cash':''),
      'Payment recorded: __________________'
    ]));
  }
  return {id,kind,title:names[kind],heading,issuerName,logoId:issuer?.logoId,defaultLogo:!order.branch_id||order.branch_id==='central',reprint,blocks:blocks.filter(b=>b.title||b.lines.length),sample,
    ...(kind==='invoice'&&{invoice:invoiceDetails(order,payment,issuer,revision,cancelled)})};
}

export function invoiceDocument(data,reprint=false) {
  const order={...data.currentDocument,booking_name:data.document.booking_name,issued_at:data.issuedAt};
  return {...documentModel(order,'invoice',{payment:data.current,revision:data.revision,issuer:order.issuer,
    reprint,cancelled:data.cancelled}),revision:data.revision};
}

export async function getDocument(db,user,id,kind,revision) {
  ensure(Object.hasOwn(names,kind),'Document not found.',404);
  const previous=await query(db,`SELECT 1 FROM audit_events WHERE order_id=? AND action=? AND (?<>'production' OR actor_id=?) LIMIT 1`,
    id,copyAction(kind),kind,user.id).first();
  if(kind==='invoice'){
    const data=await invoice(db,user,id,revision);
    return invoiceDocument(data,Boolean(previous));
  }
  ensure(kind==='production'?['admin','packing','production'].includes(user.role):
    kind==='delivery'?['admin','packing','rider'].includes(user.role):['admin','packing'].includes(user.role),
    'Document access is required.',403);
  const order=await detail(db,user,id);
  ensure(kind==='production'?!['draft','cancelled'].includes(order.status):kind==='delivery'?
    order.state.type==='delivery'&&Boolean(order.rider_id)&&Boolean(order.state.dispatch?.assignedAt):
    (readyStatuses.has(order.status)||order.status==='hold'||(order.state.shopDispatch&&order.state.lines.some(l=>l.preparedQuantity>0))),
    kind==='production'?'Submit to Production first.':kind==='delivery'?'Verify packing and assign a rider first.':'Mark items Ready to Pack first.',409);
  const changes=[...new Set([order.state.scheduleChange,...order.state.lines.map(l=>l.workChange),
    ...order.events.filter(event=>workChanges.has(event.action))].filter(change=>change?.revision===order.revision)
    .map(change=>change.note))];
  const payment=kind==='delivery' && order.state.type!=='branch' && {
    ...order.money,advance:order.money.advance??order.payments.filter(p=>p.kind==='receipt'&&p.is_advance&&p.verified_at)
      .reduce((n,p)=>n+p.amount,0)
  };
  return {...documentModel(order,kind,{revision:order.revision,changes,designReference:order.evidence.some(i=>i.kind==='design'),
    reprint:Boolean(previous),payment}),revision:order.revision};
}

export async function recordCopy(db,user,doc,format,medium) {
  const row=await query(db,`INSERT INTO audit_events
    SELECT ?,?,?,?,?,?,CASE WHEN EXISTS(SELECT 1 FROM audit_events WHERE order_id=? AND action=?
      AND (?<>'production' OR actor_id=?)) THEN ? ELSE ? END,? RETURNING note`,
    crypto.randomUUID(),doc.id,user.id,user.name,copyAction(doc.kind),doc.revision,doc.id,copyAction(doc.kind),doc.kind,user.id,
    'Reprint · '+medium+' · '+format,'First copy · '+medium+' · '+format,new Date().toISOString()).first();
  return row.note.startsWith('Reprint');
}

export function documentHtml(doc,dimensions,nonce,origin,test=false) {
  const paper=dimensions.paper,margin=dimensions.margin,usable=dimensions.usable;
  const premium=dimensions.a4&&doc.kind==='invoice';
  let qr='';
  if(doc.kind==='delivery'&&!test){
    const code=qrcode(0,'M');
    code.addData(origin+'/?handover='+encodeURIComponent(doc.id));code.make();
    qr='<section class="doc-item">Staff handover QR code'+code.createSvgTag({cellSize:2,margin:4,scalable:true,title:'Staff handover QR code'})+'</section>';
  }
  const logo=doc.logoId?'/api/business-logo/'+encodeURIComponent(doc.logoId):'/invoice-logo-mono.png';
  return `<!doctype html><html lang="en" class="privacy-shielded"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(doc.title)} · ${safe(doc.heading)}</title>
    ${premium?'<link rel="stylesheet" href="/invoice.css">':''}<script type="module" src="/print-guard.js"></script><style nonce="${nonce}">
    @font-face{font-family:PrintML;src:url('/print-ml.ttf')}
    @page{size:${paper}mm ${dimensions.height||297}mm;margin:${margin}mm}
    :root,body.print-page{margin:0;background:#fff;color:#000;color-scheme:light;font:14px/1.4 Arial,PrintML,sans-serif}
    #privacy-shield{display:none}.privacy-shielded #privacy-shield{display:block;text-align:center;padding:18px}
    .privacy-shielded .doc-page{visibility:hidden}.privacy-shielded .doc-tools{visibility:hidden}
    .doc-tools .btn{display:inline-block;background:#fff;color:#000;border:1px solid #555;border-radius:4px;
      font:inherit;text-decoration:none;margin:0 3px;padding:5px 10px;cursor:pointer}
    .doc-page{background:#fff;color:#000;font:9.5pt/1.34 Arial,PrintML,sans-serif;box-sizing:border-box;width:${usable}mm;max-width:100%;margin:12px auto;padding:0;overflow-wrap:anywhere}
    .print-sheet h1.doc-title{font:700 12pt/1.15 Arial,PrintML,sans-serif;margin:0 0 4px}.doc-item{border-top:1px solid #222;padding:5px 0;break-inside:avoid}
    .doc-item h2{font-size:10.5pt;margin:0 0 2px}.doc-item:first-of-type h2{font-size:14pt}.doc-item p{margin:1px 0;white-space:pre-wrap}
    .doc-page[data-kind="production"] .doc-item:first-of-type{border:1px solid #111;padding:5px 6px;margin-bottom:4px}
    .doc-page[data-kind="production"] .doc-item:first-of-type p:has(strong),.doc-page[data-kind="delivery"] .doc-item:nth-of-type(2) h2{font-size:12pt}
    .doc-page[data-kind="packing"] .doc-item:last-of-type p{padding-block:2px}
    .doc-item .cake-message{font-weight:700;font-size:10.5pt}.doc-logo{display:block;max-width:27mm;max-height:13mm;object-fit:contain;filter:grayscale(1);margin:0 0 4px}
    .doc-logo-default{filter:brightness(0)}.doc-item svg{width:26mm;display:block}.doc-tools{text-align:center;padding:9px}
    @media print{.doc-tools,#privacy-shield{display:none!important}.doc-page{margin:0;max-width:none}.doc-page[inert]{display:none}}
    </style></head><body class="print-page">
    <div id="privacy-shield" role="status">Checking document access…</div>
    <div class="doc-tools"><button id="test-print" type="button" class="btn primary" ${test?'':'data-log-copy="'+safe(doc.version)+'"'}>${test?'Test Print':dimensions.a4?'Print A4':'Print Thermal'}</button>
    ${test?'':'<a class="btn secondary" href="'+safe(doc.download)+'" download>Download PDF</a>'}<p id="print-error" role="status"></p></div>
    <main class="print-sheet doc-page" data-kind="${doc.kind}" inert>
    ${premium?premiumInvoiceMarkup(doc):`
    ${doc.kind==='invoice'&&(doc.logoId||doc.defaultLogo)?'<img class="doc-logo'+(doc.logoId?'':' doc-logo-default')+'" src="'+safe(logo)+'" alt="ACCADIO">':''}
    <h1 class="doc-title">${safe(doc.title)}</h1><strong>${safe(doc.issuerName)}</strong>
    <p class="print-copy"${doc.reprint?'':' hidden'}>Reprint</p>
    ${doc.blocks.map(block=>'<section class="doc-item">'+(block.title?'<h2>'+safe(block.title)+'</h2>':'')+
      block.lines.map(line=>'<p'+(line.startsWith('Cake message')?' class="cake-message"':'')+'>'+(line.startsWith('Due ·')?'<strong>'+safe(line)+'</strong>':safe(line))+'</p>').join('')+'</section>').join('')}
    ${qr}`}</main></body></html>`;
}
