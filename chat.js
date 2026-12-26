'use strict';

// Conversations and undo snapshots belong to a live row only. Saving a quote
// persists validated cost lines, never the text sent to the assistant.
(function(){
 const sessions=new WeakMap();
 const basisLabel=b=>b==='order'?'품목당 1회':'개당';
 const detail=p=>p.price===null?'단가 미입력':basisLabel(p.basis)+' '+won(p.price);
 function openChat(editIndex){
  if(busy||!hasAccess()||$('modal').open)return;
  const job=state;
  if(!sessions.has(job))sessions.set(job,{messages:[],undo:[]});
  const session=sessions.get(job);
  dialog('공정 AI 채팅',$('chatTemplate').innerHTML);
  $('modal').classList.add('chatMode');
  const form=$('chatForm'),input=$('chatInput'),choices=$('chatChoices'),log=$('chatLog');
  const alive=()=>$('modal').open&&form.isConnected&&job===state&&hasAccess();
  const items=()=>job.spec.customProcesses;
  const total=()=>current?won(current.r.total):'사양 확인 필요';
  const scroll=()=>{$('chatScroll').scrollTop=$('chatScroll').scrollHeight};
  let waiting=false;
  function paint(){
   $('chatPart').textContent=job.name+' · '+(read().qty||'—')+'개';
   $('chatTotal').textContent=total();
   $('chatUndo').disabled=waiting||!session.undo.length;
   $('chatList').disabled=$('chatNew').disabled=$('chatSend').disabled=$('chatAI').disabled=input.disabled=waiting;
   $('chatList').textContent='추가 내역 '+items().length+'/8';
   log.replaceChildren();
   for(const {role,text} of session.messages){
    const el=document.createElement('div');el.className='chatBubble '+role;el.textContent=text;log.append(el);
   }
   if(waiting){
    const status=document.createElement('div');status.className='chatBubble assistant';
    status.textContent='Gemini가 요청을 읽고 있어요…';log.append(status);
   }
   scroll();
  }
  function say(text,role='assistant'){
   session.messages.push({text,role});
   if(session.messages.length>30)session.messages.shift();
   choices.replaceChildren();paint();
  }
  function button(text,fn,css=''){
   const b=document.createElement('button');b.type='button';b.textContent=text;b.className=css;
   b.onclick=()=>{if(!waiting&&alive())try{fn()}catch(e){say(e.message)}};
   choices.append(b);scroll();return b;
  }
  function list(){
   choices.replaceChildren();
   if(!items().length){say('이 품목에 추가한 공정이 없어요.');return}
   items().forEach((p,i)=>button(p.name+'　'+detail(p),()=>editor(i),'chatItem'));
  }
  function commit(next,message,remember=true){
   if(!alive()||waiting)return;
   const clean=Pricing.validateProcesses(next);
   // Refuse an overflow before changing the quote or its undo stack.
   if(current)Pricing.estimate({...read(),customProcesses:clean},current.q);
   const before=total();
   if(remember){
    session.undo.push(items());
    if(session.undo.length>15)session.undo.shift();
   }
   job.spec.customProcesses=clean;dirty=true;calculate();
   say(message+(current&&before!==total()?'\n예상 합계  '+before+' → '+total():'')+
    (current?'':'\n재질과 치수 등 필수 사양을 채우면 금액이 계산돼요.'));
  }
  function undo(){
   if(!session.undo.length)return say('되돌릴 공정 변경이 없어요.');
   commit(session.undo[session.undo.length-1],'직전 공정 변경을 되돌렸어요.',false);
   session.undo.pop();paint();
  }
  function remove(i){
   const p=items()[i];
   commit(items().filter((_,n)=>n!==i),p.name+' 공정을 삭제했어요.');
  }
  function saveProcess(p,i=-1){
   const next=items().slice();
   if(i<0)next.push(p);else next[i]=p;
   commit(next,p.name+' 공정을 '+(i<0?'추가':'수정')+'했어요. '+detail(p)+
    (p.price===null?' 공정은 합계에서 제외돼요. 단가를 알려 주세요.':''));
   if(p.price===null){
    const index=i<0?next.length-1:i;
    button('단가 입력',()=>editor(index),'soft');
    example('개당 3,000원');
   }
  }
  function editor(i=-1,initial){
   const p=initial??items()[i]??{name:'',price:null,basis:'unit'};
   choices.innerHTML=`<div class="chatEditor">
    <label>공정명<input id="chatName" maxlength="32" placeholder="예) 표면 연삭"></label>
    <label>비용 기준<select id="chatBasis"><option value="unit">개당</option><option value="order">품목당 1회</option></select></label>
    <label>금액 (원)<input type="text" id="chatPrice" inputmode="numeric" placeholder="미입력 가능" maxlength="14"></label>
    <span id="chatError" role="alert"></span></div>`;
   $('chatName').value=p.name;$('chatPrice').value=p.price??'';$('chatBasis').value=p.basis;
   if(i>=0)button('삭제',()=>remove(i),'danger');
   button('취소',()=>choices.replaceChildren());
   button(i<0?'추가':'저장',()=>{
    try{
     const raw=$('chatPrice').value.trim();
     if(raw&&!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(raw))throw Error('금액은 원 단위 숫자로 입력하세요.');
     saveProcess({name:$('chatName').value.trim(),price:raw?Number(raw.replaceAll(',','')):null,basis:$('chatBasis').value},i);
    }catch(e){$('chatError').textContent=e.message;scroll()}
   },'primary');
  }
  function example(text){
   button(text,()=>{input.value=text;input.focus()});
  }
  function handle(command){
   if(!command){
    say('공정 하나씩 입력해 주세요. 예를 들어 “외경 연삭 개당 5천 원 추가”라고 쓰면 돼요. 긴 문장은 AI로 보낼 수 있어요.');
    return;
   }
   const {action,name,price,basis,reply}=command;
   if(action==='clarify')return say(reply);
   if(action==='undo')return undo();
   if(action==='list')return list();
   let i=name?ChatCommands.find(items(),name):-1;
   if(action==='price'){
    const missing=items().map((p,n)=>p.price===null?n:-1).filter(n=>n>=0);
    if(missing.length!==1){
     say('어느 공정에 적용할까요? 공정명과 금액을 함께 적어 주세요. 예) 열처리 개당 3천 원으로 수정');
     if(items().length)list();
     return;
    }
    i=missing[0];
   }
   if(action==='remove'||action==='update'){
    if(i<0)return say('추가 내역에 해당 공정이 없어요. 기본 가공비는 가공 사양에서 조정해 주세요.');
    if(action==='remove')return remove(i);
   }
   if(action==='add'&&i>=0){
    say(items()[i].name+' 공정은 이미 있어요. 중복으로 더하지 않았어요.');
    button('기존 공정 수정',()=>editor(i),'soft');return;
   }
   if(!['add','update','price'].includes(action))return say('요청을 확인하지 못했어요.');
   const label=i<0?name:items()[i].name;
   const save=b=>saveProcess({name:label,price,basis:b},i);
   if(price!==null&&!basis){
    say(label+' '+won(price)+'을 어떻게 반영할까요?');
    button('개당',()=>save('unit'),'soft');button('품목당 1회',()=>save('order'),'soft');
   }else save(basis||'unit');
  }
  async function send(ai){
   if(!alive()||waiting)return;
   const message=input.value.trim();
   if(!message)return input.focus();
   if(message.length>400||/sk-or-|data:\s*image\//i.test(message)){
    say('인증 키나 이미지를 제외하고 400자 이내로 입력하세요.');return;
   }
   input.value='';say(message,'mine');
   try{
    if(!ai){
     const parsed=ChatCommands.parse(message);handle(parsed);
     if(!parsed)button('문장 다시 쓰기',()=>{input.value=message;input.focus()});
     return;
    }
    waiting=true;paint();
    const result=await call('processChat',{message});
    if(!alive())return;
    waiting=false;handle(result);
   }catch(e){
    if(!alive())return;
    waiting=false;say(e.message||'처리하지 못했어요. 현재 견적을 유지했어요.');
    if(ai)button('입력 복원',()=>{input.value=message;input.focus()});
   }finally{if(alive()){waiting=false;paint()}}
  }
  form.onsubmit=e=>{e.preventDefault();send(false)};
  input.onkeydown=e=>{
   if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey&&e.keyCode!==229){e.preventDefault();send(false)}
  };
  $('chatAI').onclick=()=>send(true);
  $('chatList').onclick=list;
  $('chatNew').onclick=()=>editor();
  $('chatUndo').onclick=()=>{try{undo()}catch(e){say(e.message)}};
  const first=!session.messages.length;
  if(first)say('이 도면에 어떤 공정을 추가할까요? 단가를 모르면 공정명만 먼저 넣어도 돼요.');
  else paint();
  if(Number.isInteger(editIndex))editor(editIndex);
  else if(items().length)list();
  else{
   example('열처리 추가해 줘');example('도금 개당 3천 원 추가');example('검사 전체 2만 원 추가');
  }
 }
 $('chatOpen').onclick=()=>openChat();
 $('breakdown').addEventListener('click',e=>{
  const edit=e.target.closest('[data-custom-edit]');
  if(edit)openChat(Number(edit.dataset.customEdit));
 });
})();
