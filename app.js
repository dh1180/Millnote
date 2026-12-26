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
const android=typeof window.MillnoteNative?.postMessage==='function';
document.body.classList.toggle('android',android);
if(android)$('empty').querySelector('span').textContent='눌러서 사진 또는 파일 선택';
function receive({id,data,error}){
 const p=pending.get(id); if(!p)return;
 pending.delete(id);clearTimeout(p.timeout);
 if(!p.control&&(error==='ACCESS_REQUIRED'||!hasAccess())){
  p.reject(new Error('기기 승인을 다시 확인하세요.'));
  if(error==='ACCESS_REQUIRED')accessDenied();
  return;
 }
 error?p.reject(new Error(error)):p.resolve(data);
}
if(android)window.millnoteReceive=receive;
else chrome.webview.addEventListener('message',event=>receive(event.data));
function call(action,args={}){return new Promise((resolve,reject)=>{
 const control=action==='accessStatus'||action==='accessRequest';
 if(!control&&!hasAccess()){reject(new Error('기기 승인을 먼저 확인하세요.'));return}
 const id=++seq;
 const timeout=control?setTimeout(()=>{
  if(pending.delete(id))reject(new Error('승인 서버 응답이 지연되고 있습니다.'));
 },18000):null;
 pending.set(id,{resolve,reject,control,timeout});
 try{
  if(android)window.MillnoteNative.postMessage(JSON.stringify({id,action,args}));
  else chrome.webview.postMessage({id,action,args});
 }catch(e){clearTimeout(timeout);pending.delete(id);reject(e)}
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
 if(!hasAccess())return;
 $('modal').classList.remove('chatMode');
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
const all=[...Object.keys(fieldNames),'vat','qty','memo','range','floorSetup','route','turnShare','millText','turnText','processRange'];
const base={route:'auto',turnShare:'',millText:'',turnText:'',processRange:true,material:'',length:'',width:'',height:'',holes:0,slots:0,pockets:0,taps:0,faces:1,tolerance:0.1,ra:3.2,extra:0,hourly:Pricing.defaultHourly,barDiameter:'',floorSetup:true,markup:0,materialCost:'',setupCost:'',minutes:'',qty:1,range:false,vat:false,memo:'',curved:false,jig:false,boss:false,cross:false};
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
 {name:'교차 유로 블록',filename:'Flow_block.png',spec:{material:'SM45C',length:65,width:40,height:55,holes:1,taps:3,faces:4,boss:true,cross:true,extra:7500},note:'예제 기준 Ø24/20 단차 보스와 M12×1.5 탭 3곳입니다. 관통 보어 1개, 셋업 4방향, 마감비 7,500원은 계산 가정입니다. 교차부 버 제거와 세척을 확인하세요.'},
 {name:'플랜지 축 Ø59 × 147',filename:'Shaft_demo.png',spec:{material:'S45C',length:147,width:59,height:59,barDiameter:65,holes:5,pockets:1,faces:2,boss:true,route:'mixed',turnShare:55.263,turnText:'외경 단차 · M12×1.25 나사 · Ø28.5 끼워맞춤부',millText:'키홈 · PCD 41 카운터보어 4곳 · 핀홀',materialCost:12500,setupCost:25000,hourly:60000,minutes:95},note:'공정 배분 설명용 예제입니다. 가정한 시간은 선반 52.5분, 밀링 42.5분입니다. 소재비와 셋업비는 직접 입력한 예시 금액입니다. 열처리·도금은 제외했습니다.'}];
let state={}, dirty=false, busy=false, current=null, active='spec';
// Native fields live in the form. Extra operations belong to this drawing only.
const read=()=>({...Object.fromEntries(all.map(k=>[k,$(k).type=='checkbox'?$(k).checked:$(k).value])),
 customProcesses:state.spec?.customProcesses??[]});
function fill(spec){for(const k of all)if(Object.hasOwn(spec,k)){if($(k).type=='checkbox')$(k).checked=!!spec[k];else $(k).value=spec[k]??''}}
function tab(t){active=t;for(const n of ['spec','cost','note']){$(n).hidden=n!=t;$(n+'Tab').classList.toggle('chosen',t==n)}}
for(const t of ['spec','cost','note'])$(t+'Tab').onclick=()=>tab(t);
function change(){if(!Pricing.bars[$('material').value])$('barDiameter').value='';dirty=true;calculate()}
for(const k of all)$(k).addEventListener('input',change);
$('resetRates').onclick=()=>{fill({materialCost:'',setupCost:'',minutes:'',hourly:Pricing.defaultHourly,floorSetup:true});change()};
function setQty(q){if(busy)return;$('qty').value=Math.max(1,Math.min(999999,q));change()}
$('less').onclick=()=>setQty(+$('qty').value-1);
$('more').onclick=()=>setQty(+$('qty').value+1);
function row(a,b){return `<div class="line"><span>${a}</span><b>${b}</b></div>`}
const requiredQuote=['material','length','width','height'];
const missingQuote=s=>requiredQuote.filter(k=>!s[k]);
const missingNames=s=>missingQuote(s).map(k=>fieldNames[k]).join(' · ');
function roundSuggestion(s){
 if(state.sourcePages>1||state.cad||state.sample)return null;
 return Extract.roundHint(state.filename,s);
}
function trialStock(s,hint){
 if(s.barDiameter!=='')return s.barDiameter;
 // A visible simulation only. The user must confirm the blank before it is saved.
 return hint && Pricing.bars[s.material] && hint.width<=9995 ? Number((hint.width+5).toFixed(4)) : '';
}
function trialPrices(s){
 const hint=roundSuggestion(s);
 // Never count a simulated result in current, batch totals, storage or print.
 const trial={...s,...hint};
 if(!trial.width||!trial.length||!trial.height||Object.keys(schema).some(k=>$(k).validity.badInput))return;
 const materials=s.material?[s.material]:['S45C','SUS304'];
 const rows=[];
 for(const material of materials){
  const spec={...trial,material};
  spec.barDiameter=trialStock(spec,hint);
  const r=estimateJob({spec});
  if(!r)return;
  rows.push({material,r});
 }
 const stock=rows[0].r.diameter;
 const basis=hint?'파일명 기준 Ø'+hint.width+' × '+hint.length+'L':'입력 치수 기준';
 const blank=stock?'환봉 Ø'+stock:'각재';
 return {rows,basis:basis+' · '+blank+' 가정 · '+num(s.qty)+'개 · '+(s.vat?'VAT 포함':'VAT 별도')};
}
function showQuotePreview(s){
 const panel=$('quotePreview'),button=$('completeSpec');
 panel.replaceChildren();panel.hidden=true;$('figure').hidden=false;
 $('sumLabel').textContent='예상 견적 금액';
 const missing=missingQuote(s);
 button.hidden=!missing.length;button.disabled=busy;
 if(!missing.length)return;
 button.textContent='재질·치수 확인';
 const preview=trialPrices(s);
 if(!preview)return;
 $('sumLabel').textContent=s.material?'치수 가정 견적':'재질별 참고 금액';
 panel.innerHTML=preview.rows.map(({material,r})=>row(material+' 가정',won(r.total))).join('');
 const details=s.slots>0||s.holes>0||s.pockets>0||s.taps>0||s.boss||s.curved||s.cross;
 $('unit').textContent=preview.basis+' · '+(details?'입력한 가공 형상 기준':'홀·홈 등 세부 형상 미반영')+' · '+missingNames(s)+' 확인 필요';
 panel.hidden=false;$('figure').hidden=true;
}
$('completeSpec').onclick=()=>{
 if(busy)return;
 const s=read(),hint=roundSuggestion(s),draft={...s,...hint};
 const suggestion=hint?'<p class="missingInfo">파일명 기준 외경 Ø'+hint.width+' mm, 길이 '+hint.length+' mm입니다. 완성 치수와 대조하세요. 환봉은 외경에 5 mm를 더한 예시이므로 실제 지름을 확인하세요.</p>':'';
 const inputs=['length','width','height','barDiameter','qty'].map(k=>{
  const [label,unit,min,max,step='any']=k==='qty'?['수량','개',1,999999,1]:schema[k];
  return '<label>'+label+' ('+unit+')<input type="number" id="draft_'+k+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+esc(draft[k])+'" '+(k==='barDiameter'?'placeholder="빈칸은 각재"':'required')+'></label>';
 }).join('');
 dialog('견적 사양 확인',suggestion+'<p>재질과 치수를 확인하세요. 가공 형상과 단가는 현재 입력값을 사용합니다.</p><div class="quoteInputs"><label>재질<select id="draft_material">'+$('material').innerHTML+'</select></label>'+inputs+'</div><div id="quoteCheck" class="box" role="status"></div>',
  [cancel,['견적에 적용',()=>{
   const spec=update();
   if(!spec)return;
   fill(Object.fromEntries([...requiredQuote,'barDiameter','qty'].map(k=>[k,spec[k]])));
   dirty=true;closeDialog();tab('spec');calculate();
   if(!current)return;
   state.status=$('status').textContent='사양 확인 완료 · 가공 형상과 공차, 셋업 방향을 대조하세요.';
  },'primary']]);
 const grade=$('draft_material'),bar=$('draft_barDiameter'),apply=$('modalActions').lastChild;
 grade.value=s.material;
 function update(){
  const spec={...s,material:grade.value};
  apply.disabled=true;
  try{
   for(const k of ['length','width','height','barDiameter','qty']){
    const el=$('draft_'+k);
    if(!el.checkValidity())throw Error((fieldNames[k]||'수량')+' 값을 확인하세요.');
    spec[k]=el.disabled?'':el.value;
   }
   const r=estimateJob({spec});
   if(!r){
    Pricing.estimate(spec,+spec.qty);
    throw Error('가공 사양과 단가 설정을 확인하세요.');
   }
   $('quoteCheck').textContent=num(spec.qty)+'개 · '+won(r.total)+' · '+(s.vat?'VAT 포함':'VAT 별도')+' · '+processName(r);
   apply.disabled=false;
   return spec;
  }catch(e){$('quoteCheck').textContent=e.message}
 }
 function stock(){
  bar.disabled=!Pricing.bars[grade.value];
  bar.value=bar.disabled?'':trialStock({...s,material:grade.value},hint);
  update();
 }
 $('modalContent').querySelector('.quoteInputs').oninput=e=>e.target===grade?stock():update();
 stock();
};
function calculate(){
 $('barDiameter').disabled=busy||!Pricing.bars[$('material').value];
 const s=read(),q=Number(s.qty);
 updateProcessOptions(s);
 $('unitHead').textContent=s.range?'단가 ±20% (VAT 별도)':'단가 (VAT 별도)';
 current=null;
 try{
  if(missingQuote(s).length)throw Error(missingNames(s)+' 입력이 필요합니다.');
  if(!$('qty').checkValidity()||!q)throw Error('수량은 1~999,999 사이 정수로 입력하세요.');
  for(const k in schema)if(!$(k).checkValidity())throw Error(fieldNames[k]+' 입력값을 확인하세요.');
  if(s.route==='mixed'&&!$('turnShare').checkValidity())throw Error('공정 세부 설정에서 선반 비중을 확인하세요.');
  const r=Pricing.estimate(s,q),auto=Pricing.estimate({...s,minutes:'',materialCost:'',setupCost:''},q);
  const compare=[...new Set([1,5,10,50,q])].sort((a,b)=>a-b).map(n=>[n,Pricing.estimate(s,n)]);
  current={s,q,r,compare};
  $('total').textContent=num(r.total);
  $('unit').textContent=`개당 ${won(r.unit)}  ·  ${num(q)}개  ·  ${s.vat?'VAT '+won(r.vat)+' 포함':'VAT 별도'}`;
  showProcesses(s,r);
  $('tierRows').innerHTML=compare.map(([n,o])=>`<tr data-q="${n}" tabindex="0" class="${n===q?'pick':''}"><td>${num(n)}개</td><td>${(s.range?num(o.low)+'~'+won(o.high):won(o.unit))}</td><td>${won(o.subtotal)}</td></tr>`).join('');
  $('auto').textContent=`${auto.diameter?'환봉 Ø'+auto.diameter:'각재 가정'} · ${num(auto.rate)}원/kg · 소재 ${won(auto.material)}/개 (${auto.weight.toFixed(3)} kg), 셋업 ${won(auto.setup)}, 가공 ${num(auto.minutes)}분/개. 직접 입력한 값이 우선합니다. 환봉은 SUS304·S45C 전용입니다.`;
  $('warnings').textContent=[state.note,...r.notes].filter(Boolean).join(' ')||'실제 공차, 모따기, 후처리 및 공구 접근 방향을 확인하세요.';
 }catch(e){
  $('total').textContent='—';$('unit').textContent=e.message;$('duration').textContent='';$('stripe').replaceChildren();$('breakdown').textContent='필수 항목을 채우면 견적이 계산됩니다.';$('tierRows').replaceChildren();
  $('auto').textContent=e.message;$('warnings').textContent=state.note||'재질과 외형 치수를 먼저 확인하세요.';
 }
 showQuotePreview(s);
 const pending=s.customProcesses.filter(p=>p.price===null).length;
 if(current?.r.estimatedProcesses)$('unit').textContent+=current.r.recheckProcesses?' · AI 단가 재확인':' · AI 추정 포함';
 if(pending)$('unit').textContent+=' · 단가 미입력 '+pending+'건 제외';
 $('chatOpen').disabled=busy;
 $('chatSummary').textContent=s.customProcesses.length?'추가 공정 '+s.customProcesses.length+'건'+(pending?' · 단가 확인 '+pending+'건':''):'공정 추가 및 단가 수정';
 $('jumpProcess').hidden=!current;
 refreshBatch();
}
$('tierRows').onclick=e=>{let tr=e.target.closest('tr');if(tr)setQty(+tr.dataset.q)};
$('tierRows').onkeydown=e=>{if(e.key=='Enter'||e.key==' '){e.preventDefault();e.target.click()}};
function stage(reset=true){
 const show=state.diagram&&state.sample===1;
 $('image').hidden=show||!state.image;$('diagram').hidden=!show;
 if(state.image)$('image').src=state.image;else $('image').removeAttribute('src');
 $('original').hidden=state.sample!==1;$('original').textContent=show?'예제 도면':'개략도 보기';
 showCad();$('empty').hidden=!!state.image||!!state.cad;$('zoom').hidden=!state.image;$('vision').disabled=!state.image||busy;
 $('name').textContent=state.name;$('filename').textContent=state.filename||'';
 $('samples').innerHTML=(state.sample?'예제 '+state.sample:'예제 보기')+ic('down');
 $('status').textContent=state.status;$('evidence').hidden=!state.image;
 $('rotate').hidden=!!state.sample;
 orientPreview();
 if(reset)fit();calculate()
}
async function loadShaft(){
 lock('예제 준비 중');
 try{
  const image=await normalize('data:image/svg+xml;charset=utf-8,'+encodeURIComponent($('shaftArt').textContent.trim()),true);
  lock('');load({...presets[3],sample:3,image,status:'설명용 개략도 · 선반과 밀링을 함께 적용한 예제입니다.'})
 }catch(e){lock('');fail(e)}
}
function preset(index,original=false){
 if(index===3)return loadShaft();
 const p=presets[index];load({...p,sample:index,image:examples[index],diagram:index===1&&!original,status:original?'내장 예제 파일과 일치해 저장된 예시 사양을 적용했습니다.':'‘도면 추가’에서 이미지, PDF, DWG를 함께 선택할 수 있습니다.'})
}
function replace(next){
 if(busy)return toast('진행 중인 작업이 끝난 뒤 다시 시도하세요.');
 if(!dirty){closeDialog();return next()}
 dialog('현재 견적을 바꿀까요?','<p>저장하지 않은 모든 품목의 변경 내용은 사라집니다.</p>',[cancel,['변경 내용 버리기',()=>{closeDialog();return next()},'primary']]);
}
$('samples').onclick=()=>{
 dialog('예제 도면 선택',presets.slice(1).map((p,i)=>`<button class="sample" id="demo${i+1}">${i+1}. ${p.name}<small>${p.spec.material} · ${p.spec.length} × ${p.spec.width} × ${p.spec.height} mm &nbsp; / &nbsp; ${['장공, 곡면, 전용 지그','단차 보스, 교차 유로','선반 + 밀링, 키홈, 나사'][i]}</small></button>`).join('')+'<p>설명용 예제입니다. 불러오면 해당 예제의 임률과 사양이 적용됩니다.</p>');
 [1,2,3].forEach(i=>$('demo'+i).onclick=()=>replace(()=>preset(i)))
};
$('original').onclick=()=>{state.diagram=!state.diagram;stage()};
$('create').onclick=()=>replace(()=>load({}));
$('editorNav').onclick=()=>{window.scrollTo({top:0,behavior:'smooth'});tab('spec')};
$('nameBtn').onclick=()=>{
 dialog('견적명 수정',`<input id="newName" maxlength="50" value="${esc(state.name)}" aria-label="견적명">`,[cancel,['적용',()=>{
  if(!$('newName').value.trim())throw Error('견적명을 입력하세요.');
  state.name=$('name').textContent=$('newName').value.trim();dirty=true;closeDialog();refreshBatch()
 },'primary']]);$('newName').select();$('newName').onkeydown=e=>{if(e.key=='Enter'&&!e.isComposing)$('modalActions').lastChild.click()}
};
const fit=installDrawingZoom(document,android,()=>!!state.image&&!busy);
// Preserve the original raster. Rotate once from source for the next AI call.
function orientPreview(){
 const image=$('image'),angle=state.rotation||0;
 const {clientWidth:w,clientHeight:h}=$('art');
 image.removeAttribute('style');
 if(angle)image.style.transform='rotate('+angle+'deg)';
 if(angle%180){
  const bottom=window.innerWidth<=875?46:0;
  image.style.cssText+=';padding:0;width:'+Math.max(h-bottom,1)+'px;height:'+w+'px;top:'+((h-w-bottom)/2)+'px;left:'+((w-h+bottom)/2)+'px;';
 }
}
new ResizeObserver(orientPreview).observe($('art'));
$('rotate').onclick=()=>{
 if(busy||!state.image||state.sample)return;
 state.rotation=((state.rotation||0)+90)%360;
 dirty=true;fit();orientPreview();
};
function lock(label){
 busy=!!label;$('busy').textContent=label||'';$('busy').hidden=!busy;
 for(const k of [...all,'calibrate','batchAI','addDrawing','batchDetails','save','pdf','create','upload','settings','historyBtn','samples','nameBtn','resetRates','empty','cadLink','cadExport'])$(k).disabled=busy;
 $('vision').disabled=busy||!state.image;
 document.body.style.pointerEvents=label==='PDF 생성 중'?'none':'';
 calculate();
}
function rawData(file){return new Promise((resolve,reject)=>{
 const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('파일을 읽을 수 없습니다.'));r.readAsDataURL(file)
})}
async function normalize(image,always=false,angle=0){
 const img=new Image();img.src=image;
 try{await img.decode()}catch{throw Error('열 수 없는 이미지입니다. PNG 또는 JPG로 다시 저장해 주세요.')}
 if(img.width*img.height>48000000)throw Error('4,800만 픽셀 이하 이미지를 선택하세요.');
 if(!angle&&!always&&(!android||Math.max(img.width,img.height)<=2300&&image.length<4800000)&&/^data:image\/(png|jpeg);base64,/.test(image)&&image.length<16000000&&Math.max(img.width,img.height)<=5000)return image;
 const factor=Math.min(1,(android?2300:always?3200:4400)/Math.max(img.width,img.height));
 const w=Math.max(1,Math.round(img.width*factor)),h=Math.max(1,Math.round(img.height*factor));
 const c=document.createElement('canvas');c.width=angle%180?h:w;c.height=angle%180?w:h;
 const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
 ctx.translate(c.width/2,c.height/2);ctx.rotate(angle*Math.PI/180);ctx.drawImage(img,-w/2,-h/2,w,h);
 const png=c.toDataURL();const result=png.length<(android?4800000:12000000)?png:c.toDataURL('image/jpeg',.93);
 if(result.length>17500000||result==='data:,')throw Error('도면 영역만 잘라서 다시 시도하세요.');
 return result;
}
const aiFields=['material','length','width','height','holes','slots','pockets','taps','faces','tolerance','ra',...Object.keys(flags)];
function safeFields(vals){
 const result={};
 for(const k of aiFields){
  let v=vals[k];
  if(k==='material'&&typeof v==='string')v=v.trim().toUpperCase().replace(/^STS(304|316)$/,'SUS$1');
  if(k in schema && typeof v==='string' && /^\d+(?:\.\d+)?$/.test(v.trim()))v=Number(v);
  if(k==='material'){if(Pricing.materials.some(m=>m.id===v))result[k]=v}
  else if(k in flags){if(typeof v==='boolean')result[k]=v}
  else if(typeof v==='number'&&Number.isFinite(v)&&v>=schema[k][2]&&v<=schema[k][3]&&(!schema[k][4]||Number.isInteger(v)))result[k]=v;
 }
 return result;
}
function factsText(vals){
 return Object.entries(safeFields(vals)).map(([k,v])=>fieldNames[k]+' '+(typeof v==='boolean'?(v?'적용':'없음'):v+(schema[k]?.[1]||''))).join(' · ')||'자동으로 채울 수 있는 사양이 없습니다.'
}
$('evidence').onclick=()=>dialog('인식 내역',`<b>${esc(state.filename)}</b><p>${esc(state.status)}</p><div class="box">${esc(state.facts||state.note||'확인 가능한 값이 없습니다.')}</div>${state.facts?'<p>'+esc(state.note)+'</p>':''}${state.candidates?.length?'<p>치수 후보 (단위 확인 필요) · '+esc(state.candidates.join(', '))+'</p>':''}${state.raw?'<details><summary>문자 인식 원문</summary><pre>'+esc(state.raw)+'</pre></details>':''}`);
const visionModel='google/gemini-helium', visionEffort='medium';
const modelNotice='선택한 도면 이미지가 Millnote 중계 서버(Cloudflare)를 거쳐 OpenRouter와 모델 제공사에 전달됩니다. 외부 전송이 허용된 도면만 분석하세요.';
async function settings(){
 const config=await call('status');
 const available=config.ready&&config.model===visionModel&&config.reasoning_effort===visionEffort;
 dialog('AI 분석 안내',`<p>사용 승인됨 · 기기 코드 <b>${esc($('gateCode').textContent)}</b></p><div class="box"><b>Gemini Helium · 추론 중간</b><br>${visionModel}</div>
  <p>${available?'AI 분석은 관리자의 OpenRouter 크레딧을 사용합니다. 입력과 출력, 추론 토큰에 따라 요금이 달라집니다. 오류가 나면 자동 재시도 없이 중단합니다.':'이 설치본에서는 AI 분석을 사용할 수 없습니다. 최신 배포본을 확인하세요.'}</p>
  <p>${modelNotice} 견적 계산과 수동 입력은 기기에서 처리합니다.</p>
  <p>도면 위에서 두 손가락을 벌리거나 오므려 배율을 조절하세요. 확대 후 한 손가락으로 움직이고, 배율 표시를 누르면 원래 크기로 돌아갑니다.</p>`,[['닫기',closeDialog]]);
 if(available)addProbe();
}
$('settings').onclick=settings;
async function vision(){
 if(!state.image||busy)return;
 lock('Gemini Helium이 치수와 가공 형상을 읽고 있습니다…');
 try{review(await analyzeDrawing(state.image))}
 catch(e){fail(e)}
 finally{lock('')}
}
async function analyzeDrawing(image){
 const result=await call('analyze',{image:await normalize(image,true,state.rotation||0)});
 if(result?._usedModel!==visionModel)throw Error('Gemini Helium 응답을 확인할 수 없어 결과를 적용하지 않았습니다.');
 return result;
}
$('vision').onclick=vision;
function review(result,position=''){
 const spec=safeFields(result),note=typeof result.note==='string'?result.note.slice(0,500):'';
 const keys=Object.keys(spec),used=typeof result._usedModel==='string'?result._usedModel:'';
 function chosenFields(){
  return Object.fromEntries(keys.filter(k=>$('ai_'+k).checked).map(k=>[k,spec[k]]));
 }
 function summary(){
  const pending={...read(),...chosenFields()};
  const missing=missingQuote(pending),panel=$('reviewPrice');
  if(!missing.length){
   panel.hidden=true;
   return;
  }
  panel.hidden=false;
  const preview=trialPrices(pending);
  panel.textContent=missingNames(pending)+' 확인 필요 · '+(keys.length?'선택한 값을 적용한 뒤 ':'')+'재질·치수 확인에서 입력하세요.';
  if(preview){
   const prices=preview.rows.map(({material,r})=>material+' 가정 '+won(r.total));
   panel.textContent+='\n참고 금액 · '+prices.join(' / ')+'\n'+preview.basis;
  }
 }
 const checks=keys.map(k=>`<label class="check"><input type="checkbox" id="ai_${k}" checked>${esc(factsText({[k]:spec[k]}))}</label>`).join('');
 const html=`<b>${esc(state.filename)}</b>${used?'<p>분석 모델　'+esc(used)+' · 추론 중간</p>':''}
  <div id="reviewPrice" class="box missingInfo" role="status"></div>
  ${note?'<div class="box">'+esc(note)+'</div>':''}
  ${checks?'<p>적용할 값만 체크하세요. 나머지 값과 단가 설정은 유지됩니다.</p>'+checks:'<p>자동으로 적용할 값이 없습니다. 가공 사양을 직접 입력하세요.</p>'}`;
 dialog('AI 분석 결과 확인'+position,html,keys.length?[cancel,['선택한 값 적용',()=>{
  const chosen=chosenFields();
  if(!Object.keys(chosen).length)throw Error('사양을 하나 이상 선택하세요.');
  if(chosen.material&&chosen.material!==$('material').value)$('barDiameter').value='';
  fill(chosen);
  state.status='AI 분석 결과 '+Object.keys(chosen).length+'개 적용 · '+(used?used+' · ':'')+'도면과 대조하세요.';
  state.note=note;state.facts=factsText(chosen);dirty=true;closeDialog();stage(false);tab('spec');
  if(!position&&!current)$('sumLabel').scrollIntoView({block:'center'});
 },'primary']]:[['닫기',closeDialog]]);
 for(const k of keys)$('ai_'+k).onchange=summary;
 summary();
}
$('formula').onclick=()=>{
 const s=read(),m=Pricing.materials.find(o=>o.id===s.material);
 dialog('견적 산출 기준',`<p>소량 가공용 가정입니다. 소재 시세나 실제 CAM 시간을 조회하지 않습니다.</p><div class="box">개당 단가 = (소재비 + 가공비 + 마감비 + 개당 추가 공정비 + (셋업비 + 1회 공정비) ÷ 수량) × (1 + 가산율 ÷ 100)<br>공급가액 = 원 단위 반올림한 단가 × 수량</div>
 <p><b>소재</b>　길이 + 6 mm, 각재 단면 (폭 + 4) × (높이 + 4) 또는 환봉 단면 πD²/4 기준입니다. ${m?m.id+' '+num(current?.r.rate??m.rate)+'원/kg':'재질별 예시 단가'}에 절단비 2,000원을 더해 백 원 단위로 반올림합니다.</p>
 <p><b>셋업</b>　기본 20분, 추가 방향마다 15분, 전용 지그 30분에 시간당 가공비를 적용합니다. 최초 셋업 최소비가 켜져 있으면 주문당 최소 2만 원입니다. 직접 입력한 셋업비가 우선합니다.</p>
 <p><b>개당 가공</b>　기본 4분에 외형과 면수, 일반 홀 1.5분, 장공 3분, 포켓 4분, 탭 2.5분, 곡면 10분, 보스 25분, 교차 유로 12분을 반영한 뒤 재질·공차·거칠기에 따라 보정합니다. 탭 홀은 일반 홀에서 제외하세요.</p>
 <p><b>공정 구분</b>　자동은 환봉 지름을 입력하고 폭과 높이가 같을 때 외형·보스를 선반으로, 나머지 형상을 밀링으로 나눕니다. 그 외에는 밀링으로 계산합니다. 실제 경로가 다르면 가공 방식을 직접 선택하세요.</p>
 <p><b>공정 금액</b>　기존 3축 MCT 기준 총 가공비를 작업별 기준 시간에 비례해 나눕니다. 선반과 밀링을 함께 선택하면 선반 비중을 직접 지정할 수 있습니다. 추가 밀링 형상이 없을 때 복합 가공을 지정하면 기본 비중은 각 50%입니다. 공정별 범위는 공급가액 ±20% 가정이며 가격 조사는 아닙니다.</p>
 <p><b>수량</b>　셋업비와 품목당 1회 공정비를 수량으로 나눕니다. 단가가 없는 추가 공정은 제외합니다. ±20%는 계산 단가를 단순히 위아래로 조정한 가정이며 시장가격 범위를 뜻하지 않습니다. 다수 동시 세팅 시 단가 설정에서 실제 시간을 입력하세요. VAT 선택 시 공급가액의 10%를 더합니다.</p>`)
};
function summary(s){return `${s.material} · ${s.length} × ${s.width} × ${s.height} mm`}
function preparePrint(){
 const {s,r,q,compare}=current;
 const table=(heads,rows)=>`<table><thead><tr>${heads.map(h=>'<th>'+h+'</th>').join('')}</tr></thead><tbody>${rows.map(cols=>'<tr>'+cols.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')}</tbody></table>`;
 const extras=Object.keys(flags).filter(k=>s[k]).map(k=>flags[k]).join(' · ');

 $('print').classList.toggle('compactPrint',s.memo.length>120 || r.process.rows.length>=6);
 $('print').innerHTML=`<div class="line"><h1>가공 견적서</h1><b>Millnote　 /　 ${new Date().toLocaleDateString('ko-KR')}</b></div>
 <h2 style="white-space:normal;overflow-wrap:anywhere">${esc(state.name)}</h2>
 <p>${processName(r)}　 /　${esc(summary(s))}　 /　${q}개</p>
 <p>일반 홀 ${s.holes} · 장공 ${s.slots} · 포켓 ${s.pockets} · 탭 ${s.taps} · 셋업 ${s.faces}면 · ±${s.tolerance} mm · Ra ${s.ra} µm　${extras}</p>
 <div class="box">예상 합계　 ${won(r.total)}　　 <small>${r.estimatedProcesses?'AI 추정 포함 · ':''}${pendingNote(r.pendingProcesses)}${s.vat?'VAT 포함':'VAT 별도'}　/　개당 ${won(r.unit)} (공급가)</small></div>
 <h2>공정별 예상 견적　<small>${num(q)}개 · VAT 별도</small></h2>
 <p>시간당 ${won(s.hourly)} · ${r.diameter?'환봉 Ø'+r.diameter+' mm':'각재'} · ${s.materialCost!==''?'소재비 직접 입력':'소재 '+won(r.rate)+'/kg'} · ${s.setupCost!==''?'셋업비 직접 입력':s.floorSetup?'최초 셋업 최소 2만 원':'셋업 시간 기준'}</p>
 ${processPrint(s,r)}
 <h2>수량별 견적 비교　<small>VAT 별도</small></h2>
 ${table(['수량',s.range?'단가 ±20% 가정':'개당 단가','기준 공급가액'],compare.map(([n,o])=>[num(n)+'개',s.range?num(o.low)+' ~ '+won(o.high):won(o.unit),won(o.subtotal)]))}
 ${s.memo?'<h2>작업 메모</h2><p>'+esc(s.memo)+'</p>':''}
 <p class="foot">${state.sample?'예제 기반 · ':''}사양과 가정 단가를 바탕으로 계산한 참고 견적입니다. 도면, 공차, 소재 수급 및 실제 작업 시간을 확인한 후 확정하세요. 수량별 단가에는 셋업비와 1회 공정비 분산을 반영했습니다.</p>`
}
async function pdf(){
 const t=totals();if(!t.ok||busy)return;
 if(jobs.length>1)prepareGroupPrint(t);else preparePrint();
 lock('PDF 생성 중');
 try{if(await call('pdf'))toast(android?'인쇄 창을 닫았습니다.':'견적서 PDF를 저장했습니다.')}finally{lock('');$('print').replaceChildren()}
}

document.addEventListener('keydown',e=>{
 if($('modal').open||busy||!e.ctrlKey)return;
 if(e.key==='s'){e.preventDefault();$('save').click()}
 if(e.key==='o'){e.preventDefault();$('upload').click()}
});



function addProbe(){
 const button=document.createElement('button'),line=document.createElement('p'),result=document.createElement('p');
 button.type='button';button.textContent='연결 및 이미지 인식 테스트';
 line.textContent='합성 이미지 1장으로 유료 분석을 1회 요청합니다. 현재 도면은 전송하지 않습니다.';
 $('modalContent').append(line,button,result);
 button.onclick=async()=>{
  button.disabled=true;result.className='probeResult';result.textContent='OpenRouter 응답을 기다리는 중…';
  try{result.textContent=await call('probe')}
  catch(e){result.classList.add('probeError');result.textContent=e.message}
  finally{button.disabled=false}
 }
}
$('calibrate').onclick=()=>{
 if(!current)return toast('재질과 치수, 수량을 먼저 확인하세요.');
 if(current.r.pendingProcesses)return toast('단가 미입력 공정의 비용을 먼저 입력하세요.');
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
