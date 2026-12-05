export function metricsFor(role){
  return {
    admin:[['Orders',o=>!o.state.shopDispatch],['Verified collections',o=>o.money.verified,true],['Outstanding balances',o=>o.money.due,true],['Completed deliveries',o=>o.state.type==='delivery'&&['delivered','completed'].includes(o.status)]],
    production:[['Orders accepted',o=>Boolean(o.state.acceptedBy)],['Cakes prepared',o=>o.state.shopDispatch?0:o.state.lines.reduce((n,l)=>n+(l.ready?l.quantity:0),0)],['Pending work',o=>['submitted','preparing'].includes(o.status)],['Recorded wastage',o=>o.state.lines.reduce((n,l)=>n+Number(l.wastage||0),0)]],
    packing:[['Ready to Pack',o=>o.status==='ready'],['Packed',o=>Boolean(o.state.check?.packedAt)],['Dispatched',o=>Boolean(o.state.dispatch?.pickedUpAt || o.state.lines.some(l=>l.transfer?.sent))],['Pending handovers',o=>['verified','assigned'].includes(o.status)]],
    rider:[['Own assigned',()=>1],['Delivered',o=>['delivered','completed'].includes(o.status)],['Returned',o=>o.status==='returned'],['Cash awaiting handover',o=>o.money.cashHeld,true]]
  }[role];
}
export function matchesOrderSearch(order,q) {
  if (!q) return true;
  const state = order.state;
  const searchable = [order.number,order.invoice_number,state.customer,state.recipient,state.contact,order.rider_name,
    ...state.lines.map(line=>line.flavour)].join(' ').toLowerCase();
  const phone = q.replace(/\D/g,'');
  return searchable.includes(q.toLowerCase()) ||
    (/^[+()\d .-]+$/.test(q) && phone.length>=4 && (state.contact ?? '').replace(/\D/g,'').includes(phone));
}

export function matchesAnalytics(order,{brand,branch,counter,status,q}){
  return (!brand || order.brand_id===brand) && (!branch || order.branch_id===branch)
    && (!counter || order.booking_branch===counter) && (!status || order.status===status) && matchesOrderSearch(order,q);
}
