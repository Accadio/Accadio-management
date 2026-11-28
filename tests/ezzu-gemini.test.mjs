import assert from 'node:assert/strict';
import test from 'node:test';
import { geminiAnswer, publicSearch } from '../src/ezzu-gemini.js';

const configured={GEMINI_API_KEY:'test-key',EZZU_GEMINI_MODEL:'gemini-test',EZZU_GOOGLE_SEARCH:'1'};
test('Ezzu sends general conversation to Gemini without search or credential-bearing history',async()=>{
  const answer=await geminiAnswer(configured,{question:'And multiply it by 2?',history:[
    {question:'What is 12 + 5?',reply:'17'},{question:'password: never-send',reply:'secret'}
  ]},async(url,request)=>{
    assert.match(url,/generativelanguage\.googleapis\.com.*gemini-test:generateContent/);
    assert.equal(request.headers['x-goog-api-key'],'test-key');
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
