'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {parse,find,researchMode}=require('./chat-commands.js');
test('offline additions support Korean units and distinguish one-time charges',()=>{
 for(const [line,name,price,basis] of [
  ['열처리 개당 3천 원 추가해 줘','열처리',3000,'unit'],
  ['아노다이징 공정을 추가해줘','아노다이징',null,null],
  ['도금도 넣어줘','도금',null,null],
  ['도금은 개당 5천원 추가','도금',5000,'unit'],
  ['열처리 품목당 1회 1만 5천원 추가','열처리',15000,'order'],
  ['이 부품에 열처리 공정을 개당 3000원으로 추가해 줘.','열처리',3000,'unit'],
  ['검사 전체 1.5만원 추가','검사',15000,'order'],
  ['연삭 개당 2,500원','연삭',2500,'unit'],
  ['외경 연삭 6000원 추가해줘','외경 연삭',6000,null],
  ['레이저 마킹 1회 12,000원 등록','레이저 마킹',12000,'order'],
  ['디버링 개당 0원 추가','디버링',0,'unit']
 ])assert.deepEqual(parse(line),{action:'add',name,price,basis},line);
});
test('offline updates and follow-up messages',()=>{
 assert.equal(parse('되돌리기').action,'undo');
 assert.equal(parse('아노다이징 빼줘').action,'remove');
 assert.deepEqual(parse('개당 5000원'),{action:'price',basis:'unit',price:5000});
 assert.deepEqual(parse('열처리 개당 2만원으로 바꿔줘'),{action:'update',name:'열처리',price:20000,basis:'unit'});
 assert.equal(find([{name:'CNC 연삭'}],'cnc연삭'),0);
});
test('ambiguous and malformed instructions do not cause local changes',()=>{
 for(const msg of ['열처리 없이 개당 3천원 추가','열처리랑도금 개당 3천원 추가','열처리 3천원씩 추가','열처리 3000 추가','열처리 2만 5백원 추가'])assert.equal(parse(msg),null,msg);
 for(const msg of ['열처리 추가해줘?','열처리 추가하지마','열처리 말고 도금 추가','열처리랑 도금 추가해줘','도금 개당 -100원 추가','도금 개당 1,00원','도금 1000000001원','열처리 추가해줘 그리고 도금 추가','<script> 추가','가격 얼마야','', 'a'.repeat(401)])assert.equal(parse(msg),null,msg);
});
test('paid lookup is distinct from explicit prices and offline edits',()=>{
 for(const message of ['너가 원통연마 단가 알아내서 입력해줘','외경 연삭 단가 조사해서 추가해 줘','아노다이징 전체 비용 추정해서 반영해 줘','열처리 단가 임의로 정해줘']){
  assert.equal(researchMode(message),'apply',message);
  assert.equal(parse(message),null);
 }
 for(const message of ['원통연마 얼마야?', '도금 가격 조회만 해줘','열처리 시세 알려줘','도금 단가 입력해줄래?']){
  assert.equal(researchMode(message),'preview',message);
 }
 for(const message of ['열처리 추가','열처리 개당 12000원 입력','도금 가격 3천원으로 설정','도금 단가 알아보지 마','도금 가격 검색하지 마','도금 단가 5000 설정']){
  assert.equal(researchMode(message),'',message);
 }
});
