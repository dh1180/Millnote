import adminPage from './admin.mjs';

const hex64=/^[0-9a-f]{64}$/;
const utf8=new TextEncoder();
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const json=(data,status=200)=>Response.json(data,{status,headers});
const fail=status=>json({error:'access_denied'},status);
const positive=n=>Number.isSafeInteger(n)&&n>0;
const analysisRoutes=new Set(['/v1/drawing','/v2/drawing','/v3/drawing','/v3/process']);
const routes=new Set(['/v1/admin/list','/v1/admin/decide','/v1/access/status','/v1/access/request',...analysisRoutes]);

async function digest(domain,token){
  const bytes=await crypto.subtle.digest('SHA-256',utf8.encode('millnote-'+domain+':v1:'+token));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
function sameHash(a,b){
  if(crypto.subtle.timingSafeEqual)return crypto.subtle.timingSafeEqual(utf8.encode(a),utf8.encode(b));
  let diff=a.length^b.length;
  for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
function page(){
  const nonce=crypto.randomUUID().replaceAll('-','');
  return new Response(adminPage(nonce),{headers:{...headers,'Content-Type':'text/html; charset=utf-8',
    'X-Frame-Options':'DENY','Cross-Origin-Opener-Policy':'same-origin',
    'Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
  }});
}

async function list(db,body){
  if(Object.keys(body).some(k=>k!=='cursor')||('cursor' in body&&!positive(body.cursor)))return fail(400);
  const {results:items}=await db.prepare(
    'SELECT id,code,platform,name,status,created,updated,version FROM devices WHERE id < ? ORDER BY id DESC LIMIT 101'
  ).bind(body.cursor??Number.MAX_SAFE_INTEGER).all();
  if(items.length){
    try{
      const failures=await db.prepare(`SELECT device_id,occurred,http_status,reason FROM drawing_failures
        WHERE device_id BETWEEN ? AND ? AND occurred>=unixepoch()-86400`)
        .bind(items.at(-1).id,items[0].id).all();
      const byId=new Map(failures.results.map(({device_id,...failure})=>[device_id,failure]));
      for(const row of items)if(byId.has(row.id))row.failure=byId.get(row.id);
    }catch{ /* Keep approvals available during schema rollout. */ }
  }
  const counts={pending:0,approved:0,rejected:0,revoked:0};
  const grouped=await db.prepare('SELECT status,COUNT(*) AS n FROM devices GROUP BY status').all();
  for(const row of grouped.results)counts[row.status]=row.n;
  const next=items.length>100?items[99].id:null;
  return json({items:items.slice(0,100),next,counts});
}
async function decide(db,body){
  const {id,version,status}=body;
  if(Object.keys(body).length!==3||!positive(id)||!positive(version)||
      !['approved','rejected','revoked'].includes(status))return fail(400);
  // A stale browser tab must not reverse a newer decision.
  const result=await db.prepare(`
    UPDATE devices SET status=?, updated=unixepoch(), version=version+1
    WHERE id=? AND version=? AND (
      (status='pending' AND ? IN ('approved','rejected')) OR
      (status='approved' AND ?='revoked') OR
      (status IN ('rejected','revoked') AND ?='approved')
    )`).bind(status,id,version,status,status,status).run();
  return result.meta.changes===1?json({ok:true}):fail(409);
}

export function configured(env){
  return !!(env.DB&&env.GATE&&hex64.test(env.ADMIN_HASH||''));
}
export async function approved(db,hash){
  const row=await db.prepare('SELECT status FROM devices WHERE device_hash=?').bind(hash).first();
  return row?.status==='approved';
}

// Authorized inference continues with the hashed credential for revalidation.
// Don't consume the image or chat message until the device is approved.
export async function access(request,url,env){
  const path=url.pathname;
  if(request.method==='GET'&&path==='/admin')return page();
  if(request.method!=='POST'||!routes.has(path))return fail(404);
  if(!configured(env))return fail(503);
  const origin=request.headers.get('Origin');
  if(origin!==null&&origin!==url.origin)return fail(403);
  const token=/^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('Authorization')||'')?.[1];
  const ip=request.headers.get('CF-Connecting-IP')||'local';
  const limit=async key=>(await env.GATE.limit({key})).success;
  const admin=path.startsWith('/v1/admin/');
  if(!token||admin&&!sameHash(await digest('admin',token),env.ADMIN_HASH))
    return fail(await limit('invalid:'+ip)?401:429);
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return fail(415);
  const hash=admin?null:await digest('device',token);
  if(analysisRoutes.has(path)){
    // Keep one per-device budget for both chat and drawing requests.
    if(!await limit('drawing:'+hash))return fail(429);
    return await approved(env.DB,hash)?{hash}:fail(403);
  }
  const size=Number(request.headers.get('Content-Length'));
  if(!(size>0&&size<=2048))return fail(413);
  const body=await request.json().catch(()=>null);
  if(!body||typeof body!=='object'||Array.isArray(body))return fail(400);
  if(admin)return path==='/v1/admin/list'?list(env.DB,body):decide(env.DB,body);

  const code=hash.slice(0,12).toUpperCase();
  if(path==='/v1/access/request'){
    const {name,platform}=body;
    if(Object.keys(body).length!==2||!['windows','android'].includes(platform)||typeof name!=='string'||
        /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name)||
        !name.trim()||name.trim().length>32||!/^(?:[^\uD800-\uDFFF]|[\uD800-\uDBFF][\uDC00-\uDFFF])+$/.test(name))return fail(400);
    if(!await limit('submit:'+ip))return fail(429);
    await env.DB.prepare(
      'INSERT INTO devices(device_hash,code,name,platform) VALUES (?,?,?,?) ON CONFLICT(device_hash) DO NOTHING'
    ).bind(hash,code,name.trim(),platform).run();
  }else{
    if(Object.keys(body).length)return fail(400);
    if(!await limit('status:'+hash))return fail(429);
  }
  const row=await env.DB.prepare('SELECT name,status FROM devices WHERE device_hash=?').bind(hash).first();
  return json({code,name:row?.name??'',status:row?.status??'new'});
}
