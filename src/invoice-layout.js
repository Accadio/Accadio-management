// The browser and PDF renderers share invoice content, column widths and colour stops.
export const invoiceColors = {
  forest:'#0d3a2b', emerald:'#16714b', leaf:'#387b42', ink:'#172d24',
  muted:'#435c51', line:'#d1e2d7', pale:'#edf6ef', white:'#ffffff'
};
export const invoiceColumns=[.55,.09,.18,.18];
export const invoiceLabels=['Item','Qty','Unit price','Amount'];

export const htmlText=value=>String(value??'').replace(/[&<>"']/g,c=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
})[c]);

export function premiumInvoiceMarkup(doc) {
  const {header,customer,items,totals,balance,status,footer}=doc.invoice;
  const safe=htmlText;
  const logo=doc.logoId?'/api/business-logo/'+encodeURIComponent(doc.logoId):'/invoice-logo.png';
  const rows=pairs=>pairs.map(([label,value])=>'<div><dt>'+safe(label)+'</dt><dd>'+safe(value)+'</dd></div>').join('');
  const image=(doc.logoId||doc.defaultLogo)?'<img class="invoice-mark'+(doc.logoId?' custom':'')+'" src="'+safe(logo)+'" alt="ACCADIO">':'';
  return `<article class="invoice-paper">
    <header class="invoice-banner">
      <div>${image}<p class="invoice-issuer">${safe(doc.issuerName)}</p></div>
      <div><h1>${safe(doc.title)}</h1><p class="invoice-number">${safe(doc.heading)}</p>
        <span class="print-copy"${doc.reprint?'':' hidden'}>Reprint</span></div>
    </header>
    <div class="invoice-overview">
      <section><h2>Customer</h2><p class="invoice-customer">${safe(customer.name)}</p>
        ${customer.lines.map(([label,value])=>'<p><strong>'+safe(label)+'</strong> '+safe(value)+'</p>').join('')}
      </section>
      <section class="invoice-meta"><h2>Order details</h2><dl>${rows(header)}</dl></section>
    </div>
    <section class="invoice-items"><h2>Items</h2>
      <table><thead><tr>${invoiceLabels.map(label=>'<th scope="col">'+label+'</th>').join('')}</tr></thead>
        <tbody>${items.map(item=>`<tr><td><strong>${safe(item.name)}</strong>
          ${item.details.map(([label,value])=>'<p'+(label==='Cake message'?' class="invoice-message"':'')+'>'+
            (label?'<span>'+safe(label)+'</span> ':'')+safe(value)+'</p>').join('')}</td>
          <td data-label="Qty">${safe(item.quantity)}</td><td data-label="Unit price">${safe(item.price)}</td>
          <td data-label="Amount">${safe(item.amount)}</td></tr>`).join('')}</tbody>
      </table>
    </section>
    <section class="invoice-totals"><h2>Payment summary</h2><dl>${rows(totals)}</dl>
      <div class="invoice-balance"><div><span>Balance due</span><strong>${safe(balance)}</strong></div>
      <span class="invoice-payment-status">${safe(status)}</span></div>
    </section>
    ${footer.length?'<footer class="invoice-footer">'+footer.map(safe).join('<br>')+'</footer>':''}
  </article>`;
}
