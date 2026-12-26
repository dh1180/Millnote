const koreanTime = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

const entities = {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'};
const escapeHtml = value => value.replace(/[&<>"']/g, ch => entities[ch]);

function displayName(name) {
  const clean = name.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').trim();
  // Mail readers can auto-link even plain text. Leave contact details and
  // link-like names for review in the authenticated panel.
  const normalized = clean.normalize('NFKC');
  if (!clean || clean.length > 32 || /[:@]|[.。]\S/u.test(normalized) ||
      normalized.replace(/\P{Nd}/gu, '').length >= 7) return '관리자 페이지에만 표시';
  return clean;
}

export function formatNotification({name, code, platform, created}, adminUrl) {
  if (!/^[A-F0-9]{12}$/.test(code) || !['android', 'windows'].includes(platform) ||
      !Number.isSafeInteger(created)) throw new Error('Invalid device request');
  const heading = '새 사용 신청이 도착했습니다';
  const subject = `[Millnote] ${heading}`;
  const rows = [
    ['신청자', displayName(name)],
    ['기기', platform === 'android' ? 'Android' : 'Windows'],
    ['요청 코드', code.match(/.{4}/g).join(' '), true],
    ['신청 시각', `${koreanTime.format(created * 1000)} (한국 시간)`]
  ];
  const instructions = '관리자로 로그인한 뒤 신청자 기기의 요청 코드 12자리가 위 코드와 일치하는지 확인하세요. 검토 후 승인 또는 거절을 선택하세요.';
  const action = '관리자 페이지에서 확인';
  const text = [
    subject, '', ...rows.map(([label, value]) => `${label}  ${value}`),
    '', instructions, '', action, adminUrl
  ].join('\n');

  const html = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 16px;color:#152642;font:15px/1.6 'Malgun Gothic','Apple SD Gothic Neo',sans-serif">
<div style="max-width:500px;margin:auto">
  <strong style="color:#2359da;font-size:18px">Millnote</strong>
  <h1 style="margin:6px 0 20px;font-size:22px;line-height:1.4">${heading}</h1>
  <table cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;table-layout:fixed;text-align:left">
    ${rows.map(([label, value, isCode]) => `<tr>
      <th scope="row" style="width:76px;padding:9px 0;border-top:1px solid #dee5ef;color:#566984">${label}</th>
      <td style="padding:9px 0;border-top:1px solid #dee5ef;word-break:break-word">${isCode
        ? `<code style="font:bold 16px Consolas,monospace">${escapeHtml(value)}</code>` : escapeHtml(value)}</td>
    </tr>`).join('')}
  </table>
  <p style="margin:16px 0 20px;word-break:keep-all">${instructions}</p>
  <a href="${escapeHtml(adminUrl)}" style="display:inline-block;background:#2359da;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:bold">${action}</a>
</div></body></html>`;
  return {subject, text, html};
}
