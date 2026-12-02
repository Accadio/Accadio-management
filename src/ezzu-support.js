import { askProvider, providerConfig } from './ezzu-provider.js';
import { body, businessDate, ensure, output, query, textField } from './shared.js';
import { containsSecret, safeSource } from './ezzu-gemini.js';

const sourceTopics={
  about:'About ACCADIO',hours:'Public opening hours',contact:'Public contact details',
  products:'Product launches and menu',promotion:'Promotions and offers',announcement:'Announcements'
};
const feedbackTopics={
  order:'Order entry', packing:'Packing and dispatch', production:'Production and preparation',
  orderStatus:'Order status and handoff', stock:'Ready Stock',addStock:'Adding Ready Stock', shift:'Rider shift',
  cash:'Rider payments and handover',adminCash:'Receivables and settlements',admin:'Exceptions and settings',
  account:'My Account',reset:'Account recovery',access:'Staff access',inspect:'Workspace help',
  hours:'Changing branch hours',problem:'Problem reporting',general:'General questions',grounded:'Public web searches',
  forms:'Screen and form help',handbook:'ACCADIO app guide',intro:'About the ACCADIO app',sources:'Official ACCADIO sources',codex:'Codex requests',practice:'Practice walkthroughs',
  documents:'Invoices and documents',reports:'Reports and analytics',other:'Other ACCADIO help'
};

const adminOnly=user=>ensure(['admin','controller'].includes(user.role),'Admin access is required.',403);
const recent=()=>new Date(Date.now()-30*86400000).toISOString();
const date=(value,label)=>{
  const day=textField(value,10,true);
  const parsed=new Date(day);
  ensure(/^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(+parsed) && parsed.toISOString().slice(0,10)===day,'Enter a valid '+label+'.');
  return day;
};
const sameWebsite=(url,official)=>url.origin===official?.origin &&
  (official.pathname==='/' || url.pathname===official.pathname || url.pathname.startsWith(official.pathname.replace(/\/$/,'')+'/'));
const instagramHost=url=>['instagram.com','www.instagram.com'].includes(url.hostname) && !url.port;
const instagramProfile=url=>url && instagramHost(url) && /^\/(?!(?:p|reel|stories|explore|accounts)\/?$)[a-z0-9_.]{1,30}\/?$/i.test(url.pathname);
const profileKey=value=>safeSource(value)?.pathname.toLowerCase().replace(/\/$/,'') || '';
const instagramPost=url=>url && instagramHost(url) && /^\/(?:p|reel)\/[A-Za-z0-9_-]{4,30}\/?$/.test(url.pathname);
function sourceUrl(value) {
  const url=safeSource(textField(value,1500,true));
  ensure(url,'Enter a public HTTPS URL.');
  ensure(![...url.searchParams.keys()].some(key=>/token|secret|password|api[_-]?key/i.test(key)),'Remove credentials from the URL.');
  url.hash='';
  return url;
}
async function config(db,user) {
  return await query(db,'SELECT website,instagram FROM ezzu_public_config WHERE demo=?',user.demo).first() || {website:'',instagram:''};
}

export function publicIntent(question) {
  const official=/\b(?:accadio|official (?:website|instagram)|our (?:public|website|instagram)|your (?:bakery|website|instagram)|instagram (?:posts?|announcements?|offers?))\b|അക്കാഡിയോ|ഇൻസ്റ്റഗ്രാം/.test(question);
  const instagram=/instagram|ഇൻസ്റ്റഗ്രാം/.test(question);
  const website=/website|വെബ്‌സൈറ്റ്/.test(question);
  const topic=/(?:\b(?:offer|offers|promotion|promotions|discount|promo)\b|ഓഫർ)/.test(question)?'promotion':
    /announc|അറിയിപ്പ്/.test(question)?'announcement':
    /opening|closing|hours|open time|സമയം/.test(question)?'hours':
    /phone|address|contact|location|വിലാസം/.test(question)?'contact':
    /product|menu|launch|കേക്ക്/.test(question)?'products':'about';
  if(!official || /\b(?:change|edit|redesign|build|bug|codex|settings)\b/.test(question)
      || (!instagram && !website && topic==='about' && !/about|official|public/.test(question))) return null;
  return {topic,kind:instagram?'instagram':website?'website':''};
}

export async function officialAnswer(db,user,intent) {
  const official=await config(db,user);
  const site=safeSource(official.website);
  const profile=safeSource(official.instagram);
  const {results}=await query(db,`SELECT kind,topic,url,title,excerpt,published_on,expires_on,approved_profile
    FROM ezzu_public_sources WHERE demo=? AND (?='' OR kind=?) AND topic=? AND published_on<=? AND (expires_on IS NULL OR expires_on>=?)
    ORDER BY published_on DESC,rowid DESC LIMIT 15`,user.demo,intent.kind,intent.kind,intent.topic,businessDate(),businessDate()).all();
  const rows=results.filter(row=>{
    const url=safeSource(row.url);
    return row.kind==='website'?url && sameWebsite(url,site):Boolean(profile && instagramPost(url) && row.approved_profile===profileKey(official.instagram));
  }).slice(0,3);
  return {rows,site:intent.kind!=='instagram'?site:null,profile:intent.kind!=='website'?profile:null};
}

export async function ezzuSupport(request,env,user,path) {
  const {DB:db}=env;
  if(path==='/api/ezzu/feedback' && request.method==='POST') {
    const data=await body(request);
    ensure(['helpful','unresolved'].includes(data.vote),'Choose a feedback option.');
    const id=textField(data.id,36,true);
    const reply=await query(db,`UPDATE ezzu_reply_feedback SET vote=? WHERE id=? AND staff_id=? AND demo=? AND created_at>=? RETURNING id`,
      data.vote,id,user.id,user.demo,recent()).first();
    ensure(reply,'Ezzu reply not found.',404);
    return output({ok:true});
  }

  adminOnly(user);
  if(request.method==='GET') {
    const [sources,counts]=await db.batch([
      query(db,'SELECT * FROM ezzu_public_sources WHERE demo=? ORDER BY published_on DESC LIMIT 100',user.demo),
      query(db,`SELECT topic,role,COUNT(*) AS total,SUM(vote='helpful') AS helpful,SUM(vote='unresolved') AS unresolved
        FROM ezzu_reply_feedback WHERE demo=? AND created_at>=? GROUP BY topic,role ORDER BY total DESC,topic,role LIMIT 60`,user.demo,recent())
    ]);
    return output({official:await config(db,user),sources:sources.results,topics:sourceTopics,
      provider:providerConfig(env),
      recurring:counts.results.map(row=>({...row,label:feedbackTopics[row.topic] || feedbackTopics.other}))});
  }

  const data=await body(request);
  if(data.action==='test-provider') {
    const result=await askProvider(env,user,{question:'Reply with OK only.',clientSignal:request.signal});
    return output({state:result.state,diagnostic:result.diagnostic});
  }
  ensure(user.role==='admin','Admin access is required to edit public sources.',403);
  if(data.action==='configure') {
    const website=data.website ? sourceUrl(data.website) : null;
    const instagram=data.instagram ? sourceUrl(data.instagram) : null;
    if(instagram) ensure(instagramProfile(instagram),'Enter the verified Instagram profile URL.');
    if(website) ensure(!instagramHost(website),'Use the Instagram profile field for Instagram.');
    await query(db,`INSERT INTO ezzu_public_config(demo,website,instagram,updated_by) VALUES(?,?,?,?)
      ON CONFLICT(demo) DO UPDATE SET website=excluded.website,instagram=excluded.instagram,updated_by=excluded.updated_by`,
      user.demo,website?.href || '',instagram?.href || '',user.id).run();
    return output({ok:true});
  }
  if(data.action==='remove') {
    await query(db,'DELETE FROM ezzu_public_sources WHERE id=? AND demo=?',textField(data.id,36,true),user.demo).run();
    return output({ok:true});
  }
  ensure(data.action==='approve' && ['website','instagram'].includes(data.kind) && Object.hasOwn(sourceTopics,data.topic),'Choose a source and topic.');
  const official=await config(db,user);
  const url=sourceUrl(data.url);
  if(data.kind==='website') ensure(sameWebsite(url,safeSource(official.website)),'Use a page from the configured official website.');
  else ensure(official.instagram && instagramPost(url) && data.verified===true,'Confirm this post belongs to the configured verified Instagram profile.');
  const title=textField(data.title,90,true);
  const excerpt=textField(data.excerpt,800,true);
  ensure(!containsSecret(title+' '+excerpt),'Remove credentials from the public content.');
  const published=date(data.published,'publication date');
  const expiry=data.expires ? date(data.expires,'expiry date') : null;
  ensure(data.topic!=='promotion' || expiry,'Enter an expiry date for this promotion.');
  ensure(!expiry || expiry>=published,'Expiry must be on or after the publication date.');
  await query(db,`INSERT INTO ezzu_public_sources(id,demo,kind,topic,url,title,excerpt,published_on,expires_on,approved_profile,approved_by)
    VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(demo,url,topic) DO UPDATE SET title=excluded.title,excerpt=excluded.excerpt,
    published_on=excluded.published_on,expires_on=excluded.expires_on,approved_profile=excluded.approved_profile,approved_by=excluded.approved_by`,
    crypto.randomUUID(),user.demo,data.kind,data.topic,url.href,title,excerpt,published,expiry,data.kind==='instagram'?profileKey(official.instagram):'',user.id).run();
  return output({ok:true});
}

export async function trackEzzuReply(db,user,topic) {
  const id=crypto.randomUUID();
  const now=new Date();
  const statements=[query(db,'INSERT INTO ezzu_reply_feedback(id,staff_id,demo,role,topic,created_at) VALUES(?,?,?,?,?,?)',
    id,user.id,user.demo,user.role,Object.hasOwn(feedbackTopics,topic)?topic:'other',now.toISOString())];
  if(now.getUTCMinutes()===0) statements.push(query(db,'DELETE FROM ezzu_reply_feedback WHERE staff_id=? AND created_at<?',user.id,recent()));
  await db.batch(statements);
  return id;
}
