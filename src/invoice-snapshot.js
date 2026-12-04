import { query } from './shared.js';

export function invoiceSnapshot(state,due,reason) {
  const { type,customer,recipient,contact,address,landmark,instructions,discount,deliveryCharge }=state;
  return JSON.stringify({due,reason,state:{type,customer,recipient,contact,address,landmark,instructions,discount,deliveryCharge,
    lines:state.lines.map(({product,flavour,weight,shape,quantity,price,inscription,design,accessories,packaging,unit})=>
      ({product,flavour,weight,shape,quantity,price,inscription,design,accessories,packaging,unit}))}});
}

export function saveInvoiceSnapshot(db,order,user,at,reason,guard) {
  return query(db,`INSERT INTO audit_events SELECT ?,?,?,?,?,?,json_set(?,'$.issuer',json(coalesce(
      (SELECT json_extract(note,'$.issuer') FROM audit_events WHERE order_id=o.id AND action='invoice_version' ORDER BY at,rowid LIMIT 1),
      CASE WHEN NOT EXISTS(SELECT 1 FROM audit_events WHERE order_id=o.id AND action='invoice_version') AND o.revision>1
        THEN (SELECT json_extract(document,'$.issuer') FROM issued_invoices WHERE order_id=o.id) END,
      json_object('name',b.name,'address',coalesce(nullif(b.address,''),CASE WHEN b.id='central' THEN p.address END),
        'contact',coalesce(nullif(b.contact,''),CASE WHEN b.id='central' THEN p.contact END),'paymentDetails',p.payment_details,
        'logoId',coalesce((SELECT target FROM control_audit WHERE demo=a.demo AND action='Invoice logo · '||o.booking_branch
          ORDER BY at DESC,rowid DESC LIMIT 1),CASE WHEN b.id='central' THEN p.logo_id END))))),?
    FROM orders o JOIN branches b ON b.id=o.booking_branch JOIN staff a ON a.id=o.created_by
    LEFT JOIN business_settings p ON p.demo=a.demo WHERE o.id=? AND EXISTS
    (SELECT 1 FROM audit_events WHERE id=? AND order_id=o.id)`,crypto.randomUUID(),order.id,user.id,user.name,
  'invoice_version',order.revision,invoiceSnapshot(order.state,order.due_at,reason),at,order.id,guard);
}
