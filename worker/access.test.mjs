// node --test worker/access.test.mjs (Node 24). The Worker is called directly.
// Both D1 and the model provider run locally. No deployment credentials are used.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomBytes} from 'node:crypto';
import worker,{MODEL} from './worker.mjs';

const origin='https://millnote.invalid';
const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const token=()=>randomBytes(32).toString('hex');
const digest=(role,key)=>createHash('sha256').update('millnote-'+role+':v1:'+key).digest('hex');
const drawing={image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAwMCAO+/ZQAAAABJRU5ErkJggg=='};
const request='/v1/access/request',status='/v1/access/status',draw='/v1/drawing';
const list='/v1/admin/list',decide='/v1/admin/decide';
const registration={name:'가공팀 1호기',platform:'windows'};
const answer=()=>Response.json({model:MODEL,choices:[{finish_reason:'stop',message:{content:'{"material":"S45C","length":147}'}}]});

function d1(db) {
  return {
    prepare(sql) {
      const statement=db.prepare(sql);
      const bind=(...values)=>({
        bind,
        async first(){return statement.get(...values)??null;},
        async all(){return {results:statement.all(...values)};},
        async run(){
          const {changes,lastInsertRowid}=statement.run(...values);
          return {meta:{changes,last_row_id:lastInsertRowid}};
        }
      });
      return bind();
    }
  };
}
function limiter() {
  const used=[],denied=new Set();
  return {used,denied,async limit({key}) {
    used.push(key);
    return {success:!denied.has(key)};
  }};
}
function post(path,key,value={},overrides={}) {
  const body=typeof value==='string' ? value : JSON.stringify(value);
  return new Request(origin+path,{method:'POST',body,headers:{
    'Content-Type':'application/json; charset=utf-8','Content-Length':String(Buffer.byteLength(body)),
    'CF-Connecting-IP':'192.0.2.10',
    ...(key?{Authorization:'Bearer '+key}:{}),...overrides
  }});
}
function fixture(t) {
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(schema);
  const owner=token(),device=token();
  const env={
    DB:d1(db),GATE:limiter(),LIMIT:limiter(),ADMIN_HASH:digest('admin',owner),
    OPENROUTER_API_KEY:'sk-or-dummy',APP_ACCESS:token()
  };
  const provider=t.mock.method(globalThis,'fetch',async()=>answer());
  const send=(...args)=>worker.fetch(post(...args),env);
  async function check(expected,...args) {
    const response=await send(...args);
    assert.equal(response.status,expected,args[0]+' HTTP '+response.status+' instead of '+expected);
    assert.equal(response.headers.get('Cache-Control'),'no-store');
    return response.json();
  }
  const devices=(cursor=null)=>check(200,list,owner,cursor===null?{}:{cursor});
  const change=(row,status,expected=200)=>check(expected,decide,owner,{id:row.id,version:row.version,status});
  async function approve() {
    await check(200,request,device,registration);
    const {items:[row]}=await devices();
    await change(row,'approved');
    return (await devices()).items[0];
  }
  return {db,env,provider,owner,device,send,check,devices,change,approve};
}

test('Admin HTML has a fresh nonce, no cached session and no data or credentials',async t=>{
  const {env,owner,device,check,provider}=fixture(t);
  await check(200,request,device,registration);
  const get=path=>worker.fetch(new Request(origin+path),env);
  const nonces=new Set();
  for (let i=0;i<2;i++) {
    const res=await get('/admin'),headers=res.headers;
    assert.equal(res.status,200);
    assert.match(headers.get('Content-Type'),/^text\/html/);
    assert.equal(headers.get('Cache-Control'),'no-store');
    assert.equal(headers.get('X-Frame-Options'),'DENY');
    assert.equal(headers.get('Referrer-Policy'),'no-referrer');
    assert.equal(headers.get('Set-Cookie'),null);
    const csp=headers.get('Content-Security-Policy');
    const nonce=csp.match(/script-src 'nonce-([\w+\/=\-]+)'/)[1];
    nonces.add(nonce);
    for (const rule of ["default-src 'none'","connect-src 'self'","base-uri 'none'",
                        "frame-ancestors 'none'","form-action 'none'","style-src 'nonce-"+nonce+"'"])
      assert.ok(csp.includes(rule));
    assert.doesNotMatch(csp,/unsafe-inline|unsafe-eval/);
    const html=await res.text();
    for (const tag of ['style','script']) assert.ok(html.includes('<'+tag+' nonce="'+nonce+'">'));
    for (const value of [owner,device,env.ADMIN_HASH,env.APP_ACCESS,env.OPENROUTER_API_KEY,registration.name])
      assert.ok(!html.includes(value));
    assert.doesNotMatch(html,/localStorage|sessionStorage|document\.cookie|indexedDB|innerHTML/i);
  }
  assert.equal(nonces.size,2);
  assert.equal((await get('/admin?key=invalid')).status,400);
  assert.equal((await get(list)).status,404);
  assert.equal((await get('/v1/access/request')).status,404);
  assert.equal((await worker.fetch(new Request('http://millnote.invalid/admin'),env)).status,400);
  assert.equal(provider.mock.callCount(),0);
});

test('A device, legacy application pass or invalid bearer cannot act as owner',async t=>{
  const {env,device,owner,check,provider,devices}=fixture(t);
  await check(200,request,device,registration);
  const {items:[row]}=await devices();
  const permit={id:row.id,version:row.version,status:'approved'};
  for (const key of [null,'bad',device,env.APP_ACCESS,env.ADMIN_HASH,token()]) {
    await check(401,list,key);
    await check(401,decide,key,permit);
  }
  for (const key of [null,'BAD','F'.repeat(64),'0'.repeat(63),'1'.repeat(65)])
    await check(401,draw,key,drawing);
  await check(403,draw,env.APP_ACCESS,drawing);
  await check(403,draw,owner,drawing);
  await check(403,decide,owner,permit,{Origin:'https://other.invalid'});
  await check(403,list,owner,{},{Origin:'null'});
  await check(200,list,owner,{},{Origin:origin});
  assert.equal((await check(200,status,device)).status,'pending');
  assert.equal(provider.mock.callCount(),0);
});

test('Status is read-only, a new request starts pending, and duplicate submissions retain the original owner-visible identity',async t=>{
  const {device,db,env,check,devices,provider}=fixture(t);
  const hash=digest('device',device),code=hash.slice(0,12).toUpperCase();
  assert.deepEqual(await check(200,status,device),{status:'new',name:'',code});
  await check(403,draw,device,drawing);
  assert.equal((await devices()).items.length,0);
  const expected={status:'pending',name:registration.name,code};
  assert.deepEqual(await check(200,request,device,{...registration,name:' '+registration.name+' '}),expected);
  assert.deepEqual(await check(200,request,device,{platform:'android',name:'다른 이름'}),expected);
  assert.deepEqual(await check(200,status,device),expected);
  await check(403,draw,device,drawing);
  const rows=db.prepare('SELECT * FROM devices').all();
  assert.equal(rows.length,1);
  assert.equal(rows[0].device_hash,hash);
  assert.equal(rows[0].platform,registration.platform);
  assert.equal(rows[0].version,1);
  assert.ok(!JSON.stringify(rows).includes(device));
  assert.equal(provider.mock.callCount(),0);
  assert.equal(env.LIMIT.used.length,0);
});

test('Reject, approve, revoke and re-enable require explicit versioned owner decisions',async t=>{
  const {device,check,devices,change,provider}=fixture(t);
  await check(200,request,device,registration);
  let row=(await devices()).items[0];
  await change(row,'revoked',409);
  for (const next of ['rejected','approved','revoked','approved']) {
    assert.deepEqual(await change(row,next),{ok:true});
    const fresh=(await devices()).items[0];
    assert.equal(fresh.id,row.id);
    assert.equal(fresh.status,next);
    assert.equal(fresh.version,row.version+1);
    assert.equal(fresh.created,row.created);
    assert.ok(fresh.updated>=row.updated);
    assert.equal((await check(200,status,device)).status,next);
    assert.equal((await check(200,request,device,registration)).status,next);
    await check(next==='approved'?200:403,draw,device,drawing);
    await change(fresh,next,409);
    row=fresh;
  }
  assert.equal(provider.mock.callCount(),2);
});

test('Competing owner tabs update once, stale decisions and missing IDs receive 409',async t=>{
  const {device,owner,send,check,devices,change}=fixture(t);
  await check(200,request,device,registration);
  const row=(await devices()).items[0];
  const decisions=['approved','rejected'].map(status=>({id:row.id,version:row.version,status}));
  const results=await Promise.all(decisions.map(body=>send(decide,owner,body)));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const winner=decisions[results.findIndex(r=>r.status===200)].status;
  const after=(await devices()).items[0];
  assert.equal(after.status,winner);
  assert.equal(after.version,row.version+1);
  // Even an otherwise valid transition must not apply from an outdated tab.
  await change(row,winner==='approved'?'revoked':'approved',409);
  await change({...row,id:999},'approved',409);
  assert.deepEqual((await devices()).items[0],after);
});

test('Two devices with the same name have independent permissions and never pass identity to inference',async t=>{
  const {device,owner,check,devices,approve,change,provider}=fixture(t);
  const first=await approve(),second=token();
  const other=await check(200,request,second,{...registration,platform:'android'});
  assert.notEqual(first.code,other.code);
  await check(403,draw,second,drawing);
  const result=await check(200,draw,device,drawing);
  assert.equal(result.model,MODEL);
  const requestData=provider.mock.calls[0].arguments[1];
  for (const secret of [first.code,registration.name,device,owner,digest('device',device)]) {
    assert.ok(!requestData.body.includes(secret));
    assert.ok(!JSON.stringify(result).includes(secret));
  }
  const latest=(await devices()).items[0];
  await change(latest,'approved');
  await change(first,'revoked');
  await check(403,draw,device,drawing);
  await check(200,draw,second,drawing);
  assert.equal(provider.mock.callCount(),2);
});

test('Admin pagination is descending, excludes the cursor and redacts secrets on all pages',async t=>{
  const {owner,check,devices,change,env}=fixture(t);
  const keys=Array.from({length:103},token);
  for (const key of keys) await check(200,request,key,registration);
  const first=(await devices()).items[0];
  await change(first,'approved');
  await change({...first,id:first.id-1},'rejected');
  const page1=await devices(),page2=await devices(page1.next);
  assert.equal(page1.items.length,100);
  assert.equal(page1.next,page1.items.at(-1).id);
  assert.equal(page2.items.length,3);
  assert.equal(page2.next,null);
  assert.deepEqual(page1.counts,{pending:101,approved:1,rejected:1,revoked:0});
  assert.deepEqual(page2.counts,page1.counts);
  const rows=[...page1.items,...page2.items];
  assert.deepEqual(rows.map(r=>r.id),keys.map((_,i)=>keys.length-i));
  assert.equal(new Set(rows.map(r=>r.code)).size,103);
  const json=JSON.stringify([page1,page2]);
  for (const value of [owner,env.ADMIN_HASH,env.APP_ACCESS,...keys])
    assert.ok(!json.includes(value));
  for (const row of rows) {
    assert.match(row.code,/^[A-F0-9]{12}$/);
    assert.deepEqual(Object.keys(row).sort(),['code','created','id','name','platform','status','updated','version']);
  }
});

test('Status, registration, pagination and decisions reject malformed input without DB writes',async t=>{
  const {device,owner,check,devices}=fixture(t);
  for (const body of ['{','null','[]',{}, {...registration,status:'approved'}, {...registration,platform:'mobile'},
    ...[' ','x'.repeat(33),'bad\nname','\u202ename','\u2066name','\ud800',44,null].map(name=>({...registration,name}))])
    await check(400,request,device,body);
  await check(400,status,device,{name:'unknown'});
  await check(415,request,device,registration,{'Content-Type':'text/plain'});
  await check(413,request,device,{...registration,name:'x'.repeat(3000)});
  await check(413,list,owner,{}, {'Content-Length':'0'});
  await check(400,list,owner,{status:'approved'});
  for (const cursor of [0,-1,1.1,'4',Number.MAX_SAFE_INTEGER+1,null]) await check(400,list,owner,{cursor});
  const good={id:1,version:1,status:'approved'};
  for (const data of [{id:0},{id:'1'},{version:0},{version:'1'},{status:'pending'},{extra:true}])
    await check(400,decide,owner,{...good,...data});
  assert.deepEqual((await devices()).items,[]);
});

test('Separate request limits cover invalid bearers, submissions, status checks and inference',async t=>{
  const {device,env,check,approve,devices,provider}=fixture(t);
  const ip='192.0.2.10',hash=digest('device',device);
  const denied=env.GATE.denied;
  denied.add('invalid:'+ip);
  await check(429,list,token());
  denied.add('submit:'+ip);
  await check(429,request,device,registration);
  assert.equal((await devices()).items.length,0);
  denied.clear();
  await approve();
  denied.add('status:'+hash);
  await check(429,status,device);
  await check(200,status,token());
  denied.add('drawing:'+hash);
  await check(429,draw,device,drawing);
  assert.equal(env.LIMIT.used.length,0);
  denied.clear();
  env.LIMIT.denied.add('millnote-v1');
  await check(429,draw,device,drawing);
  assert.equal(provider.mock.callCount(),0);
  assert.ok(env.GATE.used.every(name=>!name.includes(device)));
});

test('Missing configuration, failed D1 queries and unavailable rate limiting fail closed',async t=>{
  const {device,owner,env,db,check,approve,provider}=fixture(t);
  await approve();
  for (const missing of ['DB','GATE','ADMIN_HASH']) {
    const broken={...env,[missing]:undefined};
    const res=await worker.fetch(post(draw,device,drawing),broken);
    assert.equal(res.status,503);
    const health=await worker.fetch(new Request(origin+'/health'),broken);
    assert.equal((await health.json()).ready,false);
  }
  db.exec('DROP TABLE devices');
  for (const [path,key,body] of [[list,owner,{}],[status,device,{}],[draw,device,drawing]]) {
    assert.deepEqual(await check(503,path,key,body),{error:'access_unavailable'});
  }
  env.GATE.limit=async()=>{throw Error('private limiter error');};
  assert.deepEqual(await check(503,status,device),{error:'access_unavailable'});
  assert.equal(provider.mock.callCount(),0);
});

test('An approved client receiving a provider 403 gets a 502, without losing device approval',async t=>{
  const {device,approve,provider,check}=fixture(t);
  await approve();
  provider.mock.mockImplementation(async()=>new Response('private upstream text',{status:403}));
  assert.deepEqual(await check(502,draw,device,drawing),{error:'provider_403'});
  assert.equal((await check(200,status,device)).status,'approved');
  assert.equal(provider.mock.callCount(),1);
});

test('Revocation while the drawing uploads stops the initial provider request',async t=>{
  const {device,env,approve,change,provider}=fixture(t);
  const row=await approve();
  const req=post(draw,device,drawing);
  const read=req.json.bind(req);
  req.json=async()=>{await change(row,'revoked');return read();};
  const reply=await worker.fetch(req,env);
  assert.equal(reply.status,403);
  assert.equal(provider.mock.callCount(),0);
});

test('Revocation during inference withholds the result',async t=>{
  const {device,approve,change,provider,check}=fixture(t);
  const row=await approve();
  provider.mock.mockImplementation(async()=>{await change(row,'revoked');return answer();});
  assert.deepEqual(await check(403,draw,device,drawing),{error:'access_denied'});
  assert.equal(provider.mock.callCount(),1);
});

test('Revocation after upstream headers but before the response body finishes withholds data',async t=>{
  const {device,approve,change,provider,check}=fixture(t);
  const row=await approve();
  provider.mock.mockImplementation(async()=>{
    const response=answer();
    const read=response.json.bind(response);
    response.json=async()=>{await change(row,'revoked');return read();};
    return response;
  });
  assert.deepEqual(await check(403,draw,device,drawing),{error:'access_denied'});
  assert.equal(provider.mock.callCount(),1);
});

test('A revoked device cannot use an outstanding provider retry',async t=>{
  const {device,approve,change,provider,check}=fixture(t);
  const row=await approve();
  provider.mock.mockImplementation(async()=>{
    await change(row,'revoked');
    return Response.json({error:{metadata:{provider_name:'test'}}},{status:429,headers:{'Retry-After':'1'}});
  });
  assert.deepEqual(await check(403,draw,device,drawing),{error:'access_denied'});
  assert.equal(provider.mock.callCount(),1);
});

function mailFixture(t){
  const f=fixture(t);
  const sent=[];
  Object.assign(f.env,{
    ADMIN_URL:'https://manager.example.org/admin',
    ALERT_TO:'owner@example.org',ALERT_FROM:'notify@example.org',
    MAILER:{send:async value=>{sent.push(value);return {messageId:'test-id'};}}
  });
  const jobs=()=>f.db.prepare('SELECT * FROM approval_mail').all();
  const due=()=>f.db.prepare('UPDATE approval_mail SET due=0 WHERE due IS NOT NULL').run();
  const retry=()=>worker.scheduled({cron:'*/5 * * * *'},f.env);
  return {...f,sent,jobs,due,retry};
}

test('Exactly one notification for the first request. No client controls the addresses or URL',async t=>{
  const {check,owner,device,env,sent,jobs,devices,change,retry}=mailFixture(t);
  await check(200,status,device);
  await check(400,request,device,{...registration,to:'other@example.org'});
  assert.equal(sent.length,0);
  const row=await check(200,request,device,registration,{'X-Forwarded-Host':'phish.invalid'});
  await check(200,request,device,registration);
  await check(200,status,device);
  await change((await devices()).items[0],'approved');
  await check(200,request,device,registration);
  await retry();
  assert.equal(sent.length,1);
  const mail=sent[0];
  assert.deepEqual(Object.keys(mail).sort(),['from','html','subject','text','to']);
  assert.equal(mail.to,env.ALERT_TO);
  assert.equal(mail.from,env.ALERT_FROM);
  assert.ok(mail.html.includes(env.ADMIN_URL));
  assert.ok(mail.text.includes(row.code.match(/.{4}/g).join(' ')));
  for(const secret of [owner,device,env.ADMIN_HASH,env.OPENROUTER_API_KEY,'phish.invalid'])
    assert.ok(!JSON.stringify(mail).includes(secret));
  assert.equal(jobs().length,0);
  assert.ok(!JSON.stringify(row).includes(env.ALERT_TO));
});

test('Notification is deferred without delaying the pending response',async t=>{
  const {env,device,jobs}=mailFixture(t);
  const queued=[];
  let release;
  env.MAILER.send=()=>new Promise(resolve=>{release=resolve});
  const response=await worker.fetch(post(request,device,registration),env,{waitUntil(p){queued.push(p);}});
  assert.equal((await response.json()).status,'pending');
  assert.equal(queued.length,1);
  assert.equal(jobs().length,1);
  release();
  await queued[0];
  assert.equal(jobs().length,0);
});

test('Failure is private and retried by the scheduler only when due, even across overlapping runs',async t=>{
  const {check,device,sent,env,due,retry,jobs}=mailFixture(t);
  const ok=env.MAILER.send;
  env.MAILER.send=async()=>{throw Error('sensitive failure info');};
  assert.equal((await check(200,request,device,registration)).status,'pending');
  assert.equal(jobs()[0].last_error,'SEND_FAILED');
  assert.equal(jobs()[0].attempts,1);
  env.MAILER.send=ok;
  await check(200,request,device,registration);
  await retry();
  assert.equal(sent.length,0);
  due();
  await worker.scheduled({cron:'0 0 * * *'},env);
  assert.equal(sent.length,0);
  await Promise.all([retry(),retry()]);
  assert.equal(sent.length,1);
  assert.equal(jobs().length,0);
});

test('A manager decision cancels queued retries and error backoff is bounded',async t=>{
  const {env,device,devices,change,retry,due,jobs,check}=mailFixture(t);
  let count=0;
  env.MAILER.send=async()=>{count++;throw Object.assign(Error('private'),{code:'E_RECIPIENT_NOT_ALLOWED'});};
  await check(200,request,device,registration);
  await change((await devices()).items[0],'rejected');
  due();await retry();
  assert.equal(count,1);
  assert.equal(jobs().length,0);
  await check(200,request,token(),registration);
  for(let i=0;i<8;i++){due();await retry();}
  assert.equal(count,6);
  assert.equal(jobs()[0].last_error,'E_RECIPIENT_NOT_ALLOWED');
  assert.equal(jobs()[0].due,null);
});

test('Applying the migration twice never queues historical applicants, accepting an unknown endpoint never sends',async t=>{
  const {db,device,env,jobs,sent,check}=mailFixture(t);
  db.exec('DROP TRIGGER queue_device_request; DROP TABLE approval_mail;');
  db.prepare('INSERT INTO devices(device_hash,code,name,platform) VALUES (?,?,?,?)').run(token(),'ABCDEF012345','older','windows');
  db.exec(schema);db.exec(schema);
  assert.equal(jobs().length,0);
  env.ADMIN_URL='https://good.example.org/admin?key=anything';
  await check(200,request,device,registration);
  assert.equal(sent.length,0);
  assert.equal(jobs().length,1);
});
