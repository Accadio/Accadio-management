import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { geminiAnswer, publicSearch } from '../src/ezzu-gemini.js';

const configured={GEMINI_API_KEY:'test-key',EZZU_GEMINI_MODEL:'gemini-test',EZZU_GOOGLE_SEARCH:'1'};
test('Ezzu sends general conversation to Gemini without search or credential-bearing history',async()=>{
  const answer=await geminiAnswer(configured,{question:'And multiply it by 2?',history:[
    {question:'What is 12 + 5?',reply:'17'},{question:'password: never-send',reply:'secret'}
  ]},async(url,request)=>{
    assert.match(url,/generativelanguage\.googleapis\.com.*gemini-test:generateContent/);
    assert.equal(request.headers['x-goog-api-key'],'test-key');
    assert.equal(request.redirect,'manual');
    const data=JSON.parse(request.body);
    assert.deepEqual(data.contents.map(part=>part.parts[0].text),['What is 12 + 5?','17','And multiply it by 2?']);
    assert.equal(data.tools,undefined);
    return Response.json({candidates:[{content:{parts:[{text:'34 ✨'}]}}]});
  });
  assert.equal(answer.text,'34 ✨');
  assert.equal(answer.state,'connected');
});

test('Grounding receives only a fixed public query and requires source links',async()=>{
  assert.equal(publicSearch('Search for latest news about order AC-1042'),'');
  const search=publicSearch('Weather in Kochi');
  assert.match(search,/Kochi/);
  const ask=env=>geminiAnswer(env,{question:'PRIVATE',history:[{question:'PRIVATE',reply:'PRIVATE'}],search},async(url,request)=>{
    const data=JSON.parse(request.body);
    assert.deepEqual(data.tools,[{google_search:{}}]);
    assert.doesNotMatch(request.body,/PRIVATE/);
    return Response.json({candidates:[{content:{parts:[{text:'Weather forecast'}]},groundingMetadata:{
      groundingChunks:[{web:{uri:'https://weather.example/forecast',title:'Weather source'}},{web:{uri:'javascript:alert(1)'}}]
    }}]});
  });
  assert.deepEqual((await ask(configured)).sources,[{label:'Weather source',url:'https://weather.example/forecast'}]);
  assert.equal((await ask({...configured,EZZU_GOOGLE_SEARCH:'0'})).state,'search-disabled');
  assert.equal((await ask({})).state,'unconfigured');
  const unavailable=await geminiAnswer(configured,{question:'Calculate 5+5'},async()=>new Response('',{status:429}));
  assert.equal(unavailable.state,'unavailable');
});

test('Gemini diagnostics distinguish configuration, upstream replies and connection failures',async()=>{
  const prompt={question:'What is 12 plus 5?'};
  const noFetch=async()=>assert.fail('No provider call expected');
  assert.equal((await geminiAnswer({},prompt,noFetch)).diagnostic,'key-missing');
  assert.equal((await geminiAnswer({...configured,EZZU_GEMINI_MODEL:'other'},prompt,noFetch)).diagnostic,'model-invalid');
  assert.deepEqual(await geminiAnswer(configured,prompt,async()=>new Response('secret upstream body',{status:403})),
    {state:'unavailable',diagnostic:'http-403'});
  assert.equal((await geminiAnswer(configured,prompt,async()=>Response.json({error:{details:[{reason:'API_KEY_INVALID'}]}},{status:400}))).diagnostic,'key-invalid');
  assert.equal((await geminiAnswer(configured,prompt,async()=>Response.json({candidates:[{finishReason:'MAX_TOKENS'}]}))).diagnostic,'output-limit');
  assert.equal((await geminiAnswer(configured,prompt,async()=>{throw new Error('private networking error');})).diagnostic,'network');
  assert.equal((await geminiAnswer(configured,prompt,async()=>Response.redirect('https://example.com',307))).diagnostic,'http-307');
});

test('Chat identifies successful Gemini replies, built-in help and actionable failures',async()=>{
  const {ezzuReplyStatus}=await import('../public/ezzu-chat.js');
  assert.equal(ezzuReplyStatus({mode:'gemini'}),'Google Gemini');
  assert.equal(ezzuReplyStatus({mode:'built-in'}),'Built-in ACCADIO help');
  assert.equal(ezzuReplyStatus({mode:'unavailable',providerDiagnostic:'key-missing'}),'API key is missing from the deployed server.');
  assert.match(ezzuReplyStatus({mode:'unavailable',providerDiagnostic:'http-429'}),/429/);
});

test('The Worker runtime sends Gemini requests and refuses upstream redirects',async t=>{
  const compiled=await build({
    stdin:{contents:`
      import { geminiAnswer } from './src/ezzu-gemini.js';
      export default { async fetch(request,env) {
        const seen=[];
        const onText=new URL(request.url).pathname==='/stream'?chunk=>seen.push(chunk):undefined;
        const answer=await geminiAnswer(env,{question:'What is 12 plus 5?',onText,clientSignal:request.signal});
        return Response.json({...answer,seen});
      }};
    `,resolveDir:process.cwd()},bundle:true,write:false,format:'esm'
  });
  const calls=[];
  const runtime=new Miniflare(convertV4MiniflareOptions({
    modules:true,script:compiled.outputFiles[0].text,compatibilityDate:'2026-11-20',bindings:configured,
    outboundService:async request=>{
      calls.push({url:request.url,key:request.headers.get('x-goog-api-key')});
      if(calls.length===1) return Response.json({candidates:[{content:{parts:[{text:'17'}]}}]});
      if(calls.length===3) return new Response(['1','7'].map(text=>'data: '+JSON.stringify({
        candidates:[{content:{parts:[{text}]}}]
      })+'\n\n').join(''),{headers:{'Content-Type':'text/event-stream'}});
      return Response.redirect('https://example.com/',307);
    }
  }));
  t.after(()=>runtime.dispose());
  const ask=async()=>await (await runtime.dispatchFetch('http://localhost/')).json();
  assert.equal((await ask()).text,'17');
  assert.equal((await ask()).diagnostic,'http-307');
  const streaming=await (await runtime.dispatchFetch('http://localhost/stream')).json();
  assert.equal(streaming.text,'17');
  assert.deepEqual(streaming.seen,['1','7']);
  const url='https://generativelanguage.googleapis.com/v1beta/models/gemini-test:';
  assert.deepEqual(calls,['generateContent','generateContent','streamGenerateContent?alt=sse']
    .map(endpoint=>({url:url+endpoint,key:'test-key'})));
});

test('Gemini SSE streams visible text only and image requests exclude history and search',async()=>{
  const chunks=[];
  const result=await geminiAnswer(configured,{question:'Say hello',onText:delta=>chunks.push(delta)},async(url)=>{
    assert.match(url,/streamGenerateContent\?alt=sse$/);
    const event=parts=>'data: '+JSON.stringify({candidates:[{content:{parts}}]})+'\n\n';
    return new Response(event([{text:'private thinking',thought:true},{text:'Hello'}])+event([{text:' there'}]));
  });
  assert.deepEqual(chunks,['Hello',' there']);
  assert.equal(result.text,'Hello there');
  const screenshot={mimeType:'image/png',data:'fixture'};
  const withImage=await geminiAnswer({...configured,EZZU_GEMINI_IMAGES:'1'},{question:'Explain this',image:screenshot,
    history:[{question:'Earlier private input',reply:'Earlier reply'}]},async(url,request)=>{
    assert.match(url,/generateContent$/);
    const body=JSON.parse(request.body);
    assert.equal(body.tools,undefined);
    assert.equal(body.contents.length,1);
    assert.deepEqual(body.contents[0].parts[1],{inlineData:screenshot});
    return Response.json({candidates:[{content:{parts:[{text:'Form fields visible'}]}}]});
  });
  assert.equal(withImage.text,'Form fields visible');
});

test('OpenAI and Groq stream via the selected server provider without forwarding credential-bearing turns',async()=>{
  const {providerAnswer,providerConfig}=await import('../src/ezzu-provider.js');
  for(const [id,key,host] of [['openai','OPENAI_API_KEY','api.openai.com'],['groq','GROQ_API_KEY','api.groq.com']]){
    const env={EZZU_PROVIDER:id,[key]:'test-only-server-value'};
    const chunks=[];
    const result=await providerAnswer(env,{
      question:'What is 12 plus 5?',history:[{question:'Previous topic',reply:'A simple calculation'},{question:'api key: secret-value',reply:'skip'}],
      onText:text=>chunks.push(text)
    },async(url,params)=>{
      assert.equal(new URL(url).hostname,host);
      assert.equal(params.redirect,'manual');
      const payload=JSON.parse(params.body);
      assert.ok(payload.stream);
      assert.equal(payload.messages[2].role,'assistant');
      assert.ok(!params.body.includes('secret-value'));
      return new Response('data: {"choices":[{"delta":{"content":"Seventeen"} }]}\n\ndata: [DONE]\n\n');
    });
    assert.equal(result.text,'Seventeen');
    assert.deepEqual(chunks,['Seventeen']);
    assert.equal(providerConfig(env).keyName,key);
    assert.equal((await providerAnswer(env,{question:'Hello'},async()=>new Response('',{status:503}))).diagnostic,'http-503');
  }
});
