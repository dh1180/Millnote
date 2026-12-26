/* Local drawing text reader. Use explicit labels for assigned values.
 * Unlabelled dimensions are suggestions only. No scale inference from pixels.
 */
(function (root) {
  'use strict';

  const grades = [
    ['SUS304', /(?:S[UVT]S|SS|AISI|스테인리스(?:강)?|스텐(?:레스)?) *-? *3[0O]4/],
    ['SUS316', /(?:S[UVT]S|SS|AISI|스테인리스(?:강)?|스텐(?:레스)?) *-? *3[1IL]6/],
    ['AL6061', /(?:AL(?:UMINI?UM)?|알루미늄|A|AA) *-? *6[O0]6[1IL](?:[ -]*T6(?:51)?)?/],
    ['AL7075', /(?:AL(?:UMINI?UM)?|알루미늄|A|AA) *-? *7[O0]75(?:[ -]*T6(?:51)?)?/],
    ['SM45C', /S *M *-? *45 *C/],
    ['S45C', /S *-? *45 *C/],
    ['SS275', /S *S *-? *275/],
    ['SS400', /SS *-? *4[0O][0O]/],
    ['POM', /POM(?:-[CH])?/],
    ['C3604', /C *-? *36[0O]4(?:BD|BE)?/]
  ];
  const fields = {
    length: ['전장|전체 *길이|길이|가로|LENGTH|LEN|L', 'LENGTH|L'],
    width: ['전체 *폭|너비|폭|세로|외경|OUTER *DIAMETER|OD|WIDTH|W', 'WIDTH|W'],
    height: ['두께|두께값|높이|HEIGHT|THICKNESS|THICK|THK|T|H', 'THK|THICK|T|H']
  };
  const features = {
    taps: '탭홀|탭|TAPS?|TAPPED +HOLES?',
    holes: '홀|구멍|HOLES?',
    slots: '장공|슬롯|SLOTS?',
    pockets: '포켓|POCKETS?'
  };
  const num = '(?:[0-9]{1,5}(?:\\.[0-9]{1,4})?|\\.[0-9]{1,4})';
  const left = '(?<![A-Z0-9._])';
  const end = '(?![0-9A-Z_.])';
  const times = ' *[X×✕*] *';
  const eq = ' *(?:[:=] *)?';
  const unit = '(?: *MM)?';

  function parse(raw) {
    const found = {}, candidates = new Set();
    const add = (key, value) => {
      if (!found[key]) found[key] = new Set();
      found[key].add(value);
    };
    const propose = v => {
      const n = Number(v);
      if (n > 0 && n <= 10000) candidates.add(n);
    };
    const dim = (key, v) => {
      propose(v);
      if (+v > 0 && +v <= 10000) add(key, +v);
    };
    const finish = () => {
      const result = {candidates: [...candidates].slice(0, 12)};
      for (const [k, set] of Object.entries(found)) {
        if (set.size === 1) result[k] = set.values().next().value;
      }
      return result;
    };
    let t = String(raw || '').slice(0, 100000).normalize('NFKC').toUpperCase()
      .replace(/[∅⌀ΦФ]/g, 'Ø').replace(/[−–—]/g, '-')
      .replace(/\+ *\/? *-/g, '±').replace(/[\t \u00A0]+/g, ' ')
      .replace(/([0-9]) +\. *([0-9])/g, '$1.$2')
      .replace(/([0-9]),([0-9]{1,2})(?![0-9,])/g, '$1.$2')
      .replace(/\b(THK|LEN|MATL|QTY|TOL)\. +/g, '$1 ')
      .replace(/Ø +/g, 'Ø')
      .replace(/\bS ([UT]) S\b/g, 'S$1S');

    // Consume matched tokens so that grades, feature counts, Ra and tolerances
    // cannot also be interpreted as size dimensions.
    function take(pattern, use, replacement = ' # ') {
      t = t.replace(new RegExp(pattern, 'g'), (...groups) => {
        if (use) use(...groups);
        return replacement;
      });
    }
    // A substitute may be listed under a different standard or on the next
    // line. Remove its grade, even when OCR missed the main material entirely.
    const alternate = '(?:대 *체|대 *용|대 *안|ALTERNATE|ALTERNATIVE|ALT\\.?\\b|SUBSTITUTE|SUBSTITUTION)';
    const gradeToken = '(?:' + grades.map(([, p]) => p.source).join('|') + '|304|316|6061|7075)';
    const altPrefix = alternate + '[^)\\n;]{0,64}?(?:\\r?\\n[^)\\n;]{0,40}?)?';
    take(altPrefix + gradeToken + end + '(?: *[/,] *' + gradeToken + end + ')*');
    take(left + gradeToken + end + ' *(?:으?로 *)?\\(? *' + alternate +
      '(?: *가능| *허용|(?: *재료| *재질|재)? *(?=[)\\r\\n,;]|$))');
    for (const [id, pattern] of grades) {
      take(left + pattern.source + end, () => add('material', id));
    }
    take('(?:재질|소재|MATERIAL|MATL)' + eq + '(304|316|6061|7075)(?:-T6)?' + end,
      (_, grade) => add('material', (grade.length === 3 ? 'SUS' : 'AL') + grade));
    // Do not convert mixed units, fractional inch drawings or inch roughness.
    if (/인치|센티미터|\b(?:INCH(?:ES)?|CM)\b|\d *(?:IN(?:CH(?:ES)?)?\b|CM\b|["″]|′′)|(?:UNITS?|단위) *[:=]? *IN\b/.test(t)) {
      return finish();
    }

    take(left + '(?:SUS|STS|AL|AISI|SS|SM) *-? *\\d+[A-Z0-9-]*');
    take(left + '(?:ISO|KS|JIS|DIN|ASTM|ANSI|ASME)[ A-Z.-]{0,14}\\d+(?:[-.][A-Z0-9]+)*');
    take(left + '(?:QTY|QUANTITY|SCALE|DWG|REV|수량|축척|도번|도면번호)' + eq + '[A-Z0-9:./-]+');
    take('\\b(?:19|20)\\d\\d[-./]\\d{1,2}[-./]\\d{1,2}\\b|\\d+ *: *\\d+');
    take('(?:±|(?:공차|TOLERANCE|TOL)' + eq + ') *(' + num + ')' + unit + '(?![0-9A-WY-Z_.])',
      (_, v) => { if (+v > 0 && +v <= 2) add('tolerance', +v); }, ' ');
    take(left + 'R *A' + eq + '(?:≤|<=)? *(' + num + ')(?: *[ΜU]M)?' + end,
      (_, v) => { if (+v > 0 && +v <= 50) add('ra', +v); });

    // Thread nominal, pitch, tolerance class and depth are not part sizes.
    // Consume them before dimension triplets, including spaced OCR like M 12.
    const thread = 'M *' + num + '(?:' + times + 'P? *' + num + 'P?)?(?: *- *[3-9][GH])?(?:' + times + num + ')?' + unit;
    take(left + '([1-9]\\d{0,2}) *[X×✕*-] *' + thread + end, (_, n) => add('taps', +n));
    take(left + '(?<![X×✕*] )([1-9]\\d{0,2}) +' + thread + ' *(?:TAPS?|탭)' + end, (_,n) => add('taps', +n));
    take(left + thread + end);
    const val = '(' + num + ')' + unit;
    const triplet = '(?<![0-9A-Z.Ø±×*])' + val + ' *L?' + times + val + ' *W?' + times + val + '(?: *T| *THK)?' + end;
    take(triplet, (_, l, w, h) => {
      if (+l && +w && +h) { dim('length', l); dim('width', w); dim('height', h); }
    });
    take(left + val + ' *L +' + val + ' *W +' + val + ' *T' + end,
      (_, l,w,h) => { dim('length', l); dim('width', w); dim('height', h); });
    // A naked Ø callout may be a through hole, counterbore or outside diameter.
    // Assign a hole count only when a count marker is present.
    take(left + '([1-9]\\d{0,2}) *[X×✕*-] *Ø *(' + num + ')(?: *[X×] *' + num + ')?' + unit + end,
      (_, n, d) => { add('holes', +n); propose(d); });

    // Diameter explicitly paired with overall length, e.g. Ø12 × 120L.
    const roundBar = (_, d, l) => { dim('width', d); dim('length', l); };
    take('Ø' + val + times + val + ' *L' + end, roundBar);
    take('Ø' + val + '(?:' + times + '| +)(?:L|LENGTH|전장)' + eq + val + end, roundBar);
    for (const [key, [label]] of Object.entries(fields)) {
      take(left + '(?:' + label + ')' + eq + '(?:Ø *)?' + val + end, (_, v) => dim(key, v));
    }
    for (const [key, [, suffix]] of Object.entries(fields)) {
      take(left + val + ' *(?:' + suffix + ')' + end, (_, v) => dim(key, v));
    }
    // Bare number lists like '홀 1 장공 2' are ambiguous; neither number
    // should be taken as a prefix count for the next feature.
    const featureName = '(?:' + Object.values(features).join('|') + ')';
    take(left + '(?<!\\d )' + featureName + ' +\\d{1,3}(?: +' + featureName + ' +\\d{1,3})+' + end);
    for (const [field, label] of Object.entries(features)) {
      const count = '([0-9]{1,3})';
      take(left + '(?:' + label + ') *(?:수량|개수|COUNT|QTY)?' + eq + count + ' *(?:개|EA|PCS?)' + end,
        (_, n) => add(field, +n));
      take(left + '(?:' + label + ') *(?:수량|개수|COUNT|QTY)? *[:=] *' + count + end,
        (_, n) => add(field, +n));
      take('(?<![A-Z0-9.Ø±])' + count + ' *(?:개|EA|PCS?|[X×-])? *(?:' + label + ')' + end,
        (_, n) => add(field, +n));
    }
    take(left + '([1-6]) *면 *가공|(?:가공 *면 *수|FACES)' + eq + '([1-6])' + end,
      (_, n, m) => add('faces', +(n || m)));
    if (/양면 *가공|DOUBLE[ -]SIDED/.test(t)) add('faces', 2);
    if (/단면 *가공|SINGLE[ -]SIDED/.test(t)) add('faces', 1);
    if (/곡면 *(?:정삭|가공)|3D *정삭|CURVED SURFACE/.test(t) && !/곡면 *없|가공 *없|NO CURVED/.test(t)) add('curved', true);
    if (/(?:전용 *지그|소프트 *죠|SOFT *JAWS?|CUSTOM *JIG) *(?:필요|제작|사용|REQUIRED)/.test(t) && !/불필요|필요 *없|미사용|사용 *안/.test(t)) add('jig', true);
    // Do not infer an intersection or boss simply from tapped or drilled holes.
    const boss = /단차 *(?:형|가공|원형|및|[·/])? *보스|보스 *형? *단차|\bSTEP(?:PED)?[ -]+BOSS(?:ES)?\b/;
    const cross = /교차 *(?:형|관통|내부|유압)? *(?:유로|유로홀|오일 *홀|수로)|(?:유로|오일 *홀|수로) *(?:간|의|가)? *교차|\b(?:CROSS(?:ED|[ -]DRILLED)?|INTERSECTING)[ -]+(?:FLUID |HYDRAULIC |OIL |WATER |COOLANT )?(?:PASSAGES?|GALLER(?:Y|IES)|CHANNELS?)\b|\bCROSS[ -]DRILLED (?:OIL|WATER|COOLANT) HOLES?\b/;
    for (const phrase of t.split(/[\n,;|]/)) {
      if (/없|불필요|제외|금지|아님|미가공|\b(?:NO|NOT|WITHOUT|NONE)\b/.test(phrase)) continue;
      if (boss.test(phrase)) add('boss', true);
      if (cross.test(phrase)) add('cross', true);
    }

    take('Ø *' + val + end, (_, d) => propose(d));
    take(left + '(' + num + ') *MM' + end, (_, d) => propose(d));
    take(left + num + ' *(?:개|EA|PCS?)' + end);
    // Prefer decimal callouts to isolated integers. No automatic assignment
    // based on the largest number or the ordering of OCR lines.
    take(left + '(\\d{1,4}\\.\\d{1,3})' + end, (_, d) => propose(d));
    take('(?<![A-Z0-9._가-힣])(\\d{1,4})(?![A-Z0-9._가-힣])', (_, d) => {
      if (![275, 304, 316, 400, 630, 2768, 6061, 7075, 3604].includes(+d)) propose(d);
    });
    return finish();
  }

  // A file name can describe stock instead of the finished part. Never send
  // this hint through the OCR auto-fill path or overwrite a different value.
  function roundHint(filename, fields={}) {
    const stem=String(filename||'').normalize('NFKC').trim().toUpperCase()
      .replace(/\s*·\s*\d+쪽$/, '').replace(/\.(PDF|PNG|JPE?G|WEBP|BMP|DWG)$/, '');
    const m=/^(?:D|[Ø∅⌀ΦФ])\s*(\d{1,5}(?:\.\d{1,4})?)\s*[X×✕*]\s*(\d{1,5}(?:\.\d{1,4})?)\s*L$/.exec(stem);
    if(!m)return null;
    const dims={length:Number(m[2]),width:Number(m[1]),height:Number(m[1])};
    for(const [key,n] of Object.entries(dims)){
      if(n<0.001||n>10000)return null;
      if(fields[key]!=null && fields[key]!=='' && Number(fields[key])!==n)return null;
    }
    return dims;
  }

  root.Extract = Object.freeze({parse,roundHint});
})(globalThis);
