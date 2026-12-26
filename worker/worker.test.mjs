import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker,{allowedImage,MODEL,requestBody,sanitize} from './worker.mjs';

const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAwMCAO+/ZQAAAABJRU5ErkJggg==';
const env={APP_ACCESS:'demo',OPENROUTER_API_KEY:'sk-or-dummy',LIMIT:{limit:async()=>({success:true})}};
const answer=(content='{"material":"SUS304","length":120}',model=MODEL,finish_reason='stop')=>({
 model,choices:[{finish_reason,message:{content}}]
});
const req=(data={image},overrides={})=>{
 const body=JSON.stringify(data);
 return new Request('https://example.invalid/v1/drawing',{method:'POST',body,
  headers:{'Content-Type':'application/json; charset=UTF-8','Content-Length':String(body.length),Authorization:'Bearer demo',...overrides}});
};
test('model, temperature and prices are pinned',()=>{
 const b=requestBody(image);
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
 assert.equal((await worker.fetch(req(),{...env,APP_ACCESS:''})).status,503);
 assert.equal((await worker.fetch(req({image},{Authorization:'Bearer bad'}),env)).status,401);
});
test('block malformed inputs, oversized payloads and prompt or model overrides',async()=>{
 for(const body of [{image,model:'other'},{image,prompt:'other'},null,{image:'file:'},{}])assert.equal((await worker.fetch(req(body),env)).status,400);
 assert.equal((await worker.fetch(req({image},{'Content-Type':'text/plain'}),env)).status,415);
 assert.equal((await worker.fetch(req({image},{'Content-Length':'18000101'}),env)).status,413);
});
test('throttle before sending',async()=>{
 assert.equal((await worker.fetch(req(),{...env,LIMIT:{limit:async()=>({success:false})}})).status,429);
});
test('normalize canonical model ID and keep only drawing fields',()=>{
 const value=sanitize(answer('{"length":120,"hourly":2,"qty":300,"note":"검토","meta":{}}','google/gemma-4-31b-it-20260402'));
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
test('429 stops after one request and hides provider detail',async t=>{
 const upstream=t.mock.method(globalThis,'fetch',async()=>Response.json({error:{message:'sensitive',metadata:{provider_name:'test'}}},{status:429}));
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
