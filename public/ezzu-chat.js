const suggestions = {
  admin: ['Where is order #1042 stuck?', 'Change closing time to 11:30 PM', 'How do I review settlements?'],
  packing: ['Why hasn’t this order reached the rider?', 'How do I reserve Ready Stock?', 'How do I enter a new order?'],
  production: ['Cake message maariyo?', 'How do I record preparation?', 'What should I do next?'],
  rider: ['Ente next delivery ethanu?', 'Cash engane record cheyyum?', 'How do I change my password?']
};

const replyStatus = {
  gemini:'Google Gemini', grounded:'Google Search · Sources below', official:'Approved ACCADIO public sources',
  'built-in':'Built-in ACCADIO help'
};
const providerDiagnostics = {
  'key-missing':'Gemini key not loaded',
  'model-invalid':'Invalid Gemini model name',
  'http-400':'Gemini rejected the request (HTTP 400)',
  'http-401':'Gemini rejected the credentials (HTTP 401)',
  'http-403':'Gemini access denied (HTTP 403)',
  'http-404':'Gemini model unavailable (HTTP 404)',
  'http-429':'Gemini quota or rate limit (HTTP 429)',
  'invalid-response':'Unreadable Gemini response',
  'output-limit':'Gemini hit its output limit',
  'empty-reply':'Gemini returned no usable text',
  timeout:'Gemini request timed out',
  network:'The ACCADIO server could not reach Gemini',
  'search-disabled':'Google Search is disabled',
  unverified:'Google Search returned no verifiable sources',
  busy:'Ezzu is busy. Try again in a minute.'
};
export function ezzuReplyStatus(result) {
  if(result.mode!=='unavailable') return replyStatus[result.mode] || 'ACCADIO workspace answer';
  const code=result.providerDiagnostic || result.providerStatus;
  return providerDiagnostics[code] || (/^http-\d{3}$/.test(code)?'Gemini request failed (HTTP '+code.slice(5)+')':'Gemini unavailable');
}

export function createEzzuChat({api, context, act, accountChanged}) {
  const widget = document.querySelector('#ezzu-widget');
  const launcher = widget.querySelector('#ezzu-launcher');
  const panel = widget.querySelector('#ezzu-chat');
  const form = panel.querySelector('form');
  const input = form.elements.question;
  const branch = form.elements.branch;
  const starters = panel.querySelector('.ezzu-starters');
  const messages = panel.querySelector('.ezzu-messages');
  const status = panel.querySelector('#ezzu-status');
  const send = form.querySelector('[type=submit]');
  const expand = panel.querySelector('[data-ezzu-command=expand]');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let controller, threadOrder, messagesByOrder = [], lastBranch, pendingAnswer, contextKey, generalHistory = [], connection = 'Live';

  function mount(parent, available) {
    const isFloating = () => widget.showPopover && widget.matches(':popover-open');
    if (isFloating() && (widget.parentNode !== parent || !available)) widget.hidePopover();
    if (widget.parentNode !== parent) parent.append(widget);
    widget.hidden = !available;
    if (available && !isFloating()) widget.showPopover?.();
  }

  function show(open, restoreFocus = true) {
    if (widget.hidden) return;
    widget.dataset.open = open;
    panel.inert = !open;
    launcher.setAttribute('aria-expanded', String(open));
    if (open) {
      updateContext();
      scrollMessages();
      if (!matchMedia('(pointer: coarse)').matches) input.focus({preventScroll:true});
      else panel.querySelector('[data-ezzu-command="minimise"]').focus({preventScroll:true});
    } else if (restoreFocus) launcher.focus({preventScroll:true});
  }

  function updateContext() {
    const {role, order, screen, scopes, selectedBranch,test} = context();
    const key = JSON.stringify([role,order?.id,screen,selectedBranch,scopes?.map(scope=>[scope.branch_id,scope.branch])]);
    if (key === contextKey) return;
    contextKey = key;
    panel.querySelector('.ezzu-context').textContent = order?.number || screen || '';
    const prompts = [...(suggestions[role] || []), 'How do I use this page?', 'Report a Problem'];
    if (order) {
      if(role==='admin') prompts.shift();
      prompts.unshift('Where is this order?');
    }
    if(test) prompts.push(role==='rider'?'Practice rider handover':role==='production'?'Practice first order':'Practice stock reservation');
    starters.replaceChildren(...prompts.map(question => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'btn secondary';
      chip.textContent = question;
      chip.onclick = () => question.includes('#1042') ?
        (input.value = question, input.focus(), input.setSelectionRange(question.indexOf('#')+1, question.indexOf('#')+5)) :
        void ask(question);
      return chip;
    }));
    branch.closest('label').hidden = role !== 'admin';
    const branches = new Map(scopes?.map(scope => [scope.branch_id, scope.branch]) || []);
    branch.replaceChildren(new Option('Choose a branch', ''), ...Array.from(branches, ([id, name]) => new Option(name, id)));
    branch.value = lastBranch && branches.has(lastBranch) ? lastBranch :
      order?.branch_id || selectedBranch || (branches.size === 1 ? branches.keys().next().value : '');
  }

  function scrollMessages(animate = false) {
    if (widget.dataset.open !== 'true') return;
    messages.scrollTo({top:messages.scrollHeight,behavior:animate && !reducedMotion.matches?'smooth':'instant'});
  }

  function bubble(author, text) {
    const turn = document.createElement('article');
    turn.className = 'ezzu-turn ezzu-'+author;
    const name = document.createElement('strong');
    name.textContent = author === 'user' ? 'You' : 'Ezzu';
    const body = document.createElement('p');
    body.textContent = text;
    turn.append(name,body);
    messages.append(turn);
    scrollMessages(true);
    return turn;
  }

  function reset(greet = true) {
    controller?.abort();
    controller = null;
    pendingAnswer = null;
    threadOrder = null;
    lastBranch = null;
    contextKey = null;
    messagesByOrder = [];
    generalHistory = [];
    messages.replaceChildren();
    input.value = '';
    send.disabled = false;
    status.textContent = 'ACCADIO help and general questions';
    if (greet) bubble('assistant','Hey! I’m Ezzu 💚 Ask me anything. I can also help you with ACCADIO orders, stock, delivery and settings. ✨');
  }

  function resultTurn(result, page) {
    const turn = bubble('assistant',result.text);
    if (result.orderId) messagesByOrder.push({id:result.orderId,turn});
    if (result.links?.length) {
      const actions = document.createElement('div');
      actions.className = 'ezzu-actions';
      for (const item of result.links) {
        const control = document.createElement(item.action?'button':'span');
        control.textContent = item.label;
        if (item.action) {
          control.type = 'button';
          control.className = 'btn secondary';
          control.onclick = () => {
            if(item.action==='ask-page') return void ask('How do I use this page?');
            show(false,false);
            void act(item.action,{...result,focus:item.focus},page);
          };
        } else control.className = 'status';
        actions.append(control);
      }
      turn.append(actions);
    }
    if (result.sources?.length) {
      const sources=document.createElement('div');
      sources.className='ezzu-sources';
      for (const item of result.sources) {
        if (typeof item.url!=='string' || !item.url.startsWith('https://')) continue;
        const anchor=document.createElement('a');
        anchor.href=item.url;
        anchor.target='_blank';
        anchor.rel='noopener noreferrer';
        anchor.textContent=item.label;
        sources.append(anchor);
      }
      turn.append(sources);
    }
    if(result.feedbackId) {
      const feedback=document.createElement('div');
      feedback.className='ezzu-feedback';
      const mark=document.createElement('span');
      mark.setAttribute('role','status');
      const options=[['Helpful','helpful'],['Still Need Help','unresolved']].map(([label,vote])=>{
        const control=document.createElement('button');
        control.type='button';
        control.textContent=label;
        control.setAttribute('aria-pressed','false');
        control.onclick=async()=>{
          options.forEach(option=>{option.disabled=true;});
          try {
            await api('/api/ezzu/feedback',{data:{id:result.feedbackId,vote}});
            if(!turn.isConnected || !feedback.isConnected) return;
            options.forEach(option=>option.setAttribute('aria-pressed',String(option===control)));
            mark.textContent='Feedback saved';
            feedback.querySelector('.ezzu-report-reply')?.remove();
            if(vote==='unresolved') {
              const report=document.createElement('button');
              report.type='button';
              report.className='ezzu-report-reply';
              report.textContent='Report a Problem';
              report.onclick=()=>{
                show(false,false);
                void act('report',{draft:'Ezzu could not resolve my question about this screen.\n'+
                  (result.orderNumber?'Order: '+result.orderNumber:''),orderId:result.orderId,orderNumber:result.orderNumber},page);
              };
              feedback.append(report);
            }
          } catch { mark.textContent='Feedback could not be saved. Try again.'; }
          finally { options.forEach(option=>{option.disabled=false;}); }
        };
        return control;
      });
      feedback.append(...options,mark);
      turn.append(feedback);
    }
    if (result.codex) {
      const label = document.createElement('label');
      label.textContent = 'Codex task';
      const task = document.createElement('textarea');
      task.readOnly = true;
      task.rows = 5;
      task.value = result.codex;
      label.append(task);
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'btn secondary';
      copy.textContent = 'Copy task';
      copy.onclick = async () => {
        task.select();
        try { await navigator.clipboard.writeText(task.value); copy.textContent = 'Copied'; }
        catch { copy.textContent = 'Selected · use Ctrl+C'; }
      };
      turn.append(label,copy);
    }
    scrollMessages(true);
  }

  function invalidate(predicate, message) {
    const invalid = messagesByOrder.filter(({id}) => predicate(id));
    for (const {turn} of invalid) turn.replaceChildren(document.createTextNode(message));
    messagesByOrder = messagesByOrder.filter(({id}) => !predicate(id));
    if (threadOrder && predicate(threadOrder)) threadOrder = null;
    if (pendingAnswer?.orderId && predicate(pendingAnswer.orderId)) controller?.abort();
  }

  async function ask(raw) {
    const question = raw.trim();
    if (!question || send.disabled) return;
    if (/(?:password|api[ _-]?key|reset[ _-]?token|session[ _-]?secret|password[ _-]?hash)\s*(?::|=|\bis\b)\s*\S|\bBearer\s+\S|\bsk-[\w-]{12,}|\bAIza[\w-]{30,}|\beyJ[\w-]{8,}\.[\w-]{8,}|#password=/i.test(question)) {
      input.value = '';
      status.textContent = 'Keep credentials private. Ask about the recovery steps instead.';
      return;
    }
    const page = context();
    bubble('user',question);
    input.value = '';
    if (!navigator.onLine) {
      status.textContent = 'Offline';
      bubble('assistant','Reconnect and ask again to verify live records.');
      return;
    }
    status.textContent = 'Ezzu is checking…';
    send.disabled = true;
    pendingAnswer = {orderId:page.order?.id || threadOrder};
    const request = controller = new AbortController();
    const timeout = setTimeout(() => request.abort(),22000);
    try {
      const result = await api('/api/ezzu',{signal:request.signal,data:{
        question,history:generalHistory,accountId:page.accountId,screen:page.key,orderId:page.order?.id,followupOrderId:threadOrder,branch:branch.value || page.selectedBranch,brand:page.selectedBrand
      }});
      if (controller !== request) return;
      if (result.orderId && (!navigator.onLine || connection !== 'Live')) {
        status.textContent = 'Connection not current';
        bubble('assistant','Ask again when the workspace is live to verify the order.');
        return;
      }
      if (result.clearOrder) threadOrder = null;
      if (result.orderId) threadOrder = result.orderId;
      if(result.remember) generalHistory=[...generalHistory,{question,reply:result.text.slice(0,1800)}].slice(-4);
      status.textContent = ezzuReplyStatus(result);
      resultTurn(result,page);
    } catch (error) {
      if (controller !== request) return;
      if (error.status === 409 || error.status === 401) return void accountChanged();
      status.textContent = 'Ezzu couldn’t verify the answer';
      bubble('assistant','Try again or use Report a Problem.');
    } finally {
      clearTimeout(timeout);
      if (controller === request) {
        send.disabled = false;
        controller = null;
        pendingAnswer = null;
      }
    }
  }

  launcher.onclick = () => show(widget.dataset.open !== 'true');
  panel.addEventListener('click',event => {
    const command = event.target.closest('[data-ezzu-command]')?.dataset.ezzuCommand;
    if (command === 'expand') {
      const expanded=widget.dataset.expanded!=='true';
      widget.dataset.expanded=expanded;
      expand.setAttribute('aria-pressed',expanded);
      expand.setAttribute('aria-label',expanded?'Restore compact Ezzu':'Expand Ezzu');
      expand.title=expanded?'Compact view':'Expand';
      scrollMessages();
    }
    if (command === 'minimise') show(false);
    if (command === 'close') { reset(); show(false); }
    if (command === 'new') { reset(); updateContext(); input.focus({preventScroll:true}); }
  });
  branch.addEventListener('change',() => { lastBranch = branch.value; });
  form.addEventListener('submit',event => {
    event.preventDefault();
    event.stopPropagation();
    void ask(input.value);
  });
  input.addEventListener('keydown',event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  widget.addEventListener('keydown',event => {
    if (event.key === 'Escape' && widget.dataset.open === 'true') {
      event.preventDefault();
      event.stopPropagation();
      show(false);
    }
  });
  // On mobile, use the visual viewport so the composer stays above the keyboard.
  function fitViewport() {
    const viewport = window.visualViewport;
    if (!viewport) return;
    widget.style.setProperty('--ezzu-viewport',viewport.height+'px');
    widget.style.setProperty('--ezzu-inset',Math.max(0,innerHeight-viewport.height-viewport.offsetTop)+'px');
  }
  window.visualViewport?.addEventListener('resize',fitViewport);
  window.visualViewport?.addEventListener('scroll',fitViewport);
  fitViewport();
  reset();

  return {mount, ticket(id) {
      resultTurn({text:'Report submitted. Ticket '+id.slice(0,8).toUpperCase()+' 💚',
        links:[{label:'View ticket status',action:'ticket:'+id}]},context());
    }, updateContext() { if (widget.dataset.open === 'true') updateContext(); },
    clear() { reset(); show(false,false); mount(document.body,false); },
    connection(value) {
      connection = value;
      if (value !== 'Live') invalidate(() => true,value+' · Ask again to verify the latest order status.');
    },
    riderOrders(orders) {
      const allowed = new Set(orders.map(order => order.id));
      invalidate(id => !allowed.has(id),'This order is no longer available in your delivery workspace.');
    }
  };
}
