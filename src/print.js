import qrcode from 'qrcode-generator';

const safe = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const money = amount => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount / 100);

function handoverCode(origin, id) {
  const url = new URL('/', origin);
  url.searchParams.set('handover', id);
  const code = qrcode(0, 'M');
  code.addData(url.href);
  code.make();
  return code.createSvgTag({ cellSize: 2, margin: 8, scalable: true, title: 'Staff handover QR code' });
}

export function printOrder(order, kind, format, origin, guard = false) {
  const invoice = kind === 'invoice';
  const state = order.state;
  const number = invoice ? order.invoice_number : order.packing_number;
  const type = invoice ? 'Customer Invoice' : 'Internal Packing Slip';
  const lines = state.lines.map(line => `<tr><td>${safe(line.flavour)} · ${safe(line.weight)}
    ${invoice ? '' : '<small>' + [line.shape, line.design, line.inscription, line.accessories, line.packaging].filter(Boolean).map(safe).join(' · ') + '</small>'}
    </td><td>${line.quantity}</td>${invoice?'<td>'+money(line.price)+'</td>':''}<td>${invoice ? money(line.price * line.quantity) : safe(line.batch)}</td></tr>`).join('');
  const dates = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
  return `<!doctype html><html lang="en"${guard ? ' class="privacy-shielded"' : ''}><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${safe(type)} ${safe(number)}</title><link rel="stylesheet" href="/app.css">${guard ? '<script type="module" src="/print-guard.js"></script>' : ''}</head>
    <body class="print-page ${format === 'thermal' ? 'thermal' : ''}">${guard ? '<div id="privacy-shield" role="status">Checking document access…</div>' : ''}<main class="print-sheet" ${guard ? 'inert' : ''}>
     ${invoice?'<img class="wordmark" src="'+(order.issuer?.logoId?'/api/business-logo/'+encodeURIComponent(order.issuer.logoId):'/accadio.png')+'" alt="Business logo">':''}<h1>${safe(type)}</h1><p>${safe(order.brand_name)} · ${safe(order.booking_name)}</p>
    ${invoice && order.issuer ? [order.issuer.name,order.issuer.address,order.issuer.contact].filter(Boolean).map(value=>'<p>'+safe(value)+'</p>').join('') : ''}
    <dl><dt>Document</dt><dd>${safe(number)}</dd><dt>Order</dt><dd>${safe(order.number)}</dd><dt>Due</dt><dd>${dates.format(new Date(order.due_at))} IST</dd>
    <dt>${invoice ? 'Billed to' : 'Recipient'}</dt><dd>${safe(invoice ? state.customer : state.recipient)}</dd>
    ${invoice ? '' : '<dt>Revision</dt><dd>' + order.revision + '</dd><dt>Delivery instructions</dt><dd>' + safe(state.instructions || '—') + '</dd>'}
    </dl><table><thead><tr><th>Item</th><th>Qty</th>${invoice?'<th>Unit price</th>':''}<th>${invoice ? 'Amount' : 'Batch'}</th></tr></thead><tbody>${lines}</tbody></table>
    ${invoice ? `<dl><dt>Delivery</dt><dd>${money(state.deliveryCharge)}</dd><dt>Discount</dt><dd>${money(state.discount)}</dd>
     <dt>Total</dt><dd>${money(order.money.total)}</dd><dt>Verified payments</dt><dd>${money(order.money.verified)}</dd><dt>Balance due</dt><dd>${money(order.money.due)}</dd></dl>
     ${order.issuer?.paymentDetails ? '<p>Payment details · '+safe(order.issuer.paymentDetails)+'</p>' : ''}` :
    `<dl><dt>Booked by</dt><dd>${safe(order.creator_name)}</dd><dt>Prepared by</dt><dd>${safe(state.lines.map(line => line.makerName).filter(Boolean).join(', '))}</dd>
    <dt>Packed by</dt><dd>${safe(state.check.packer)}</dd><dt>Verified by</dt><dd>${safe(state.check.verifier)}</dd>
    <dt>Assigned rider</dt><dd>${safe(order.rider_name || '—')}</dd><dt>Custody accepted by</dt><dd>${safe(state.dispatch?.pickedUpBy || '—')}</dd></dl>`}
    ${invoice || order.id==='test-page' ? '' : `<div class="handover-code">${handoverCode(origin, order.id)}<div><strong>Staff handover</strong><p>Scan to open the order. Sign in and confirm custody in the app.</p></div></div>`}
    <p class="print-help">Use your browser’s Print or Save as PDF command.</p>${guard?'<button class="btn secondary print-help" id="test-print">Print this document</button>':''}</main></body></html>`;
}
