import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker,{allowedImage,MODEL,legacy,requestBody,sanitize,providerDelay} from './worker.mjs';

const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAwMCAO+/ZQAAAABJRU5ErkJggg==';
const env={HELIUM_ENABLED:'true',ADMIN_HASH:'1'.repeat(64),DB:{prepare:()=>({bind:()=>({first:async()=>({status:'approved'})})})},GATE:{limit:async()=>({success:true})},OPENROUTER_API_KEY:'sk-or-dummy',LIMIT:{limit:async()=>({success:true})}};
const answer=(content='{"material":"SUS304","length":120}',model=MODEL,finish_reason='stop')=>({
 model,choices:[{finish_reason,message:{content}}]
});
const req=(data={image},overrides={},route='/v3/drawing')=>{
 const body=JSON.stringify(data);
 return new Request('https://example.invalid'+route,{method:'POST',body,
  headers:{'Content-Type':'application/json; charset=UTF-8','Content-Length':String(Buffer.byteLength(body)),Authorization:'Bearer '+'2'.repeat(64),...overrides}});
};
const oldRequest=()=>req({image},{},'/v1/drawing');
test('legacy requests are pinned to free Gemma',()=>{
 const b=requestBody(image,legacy);
 assert.equal(b.model,'google/gemma-4-31b-it:free');
 assert.equal(b.temperature,0);
 assert.deepEqual(b.provider,{allow_fallbacks:false,max_price:{prompt:0,completion:0,request:0,image:0}});
 assert.equal(b.models,undefined);
 assert.equal(b.response_format.type,'json_object');
 assert.equal(b.messages[1].content[0].image_url.url,image);
});
test('reject external URLs, invalid base64 and unsupported image types',()=>{
 assert.ok(allowedImage(image));
 for(const bad of [null,{},'https://example.com',image.replace('png','svg+xml'),image+'?',image.replace('P8/','P8='),'A'.repeat(18000001)])assert.ok(!allowedImage(bad));
});
test('unprovisioned or unauthenticated requests do not reach inference',async()=>{
 assert.equal((await worker.fetch(req(),{...env,ADMIN_HASH:''})).status,503);
 assert.equal((await worker.fetch(req({image},{Authorization:'Bearer bad'}),env)).status,401);
});
test('block malformed inputs, oversized payloads and prompt or model overrides',async()=>{
 for(const body of [{image,model:'other'},{image,prompt:'other'},{image,reasoning:{effort:'low'}},{image,provider:{}},{image,max_tokens:1},null,{image:'file:'},{}])assert.equal((await worker.fetch(req(body),env)).status,400);
 assert.equal((await worker.fetch(req({image},{'Content-Type':'text/plain'}),env)).status,415);
 assert.equal((await worker.fetch(req({image},{'Content-Length':'18000101'}),env)).status,413);
});
test('throttle before sending',async()=>{
 assert.equal((await worker.fetch(req(),{...env,LIMIT:{limit:async()=>({success:false})}})).status,429);
});
test('normalize canonical model ID and keep only drawing fields',()=>{
 const value=sanitize(answer('{"length":120,"hourly":2,"qty":300,"note":"검토","meta":{}}','google/gemini-helium-20261218'));
 assert.equal(value.model,MODEL);
 assert.deepEqual(JSON.parse(value.choices[0].message.content),{length:120,note:'검토'});
});
test('reject substitute model, partial or empty response',()=>{
 for(const bad of [answer(undefined,'google/other:free'),answer(undefined,MODEL,'length'),answer('{}'),answer('[]'),answer('{"cost":2}'),answer('{"length":'),answer('no')])assert.throws(()=>sanitize(bad));
});
test('relay sends controlled request and only returns approved fields',async t=>{
 const upstream=t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.equal(url,'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(options.headers.get('Authorization'),'Bearer '+env.OPENROUTER_API_KEY);
  assert.equal(options.redirect,'manual');
  assert.deepEqual(JSON.parse(options.body),requestBody(image));
  return Response.json(answer());
 });
 const result=await worker.fetch(req(),env);
 assert.equal(result.status,200);
 assert.equal(result.headers.get('Cache-Control'),'no-store');
 assert.equal(upstream.mock.callCount(),1);
 assert.equal((await result.json()).model,MODEL);
});
test('provider cooldown beyond budget stops after one request and hides detail',async t=>{
 const upstream=t.mock.method(globalThis,'fetch',async()=>Response.json({error:{message:'sensitive',metadata:{provider_name:'test'}}},{status:429,headers:{'Retry-After':'60'}}));
 const result=await worker.fetch(req(),env);
 assert.equal(result.status,429);
 assert.deepEqual(await result.json(),{error:'provider_limit'});
 assert.equal(upstream.mock.callCount(),1);
});
test('no redirects and no secrets in exception output',async t=>{
 const upstream=t.mock.method(globalThis,'fetch',async()=>Response.redirect('https://example.invalid/other'));
 assert.equal((await worker.fetch(req(),env)).status,502);
 upstream.mock.mockImplementation(async()=>{throw new TypeError('sensitive')});
 assert.deepEqual(await (await worker.fetch(req(),env)).json(),{error:'upstream_failed'});
 assert.equal(upstream.mock.callCount(),2);
});
test('Retry-After seconds and dates are honored without unbounded waits',()=>{
 const now=Date.parse('2026-12-26T00:00:00Z');
 assert.equal(providerDelay('10',now),10000);
 assert.equal(providerDelay('Sat, 26 Dec 2026 00:00:07 GMT',now),7000);
 assert.equal(providerDelay('99'),null);
 assert.equal(providerDelay('invalid'),null);
 assert.equal(providerDelay(null),4500);
});
test('legacy transient provider saturation gets one retry with same model and same image',async t=>{
 const calls=[];
 const f=t.mock.method(globalThis,'fetch',async(url,opts)=>{
  calls.push(opts.body);
  return calls.length===1?Response.json({error:{metadata:{provider_name:'test'}}},{status:429,headers:{'Retry-After':'1'}}):Response.json(answer(undefined,legacy.model));
 });
 const r=await worker.fetch(oldRequest(),env);
 assert.equal(r.status,200);
 assert.equal(calls[0],calls[1]);
 assert.equal(f.mock.callCount(),2);
});
test('provider still busy stops after two attempts',async t=>{
 const f=t.mock.method(globalThis,'fetch',async()=>Response.json({error:{metadata:{provider_name:'test'}}},{status:429,headers:{'Retry-After':'1'}}));
 const r=await worker.fetch(oldRequest(),env);
 assert.equal(r.status,429);
 assert.deepEqual(await r.json(),{error:'provider_limit'});
 assert.equal(f.mock.callCount(),2);
});
test('no retry for daily, per-minute, unknown and embedded 429 limits',async t=>{
 let count=0;
 for(const [message,reason,status] of [['free-models-per-day','daily_limit',429],['per minute','minute_limit',429],['unknown','rate_limit',429],['daily','daily_limit',200]]){
  const f=t.mock.method(globalThis,'fetch',async()=>{
   count++;return Response.json({error:{code:429,message}},{status});
  });
  const r=await worker.fetch(req(),env);
  assert.equal(r.status,429);
  assert.equal((await r.json()).error,reason);
  f.mock.restore();
 }
 assert.equal(count,4);
});

test('1.9 pins Gemini Helium Medium, a bounded budget and strict provider routing',()=>{
 const b=requestBody(image);
 assert.equal(b.model,'google/gemini-helium');
 assert.deepEqual(b.reasoning,{effort:'medium',exclude:true});
 assert.equal(b.max_tokens,8192);
 assert.deepEqual(b.provider,{allow_fallbacks:false,require_parameters:true,
   max_price:{prompt:1.5,completion:7.5,request:0,image:0.0000015}});
 assert.equal(b.models,undefined);
 assert.equal(b.response_format.type,'json_schema');
 assert.equal(b.messages[1].content[0].image_url.url,image);
 assert.throws(()=>sanitize(answer(undefined,legacy.model)),/unexpected model/);
 assert.throws(()=>sanitize(answer(undefined,MODEL),legacy),/unexpected model/);
 assert.throws(()=>sanitize({...answer(),reasoning_effort:'high'}),/unexpected effort/);
});

test('send only public usage counters, normalized model and the requested effort',()=>{
 const data=answer();
 data.choices[0].message.reasoning='private';
 data.usage={cost:0.012,prompt_tokens:75,completion_tokens:88,completion_tokens_details:{reasoning_tokens:56},private:'secret'};
 const r=sanitize(data);
 assert.equal(r.reasoning_effort,'medium');
 assert.deepEqual(r.usage,{cost:0.012,prompt_tokens:75,completion_tokens:88,reasoning_tokens:56});
 assert.doesNotMatch(JSON.stringify(r),/private|secret/);
});

test('paid calls require explicit server enablement and never leak to legacy requests',async t=>{
 const upstream=t.mock.method(globalThis,'fetch',async(url,opts)=>{
  assert.deepEqual(JSON.parse(opts.body),requestBody(image,legacy));
  return Response.json(answer(undefined,legacy.model));
 });
 for(const flag of [undefined,'false','yes']){
  const disabled={...env,HELIUM_ENABLED:flag};
  assert.equal((await worker.fetch(req(),disabled)).status,503);
  assert.equal((await (await worker.fetch(new Request('https://example.invalid/health'),disabled)).json()).ready,false);
 }
 assert.equal(upstream.mock.callCount(),0);
 for(const flag of ['true','false']){
  const r=await worker.fetch(oldRequest(),{...env,HELIUM_ENABLED:flag});
  assert.equal(r.status,200);
  assert.equal((await r.json()).model,legacy.model);
 }
 assert.equal(upstream.mock.callCount(),2);
});

test('no replays or alternate models on credit, provider or timeout errors for 1.9',async t=>{
 for(const [status,code] of [[402,402],[200,402],[429,429],[504,504]]){
  const f=t.mock.method(globalThis,'fetch',async(url,opts)=>{
   assert.equal(JSON.parse(opts.body).reasoning.effort,'medium');
   return Response.json({error:{code,metadata:{provider_name:'private'}}},{status,headers:{'Retry-After':'1'}});
  });
  const r=await worker.fetch(req(),env);
  assert.equal(r.status,code);
  assert.doesNotMatch(await r.text(),/private/);
  assert.equal(f.mock.callCount(),1);
  f.mock.restore();
 }
});

test('single complete drawing only, never guess or join reasoning into facts',()=>{
 const parts=[{type:'text',text:'[{"length":'},{type:'text',text:'120}]'}];
 for(const input of [parts,'```json\n[{"length":120}]\n```']){
   assert.deepEqual(JSON.parse(sanitize(answer(input)).choices[0].message.content),{length:120});
 }
 for(const bad of [[...parts,{type:'reasoning',text:'secret'}],'[{"length":1},{"length":2}]','```json\n{"length":1}','[{"length":1}']){
   assert.throws(()=>sanitize(answer(bad)));
 }
});

test('diagnose provider failures without replaying or forwarding upstream details',async t=>{
 for(const [http,data,status,reason] of [
   [502,{},503,'provider_502'],[200,{error:{code:503}},503,'provider_503'],
   [200,{choices:[{error:{code:408}}]},504,'timeout'],[200,answer('{}'),422,'empty'],
   [200,answer('{"length":1}',MODEL,'length'),502,'length'],[200,answer('private'),502,'invalid_json']
 ]){
   const f=t.mock.method(globalThis,'fetch',async()=>Response.json(data,{status:http}));
   const r=await worker.fetch(req(),env);
   assert.equal(r.status,status);
   assert.deepEqual(await r.json(),{error:reason});
   assert.equal(f.mock.callCount(),1);
   f.mock.restore();
 }
});


test('Helium requests a closed, nullable schema and keeps unknowns out of the app',()=>{
 const format=requestBody(image).response_format;
 assert.equal(format.json_schema.strict,true);
 const {type,properties,additionalProperties,required}=format.json_schema.schema;
 assert.equal(type,'object');
 assert.equal(additionalProperties,false);
 const fields='material length width height holes slots pockets taps tolerance ra boss cross curved faces jig note'.split(' ');
 assert.deepEqual(required,fields);
 assert.deepEqual(Object.keys(properties),fields);
 for(const key of fields)assert.deepEqual(properties[key].anyOf[1],{type:'null'});
 assert.equal(properties.length.anyOf[0].type,'number');
 assert.equal(properties.holes.anyOf[0].type,'integer');
 assert.equal(properties.curved.anyOf[0].type,'boolean');
 assert.ok(properties.material.anyOf[0].enum.includes('S45C'));
 const blank=Object.fromEntries(fields.map(key=>[key,null]));
 assert.throws(()=>sanitize(answer(JSON.stringify(blank))),/empty/);
 const known={length:30,width:100,height:100,slots:1,taps:0,curved:false,note:'재질 확인 필요'};
 const r=sanitize(answer(JSON.stringify({...blank,...known})));
 assert.deepEqual(JSON.parse(r.choices[0].message.content),known);
});

test('reject invalid field types, grades and unrelated keys even if schema enforcement fails',()=>{
 const raw={material:'unspecified',length:'25mm',width:0,height:-1,jig:'true',holes:1.5,slots:-1,
   taps:0,faces:0,note:false,constructor:'x',hourly:1,qty:100,price:1};
 const r=sanitize(answer(JSON.stringify(raw)));
 assert.deepEqual(JSON.parse(r.choices[0].message.content),{taps:0});
});

const chat=(message,headers)=>req({message},headers,'/v3/process');
const proposal={action:'add',name:'열처리',price:3000,basis:'unit',reply:'단가를 확인하세요.'};
test('chat sends only text and fixed provider parameters, returns a plain proposal',async t=>{
 const text='열처리 개당 3천 원 추가해줘';
 const f=t.mock.method(globalThis,'fetch',async()=>{
  const response=answer(JSON.stringify(proposal));
  response.usage={cost:1};
  response.choices[0].message.reasoning='private';
  return Response.json(response);
 });
 const r=await worker.fetch(chat(' '+text+' '),env);
 assert.equal(r.status,200);
 assert.equal(r.headers.get('Cache-Control'),'no-store');
 const output=await r.json();
 assert.deepEqual(output,{...proposal,reply:'추가할 공정과 비용을 확인하세요.'});
 assert.equal(f.mock.callCount(),1);
 const [url,options]=f.mock.calls[0].arguments;
 assert.equal(url,'https://openrouter.ai/api/v1/chat/completions');
 assert.equal(options.redirect,'manual');
 assert.equal(options.headers.get('Authorization'),'Bearer '+env.OPENROUTER_API_KEY);
 const b=JSON.parse(options.body);
 assert.equal(b.model,MODEL);
 assert.deepEqual(b.reasoning,{effort:'medium',exclude:true});
 assert.deepEqual(b.provider,requestBody(image).provider);
 assert.equal(b.max_tokens,1024);
 assert.equal(b.messages.length,2);
 assert.deepEqual(b.messages[1],{role:'user',content:text});
 assert.equal(b.response_format.type,'json_schema');
 const {strict,schema}=b.response_format.json_schema;
 assert.ok(strict);
 assert.equal(schema.additionalProperties,false);
 assert.deepEqual(schema.required,Object.keys(proposal));
 assert.doesNotMatch(options.body,/image_url|Bearer|private/);
});
test('chat rejects invalid messages, configuration overrides and extra fields before payment',async t=>{
 const f=t.mock.method(globalThis,'fetch',async()=>Response.json(answer(JSON.stringify(proposal))));
 for(const message of ['',null,{},true,0,' \n ','가'.repeat(401),'A\u0000b','\ud800','test\u202eb',image,'sk-or-example']){
  assert.equal((await worker.fetch(chat(message),env)).status,400);
 }
 for(const data of [null,{},[],{image},{message:'test',image},{message:'test',model:MODEL},{message:'test',messages:[]},{message:'test',max_tokens:1}]){
  assert.equal((await worker.fetch(req(data,{},'/v3/process'),env)).status,400);
 }
 assert.equal((await worker.fetch(chat('test',{'Content-Length':'4097'}),env)).status,413);
 assert.equal((await worker.fetch(chat('test',{'Content-Type':'text/plain'}),env)).status,415);
 assert.equal(f.mock.callCount(),0);
 assert.equal((await worker.fetch(chat('가'.repeat(400)),env)).status,200);
 assert.equal(f.mock.callCount(),1);
});
test('chat never trusts invented or ambiguous prices and charge units',async t=>{
 let price,basis;
 t.mock.method(globalThis,'fetch',async()=>Response.json(answer(JSON.stringify({...proposal,price,basis}))));
 for(const [message,p,b,wantPrice,wantBasis] of [
  ['열처리 공정 추가',3000,'unit',null,null],
  ['열처리 전체 1.5만원 추가',15000,'order',15000,'order'],
  ['열처리 건당 30,000원 추가',30000,'order',30000,'order'],
  ['열처리 개당 3000 추가',3000,'unit',3000,'unit'],
  ['열처리 개당 0원 추가',0,'unit',0,'unit'],
  ['열처리 3000원 추가',3000,'unit',3000,null],
  ['열처리 개당 30분 추가',30,'unit',null,'unit'],
  ['열처리 전체 10개 추가',10,'order',null,'order'],
  ['열처리 개당 10,000원 추가',3000,'order',null,null],
  ['열처리 1000원 또는 2000원',1000,null,null,null],
  ['열처리 개당 -500원',500,null,null,null],
  ['열처리 1,2원',12,null,null,null],
  ['열처리 3만원',null,null,null,null]
 ]){
  price=p;basis=b;
  const r=await worker.fetch(chat(message),env);
  assert.equal(r.status,200,message);
  const output=await r.json();
  assert.equal(output.price,wantPrice,message);
  assert.equal(output.basis,wantBasis,message);
 }
});
test('price searches need no paid call and never edit the quote',async t=>{
 const provider=t.mock.method(globalThis,'fetch',async()=>Response.json(answer(JSON.stringify(proposal))));
 const message='너가 원통연마 단가 알아내서 입력해줘';
 for(const text of [message,'원통 연마 가격 검색해서 넣어줘','도금 개당 얼마야?','검사 비용 추정해줘']){
  const response=await worker.fetch(chat(text),env);
  assert.equal(response.status,200);
  const {reply,...fields}=await response.json();
  assert.deepEqual(fields,{action:'clarify',name:'',price:null,basis:null});
  assert.match(reply,/자동 조회/);
  if(text===message)assert.match(reply,/원통연마 추가/);
 }
 assert.equal((await worker.fetch(chat(message,{Authorization:'invalid'}),env)).status,401);
 assert.equal(provider.mock.callCount(),0);
 await worker.fetch(chat('알아본 열처리 단가 개당 3000원 추가'),env);
 assert.equal(provider.mock.callCount(),1);
});
test('chat replaces invalid output with a safe clarification and still rejects provider mismatches',async t=>{
 let response;
 t.mock.method(globalThis,'fetch',async()=>Response.json(response));
 const run=async obj=>{
  response=answer(JSON.stringify(obj));
  return worker.fetch(chat('열처리 추가'),env);
 };
 const clarify={...proposal,action:'clarify',reply:'한 번에 한 공정씩 입력해 주세요.'};
 assert.deepEqual(await (await run(clarify)).json(),{...clarify,name:'',price:null,basis:null});
 for(const change of [{action:'delete'},{name:''},{name:'가'.repeat(33)},{name:'<script>'},{name:'열처리 100원'},
     {price:-1},{price:1000000001},{price:'3000'},{price:3.1},{basis:'hour'},{basis:undefined},{extra:'private'},
     {...clarify,reply:'<script>스크립트</script>'},{...clarify,reply:'가'.repeat(301)},{...clarify,reply:'열처리 50만원'}]){
  const r=await run({...proposal,...change});
  assert.equal(r.status,200);
  const {reply,...fields}=await r.json();
  assert.deepEqual(fields,{action:'clarify',name:'',price:null,basis:null});
  assert.match(reply,/견적은 바뀌지/);
  assert.doesNotMatch(reply,/스크립트|50만원|private/);
 }
 for(const bad of [answer('private'),answer(''),answer(JSON.stringify(proposal),MODEL,'length')]){
  response=bad;
  const r=await worker.fetch(chat('열처리 추가'),env);
  assert.equal(r.status,200);
  const obj=await r.json();
  assert.equal(obj.action,'clarify');
  assert.doesNotMatch(obj.reply,/private/);
 }
 for(const bad of [answer(JSON.stringify(proposal),legacy.model),{...answer(JSON.stringify(proposal)),reasoning_effort:'high'}]){
  response=bad;
  const r=await worker.fetch(chat('열처리 추가'),env);
  assert.equal(r.status,502);
  assert.doesNotMatch(await r.text(),/private|열처리/);
 }
});

const conditions={material:'S45C',length:120,width:30,height:30,qty:10,barDiameter:35,tolerance:0.02,ra:0.8};
const ask='너가 원통연마 단가 알아내서 입력해줘';
const research=(message=ask,spec=conditions)=>req({message,research:spec},{},'/v3/process');
const source='https://example.org/process';
function researchAnswer(price=5700){
 const r=answer(JSON.stringify({price,reply:'준비 시간과 연삭 시간을 수량에 따라 배분한 가정입니다.',source}));
 r.choices[0].message.annotations=[{type:'url_citation',url_citation:{url:source}}];
 r.usage={server_tool_use_details:{web_search_requests:1}};
 return r;
}
test('research only sends a catalog operation and numeric spec with bounded search',async t=>{
 const provider=t.mock.method(globalThis,'fetch',async()=>Response.json(researchAnswer()));
 const r=await worker.fetch(research('비공개 거래처 '+ask),env);
 assert.equal(r.status,200);
 assert.deepEqual(await r.json(),{action:'estimate',name:'원통연마',price:5700,basis:'unit',source,searched:true,reply:'준비 시간과 연삭 시간을 수량에 따라 배분한 가정입니다.'});
 assert.equal(provider.mock.callCount(),1);
 const body=JSON.parse(provider.mock.calls[0].arguments[1].body);
 assert.equal(body.model,MODEL);
 assert.equal(body.max_tokens,2048);
 assert.equal(body.max_tool_calls,1);
 assert.deepEqual(body.tools,[{type:'openrouter:web_search',parameters:{engine:'parallel',mode:'fast',max_uses:1,max_results:4,max_total_results:4,max_characters:950}}]);
 assert.deepEqual(JSON.parse(body.messages[1].content),{name:'원통연마',basis:'unit',spec:conditions});
 assert.doesNotMatch(JSON.stringify(body),/비공개|거래처/);
 assert.equal((await (await worker.fetch(research('무전해 니켈도금 전체 비용 조사해줘'),env)).json()).basis,'order');
});
test('no research for extras, unsupported or ambiguous requests, explicit prices or missing authorization',async t=>{
 const provider=t.mock.method(globalThis,'fetch',async()=>Response.json(researchAnswer()));
 for(const spec of [null,{},[],{...conditions,drawing:'X'},{...conditions,material:'etc'},{...conditions,qty:1.1},{...conditions,ra:'5'}]){
  assert.equal((await worker.fetch(research(ask,spec),env)).status,400);
 }
 for(const text of ['도금과 열처리 단가 검색해줘','도금 개당 1000원으로 설정','도금 단가 조사하지 마','가격 조사해줘','도금 추가해줘','도금 개당 전체 가격 조사']){
  assert.equal((await (await worker.fetch(research(text),env)).json()).action,'clarify',text);
 }
 assert.equal((await worker.fetch(research(),{...env,HELIUM_ENABLED:'false'})).status,503);
 assert.equal((await worker.fetch(research(),{...env,LIMIT:{limit:async()=>({success:false})}})).status,429);
 assert.equal((await worker.fetch(req({message:ask,research:conditions},{Authorization:''},'/v3/process'),env)).status,401);
 assert.equal(provider.mock.callCount(),0);
});
test('prices and provenance cannot be injected by web results or a model response',async t=>{
 let data=researchAnswer();
 const provider=t.mock.method(globalThis,'fetch',async()=>Response.json(data));
 const check=async()=> (await worker.fetch(research(),env)).json();
 delete data.choices[0].message.annotations;
 assert.equal((await check()).source,'');
 delete data.usage;
 assert.equal((await check()).searched,false);
 data=researchAnswer();
 data.choices[0].message.annotations[0].url_citation.url='https://wrong.example.org';
 assert.equal((await check()).source,'');
 for(const price of [0,-1,10.5,'1000',null,1e9+1]){
  data=researchAnswer(price);
  assert.equal((await check()).action,'clarify');
 }
 data=researchAnswer();
 data.choices[0].finish_reason='length';
 assert.equal((await check()).action,'clarify');
 assert.equal(provider.mock.callCount(),10);
});
