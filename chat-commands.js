'use strict';
// Conservative offline commands. If the sentence is ambiguous, leave quotes alone.
(function(root){
 const norm=s=>s.normalize('NFKC').trim().replace(/\s+/g,' ');
 const key=s=>norm(s).replace(/ /g,'').toLowerCase();
 const find=(items,name)=>items.findIndex(p=>key(p.name)===key(name));
 // Only a separate, explicit price request can send specs. A price supplied
 // by the user always stays on the regular chat path.
 function researchMode(message){
  const text=key(message);
  if(!/단가|가격|비용|시세|얼마|공임|가공비|적정가|원가|금액|견적가/.test(text)||
     !/알아|찾아|찾고|검색|조사|조회|추정|예측|추천|얼마|알려|적당|적정|직접|산출|임의|책정|시장가|시세|계산|정해|설정|입력|반영|잡아|매겨|넣어|구해|[?？]/.test(text)||
     /₩|\d(?:만|천|백|원|krw)|(?:단가|개당|건당|총액|가격|비용|전체)[:=]?\d+(?![\d.,]|개|장|mm|분|회)|하지마|말고|금지|검색없이|검색하지|찾지마|삭제|제거해|빼줘|하지않|입력하지|조회하지|알아보지|추정하지|넣지마/.test(text))return '';
  if(/[?？]|말아|하지|말아줘|하지않|하지말|만알려|지말|마세요|보류|넣지|말고|금지|싫어|하지는|안해|안돼|빼고|안넣|않아|않고|취소|확인만|조회만|조사만|추천만|알려만|계산만/.test(text))return 'preview';
  return /입력|추가|넣어|넣고|반영|설정|적용|등록|바꿔|수정|채워|책정|잡아|정해|매겨/.test(text)?'apply':'preview';
 }
 const units='개당|개 당|한 개당|1개당|개별|단가|개당 단가';
 const once='전체|총액|총|일괄|한 번|한번|주문당|건당|1회|한 건당|주문 전체|품목당 1회|품목당';
 const pricePattern=new RegExp('(?:('+units+'|'+once+')\\s*)?((?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\\.[0-9]{1,4})?)\\s*(만|천|백)?\\s*(원)?$');
 const unitPattern=new RegExp('^(?:'+units+')$');
 const known=/^(열처리|연삭|도장|도금|아노다이징|흑착색|탭 가공|표면처리|디버링|밀링|선반|검사|버핑|세척|마킹|레이저 마킹|쇼트|샌딩|코팅|와이어컷|방전가공)$/;
 function parse(message){
  if(typeof message!=='string'||message.length>400)return null;
  if(researchMode(message))return null;
  let line=norm(message).replace(/[!.。]+$/,'').trim();
  if(!line||/[?？！]|하지 마|하지마|취소하지|추가하지|말고|제외하고|대신|아니|필요없|필요 없|없어|없이|하지 않|안 해|금지|안돼|안 돼|아닌|빼고/.test(line))return null;
  if(/^(되돌리기|되돌려 줘|되돌려줘|실행 취소|취소|undo)$/i.test(line))return {action:'undo'};
  if(/^(목록|공정 목록|공정 보여줘|목록 보여줘|추가 공정 목록)$/.test(line))return {action:'list'};
  const verb=line.match(/(추가|넣어|포함|등록|삭제|제거|빼|변경|수정|바꿔)\s*(?:해|해줘|해주세요|해줘요|해 주세요|해 줘|줘|주세요|해주라|해달라|해줄래|해주실래|하기|부탁해|부탁)?$/);
  let action='add';
  if(verb){
   if(/삭제|제거|빼/.test(verb[1]))action='remove';
   if(/변경|수정|바꿔/.test(verb[1]))action='update';
   line=line.slice(0,verb.index).trim().replace(/원(?:으로|로)$/,'원');
  }
  // Normalize a compound price before matching the last currency token.
  line=line.replace(/(^|[^\d,.-])(\d+)\s*만\s*(\d)\s*천\s*원$/,(_,start,ten,one)=>start+(Number(ten)*10000+Number(one)*1000)+'원');
  const money=line.match(pricePattern);
  let price=null,basis=null;
  if(money&&(money[1]||money[3]||money[4]||money.index===0)){
   if(action==='remove')return null;
   const prefix=line.slice(0,money.index).trim();
   if(/[.,+\d-]$/.test(prefix)||(!money[3]&&money[2].includes('.')))return null;
   price=Number(money[2].replaceAll(',',''))*({만:10000,천:1000,백:100}[money[3]]||1);
   if(!Number.isSafeInteger(price)||price>1e9)return null;
   basis=money[1]?(unitPattern.test(money[1])?'unit':'order'):null;
   line=prefix.replace(/(?:금액|가격|비용)\s*$/,'').trim();
   if(!line)return {action:'price',price,basis};
  }
  if(/\d\s*(?:만|천|백|원)|\s\d+$/.test(line))return null;
  const name=line.replace(/^(?:이 도면에|이 부품에|여기에|현재 품목에|이번 견적에|견적에|공정에)\s*/,'')
   .replace(/\s*(?:좀|한 번)$/,'').replace(/(?:을|를|도|은|는|만)$/,'').replace(/\s*공정$/,'').trim();
  if(!name||name.length>32||!/[a-zA-Z가-힣]/.test(name)||!/^[가-힣a-zA-Z0-9][가-힣a-zA-Z0-9 .+\/()·%_-]*$/.test(name))return null;
  if(/추가|넣어|등록|제거|삭제|변경|수정|취소|주세요|해줘|개당|단가|전체|총액|랑|(?:하고|및|와|과)\s|또는|그리고|^안 |^다 |^모든|^전부|^이거|^그거|^견적$|^공정$|^다음/.test(name))return null;
  if(!verb&&price===null&&!known.test(name))return null;
  if(action==='update'&&price===null)return null;
  return {action,name,price,basis};
 }
 const commands={parse,find,researchMode};
 if(typeof module!=='undefined')module.exports=commands;
 else root.ChatCommands=commands;
})(globalThis);
