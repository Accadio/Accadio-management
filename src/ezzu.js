import { controllerAnswer, queueAnswer, queueIntent, queueLinks, stockAnswer, unavailableRecords } from './ezzu-live.js';
import { businessKnowledge } from './ezzu-knowledge.js';
import { appHandbook, fieldGuide, pageGuide, workflowGuide } from './ezzu-help.js';
import { officialAnswer, publicIntent, trackEzzuReply } from './ezzu-support.js';
import { containsSecret, publicSearch } from './ezzu-gemini.js';
import { askProvider, providerConfig } from './ezzu-provider.js';
import { ezzuBranches, ezzuHistory, ezzuLedgerSummary, ezzuOrder, ezzuPendingVerification } from './orders.js';
import { body, businessDate, ensure, limitedBytes, output, query, textField } from './shared.js';

// Approved instructions use the app’s actual controls.
const guide = {
  order: [
    ['Choose Delivery or Pickup before submitting. Unfinished drafts stay with Packing.',
      'Submit cheyyunnathinu munpu Delivery allenkil Pickup select cheyyuka. Draft Packing-il thanne nilkkum.',
      'സമർപ്പിക്കുന്നതിന് മുമ്പ് Delivery അല്ലെങ്കിൽ Pickup തിരഞ്ഞെടുക്കുക. കരട് Packing-ൽ തന്നെ കാണും.'],
    [['New order','new'],['Submit to Production','']]
  ],
  packing: [
    ['Record the checks and ask a different authorised staff member to verify them. For delivery, choose a rider and confirm dispatch. Pickup stays at the counter.',
      'Checks record cheythittu vere authorised staff-ne kondu verify cheyyikkuka. Delivery aanenkil rider-ne choose cheythu dispatch confirm cheyyuka. Pickup counter-il aanu.',
      'പരിശോധന രേഖപ്പെടുത്തി മറ്റൊരു അംഗീകൃത ജീവനക്കാരനെ കൊണ്ട് ഉറപ്പാക്കുക. ഡെലിവറിക്ക് റൈഡറെ തിരഞ്ഞെടുത്ത് അയയ്ക്കുക. പിക്കപ്പ് കൗണ്ടറിലാണ്.'],
    [['Ready to Pack','nav:home'],['Record packing checks',''],['Verify packing',''],['Assign Rider',''],['Send to Delivery','']]
  ],
  production: [
    ['Accept the submitted order and assign a maker to each line. Record each line’s preparation. The order becomes Ready to Pack when all lines are ready.',
      'Order accept cheythu oro cake line-inum maker assign cheyyuka. Ella lines-um ready aakumbol order Ready to Pack aakum.',
      'ഓർഡർ സ്വീകരിച്ച് ഓരോ കേക്കിനും ജീവനക്കാരനെ നിയോഗിക്കുക. എല്ലാ ഇനങ്ങളും തയ്യാറായാൽ ഓർഡർ Ready to Pack ആകും.'],
    [['Production Sheet','nav:orders'],['Accept for Production',''],['Record preparation','']]
  ],
  shift: [
    ['Start a shift at the delivery’s branch and select the company phone and vehicle. Open the assignment to acknowledge pickup.',
      'Delivery branch-il shift start cheythu company phone-um vehicle-um select cheyyuka. Order thurannu pickup confirm cheyyuka.',
      'ഡെലിവറിയുടെ ബ്രാഞ്ചിൽ ഷിഫ്റ്റ് തുടങ്ങി കമ്പനി ഫോണും വാഹനവും തിരഞ്ഞെടുക്കുക. ഓർഡർ തുറന്ന് കൈപ്പറ്റിയത് സ്ഥിരീകരിക്കുക.'],
    [['My Shift','nav:shift'],['My Deliveries','nav:delivery'],['Accept pickup','']]
  ],
  cash: [
    ['Open your order after accepting pickup to record Cash or UPI. Admin verifies the entry. Report collected cash when handing it over.',
      'Pickup accept cheytha shesham order thurannu Cash allenkil UPI record cheyyuka. Admin verify cheyyum. Cash kaimaarumbol handover report cheyyuka.',
      'ഓർഡർ കൈപ്പറ്റിയ ശേഷം Cash അല്ലെങ്കിൽ UPI രേഖപ്പെടുത്തുക. Admin സ്ഥിരീകരിക്കും. പണം കൈമാറുമ്പോൾ അത് രേഖപ്പെടുത്തുക.'],
    [['My Deliveries','nav:delivery'],['Cash Settlements','nav:cash'],['+ Record Payment',''],['Report cash handover','']]
  ],
  adminCash: [
    ['Open the source order to review pending payments and cash handovers. Review the entry before verification.',
      'Pending payment-um cash handover-um nokkan source order thurakkuka. Verify cheyyunnathinu munpu entry check cheyyuka.',
      'സ്ഥിരീകരിക്കാനുള്ള പേയ്‌മെന്റുകളും പണം കൈമാറിയതും കാണാൻ ഓർഡർ തുറക്കുക. രേഖ പരിശോധിച്ച ശേഷം ഉറപ്പാക്കുക.'],
    [['Receivables & Cash','nav:cash'],['Payments & settlement',''],['Verify','']]
  ],
  stock: [
    ['Open a matching batch. Packing or Admin can reserve an eligible quantity for an order. Open the order to release unused reserved stock.',
      'Matching batch thurakkuka. Packing allenkil Admin eligible quantity reserve cheyyam. Use cheyyatha stock release cheyyan order thurakkuka.',
      'ഒത്ത ബാച്ച് തുറക്കുക. Packing അല്ലെങ്കിൽ Admin-ന് ഓർഡറിനായി സ്റ്റോക്ക് മാറ്റിവയ്ക്കാം. ഉപയോഗിക്കാത്തത് വിടാൻ ഓർഡർ തുറക്കുക.'],
    [['Ready Stock','nav:stock'],['Reserve for Order','stock-reserve'],['Release Reservation','']]
  ],
  addStock: [
    ['Enter the batch, flavour, weight, quantity and expiry. Confirm the quality check before saving.',
      'Batch, flavour, weight, quantity, expiry enter cheyyuka. Save cheyyunnathinu munpu quality check confirm cheyyuka.',
      'ബാച്ച്, രുചി, തൂക്കം, എണ്ണം, കാലാവധി എന്നിവ നൽകുക. സൂക്ഷിക്കുന്നതിന് മുമ്പ് ഗുണനിലവാരം പരിശോധിക്കുക.'],
    [['Ready Stock','nav:stock'],['+ Add Ready Stock','']]
  ],
  admin: [
    ['Open the issue from the exceptions list to see which team needs to act. Use reports to review scoped totals.',
      'Exceptions list-il ninnum order thurannal next team ethennu kaanam. Totals nokkan reports thurakkuka.',
      'പ്രശ്നങ്ങളുടെ പട്ടികയിൽ നിന്ന് ഓർഡർ തുറന്ന് അടുത്തതായി പ്രവർത്തിക്കേണ്ട ടീമിനെ കാണുക. ആകെ കണക്കുകൾക്ക് റിപ്പോർട്ട് തുറക്കുക.'],
    [['Today’s Exceptions','nav:exceptions'],['Reports & Analytics','nav:reports'],['Business Settings','nav:settings']]
  ],
  account: [
    ['You can change your own password from your account. For a reset, ask Admin to create a one-time link.',
      'Swantham password My Account-il maattam. Reset link venamenkil Admin-inodu chodikkuka.',
      'സ്വന്തം പാസ്‌വേഡ് My Account-ൽ മാറ്റാം. റീസെറ്റ് ലിങ്കിന് Admin-നെ സമീപിക്കുക.'],
    [['My Account','my-account'],['Change Password','']]
  ],
  reset: [
    ['Use the staff account’s Password reset action to create a one-time link.',
      'Aa staff account-il Password reset use cheythu one-time link create cheyyuka.',
      'ജീവനക്കാരന്റെ അക്കൗണ്ടിൽ Password reset ഉപയോഗിച്ച് ഒറ്റത്തവണ ലിങ്ക് ഉണ്ടാക്കാം.'],
    [['Business Settings','nav:settings'],['Staff & Access','staff-access'],['Password reset','']]
  ],
  access: [
    ['Open Staff & Access to review the person’s role and branch permissions, then save any changes there.',
      'Aalude role-um branch access-um Staff & Access-il nokkuka. Maatangal avide save cheyyuka.',
      'ജീവനക്കാരന്റെ റോളും ബ്രാഞ്ച് അനുമതികളും Staff & Access-ൽ പരിശോധിച്ച് മാറ്റങ്ങൾ അവിടെ സൂക്ഷിക്കുക.'],
    [['Staff & Access','staff-access']]
  ]
};

const l = (lang, messages) => messages[lang] || messages[0];
const language = question => /[\u0d00-\u0d7f]/.test(question) ? 2 :
  /\b(ente|ethanu|etha|evide|maariyo|engane|venam|cheyy|cheyyam|undo|aano|njan|ini|kittiyo|poyo|aaru|ippo|ninte|alla|enthaan|enthanu|ariyamo|innu|inna|innathe|innathekk|ethra)\b/i.test(question) ? 1 : 0;
const link = (label,action,focus) => ({label,action,focus});
const identifier = value => typeof value==='string' && /^[\w-]{8,80}$/.test(value) ? value : '';
const currency = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'});
const timeIST = value => value && Number.isFinite(Date.parse(value)) ?
  new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(value))+' IST' : '';
const noRecord = ['I couldn’t verify an order in your workspace. Open the order you’re allowed to view and try again.',
  'Ningalude workspace-il ee order verify cheyyan pattiyilla. Access ulla order thurannu veendum chodikkuka.',
  'നിങ്ങളുടെ വർക്ക്‌സ്‌പേസിൽ ഈ ഓർഡർ സ്ഥിരീകരിക്കാനായില്ല. കാണാൻ അനുമതിയുള്ള ഓർഡർ തുറന്ന് വീണ്ടും ചോദിക്കുക.'];
const workspaceIntro = [
  'ACCADIO is your bakery operations app. It connects order booking, production, packing and delivery, and helps staff see what needs to happen next. 🍰',
  'ACCADIO ningalude bakery operations app aanu. Order booking, production, packing, delivery ellam orumichu track cheyyam. Next step enthaanennum kaanam. 🍰',
  'ബേക്കറിയിലെ ഓർഡർ ബുക്കിംഗ്, നിർമ്മാണം, പാക്കിംഗ്, ഡെലിവറി എന്നിവ ഒരിടത്ത് കൈകാര്യം ചെയ്യാനുള്ള ആപ്പാണ് ACCADIO. അടുത്തതായി എന്ത് ചെയ്യണമെന്നും ഇതിൽ കാണാം. 🍰'
];
const workspaceStart = {
  admin:['Orders','nav:orders'],
  packing:['Order Queue','nav:orders'],
  production:['Production Sheet','nav:orders'],
  rider:['My Deliveries','nav:delivery']
};
function asksAboutAccadio(question) {
  const normalized=question.replace(/[?.!]+$/,'').trim();
  return /^(?:accadio(?: app)?|what(?: is|'s) (?:the )?accadio(?: app)?|(?:do (?:you|u)) know (?:about )?accadio(?: app)?|tell me about (?:the )?accadio(?: app)?|how do i use accadio|what does accadio do|accadio (?:entha|enthaan|enthanu|ariyamo|innu|inna|innathe|innathekk|ethra)|അക്കാഡിയോ എന്താണ്)$/.test(normalized);
}
const actions = {
  create:'Order created',submit:'Available in Production',accept:'Accepted by Production',assign_maker:'Maker assigned',
  revise:'Cake specifications revised',edit_booking:'Booking revised',ack_revision:'Revision acknowledged',
  line_ready:'Preparation recorded',ack_packing:'Packing handoff acknowledged',pack:'Packing checks recorded',
  verify:'Packing verified',assign:'Dispatch confirmed',reassign:'Rider reassigned',accept_pickup:'Pickup acknowledged',
  out:'Delivery started',arrive:'Rider arrived',deliver:'Delivery recorded',counter:'Counter handover confirmed',
  fail:'Delivery failed',return_pending:'Return requested',return:'Return inspected',complete:'Order completed',
  receipt:'Payment recorded',verify_payment:'Payment or settlement verified',handover:'Cash handover reported',
  cancel_booking:'Booking cancelled',hold:'Order held'
};
function describeOrder(order, user, lang, revision) {
  const {state,status,last_event} = order;
  const stage = {
    draft:['Packing','Submit to Production'],submitted:['Production','Accept for Production'],
    preparing:['Production',state.needsAck?'Acknowledge revision':state.lines.some(line=>!line.ready&&!line.assigneeId)?'Assign maker':'Record preparation'],
    ready:['Packing',state.packingAcknowledged?.revision!==order.revision?'Acknowledge Packing handoff':
      !state.check?.packerId?'Record packing checks':'Verify packing'],
    verified:['Packing',state.type==='delivery'?'Assign Rider':state.type==='pickup'?'Confirm counter handover':'Dispatch cakes'],
    assigned:['Delivery Rider','Accept pickup'],picked_up:['Delivery Rider','Start delivery'],
    out:['Delivery Rider','Mark arrived'],arrived:['Delivery Rider','Record proof & deliver'],
    return_pending:['Packing','Receive and inspect return'],delivered:['Packing','Mark Completed']
  }[status];
  const marker=user.role==='rider'?'🛵 ':status==='ready' || status==='verified'?'📦 ':'🍰 ';
  const sentence = [marker+order.number+' · '+order.branch_name+(timeIST(order.due_at) ? ' · '+l(lang,['Due','Due','സമയം'])+' '+timeIST(order.due_at) : '')];
  if(last_event) sentence.push(l(lang,['Last recorded event','Last record','അവസാനം രേഖപ്പെടുത്തിയത്'])+' · '+
    (actions[last_event.action] || last_event.action.replaceAll('_',' '))+(timeIST(last_event.at)?' · '+timeIST(last_event.at):''));
  else sentence.push(l(lang,['No handoff event is recorded for this view.','Ee view-il handoff record illa.','ഈ കാഴ്ചയിൽ കൈമാറ്റം രേഖപ്പെടുത്തിയിട്ടില്ല.']));
  if(status==='submitted') sentence.push(l(lang,['Available in Production. Acceptance is pending.','Production queue-il undu. Accept cheyyan baaki aanu.','Production ക്യൂവിലുണ്ട്. സ്വീകരിക്കാനുണ്ട്.']));
  if(status==='ready') {
    const ready=timeIST(state.readyForPackingAt);
    const ack=state.packingAcknowledged?.revision===order.revision ? timeIST(state.packingAcknowledged.at) : '';
    sentence.push(l(lang,['Available in Packing','Packing queue-il undu','Packing ക്യൂവിലുണ്ട്'])+(ready?' · '+ready:'')+'. '+
      (ack ? l(lang,['Packing acknowledged','Packing acknowledge cheythu','Packing സ്ഥിരീകരിച്ചു'])+' · '+ack :
        l(lang,['Packing acknowledgment pending.','Packing acknowledgment baaki aanu.','Packing സ്ഥിരീകരണം ബാക്കിയുണ്ട്.'])));
  }
  if(status==='assigned') {
    const at=timeIST(state.dispatch?.assignedAt);
    sentence.push(at ? l(lang,['Dispatch confirmed','Dispatch confirm cheythu','ഡിസ്‌പാച്ച് സ്ഥിരീകരിച്ചു'])+' · '+at+'. '+
      l(lang,['Rider pickup acknowledgment pending.','Rider pickup acknowledge cheyyan baaki aanu.','റൈഡർ കൈപ്പറ്റിയത് സ്ഥിരീകരിക്കാനുണ്ട്.']) :
      l(lang,['The dispatch time could not be verified.','Dispatch time verify cheyyan pattiyilla.','ഡിസ്‌പാച്ച് സമയം സ്ഥിരീകരിക്കാനായില്ല.']));
  }
  if(status==='verified' && state.type==='delivery') sentence.push(l(lang,
    ['Packing is verified. This order still needs a rider.','Packing verify cheythu. Rider assignment-um dispatch-um baaki aanu.','Packing പരിശോധന പൂർത്തിയായി. റൈഡറെ നിയോഗിക്കാനും അയയ്ക്കാനും ബാക്കിയുണ്ട്.']));
  if(revision && user.role!=='rider') sentence.push(l(lang,['Current revision','Ippozhathe revision','നിലവിലെ പതിപ്പ്'])+' '+order.revision+'. '+
    (state.needsAck?l(lang,['Production acknowledgment pending.','Production acknowledgment baaki aanu.','Production സ്ഥിരീകരണം ബാക്കിയുണ്ട്.']):'')+
    (order.cake_revision?' '+order.cake_revision:''));
  if(stage && (status!=='assigned' || timeIST(state.dispatch?.assignedAt)))
    sentence.push(l(lang,['Next action','Adutha step','അടുത്ത നടപടി'])+' · '+stage.join(' · '));
  const links=[link(user.role==='rider'?'Open Order':order.number,'order:'+order.id)];
  if(status==='verified' && state.type==='delivery' && ['admin','packing'].includes(user.role))
    links.push(link('Assign Rider','dispatch:'+order.id));
  if (stage && stage[1]!=='Assign Rider'
      && !(user.role==='admin' && stage[1]==='Record preparation') && (user.role==='admin' || {'Packing':'packing','Production':'production','Delivery Rider':'rider'}[stage[0]]===user.role)
      && (status!=='assigned' || timeIST(state.dispatch?.assignedAt))) links.push(link(stage[1],'order:'+order.id,stage[1]));
  return {text:sentence.join('\n'),links,orderId:order.id,orderNumber:order.number};
}

function closingProposal(question, current) {
  const match=question.match(/(?:\b|^)([01]?\d|2[0-3]):([0-5]\d)(?:\s*([ap])\.?m\.?)?/i);
  if(!match) return null;
  let hour=Number(match[1]);
  if(match[3]) {
    if(hour<1 || hour>12) return null;
    hour=hour%12+(match[3].toLowerCase()==='p'?12:0);
  }
  const closing=String(hour%12||12)+':'+match[2]+' '+(hour>=12?'PM':'AM');
  const time='(?:[01]?\\d|2[0-3])(?::[0-5]\\d)?(?:\\s*[AP]M)?';
  const normal=current.match(new RegExp('^('+time+')\\s*(?:to|[-–—])\\s*'+time+'$','i'));
  return {closing,hours:normal ? normal[1]+' to '+closing : (!current || /^Closes at /i.test(current)) ? 'Closes at '+closing : null};
}

function genericAnswer(topic,lang) {
  const [examples,buttons]=guide[topic];
  return {text:l(lang,examples),links:buttons.map(([label,action])=>link(label,action)),mode:'built-in',topic};
}

async function readEzzuInput(request,env,validImage) {
  const type=request.headers.get('content-type') || '';
  if(!type.startsWith('multipart/form-data')) return {data:await body(request)};
  ensure(providerConfig(env).configured && providerConfig(env).images,'Screenshot help is unavailable.',415);
  const raw=await limitedBytes(request,1048576+49000);
  const form=await new Response(raw,{headers:{'Content-Type':type}}).formData().catch(()=>null);
  ensure(form,'Invalid screenshot request.');
  const metadata=form.get('data');
  ensure(typeof metadata==='string' && metadata.length<=45000,'Invalid screenshot question.');
  let data;
  try { data=JSON.parse(metadata); } catch { ensure(false,'Invalid screenshot question.'); }
  ensure(data && typeof data==='object' && !Array.isArray(data),'Invalid screenshot question.');
  const upload=form.get('screenshot');
  ensure(upload instanceof File && upload.size>0 && upload.size<=1048576,'Choose a screenshot up to 1 MB.',413);
  const bytes=new Uint8Array(await upload.arrayBuffer());
  ensure(validImage(bytes,upload.type),'Choose a PNG, JPEG or WebP screenshot.',415);
  return {data,image:{mimeType:upload.type,data:bytes.toBase64()}};
}

export async function askEzzu(request,env,user,validImage) {
  const input=await readEzzuInput(request,env,validImage);
  ensure(!input.data.accountId || input.data.accountId===user.id,'The signed-in account changed. Reopen the assistant.',409);
  const finish=async runtime=>{
    const answer=await (await buildAnswer(input,env,user,runtime)).json();
    const topic=answer.topic || (answer.orderId?'orderStatus':answer.settings?'hours':answer.mode==='grounded'?'grounded':
      ['gemini','live','unavailable'].includes(answer.mode)?'general':'other');
    if(answer.noFeedback)return answer;
    try {
      return {...answer,feedbackId:await trackEzzuReply(env.DB,user,topic)};
    } catch {
      // Optional feedback storage must not prevent a live answer from reaching the user.
      return answer;
    }
  };
  if(!request.headers.get('accept')?.includes('application/x-ndjson')) return output(await finish({clientSignal:request.signal}));
  const encoder=new TextEncoder();
  const cancel=new AbortController();
  const clientSignal=AbortSignal.any([request.signal,cancel.signal]);
  const stream=new ReadableStream({
    async start(controller) {
      const send=frame=>{if(!clientSignal.aborted) controller.enqueue(encoder.encode(JSON.stringify(frame)+'\n'));};
      try {
        const result=await finish({clientSignal,onText:delta=>send({delta})});
        send({result});
      } catch(error) {
        send({error:error.status && error.status<500?error.message:'The assistant couldn’t finish the reply.',status:error.status||500});
      } finally {
        if(!clientSignal.aborted) controller.close();
      }
    },
    cancel(){cancel.abort();}
  });
  return new Response(stream,{headers:{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store'}});
}

async function buildAnswer({data,image},env,user,runtime) {
  const question=textField(data.question,600,true);
  const lang=language(question);
  const local = (text,links=[],extra={}) => output({text:l(lang,text),links,mode:'local',...extra});
  if (containsSecret(question)) return local(['Please keep credentials private. Ask about password recovery instead.',
    'Credentials private aayi vekkanam. Password recovery steps chodikkam.',
    'രഹസ്യ വിവരങ്ങൾ പങ്കിടരുത്. പാസ്‌വേഡ് വീണ്ടെടുക്കാനുള്ള മാർഗം ചോദിക്കാം.'],[],{noFeedback:true});
  const q=question.toLowerCase();
  const admin=user.role==='admin';
  const searchId=value=>typeof value==='string' && /^[\w-]{1,80}$/.test(value)?value:'';
  const scope={branch:searchId(data.branch),brand:searchId(data.brand),counter:searchId(data.counter)};
  const reference=question.match(/\bAC-[A-Z0-9]{4,16}\b|#\d{4,12}|\border\s+\d{4,12}\b/i)?.[0]?.toUpperCase().replace(/^(#|ORDER\s+)/,'AC-');
  const live=(result)=>output({mode:'local',...result});
  const historyQuestion=/\b(?:order history|timeline|last recorded|last saved event|handoff history)\b|ഓർഡർ ചരിത്രം/.test(q);
  const statusFollowup=/\b(?:status|dispatch\w*|order|handoff|history|timeline)\b|സ്ഥിതി|ഓർഡർ/.test(q);
  if(user.role==='controller'){
    const id=reference?'':identifier(data.orderId) || (statusFollowup?identifier(data.followupOrderId):'');
    return live(await controllerAnswer(env,user,q,lang,{id,number:reference||''}));
  }
  const queue=queueIntent(q,user.role);
  if(queue && !reference && !/this order|that order|ഈ ഓർഡർ/.test(q))
    return live(await queueAnswer(env.DB,user,scope,queue,lang));
  if(!reference && /ready stock|cake stock|stock batch|സ്റ്റോക്ക്/.test(q) &&
    /how many|available|quantity|show|list|ethra|എത്ര/.test(q) && !/reserve|release|\bhow (?:do|can|to)\b/.test(q))
    return live(await stockAnswer(env.DB,user,scope,lang));
  if(/\b(?:app health|website health|order sync|open problem reports)\b/.test(q))
    return local(['Website health and Order Sync are available in Control Centre.'],[queueLinks[user.role]]);
  if(image) {
    const answer=await askProvider(env,user,{question,image,lang,clientSignal:runtime.clientSignal});
    return local(answer.state==='connected'?[answer.text]:['Screenshot help is unavailable. You can attach the image to a problem report.'],
      [link('Report a Problem','ask-report')],{mode:answer.state==='connected'?'gemini':'unavailable',...(user.role==='admin'?{providerStatus:answer.state,providerDiagnostic:answer.diagnostic}:{}),topic:'problem'});
  }
  const handbookReply=entry=>local([entry.text],entry.links,{topic:'handbook',helpKey:entry.key});
  const guideIndex=appHandbook(user.role,{question:q,key:data.helpKey,browseOnly:true});
  if(guideIndex) return handbookReply(guideIndex);
  if(typeof data.helpKey==='string') return local([
    'That guide isn’t available in your workspace. Open App guide to see your topics.',
    'Aa guide ningalude workspace-il illa. App guide-il ningalude topics kaanam.',
    'ആ ഗൈഡ് ഈ വർക്ക്‌സ്‌പേസിൽ ലഭ്യമല്ല. ലഭ്യമായ വിഷയങ്ങൾ App guide-ൽ കാണാം.'
  ],[link('App guide','ask-guide')],{topic:'handbook'});
  const field=fieldGuide(q,data,user.role);
  if(field) return local([field.text],field.links,{topic:'forms'});
  if(asksAboutAccadio(q)) return local(workspaceIntro,[link(...workspaceStart[user.role])],{topic:'intro'});
  const referenceNote=businessKnowledge(q);
  if(referenceNote) return local(referenceNote,[],{topic:'handbook'});
  const intent=publicIntent(q);
  if(intent && !/\b(?:order|invoice|customer|staff)\s*(?:#|number|id|details|phone|address)/i.test(q)) {
    const {rows,site,profile}=await officialAnswer(env.DB,user,intent);
    const sources=rows.map(row=>({url:row.url,label:row.title}));
    if(!rows.length) {
      if(site) sources.push({url:site.href,label:'Official ACCADIO website'});
      if(profile) sources.push({url:profile.href,label:'Approved ACCADIO Instagram profile'});
      return local(['I don’t have current approved information for that. You can check the official links below if they’re available. 💚',
        'Ithinu current approved information illa. Official link undenkil athu check cheyyuka. 💚',
        'ഇതിന് നിലവിലെ അംഗീകൃത വിവരം ലഭ്യമല്ല. ലഭ്യമെങ്കിൽ ഔദ്യോഗിക ലിങ്ക് പരിശോധിക്കാം. 💚'],[],{topic:'sources',sources});
    }
    const entries=rows.map(row=>row.excerpt+'\n'+row.title+' · '+row.published_on+(row.expires_on?' · '+l(lang,['Valid through','Valid until','കാലാവധി'])+' '+row.expires_on:''));
    if(new Set(rows.map(row=>row.excerpt)).size>1) entries.push(l(lang,[
      'These sources give different details. I can’t confirm a single current answer from them.',
      'Sources-il details different aanu. Oru current answer confirm cheyyan pattiyilla.',
      'സ്രോതസ്സുകളിൽ വ്യത്യസ്ത വിവരങ്ങളാണ്. ഒരൊറ്റ നിലവിലെ ഉത്തരം സ്ഥിരീകരിക്കാനായില്ല.'
    ]));
    return output({text:entries.join('\n\n'),links:[],sources,mode:'official',topic:'sources'});
  }
  if(/(?:practice|walkthrough|try a test) (?:walkthrough|first|an? |my )?|പരിശീലനം/.test(q)) {
    if(!user.demo) return local(['Practice walkthroughs are available in the isolated Test workspace. 💚',
      'Practice walkthrough Test workspace-il aanu. 💚','പരിശീലനം Test workspace-ൽ ലഭ്യമാണ്. 💚'],[],{topic:'practice'});
    const packing=admin || user.role==='packing';
    let steps=['1. Open Production Sheet and accept a submitted test order.\n2. Assign a maker.\n3. Use Record preparation for each cake line.',link('Production Sheet','nav:orders')];
    if(user.role==='rider') steps=['1. In My Shift, select the test phone and vehicle.\n2. Open an assigned test delivery in My Deliveries.\n3. Select Accept pickup. The next step appears on the order.',link('My Deliveries','nav:delivery')];
    if(packing) steps=/stock|reserv/.test(q)?['1. Open Ready Stock and choose a matching batch.\n2. Select Reserve for Order, choose a test order and line, then review the quantity.',link('Ready Stock','nav:stock')]:
      /rider|handover|dispatch/.test(q)?['1. Record the packing checks, then select Verify packing.\n2. Select Assign Rider and Send to Delivery.\n3. In the test Rider workspace, confirm the order is in My Deliveries.',link(admin?'Delivery':'Dispatch','nav:'+(admin?'delivery':'dispatch'))]:
      ['1. Select New order and add at least one cake line.\n2. Review the booking and submit it to Production.\n3. Check that it appears in Production Sheet.',link('New order','new')];
    return output({text:'Test workspace practice ✨\n'+steps[0],links:[steps[1]],mode:'local',topic:'practice'});
  }
  if(/password|reset token|api key|session secret|പാസ്‌?വേഡ്|പാസ്‌?വേർഡ്|password hash|bearer\s/i.test(q))
    return output(genericAnswer(admin&&/staff|reset|employee|rider|password of|password for/.test(q)?'reset':'account',lang));
  if(/switch workspace|inspect .*queue|view .*workspace/.test(q))
    return local(['Open the work area from your menu to see the records available to your own account.',
      'Ningalude account-il kaanaan pattunna records menu-il ninnum thurakkuka.',
      'നിങ്ങളുടെ അക്കൗണ്ടിന് ലഭ്യമായ രേഖകൾ മെനുവിൽ നിന്ന് തുറക്കുക.'],
      [link(...workspaceStart[user.role])]);
  if(!admin && /direct company upi|daily clos|staff access|closing balance/.test(q))
    return local(['That workspace information is available to Admin/Owner.','Aa workspace information Admin/Owner-inu aanu.',
      'ആ വർക്ക്‌സ്‌പേസ് വിവരം Admin/Owner-ന് ലഭ്യമാണ്.'],[],{topic:'admin'});
  if(admin && /staff.*(?:access|permission|role)|(?:change|edit|assign).*\b(?:permissions?|staff role)\b/.test(q))
    return output(genericAnswer('access',lang));
  const documents=/\b(?:view|open|download|print|show) (?:the |this |my |its )?(?:invoice|pdf)\b|ഇൻവോയ്സ്/.test(q);
  const payment=/payment (?:verification|status)|(?:verification|status) of (?:the )?payment|balance (?:due|for this order)|(?:payment|customer|order|closing) balance|amount (?:due|to collect)|paid|pending payment|cash (?:held|to hand over)|(?:the|this|its) payment|ബാക്കി|പണം/.test(q);
  const followup=/why.{0,30}(?:reach|arrived|submitted).{0,20}production|why.{0,38}\brider\b.{0,22}(?:see|receive|find)|\b(?:this|that|same) order\b|(?:where|when|who).{0,35}(?:handling|handles|stuck|order|go next)|(?:reached|reach|gone to) the rider|\b(?:next action|next step|status|acknowledg\w*|revision|dispatch\w*|eppol|eppo|cake message|maariyo|aaru|ippo)\b|അടുത്ത നടപടി|ആരാണ്|മാറി|സ്ഥിതി|ഈ ഓർഡർ/.test(q) || payment || documents || historyQuestion;
  const thread=identifier(data.followupOrderId);
  const page=identifier(data.orderId);
  const id=followup && !/this order|ഈ ഓർഡർ/.test(q) ? thread || page : page || thread;
  const {branch,brand,counter}=scope;
  const completedOnly=/deliver(?:ed|y)|complet(?:ed|e)|പൂർത്തി/.test(q);
  if(!reference && !/this order|that order|ഈ ഓർഡർ/.test(q) && /payments?|പണം/.test(q) &&
    /awaiting (?:payment )?verif|pending (?:payment )?verif|waiting for (?:payment )?verif|payments? (?:to verify|awaiting|pending)|സ്ഥിരീകര/.test(q)) {
    const destination=link('Receivables & Cash','nav:cash');
    if(!admin) return local(['Payment verification is an Admin view.',
      'Payment verification Admin view aanu.','പണമടവ് സ്ഥിരീകരണം Admin കാഴ്ചയിലാണ്.'],[queueLinks[user.role]]);
    let rows;
    try {
      rows=await ezzuPendingVerification(env.DB,user,{branch,brand,counter,completedOnly});
    } catch {
      return live(unavailableRecords(lang,destination,false));
    }
    if(!rows.length) return local(['No payments are awaiting verification in this view.',
      'Ee view-il verify cheyyenda payments illa.','ഈ കാഴ്ചയിൽ സ്ഥിരീകരിക്കാനുള്ള പണമടവുകളില്ല.'],[destination],{recordSource:true});
    const count=rows[0].total_orders;
    const heading=l(lang,[count+(completedOnly?' completed or delivered':'')+' orders have payments awaiting verification.',
      count+' orders-inu payment verification baaki aanu.',count+' ഓർഡറുകളിൽ പണമടവ് സ്ഥിരീകരിക്കാനുണ്ട്.']);
    return live({text:[heading,...rows.map(row=>row.number+' · '+row.branch_name+' · '+row.pending)].join('\n'),
      links:[destination,...rows.map(row=>link('Open Order '+row.number,'order:'+row.id,'Payments & settlement'))],
      topic:'adminCash',recordSource:true});
  }
  const lookup=(next=false,money=false,foundId=id)=>ezzuOrder(env.DB,user,{id:reference?'':foundId,number:reference,
    branch:next || reference ? branch : '',brand:next || reference ? brand : '',counter:next || reference ? counter : '',next,money});
  const orderChoice=matches=>local(['I found more than one order with that number. Which branch’s order do you mean?',
    'Ee numberinu onnile kooduthal orders undu. Ethu branch aanu?',
    'ഈ നമ്പറിൽ ഒന്നിലധികം ഓർഡറുകൾ കണ്ടെത്തി. ഏത് ബ്രാഞ്ചിലെ ഓർഡറാണ്?'],
    matches.map(match=>link(match.number+' · '+match.branch_name,'ask-order:'+match.id)),{topic:'orderStatus'});
  if(/report a problem|report (a )?bug|bug report|പ്രശ്നം റിപ്പോർട്ട്/.test(q)) {
    const order=(page||reference) && await lookup(false,false,page);
    if(order?.matches) return orderChoice(order.matches);
    if((page||reference) && !order) return local(noRecord,[],{clearOrder:true});
    const screen=/^[a-z-]{1,32}$/.test(data.screen??'') ? data.screen : 'workspace';
    const detail=question.match(/^(?:report a problem|report (?:a )?bug)\s*[:\-–]\s*(.{1,400})$/i)?.[1];
    const draft=[detail,'Screen: '+(screen||'workspace'),order&&'Order: '+order.number].filter(Boolean).join('\n');
    return local(['Review the draft and add a screenshot if needed. The app gives you a ticket after submission.',
      'Draft review cheyyuka. Venamenkil screenshot add cheyyam. Submit kazhinjal ticket kittum.',
      'കരട് പരിശോധിച്ച് ആവശ്യമെങ്കിൽ സ്ക്രീൻഷോട്ട് ചേർക്കുക. സമർപ്പിച്ച ശേഷം ടിക്കറ്റ് ലഭിക്കും.'],[link('Report a Problem','report')],{draft,orderId:order?.id,orderNumber:order?.number,topic:'problem'});
  }
  if(/closing time|close at|closing hours|opening hours|close cheyy|അടയ്ക്കുന്ന സമയം|അടയ്ക്കാനുള്ള സമയം/.test(q)) {
    if(!admin) return local(['Only Admin/Owner can review changes to branch hours.','Branch hours Admin/Owner maathram maattam.','ബ്രാഞ്ച് സമയം Admin/Owner-ന് മാത്രമേ മാറ്റാനാകൂ.']);
    const recordBranch=typeof data.recordBranch==='string' && /^[\w-]{1,80}$/.test(data.recordBranch)?data.recordBranch:'';
    const authorised=await ezzuBranches(env.DB,user,branch || recordBranch);
    const target=authorised.length===1?authorised[0]:authorised.find(item=>q.includes(item.name.toLowerCase()));
    const proposed=/change|update|set|edit|maatt|മാറ്റ/.test(q);
    if(!target) {
      if(!authorised.length) return local(['I couldn’t verify branch settings for this view.'],[link('Business Settings','nav:settings')],{topic:'hours'});
      if(!proposed) return local([authorised.map(item=>item.name+' · '+(item.opening_hours||'No saved hours')).join('\n')],
        [link('Business Settings','nav:settings')],{topic:'hours'});
      return local(['Which authorised branch should I prepare this change for?'],
        authorised.slice(0,12).map(item=>link(item.name,'ask-branch:'+item.id)),{topic:'hours',branchQuestion:question});
    }
    const proposal=closingProposal(question,target.opening_hours);
    if(!proposal && !/change|update|set|edit|maatt|മാറ്റ/.test(q))
      return local(['Saved branch hours','Save cheytha branch hours','സൂക്ഷിച്ച ബ്രാഞ്ച് സമയം'].map(label=>target.name+'\n'+label+' · '+(target.opening_hours||'—')),
        [link('Business Settings','nav:settings')],{topic:'hours'});
    if(!proposal) return local(['Include the proposed time, for example 11:30 PM.','Puthiya time parayuka. Example: 11:30 PM.','പുതിയ സമയം നൽകുക. ഉദാഹരണം 11:30 PM.']);
    const summary=l(lang,['Current hours','Ippozhathe hours','നിലവിലെ സമയം'])+' · '+(target.opening_hours || '—')+'\n'+
      l(lang,['Proposed closing time','Puthiya closing time','നിർദ്ദേശിച്ച അടയ്ക്കുന്ന സമയം'])+' · '+proposal.closing;
    return local([target.name+'\n'+summary+'\nReview the branch form and select Save to apply the change.',
      target.name+'\n'+summary+'\nBranch form review cheythu Save click cheyyuka.',
      target.name+'\n'+summary+'\nബ്രാഞ്ച് ഫോം പരിശോധിച്ച് Save തിരഞ്ഞെടുക്കുക.'],
    [link('Business Settings','branch-review')],{settings:{id:target.id,current:target.opening_hours,proposed:proposal.hours}});
  }
  if(/codex|redesign|new feature/.test(q)) {
    const drafted=reference || /\b(?:customer|staff|rider) (?:names?|details|phone|address)/i.test(question) ? null :
      await askProvider(env,user,{question,history:data.history,task:true,clientSignal:runtime.clientSignal});
    return local(['Copy this task into Codex and add any examples or acceptance criteria.',
    'Ee task Codex-il copy cheythu example-um checks-um add cheyyuka.','ടാസ്ക് Codex-ലേക്ക് പകർത്തി ഉദാഹരണങ്ങളും പരിശോധനകളും ചേർക്കുക.'],[],
    {codex:drafted?.text || 'Update the existing ACCADIO app on its working branch.\nRequest: '+question+
      '\nReuse existing permissions and screens. Verify the change in the test workspace.',topic:'codex'});
  }
  if(/cancel (?:the |this |an? )?(?:booking|order)|cancellation/.test(q) && (admin || user.role==='packing')) {
    const order=(id||reference) && await lookup();
    if(order?.matches) return orderChoice(order.matches);
    if((id||reference) && !order) return local(noRecord);
    return local(['Open the source order. If Cancel booking is available under More, review the order and enter a reason there. Ask Admin to review orders already in progress.',
      'Order thurakkuka. More-il Cancel booking undenkil order check cheythu reason enter cheyyuka. Work thudangiya order Admin review cheyyanam.',
      'ഓർഡർ തുറക്കുക. More-ൽ Cancel booking ഉണ്ടെങ്കിൽ ഓർഡർ പരിശോധിച്ച് കാരണം നൽകുക. ജോലി തുടങ്ങിയ ഓർഡറുകൾ Admin പരിശോധിക്കണം.'],
    order?[link(order.number,'order:'+order.id)]:[link(admin?'Orders':'Order Queue','nav:orders')],{orderId:order?.id});
  }
  const myNext=user.role==='rider' && !reference && /next.*deliver|deliver.*etha|ente.*delivery|അടുത്ത.*ഡെലിവറി/.test(q);
  const howTo=/\bhow (do|can|to)\b|engane|എങ്ങനെ/.test(q) && !reference;
  const shiftQuestion=user.role==='rider' && /\b(?:my shift|active shift|(?:start|end) (?:my |a |the )?shift|phone selection|vehicle selection|(?:choose|select) (?:a |the |my )?(?:company )?(?:phone|vehicle))\b|ഷിഫ്റ്റ്/.test(q);
  const dispatchTime=/has (?:it|this order) been dispatched|was (?:it|this order) dispatched|when.{0,20}dispatch|dispatch.{0,15}(?:time|eppol|eppo)|എപ്പോൾ.{0,20}അയ/.test(q);
  if(dispatchTime && !id && !reference) return local(['Which order? Open it or send its order number.',
    'Ethu order aanu? Order thurakkuka allenkil number ayakkuka.',
    'ഏത് ഓർഡർ? അത് തുറക്കുക അല്ലെങ്കിൽ ഓർഡർ നമ്പർ അയയ്ക്കുക.'],
    user.role==='rider'?[link('My Deliveries','nav:delivery')]:[link(workspaceStart[user.role][0],workspaceStart[user.role][1])]);
  if((id && !howTo && !shiftQuestion && followup && !/daily clos|direct company upi/.test(q)) || reference || myNext) {
    let order;
    try {
      order=await lookup(myNext,myNext || payment && user.role!=='production');
    } catch {
      return live(unavailableRecords(lang,queueLinks[user.role]));
    }
    if(order?.matches) return orderChoice(order.matches);
    if(!order) return local(myNext ? ['No active delivery is assigned to you.','Ningalkku active delivery assign cheythittilla.','നിങ്ങൾക്ക് സജീവ ഡെലിവറി നിയോഗിച്ചിട്ടില്ല.'] : noRecord,[],{clearOrder:true});
    const answer=describeOrder(order,user,lang,/revision|message|maariyo|മാറി/.test(q));
    if(historyQuestion) {
      let events;
      try {
        events=await ezzuHistory(env.DB,user,order);
      } catch {
        return live(unavailableRecords(lang,queueLinks[user.role],false));
      }
      const heading=l(lang,['Order History','Order History','ഓർഡർ ചരിത്രം'])+' · '+order.number;
      return live({...answer,recordSource:true,text:events.length?[heading,...events.map(event=>
        (actions[event.action]||event.action.replaceAll('_',' '))+' · '+timeIST(event.at))].join('\n'):
        heading+'\n'+l(lang,['No recorded events in your view.','Ee view-il events record cheythittilla.','ഈ കാഴ്ചയിൽ രേഖപ്പെടുത്തിയ സംഭവങ്ങളില്ല.'])});
    }
    if(dispatchTime && order.state.type==='delivery') {
      const confirmed=timeIST(order.state.dispatch?.assignedAt);
      return local((confirmed?[
        'The current rider dispatch was confirmed at ', 'Ippozhathe rider dispatch confirm cheythathu ', 'നിലവിലെ റൈഡർ ഡിസ്‌പാച്ച് സ്ഥിരീകരിച്ചത് '
      ]:[
        'I couldn’t verify a rider dispatch time for ', 'Rider dispatch time verify cheyyan pattiyilla: ', 'റൈഡർ ഡിസ്‌പാച്ച് സമയം സ്ഥിരീകരിക്കാനായില്ല: '
      ]).map(message=>message+(confirmed?confirmed+' · ':'')+order.number+'.'),answer.links,
      {orderId:order.id,orderNumber:order.number});
    }
    if(documents) {
      const allowed=user.role!=='production' && Boolean(order.issued_invoice);
      return local(allowed?['The issued invoice is available.','Issued invoice available aanu.','ഇൻവോയ്സ് ലഭ്യമാണ്.']:
        ['I can’t confirm an issued invoice in your view.','Ee view-il issued invoice confirm cheyyan pattiyilla.','ഈ കാഴ്ചയിൽ ഇൻവോയ്സ് സ്ഥിരീകരിക്കാനായില്ല.'],
        allowed?[link('View Invoice','invoice:'+order.id),link('Download PDF','invoice-pdf:'+order.id)]:answer.links.slice(0,1),
        {orderId:order.id,orderNumber:order.number,topic:'documents'});
    }
    if(order.money) {
      if(payment && user.role==='admin') answer.text+='\n'+(order.pending_verification?
        l(lang,['Payment awaiting verification','Payment verify cheyyan baaki','പണമടവ് സ്ഥിരീകരിക്കാനുണ്ട്']):
        l(lang,['No recorded payments awaiting verification','Verify cheyyenda payment record illa','സ്ഥിരീകരിക്കാനുള്ള പണമടവ് രേഖകളില്ല']));
      const amounts=[[['Verified payments','Verify cheytha payments','സ്ഥിരീകരിച്ച പണമടവുകൾ'],order.money.verified],
        [['Balance due','Baaki','അടയ്ക്കാനുള്ള തുക'],order.money.due]];
      if(user.role==='rider') amounts.push([['Your verified cash awaiting handover','Ningal handover cheyyenda verified cash','നിങ്ങൾ കൈമാറാനുള്ള സ്ഥിരീകരിച്ച പണം'],order.money.cashHeld]);
      if(order.money.due>order.money.pending && !['cancelled','returned'].includes(order.status)
          && (user.role!=='rider' || order.state.dispatch?.pickedUpAt))
        answer.links.push(link('+ Record Payment','order:'+order.id,'+ Record Payment'));
      if(user.role==='rider' && order.money.cashHeld>order.money.pendingSettlement)
        answer.links.push(link('Report cash handover','order:'+order.id,'Report cash handover'));
      answer.text+='\n'+amounts.map(([labels,amount])=>l(lang,labels)+' · '+currency.format(amount/100)).join('\n');
    }
    return output({...answer,mode:'local'});
  }
  if(historyQuestion) return local(['Open an order or give me its order number to look up its history.',
    'Order thurakkuka allenkil order number parayuka.','ചരിത്രം പരിശോധിക്കാൻ ഓർഡർ തുറക്കുക അല്ലെങ്കിൽ നമ്പർ നൽകുക.'],[queueLinks[user.role]]);
  if(shiftQuestion && !howTo) {
    const active=await query(env.DB,`SELECT p.label AS phone,v.label AS vehicle,s.started_at FROM rider_shifts s
      JOIN shift_assets p ON p.id=s.phone_id JOIN shift_assets v ON v.id=s.vehicle_id
      WHERE s.rider_id=? AND s.ended_at IS NULL LIMIT 1`,user.id).first();
    if(active) return local(
      [ 'Active shift','Shift active aanu','ഷിഫ്റ്റ് സജീവമാണ്' ].map(message=>message+' · '+timeIST(active.started_at)+'\n'+active.phone+' · '+active.vehicle),
      [link('My Shift','nav:shift')]);
  }
  if(admin && !reference && /direct company upi|rider cash|unsettled cash/.test(q) && !howTo) {
    const brand=typeof data.brand==='string' && /^[\w-]{1,80}$/.test(data.brand) ? data.brand : '';
    const summary=await ezzuLedgerSummary(env.DB,user,branch,brand);
    const upi=l(lang,['Verified direct company UPI today','Innathe verified company UPI','ഇന്നത്തെ സ്ഥിരീകരിച്ച കമ്പനി UPI']);
    const cash=l(lang,['Verified rider cash awaiting handover','Handover cheyyanulla verified rider cash','കൈമാറാനുള്ള സ്ഥിരീകരിച്ച റൈഡർ പണം']);
    const rows=summary.rows.length?summary.rows:[{branch:'',directUpi:0,riderCash:0}];
    const lines=rows.map(row=>[row.branch,upi+' · '+currency.format(row.directUpi/100),cash+' · '+currency.format(row.riderCash/100)].filter(Boolean).join('\n'));
    return output({text:summary.today+' IST\n'+lines.join('\n\n'),
      links:[link('Receivables & Cash','nav:cash')],topic:'adminCash',mode:'local'});
  }
  if(admin && !reference && /daily clos|direct company upi|closing balance/.test(q)) return local([
    'Use Receivables & Cash for outstanding balances and rider handovers. Open Reports & Analytics for totals by date, brand and branch.',
    'Balance-um rider handover-um Receivables & Cash-il nokkuka. Date, brand, branch totals Reports & Analytics-il kaanam.',
    'കുടിശ്ശികയും റൈഡർ കൈമാറ്റവും Receivables & Cash-ൽ പരിശോധിക്കാം. തീയതി, ബ്രാൻഡ്, ബ്രാഞ്ച് കണക്കുകൾ Reports & Analytics-ൽ ലഭ്യമാണ്.'
  ],[link('Receivables & Cash','nav:cash'),link('Reports & Analytics','nav:reports')],{topic:'adminCash'});
  if(admin && !reference && /\b(?:reports & analytics|analytics|(?:view|open|filter|export) (?:the )?reports?)\b|റിപ്പോർട്ട്|റിപ്പോര്‍ട്ട്/.test(q)) return local([
    'Open Reports & Analytics. Use the date, brand and branch filters to review the operations you can access.',
    'Reports & Analytics thurakkuka. Access ulla operations nokkan date, brand, branch filter use cheyyuka.',
    'Reports & Analytics തുറക്കുക. അനുമതിയുള്ള കണക്കുകൾ കാണാൻ തീയതി, ബ്രാൻഡ്, ബ്രാഞ്ച് ഫിൽട്ടറുകൾ ഉപയോഗിക്കുക.'
  ],[link('Reports & Analytics','nav:reports')],{helpKey:'reports',topic:'handbook'});
  const stock=/ready stock|stock batch|reserve (?:for (?:an? )?order|a |cake|stock)|സ്റ്റോക്ക്/.test(q);
  const pageHelp=/how do i use this page|what (?:should|can) i do next|help with this (?:page|screen)|ഈ പേജ്/.test(q);
  if(pageHelp) {
    const indexed=pageGuide(data.screen,user.role);
    if(indexed) return local([indexed.text],indexed.links,{topic:'forms',helpKey:data.screen});
  }
  if(/why.{0,30}(?:reach|arrived|submitted).{0,20}production/.test(q) && !page && !thread) {
    const indexed=pageGuide('orders',user.role);
    return local(['Open the order first so I can verify its handoff. Save unfinished draft keeps the booking out of Production.'],
      indexed?.links || [],{topic:'orderStatus'});
  }
  if(/^(?:open|show) (?:the )?dispatch(?: queue)?[?.!]*$/.test(q)) {
    const allowed=admin || user.role==='packing';
    return local(allowed?['Open the delivery queue to review verified orders.','Verify cheytha orders nokkan delivery queue thurakkuka.',
      'സ്ഥിരീകരിച്ച ഓർഡറുകൾക്കായി ഡെലിവറി ക്യൂ തുറക്കൂ.']:['Dispatch is handled by Packing.','Dispatch Packing aanu handle cheyyunnathu.','ഓർഡർ അയയ്ക്കുന്നത് Packing ആണ്.'],
      allowed?[link(admin?'Delivery':'Dispatch','nav:'+(admin?'delivery':'dispatch'))]:[],{topic:'packing'});
  }
  if(documents) {
    const authorized=admin || user.role==='packing';
    return local(['Open an authorised order to check its issued invoice.','Access ulla order thurannu invoice nokkuka.',
      'അനുമതിയുള്ള ഓർഡർ തുറന്ന് ഇൻവോയ്സ് പരിശോധിക്കൂ.'],
      authorized?[link('Invoice report','nav:invoices')]:user.role==='rider'?[link('My Deliveries','nav:delivery')]:[],{topic:'documents'});
  }
  if((admin || user.role==='packing') && /branch transfer|branch order|design photo|icing message|inscription|advance payment/.test(q)) {
    const transfer=/branch/.test(q);
    const answer=transfer?['Open Branch Orders to book a transfer and review dispatch and receipt.','Transfer book cheyyan Branch Orders thurakkuka.',
      'ട്രാൻസ്ഫർ ബുക്ക് ചെയ്യാൻ Branch Orders തുറക്കുക.']:['Use Inscription and Advance payment while booking. After saving the draft, use Attach design photo.',
      'Booking-il Inscription-um Advance payment-um use cheyyuka. Draft save cheythittu Attach design photo.',
      'ബുക്കിങ്ങിൽ Inscription, Advance payment ഉപയോഗിക്കൂ. കരട് സൂക്ഷിച്ച ശേഷം Attach design photo തിരഞ്ഞെടുക്കൂ.'];
    return local(answer,transfer?[link(admin?'Orders':'Branch Orders','nav:'+(admin?'orders':'branch'))]:[link('New order','new')],{topic:'order'});
  }
  const workflow=workflowGuide(q,user.role);
  if(workflow) return local([workflow.text],workflow.links,{topic:'forms'});
  const guideMatch=appHandbook(user.role,{question:q,previous:data.previousHelp});
  if(guideMatch) return handbookReply(guideMatch);
  if(/\b(?:business settings|staff access|switch workspace|tv mode|rider shifts|receivables)\b/.test(q) && !admin) return local([
    'That page belongs to the Admin workspace. Open App guide for the tools available to your role.',
    'Aa page Admin workspace-il aanu. Ningalude role-inulla tools App guide-il kaanam.',
    'ആ സ്ക്രീൻ Admin വർക്ക്‌സ്‌പേസിലാണ്. നിങ്ങളുടെ റോളിന് ലഭ്യമായ ടൂളുകൾ App guide-ൽ കാണാം.'
  ],[link('App guide','ask-guide')],{topic:'handbook'});
  const workHelp=pageHelp || stock || /\b(?:accadio|production sheet|packing checks|new order|book(?:ing)? (?:a |an )?order|record preparation|ready to pack|mark ready|my account|account settings|my shift|my deliveries|staff access|invoice report|cash handover|settlement|existing order|business settings|order queue|verify packing|assign (?:a |the )?rider)\b|കേക്ക് എങ്ങനെ തയ്യാറാക്കാം|record (?:cash|payment)|cash.{0,30}record|പണം രേഖ/.test(q);
  if(!workHelp && !shiftQuestion) {
    const search=publicSearch(question);
    if(!search && /^(?:search (?:the web|for)|look up )|(?:latest|current|today's) (?:weather|headlines|news|price|score|exchange rate|information)|(?:weather|news) today/i.test(question))
      return local(['I can ground public weather and news questions when Google Search is enabled. Try “Weather in Kochi” or “Latest news about Kerala”.',
        'Google Search enabled aanenkil public weather-um news-um nokkam. “Weather in Kochi” try cheyyuka.',
        'Google Search ലഭ്യമാകുമ്പോൾ കാലാവസ്ഥയും വാർത്തകളും പരിശോധിക്കാം. “Weather in Kochi” എന്ന് ചോദിക്കൂ.']);
    if(!search && /\b(?:customer|staff|rider) (?:names?|details|phone|address)|\binvoice (?:number|details)|\b(?:AC|demo)-[a-z0-9-]+/i.test(question))
      return local(noRecord);
    const answer=await askProvider(env,user,{question,history:data.history,search,lang,...runtime});
    if(answer.state==='connected') return output({text:answer.text,sources:answer.sources,links:[],
      mode:search?'grounded':providerConfig(env).id==='gemini'?'gemini':'live',remember:!search});
    const unavailable=answer.state==='busy'?'The assistant is busy. Try again in a minute.':search?'I couldn’t verify this with Google Search.':'Live chat is unavailable. You can still search ACCADIO help.';
    return output({text:l(lang,[unavailable,'Live chat ippo available alla. ACCADIO help use cheyyam.',
      'തത്സമയ ചാറ്റ് ഇപ്പോൾ ലഭ്യമല്ല. ACCADIO സഹായം ഉപയോഗിക്കാം.']),
      links:[link('How do I use this page?','ask-page')],mode:'unavailable',...(user.role==='admin'?{providerStatus:answer.state,providerDiagnostic:answer.diagnostic}:{})});
  }
  const topic = (stock || pageHelp && data.screen==='stock') && user.role!=='rider' ? (user.role==='production'?'addStock':'stock') :
    /my account|account settings/.test(q)?'account':
    user.role==='rider' && (shiftQuestion || pageHelp && data.screen==='shift')?'shift':
    user.role==='packing' && (/book|new order|order entry/.test(q)||data.screen==='orders')?'order':
    admin && /cash|settlement|payment/.test(q)?'adminCash':
    user.role==='rider'?(/cash|payment|upi|handover|പണം/.test(q)?'cash':'shift'):user.role;
  return output(genericAnswer(topic,lang));
}
