// Public search gets a server-written query. Neither chat history nor workspace data enters this request.
const cities = ['Kochi','Ernakulam','Kozhikode','Calicut','Thrissur','Thiruvananthapuram','Kannur','Kottayam','Alappuzha','Palakkad','Bengaluru','Chennai','Mumbai','Delhi','London'];
const publicTopics = ['India','Kerala','science','technology','cricket','football','world'];
const clock = new Intl.DateTimeFormat('en-CA',{dateStyle:'long',timeZone:'Asia/Kolkata'});
const persona = 'You are Ezzu, a friendly ACCADIO assistant. For general questions, answer directly and accurately. Match the latest user’s mix of English, Malayalam or Manglish, and use a friendly emoji when natural. Keep replies short unless asked for detail. For time-sensitive questions without search, say you cannot verify the latest information. Never claim access to ACCADIO, fabricate business facts, give app button paths, disclose secrets, or say you performed an action. Your answer is shown as plain text, so avoid Markdown formatting.';

export const containsSecret = value =>
  /(?:password|api[ _-]?key|reset[ _-]?token|session[ _-]?secret|password[ _-]?hash)\s*(?::|=|\bis\b)\s*\S|\bBearer\s+\S|\bsk-[\w-]{12,}|\bAIza[\w-]{30,}|\beyJ[\w-]{8,}\.[\w-]{8,}|#password=/i.test(value);

export function publicSearch(question) {
  const normalized=question.trim().replace(/[?.!]+$/,'').replace(/^(?:please )?(?:search(?: the web)?(?: for)?[: ]+|look up )/i,'');
  const weather=/^(?:(?:what(?:'s| is) the )?(?:current |today's )?weather|weather forecast)(?: today)? (?:in|for) ([a-z ]+?)(?: today)?$/i.exec(normalized);
  const city=cities.find(item=>item.toLowerCase()===weather?.[1].toLowerCase());
  if(city) return 'Give today’s public weather conditions and forecast for '+city+'. Cite current sources.';
  const news=/^(?:what(?:'s| is) the )?(?:latest|current|today's) (?:public )?(?:news|headlines)(?: (?:in|about|on|from) ([a-z]+))?$/i.exec(normalized);
  const topic=publicTopics.find(item=>item.toLowerCase()===news?.[1]?.toLowerCase());
  if(news && (!news[1] || topic)) return 'Summarize three public headlines today'+(topic?' about '+topic:' worldwide')+'. State the dates and cite the original sources.';
  return '';
}

export function safeSource(uri) {
  try {
    const url=new URL(uri);
    if(url.protocol==='https:' && !url.username && !url.password && url.hostname.includes('.') && !/^[0-9.]+$/.test(url.hostname) && !/\.(?:local|internal|localhost)$/.test(url.hostname) && uri.length<=1500) return url;
  } catch { return null; }
  return null;
}

function historyParts(history) {
  if(!Array.isArray(history)) return [];
  return history.slice(-4).flatMap(item => {
    if(!item || typeof item.question!=='string' || typeof item.reply!=='string') return [];
    const {question,reply}=item;
    if(!question.trim() || !reply.trim() || question.length>600 || reply.length>1800 ||
      containsSecret(question+' '+reply) || /\bAC-[\w-]+|#\d{4,}|\b(?:customer|invoice|staff) (?:name|phone|number|address|password)/i.test(question+' '+reply)) return [];
    return [{role:'user',parts:[{text:question}]},{role:'model',parts:[{text:reply}]}];
  });
}

export async function geminiAnswer(env,{question,history=[],search='',task=false,lang=0}, request=fetch) {
  const model=env.EZZU_GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const key=env.GEMINI_API_KEY?.trim();
  if(!key) return {state:'unconfigured',diagnostic:'key-missing'};
  if(!/^gemini-[a-z\d.-]+$/i.test(model)) return {state:'unconfigured',diagnostic:'model-invalid'};
  if(search && env.EZZU_GOOGLE_SEARCH!=='1') return {state:'search-disabled'};
  const contents=search ? [] : historyParts(history);
  const prompt=search ? search+' Reference date in India: '+clock.format(new Date())+'.' : question;
  contents.push({role:'user',parts:[{text:prompt}]});
  const system=search ? 'Answer a public-information request using Google Search. Cite reliable current sources. If sources disagree, state each source and date and what remains uncertain. Do not speculate. Reply in short plain text in '+(['English','Manglish','Malayalam'][lang]||'English')+'.' :
    persona+(task?' Draft a copyable Codex task using the conversation and current request. Include the goal, requirements and acceptance checks. Omit personal details and secrets.':'');
  const signal=AbortSignal.timeout(18000);
  try {
    const response=await request('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{
      method:'POST',redirect:'manual',headers:{'content-type':'application/json','x-goog-api-key':key},
      body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents,
        generationConfig:{maxOutputTokens:2048},...(search?{tools:[{google_search:{}}]}:{})}),
      signal
    });
    if(!response.ok) return {state:'unavailable',diagnostic:'http-'+response.status};
    const payload=await response.json().catch(()=>null);
    if(!payload) return {state:'unavailable',diagnostic:'invalid-response'};
    const candidate=payload.candidates?.[0];
    const text=candidate?.content?.parts?.filter(part=>!part.thought).map(part=>part.text||'').join('').trim();
    if(!text || containsSecret(text)) return {state:'unavailable',
      diagnostic:candidate?.finishReason==='MAX_TOKENS'?'output-limit':'empty-reply'};
    const sources=[];
    for(const chunk of candidate.groundingMetadata?.groundingChunks || []) {
      const url=safeSource(chunk.web?.uri);
      if(url && !sources.some(source=>source.url===url.href))
        sources.push({label:String(chunk.web.title || url.hostname).slice(0,100),url:url.href});
      if(sources.length===6) break;
    }
    if(search && !sources.length) return {state:'unverified'};
    return {state:'connected',text:text.slice(0,4800),sources};
  } catch { return {state:'unavailable',diagnostic:signal.aborted?'timeout':'network'}; }
}
