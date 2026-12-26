import {test} from 'node:test';
import assert from 'node:assert/strict';
import {formatNotification} from './notification.mjs';

const adminUrl = 'https://millnote.example/admin';
const request = {
  name: '김민수', code: '01AB23CD45EF', platform: 'android',
  created: Date.parse('2026-12-31T15:08:00Z') / 1000
};
const render = overrides => formatNotification({...request, ...overrides}, adminUrl);

test('both versions identify the device and explain how to verify and decide after login', () => {
  for (const [platform, label] of [['android', 'Android'], ['windows', 'Windows']]) {
    const {subject, text, html} = render({platform});
    assert.equal(subject, '[Millnote] 새 사용 신청이 도착했습니다');
    for (const body of [text, html]) {
      for (const field of [request.name, label, '01AB 23CD 45EF', '2027년 1월 1일 00:08 (한국 시간)',
          '관리자로 로그인', '요청 코드 12자리', '일치', '승인 또는 거절', '관리자 페이지에서 확인', adminUrl]) {
        assert.ok(body.includes(field), field);
      }
    }
    assert.equal(text.split(adminUrl).length, 2);
    assert.equal(html.match(/<a\b/g).length, 1);
    assert.ok(html.includes(`href="${adminUrl}"`));
  }
});

test('applicant text stays in its own field, escaped in HTML and absent from headers', () => {
  const {subject, text, html} = render({name: `신&박 <팀> "'\r\n안\u202e전`});
  assert.equal(subject, render().subject);
  assert.ok(text.includes(`신&박 <팀> "' 안 전`));
  assert.ok(html.includes('신&amp;박 &lt;팀&gt; &quot;&#39; 안 전'));
  assert.doesNotMatch(html, /<팀>|\u202e/);
});

test('link-like names cannot introduce another destination in either version', () => {
  for (const name of ['https://evil.example', 'evil.example', '악성。한국', 'evil．example',
      'x@example.com', 'tel:123', '010-1234-5678']) {
    const {text, html} = render({name});
    for (const body of [text, html]) {
      assert.ok(!body.includes(name));
      assert.ok(body.includes('관리자 페이지에만 표시'));
    }
  }
});

test('only notification fields are used', () => {
  assert.deepEqual(render({token: 'dummy', drawing: 'dummy', device_hash: 'dummy'}), render());
  assert.throws(() => render({code: '<b>ABCD</b>'}));
  assert.throws(() => render({platform: 'other'}));
});
