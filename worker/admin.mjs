// Owner-only control panel. No request data or credentials are interpolated
// into the HTML. The worker supplies a new CSP nonce for each GET /admin.
export default function adminPage(nonce) {
  if (typeof nonce !== 'string' || !/^[\w+/-]+={0,2}$/.test(nonce)) throw Error('Invalid nonce');
  return String.raw`<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex,nofollow">
<title>기기 승인 관리 · Millnote</title>
<style nonce="${nonce}">
:root{color-scheme:light;--ink:#152642;--secondary:#566984;--line:#dee5ef;--blue:#2359da;--red:#b32b3e}
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;background:#f5f7fb;color:var(--ink);font:15px/1.55 "Segoe UI","Malgun Gothic","Apple SD Gothic Neo",sans-serif;letter-spacing:-.025em;word-break:keep-all;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
button,input{color:inherit;font:inherit;letter-spacing:inherit;accent-color:var(--blue)}
button{display:inline-flex;justify-content:center;align-items:center;gap:7px;background:white;border:1px solid #d4ddeb;padding:0 15px;min-height:40px;border-radius:9px;font-weight:600;font-size:14px;cursor:pointer;white-space:nowrap}
button:hover{background:#f3f7ff;border-color:#b8c9ea}
button:disabled{opacity:.55;cursor:default}
button:focus-visible,input:focus-visible{outline:3px solid #87adfa;outline-offset:2px}
.primary{background:var(--blue);color:white;border-color:var(--blue)}
.primary:hover{background:#184ac2;border-color:#184ac2}
.danger{color:var(--red)}
.solid{background:var(--red);color:white;border-color:var(--red)}
.solid:hover{background:#91253a;border-color:#91253a}
input[type=password],input[type=search]{width:100%;min-width:0;height:46px;border:1px solid #cbd6e6;background:white;border-radius:9px;padding:0 13px;font-size:16px}
input::placeholder{color:#667791;font-size:14px}
svg{flex:none;display:block}
.icon{width:18px;height:18px;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;fill:none}
h1,h2,p{margin:0}
h1{font-size:29px;letter-spacing:-.055em;line-height:1.3}
h2{font-size:22px;letter-spacing:-.045em}
.wrap{width:min(1080px,calc(100% - 64px));margin:auto}
.row,.brand,nav,.tools,.tabs,.hint,.search,.review,.footer{display:flex;align-items:center}
nav,.row,.tools,.footer{justify-content:space-between;gap:14px}
header{background:white;border-bottom:1px solid var(--line)}
nav{height:68px}
.brand{gap:8px;font-size:23px;font-weight:750;letter-spacing:-1px}
.brand span{font-size:14px;letter-spacing:-.02em;border-left:1px solid var(--line);padding-left:16px;margin-left:8px;font-weight:600;color:var(--secondary)}
#logout{border:0;background:transparent;color:var(--secondary);padding:0}
#logout:hover{color:var(--blue)}
.panel{border:1px solid var(--line);border-radius:17px;background:white;box-shadow:0 5px 18px #10295704}
#signin{min-height:calc(90vh - 68px);display:grid;place-items:center;padding:36px 18px}
#login{width:min(100%,432px);padding:36px;box-shadow:0 12px 38px #15326509}
#login>.icon{color:var(--blue);height:46px;width:46px;padding:10px;border-radius:14px;background:#ebf1ff;margin-bottom:22px}
#login h1{font-size:26px}
#login p{margin-top:8px;color:var(--secondary);font-size:14px}
#login label{display:block;font-size:14px;font-weight:650;margin:25px 0 8px}
#login .primary{width:100%;min-height:47px;margin-top:16px;font-size:16px}
#login .privacy{padding-top:20px;margin-top:24px;border-top:1px solid var(--line);font-size:13px}
#login #loginError{color:var(--red)}
#dashboard{padding:42px 0 70px}
.heading,.sync{display:flex;align-items:center;gap:13px}
#pendingCount{color:#8d490a;background:#fff0d7;padding:5px 11px;border-radius:20px;font-size:14px;font-weight:700;white-space:nowrap}
#pendingCount.clear{background:#e5ebf4;color:#53657e}
#updated,.footer{color:var(--secondary);font-size:13px}
.hint{align-items:flex-start;gap:10px;padding:15px 18px;background:#eaf1ff;border:1px solid #d9e5ff;color:#294873;border-radius:12px;margin:20px 0 24px;font-size:14px}
.hint .icon{margin-top:2px;color:var(--blue)}
.hint strong{color:#153f94}
#message{padding:12px 16px;margin-bottom:16px;color:#156147;background:#e4f6ee;border-radius:10px;font-size:14px}
#message.error{color:#9d2437;background:#fff0f1;border:1px solid #f5d2d7}
.tools{padding:0 24px;border-bottom:1px solid var(--line)}
.tabs{gap:24px}
.tabs button{background:none;color:var(--secondary);border:0;border-bottom:3px solid transparent;border-radius:0;padding:3px 0 0;min-height:72px}
.tabs button[aria-pressed=true]{color:var(--blue);border-color:var(--blue)}
.tabs span{font:inherit;font-size:13px}
.search{position:relative;width:min(31%,268px)}
.search .icon{position:absolute;left:13px;color:var(--secondary)}
.search input{height:40px;padding-left:39px;font-size:14px}
table{width:100%;border-collapse:collapse;table-layout:fixed;text-align:left}
th,td{padding:17px 12px}
th{font-size:13px;font-weight:600;background:#f8fafd;color:var(--secondary);padding-block:12px}
th:first-child,td:first-child{padding-left:24px;width:25%}
th:nth-child(2){width:22%}
th:nth-child(3){width:13%}
th:nth-child(4){width:19%}
th:last-child,td:last-child{text-align:right;padding-right:24px}
td{border-block:1px solid #ebeff5;vertical-align:middle}
.person bdi{font-weight:650;display:block;line-height:1.4;overflow-wrap:anywhere;word-break:break-word}
.person small{display:block;margin-top:4px;color:var(--secondary);font-size:13px;letter-spacing:0}
code{font:600 16px/1.4 Consolas,ui-monospace,monospace;color:#1b3a67;letter-spacing:.025em;white-space:nowrap}
.status{border-radius:8px;padding:5px 10px;display:inline-block;font-size:13px;font-weight:650}
.pending{color:#8d490a;background:#fff1db}
.approved{color:#116441;background:#ddf5e9}
.rejected{color:#a42a38;background:#ffebee}
.revoked{color:#50607c;background:#e9edf5}
.date{font-size:14px;letter-spacing:0;color:var(--secondary)}
.actions{display:flex;align-items:center;justify-content:flex-end;gap:8px}
.actions button{min-height:38px;padding:0 13px}
.again{border-color:#c4d6fc;color:#174fb7}
#empty{text-align:center;padding:60px 20px;color:var(--secondary);font-size:14px;border-bottom:1px solid #ebeff5}
#empty strong{display:block;font-size:17px;color:var(--ink);margin-bottom:5px}
.footer{min-height:60px;padding:12px 24px;flex-wrap:wrap}
dialog{width:min(422px,calc(100% - 32px));border:0;border-radius:17px;padding:27px;box-shadow:0 20px 80px #101f4533;color:var(--ink)}
dialog::backdrop{background:#0b18395e}
dialog .detail{border:1px solid var(--line);background:#f5f8fd;padding:16px;border-radius:11px;margin:16px 0;overflow-wrap:anywhere}
dialog #targetName{font-size:16px;font-weight:700}
dialog #targetInfo{display:block;font-size:13px;color:var(--secondary);margin:2px 0 12px}
dialog code{display:block;font-size:22px;color:var(--blue)}
dialog p,.review{font-size:14px}
.review{align-items:flex-start;gap:9px;font-weight:600;margin-top:15px;cursor:pointer}
.review input{width:18px;height:18px;margin:2px 0;flex:none}
dialog .actions{margin-top:24px}
dialog .actions button{min-height:44px;flex:1}
@media(max-width:940px){
  .wrap{width:calc(100% - 36px)}
  .tabs{gap:18px}
  th,td{padding-inline:7px}
  th:first-child,td:first-child{width:22%;padding-left:17px}
  th:last-child,td:last-child{width:24%;padding-right:17px}
  code{font-size:14px}
  .tools,.footer{padding-inline:17px}
  .actions button{padding:0 11px}
}
@media(max-width:760px){
  .wrap{width:calc(100% - 28px)}
  nav{height:59px}
  .brand{font-size:20px;gap:6px}
  .brand svg{width:29px}
  .brand span{font-size:13px;margin-left:4px;padding-left:10px}
  #signin{min-height:calc(88vh - 59px)}
  #login{padding:26px 21px}
  #dashboard{padding:26px 0 50px}
  h1{font-size:23px}
  .heading{gap:8px}
  #pendingCount{font-size:12px;padding:4px 8px}
  #updated{display:none}
  #refresh{padding:0 10px;gap:5px;font-size:13px}
  .hint{padding:12px;margin:14px 0 17px;font-size:13px;gap:7px}
  .panel{border-radius:14px}
  .tools{flex-direction:column;gap:0;padding-inline:15px}
  .search{width:100%;padding:14px 0 0;order:-1}
  .search input{font-size:16px;height:43px}
  .tabs{gap:0;justify-content:space-between;width:100%}
  .tabs button{font-size:13px;min-height:50px;gap:4px}
  .tabs span{display:none}
  table,tbody,td{display:block}
  thead{position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden}
  tbody tr{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:13px 8px;align-items:center;padding:17px 15px;border-bottom:1px solid var(--line)}
  td,td:first-child,td:last-child{padding:0;width:auto;border:none}
  .person{grid-area:1/1}
  .person small{margin-top:2px}
  .state{grid-area:1/2;text-align:right}
  .requestCode{grid-area:2/1}
  .requestCode code{font-size:16px}
  .date{grid-area:2/2;text-align:right;font-size:12px}
  .controls{grid-column:1/-1}
  .actions button{flex:1;min-height:43px}
  .footer{padding:13px 15px}
  #more{width:100%;min-height:43px}
}
@media(max-width:380px){
  .row{gap:5px}
  h1{font-size:21px}
  #refresh .icon{display:none}
  .requestCode code{font-size:15px}
  .date{max-width:84px;font-size:11px}
  dialog{padding:21px}
}
</style>
</head>
<body>
<header>
  <nav class="wrap" aria-label="관리자">
    <div class="brand">
      <svg aria-hidden="true" viewBox="0 0 36 36" width="34" height="34">
        <path fill="#235be5" d="M2 11 18 2l16 9-16 9zM2 16l16 9 16-9v6l-16 9-16-9z"/>
        <path fill="#78b6ff" d="M18 25v6L2 22v-6z"/>
      </svg>
      Millnote <span>관리자</span>
    </div>
    <button type="button" id="logout" hidden>
      <svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="M10 4H4v16h6M9 12h12M16 7l5 5-5 5"/></svg>
      로그아웃
    </button>
  </nav>
</header>
<main>
  <section id="signin" aria-labelledby="signinTitle">
    <form id="login" class="panel" method="post" autocomplete="off">
      <svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3"/></svg>
      <h1 id="signinTitle">관리자 로그인</h1>
      <p>기기별 사용 요청을 검토하고 승인을 관리합니다.</p>
      <label for="key">관리자 키</label>
      <input id="key" type="password" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="64자리 관리자 키를 붙여넣으세요" required>
      <p id="loginError" role="alert" hidden></p>
      <button id="enter" class="primary" type="submit">로그인</button>
      <p class="privacy">이 페이지는 키를 저장하지 않습니다. 다시 접속할 때 키를 입력하세요.</p>
    </form>
  </section>
  <section id="dashboard" class="wrap" aria-labelledby="pageTitle" hidden>
    <div class="row">
      <div class="heading">
        <h1 id="pageTitle">기기 승인 관리</h1>
        <span id="pendingCount"></span>
      </div>
      <div class="sync">
        <span id="updated"></span>
        <button id="refresh">
          <svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="M20 10A8 8 0 1 0 19 17M20 4v6h-6"/></svg>
          새로고침
        </button>
      </div>
    </div>
    <div class="hint">
      <svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="M12 2 4 5v6c0 5 4 9 8 11 4-2 8-6 8-11V5zM8.5 12l2.5 2.5 5-5"/></svg>
      <p>이름은 사용자가 직접 입력합니다. 승인 전 <strong>사용자 기기에 표시된 요청 코드 12자리</strong>를 아래 목록과 대조하세요.</p>
    </div>
    <div id="message" role="status" hidden></div>
    <div id="records" class="panel">
      <div class="tools">
        <div id="tabs" class="tabs" role="group" aria-label="승인 상태"></div>
        <label class="search">
          <svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></svg>
          <input id="search" type="search" autocomplete="off" placeholder="이름 또는 요청 코드 검색" aria-label="이름 또는 요청 코드 검색">
        </label>
      </div>
      <table aria-label="기기 사용 요청">
        <thead><tr><th>이름 및 기기</th><th>요청 코드</th><th>상태</th><th>요청일시 (한국)</th><th>관리</th></tr></thead>
        <tbody id="items"></tbody>
      </table>
      <div id="empty" hidden><strong id="emptyTitle"></strong><span id="emptyHint"></span></div>
      <div class="footer">
        <span id="summary" role="status"></span>
        <button id="more" hidden>이전 요청 더 보기</button>
      </div>
    </div>
  </section>
</main>
<dialog id="decision" aria-labelledby="question" aria-describedby="result">
  <h2 id="question"></h2>
  <div class="detail">
    <bdi id="targetName"></bdi>
    <span id="targetInfo"></span>
    <code id="targetCode"></code>
  </div>
  <p id="result"></p>
  <label id="review" class="review"><input type="checkbox" id="checked">사용자 기기의 요청 코드와 일치합니다.</label>
  <div class="actions">
    <button id="cancel" autofocus>취소</button>
    <button id="confirm"></button>
  </div>
</dialog>
<noscript>관리자 페이지를 사용하려면 자바스크립트를 켜세요.</noscript>
<script nonce="${nonce}">
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const labels = {all:'전체', pending:'대기', approved:'승인', rejected:'거절', revoked:'승인 해제'};
  const states = ['pending','approved','rejected','revoked'];
  const platform = row => row.platform==='android' ? 'Android' : 'Windows';
  const code = row => row.code.match(/.{4}/g).join(' ');
  const date = new Intl.DateTimeFormat('ko-KR',{
    timeZone:'Asia/Seoul', year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  });
  const when = seconds => date.format(seconds*1000);
  const validInt = n => Number.isSafeInteger(n) && n>=0;
  const validTime = n => validInt(n) && n<=8640000000000;
  const target = $('decision');
  const elements = new Map();
  let key='', active=null, rows=[], next=null, counts={}, filter='pending', selected=null;

  function el(tag,text,css) {
    const node=document.createElement(tag);
    if (text!=null) node.textContent=text;
    if (css) node.className=css;
    return node;
  }
  function notify(message='',error=false) {
    const box=$('dashboard').hidden ? $('loginError') : $('message');
    box.classList.toggle('error',error);
    box.hidden=!message;
    box.textContent=message;
  }
  function clearDecision() {
    selected=null;
    $('checked').checked=false;
    for (const id of ['targetName','targetInfo','targetCode']) $(id).textContent='';
    if (target.open) target.close();
  }
  function logout(message='') {
    if (active) active.abort();
    key=''; active=null; rows=[]; next=null; counts={}; filter='pending';
    clearDecision();
    $('items').replaceChildren();
    $('search').value=''; $('key').value='';
    $('key').disabled=$('enter').disabled=false;
    $('enter').textContent='로그인';
    $('dashboard').hidden=$('logout').hidden=true;
    $('signin').hidden=false;
    for (const id of ['message','updated','pendingCount','summary']) $(id).textContent='';
    for (const {count} of elements.values()) count.textContent='';
    notify(message,true);
    $('key').focus();
  }
  function busy(value) {
    $('records').setAttribute('aria-busy',String(value));
    $('key').disabled=$('enter').disabled=$('refresh').disabled=$('more').disabled=value;
    for (const btn of $('items').querySelectorAll('button')) btn.disabled=value;
    $('enter').textContent=value ? '확인 중…' : '로그인';
    $('more').textContent=value ? '불러오는 중…' : '이전 요청 더 보기';
  }
  async function post(path,body,controller) {
    const timer=setTimeout(()=>controller.abort(),18000);
    try {
      const response=await fetch('/v1/admin/'+path,{
        method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
        body:JSON.stringify(body),mode:'same-origin',credentials:'omit',
        redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal
      });
      if (!response.ok) throw Object.assign(Error(),{status:response.status});
      const data=await response.json();
      if (controller!==active || controller.signal.aborted) throw Error();
      return data;
    } finally {clearTimeout(timer);}
  }
  function failure(error) {
    if (error.status===429) return '요청이 많습니다. 잠시 후 다시 시도하세요.';
    if (error.status===409) return '다른 곳에서 처리된 요청입니다. 최신 상태를 확인하세요.';
    return '서버 응답을 확인할 수 없습니다. 연결을 확인한 뒤 다시 시도하세요.';
  }
  async function run(job) {
    if (active) return;
    const controller=active=new AbortController();
    notify();
    busy(true);
    try {
      await job(controller);
    } catch (error) {
      if (controller!==active) return;
      if (error.status===401) return logout('관리자 키가 올바르지 않습니다. 키를 확인하고 다시 로그인하세요.');
      if ($('dashboard').hidden) return logout(failure(error));
      notify(failure(error),true);
    } finally {
      if (active===controller) {
        active=null;
        busy(false);
      }
    }
  }
  function validRow(row) {
    return row && validInt(row.id) && validInt(row.version) && states.includes(row.status) &&
      ['windows','android'].includes(row.platform) && typeof row.name==='string' &&
      typeof row.code==='string' && /^[A-F0-9]{12}$/.test(row.code) &&
      validTime(row.created) && validTime(row.updated);
  }
  async function list(controller,cursor=null) {
    const data=await post('list',cursor==null ? {} : {cursor},controller);
    if (!data || !Array.isArray(data.items) || !data.items.every(validRow) ||
        !(data.next===null || validInt(data.next)) ||
        !states.every(s=>validInt(data.counts?.[s]))) throw Error();
    const merged=new Map((cursor==null ? [] : rows).map(r=>[r.id,r]));
    for (const row of data.items) merged.set(row.id,row);
    rows=Array.from(merged.values());
    counts=data.counts;
    counts.all=states.reduce((sum,s)=>sum+counts[s],0);
    next=data.next;
    if ($('dashboard').hidden) filter=counts.pending ? 'pending' : 'all';
    $('updated').textContent=when(Date.now()/1000)+' 기준';
    $('pendingCount').textContent='승인 대기 '+counts.pending+'건';
    $('pendingCount').classList.toggle('clear',!counts.pending);
    for (const [s,{count}] of elements) count.textContent=counts[s].toLocaleString('ko-KR');
    render();
  }
  function promptDecision(row,status,label) {
    if (active || target.open) return;
    selected={id:row.id,version:row.version,status};
    const approving=status==='approved';
    $('question').textContent=status==='revoked' ? '기기 승인을 해제할까요?' :
      status==='rejected' ? '사용 요청을 거절할까요?' : '이 기기를 '+label+'할까요?';
    $('targetName').textContent=row.name;
    $('targetInfo').textContent=platform(row)+' · '+when(row.created)+' 요청';
    $('targetCode').textContent=code(row);
    $('result').textContent=approving ? '승인하면 이 기기에서 Millnote를 사용할 수 있습니다. 유료 AI 분석과 공정 채팅의 ‘AI로 보내기’는 관리자의 OpenRouter 크레딧을 사용합니다.' :
      status==='rejected' ? '사용 요청이 거절됩니다. 나중에 다시 승인할 수 있습니다.' :
      '이 기기의 사용 권한을 해제합니다. 나중에 다시 승인할 수 있습니다.';
    $('review').hidden=!approving;
    $('checked').checked=false;
    $('confirm').textContent=label;
    $('confirm').className=approving ? 'primary' : 'solid';
    $('confirm').disabled=approving;
    target.showModal();
  }
  function item(row) {
    const tr=el('tr');
    const person=el('td',null,'person'),request=el('td',null,'requestCode');
    person.append(el('bdi',row.name),el('small',platform(row)));
    const f=row.failure;
    if(f){
      const causes={length:'추론·출력 토큰 한도 도달',empty:'판독 항목 없음',invalid_json:'결과 JSON 형식 오류',
        filtered:'제공사 응답 제한',timeout:'응답 시간 초과',upstream_failed:'OpenRouter 연결 실패',
        decode_failed:'OpenRouter 응답 해석 실패',unexpected_model:'모델 불일치',unexpected_effort:'추론 설정 불일치',
        result:'응답 미완료',provider_error:'제공사 처리 실패',provider_limit:'제공사 요청 한도',
        provider_402:'잔액 또는 결제 한도',provider_403:'제공사 요청 거부'};
      person.append(el('small','최근 분석 오류 '+when(f.occurred)+' · '+f.http_status+' · '+(causes[f.reason]||f.reason)));
    }
    request.append(el('code',code(row)));
    const state=el('td',null,'state');
    state.append(el('span',labels[row.status],'status '+row.status));
    state.title='마지막 변경 '+when(row.updated);
    const actions=el('div',null,'actions');
    function add(status,label,css) {
      const btn=el('button',label,css);
      btn.disabled=!!active;
      btn.onclick=()=>promptDecision(row,status,label);
      actions.append(btn);
    }
    if (row.status==='pending') {
      add('rejected','거절','danger');
      add('approved','승인','primary');
    } else if (row.status==='approved') add('revoked','승인 해제','danger');
    else add('approved','다시 승인','again');
    const controls=el('td',null,'controls');
    controls.append(actions);
    tr.append(person,request,state,el('td',when(row.created),'date'),controls);
    return tr;
  }
  function render() {
    for (const [s,{btn}] of elements) btn.setAttribute('aria-pressed',String(filter===s));
    const term=$('search').value.trim().toLowerCase();
    const digits=term.replace(/[\s-]/g,'').toUpperCase();
    const visible=rows.filter(row=>(filter==='all'||row.status===filter) &&
      (row.name.toLowerCase().includes(term) || (digits && row.code.includes(digits))));
    const nodes=document.createDocumentFragment();
    for (const row of visible) nodes.append(item(row));
    $('items').replaceChildren(nodes);
    $('empty').hidden=!!visible.length;
    $('emptyTitle').textContent=next!=null ? '불러온 요청 중 일치하는 항목이 없습니다.' :
      term ? '일치하는 요청이 없습니다.' :
      filter==='pending' ? '현재 대기 중인 요청이 없습니다.' : '표시할 요청이 없습니다.';
    $('emptyHint').textContent=next!=null ? '이전 요청을 더 불러와 확인하세요.' :
      term ? '검색어나 상태 필터를 바꿔 보세요.' : '새로고침하면 최신 요청을 확인할 수 있습니다.';
    $('summary').textContent='전체 '+counts.all+'건 중 '+visible.length+'건 표시'+
      (next!=null ? ' · '+rows.length+'건 불러옴' : '');
    $('more').hidden=next==null;
  }
  for (const [s,label] of Object.entries(labels)) {
    const btn=el('button',label),count=el('span');
    btn.append(count);
    btn.onclick=()=>{filter=s; render();};
    elements.set(s,{btn,count});
    $('tabs').append(btn);
  }
  $('login').onsubmit=e=>{
    e.preventDefault();
    if (active) return;
    key=$('key').value.trim();
    $('key').value='';
    if (!/^[0-9a-f]{64}$/.test(key)) return logout('영문 소문자 a~f와 숫자로 된 64자리 관리자 키를 입력하세요.');
    run(async controller=>{
      await list(controller);
      $('signin').hidden=true;
      $('dashboard').hidden=$('logout').hidden=false;
      notify();
    });
  };
  $('logout').onclick=()=>logout();
  $('search').oninput=render;
  $('refresh').onclick=()=>run(async controller=>{
    notify('최신 요청을 불러오고 있습니다.');
    await list(controller);
    notify('목록을 새로 불러왔습니다.');
  });
  $('more').onclick=()=>run(controller=>list(controller,next));
  $('cancel').onclick=clearDecision;
  target.oncancel=clearDecision;
  $('checked').onchange=()=>{$('confirm').disabled=!$('checked').checked;};
  $('confirm').onclick=()=>{
    if (active || !selected || (selected.status==='approved' && !$('checked').checked)) return;
    const decision=selected;
    clearDecision();
    run(async controller=>{
      notify('승인 상태를 변경하고 있습니다.');
      let message,conflict=false;
      try {
        const data=await post('decide',decision,controller);
        if (data?.ok!==true) throw Error();
        message={approved:'기기를 승인했습니다.',rejected:'사용 요청을 거절했습니다.',revoked:'기기 승인을 해제했습니다.'}[decision.status];
      } catch (error) {
        if (error.status===401 || error.status===429 || controller!==active) throw error;
        if (error.status!==409) {
          rows=[]; next=null;
          render();
          return notify('처리 결과를 확인하지 못했습니다. 다시 시도하기 전에 새로고침으로 현재 상태를 확인하세요.',true);
        }
        conflict=true;
        message=failure(error);
      }
      // Never retry a decision. Discard old versions even if reloading fails.
      rows=[]; next=null;
      render();
      try { await list(controller); }
      catch (error) {
        if (error.status===401 || controller!==active) throw error;
        return notify(message+' 최신 목록을 불러오지 못했습니다. 새로고침하세요.',true);
      }
      notify(message,conflict);
    });
  };
  window.addEventListener('pagehide',()=>logout());
})();
</script>
</body>
</html>`;
}
