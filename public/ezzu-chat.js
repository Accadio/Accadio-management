const suggestions = {
  admin: ['What are my due orders today?', 'Which completed orders are still waiting for payment verification?', 'Change closing time to 11:30 PM', 'How do I review settlements?'],
  packing: ['What are my due orders today?', 'Why hasn’t this order reached the rider?', 'How do I reserve Ready Stock?', 'How do I enter a new order?'],
  production: ['What are my due orders today?', 'Cake message maariyo?', 'How do I record preparation?', 'What should I do next?'],
  rider: ['What are my due orders today?', 'Ente next delivery ethanu?', 'Cash engane record cheyyum?', 'How do I change my password?'],
  controller: ['Check website health', 'Show Order Sync', 'Show open problem reports']
};

const replyStatus = {
  live:'Live reply', gemini:'Google Gemini', grounded:'Google Search · Sources below', official:'Approved ACCADIO public sources',
  'built-in':'Built-in ACCADIO help'
};
const providerDiagnostics = {
  'provider-invalid':'Set EZZU_PROVIDER to gemini, openai, or groq.',
  'key-missing':'API key is missing from the deployed server.',
  'key-invalid':'The provider rejected the API key.',
  'model-invalid':'The configured model name is invalid.',
  'http-400':'The provider rejected the request (HTTP 400). Check model compatibility.',
  'http-401':'The provider rejected the credentials (HTTP 401).',
  'http-403':'The provider denied access (HTTP 403). Check key permissions.',
  'http-404':'The model is unavailable (HTTP 404). Check the configured model.',
  'http-429':'Quota or rate limit reached (HTTP 429). Check provider usage and billing.',
  'invalid-response':'The provider response could not be read.',
  'output-limit':'The model hit its output limit.',
  'empty-reply':'The provider returned no usable text.',
  timeout:'The provider timed out. Try again.',
  network:'The server could not reach the provider. Try again.',
  'image-disabled':'Screenshot help is unavailable with this configuration.',
  'search-disabled':'Public search is unavailable with this configuration.',
  unverified:'Public search returned no verifiable sources.',
  busy:'The assistant is busy. Try again in a minute.'
};
export function ezzuReplyStatus(result) {
  if(result.mode!=='unavailable') return replyStatus[result.mode] || 'ACCADIO workspace answer';
  const code=result.providerDiagnostic || result.providerStatus;
  return providerDiagnostics[code] || (/^http-5\d{2}$/.test(code)?'Temporary provider failure ('+code.toUpperCase()+'). Try again.':
    /^http-\d{3}$/.test(code)?'Provider request failed ('+code.toUpperCase()+').':'Live chat unavailable');
}

export function createEzzuChat({api, context, act, accountChanged}) {
  const widget=document.querySelector('#ezzu-widget');
  const launcher=widget.querySelector('#ezzu-launcher');
  const panel=widget.querySelector('#ezzu-chat');
  const form=panel.querySelector('form');
  const input=form.elements.question;
  const file=form.elements.screenshot;
  const attach=form.querySelector('.ezzu-attach');
  const preview=form.querySelector('.ezzu-attachment');
  const scroll=panel.querySelector('.ezzu-scroll');
  const messages=panel.querySelector('.ezzu-messages');
  const welcome=panel.querySelector('.ezzu-welcome');
  const starters=panel.querySelector('.ezzu-starters');
  const status=panel.querySelector('#ezzu-status');
  const retry=panel.querySelector('.ezzu-retry');
  const send=form.querySelector('[type=submit]');
  const stop=form.querySelector('.ezzu-stop');
  const jump=panel.querySelector('.ezzu-jump');
  const rail=panel.querySelector('#ezzu-history');
  const history=rail.querySelector('.ezzu-history-list');
  const historyToggle=panel.querySelector('[data-ezzu-command=history]');
  const expand=panel.querySelector('[data-ezzu-command=expand]');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let threads=[], thread, request, scopedField, identity, contextKey, connection='Live', previewUrl;
  const displayName=()=>context().assistantName || 'Ezzu AI';
  function applyName(){
    const name=displayName();
    panel.querySelector('#ezzu-title').textContent=name;
    welcome.querySelector('.assistant-name').textContent=name;
    launcher.querySelector('span').textContent='Ask '+name;
    launcher.title='Ask '+name;
    panel.querySelector('[data-ezzu-command=close]').title='Close '+name;
    expand.title=widget.dataset.expanded==='true'?'Restore narrow view':'Expand '+name;
    launcher.setAttribute('aria-label',launcher.title);
    panel.querySelector('[data-ezzu-command=close]').setAttribute('aria-label','Close '+name);
    expand.setAttribute('aria-label',(widget.dataset.expanded==='true'?'Restore narrow ':'Expand ')+name);
    scroll.setAttribute('aria-label',name+' conversation');
  }
  const opened=()=>widget.dataset.open==='true';
  const nearLatest=()=>scroll.scrollHeight-scroll.clientHeight-scroll.scrollTop<50;

  function mount(parent,available) {
    const floating=()=>widget.showPopover && widget.matches(':popover-open');
    if(floating() && (widget.parentNode!==parent || !available)) widget.hidePopover();
    if(widget.parentNode!==parent) parent.append(widget);
    widget.hidden=!available;
    if(available)applyName();
    if(available && !floating()) widget.showPopover?.();
  }

  function setStatus(text='', retryAction=null) {
    retry.hidden=!retryAction;
    retry.onclick=retryAction;
    status.textContent=text;
    status.hidden=!text;
  }

  function scrollLatest(smooth=false) {
    if(!opened()) return;
    scroll.scrollTo({top:scroll.scrollHeight,behavior:smooth&&!reduced.matches?'smooth':'instant'});
    jump.hidden=true;
  }

  function show(open,restoreFocus=true) {
    if(widget.hidden) return;
    if(!open) {
      thread.scrollTop=scroll.scrollTop;
      messages.querySelectorAll('.ezzu-new').forEach(turn=>turn.classList.remove('ezzu-new'));
    }
    widget.dataset.open=open;
    panel.inert=!open;
    launcher.setAttribute('aria-expanded',String(open));
    if(open) {
      updateContext();
      scroll.scrollTop=thread.scrollTop;
      jump.hidden=nearLatest();
      if(matchMedia('(pointer:coarse)').matches) (panel.querySelector('.ezzu-back').getClientRects().length?panel.querySelector('.ezzu-back'):panel.querySelector('[data-ezzu-command=close]')).focus({preventScroll:true});
      else input.focus({preventScroll:true});
    } else if(restoreFocus) launcher.focus({preventScroll:true});
  }

  function makeThread() {
    return {title:'New chat',fragment:document.createDocumentFragment(),history:[],draft:'',orders:[],scrollTop:0,last:null};
  }

  function showHistory(open) {
    widget.dataset.history=open;
    rail.inert=!open;
    historyToggle.setAttribute('aria-expanded',String(open));
    if(open) renderHistory();
  }

  function renderHistory() {
    const entries=threads.filter(item=>item!==thread || messages.children.length || thread.draft);
    if(!entries.length) {
      const empty=document.createElement('p');
      empty.textContent='Your conversations in this tab appear here.';
      history.replaceChildren(empty);
      return;
    }
    history.replaceChildren(...entries.map(item=>{
      const control=nodeButton(item.title,()=>switchThread(item));
      control.title=item.title;
      control.setAttribute('aria-current',String(item===thread));
      return control;
    }));
  }

  function drawAttachment() {
    if(previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl=thread.attachment?URL.createObjectURL(thread.attachment):null;
    preview.hidden=!previewUrl;
    if(previewUrl) preview.querySelector('img').src=previewUrl;
    else preview.querySelector('img').removeAttribute('src');
    preview.querySelector('span').textContent=thread.attachment?.name || '';
    file.value='';
  }

  function switchThread(next) {
    if(thread===next) return;
    stopReply();
    if(thread) {
      thread.draft=input.value;
      thread.scrollTop=scroll.scrollTop;
      thread.fragment.append(...messages.childNodes);
    }
    thread=next;
    messages.replaceChildren(thread.fragment);
    if(opened()&&!reduced.matches) messages.animate(
      [{opacity:.32,translate:'0 9px'},{opacity:1,translate:'0 0'}],
      {duration:400,easing:'cubic-bezier(.16,1,.3,1)'}
    );
    input.value=thread.draft;
    drawAttachment();
    welcome.hidden=Boolean(messages.children.length);
    scroll.scrollTop=thread.scrollTop;
    jump.hidden=nearLatest();
    setStatus(connection==='Live'?'':connection);
    if(widget.dataset.expanded!=='true') showHistory(false);
    else renderHistory();
  }

  function newChat() {
    if(thread && !messages.children.length && !input.value && !thread.attachment) {
      input.focus({preventScroll:true});
      return;
    }
    const next=makeThread();
    threads.unshift(next);
    if(threads.length>25) threads.pop();
    switchThread(next);
    input.focus({preventScroll:true});
  }

  function reset() {
    stopReply(false);
    messages.replaceChildren();
    thread=makeThread();
    threads=[thread];
    input.value='';
    drawAttachment();
    showHistory(false);
    widget.dataset.expanded='false';
    expand.setAttribute('aria-pressed','false');
    expand.setAttribute('aria-label','Expand chat');
    welcome.hidden=false;
    contextKey=null;
    identity=null;
    setStatus();
  }

  function updateContext() {
    const page=context();
    const nextIdentity=JSON.stringify([page.accountId,page.test,page.role,page.scopes?.map(scope=>[scope.brand_id,scope.branch_id])]);
    if(identity && nextIdentity!==identity) reset();
    identity=nextIdentity;
    attach.hidden=!page.images;
    if(!page.images && thread.attachment) {
      thread.attachment=null;
      drawAttachment();
    }
    const field=scopedField?.screen===page.key && scopedField?.element.isConnected?scopedField.value:null;
    const key=JSON.stringify([page.role,page.order?.id,page.screen,page.selectedBranch,field,thread.orderId]);
    if(key===contextKey) return;
    contextKey=key;
    panel.querySelector('.ezzu-context').textContent=page.order?.number || page.screen || '';
    const prompts=field?['What does this field mean?','How do I use this page?']:
      page.order||thread.orderId?['Where is this order?',page.role==='production'?'Cake message maariyo?':'What should I do next?']:
      ['How do I use this page?',...(suggestions[page.role]||[]).filter(x=>!x.includes('#1042')).slice(0,2)];
    starters.replaceChildren(...[...prompts,'Report a Problem'].slice(0,4).map(question=>nodeButton(question,()=>void ask(question))));
  }

  function nodeButton(label,click) {
    const button=document.createElement('button');
    button.type='button';
    button.textContent=label;
    button.onclick=click;
    return button;
  }

  function bubble(author,text) {
    const stick=nearLatest();
    const turn=document.createElement('article');
    turn.className='ezzu-turn ezzu-'+author;
    if(opened()&&!reduced.matches) turn.classList.add('ezzu-new');
    turn.addEventListener('animationend',()=>turn.classList.remove('ezzu-new'),{once:true});
    const label=document.createElement('strong');
    label.textContent=author==='user'?'You':displayName();
    const value=document.createElement('p');
    value.textContent=text;
    turn.append(label,value);
    messages.append(turn);
    welcome.hidden=true;
    if(stick) scrollLatest();
    else jump.hidden=false;
    return turn;
  }

  function resultTurn(result,page,turn,job) {
    if(!turn) turn=bubble('assistant','');
    const stick=nearLatest();
    turn.querySelector('p').textContent=result.text;
    const source=document.createElement('span');
    source.className='ezzu-answer-source';
    source.textContent=result.recordSource?'ACCADIO records':result.orderId?'ACCADIO record':result.mode==='local'?'ACCADIO help':ezzuReplyStatus(result);
    turn.querySelector('strong').after(source);
    if(result.orderId) thread.orders.push({id:result.orderId,turn});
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
            if(item.action.startsWith('learn:')) return void ask('Show me '+item.label,{helpKey:item.action.slice(6),keepDraft:true});
            if(item.action==='ask-guide') return void ask('App guide',{keepDraft:true});
            if(item.action==='ask-page') return void ask('How do I use this page?');
            if(item.action==='ask-report') return void ask('Report a Problem');
            if(item.action.startsWith('ask-branch:')) return void ask(result.branchQuestion,{branch:item.action.slice(11)});
            if(item.action.startsWith('ask-order:')) {
              thread.orderId=item.action.slice(10);
              return void ask('What is the status of that order?',{orderId:thread.orderId});
            }
            if(item.action.startsWith('order:') || item.action.startsWith('control-order:') || item.action.startsWith('dispatch:'))
              thread.orderId=item.action.split(':')[1];
            show(false,false);
            void act(item.action,{...result,focus:item.focus},page);
          };
        } else control.className = 'status';
        actions.append(control);
      }
      turn.append(actions);
    }
    if (result.sources?.length) {
      const sources=document.createElement('details');
      const title=document.createElement('summary');
      title.textContent='View sources';
      const links=document.createElement('div');
      sources.append(title,links);
      sources.className='ezzu-sources';
      for (const item of result.sources) {
        if (typeof item.url!=='string' || !item.url.startsWith('https://')) continue;
        const anchor=document.createElement('a');
        anchor.href=item.url;
        anchor.target='_blank';
        anchor.rel='noopener noreferrer';
        anchor.textContent=item.label;
        links.append(anchor);
      }
      turn.append(sources);
    }
    const feedback=document.createElement('div');
    feedback.className='ezzu-feedback';
    if(result.feedbackId) {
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
                void act('report',{draft:displayName()+' could not resolve my question about this screen.\n'+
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
    const copy=nodeButton('Copy',async()=>{
      try { await navigator.clipboard.writeText(result.text); copy.textContent='Copied'; }
      catch { setStatus('Select the reply text to copy it.'); }
    });
    feedback.prepend(copy);
    if(job && !job.image && ['gemini','live'].includes(result.mode)) {
      job.regenerate=nodeButton('Regenerate',job.regen);
      feedback.append(job.regenerate);
    }
    turn.append(feedback);
    if(stick) scrollLatest();
  }

  function invalidate(predicate,message) {
    for(const chat of threads) {
      for(const {id,turn} of chat.orders) if(predicate(id)) turn.replaceChildren(document.createTextNode(message));
      chat.orders=chat.orders.filter(({id})=>!predicate(id));
      if(chat.orderId && predicate(chat.orderId)) chat.orderId=null;
    }
    if(request?.orderId && predicate(request.orderId)) stopReply();
  }

  function busy(value) {
    if(thread?.last?.regenerate) thread.last.regenerate.disabled=value;
    stop.hidden=!value;
    send.hidden=value;
    send.disabled=value;
    widget.dataset.state=value?'thinking':'idle';
  }

  function stopReply(showNotice=true) {
    if(!request) return;
    const job=request;
    request=null;
    clearTimeout(job.timeout);
    job.controller.abort();
    job.turn?.remove();
    busy(false);
    if(showNotice) setStatus('Reply stopped.',job.retry);
  }

  async function ask(raw,options={}) {
    const image=options.image || (options.replace || options.keepDraft?null:thread.attachment);
    const question=raw.trim() || (image?'How do I fix what’s shown in this screenshot?':'');
    if(!question || request) return;
    if(/(?:password|api[ _-]?key|reset[ _-]?token|session[ _-]?secret|password[ _-]?hash)\s*(?::|=|\bis\b)\s*\S|\bBearer\s+\S|\b(?:sk-|gsk_)[\w-]{12,}|\bAIza[\w-]{30,}|\beyJ[\w-]{8,}\.[\w-]{8,}|#password=/i.test(question)) {
      input.value='';
      setStatus('Keep credentials private. Ask about the recovery steps instead.');
      return;
    }
    const page=context();
    const selectedField=scopedField?.screen===page.key && scopedField?.element.isConnected?scopedField.value:null;
    if(!options.replace && !options.retry) {
      scrollLatest();
      bubble('user',question+(image?'\nScreenshot attached':''));
      if(thread.title==='New chat') thread.title=question.slice(0,60);
      if(!options.keepDraft) {
        input.value='';
        thread.draft='';
        thread.attachment=null;
        drawAttachment();
      }
      renderHistory();
    }
    const selectedOrder=options.orderId || page.order?.id;
    const previousOrder=options.followupOrderId ?? thread.orderId ?? '';
    const history=options.history || thread.history;
    const retryReply=()=>void ask(question,{...options,orderId:selectedOrder,followupOrderId:previousOrder,history,image,retry:true});
    if(!navigator.onLine) {
      setStatus('Offline. Reconnect to verify live records.',retryReply);
      return;
    }
    const job=request={controller:new AbortController(),orderId:selectedOrder || previousOrder,
      question,image:Boolean(image),history,helpKey:options.helpKey,retry:retryReply};
    job.timeout=setTimeout(()=>job.controller.abort(),30000);
    setStatus();
    busy(true);
    job.turn=bubble('assistant','');
    const content=job.turn.querySelector('p');
    const dots=document.createElement('span');
    dots.className='ezzu-dots';
    dots.setAttribute('aria-label',displayName()+' is thinking');
    for(let i=0;i<3;i++) dots.append(document.createElement('i'));
    content.append(dots);
    job.turn.classList.add('ezzu-wait');
    let pending='', visible='', revealTimer;
    function reveal() {
      revealTimer=null;
      if(request!==job || !pending) return;
      const words=pending.match(/\s*\S+\s*|\s+/gu);
      const part=words.slice(0,Math.max(1,Math.ceil(words.length/14))).join('');
      visible+=part;
      pending=pending.slice(part.length);
      const atLatest=nearLatest();
      content.textContent=visible;
      if(atLatest) scrollLatest();
      else jump.hidden=false;
      if(pending) revealTimer=setTimeout(reveal,24);
    }
    try {
      const data={question,history:job.history,accountId:page.accountId,screen:page.key,orderId:selectedOrder,
        followupOrderId:previousOrder,previousHelp:thread.helpKey,helpKey:options.helpKey,branch:options.branch || page.selectedBranch,recordBranch:page.order?.branch_id,brand:page.selectedBrand,counter:page.selectedCounter,field:selectedField};
      let payload={data};
      if(image) {
        const multipart=new FormData();
        multipart.set('data',JSON.stringify(data));
        multipart.set('screenshot',image);
        payload={multipart};
      }
      const result=await api('/api/ezzu',{...payload,signal:job.controller.signal,onFrame:frame=>{
        if(request!==job || typeof frame.delta!=='string') return;
        job.turn.classList.remove('ezzu-wait');
        widget.dataset.state='replying';
        pending+=frame.delta;
        if(reduced.matches){visible+=pending;pending='';const stick=nearLatest();content.textContent=visible;if(stick)scrollLatest();}
        else if(!revealTimer) reveal();
      }});
      if(request!==job) return;
      job.turn.classList.remove('ezzu-wait');
      if(result.orderId && (!navigator.onLine || connection!=='Live')) {
        job.turn.remove();
        setStatus('Ask again when the workspace is live to verify the order.',retryReply);
        return;
      }
      thread.helpKey=result.helpKey;
      if(result.clearOrder) thread.orderId=null;
      if(result.orderId) thread.orderId=result.orderId;
      if(result.remember) thread.history=[...job.history,{question,reply:result.text.slice(0,1800)}].slice(-4);
      if(options.replace) {
        options.replace.remove();
        thread.orders=thread.orders.filter(item=>item.turn!==options.replace);
      }
      thread.last?.regenerate?.remove();
      job.regen=()=>void ask(question,{...options,orderId:selectedOrder,followupOrderId:previousOrder,history,replace:job.turn});
      thread.last=job;
      updateContext();
      const canRetry=result.retry || result.mode==='unavailable';
      setStatus(result.mode==='unavailable'?ezzuReplyStatus(result):'',canRetry?
        ()=>void ask(question,{...options,orderId:selectedOrder,followupOrderId:previousOrder,history,image,replace:job.turn}):null);
      resultTurn(result,page,job.turn,job);
    } catch(error) {
      if(request!==job) return;
      job.turn.remove();
      if(error.status===409 || error.status===401) return void accountChanged();
      setStatus(job.controller.signal.aborted?displayName()+' took too long. Try again.':error.message || displayName()+' couldn’t verify the answer.',retryReply);
    } finally {
      clearTimeout(revealTimer);
      clearTimeout(job.timeout);
      if(request===job) {
        request=null;
        busy(false);
      }
    }
  }

  const pressAnimations=new WeakMap();
  widget.addEventListener('click',event=>{
    const control=event.target.closest('button, summary, a[href]');
    if(!control || control.disabled || control.closest('[inert]') || reduced.matches) return;
    pressAnimations.get(control)?.cancel();
    const motion=control.animate([
      {scale:'.94',offset:0},{scale:'1.055',offset:.44},{scale:'1',offset:1}
    ],{duration:390,easing:'cubic-bezier(.2,.7,.25,1)'});
    pressAnimations.set(control,motion);
    const rect=control.getBoundingClientRect();
    if(!rect.width||!rect.height) return;
    control.querySelector(':scope > .ezzu-click-wave')?.remove();
    const wave=document.createElement('span');
    wave.className='ezzu-click-wave';
    wave.setAttribute('aria-hidden','true');
    wave.style.left=(event.detail?Math.min(rect.width,Math.max(0,event.clientX-rect.left)):rect.width/2)+'px';
    wave.style.top=(event.detail?Math.min(rect.height,Math.max(0,event.clientY-rect.top)):rect.height/2)+'px';
    control.append(wave);
    wave.animate(
      [{opacity:.65,scale:.18},{opacity:0,scale:Math.max(rect.width,rect.height)/15+2}],
      {duration:610,easing:'cubic-bezier(.14,.75,.3,1)'}
    ).finished.then(()=>wave.remove(),()=>wave.remove());
  },{capture:true});
  launcher.onclick=()=>show(!opened());
  panel.addEventListener('click',event=>{
    const command=event.target.closest('[data-ezzu-command]')?.dataset.ezzuCommand;
    if(command==='expand') {
      const expanded=widget.dataset.expanded!=='true';
      widget.dataset.expanded=expanded;
      expand.setAttribute('aria-pressed',expanded);
      expand.setAttribute('aria-label',(expanded?'Restore narrow ':'Expand ')+displayName());
      showHistory(expanded);
    }
    if(command==='guide') void ask('App guide',{keepDraft:true});
    if(command==='history') {
      const open=widget.dataset.history!=='true';
      showHistory(open);
      if(open) history.querySelector('button')?.focus({preventScroll:true});
    }
    if(command==='close' || command==='back') show(false);
    if(command==='new') newChat();
  });
  stop.onclick=()=>stopReply();
  jump.onclick=()=>scrollLatest(true);
  scroll.addEventListener('scroll',()=>{if(opened()) jump.hidden=nearLatest();},{passive:true});
  attach.onclick=()=>file.click();
  preview.querySelector('button').onclick=()=>{thread.attachment=null;drawAttachment();setStatus();};
  file.addEventListener('change',()=>{
    const image=file.files[0];
    if(!image) return;
    if(image.size>1048576 || !['image/jpeg','image/png','image/webp'].includes(image.type)) {
      setStatus('Attach a PNG, JPEG or WebP screenshot up to 1 MB.');
      file.value='';
      return;
    }
    thread.attachment=image;
    drawAttachment();
    setStatus('Screenshot goes to Gemini when you send. Remove it if it shows credentials or private customer data.');
  });
  function captureField(event) {
    const target=event.target;
    if(target.closest('#ezzu-widget')) return;
    if(!target.form || !target.name || target.type==='password' || !target.closest('#app,#dialog')) return;
    const formId=target.form.id || (target.form.matches('.directory-form')?'directory-form':'');
    if(!formId) return;
    const label=target.labels?.[0]?.firstChild?.textContent?.trim();
    const validation=['valueMissing','typeMismatch','rangeUnderflow','rangeOverflow','tooLong','patternMismatch','stepMismatch']
      .find(key=>target.validity?.[key]);
    scopedField={screen:context().key,element:target,value:{form:formId,name:target.name,action:target.form.dataset.action,
      label,disabled:target.disabled,required:target.required,validation}};
    contextKey=null;
  }
  document.addEventListener('focusin',captureField);
  document.addEventListener('pointerover',event=>{if(event.target.disabled) captureField(event);},{passive:true});
  form.addEventListener('submit',event=>{
    event.preventDefault();
    event.stopPropagation();
    void ask(input.value);
  });
  input.addEventListener('input',()=>{thread.draft=input.value;});
  input.addEventListener('keydown',event=>{
    if(event.key==='Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  widget.addEventListener('keydown',event=>{
    if(event.key==='Tab' && opened() && matchMedia('(max-width:650px)').matches) {
      const items=Array.from(panel.querySelectorAll('button,textarea,summary,a[href],[tabindex="0"]')).filter(node=>
        !node.disabled && !node.closest('[inert],[hidden]') && node.getClientRects().length);
      const edge=event.shiftKey?items[0]:items.at(-1);
      if(event.target===edge) {
        event.preventDefault();
        (event.shiftKey?items.at(-1):items[0])?.focus();
      }
    }
    if(event.key==='Escape' && opened()) {
      event.preventDefault();
      event.stopPropagation();
      if(widget.dataset.history==='true' && widget.dataset.expanded!=='true') {
        showHistory(false);
        historyToggle.focus();
      } else show(false);
    }
  });
  function fitViewport() {
    const viewport=window.visualViewport;
    if(!viewport) return;
    widget.style.setProperty('--ezzu-viewport',viewport.height+'px');
    document.documentElement.style.setProperty('--app-viewport',viewport.height+'px');
    const focused=document.activeElement;
    if(focused?.matches('dialog input, dialog textarea, dialog select') && focused.getBoundingClientRect().bottom>viewport.height+viewport.offsetTop-12)
      focused.scrollIntoView({block:'nearest'});
    widget.style.setProperty('--ezzu-top',viewport.offsetTop+'px');
  }
  window.visualViewport?.addEventListener('resize',fitViewport);
  window.visualViewport?.addEventListener('scroll',fitViewport);
  fitViewport();
  reset();

  return {mount,ticket(id) {
    resultTurn({text:'Report submitted. Ticket '+id.slice(0,8).toUpperCase()+' 💚',
      links:[{label:'View ticket status',action:'ticket:'+id}]},context());
  },updateContext() { if(opened()) updateContext(); },
  clear() { reset(); show(false,false); scopedField=null; mount(document.body,false); },
  connection(value) {
    connection=value;
    if(value!=='Live') invalidate(()=>true,value+' · Ask again to verify the latest order status.');
  },
  riderOrders(orders) {
    const allowed=new Set(orders.map(order=>order.id));
    invalidate(id=>!allowed.has(id),'This order is no longer available in your delivery workspace.');
  }};
}
