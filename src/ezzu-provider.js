import { containsSecret, defaultGeminiModel, geminiAnswer, historyParts, persona, streamCandidate } from './ezzu-gemini.js';
import { query } from './shared.js';

const providers={
  gemini:{name:'Gemini',key:'GEMINI_API_KEY',modelKey:'EZZU_GEMINI_MODEL',model:defaultGeminiModel},
  openai:{name:'OpenAI',key:'OPENAI_API_KEY',modelKey:'EZZU_OPENAI_MODEL',model:'gpt-4o-mini',url:'https://api.openai.com/v1/chat/completions'},
  groq:{name:'Groq',key:'GROQ_API_KEY',modelKey:'EZZU_GROQ_MODEL',model:'llama-3.3-70b-versatile',url:'https://api.groq.com/openai/v1/chat/completions'}
};

export function providerConfig(env){
  const id=env.EZZU_PROVIDER?.trim().toLowerCase() || 'gemini';
  const provider=Object.hasOwn(providers,id)?providers[id]:null;
  if(!provider)return {id,name:'Unknown provider',configured:false,diagnostic:'provider-invalid'};
  const model=env[provider.modelKey]?.trim() || provider.model;
  const modelValid=(id==='gemini'?/^gemini-[a-z\d.-]+$/i:/^[a-z\d][a-z\d._:/-]{0,119}$/i).test(model);
  const hasKey=Boolean(env[provider.key]?.trim());
  return {id,name:provider.name,keyName:provider.key,modelKey:provider.modelKey,model,configured:hasKey&&modelValid,
    diagnostic:!hasKey?'key-missing':!modelValid?'model-invalid':null,
    search:id==='gemini'&&env.EZZU_GOOGLE_SEARCH==='1',images:id==='gemini'&&env.EZZU_GEMINI_IMAGES==='1'};
}

export async function providerAnswer(env,input,request=fetch){
  const config=providerConfig(env);
  if(!config.configured)return {state:'unconfigured',diagnostic:config.diagnostic};
  if(config.id==='gemini')return geminiAnswer(env,input,request);
  if(input.image || input.search)return {state:'unavailable',diagnostic:input.image?'image-disabled':'search-disabled'};

  const provider=providers[config.id];
  const {question,history,task,onText,clientSignal}=input;
  const messages=[
    {role:'system',content:persona+(task?' Draft a copyable Codex task. Omit personal details and secrets.':'')},
    ...historyParts(history).map(turn=>({role:turn.role==='model'?'assistant':'user',content:turn.parts[0].text})),
    {role:'user',content:question}
  ];
  const timeout=AbortSignal.timeout(onText?25000:18000);
  try {
    const response=await request(provider.url,{
      method:'POST',redirect:'manual',signal:clientSignal?AbortSignal.any([clientSignal,timeout]):timeout,
      headers:{'content-type':'application/json',authorization:'Bearer '+env[provider.key].trim()},
      body:JSON.stringify({model:config.model,messages,stream:Boolean(onText),max_completion_tokens:2048})
    });
    if(!response.ok)return {state:'unavailable',diagnostic:'http-'+response.status};
    let text;
    if(onText){
      ({text}=await streamCandidate(response.body,onText,event=>{
        const delta=event.choices?.[0]?.delta?.content;
        return typeof delta==='string'?{content:{parts:[{text:delta}]}}:null;
      }));
    }else{
      text=(await response.json())?.choices?.[0]?.message?.content?.trim();
    }
    if(!text || containsSecret(text))return {state:'unavailable',diagnostic:'empty-reply'};
    return {state:'connected',text:text.slice(0,4800),sources:[]};
  }catch{
    return {state:'unavailable',diagnostic:timeout.aborted?'timeout':'network'};
  }
}

export async function askProvider(env,user,input){
  if(providerConfig(env).configured){
    const minute=Math.floor(Date.now()/60000);
    const allowed=await query(env.DB,`INSERT INTO ezzu_usage(staff_id,minute,requests) VALUES(?,?,1)
      ON CONFLICT(staff_id) DO UPDATE SET minute=excluded.minute,
        requests=CASE WHEN ezzu_usage.minute=excluded.minute THEN ezzu_usage.requests+1 ELSE 1 END
      WHERE ezzu_usage.minute<>excluded.minute OR ezzu_usage.requests<8 RETURNING requests`,user.id,minute).first();
    if(!allowed)return {state:'busy'};
  }
  return providerAnswer(env,input);
}
