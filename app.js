'use strict';
const $=id=>document.getElementById(id), esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const num=n=>Number(n).toLocaleString('ko-KR'),won=n=>num(n)+'원';
const icons={
 edit:'M14 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-8 M9 11l9-9 4 4-9 9-5 1z',
 archive:'M3 4h18v5H3z M5 9v11h14V9 M10 13h4',
 gear:'M10 2h4l1 3 2 1 3-.5 2 3.5-2 2v2l2 2-2 3.5-3-.5-2 1-1 3h-4l-1-3-2-1-3 .5-2-3.5 2-2v-2L2 9l2-3.5 3 .5 2-1z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',down:'M6 9l6 6 6-6',
 pencil:'M4 15 16 3a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3L9 20l-6 1z M13 6l5 5',
 save:'M4 3h13l4 4v14H3V3z M8 3v6h8V3 M7 21v-8h10v8',
 download:'M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5',upload:'M12 16V3m-5 5 5-5 5 5M3 15v5h18v-5',
 star:'M10 3Q9 11 2 12q7 1 8 9 1-8 8-9-7-1-8-9z M19 2v6M16 5h6',
 expand:'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.3',x:'M6 6l12 12M6 18 18 6'};
const ic=name=>`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
document.querySelectorAll('[data-ic]').forEach(e=>e.insertAdjacentHTML('afterbegin',ic(e.dataset.ic)));
let seq=0;const pending=new Map();
chrome.webview.addEventListener('message',event=>{
 const {id,data,error}=event.data, p=pending.get(id); if(!p)return;
 pending.delete(id);error?p.reject(new Error(error)):p.resolve(data);
});
function call(action,args={}){return new Promise((resolve,reject)=>{
 const id=++seq;pending.set(id,{resolve,reject});chrome.webview.postMessage({id,action,args});
})}
let timer;
function toast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,3800)}
function fail(e){
 if($('modal').open){
  let el=$('modalContent').querySelector('.err');
  if(!el){el=document.createElement('p');el.className='err';$('modalContent').append(el)}
  el.textContent=e.message;
 }else toast(e.message);
}
window.addEventListener('unhandledrejection',e=>fail(e.reason));
function closeDialog(){ $('modal').close() }
$('close').onclick=closeDialog;
$('modal').addEventListener('close',()=>{if(!$('modal').open){$('modalContent').replaceChildren();$('modalActions').replaceChildren()}});
function dialog(title,html,actions=[]){
 $('modalTitle').textContent=title;$('modalContent').innerHTML=html;
 $('modalActions').replaceChildren();
 for(const [label,handler,css=''] of actions){
  let btn=document.createElement('button');btn.textContent=label;btn.className=css;
  btn.onclick=async()=>{btn.disabled=true;try{await handler()}catch(e){fail(e)}finally{btn.disabled=false}};
  $('modalActions').append(btn);
 }
 if(!$('modal').open)$('modal').showModal();
}
const cancel=['취소',closeDialog];
const schema={
 length:['길이','mm',0.001,10000],width:['폭','mm',0.001,10000],height:['두께 / 높이','mm',0.001,10000],
 holes:['일반 홀','개',0,10000,1],slots:['장공','개',0,10000,1],pockets:['포켓 · 홈','개',0,10000,1],taps:['탭 홀','개',0,10000,1],
 faces:['셋업 방향','면',1,20,1],tolerance:['공차 (±)','mm',0.00001,100],ra:['거칠기 Ra','µm',0.001,1000],
 extra:['마감 · 추가비 / 개','원',0,1e9,1],hourly:['시간당 가공비','원',0,1e8,1],markup:['원가 가산율','%',0,1000],
 barDiameter:['환봉 지름 (선택)','mm',0,10000],materialCost:['개당 소재비','원',0,1e9,1],setupCost:['셋업 · 지그비 (1회)','원',0,1e9,1],minutes:['개당 가공 시간','분',0,1e6]};
const flags={curved:'곡면 정삭',jig:'전용 지그',boss:'단차 보스',cross:'교차 유로'};
const overrides=['materialCost','setupCost','minutes','barDiameter'];
const fieldNames={material:'재질',...Object.fromEntries(Object.entries(schema).map(([k,v])=>[k,v[0]])),...flags};
const all=[...Object.keys(fieldNames),'vat','qty','memo','range','floorSetup'];
const base={material:'',length:'',width:'',height:'',holes:0,slots:0,pockets:0,taps:0,faces:1,tolerance:0.1,ra:3.2,extra:0,hourly:Pricing.defaultHourly,barDiameter:'',floorSetup:true,markup:0,materialCost:'',setupCost:'',minutes:'',qty:1,range:false,vat:false,memo:'',curved:false,jig:false,boss:false,cross:false};
function input(k){
 const [title,unit,min,max,step='any']=schema[k];
 return `<label>${title}<span class="input"><input id="${k}" type="number" min="${min}" max="${max}" step="${step}" ${k==='barDiameter'?'placeholder="각재"':overrides.includes(k)?'placeholder="자동"':'required placeholder="입력"'}><em>${unit}</em></span></label>`
}
$('dims').innerHTML=`<label>재질<span class="input"><select id="material"><option value="">재질 선택</option>${Pricing.materials.map(m=>`<option>${m.id}</option>`).join('')}</select></span></label>`+['length','width','height'].map(input).join('');
$('features').innerHTML=['holes','slots','pockets','taps','faces','tolerance','ra','extra'].map(input).join('');
$('checks').innerHTML=Object.entries(flags).map(([k,label])=>`<label class="check"><input id="${k}" type="checkbox">${label}</label>`).join('');
$('rates').innerHTML=['hourly','markup',...overrides].map(input).join('');
const presets=[null,
 {name:'반원형 가이드 바',filename:'Guide_bar.png',spec:{material:'SUS304',length:120,width:12,height:8,holes:1,slots:2,pockets:1,faces:2,curved:true,jig:true,barDiameter:15,qty:10},note:'설명용 예제입니다. Ø15 환봉을 기준으로 계산했습니다. 재질과 홈 R값, 카운터보어 규격은 원본 CAD로 확인하세요. 개략도는 형상 설명용입니다.'},
 {name:'교차 유로 블록',filename:'Flow_block.png',spec:{material:'SM45C',length:65,width:40,height:55,holes:1,taps:3,faces:4,boss:true,cross:true,extra:7500},note:'예제 기준 Ø24/20 단차 보스와 M12×1.5 탭 3곳입니다. 관통 보어 1개, 셋업 4방향, 마감비 7,500원은 계산 가정입니다. 교차부 버 제거와 세척을 확인하세요.'}];
let state={}, dirty=false, busy=false, current=null, zoom=1,x=0,y=0,drag=null,active='spec',config;
const read=()=>Object.fromEntries(all.map(k=>[k,$(k).type=='checkbox'?$(k).checked:$(k).value]));
function fill(spec){for(const k of all)if(Object.hasOwn(spec,k)){if($(k).type=='checkbox')$(k).checked=!!spec[k];else $(k).value=spec[k]??''}}
function tab(t){active=t;for(const n of ['spec','cost','note']){$(n).hidden=n!=t;$(n+'Tab').classList.toggle('chosen',t==n)}}
for(const t of ['spec','cost','note'])$(t+'Tab').onclick=()=>tab(t);
function change(){if(!Pricing.bars[$('material').value])$('barDiameter').value='';dirty=true;calculate()}
for(const k of all)$(k).addEventListener('input',change);
$('resetRates').onclick=()=>{fill({materialCost:'',setupCost:'',minutes:'',hourly:Pricing.defaultHourly,floorSetup:true});change()};
function setQty(q){$('qty').value=Math.max(1,Math.min(999999,q));change()}
$('less').onclick=()=>setQty(+$('qty').value-1);
$('more').onclick=()=>setQty(+$('qty').value+1);
function row(a,b){return `<div class="line"><span>${a}</span><b>${b}</b></div>`}
function calculate(){
 $('barDiameter').disabled=busy||!Pricing.bars[$('material').value];
 const s=read(),q=Number(s.qty);
 $('unitHead').textContent=s.range?'단가 ±20% (VAT 별도)':'단가 (VAT 별도)';
 current=null;
 try{
  if(!s.material || !s.width || !s.height || !s.length)throw Error('재질과 길이·폭·두께를 입력하세요.');
  if(!$('qty').checkValidity()||!q)throw Error('수량은 1~999,999 사이 정수로 입력하세요.');
  for(const k in schema)if(!$(k).checkValidity())throw Error(fieldNames[k]+' 입력값을 확인하세요.');
  const r=Pricing.estimate(s,q),auto=Pricing.estimate({...s,minutes:'',materialCost:'',setupCost:''},q);
  const compare=[...new Set([1,5,10,50,q])].sort((a,b)=>a-b).map(n=>[n,Pricing.estimate(s,n)]);
  current={s,q,r,compare};
  $('total').textContent=num(r.total);
  $('unit').textContent=`개당 ${won(r.unit)}  ·  ${num(q)}개  ·  ${s.vat?'VAT '+won(r.vat)+' 포함':'VAT 별도'}`;
  $('duration').textContent=`개당 ${num(r.minutes)}분 가공`;
  const costs=[['소재비',r.material*q,'#2a61db'],['가공비',r.machining*q,'#4db6b1'],['셋업 · 지그비',r.setup,'#f2af54','1회'],['마감 · 추가비',Number(s.extra)*q,'#9f8ae4']];
  const markup=r.subtotal-costs.reduce((p,a)=>p+a[1],0);
  $('stripe').innerHTML=costs.filter(c=>c[1]).map(c=>`<div style="flex:${c[1]};background:${c[2]}" title="${c[0]} ${won(c[1])}"></div>`).join('');
  $('breakdown').innerHTML=costs.map(([k,n,c,u])=>row(`<i style="background:${c}"></i>${k} ${u?'<small>'+u+'</small>':''}`,won(n))).join('')+(markup?row(+s.markup?'가산액 · 단가 반올림':'단가 반올림',won(markup)):'')+
  `<div class="divider">${row('공급가액',won(r.subtotal))}${s.vat?row('부가세 (10%)',won(r.vat)):''}</div>`;
  $('tierRows').innerHTML=compare.map(([n,o])=>`<tr data-q="${n}" tabindex="0" class="${n===q?'pick':''}"><td>${num(n)}개</td><td>${(s.range?num(o.low)+'~'+won(o.high):won(o.unit))}</td><td>${won(o.subtotal)}</td></tr>`).join('');
  $('auto').textContent=`${auto.diameter?'환봉 Ø'+auto.diameter:'각재 가정'} · ${num(auto.rate)}원/kg · 소재 ${won(auto.material)}/개 (${auto.weight.toFixed(3)} kg), 셋업 ${won(auto.setup)}, 가공 ${num(auto.minutes)}분/개. 직접 입력한 값이 우선합니다. 환봉은 SUS304·S45C 전용입니다.`;
  $('warnings').textContent=[state.note,...r.notes].filter(Boolean).join(' ')||'실제 공차, 모따기, 후처리 및 공구 접근 방향을 확인하세요.';
 }catch(e){
  $('total').textContent='—';$('unit').textContent=e.message;$('duration').textContent='';$('stripe').replaceChildren();$('breakdown').textContent='필수 항목을 채우면 견적이 계산됩니다.';$('tierRows').replaceChildren();
  $('auto').textContent=e.message;$('warnings').textContent=state.note||'재질과 외형 치수를 먼저 확인하세요.';
 }
 $('save').disabled=$('pdf').disabled=!current||busy;
}
$('tierRows').onclick=e=>{let tr=e.target.closest('tr');if(tr)setQty(+tr.dataset.q)};
$('tierRows').onkeydown=e=>{if(e.key=='Enter'||e.key==' '){e.preventDefault();e.target.click()}};
function stage(reset=true){
 const show=state.diagram&&state.sample===1;
 $('image').hidden=show||!state.image;$('diagram').hidden=!show;
 if(state.image)$('image').src=state.image;else $('image').removeAttribute('src');
 $('original').hidden=state.sample!==1;$('original').textContent=show?'예제 도면':'개략도 보기';
 $('empty').hidden=!!state.image;$('zoom').hidden=!state.image;$('vision').disabled=!state.image||busy;
 $('name').textContent=state.name;$('filename').textContent=state.filename||'';
 $('samples').innerHTML=(state.sample?'예제 '+state.sample:'예제 보기')+ic('down');
 $('status').textContent=state.status;$('evidence').hidden=!state.image;
 if(reset)fit();calculate()
}
function load(item){
 state={name:'새 가공 견적',image:'',filename:'',sample:0,diagram:false,note:'',raw:'',status:'이미지를 불러오면 이 PC에서 문자를 인식합니다.',...item};
 fill({...base,...item.spec,floorSetup:item.id&&!Object.hasOwn(item.spec,'floorSetup')?false:(item.spec?.floorSetup??true)});dirty=false;tab('spec');stage();
}
function preset(index,original=false){
 const p=presets[index];load({...p,sample:index,image:examples[index],diagram:index===1&&!original,status:original?'내장 예제 파일과 일치해 저장된 예시 사양을 적용했습니다.':'예제 사양과 참고 임률을 적용했습니다. 도면을 놓으면 새로 분석합니다.'})
}
function replace(next){
 if(busy)return toast('진행 중인 작업이 끝난 뒤 다시 시도하세요.');
 if(!dirty){closeDialog();return next()}
 dialog('현재 견적을 바꿀까요?','<p>저장하지 않은 변경 내용은 사라집니다.</p>',[cancel,['변경 내용 버리기',()=>{closeDialog();return next()},'primary']]);
}
$('samples').onclick=()=>{
 dialog('예제 도면 선택',presets.slice(1).map((p,i)=>`<button class="sample" id="demo${i+1}">${i+1}. ${p.name}<small>${p.spec.material} · ${p.spec.length} × ${p.spec.width} × ${p.spec.height} mm &nbsp; / &nbsp; ${i?'단차 보스, 교차 유로':'장공, 곡면, 전용 지그'}</small></button>`).join('')+'<p>설명용 예제입니다. 불러오면 해당 예제의 임률과 사양이 적용됩니다.</p>');
 [1,2].forEach(i=>$('demo'+i).onclick=()=>replace(()=>preset(i)))
};
$('original').onclick=()=>{state.diagram=!state.diagram;stage()};
$('create').onclick=()=>replace(()=>load({}));
$('editorNav').onclick=()=>{window.scrollTo({top:0,behavior:'smooth'});tab('spec')};
$('nameBtn').onclick=()=>{
 dialog('견적명 수정',`<input id="newName" maxlength="50" value="${esc(state.name)}" aria-label="견적명">`,[cancel,['적용',()=>{
  if(!$('newName').value.trim())throw Error('견적명을 입력하세요.');
  state.name=$('name').textContent=$('newName').value.trim();dirty=true;closeDialog()
 },'primary']]);$('newName').select();$('newName').onkeydown=e=>{if(e.key=='Enter'&&!e.isComposing)$('modalActions').lastChild.click()}
};
function updateZoom(){
 const b=$('stage').getBoundingClientRect();
 x=Math.min(b.width*(zoom-1)/2,Math.max(-b.width*(zoom-1)/2,x));y=Math.min(b.height*(zoom-1)/2,Math.max(-b.height*(zoom-1)/2,y));
 $('art').style.transform=`translate(${x}px,${y}px) scale(${zoom})`;$('fit').textContent=Math.round(zoom*100)+'%'
}
function fit(){zoom=1;x=y=0;updateZoom()}
function scale(by,cx=0,cy=0){const prev=zoom;zoom=Math.max(1,Math.min(10,zoom*by));x=cx-(cx-x)*zoom/prev;y=cy-(cy-y)*zoom/prev;updateZoom()}
$('fit').onclick=fit;$('plus').onclick=()=>scale(1.3);$('minus').onclick=()=>scale(1/1.3);
$('full').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen();else $('stage').requestFullscreen()};
$('stage').onwheel=e=>{
 if(!state.image||(!e.ctrlKey&&!document.fullscreenElement))return;
 e.preventDefault();const b=$('stage').getBoundingClientRect();scale(e.deltaY>0?0.85:1.18,e.clientX-b.x-b.width/2,e.clientY-b.y-b.height/2)
};
$('stage').onpointerdown=e=>{if(e.target.closest('button')||zoom<=1)return;drag=[e.clientX-x,e.clientY-y];$('stage').setPointerCapture(e.pointerId)};
$('stage').onpointermove=e=>{if(drag){x=e.clientX-drag[0];y=e.clientY-drag[1];updateZoom()}};
$('stage').onpointerup=$('stage').onpointercancel=()=>drag=null;
function lock(label){
 busy=!!label;$('busy').textContent=label||'';$('busy').hidden=!busy;
 for(const k of [...all,'save','pdf','create','upload','settings','historyBtn','samples','nameBtn','resetRates','empty'])$(k).disabled=busy;
 $('vision').disabled=busy||!state.image;
 document.body.style.pointerEvents=label==='PDF 생성 중'?'none':'';
 calculate();
}
function rawData(file){return new Promise((resolve,reject)=>{
 const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('파일을 읽을 수 없습니다.'));r.readAsDataURL(file)
})}
async function normalize(image,always=false){
 const img=new Image();img.src=image;
 try{await img.decode()}catch{throw Error('열 수 없는 이미지입니다. PNG 또는 JPG로 다시 저장해 주세요.')}
 if(img.width*img.height>48000000)throw Error('4,800만 픽셀 이하 이미지를 선택하세요.');
 if(!always&&/^data:image\/(png|jpeg);base64,/.test(image)&&image.length<16000000&&Math.max(img.width,img.height)<=5000)return image;
 const factor=Math.min(1,(always?3200:4400)/Math.max(img.width,img.height));
 const c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.width*factor));c.height=Math.max(1,Math.round(img.height*factor));
 const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
 const png=c.toDataURL();const result=png.length<12000000?png:c.toDataURL('image/jpeg',.93);
 if(result.length>17500000||result==='data:,')throw Error('도면 영역만 잘라서 다시 시도하세요.');
 return result;
}
const aiFields=['material','length','width','height','holes','slots','pockets','taps','faces','tolerance','ra',...Object.keys(flags)];
function safeFields(vals){
 const result={};
 for(const k of aiFields){
  const v=vals[k];
  if(k==='material'){if(Pricing.materials.some(m=>m.id===v))result[k]=v}
  else if(k in flags){if(typeof v==='boolean')result[k]=v}
  else if(typeof v==='number'&&Number.isFinite(v)&&v>=schema[k][2]&&v<=schema[k][3]&&(!schema[k][4]||Number.isInteger(v)))result[k]=v;
 }
 return result;
}
function factsText(vals){
 return Object.entries(safeFields(vals)).map(([k,v])=>fieldNames[k]+' '+(typeof v==='boolean'?(v?'적용':'없음'):v+(schema[k]?.[1]||''))).join(' · ')||'자동으로 채울 수 있는 사양이 없습니다.'
}
async function ingest(file){
 if(!file||busy)return;
 if(!/^image\/(png|jpeg|webp|bmp)$/.test(file.type))return toast('PNG, JPG, WEBP, BMP 이미지 한 장을 선택하세요.');
 if(file.size>20*1024*1024)return toast('파일 크기는 최대 20 MB입니다.');
 lock('도면 이미지 확인 중');
 try{
  const image=await normalize(await rawData(file));
  load({image,filename:file.name,name:file.name.replace(/\.[^.]+$/,'').slice(0,50)||'새 견적',status:'도면 확인 중'});
  dirty=true;lock('이 PC에서 문자 인식 중');
  try{
   const result=await call('ocr',{image});
   if(result.reference){preset(result.reference,true);return}
   const parsed=Extract.parse(result.text),vals=safeFields(parsed);fill(vals);
   state.raw=result.text;state.facts=factsText(vals);state.candidates=parsed.candidates;
   const missing=['material','length','width','height'].filter(k=>!(k in vals)).map(k=>fieldNames[k]);
   state.status=missing.length?'문자 인식 · '+missing.join(', ')+' 확인 필요. 직접 입력하거나 AI 분석을 선택하세요.':'문자 인식 완료 · 나머지 항목은 기본값입니다. 형상을 확인하세요.';
   state.note='인식한 항목 외에는 기본값입니다. 도면의 홀 개수와 셋업 방향, 공차를 확인하세요.';
  }catch(e){state.status=e.message;state.note=e.message}
  stage()
 }finally{lock('')}
}
const openFile=f=>{if(f)replace(()=>ingest(f))};
$('upload').onclick=$('empty').onclick=()=>$('file').click();
$('file').onchange=()=>{const f=$('file').files[0];$('file').value='';openFile(f)};
document.addEventListener('paste',e=>{if(!$('modal').open&&e.clipboardData.files[0]){e.preventDefault();openFile(e.clipboardData.files[0])}});
document.addEventListener('dragover',e=>{e.preventDefault();if(!$('modal').open&&!busy&&e.dataTransfer.types.includes('Files'))$('drag').hidden=false});
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)$('drag').hidden=true});
document.addEventListener('drop',e=>{e.preventDefault();$('drag').hidden=true;if(!$('modal').open)openFile(e.dataTransfer.files[0])});
$('evidence').onclick=()=>dialog('인식 내역',`<b>${esc(state.filename)}</b><p>${esc(state.status)}</p><div class="box">${esc(state.facts||state.note||'확인 가능한 값이 없습니다.')}</div>${state.facts?'<p>'+esc(state.note)+'</p>':''}${state.candidates?.length?'<p>치수 후보 (단위 확인 필요) · '+esc(state.candidates.join(', '))+'</p>':''}${state.raw?'<details><summary>문자 인식 원문</summary><pre>'+esc(state.raw)+'</pre></details>':''}`);
async function settings(after=false){
 config=await call('status');
 dialog('AI 분석 설정',`<p>도면 한 장을 분석할 때마다 OpenRouter와 선택한 모델 제공사에 도면이 전달되며 이용료가 발생할 수 있습니다. 로컬 문자 인식은 키 없이 사용할 수 있습니다.</p>
 <label>OpenRouter API 키<input id="token" type="password" autocomplete="off" placeholder="${config.ready?'등록됨 · 변경하려면 새 키 입력':'API 키 입력'}"></label>
 <label class="check"><input type="checkbox" id="remember" ${config.remember?'checked':''}>이 Windows 계정에 암호화하여 보관</label>
 <small>체크하지 않으면 종료 시 키가 사라집니다. 저장된 키도 삭제됩니다.</small>
 <label>이미지 입력과 JSON 출력을 지원하는 모델 ID<input id="model" autocomplete="off" value="${esc(config.model)}"></label>${config.ready?'<button class="subtle danger" id="forget">등록된 키 삭제</button>':''}`,[cancel,[after?'저장 후 분석 확인':'설정 저장',async()=>{
  if(after&&!config.ready&&!$('token').value.trim())throw Error('키를 입력해 주세요.');
  config=await call('config',{key:$('token').value.trim(),model:$('model').value,remember:$('remember').checked});
  $('token').value='';closeDialog();if(after)vision();else toast('설정을 저장했습니다.')
 },'primary']]);
 if(config.ready)addProbe();
 if($('forget'))$('forget').onclick=async()=>{config=await call('forget');closeDialog();toast('키를 삭제했습니다.')};
}
$('settings').onclick=()=>settings();
async function vision(){
 if(!state.image||busy)return;
 config=await call('status');if(!config.ready)return settings(true);
 dialog('이 도면을 AI로 분석할까요?',`<div class="box">${esc(state.filename)}<br>${esc(config.model)}</div><p>OpenRouter 및 모델 제공사로 선택한 도면의 이미지 내용을 전송합니다. 과금될 수 있으며, 외부 제공이 허용된 도면만 사용하세요.</p><p>결과를 검토한 뒤 적용할 항목을 선택할 수 있습니다.</p>`,[cancel,['전송하고 분석',async()=>{
  closeDialog();lock('AI가 치수와 가공 형상을 읽고 있습니다…');
  try{const result=await call('analyze',{image:await normalize(state.image,true)});review(result)}
  finally{lock('')}
 },'primary']])
}
$('vision').onclick=vision;
function review(result){
 const spec=safeFields(result),note=typeof result.note==='string'?result.note.slice(0,500):'';
 const keys=Object.keys(spec);
 dialog('AI 분석 결과 확인',`<p>적용할 값만 체크하세요. 결과에 없는 값과 단가 설정은 그대로 유지됩니다.</p>${note?'<div class="box">'+esc(note)+'</div>':''}${keys.map(k=>`<label class="check"><input type="checkbox" id="ai_${k}" checked>${esc(factsText({[k]:spec[k]}))}</label>`).join('')||'<p>확인 가능한 값이 없습니다. 더 선명한 도면으로 시도하세요.</p>'}`,keys.length?[cancel,['선택한 값 적용',()=>{
 const chosen=Object.fromEntries(keys.filter(k=>$('ai_'+k).checked).map(k=>[k,spec[k]]));
 if(!Object.keys(chosen).length)throw Error('사양을 하나 이상 선택하세요.');
 if(chosen.material && chosen.material!==$('material').value)$('barDiameter').value='';fill(chosen);state.status='AI 분석 결과 '+Object.keys(chosen).length+'개 적용 · 도면과 대조하세요.';state.note=note;state.facts=factsText(chosen);dirty=true;closeDialog();stage(false);tab('spec')
 },'primary']]:[['닫기',closeDialog]])
}
$('formula').onclick=()=>{
 const s=read(),m=Pricing.materials.find(o=>o.id===s.material);
 dialog('견적 산출 기준',`<p>3축 MCT 소량 가공용 가정입니다. 소재 시세나 실제 CAM 시간을 조회하지 않습니다.</p><div class="box">개당 단가 = (소재비 + 가공비 + 마감비 + 셋업비 ÷ 수량) × (1 + 가산율 ÷ 100)<br>공급가액 = 원 단위 반올림한 단가 × 수량</div>
 <p><b>소재</b>　길이 + 6 mm, 각재 단면 (폭 + 4) × (높이 + 4) 또는 환봉 단면 πD²/4 기준입니다. ${m?m.id+' '+num(current?.r.rate??m.rate)+'원/kg':'재질별 예시 단가'}에 절단비 2,000원을 더해 백 원 단위로 반올림합니다.</p>
 <p><b>셋업</b>　기본 20분, 추가 방향마다 15분, 전용 지그 30분에 시간당 가공비를 적용합니다. 최초 셋업 최소비가 켜져 있으면 주문당 최소 2만 원입니다. 직접 입력한 셋업비가 우선합니다.</p>
 <p><b>개당 가공</b>　기본 4분에 외형과 면수, 일반 홀 1.5분, 장공 3분, 포켓 4분, 탭 2.5분, 곡면 10분, 보스 25분, 교차 유로 12분을 반영한 뒤 재질·공차·거칠기에 따라 보정합니다. 탭 홀은 일반 홀에서 제외하세요.</p>
 <p><b>수량</b>　셋업비만 나눕니다. ±20%는 계산 단가를 단순히 위아래로 조정한 가정이며 시장가격 범위를 뜻하지 않습니다. 다수 동시 세팅 시 단가 설정에서 실제 시간을 입력하세요. VAT 선택 시 공급가액의 10%를 더합니다.</p>`)
};
function summary(s){return `${s.material} · ${s.length} × ${s.width} × ${s.height} mm`}
$('save').onclick=async()=>{
 if(!current||busy)return;
 const {s,q,r}=current;
 const item={...state,spec:s,summary:summary(s)+' · '+num(q)+'개 · '+won(r.total)};
 lock('저장 중');
 try{await call('save',{item});dirty=false;toast('이 PC의 보관함에 새 견적을 저장했습니다.')}finally{lock('')}
};
async function history(){
 const list=await call('list');
 dialog('견적 보관함',list.length?'<p>이 PC에 저장된 견적입니다. 저장할 때마다 새 항목을 만듭니다.</p>'+list.map((it,i)=>`<div class="item"><button id="open${i}">${esc(it.name)}<small>${esc(it.summary)}<br>${esc(it.date)}</small></button><button class="subtle danger" id="remove${i}">삭제</button></div>`).join(''):'<p>저장한 견적이 없습니다. 견적 작성 후 저장을 눌러 주세요.</p>');
 list.forEach((it,i)=>{
  $('open'+i).onclick=()=>replace(async()=>load(await call('get',{id:it.id})));
  $('remove'+i).onclick=()=>dialog('보관함에서 삭제할까요?',`<p>${esc(it.name)} · ${esc(it.date)}<br>저장한 사양과 첨부 이미지가 삭제됩니다. 복구할 수 없습니다.</p>`,[['취소',history],['삭제',async()=>{await call('delete',{id:it.id});await history()},'danger']])
 })
}
$('historyBtn').onclick=history;
function preparePrint(){
 const {s,r,q,compare}=current;
 const table=(heads,rows)=>`<table><thead><tr>${heads.map(h=>'<th>'+h+'</th>').join('')}</tr></thead><tbody>${rows.map(cols=>'<tr>'+cols.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')}</tbody></table>`;
 const extras=Object.keys(flags).filter(k=>s[k]).map(k=>flags[k]).join(' · ');
 const diff=r.subtotal-(r.material+r.machining+Number(s.extra))*q-r.setup;
 $('print').innerHTML=`<div class="line"><h1>가공 견적서</h1><b>Millnote　 /　 ${new Date().toLocaleDateString('ko-KR')}</b></div>
 <h2 style="white-space:normal;overflow-wrap:anywhere">${esc(state.name)}</h2>
 <p>3축 MCT　 /　${esc(summary(s))}　 /　${q}개</p>
 <p>일반 홀 ${s.holes} · 장공 ${s.slots} · 포켓 ${s.pockets} · 탭 ${s.taps} · 셋업 ${s.faces}면 · ±${s.tolerance} mm · Ra ${s.ra} µm　${extras}</p>
 <div class="box">예상 합계　 ${won(r.total)}　　 <small>${s.vat?'VAT 포함':'VAT 별도'}　/　개당 ${won(r.unit)} (공급가)</small></div>
 <h2>산출 내역</h2>
 <p>시간당 ${won(s.hourly)} · ${r.diameter?'환봉 Ø'+r.diameter+' mm':'각재'} · ${s.materialCost!==''?'소재비 직접 입력':'소재 '+won(r.rate)+'/kg'} · ${s.setupCost!==''?'셋업비 직접 입력':s.floorSetup?'최초 셋업 최소 2만 원':'셋업 시간 기준'}</p>
 ${table(['항목','기준','금액'],[
 ['소재비',won(r.material)+' × '+num(q)+'개',won(r.material*q)],
 ['가공비',r.minutes+'분/개 · '+won(r.machining)+' × '+num(q)+'개',won(r.machining*q)],
 ['셋업 · 지그비','주문당 1회',won(r.setup)],
 ['마감 · 추가비',won(s.extra)+' × '+num(q)+'개',won(s.extra*q)],
 ...(diff?[['가산액 및 단가 반올림',s.markup+'%',won(diff)]]:[]),
 ['공급가액',won(r.unit)+' × '+num(q)+'개',won(r.subtotal)],
 ...(s.vat?[['부가세','10%',won(r.vat)]]:[])])}
 <h2>수량별 견적 비교　<small>VAT 별도</small></h2>
 ${table(['수량',s.range?'단가 ±20% 가정':'개당 단가','기준 공급가액'],compare.map(([n,o])=>[num(n)+'개',s.range?num(o.low)+' ~ '+won(o.high):won(o.unit),won(o.subtotal)]))}
 ${s.memo?'<h2>작업 메모</h2><p>'+esc(s.memo)+'</p>':''}
 <p class="foot">${state.sample?'예제 기반 · ':''}사양과 가정 단가를 바탕으로 계산한 참고 견적입니다. 도면, 공차, 소재 수급 및 실제 작업 시간을 확인한 후 확정하세요. 수량별 단가에는 셋업비 분산만 반영했습니다.</p>`
}
async function pdf(){
 if(!current||busy)return;
 preparePrint();lock('PDF 생성 중');
 try{if(await call('pdf'))toast('견적서 PDF를 저장했습니다.')}finally{lock('');$('print').replaceChildren()}
}
$('pdf').onclick=pdf;
document.addEventListener('keydown',e=>{
 if($('modal').open||busy||!e.ctrlKey)return;
 if(e.key==='s'){e.preventDefault();$('save').click()}
 if(e.key==='o'){e.preventDefault();$('upload').click()}
});
preset(1);


function addProbe(){
 const button=document.createElement('button'),line=document.createElement('p'),result=document.createElement('p');
 button.type='button';button.textContent='연결 및 이미지 인식 테스트';
 line.textContent='저장한 키와 모델로 합성 이미지 1장만 전송합니다. 과금될 수 있습니다. 현재 도면은 보내지 않습니다.';
 $('modalContent').append(line,button,result);
 button.onclick=async()=>{
  if($('token').value.trim()||$('model').value.trim()!==config.model){
   result.textContent='설정 변경을 먼저 저장하고 다시 열어 주세요.';return;
  }
  button.disabled=true;result.className='probeResult';result.textContent='OpenRouter 응답을 기다리는 중…';
  try{result.textContent=await call('probe')}
  catch(e){result.classList.add('probeError');result.textContent=e.message}
  finally{button.disabled=false}
 }
}
$('calibrate').onclick=()=>{
 if(!current)return toast('재질과 치수, 수량을 먼저 확인하세요.');
 const {s,q,r}=current;
 dialog('업체 단가 보정',`<p>${esc(summary(s))} · ${num(q)}개 · 현재 공급가액 ${won(r.subtotal)}</p>
 <label>동일 조건의 업체 공급가액 합계 (VAT·배송비 제외)
 <input type="number" id="vendorNet" min="1" max="999999999999" step="1" placeholder="${num(q)}개 전체 금액"></label>
 <div id="trialResult" class="box">업체 견적에서 소재비와 마감비를 반영한 뒤 시간당 가공비를 역산합니다. 현재 가산율과 수동 입력은 유지합니다.</div>
 <p>해당 견적에만 반영되는 환산 임률입니다. 다른 가공 조건에 적용하기 전 확인하세요.</p>
 <details><summary>공개 가격과 산출 근거</summary>
 <p>한국전자기술 30,000~60,000원/시간과 닷코 55,000~65,000원/시간의 공통 구간 중간인 57,500원/시간을 기본값으로 사용합니다. 최초 셋업 최소비는 20,000원으로 가정했습니다.</p>
 <p>서브원 공개 환봉 가격을 중량으로 환산했습니다. SUS304 Ø12·20 기준 6,800원/kg, S45C Ø20 기준 3,000원/kg입니다. 사용 길이 안분 기준으로 배송비와 최소 발주량은 제외합니다. 각재와 그 외 재질은 가정 단가입니다.</p>
 <p>한국미스미 2026 가이드 p.6의 비교용 참고가격입니다. 수량과 VAT 조건을 확인할 수 없어 계산에는 직접 적용하지 않습니다.</p>
 <p>SM45C 무처리 브라켓 112×40×30 mm · 49,620원<br>AL6061 흑색 아노다이징 100×70×14 mm · 37,908원<br>POM 검정 무처리 100×100×20 mm · 45,000원</p></details>`,
 [cancel,['환산 임률 적용',()=>{
  const trial=compute();fill({hourly:trial.hourly});change();closeDialog();toast('이 견적에 시간당 '+won(trial.hourly)+'을 적용했습니다.')
 },'primary']]);
 const field=$('vendorNet'),out=$('trialResult'),ok=$('modalActions').lastChild;
 function compute(){
  if(!field.value||!field.checkValidity())throw Error('공급가액을 양의 정수로 입력하세요.');
  return Pricing.calibrate(s,q,field.value)
 }
 ok.disabled=true;
 field.oninput=()=>{
  try{
   const trial=compute();
   out.textContent=`시간당 ${won(trial.hourly)} · 적용 후 ${won(trial.predicted)}\n업체 금액과 반올림 차이 ${won(trial.difference)}`;ok.disabled=false
  }catch(e){out.textContent=e.message;ok.disabled=true}
 };field.focus();
};
