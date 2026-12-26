'use strict';
// The native host keeps the device secret and enforces its own, independent lease.
let accessUntil=0,checkedAt=0,gateBusy=false,gateTimer,leaseTimer,gateRevision=0,firstUnlock;
const accessReady=new Promise(resolve=>{firstUnlock=resolve});
const gate=$('accessGate');
const gateText={
 checking:['사용 권한 확인 중','이 기기의 승인 상태를 확인하고 있습니다.'],
 new:['이 기기에서 사용 신청','관리자가 승인하면 견적 작성과 도면 분석을 시작할 수 있습니다.'],
 pending:['승인 대기 중','관리자에게 아래 기기 코드를 알려주세요. 승인되면 견적 화면이 자동으로 열립니다.'],
 rejected:['신청이 거절됐습니다','다시 승인이 필요하면 기기 코드를 관리자에게 알려주세요.'],
 revoked:['사용 권한이 회수됐습니다','이 기기의 사용이 중지됐습니다. 재승인은 관리자에게 문의하세요.'],
 offline:['승인을 확인할 수 없습니다','인터넷 연결을 확인한 뒤 다시 시도하세요.']
};
function hasAccess(){
 // Some WebViews suspend performance.now() during device sleep.
 const elapsed=Date.now()-checkedAt;
 return !document.body.classList.contains('locked')&&elapsed>=0&&elapsed<55000&&performance.now()<accessUntil;
}
function lockAccess(status){
 clearTimeout(leaseTimer);
 accessUntil=0;
 if(!document.body.classList.contains('locked')){
  if($('modal').open)closeDialog();
  if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
  document.body.classList.remove('expanded');
  $('drag').hidden=$('toast').hidden=true;
  document.body.classList.add('locked');
 }
 gate.hidden=false;
 const [title,hint]=gateText[status];
 if($('gateTitle').textContent!==title){
  $('gateTitle').textContent=title;
  $('gateHint').textContent=hint;
 }
 $('gateDevice').hidden=status==='checking'||status==='offline';
 $('gateForm').hidden=status!=='new';
 $('gateRefresh').hidden=status==='new'||status==='checking';
 $('gateRefresh').textContent=status==='offline'?'다시 시도':'승인 상태 확인';
 $('gateError').hidden=true;
}
function accessDenied(){
 gateRevision++;
 lockAccess('checking');
 if(!gateBusy)checkAccess();
}
function acceptAccess(data,started,wallStart){
 const {status,code,name}=data||{};
 if(!/^[A-F0-9]{12}$/.test(code||'')||typeof name!=='string'||
     !['new','pending','approved','rejected','revoked'].includes(status)||
     (status==='new'?name!=='':!name.trim()||name.length>32))throw Error('승인 상태를 확인하지 못했습니다.');
 $('gateCode').textContent=code.match(/.{4}/g).join(' ');
 $('gatePlatform').textContent=android?'Android':'Windows';
 $('gateApplicant').textContent='신청자 · '+name;
 $('gateApplicant').hidden=!name;
 if(status!=='approved'){lockAccess(status);return}
 // The host expires access after 60 s. Hide the editor first, even on a stalled poll.
 accessUntil=started+55000;
 checkedAt=wallStart;
 if(performance.now()>=accessUntil||Date.now()-checkedAt>=55000||Date.now()<checkedAt)throw Error('기기 승인을 다시 확인하세요.');
 clearTimeout(leaseTimer);
 leaseTimer=setTimeout(accessDenied,accessUntil-performance.now());
 gate.hidden=true;
 document.body.classList.remove('locked');
 if(firstUnlock){
  preset(1);
  state.starter=true;
  firstUnlock();
  firstUnlock=null;
 }
}
async function checkAccess(name){
 if(gateBusy||document.hidden&&name===undefined)return;
 clearTimeout(gateTimer);
 gateBusy=true;
 const revision=gateRevision,started=performance.now(),wallStart=Date.now();
 $('gateRefresh').disabled=$('gateSubmit').disabled=$('gateName').disabled=true;
 $('gateError').hidden=true;
 let retry=true;
 try{
  const data=name===undefined?await call('accessStatus'):await call('accessRequest',{name});
  if(revision!==gateRevision)return;
  acceptAccess(data,started,wallStart);
  retry=data.status!=='new';
 }catch(e){
  if(revision!==gateRevision)return;
  lockAccess('offline');
  if(e.message&&e.message!=='ACCESS_REQUIRED'&&/[가-힣]/.test(e.message)){
   $('gateError').textContent=e.message;
   $('gateError').hidden=false;
  }
 }finally{
  $('gateRefresh').disabled=$('gateSubmit').disabled=$('gateName').disabled=false;
  gateBusy=false;
  if(revision!==gateRevision)checkAccess();
  else if(retry&&!document.hidden)gateTimer=setTimeout(checkAccess,25000);
 }
}
$('gateForm').onsubmit=e=>{
 e.preventDefault();
 const name=$('gateName').value.trim();
 if(!name||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name)){
  $('gateError').textContent='이름을 제어 문자 없이 1~32자로 입력하세요.';
  $('gateError').hidden=false;
  $('gateName').focus();
  return;
 }
 checkAccess(name);
};
$('gateRefresh').onclick=()=>checkAccess();
document.addEventListener('visibilitychange',()=>{
 clearTimeout(gateTimer);
 if(document.hidden)return;
 if(!hasAccess()&&gate.hidden)lockAccess('checking');
 if($('gateForm').hidden)checkAccess();
});
window.addEventListener('online',()=>{if($('gateForm').hidden)checkAccess()});
// Keep editor shortcuts, drag/drop and pasted drawings out of the approval form.
for(const type of ['keydown','paste','dragover','drop','change','click','input']){
 window.addEventListener(type,e=>{
  if(hasAccess()||gate.contains(e.target)&&type!=='drop'&&type!=='dragover')return;
  if(gate.hidden)accessDenied();
  e.preventDefault();
  e.stopImmediatePropagation();
 },true);
}
for(const type of ['keydown','paste'])gate.addEventListener(type,e=>{
 if(type==='keydown'&&e.ctrlKey&&['o','s','p'].includes(e.key.toLowerCase()))e.preventDefault();
 e.stopPropagation();
});
checkAccess();
