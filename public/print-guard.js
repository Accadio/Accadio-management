const shield = document.querySelector('#privacy-shield');
const sheet = document.querySelector('.print-sheet');
let checking = false;
let scrubbed = false;
let epoch = 0;

function cover() {
  epoch++;
  document.documentElement.classList.add('privacy-shielded');
  sheet.inert = true;
}
async function check() {
  if (checking) return;
  checking = true;
  const at = epoch;
  try {
    const response = await fetch(location.href,{ method:'HEAD',cache:'no-store',signal:AbortSignal.timeout(5000) });
    if (at !== epoch) return;
    if (response.ok) {
      if (scrubbed) return location.reload();
      if (!document.hidden) {
        document.documentElement.classList.remove('privacy-shielded');
        sheet.inert = false;
      }
    } else if (response.status < 500) {
      cover();
      sheet.replaceChildren();
      scrubbed = true;
      const link = document.createElement('a');
      link.href = '/';
      link.className = 'btn light';
      link.textContent = 'Open ACCADIO';
      const text = document.createElement('p');
      text.textContent = response.status === 423 ? 'Unlock Admin to view this document.' : 'Sign in with access to view this document.';
      shield.replaceChildren(text,link);
    }
  } catch { /* Covered documents wait for an authenticated response. */ }
  finally {
    checking = false;
    if (at !== epoch && !document.hidden && !scrubbed) void check();
  }
}
window.addEventListener('storage', event => {
  if (event.key === 'accadio-tv-change') { cover(); void check(); }
});
window.addEventListener('pagehide',cover);
window.addEventListener('pageshow',() => { cover(); void check(); });
document.addEventListener('visibilitychange',() => { cover(); if (!document.hidden) void check(); });
setInterval(check,5000);
void check();

const printButton=document.querySelector('#test-print');
printButton?.addEventListener('click',async()=>{
  if(sheet.inert || scrubbed || printButton.disabled)return;
  printButton.disabled=true;
  const message=document.querySelector('#print-error');
  if(message)message.textContent='';
  try {
    if(printButton.dataset.logCopy){
      const response=await fetch(location.href,{method:'POST',headers:{'X-Document-Version':printButton.dataset.logCopy}});
      if(response.status===409){location.reload();return;}
      if(!response.ok)throw new Error('Could not confirm print access. Try again.');
      const {reprint}=await response.json();
      sheet.querySelector('.print-copy').hidden=!reprint;
    }
    await document.fonts.ready;
    const page=[...document.querySelector('style[nonce]').sheet.cssRules].find(rule=>rule instanceof CSSPageRule);
    const rule=page.style.getPropertyValue('size').split(/\s+/);
    if(rule[0]!=='210mm'){
      const margin=parseFloat(page.style.margin)||0;
      const height=Math.ceil(sheet.getBoundingClientRect().height*25.4/96+2*margin+2);
      page.style.setProperty('size',rule[0]+' '+height+'mm');
    }
    if(!sheet.inert)window.print();
  } catch(error) {
    if(message)message.textContent=error.message;
  } finally {printButton.disabled=false;}
});
