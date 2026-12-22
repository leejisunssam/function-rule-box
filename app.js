/* =====================================================================
   🧮 함수 규칙 박스 — app.js
   • 함수 규칙을 한글/공학 계산기 기호로 입력하면 x를 넣어 결과를 계산
   • 결과가 1개면 함수 O, 2개 이상 / 0개 / 무수히 많으면 함수 X
   • eval / new Function 없이 직접 만든 안전한 파서 사용
   ===================================================================== */
(function () {
  'use strict';

  /* ============================================================
     1. 숫자 도우미
     ============================================================ */
  function cleanNum(v) {
    if (typeof v !== 'number' || !isFinite(v)) return v;
    if (Object.is(v, -0)) return 0;
    if (Math.abs(v) < 1e-12) return 0;
    const r = Math.round(v);
    if (r !== 0 && Math.abs(v - r) / Math.abs(r) < 1e-12) return r;
    if (Math.abs(v) < 1e15) {
      const p = Number(v.toPrecision(12));
      if (isFinite(p)) return Object.is(p, -0) ? 0 : p;
    }
    return v;
  }

  function fmt(v) {
    v = cleanNum(v);
    if (v === 0) return '0';
    if (Number.isInteger(v)) return String(v);
    return String(v);
  }

  function MathError(msg) { this.message = msg; this.name = 'MathError'; }
  MathError.prototype = Object.create(Error.prototype);
  MathError.prototype.constructor = MathError;
  function fail(msg) { throw new MathError(msg); }
  function isMathError(e) { return !!(e && e.name === 'MathError'); }

  function finiteOrFail(v, msg) {
    if (typeof v !== 'number' || isNaN(v)) fail(msg || '이 값은 실수로 계산할 수 없어요');
    if (!isFinite(v)) fail('수가 너무 커서 계산할 수 없어요');
    return v;
  }

  /* 실수 → 분수 (연분수 근사, 분모 maxDen 이하) */
  function fracOf(x, maxDen) {
    maxDen = maxDen || 10000;
    if (!isFinite(x)) return null;
    const sign = x < 0 ? -1 : 1;
    const ax = Math.abs(x);
    if (Number.isInteger(ax)) return [sign * ax, 1];
    let h1 = 1, h0 = 0, k1 = 0, k0 = 1, b = ax;
    for (let i = 0; i < 40; i++) {
      const a = Math.floor(b);
      const h2 = a * h1 + h0, k2 = a * k1 + k0;
      if (k2 > maxDen) break;
      h0 = h1; h1 = h2; k0 = k1; k1 = k2;
      if (Math.abs(ax - h1 / k1) < 1e-10 * Math.max(1, ax)) return [sign * h1, k1];
      const f = b - a;
      if (f < 1e-12) break;
      b = 1 / f;
    }
    if (k1 > 0 && Math.abs(ax - h1 / k1) < 1e-9 * Math.max(1, ax)) return [sign * h1, k1];
    return null;
  }

  /* ============================================================
     2. 입력 정리 (v5: 중학교 과정 — 사칙연산·거듭제곱·절댓값·약수/배수·역수·반올림·부호)
     ============================================================ */
  function normalizeRule(raw) {
    let t = String(raw == null ? '' : raw);
    t = t.replace(/[\uFF01-\uFF5E]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0); });
    t = t.replace(/[−–—﹣－]/g, '-');
    t = t.replace(/[×✕✖·⋅∙]/g, '*');
    t = t.replace(/÷/g, '/');
    t = t.replace(/²/g, '^2').replace(/³/g, '^3');
    t = t.replace(/\s*±\s*/g, '±');
    t = t.replace(/플러스\s*마이너스/g, '±');
    return t.trim();
  }

  function squash(t) { return t.replace(/\s+/g, ''); }

  /* 한글 함수 이름 → 라틴 이름 (표현식 모드용) */
  const WORD_FUNC_RE = /절\s*댓\s*값|절대\s*값|팩토리얼|계승|반올림|올림|내림|버림|부호\s*바꾸기|부호|역수/g;
  const WORD_FUNC_MAP = {
    '절댓값': 'abs', '절대값': 'abs', '팩토리얼': 'fact', '계승': 'fact',
    '반올림': 'round', '올림': 'ceil', '내림': 'floor', '버림': 'trunc',
    '부호바꾸기': 'neg', '부호': 'sign', '역수': 'recip'
  };
  function collapseWordFuncs(t) {
    return t.replace(WORD_FUNC_RE, function (m) {
      return WORD_FUNC_MAP[m.replace(/\s+/g, '')] || m;
    });
  }

  /* ============================================================
     3. 표현식 토크나이저 (공학 계산기 수식 + 간단한 한글 연산자)
     ============================================================ */
  const LATIN_FUNCS = {
    abs: 'abs', sign: 'sign', round: 'round', ceil: 'ceil', floor: 'floor', trunc: 'trunc',
    fact: 'fact', factorial: 'fact', recip: 'recip', neg: 'neg'
  };

  const HANGUL_TOKENS = [
    ['세제곱', 'CUBE'], ['거듭제곱', '^'], ['제곱', 'SQUARE'],
    ['곱하기', '*'], ['곱하고', '*'], ['곱하면', '*'], ['곱해', '*'], ['곱한', '*'],
    ['나누기', '/'], ['나누고', '/'], ['나누면', '/'], ['나눠', '/'], ['나눈', '/'],
    ['더하기', '+'], ['더하고', '+'], ['더하면', '+'], ['더해', '+'], ['더한', '+'],
    ['빼기', '-'], ['빼고', '-'], ['빼면', '-'], ['뺀', '-'],
    ['나머지', '%'], ['몫', '//'],
    ['해서', ''], ['하고', ''], ['하여', ''], ['하기', ''], ['하면', ''], ['한뒤', ''], ['뒤', ''], ['후', ''], ['다음', ''], ['그리고', ''], ['면', ''],
    ['에서', ''], ['으로', ''], ['을', ''], ['를', ''], ['은', ''], ['는', ''], ['이', ''], ['가', ''], ['의', ''], ['로', ''], ['에', ''], ['과', ''], ['와', ''], ['도', ''], ['만', '']
  ];
  HANGUL_TOKENS.sort(function (a, b) { return b[0].length - a[0].length; });

  function segmentHangul(run) {
    const res = []; let p = 0;
    while (p < run.length) {
      let found = null;
      for (let k = 0; k < HANGUL_TOKENS.length; k++) {
        if (run.startsWith(HANGUL_TOKENS[k][0], p)) { found = HANGUL_TOKENS[k]; break; }
      }
      if (!found) return null;
      p += found[0].length;
      const op = found[1];
      if (!op) continue;
      if (op === 'SQUARE') res.push({ type: 'op', op: 'SQUARE' });
      else if (op === 'CUBE') res.push({ type: 'op', op: 'CUBE' });
      else res.push({ type: 'op', op: op });
    }
    return res;
  }

  function tokenizeExpr(s) {
    let i = 0; const out = []; const len = s.length;
    while (i < len) {
      const ch = s[i];
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === ',') { i++; continue; }
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(s[i + 1] || ''))) {
        const m = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(s.slice(i));
        out.push({ type: 'num', v: parseFloat(m[0]) });
        i += m[0].length; continue;
      }
      if (/[a-zA-Z]/.test(ch)) {
        const m = /^[a-zA-Z][a-zA-Z0-9]*/.exec(s.slice(i));
        const w = m[0].toLowerCase(); i += m[0].length;
        if (w === 'x') { out.push({ type: 'x' }); continue; }
        if (LATIN_FUNCS[w]) { out.push({ type: 'func', name: LATIN_FUNCS[w] }); continue; }
        throw new Error('unknown word ' + w);
      }
      if (ch === '*') {
        if (s[i + 1] === '*') { out.push({ type: 'op', op: '^' }); i += 2; } else { out.push({ type: 'op', op: '*' }); i++; }
        continue;
      }
      if (ch === '/') {
        if (s[i + 1] === '/') { out.push({ type: 'op', op: '//' }); i += 2; } else { out.push({ type: 'op', op: '/' }); i++; }
        continue;
      }
      if (ch === '+' || ch === '-' || ch === '^' || ch === '%' || ch === '!') { out.push({ type: 'op', op: ch }); i++; continue; }
      if (ch === '(' || ch === ')' || ch === '|') { out.push({ type: 'punct', value: ch }); i++; continue; }
      if (/[가-힣]/.test(ch)) {
        const m = /^[가-힣]+/.exec(s.slice(i));
        const run = m[0];
        const toks = segmentHangul(run);
        if (!toks) throw new Error('unknown hangul ' + run);
        for (let k = 0; k < toks.length; k++) out.push(toks[k]);
        i += run.length; continue;
      }
      throw new Error('unknown char ' + ch);
    }
    return out;
  }

  /* ============================================================
     4. 표현식 파서 (재귀 하강)
     ============================================================ */
  function parseTokens(tokens) {
    let pos = 0;
    const peek = function () { return tokens[pos]; };
    const next = function () { return tokens[pos++]; };
    function atOp() {
      const t = peek();
      if (!t || t.type !== 'op') return false;
      for (let k = 0; k < arguments.length; k++) if (t.op === arguments[k]) return true;
      return false;
    }
    function primaryStarts(t) {
      if (!t) return false;
      if (t.type === 'num' || t.type === 'x' || t.type === 'const' || t.type === 'func') return true;
      if (t.type === 'punct' && (t.value === '(' || t.value === '|')) return true;
      return false;
    }
    function implicitMulStarts(t) {
      if (!t) return false;
      if (t.type === 'num' || t.type === 'x' || t.type === 'const' || t.type === 'func') return true;
      if (t.type === 'punct' && t.value === '(') return true;
      return false;
    }
    function bin(op, a, b) { return { type: 'bin', op: op, a: a, b: b }; }

    function parseExpr() {
      let left = parseTerm();
      while (atOp('+', '-')) {
        const op = next().op;
        left = bin(op, left, parseTerm());
      }
      return left;
    }
    function parseTerm() {
      let left = parseUnary();
      for (;;) {
        if (atOp('*', '/', '%', '//')) {
          const op = next().op;
          left = bin(op, left, parseUnary());
        } else if (implicitMulStarts(peek())) {
          left = bin('*', left, parsePower());
        } else break;
      }
      return left;
    }
    function parseUnary() {
      if (atOp('-')) { next(); return { type: 'neg', a: parseUnary() }; }
      if (atOp('+')) { next(); return parseUnary(); }
      return parsePower();
    }
    function parsePower() {
      let base = parsePostfix();
      if (atOp('^')) {
        next();
        const exp = parseUnary();
        base = bin('^', base, exp);
      }
      return base;
    }
    function parsePostfix() {
      let node = parsePrimary();
      for (;;) {
        if (atOp('!')) { next(); node = { type: 'fn', name: 'fact', a: node }; }
        else if (atOp('SQUARE')) {
          next();
          if (node.type === 'num') throw new Error('동음이의어: N제곱하기는 체인 모드로');
          node = bin('^', node, { type: 'num', v: 2 });
        }
        else if (atOp('CUBE')) {
          next();
          if (node.type === 'num') throw new Error('동음이의어: N제곱하기는 체인 모드로');
          node = bin('^', node, { type: 'num', v: 3 });
        }
        else break;
      }
      return node;
    }
    function parsePrimary() {
      const t = peek();
      if (!t) throw new Error('unexpected end');
      if (t.type === 'num') { next(); return { type: 'num', v: t.v }; }
      if (t.type === 'x') { next(); return { type: 'x' }; }
      if (t.type === 'const') { next(); return { type: 'const', name: t.name }; }
      if (t.type === 'punct' && t.value === '(') {
        next();
        const e = parseExpr();
        const c = peek();
        if (!c || c.type !== 'punct' || c.value !== ')') throw new Error('missing )');
        next();
        return e;
      }
      if (t.type === 'punct' && t.value === '|') {
        next();
        const e = parseExpr();
        const c = peek();
        if (!c || c.type !== 'punct' || c.value !== '|') throw new Error('missing |');
        next();
        return { type: 'fn', name: 'abs', a: e };
      }
      if (t.type === 'func') {
        next();
        const f = peek();
        if (f && f.type === 'punct' && f.value === '(') {
          next();
          const arg = parseExpr();
          const c = peek();
          if (!c || c.type !== 'punct' || c.value !== ')') throw new Error('missing )');
          next();
          return { type: 'fn', name: t.name, a: arg };
        }
        if (f && (primaryStarts(f) || (f.type === 'op' && (f.op === '-' || f.op === '+')))) {
          return { type: 'fn', name: t.name, a: parseUnary() };
        }
        return { type: 'fn', name: t.name, a: { type: 'x' } };
      }
      throw new Error('unexpected token');
    }

    const ast = parseExpr();
    if (pos !== tokens.length) throw new Error('trailing tokens');
    return ast;
  }

  function tryParseExpression(ruleText) {
    try {
      const t = collapseWordFuncs(normalizeRule(ruleText));
      const tokens = tokenizeExpr(t);
      if (!tokens.length) return null;
      return parseTokens(tokens);
    } catch (e) { return null; }
  }

  /* ============================================================
     5. 문장형 규칙 체인 파서 (예: "두 배 해서 1 더하기", "3 곱하고 5 빼기")
     ============================================================ */
  const KO_NUM = { '두': 2, '세': 3, '네': 4, '다섯': 5, '여섯': 6, '일곱': 7, '여덟': 8, '아홉': 9, '열': 10 };

  const CHAIN_FUNCS = [
    ['절댓값씌우기', 'abs'], ['절댓값', 'abs'], ['절대값', 'abs'], ['팩토리얼', 'fact'], ['계승', 'fact'],
    ['반올림', 'round'], ['올림', 'ceil'], ['내림', 'floor'], ['버림', 'trunc'],
    ['부호바꾸기', 'neg'], ['부호', 'sign'], ['역수', 'recip']
  ];
  CHAIN_FUNCS.sort(function (a, b) { return b[0].length - a[0].length; });

  function matchChainFunc(rest) {
    for (let k = 0; k < CHAIN_FUNCS.length; k++) {
      if (rest.startsWith(CHAIN_FUNCS[k][0])) return { name: CHAIN_FUNCS[k][1], len: CHAIN_FUNCS[k][0].length };
    }
    return null;
  }

  function numOperand(s) {
    const parts = s.split('/');
    if (parts.length === 2) return parseFloat(parts[0]) / parseFloat(parts[1]);
    return parseFloat(s);
  }
  function bin(op, a, b) { return { type: 'bin', op: op, a: a, b: b }; }
  function mulNum(ast, n) {
    if (ast.type === 'num') return { type: 'num', v: ast.v * n };
    return { type: 'bin', op: '*', a: { type: 'num', v: n }, b: ast };
  }

  const CONNECTORS = ['구하기', '구해줘', '해보기', '그리고', '다음에', '시키고', '해서', '하고', '하여', '하기', '하면', '한뒤', '구해', '다음', '시켜', '에서', '으로', '을', '를', '은', '는', '의', '과', '와', '뒤', '후', '면', '해', '로', '에', '이', '가'];
  CONNECTORS.sort(function (a, b) { return b.length - a.length; });
  const RE_CONNECTOR = new RegExp('^(?:' + CONNECTORS.join('|') + ')');
  const RE_N_DIV_MOD = /^(\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?)(?:으로|로)?나눈(나머지|몫)/;
  const RE_OPERAND_OP = /^(\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?)(?:을|를|이|가|은|는|과|와|으로|로)?(더하기|더해|더하면|더하고|더한|빼기|빼고|빼면|빼|곱하기|곱하고|곱해|곱하면|곱한|나누기|나누고|나누면|나눠|나눈|나머지|몫)/;
  const RE_KO_MUL = /^(두|세|네|다섯|여섯|일곱|여덟|아홉|열)배(?:하기|하면|해서|하고|해|한)?/;
  const RE_DIGIT_MUL = /^(\d+(?:\.\d+)?)배(?:하기|하면|해서|하고|해|한)?/;
  const RE_HALF = /^절반(?:으로)?(?:나누기|나누고|나누면|나눠|하기|해서|해)?/;
  const RE_HALF2 = /^반으로(?:나누기|나누고|나누면|나눠|하기|해서|해)?/;
  const RE_POW_N = /^(\d+)제곱(?:하기|하면|해서|하고|해|한)?/;
  const RE_POW_3 = /^세제곱(?:하기|하면|해서|하고|해|한)?/;
  const RE_POW_2 = /^제곱(?:하기|하면|해서|하고|해|한)?/;
  const RE_CONST_NUM = /^(\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?)/;

  function parseChain(compact) {
    let pos = 0; const n = compact.length; let cur = null; let guard = 0;
    const start = function () { return cur || { type: 'x' }; };
    while (pos < n) {
      if (++guard > 300) return null;
      const rest = compact.slice(pos);
      let m;
      if ((m = RE_CONNECTOR.exec(rest))) { pos += m[0].length; continue; }
      if (rest[0] === 'x' && cur === null) { cur = { type: 'x' }; pos++; continue; }
      if ((m = RE_N_DIV_MOD.exec(rest))) {
        const val = numOperand(m[1]);
        cur = bin(m[2] === '나머지' ? '%' : '//', start(), { type: 'num', v: val });
        pos += m[0].length; continue;
      }
      if ((m = RE_OPERAND_OP.exec(rest))) {
        const val = numOperand(m[1]); const w = m[2];
        if (w.charAt(0) === '더') cur = bin('+', start(), { type: 'num', v: val });
        else if (w.charAt(0) === '빼') cur = bin('-', start(), { type: 'num', v: val });
        else if (w.charAt(0) === '곱') cur = mulNum(start(), val);
        else if (w.charAt(0) === '나' && w !== '나머지') cur = bin('/', start(), { type: 'num', v: val });
        else if (w === '나머지') cur = bin('%', start(), { type: 'num', v: val });
        else if (w === '몫') cur = bin('//', start(), { type: 'num', v: val });
        pos += m[0].length; continue;
      }
      if ((m = RE_KO_MUL.exec(rest))) { cur = mulNum(start(), KO_NUM[m[1]]); pos += m[0].length; continue; }
      if ((m = RE_DIGIT_MUL.exec(rest))) { cur = mulNum(start(), parseFloat(m[1])); pos += m[0].length; continue; }
      if ((m = RE_HALF.exec(rest))) { cur = bin('/', start(), { type: 'num', v: 2 }); pos += m[0].length; continue; }
      if ((m = RE_HALF2.exec(rest))) { cur = bin('/', start(), { type: 'num', v: 2 }); pos += m[0].length; continue; }
      const fnHit = matchChainFunc(rest);
      if (fnHit) { cur = { type: 'fn', name: fnHit.name, a: start() }; pos += fnHit.len; continue; }
      if ((m = RE_POW_3.exec(rest))) { cur = bin('^', start(), { type: 'num', v: 3 }); pos += m[0].length; continue; }
      if ((m = RE_POW_2.exec(rest))) { cur = bin('^', start(), { type: 'num', v: 2 }); pos += m[0].length; continue; }
      if ((m = RE_POW_N.exec(rest))) { cur = bin('^', start(), { type: 'num', v: parseInt(m[1], 10) }); pos += m[0].length; continue; }
      if ((m = RE_CONST_NUM.exec(rest))) {
        if (cur === null) { cur = { type: 'num', v: numOperand(m[1]) }; pos += m[0].length; continue; }
        return null;
      }
      return null;
    }
    return cur;
  }

  function tryParseChain(compact) {
    try { return parseChain(compact); } catch (e) { return null; }
  }

  /* ============================================================
     6. 식 → 읽기 좋은 수식 문자열
     ============================================================ */
  function astToText(n, prec) {
    prec = prec || 0;
    if (!n) return '?';
    switch (n.type) {
      case 'num': return fmt(n.v);
      case 'x': return 'x';
      case 'const': return n.name === 'pi' ? 'π' : 'e';
      case 'neg': {
        const inner = astToText(n.a, 30);
        const s = '-' + inner;
        return prec > 30 ? '(' + s + ')' : s;
      }
      case 'fn': {
        const a = n.a;
        const simpleArg = a.type === 'x' || a.type === 'num' || a.type === 'const';
        const wrap = simpleArg ? astToText(a) : '(' + astToText(a) + ')';
        switch (n.name) {
          case 'abs': return '|' + astToText(a) + '|';
          case 'fact': return wrap + '!';
          case 'recip': return '1/' + wrap;
          case 'neg': return '-' + wrap;
          default: return n.name + '(' + astToText(a) + ')';
        }
      }
      case 'bin': {
        const p = ({ '+': 10, '-': 10, '*': 20, '/': 20, '%': 20, '//': 20, '^': 40 })[n.op] || 10;
        let s;
        if (n.op === '*') {
          if (n.a.type === 'num' && n.b.type === 'x') s = fmt(n.a.v) + 'x';
          else s = astToText(n.a, p) + ' × ' + astToText(n.b, p + 1);
        } else if (n.op === '/') {
          s = astToText(n.a, p) + ' ÷ ' + astToText(n.b, p + 1);
        } else if (n.op === '^') {
          const sup = n.b.type === 'num' ? ({ 2: '²', 3: '³', 4: '⁴', 5: '⁵' }[n.b.v] || null) : null;
          if (sup) s = astToText(n.a, 40) + sup;
          else s = astToText(n.a, 40) + '^' + astToText(n.b, 40);
        } else if (n.op === '%') s = astToText(n.a, p) + ' 나머지 ' + astToText(n.b, p + 1);
        else if (n.op === '//') s = astToText(n.a, p) + ' 몫 ' + astToText(n.b, p + 1);
        else s = astToText(n.a, p) + ' ' + n.op + ' ' + astToText(n.b, p + (n.op === '-' ? 1 : 0));
        return prec > p ? '(' + s + ')' : s;
      }
    }
    return '?';
  }

  function astTextOf(text) {
    const t = normalizeRule(text);
    const ast = tryParseExpression(t) || tryParseChain(squash(t));
    return ast ? astToText(ast) : squash(t);
  }

  function wrapInner(text) {
    const t = astTextOf(text);
    if (/^[a-zA-Z0-9.]+$/.test(t)) return t;
    if (/^\|/.test(t)) return t;
    return '(' + t + ')';
  }

  /* ============================================================
     7. 계산기 (평가기) — 중학교 과정만 (사칙연산·거듭제곱·절댓값·반올림·부호·역수·팩토리얼)
     ============================================================ */
  function powCalc(a, b) {
    if (a === 0 && b < 0) fail('0으로 나눌 수 없어요 (0의 음수 제곱은 정의되지 않아요)');
    if (a < 0 && !Number.isInteger(b)) fail('음수의 거듭제곱은 실수로 정의되지 않아요');
    return finiteOrFail(Math.pow(a, b));
  }

  function applyFn(name, v) {
    switch (name) {
      case 'abs': return { num: Math.abs(v), exact: null };
      case 'neg': return { num: -v, exact: null };
      case 'sign': return { num: cleanNum(Math.sign(v)), exact: null };
      case 'round': return { num: cleanNum(Math.sign(v) * Math.round(Math.abs(v))), exact: null };
      case 'ceil': return { num: cleanNum(Math.ceil(v)), exact: null };
      case 'floor': return { num: cleanNum(Math.floor(v)), exact: null };
      case 'trunc': return { num: cleanNum(Math.trunc(v)), exact: null };
      case 'fact': {
        if (!Number.isInteger(v) || v < 0) fail('팩토리얼은 0 이상의 정수에서만 계산할 수 있어요 (기호 !)');
        if (v > 170) fail('수가 너무 커서 계산할 수 없어요');
        let r = 1;
        for (let i = 2; i <= v; i++) r *= i;
        return { num: r, exact: null };
      }
      case 'recip':
        if (v === 0) fail('0으로 나눌 수 없어 출력값이 없어요 (0의 역수는 없어요)');
        return { num: 1 / v, exact: null };
    }
    fail('알 수 없는 함수예요: ' + name);
  }

  function evalAst(node, x) {
    switch (node.type) {
      case 'num': return { num: node.v, exact: null };
      case 'x': return { num: x, exact: null };
      case 'neg': {
        const a = evalAst(node.a, x);
        return { num: -a.num, exact: a.exact ? (a.exact.charAt(0) === '-' ? a.exact.slice(1) : '-' + a.exact) : null };
      }
      case 'bin': {
        const A = evalAst(node.a, x);
        const B = evalAst(node.b, x);
        const a = A.num, b = B.num;
        const op = node.op;
        if (op === '+') return { num: finiteOrFail(a + b), exact: null };
        if (op === '-') return { num: finiteOrFail(a - b), exact: null };
        if (op === '*') return { num: finiteOrFail(a * b), exact: null };
        if (op === '/') {
          if (b === 0) fail('0으로 나눌 수 없어 출력값이 없어요');
          return { num: a / b, exact: null };
        }
        if (op === '%') {
          if (b === 0) fail('0으로 나눌 수 없어 출력값이 없어요');
          let r = a % b;
          if (r !== 0 && Math.abs(r) < 1e-12) r = 0;
          return { num: r, exact: null };
        }
        if (op === '//') {
          if (b === 0) fail('0으로 나눌 수 없어 출력값이 없어요');
          return { num: Math.floor(a / b + 1e-12), exact: null };
        }
        if (op === '^') return { num: powCalc(a, b), exact: null };
        fail('알 수 없는 연산이에요');
      }
      case 'fn': {
        const v = evalAst(node.a, x).num;
        return applyFn(node.name, v);
      }
    }
    fail('알 수 없는 수식이에요');
  }

  /* ============================================================
     8. 출력값 정리 · 함수 판정
     ============================================================ */
  function toOutput(v) {
    const num = cleanNum(v.num);
    const exact = v.exact || null;
    let note = v.note || null;
    if (!note && !exact && !Number.isInteger(num)) {
      const fr = fracOf(num, 20);
      if (fr && fr[1] > 1 && fr[1] <= 20 && Math.abs(fr[0]) <= 100) note = '= ' + fr[0] + '/' + fr[1];
    }
    return { num: num, exact: exact, note: note };
  }

  function plusMinusOutputs(v) {
    const num = cleanNum(v.num);
    if (num === 0) return [toOutput({ num: 0, exact: null })];
    const signed = function (val) { return (val > 0 ? '+' : '-') + fmt(Math.abs(val)); };
    return [
      { num: num, exact: signed(num), note: null },
      { num: cleanNum(-num), exact: signed(cleanNum(-num)), note: null }
    ];
  }

  /* ============================================================
     8-0. 제한된 범위 판정 도우미 (v5.2)
     함수가 아닌 규칙이 '특정 입력값에서만' 출력값이 1개로 나오는 경우
     (±x는 x=0, 약수 구하기는 x=1, 배수 구하기는 x=0 …)
     그 입력값의 범위를 구해 { set, where } 로 돌려준다.
     ============================================================ */
  function astPoly(node) {
    if (!node) return null;
    switch (node.type) {
      case 'num': return [node.v];
      case 'x': return [0, 1];
      case 'neg': { const p = astPoly(node.a); return p ? p.map(function (v) { return cleanNum(-v); }) : null; }
      case 'fn': return null;
      case 'bin': {
        const A = astPoly(node.a), B = astPoly(node.b);
        if (!A || !B) return null;
        if (node.op === '+' || node.op === '-') {
          const n = Math.max(A.length, B.length), out = [];
          for (let i = 0; i < n; i++) out.push(cleanNum((A[i] || 0) + (node.op === '-' ? -1 : 1) * (B[i] || 0)));
          return out;
        }
        if (node.op === '*') {
          const out = new Array(A.length + B.length - 1).fill(0);
          for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j++) out[i + j] += A[i] * B[j];
          if (out.length > 9) return null;
          return out.map(cleanNum);
        }
        if (node.op === '/') {
          if (B.length === 1) {
            if (B[0] === 0) return null;
            return A.map(function (v) { return cleanNum(v / B[0]); });
          }
          return null;
        }
        if (node.op === '^') {
          if (B.length !== 1) return null;
          const e = B[0];
          if (!Number.isInteger(e) || e < 0 || e > 6) return null;
          if (e === 0) return [1];
          let res = [1];
          for (let k = 0; k < e; k++) {
            const out = new Array(res.length + A.length - 1).fill(0);
            for (let i = 0; i < res.length; i++) for (let j = 0; j < A.length; j++) out[i + j] += res[i] * A[j];
            res = out;
          }
          if (res.length > 9) return null;
          return res.map(cleanNum);
        }
        return null;
      }
    }
    return null;
  }

  function polyRootsOf(p) {
    if (!p) return null;
    const c = p.slice();
    while (c.length > 1 && Math.abs(c[c.length - 1]) < 1e-12) c.pop();
    if (c.length === 1) return Math.abs(c[0]) < 1e-12 ? { identically: true, roots: [] } : { roots: [] };
    if (c.length === 2) {
      if (Math.abs(c[1]) < 1e-12) return null;
      return { roots: [cleanNum(-c[0] / c[1])] };
    }
    if (c.length === 3) {
      const a = c[2], b = c[1], d0 = c[0];
      const D = b * b - 4 * a * d0;
      if (D < -1e-12) return { roots: [] };
      if (Math.abs(D) <= 1e-12) return { roots: [cleanNum(-b / (2 * a))] };
      const s = Math.sqrt(D);
      const r1 = cleanNum((-b - s) / (2 * a));
      const r2 = cleanNum((-b + s) / (2 * a));
      const roots = r1 === r2 ? [r1] : [r1, r2].sort(function (u, v) { return u - v; });
      return { roots: roots };
    }
    return null;
  }

  /* E(x) = 0 이 되는 x의 범위.  다항식(1·2차)이면 근을 정확히 구하고, 아니면 {x | E = 0} 로 적는다. */
  function astZeroScope(ast, fallbackText) {
    if (ast && ast.type === 'fn' && ast.name === 'abs') return astZeroScope(ast.a, fallbackText);
    const poly = astPoly(ast);
    const sol = polyRootsOf(poly);
    if (sol && sol.identically) return { always: true };
    if (sol && sol.roots && sol.roots.length) {
      const roots = sol.roots;
      return {
        set: roots.length === 1 ? '{' + fmt(roots[0]) + '}' : '{' + roots.map(fmt).join(', ') + '}',
        where: roots.length === 1 ? 'x = ' + fmt(roots[0]) + '일 때' : roots.map(function (r) { return 'x = ' + fmt(r); }).join(' 또는 ') + '일 때',
        roots: roots
      };
    }
    const txt = fallbackText || '?'; 
    return { set: '{x | ' + txt + ' = 0}', where: txt + ' = 0일 때', roots: null, fallback: true };
  }

  function finalize(outputs, infinite, interpreted, customReason, restricted) {
    const isFunction = !infinite && outputs.length === 1;
    let reason;
    if (isFunction && restricted) reason = restricted.detail || '';
    else if (isFunction) reason = '하나의 입력값 x에 출력값이 딱 1개 나와요.';
    else if (infinite) reason = infinite.reason;
    else if (outputs.length === 0) reason = customReason || '출력값이 없어요';
    else if (customReason) reason = customReason;
    else {
      const labels = outputs.map(function (o) { return o.exact || fmt(o.num); });
      let shown = labels.slice(0, 8).join(', ');
      if (labels.length > 8) shown += ', …';
      reason = '하나의 입력값에 출력값이 ' + outputs.length + '개(' + shown + ') 나와요';
    }
    const res = {
      ok: true,
      outputs: outputs,
      infinite: infinite || null,
      isFunction: isFunction,
      status: isFunction ? 'O' : 'X',
      reason: reason,
      interpreted: interpreted || '—'
    };
    if (isFunction && restricted) {
      res.restricted = {
        set: restricted.set,
        where: restricted.where,
        sentence: '제한된 범위인 ' + restricted.set + '에서만 함수가 됩니다',
        detail: restricted.detail || ''
      };
    }
    return res;
  }

  /* 입력 불가 경고 — 규칙에 넣을 수 없는 숫자(정의역 밖·계산 불가)를 넣었을 때
     함수 O/X를 판정하지 않고 빨간 「삐빅 숫자를 넣을 수 없습니다!」 경고로 알려 준다. */
  function warnResult(interpreted, reason) {
    return {
      ok: true, warn: true, outputs: [], infinite: null, isFunction: false,
      status: 'W', reason: reason || '계산할 수 없는 숫자예요', interpreted: interpreted || '—'
    };
  }

  function warnReasonFromMessage(msg) {
    const s = String(msg || '');
    if (/0으로 나눌 수 없/.test(s)) return '0으로는 나눌 수 없어요';
    if (/약수/.test(s)) return '약수 구하기에는 양의 정수(1, 2, 3…)만 넣을 수 있어요';
    if (/팩토리얼/.test(s)) return '팩토리얼은 0 이상의 정수만 넣을 수 있어요';
    if (/절댓값/.test(s)) return '절댓값 풀기에는 0 이상의 수만 넣을 수 있어요';
    if (/수가 너무 커서/.test(s)) return '수가 너무 커서 계산할 수 없어요';
    return '계산할 수 없는 숫자예요';
  }

  /* ============================================================
     8-1. 문자 x를 넣었을 때 — 규칙을 x에 대한 식(기호식)으로 보여 준다
     ============================================================ */
  function symOut(expr, note) { return { expr: expr, note: note || null }; }

  function symFinalize(outputs, interpreted) {
    const isFunction = outputs.length === 1;
    let reason;
    if (isFunction) reason = '하나의 입력값 x에 출력값이 딱 1개 나와요.';
    else {
      const labels = outputs.map(function (o) { return o.expr; });
      const shown = labels.slice(0, 8).join(', ');
      reason = '하나의 입력값에 출력값이 ' + outputs.length + '개(' + shown + ') 나와요';
    }
    return {
      ok: true, symbolic: true, outputs: outputs, infinite: null, isFunction: isFunction,
      status: isFunction ? 'O' : 'X', reason: reason, interpreted: interpreted || '—'
    };
  }

  function astNeedsXNotZero(n) {
    if (!n) return false;
    if (n.type === 'fn') return n.name === 'recip' || astNeedsXNotZero(n.a);
    if (n.type === 'neg') return astNeedsXNotZero(n.a);
    if (n.type === 'bin') {
      if ((n.op === '/' || n.op === '%' || n.op === '//') && astHasX(n.b)) return true;
      if (n.op === '^' && astHasX(n.a) && n.b.type === 'num' && n.b.v < 0) return true;
      return astNeedsXNotZero(n.a) || astNeedsXNotZero(n.b);
    }
    return false;
  }

  function astHasFact(n) {
    if (!n) return false;
    if (n.type === 'fn') return n.name === 'fact' || astHasFact(n.a);
    if (n.type === 'neg') return astHasFact(n.a);
    if (n.type === 'bin') return astHasFact(n.a) || astHasFact(n.b);
    return false;
  }

  function astSymbolicNote(n) {
    const notes = [];
    if (astNeedsXNotZero(n)) notes.push('x ≠ 0일 때');
    if (astHasFact(n)) notes.push('x는 0 이상의 정수일 때');
    return notes.length ? notes.join(' · ') : null;
  }

  /* x가 들어간 식에서 상수 부분만 계산해 보아, 계산 불가(0으로 나누기 등)를 미리 잡는다 */
  function symbolicCheck(n) {
    if (!n) return;
    if (n.type === 'neg') { symbolicCheck(n.a); return; }
    if (n.type === 'fn') {
      symbolicCheck(n.a);
      if (!astHasX(n)) evalAst(n, 0);
      return;
    }
    if (n.type === 'bin') {
      symbolicCheck(n.a); symbolicCheck(n.b);
      if ((n.op === '/' || n.op === '%' || n.op === '//') && !astHasX(n.b)) {
        const v = cleanNum(evalAst(n.b, 0).num);
        if (v === 0) fail('0으로 나눌 수 없어요');
      } else if (n.op === '^' && !astHasX(n)) {
        evalAst(n, 0);
      }
    }
  }

  function evalSimple(text, x) {
    const t = normalizeRule(text);
    const ast = tryParseExpression(t) || tryParseChain(squash(t));
    if (!ast) fail('수식을 이해하지 못했어요');
    return evalAst(ast, x);
  }

  /* ============================================================
     9. 함수가 아닐 수 있는 대표 규칙들 (특별 규칙)
     ============================================================ */
  function isPrime(n) {
    if (n < 2) return false;
    if (n % 2 === 0) return n === 2;
    for (let i = 3; i * i <= n; i += 2) if (n % i === 0) return false;
    return true;
  }

  function matchSpecial(rule, c, x) {
    let m;

    /* (1) ± : ±E, E±F  (예: ±x, x±3, 플러스마이너스) */
    if (c.indexOf('±') !== -1 && /^±/.test(c)) {
      const inner = c.slice(1) || 'x';
      let v;
      try { v = evalSimple(inner, x); }
      catch (e) { if (isMathError(e)) return warnResult('±' + wrapInner(inner), warnReasonFromMessage(e.message)); return null; }
      const interp = '±' + wrapInner(inner);
      const outs = plusMinusOutputs(v);
      if (outs.length === 1) {
        /* ±E가 1개가 되는 때는 E = 0일 때뿐 — 제한된 범위 안내 */
        const innerAst = tryParseExpression(inner) || tryParseChain(squash(inner));
        const scope = innerAst ? astZeroScope(innerAst, astTextOf(inner)) : null;
        if (scope && !scope.always) {
          const detail = scope.set === '{0}'
            ? '다른 수를 넣으면 +와 - 두 개가 나오지만, 0을 넣으면 0 하나만 나와요.'
            : '다른 수를 넣으면 +와 - 두 개가 나오지만, ' + scope.where + '는 0 하나만 나와요.';
          return finalize(outs, null, interp, null, { set: scope.set, where: scope.where, detail: detail });
        }
      }
      return finalize(outs, null, interp);
    }
    if (c.indexOf('±') !== -1 && (m = /^(.+?)±(.+)$/.exec(c))) {
      let a, b;
      try { a = evalSimple(m[1], x); b = evalSimple(m[2], x); }
      catch (e) { if (isMathError(e)) return warnResult(astTextOf(m[1]) + ' ± ' + astTextOf(m[2]), warnReasonFromMessage(e.message)); return null; }
      const p = toOutput({ num: a.num + b.num, exact: null });
      const q = toOutput({ num: a.num - b.num, exact: null });
      const interp = astTextOf(m[1]) + ' ± ' + astTextOf(m[2]);
      if (cleanNum(p.num) === cleanNum(q.num)) {
        /* 두 값이 같아진 때는 뒤쪽 식 F = 0일 때뿐 — 제한된 범위 안내 */
        const fAst = tryParseExpression(m[2]) || tryParseChain(squash(m[2]));
        const scope = fAst ? astZeroScope(fAst, astTextOf(m[2])) : null;
        if (scope && !scope.always) {
          const A = astTextOf(m[1]), B0 = astTextOf(m[2]);
          const B = /^[+-]?[a-zA-Z0-9.²³]+$/.test(B0) ? B0 : '(' + B0 + ')';
          const detail = '다른 수를 넣으면 (' + A + ' + ' + B + ')와 (' + A + ' - ' + B + ') 두 개가 나오지만, ' +
            scope.where + '는 두 값이 같아 ' + fmt(p.num) + ' 하나만 나와요.';
          return finalize([p], null, interp, null, { set: scope.set, where: scope.where, detail: detail });
        }
        return finalize([p], null, interp);
      }
      return finalize([p, q], null, interp);
    }

    /* (2) 절댓값 풀기 : 절댓값이 x인 수 */
    if (/^(?:절댓값풀기|절댓값을풀어|절댓값이x인수|절댓값이x가되는수|절댓값이x인수모두)$/.test(c)) {
      if (x < 0) return warnResult('±x', '절댓값 풀기에는 0 이상의 수만 넣을 수 있어요');
      if (x === 0) {
        return finalize([toOutput({ num: 0, exact: null })], null, '±x', null, {
          set: '{0}', where: 'x = 0일 때',
          detail: '다른 양수를 넣으면 값이 2개 나오지만, 0을 넣으면 0 하나만 나옵니다.'
        });
      }
      return finalize(plusMinusOutputs({ num: x, exact: null }), null, '±x');
    }
    if ((m = /^절댓값이(.+?)(?:인수|가되는수)$/.exec(c))) {
      let v;
      try { v = evalSimple(m[1], x).num; }
      catch (e) { if (isMathError(e)) return warnResult('±x', warnReasonFromMessage(e.message)); return null; }
      if (v < 0) return warnResult('±x', '절댓값 풀기에는 0 이상의 수만 넣을 수 있어요');
      if (v === 0) {
        /* 절댓값이 0이 되는 수는 0 하나뿐 — 식 E = 0 이 되는 범위를 안내 */
        const innerAst = tryParseExpression(m[1]) || tryParseChain(squash(m[1]));
        const scope = innerAst ? astZeroScope(innerAst, astTextOf(m[1])) : null;
        if (scope && !scope.always) {
          const detail = scope.set === '{0}'
            ? '다른 양수를 넣으면 값이 2개 나오지만, 0을 넣으면 0 하나만 나옵니다.'
            : '다른 값을 넣으면 값이 2개 나오지만, ' + scope.where + '는 0 하나만 나옵니다.';
          return finalize([toOutput({ num: 0, exact: null })], null, '±x', null, { set: scope.set, where: scope.where, detail: detail });
        }
        return finalize([toOutput({ num: 0, exact: null })], null, '±x');
      }
      return finalize(plusMinusOutputs({ num: v, exact: null }), null, '±x');
    }

    /* (3) 약수 */
    if (/^(?:약수|약수구하기|약수모두구하기|약수다구하기|약수를구해|약수를구하기|x의약수|x의약수구하기)$/.test(c)) {
      if (!Number.isInteger(x) || x <= 0) return warnResult('x의 약수', '약수 구하기에는 양의 정수(1, 2, 3…)만 넣을 수 있어요');
      if (x > 1e7) return warnResult('x의 약수', '수가 너무 커서 약수를 모두 구할 수 없어요');
      const ds = [];
      for (let i = 1; i * i <= x; i++) {
        if (x % i === 0) { ds.push(i); if (i !== x / i) ds.push(x / i); }
      }
      ds.sort(function (a, b) { return a - b; });
      const outs = ds.map(function (d) { return toOutput({ num: d, exact: null }); });
      let custom = null;
      if (ds.length > 1) {
        const shown = ds.slice(0, 8).join(', ') + (ds.length > 8 ? ', …' : '');
        custom = '하나의 입력값에 출력값이 ' + ds.length + '개(약수 ' + ds.length + '개: ' + shown + ') 나와요';
      }
      if (x === 1) {
        /* 1의 약수만 1 하나뿐 — 제한된 범위 {1} */
        return finalize(outs, null, 'x의 약수', null, {
          set: '{1}', where: 'x = 1일 때',
          detail: '2 이상의 자연수는 약수가 2개 이상이지만, 1의 약수는 1 하나뿐입니다.'
        });
      }
      return finalize(outs, null, 'x의 약수', custom);
    }

    /* (4) 배수 — v5.1: 0·소수·음수·분수 모두 허용
       · x = 0 → 0 하나뿐이라 제한된 범위 {0}에서만 함수 O
       · x ≠ 0 → 1배~5배 5개 + "..." 로 보여 주고 무수히 많아 함수 X */
    if (/^(?:배수|배수구하기|배수를구해|배수를구하기|x의배수|x의배수구하기)$/.test(c)) {
      const interp = 'x의 배수 (x, 2x, 3x, …)';
      if (cleanNum(x) === 0) {
        return finalize([toOutput({ num: 0, exact: null })], null, interp, null, {
          set: '{0}', where: 'x = 0일 때',
          detail: '0이 아닌 수는 배수가 무수히 많지만, 0의 배수는 0 하나뿐입니다.'
        });
      }
      const pv = [1, 2, 3, 4, 5].map(function (k) { return fmt(cleanNum(x * k)); });
      return finalize([], {
        preview: pv.join(', ') + ', ...',
        note: '(계속 값이 나와 모두 나타낼 수 없어 생략함)',
        reason: '출력값이 무수히 많아 1개로 정해지지 않아요.'
      }, interp);
    }

    /* (5) ~보다 작은 자연수/소수/짝수/홀수 */
    if ((m = /^(x|\d+(?:\.\d+)?)보다작은(자연수|소수|짝수|홀수)$/.exec(c))) {
      const L = m[1] === 'x' ? x : parseFloat(m[1]);
      const kind = m[2];
      const arr = [];
      if (kind === '소수') {
        if (L > 2) {
          const lim = Math.min(Math.floor(L), 20000);
          const sieve = new Uint8Array(lim + 1).fill(1); sieve[0] = 0; sieve[1] = 0;
          for (let i = 2; i * i <= lim; i++) if (sieve[i]) for (let j = i * i; j <= lim; j += i) sieve[j] = 0;
          for (let i = 2; i < L && i <= lim; i++) if (sieve[i]) arr.push(i);
        }
      } else if (kind === '자연수') {
        for (let i = 1; i < L - 1e-12 && i <= 200; i++) arr.push(i);
      } else if (kind === '짝수') {
        for (let i = 2; i < L - 1e-12 && i <= 400; i += 2) arr.push(i);
      } else if (kind === '홀수') {
        for (let i = 1; i < L - 1e-12 && i <= 400; i += 2) arr.push(i);
      }
      const label = m[1] === 'x' ? 'x' : fmt(L);
      const interp = label + '보다 작은 ' + kind;
      if (!arr.length) return finalize([], null, interp, 'x보다 작은 ' + kind + '이(가) 없어요');
      const outs5 = arr.map(function (v) { return toOutput({ num: v, exact: null }); });
      if (arr.length === 1 && m[1] === 'x') {
        /* 딱 1개만 남는 제한된 범위 — 구간으로 안내 */
        const sweeps = {
          '자연수': { set: '1 < x ≤ 2', detail: 'x가 1 이하이면 자연수가 없고, 2보다 크면 2개 이상이지만, 1 < x ≤ 2일 때는 1 하나뿐입니다.' },
          '소수': { set: '2 < x ≤ 3', detail: 'x가 2 이하이면 소수가 없고, 3보다 크면 2개 이상이지만, 2 < x ≤ 3일 때는 2 하나뿐입니다.' },
          '짝수': { set: '2 < x ≤ 4', detail: 'x가 2 이하이면 짝수가 없고, 4보다 크면 2개 이상이지만, 2 < x ≤ 4일 때는 2 하나뿐입니다.' },
          '홀수': { set: '1 < x ≤ 3', detail: 'x가 1 이하이면 홀수가 없고, 3보다 크면 2개 이상이지만, 1 < x ≤ 3일 때는 1 하나뿐입니다.' }
        };
        const sw = sweeps[kind];
        if (sw) return finalize(outs5, null, interp, null, { set: sw.set, where: sw.set + '일 때', detail: sw.detail });
      }
      return finalize(outs5, null, interp);
    }

    /* (6) ~보다 큰 자연수/수/정수/소수 → 무수히 많음 */
    if ((m = /^(x|\d+(?:\.\d+)?)보다큰(자연수|수|정수|소수)$/.exec(c))) {
      const L = m[1] === 'x' ? x : parseFloat(m[1]);
      const kind = m[2];
      let pv = [];
      if (kind === '소수') {
        let n = Math.floor(L) + 1; if (n < 2) n = 2;
        let guard = 0;
        while (pv.length < 4 && guard++ < 5000) { if (isPrime(n)) pv.push(fmt(n)); n++; }
      } else if (kind === '자연수') {
        const st = Math.max(1, Math.floor(L + 1e-12) + 1);
        pv = [0, 1, 2, 3].map(function (k) { return fmt(st + k); });
      } else if (kind === '정수') {
        const st = Math.floor(L + 1e-12) + 1;
        pv = [0, 1, 2, 3].map(function (k) { return fmt(st + k); });
      } else {
        pv = [0, 1, 2, 3].map(function (k) { return fmt(cleanNum(L + 1 + k)); });
      }
      const label = m[1] === 'x' ? 'x' : fmt(L);
      return finalize([], {
        preview: pv.join(', ') + ', …',
        reason: '하나의 입력값에 출력값이 무수히 많이 나와요 (' + pv.slice(0, 3).join(', ') + ', …)'
      }, label + '보다 큰 ' + kind);
    }

    /* (7) 나누기 (1/x) */
    if (/^(?:나누기|x로나누기)$/.test(c)) {
      if (x === 0) return warnResult('1/x', '0으로는 나눌 수 없어요');
      return finalize([toOutput({ num: 1 / cleanNum(x), exact: null })], null, '1/x');
    }

    return null;
  }

  /* 문자 x를 입력값으로 넣었을 때의 특별 규칙 (복수 출력·경고·1/x) */
  function matchSpecialSymbolic(c, rule) {
    let m;
    /* (1) ± : ±x, x±3, 플러스마이너스 → 두 개의 식 (함수 X) */
    if (c.indexOf('±') !== -1 && /^±/.test(c)) {
      const inner = c.slice(1) || 'x';
      const t = wrapInner(inner);
      return symFinalize([symOut('+' + t), symOut('-' + t)], '±' + t);
    }
    if (c.indexOf('±') !== -1 && (m = /^(.+?)±(.+)$/.exec(c))) {
      const A = astTextOf(m[1]), B = astTextOf(m[2]);
      return symFinalize([symOut(A + ' + ' + B), symOut(A + ' - ' + B)], A + ' ± ' + B);
    }
    /* (2) 절댓값 풀기 → +x, -x (함수 X) */
    if (/^(?:절댓값풀기|절댓값을풀어|절댓값이x인수|절댓값이x가되는수|절댓값이x인수모두)$/.test(c)) {
      return symFinalize([symOut('+x'), symOut('-x')], '±x');
    }
    /* (3) 정수가 꼭 필요한 규칙 — 문자 x로는 구할 수 없다 (삐빅 경고) */
    if (/^(?:약수|약수구하기|약수모두구하기|약수다구하기|약수를구해|약수를구하기|x의약수|x의약수구하기)$/.test(c)) {
      return warnResult('x의 약수', '약수 구하기에는 양의 정수(숫자)만 넣을 수 있어요');
    }
    /* 배수 구하기 + 문자 x → x, 2x, 3x, 4x, 5x, ... (무수히 많아 함수 X) */
    if (/^(?:배수|배수구하기|배수를구해|배수를구하기|x의배수|x의배수구하기)$/.test(c)) {
      return {
        ok: true, symbolic: true,
        outputs: [symOut('x'), symOut('2x'), symOut('3x'), symOut('4x'), symOut('5x')],
        infinite: {
          preview: 'x, 2x, 3x, 4x, 5x, ...',
          note: '(계속 값이 나와 모두 나타낼 수 없어 생략함)',
          reason: '출력값이 무수히 많아 1개로 정해지지 않아요.'
        },
        isFunction: false, status: 'X',
        reason: '출력값이 무수히 많아 1개로 정해지지 않아요.',
        interpreted: 'x의 배수 (x, 2x, 3x, …)'
      };
    }
    if (/^(?:x|\d+(?:\.\d+)?)보다(?:작은|큰)(?:자연수|소수|짝수|홀수|수|정수)$/.test(c)) {
      return warnResult(rule || c, '이 규칙에는 숫자를 넣어 주세요');
    }
    /* (4) 나누기 (1/x) → 1/x (x ≠ 0일 때) */
    if (/^(?:나누기|x로나누기|1\/x)$/.test(c)) {
      return symFinalize([symOut('1/x', 'x ≠ 0일 때')], '1/x');
    }
    return null;
  }

  /* ============================================================
     10. 최종 계산 함수
     ============================================================ */
  const UNSUPPORTED_MSG = '삼각함수·로그·루트는 이 활동에서 다루지 않아요. 아래 「한글 수식 설명서」의 예시처럼 써 주세요.';
  const UNSUPPORTED_KO_RE = /사인|코사인|탄젠트|시컨트|코시컨트|코탄젠트|아크|로그|루트|제곱근|라디안|파이|자연\s*상수|[√∛]/;
  const UNSUPPORTED_LATIN_RE = /(?:^|[^a-zA-Z])(sin|cos|tan|asin|acos|atan|csc|sec|cot|log|log2|log10|ln|exp|sqrt|cbrt|root4|pi)(?![a-zA-Z])/i;

  function isUnsupportedRule(rule) {
    const t = String(rule || '').replace(/\s+/g, ' ');
    return UNSUPPORTED_KO_RE.test(t) || UNSUPPORTED_LATIN_RE.test(t);
  }

  function compute(ruleRaw, x) {
    const rule = normalizeRule(ruleRaw);
    const c = squash(rule);
    if (!c) return { parseError: '함수 규칙을 입력해 주세요.' };
    if (isUnsupportedRule(rule)) return { unsupported: true, parseError: UNSUPPORTED_MSG };

    const sp = matchSpecial(rule, c, x);
    if (sp) return sp;

    const ast1 = tryParseExpression(rule);
    if (ast1) {
      const interp = astToText(ast1);
      try {
        const v = evalAst(ast1, x);
        return finalize([toOutput(v)], null, interp);
      } catch (e) {
        if (isMathError(e)) return warnResult(interp, warnReasonFromMessage(e.message));
        throw e;
      }
    }

    const ast2 = tryParseChain(c);
    if (ast2) {
      const interp = astToText(ast2);
      try {
        const v = evalAst(ast2, x);
        return finalize([toOutput(v)], null, interp);
      } catch (e) {
        if (isMathError(e)) return warnResult(interp, warnReasonFromMessage(e.message));
        throw e;
      }
    }

    return { parseError: '규칙을 이해하지 못했어요. 아래 「한글 수식 설명서」의 예시처럼 써 주세요.' };
  }

  /* 문자 x를 입력값으로 넣었을 때 — 규칙을 x에 대한 식(기호식)으로 보여 준다 */
  function computeSymbolic(ruleRaw) {
    const rule = normalizeRule(ruleRaw);
    const c = squash(rule);
    if (!c) return { parseError: '함수 규칙을 입력해 주세요.' };
    if (isUnsupportedRule(rule)) return { unsupported: true, parseError: UNSUPPORTED_MSG };

    const sp = matchSpecialSymbolic(c, rule);
    if (sp) return sp;

    const ast1 = tryParseExpression(rule);
    if (ast1) {
      const interp = astToText(ast1);
      try {
        symbolicCheck(ast1);
        return symFinalize([symOut(interp, astSymbolicNote(ast1))], interp);
      } catch (e) {
        if (isMathError(e)) return warnResult(interp, warnReasonFromMessage(e.message));
        throw e;
      }
    }

    const ast2 = tryParseChain(c);
    if (ast2) {
      const interp = astToText(ast2);
      try {
        symbolicCheck(ast2);
        return symFinalize([symOut(interp, astSymbolicNote(ast2))], interp);
      } catch (e) {
        if (isMathError(e)) return warnResult(interp, warnReasonFromMessage(e.message));
        throw e;
      }
    }

    return { parseError: '규칙을 이해하지 못했어요. 아래 「한글 수식 설명서」의 예시처럼 써 주세요.' };
  }

  /* 입력값 x 해석: 숫자, 분수 1/2, 소수, 음수, 또는 문자 x(대문자 X) */
  function isMathErrorObj(e) { return isMathError(e); }

  function astHasX(n) {
    if (!n) return false;
    if (n.type === 'x') return true;
    if (n.type === 'neg') return astHasX(n.a);
    if (n.type === 'fn') return astHasX(n.a);
    if (n.type === 'bin') return astHasX(n.a) || astHasX(n.b);
    return false;
  }

  function parseInputValue(text) {
    const raw = String(text == null ? '' : text).trim();
    if (!raw) return { ok: false, msg: '입력값 x를 넣어 주세요.' };
    try {
      let t = raw.replace(/[\uFF01-\uFF5E]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0); });
      t = t.replace(/[−–—﹣－]/g, '-').replace(/[×✕✖·⋅∙]/g, '*').replace(/÷/g, '/').replace(/²/g, '^2').replace(/³/g, '^3');
      /* 문자 x(대문자 X 포함) → 규칙을 x에 대한 식으로 보여 준다 */
      if (/^[xX]$/.test(t.trim())) return { ok: true, symbolic: true, value: null, text: 'x' };
      const tokens = tokenizeExpr(t);
      if (!tokens.length) return { ok: false, msg: '입력값을 숫자로 이해하지 못했어요.' };
      const ast = parseTokens(tokens);
      if (astHasX(ast)) return { ok: false, msg: '입력값에는 숫자나 문자 x 하나만 넣어 주세요.' };
      const v = evalAst(ast, 0);
      const num = cleanNum(v.num);
      if (typeof num !== 'number' || !isFinite(num)) return { ok: false, msg: '입력값을 숫자로 계산할 수 없어요.' };
      return { ok: true, value: num, text: raw };
    } catch (e) {
      return { ok: false, msg: '입력값을 숫자로 이해하지 못했어요. 예: 3, -2.5, 1/2, x' };
    }
  }

  /* ============================================================
     11. UI
     ============================================================ */
  const STORE_KEY = 'function-rule-box:history:v1';
  const SHOW_RULE_KEY = 'frb_show_rule';
  const MAX_HISTORY = 6;
  const els = {};
  let history = [];
  let isEditing = false;
  /* 규칙 보이기 토글 (기본값 ON='1') — 함수 박스와 최근 기록에 함께 적용 */
  let showRule = true;
  /* 상단 판정 배지 공개 상태 — 기본은 false('함수가 맞을까?' + 확인 버튼, O/X·이유는 DOM에도 두지 않는다) */
  let revealed = false;
  let lastCalcSig = '';
  let toastTimer = null;

  function loadShowRule() {
    try {
      const v = window.localStorage.getItem(SHOW_RULE_KEY);
      showRule = v === null ? true : v === '1';
    } catch (e) { showRule = true; }
  }
  function saveShowRule() {
    try { window.localStorage.setItem(SHOW_RULE_KEY, showRule ? '1' : '0'); } catch (e) { /* ignore */ }
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  function outputMain(o) { return o.exact || fmt(o.num); }
  function hasRadical(o) { return !!(o.exact && /[√∛]/.test(o.exact)); }

  function summaryOf(res) {
    if (!res || res.parseError) return '—';
    if (res.warn) return '입력 불가';
    if (res.infinite) return res.infinite.preview;
    if (res.symbolic) {
      const symLabels = res.outputs.map(function (o) { return o.expr; });
      if (symLabels.length <= 3) return symLabels.join(', ');
      return symLabels.slice(0, 3).join(', ') + ' … (' + symLabels.length + '개)';
    }
    if (!res.outputs.length) return '출력값 없음';
    const labels = res.outputs.map(outputMain);
    if (labels.length <= 3) return labels.join(', ');
    return labels.slice(0, 3).join(', ') + ' … (' + labels.length + '개)';
  }

  /* 닫힘 상태 표시
     - 규칙 보이기 ON: 적용된 규칙 이름(크게) + 해석 수식 배지 + "눌러서 규칙 바꾸기"
     - 규칙 보이기 OFF / 규칙 없음 / 해석 오류: 큰 ? + 안내 (규칙 이름·수식은 DOM에서 비운다) */
  function updateClosedState(res) {
    if (!els.fnClosed) return;
    const raw = (els.ruleInput.value || '').trim();
    let r = res;
    if (!r && raw) r = compute(raw, 0);
    const canShow = showRule && !!raw && !(r && r.parseError);

    els.fnBox.dataset.ruleVisible = showRule ? 'true' : 'false';
    els.fnClosed.dataset.mode = canShow ? 'rule' : 'hidden';

    if (canShow) {
      els.fnRuleName.textContent = raw;
      els.fnFormulaBadge.textContent = r.interpreted || '—';
      els.fnHiddenView.hidden = true;
      els.fnVisibleView.hidden = false;
      els.fnClosed.setAttribute('aria-label', '적용된 규칙 ' + raw + ' — 눌러서 규칙 바꾸기');
      return;
    }

    /* 규칙 숨김(수수께끼 모드): 이름·수식은 DOM에 남기지 않는다 */
    els.fnRuleName.textContent = '';
    els.fnFormulaBadge.textContent = '';
    els.fnVisibleView.hidden = true;
    els.fnHiddenView.hidden = false;

    const hint = els.fnClosedHint;
    const pill = els.fnClosedPill;
    if (!raw) {
      hint.textContent = '눌러서 규칙 입력';
      pill.textContent = '규칙 없음';
      pill.dataset.state = 'empty';
      els.fnClosed.setAttribute('aria-label', '함수 규칙 입력');
    } else if (r && r.parseError) {
      hint.textContent = '눌러서 규칙 고치기';
      pill.textContent = '규칙 확인 필요';
      pill.dataset.state = 'error';
      els.fnClosed.setAttribute('aria-label', '규칙 확인 필요 — 눌러서 규칙 고치기');
    } else {
      hint.textContent = '규칙 숨겨짐 · 눌러서 바꾸기';
      pill.textContent = '규칙 설정됨';
      pill.dataset.state = 'set';
      els.fnClosed.setAttribute('aria-label', '규칙 숨겨짐 — 눌러서 규칙 바꾸기');
    }
  }

  /* 규칙 보이기 / 숨기기 토글 — 버튼·최근 기록·함수 박스 표시를 한 상태로 맞춘다 */
  function setShowRule(on) {
    showRule = !!on;
    saveShowRule();
    if (els.ruleVisToggle) {
      els.ruleVisToggle.setAttribute('aria-pressed', showRule ? 'true' : 'false');
      els.ruleVisToggle.setAttribute('aria-label', showRule ? '규칙 숨기기' : '규칙 보이기');
    }
    if (els.ruleVisLabel) els.ruleVisLabel.textContent = showRule ? '규칙 숨기기' : '규칙 보이기';
    if (els.toggleHistoryRules) {
      els.toggleHistoryRules.textContent = showRule ? '규칙 숨기기' : '규칙 보기';
      els.toggleHistoryRules.setAttribute('aria-pressed', showRule ? 'true' : 'false');
    }
    renderHistory();
    runCalc(false);
  }

  function renderBadge(res, xValue) {
    if (!res || res.parseError) {
      if (res && res.unsupported) showBadgeMessage('지원하지 않는 수식이에요', res.parseError);
      else showBadgeMessage('규칙 확인', res ? res.parseError : '');
      els.previewExpr.textContent = '—';
      updateClosedState(res);
      renderHistory();
      return;
    }
    if (res.warn) {
      /* 규칙에 넣을 수 없는 숫자 — 함수 O/X를 묻지도 답하지도 않고 빨간 삐빅 경고만 보여 준다 */
      showBadgeBeep(res.reason);
    } else if (!revealed) {
      showBadgeAsk();
    } else if (res.restricted) {
      /* 제한된 범위에서만 함수 O — 앰버·청록 배지 + "제한된 범위인 {…}에서만 함수가 됩니다" */
      showBadgeVerdict('OR', '함수 O (제한된 범위)', res.reason, res.restricted.sentence);
    } else {
      showBadgeVerdict(res.status, res.status === 'O' ? '함수 O' : '함수 X', res.reason);
    }
    els.previewExpr.textContent = res.interpreted || '—';
    updateClosedState(res);
    /* 최근 기록의 방금 계산 항목 ? 가림 여부를 공개 상태와 맞춘다 */
    renderHistory();
  }

  /* 기본(생각하기) 상태 — '함수가 맞을까?' 문구와 확인 버튼만. O/X·이유 텍스트는 비운다 */
  function showBadgeAsk() {
    els.funcBadge.dataset.status = 'ask';
    els.funcBadge.classList.remove('is-beep-shake');
    els.badgeAsk.hidden = false;
    els.badgeReveal.hidden = true;
    els.badgeBeep.hidden = true;
    els.badgeLabel.textContent = '';
    if (els.badgeRestricted) { els.badgeRestricted.textContent = ''; els.badgeRestricted.hidden = true; }
    els.badgeReason.textContent = '';
    els.badgeReason.hidden = true;
    els.badgeHideBtn.hidden = true;
  }

  /* 공개 상태 — 함수 O / 함수 X / 함수 O (제한된 범위) + 한 줄 이유 + 다시 가리기 버튼 */
  function showBadgeVerdict(status, label, reason, restrictedSentence) {
    els.funcBadge.dataset.status = status;
    els.funcBadge.classList.remove('is-beep-shake');
    els.badgeAsk.hidden = true;
    els.badgeReveal.hidden = false;
    els.badgeBeep.hidden = true;
    els.badgeLabel.textContent = label;
    if (els.badgeRestricted) {
      els.badgeRestricted.textContent = restrictedSentence || '';
      els.badgeRestricted.hidden = !restrictedSentence;
    }
    els.badgeReason.textContent = reason || '';
    els.badgeReason.hidden = !reason;
    els.badgeHideBtn.hidden = false;
  }

  /* 입력 불가 경고 — 선명한 빨간 배지 + 「삐빅 숫자를 넣을 수 없습니다!」 + 한 줄 이유 (확인·함수 O/X 없음) */
  function showBadgeBeep(reason) {
    const prevStatus = els.funcBadge.dataset.status;
    const prevReason = els.badgeBeepReason.textContent;
    els.funcBadge.dataset.status = 'beep';
    els.badgeAsk.hidden = true;
    els.badgeReveal.hidden = true;
    els.badgeBeep.hidden = false;
    els.badgeLabel.textContent = '';
    if (els.badgeRestricted) { els.badgeRestricted.textContent = ''; els.badgeRestricted.hidden = true; }
    els.badgeReason.textContent = '';
    els.badgeReason.hidden = true;
    els.badgeHideBtn.hidden = true;
    els.badgeBeepReason.textContent = reason || '계산할 수 없는 숫자예요';
    /* 경고가 새로 나타나거나 이유가 바뀔 때만 살짝 흔들어 준다 */
    if (prevStatus !== 'beep' || prevReason !== els.badgeBeepReason.textContent) {
      els.funcBadge.classList.remove('is-beep-shake');
      void els.funcBadge.offsetWidth;
      els.funcBadge.classList.add('is-beep-shake');
    }
  }

  /* 규칙 해석 오류 · 입력값 오류 안내 (판정할 수 없는 상태, 스포일러 없음) */
  function showBadgeMessage(label, msg) {
    els.funcBadge.dataset.status = '?';
    els.funcBadge.classList.remove('is-beep-shake');
    els.badgeAsk.hidden = true;
    els.badgeReveal.hidden = false;
    els.badgeBeep.hidden = true;
    els.badgeLabel.textContent = label;
    if (els.badgeRestricted) { els.badgeRestricted.textContent = ''; els.badgeRestricted.hidden = true; }
    els.badgeReason.textContent = msg || '';
    els.badgeReason.hidden = !msg;
    els.badgeHideBtn.hidden = true;
  }

  /* ---------- 함수 박스 열기 / 닫기 (규칙·수식은 편집할 때만 보임) ---------- */
  function openEditor() {
    if (isEditing) return;
    isEditing = true;
    els.fnBox.dataset.editing = 'true';
    els.fnClosed.hidden = true;
    els.fnEditor.hidden = false;
    els.fnClosed.setAttribute('aria-expanded', 'true');
    runCalc(false);
    els.ruleInput.focus();
    if (typeof els.ruleInput.select === 'function') els.ruleInput.select();
  }

  function closeEditor(opts) {
    if (!isEditing) return;
    isEditing = false;
    els.fnBox.dataset.editing = 'false';
    els.fnEditor.hidden = true;
    els.fnClosed.hidden = false;
    els.fnClosed.setAttribute('aria-expanded', 'false');
    if (opts && opts.focusClosed) {
      els.fnClosed.focus();
    } else if (document.activeElement && els.fnEditor.contains(document.activeElement)) {
      document.activeElement.blur();
    }
  }

  function commitAndClose(focusClosed) {
    runCalc(true, true);
    closeEditor({ focusClosed: !!focusClosed });
  }

  function showToast(msg) {
    const t = els.toast;
    if (!t) return;
    t.textContent = msg;
    t.classList.add('is-show');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { t.classList.remove('is-show'); }, 3200);
  }

  function renderOutput(res) {
    const area = els.outputArea;
    if (!res || res.parseError) {
      if (res && res.unsupported) {
        area.innerHTML = '<div class="out-none"><div class="out-none-main">지원하지 않는 수식이에요</div>' +
          '<div class="out-none-sub">' + esc(res.parseError) + '</div></div>';
        return;
      }
      area.innerHTML = '<div class="out-none"><div class="out-none-main">규칙을 이해하지 못했어요</div>' +
        '<div class="out-none-sub">아래 「한글 수식 설명서」의 예시를 참고해 주세요.</div></div>';
      return;
    }
    if (res.warn) {
      /* 입력 불가 — 출력 박스에도 「입력 불가」 + 짧은 이유 */
      area.innerHTML = '<div class="out-none out-beep"><div class="out-none-main">입력 불가</div>' +
        '<div class="out-none-sub">' + esc(res.reason) + '</div></div>';
      return;
    }
    if (res.symbolic) {
      renderSymbolicOutput(res);
      return;
    }
    if (res.infinite) {
      let infHtml = '<div class="out-infinite"><div class="out-seq">' + esc(res.infinite.preview) + '</div>';
      if (res.infinite.note) infHtml += '<div class="out-omit-note">' + esc(res.infinite.note) + '</div>';
      infHtml += '<div class="out-none-sub">무수히 많아요 — 출력값이 1개로 정해지지 않아요</div></div>';
      area.innerHTML = infHtml;
      return;
    }
    if (res.outputs.length === 0) {
      area.innerHTML = '<div class="out-none"><div class="out-none-main">출력값 없음</div>' +
        '<div class="out-none-sub">' + esc(res.reason) + '</div></div>';
      return;
    }
    if (res.outputs.length === 1) {
      const o = res.outputs[0];
      let html = '<div class="out-single"><div class="out-value">' + esc(outputMain(o)) + '</div>';
      if (hasRadical(o)) html += '<div class="out-approx">≈ ' + esc(fmt(o.num)) + '</div>';
      else if (o.note) html += '<div class="out-note">' + esc(o.note) + '</div>';
      html += '</div>';
      area.innerHTML = html;
      return;
    }
    const many = res.outputs.length > 6 ? ' out-many' : '';
    let html = '<div class="out-multi' + many + '">';
    for (let i = 0; i < res.outputs.length; i++) {
      const o = res.outputs[i];
      html += '<div class="out-card"><div class="out-value">' + esc(outputMain(o)) + '</div>';
      if (hasRadical(o)) html += '<div class="out-approx">≈ ' + esc(fmt(o.num)) + '</div>';
      else if (o.note) html += '<div class="out-note">' + esc(o.note) + '</div>';
      html += '</div>';
    }
    html += '</div>';
    if (res.outputs.length === 2) {
      const a = res.outputs[0], b = res.outputs[1];
      if (cleanNum(a.num + b.num) === 0 && (hasRadical(a) || hasRadical(b))) {
        html += '<div class="out-pair-approx">≈ ±' + esc(fmt(Math.abs(a.num))) + '</div>';
      }
    }
    area.innerHTML = html;
  }

  /* 문자 x를 넣었을 때 — 규칙을 x에 대한 식 카드로 보여 준다 */
  function renderSymbolicOutput(res) {
    const area = els.outputArea;
    const hint = '<div class="out-sym-hint">문자 x를 넣어 식으로 표시했어요</div>';
    if (res.infinite) {
      let infHtml = '<div class="out-infinite out-sym"><div class="out-seq">' + esc(res.infinite.preview) + '</div>';
      if (res.infinite.note) infHtml += '<div class="out-omit-note">' + esc(res.infinite.note) + '</div>';
      infHtml += '</div>' + hint;
      area.innerHTML = infHtml;
      return;
    }
    if (res.outputs.length === 1) {
      const o = res.outputs[0];
      let html = '<div class="out-single out-sym"><div class="out-value out-sym-value">' + esc(o.expr) + '</div>';
      if (o.note) html += '<div class="out-note">' + esc(o.note) + '</div>';
      html += hint + '</div>';
      area.innerHTML = html;
      return;
    }
    let html = '<div class="out-multi out-sym">';
    for (let i = 0; i < res.outputs.length; i++) {
      const o = res.outputs[i];
      html += '<div class="out-card"><div class="out-value">' + esc(o.expr) + '</div>';
      if (o.note) html += '<div class="out-note">' + esc(o.note) + '</div>';
      html += '</div>';
    }
    html += '</div>' + hint;
    area.innerHTML = html;
  }

  function runCalc(record, resetReveal) {
    const xParsed = parseInputValue(els.xInput.value);
    if (!xParsed.ok) {
      revealed = false;
      lastCalcSig = '';
      showBadgeMessage('입력값 확인', xParsed.msg);
      els.outputArea.innerHTML = '<div class="out-none"><div class="out-none-main">입력값을 확인해 주세요</div>' +
        '<div class="out-none-sub">' + esc(xParsed.msg) + '</div></div>';
      updateClosedState(null);
      renderHistory();
      return null;
    }
    const ruleText = els.ruleInput.value;
    /* 입력값·규칙이 바뀌면 판정을 다시 가린다 (규칙 보이기 토글 같은 표시 전환은 그대로 유지) */
    const sig = ruleText + '\u0000' + xParsed.text;
    if (resetReveal || sig !== lastCalcSig) revealed = false;
    lastCalcSig = sig;
    const res = xParsed.symbolic ? computeSymbolic(ruleText) : compute(ruleText, xParsed.value);
    renderBadge(res, xParsed.value);
    renderOutput(res);
    if (record && res && !res.parseError) {
      addHistory({
        rule: ruleText, xText: xParsed.text, x: xParsed.value, symbolic: !!xParsed.symbolic,
        status: res.status, summary: summaryOf(res),
        restricted: res.restricted ? res.restricted.set : null
      });
    }
    return res;
  }

  /* ---------- 최근 계산 기록 ---------- */
  function loadHistory() {
    try {
      const raw = window.localStorage.getItem(STORE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      history = Array.isArray(arr) ? arr.slice(0, MAX_HISTORY) : [];
      /* v5.2 이전에 저장된 기록에는 restricted 표시가 없으니 다시 계산해 채워 준다 */
      let changed = false;
      for (let i = 0; i < history.length; i++) {
        const h = history[i];
        if (!h || h.restricted !== undefined) continue;
        h.restricted = null;
        if (h.status === 'O' && !h.symbolic && typeof h.x === 'number') {
          const r = compute(h.rule, h.x);
          if (r && r.restricted) h.restricted = r.restricted.set;
        }
        changed = true;
      }
      if (changed) saveHistory();
    } catch (e) { history = []; }
  }
  function saveHistory() {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(history)); } catch (e) { /* ignore */ }
  }
  function addHistory(entry) {
    history = history.filter(function (h) { return !(h.rule === entry.rule && h.xText === entry.xText); });
    history.unshift(entry);
    history = history.slice(0, MAX_HISTORY);
    saveHistory();
    renderHistory();
  }
  function renderHistory() {
    const box = els.historyList;
    if (!history.length) {
      box.innerHTML = '<p class="history-empty">아직 계산 기록이 없어요. 계산하기(▶)를 누르면 여기에 쌓여요.</p>';
      return;
    }
    /* 지금 화면의 계산과 같은 기록(규칙·x)이 아직 확인 전이면 O/X 배지도 ?로 가린다 */
    let pendingIndex = -1;
    if (!revealed && els.ruleInput && els.xInput) {
      const curRule = els.ruleInput.value;
      const curParsed = parseInputValue(els.xInput.value);
      const curX = curParsed.ok ? curParsed.text : String(els.xInput.value == null ? '' : els.xInput.value).trim();
      for (let k = 0; k < history.length; k++) {
        if (history[k].rule === curRule && history[k].xText === curX) { pendingIndex = k; break; }
      }
    }
    let html = '';
    for (let i = 0; i < history.length; i++) {
      const h = history[i];
      const isWarn = h.status === 'W';
      const isOr = h.status === 'O' && !!h.restricted;
      const cls = isOr ? 'is-or' : (h.status === 'O' ? 'is-o' : (isWarn ? 'is-warn' : 'is-x'));
      /* 규칙 텍스트는 「규칙 보이기/숨기기」 토글을 따른다 (OFF면 스포일러 방지로 가림) */
      const ruleHtml = showRule
        ? '<span class="hist-rule">' + esc(h.rule) + '</span>'
        : '<span class="hist-rule is-masked" aria-label="규칙 숨김">••• <em>규칙 숨김</em></span>';
      const badgeText = isOr ? '함수 O (제한)' : (h.status === 'O' ? '함수 O' : (isWarn ? '경고' : '함수 X'));
      const badgeTitle = isOr ? ' title="제한된 범위인 ' + esc(h.restricted) + '에서만 함수가 됩니다"' : '';
      const badgeHtml = (i === pendingIndex && !isWarn)
        ? '<span class="hist-badge is-ask" aria-label="아직 확인하지 않음">?</span>'
        : '<span class="hist-badge ' + cls + '"' + badgeTitle + '>' + badgeText + '</span>';
      const xLabel = h.symbolic ? '문자 x' : ('x = ' + esc(h.xText));
      html += '<button type="button" class="history-item" data-index="' + i + '" title="눌러서 이 계산을 다시 불러오기">' +
        '<span class="hist-top">' + ruleHtml + badgeHtml + '</span>' +
        '<span class="hist-bottom"><span class="hist-x">' + xLabel + '</span>' +
        '<span class="hist-arrow">→</span><span class="hist-out">' + esc(h.summary) + '</span></span>' +
        '</button>';
    }
    box.innerHTML = html;
  }

  /* ---------- 한글 수식 설명서 ---------- */
  const GUIDE = [
    {
      id: 'basic', name: '사칙연산', rows: [
        { sym: 'x + 1', ko: 'x 더하기 1, 1 더하기', rule: '1 더하기', x: '4' },
        { sym: 'x − 3', ko: 'x 빼기 3, 3 빼기', rule: '3 빼기', x: '5' },
        { sym: '2x, x × 2', ko: '두 배, 2배, 2 곱하기, 2x', rule: '두 배', x: '4' },
        { sym: 'x ÷ 2', ko: '반으로 나누기, 절반, 2로 나누기, x÷2', rule: '반으로 나누기', x: '6' },
        { sym: 'x % 3 (나머지)', ko: 'x 나머지 3, 3으로 나눈 나머지', rule: '3으로 나눈 나머지', x: '7' },
        { sym: 'x // 2 (몫)', ko: 'x 몫 2, 2로 나눈 몫', rule: '2로 나눈 몫', x: '7' },
        { sym: '2x + 1', ko: '두 배 해서 1 더하기, 2배 하고 1 더하기', rule: '두 배 해서 1 더하기', x: '4' },
        { sym: '3x − 5', ko: '3 곱하고 5 빼기', rule: '3 곱하고 5 빼기', x: '4' },
        { sym: '(x + 5) × 2', ko: '5 더하고 2배 하기', rule: '5 더하고 2배 하기', x: '1' },
        { sym: '2x + 3', ko: '계산기 수식 그대로', rule: '2x + 3', x: '4' }
      ]
    },
    {
      id: 'power', name: '거듭제곱', rows: [
        { sym: 'x², x^2', ko: '제곱하기, x 제곱, x^2', rule: '제곱하기', x: '3' },
        { sym: 'x³, x^3', ko: '세제곱하기, x 세제곱', rule: '세제곱하기', x: '2' },
        { sym: 'x⁴, x^n', ko: '4제곱하기, x^4', rule: '4제곱하기', x: '2' },
        { sym: 'x² + 1', ko: '제곱해서 1 더하기', rule: '제곱해서 1 더하기', x: '3' },
        { sym: '2^x', ko: '2^x, 2**x', rule: '2^x', x: '10' }
      ]
    },
    {
      id: 'etc', name: '절댓값 / 반올림', rows: [
        { sym: '|x|', ko: '절댓값, 절댓값 씌우기, abs(x), |x|', rule: '절댓값', x: '-7' },
        { sym: 'round(x)', ko: '반올림, round(x)', rule: '반올림', x: '3.6' },
        { sym: '⌈x⌉ (올림)', ko: '올림, ceil(x)', rule: '올림', x: '3.2' },
        { sym: '⌊x⌋ (내림)', ko: '내림, floor(x)', rule: '내림', x: '3.8' },
        { sym: '버림', ko: '버림, trunc(x)', rule: '버림', x: '-3.8' },
        { sym: 'x! (팩토리얼)', ko: '팩토리얼, 계승, x!', rule: '팩토리얼', x: '5' },
        { sym: '1/x', ko: '역수, 1/x', rule: '역수', x: '4' },
        { sym: '−x', ko: '부호 바꾸기', rule: '부호 바꾸기', x: '5' },
        { sym: 'sign x', ko: '부호, sign(x)', rule: '부호', x: '-3' }
      ]
    },
    {
      id: 'funcx', name: '함수 X 대표 규칙', rows: [
        { sym: '±x (절댓값이 x인 수)', ko: '절댓값 풀기, 절댓값이 x인 수', rule: '절댓값 풀기', x: '5' },
        { sym: '절댓값 풀기 (x = 0)', ko: '절댓값 풀기 — 0은 0 하나뿐 → 제한된 범위 {0}에서만 함수 O', rule: '절댓값 풀기', x: '0' },
        { sym: 'x의 약수', ko: '약수 구하기, x의 약수', rule: '약수 구하기', x: '6' },
        { sym: '약수 구하기 (x = 1)', ko: '약수 구하기 — 1의 약수는 1 하나뿐 → 제한된 범위 {1}에서만 함수 O', rule: '약수 구하기', x: '1' },
        { sym: 'x의 배수', ko: '배수 구하기, x의 배수 (0·소수·음수·분수 OK)', rule: '배수 구하기', x: '3' },
        { sym: 'x의 배수 (x = 0)', ko: '배수 구하기 — 0의 배수는 0 하나뿐 → 제한된 범위 {0}에서만 함수 O', rule: '배수 구하기', x: '0' },
        { sym: 'x ± 3', ko: 'x 플러스마이너스 3', rule: 'x 플러스마이너스 3', x: '5' },
        { sym: '±x', ko: '플러스마이너스', rule: '플러스마이너스', x: '3' },
        { sym: '±x (x = 0)', ko: '플러스마이너스 — 0은 +0도 -0도 0 하나뿐 → 제한된 범위 {0}에서만 함수 O', rule: '플러스마이너스', x: '0' },
        { sym: '{n < x | n은 자연수}', ko: 'x보다 작은 자연수', rule: 'x보다 작은 자연수', x: '5' },
        { sym: 'x보다 작은 자연수 (x = 2)', ko: 'x보다 작은 자연수 — 1 < x ≤ 2일 때만 1 하나 → 제한된 범위에서만 함수 O', rule: 'x보다 작은 자연수', x: '2' },
        { sym: 'x보다 작은 소수', ko: 'x보다 작은 소수', rule: 'x보다 작은 소수', x: '10' },
        { sym: 'x보다 큰 자연수', ko: 'x보다 큰 자연수', rule: 'x보다 큰 자연수', x: '3' },
        { sym: 'x보다 큰 수', ko: 'x보다 큰 수', rule: 'x보다 큰 수', x: '3' },
        { sym: '1/x (x = 0)', ko: '1/x, 나누기', rule: '1/x', x: '0' },
        { sym: '약수 구하기 (x = -3)', ko: '약수 구하기', rule: '약수 구하기', x: '-3' }
      ]
    }
  ];

  let activeGuide = GUIDE[0].id;

  /* 한글 수식 설명서 접기/펼치기 — 기본은 접힘(버튼을 누르면 6탭 54행 본문이 펼쳐진다) */
  function setGuideOpen(open) {
    open = !!open;
    if (els.guideSection) els.guideSection.dataset.open = open ? 'true' : 'false';
    if (els.guideToggleBtn) els.guideToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (els.guideToggleLabel) els.guideToggleLabel.textContent = open ? '한글 수식 설명서 닫기' : '한글 수식 설명서?';
    if (els.guidePanel) els.guidePanel.hidden = !open;
    if (els.guideSub) els.guideSub.hidden = !open;
    if (open) renderGuideBody();
  }

  function buildGuideTabs() {
    const tabs = els.guideTabs;
    tabs.innerHTML = '';
    GUIDE.forEach(function (g) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'guide-tab' + (g.id === activeGuide ? ' is-active' : '');
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', g.id === activeGuide ? 'true' : 'false');
      b.dataset.tab = g.id;
      b.textContent = g.name;
      tabs.appendChild(b);
    });
  }

  function rowResultText(row) {
    const xp = parseInputValue(row.x);
    if (!xp.ok) return null;
    const res = xp.symbolic ? computeSymbolic(row.rule) : compute(row.rule, xp.value);
    if (!res || res.parseError) return null;
    return {
      text: summaryOf(res), status: res.status, reason: res.warn ? res.reason : '',
      restricted: !!res.restricted, sentence: res.restricted ? res.restricted.sentence : ''
    };
  }

  function renderGuideBody() {
    const g = GUIDE.filter(function (x) { return x.id === activeGuide; })[0] || GUIDE[0];
    const body = els.guideBody;
    body.innerHTML = '';
    g.rows.forEach(function (row) {
      const r = rowResultText(row);
      const div = document.createElement('div');
      div.className = 'guide-row';
      let resHtml = '';
      if (r) {
        let badgeHtml;
        if (r.status === 'W') {
          badgeHtml = '<span class="g-res-badge is-warn" title="' + esc(r.reason || '') + '">경고</span>';
        } else if (r.restricted) {
          badgeHtml = '<span class="g-res-badge is-or" title="' + esc(r.sentence) + '">함수 O (제한)</span>';
        } else {
          badgeHtml = '<span class="g-res-badge ' + (r.status === 'O' ? 'is-o' : 'is-x') + '">' + (r.status === 'O' ? '함수 O' : '함수 X') + '</span>';
        }
        resHtml = '<span class="g-res-text">x = ' + esc(row.x) + ' → ' + esc(r.text) + '</span>' + badgeHtml +
          (r.restricted ? '<span class="g-restricted-note">' + esc(r.sentence) + '</span>' : '');
      }
      div.innerHTML =
        '<div class="g-cell g-symbol"><span class="g-label">기호 / 계산기 표기</span><code>' + esc(row.sym) + '</code></div>' +
        '<div class="g-cell g-korean"><span class="g-label">한글 입력 방법</span>' + esc(row.ko) + '</div>' +
        '<div class="g-cell g-example"><span class="g-label">예시 규칙 · 결과</span><span class="g-rule"><code>' + esc(row.rule) + '</code></span>' + resHtml + '</div>' +
        '<div class="g-cell g-action"><button type="button" class="try-btn" data-rule="' + esc(row.rule) + '" data-x="' + esc(row.x) + '">바로 넣어보기</button></div>';
      body.appendChild(div);
    });
  }

  /* ---------- 이벤트 연결 ---------- */
  function bindEvents() {
    els.xInput.addEventListener('input', function () { runCalc(false, true); });
    els.ruleInput.addEventListener('input', function () { runCalc(false, true); });
    els.applyRuleBtn.addEventListener('click', function () { commitAndClose(true); });

    /* 상단 판정 배지 — 확인하면 O/X 공개, 다시 가리기를 누르면 생각하기 상태로 되돌림 */
    if (els.badgeCheckBtn) {
      els.badgeCheckBtn.addEventListener('click', function () {
        revealed = true;
        runCalc(false, false);
      });
    }
    if (els.badgeHideBtn) {
      els.badgeHideBtn.addEventListener('click', function () {
        revealed = false;
        runCalc(false, false);
      });
    }

    /* 함수 박스를 누르면 그제서야 규칙 입력창이 열린다 */
    els.fnClosed.addEventListener('click', function (ev) {
      ev.stopPropagation();
      openEditor();
    });
    els.fnBox.addEventListener('click', function (ev) {
      if (isEditing) return;
      /* 적용 버튼처럼 editor 안에서 방금 닫힌 클릭은 다시 열지 않는다 */
      if (els.fnEditor.contains(ev.target)) return;
      openEditor();
    });
    document.addEventListener('click', function (ev) {
      if (isEditing && !els.fnBox.contains(ev.target)) commitAndClose(false);
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && isEditing) {
        ev.preventDefault();
        commitAndClose(true);
      }
    });

    els.xInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); runCalc(true, true); }
    });
    els.ruleInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); commitAndClose(true); }
    });

    els.xChips.addEventListener('click', function (ev) {
      const b = ev.target.closest('button[data-x]');
      if (!b) return;
      els.xInput.value = b.dataset.x;
      runCalc(true, true);
    });

    els.ruleChips.addEventListener('click', function (ev) {
      const b = ev.target.closest('button[data-rule]');
      if (!b) return;
      els.ruleInput.value = b.dataset.rule;
      runCalc(true, true);
      if (isEditing) closeEditor({ focusClosed: true });
    });

    els.guideTabs.addEventListener('click', function (ev) {
      const b = ev.target.closest('button[data-tab]');
      if (!b) return;
      activeGuide = b.dataset.tab;
      buildGuideTabs();
      renderGuideBody();
    });

    if (els.guideToggleBtn) {
      els.guideToggleBtn.addEventListener('click', function () {
        setGuideOpen(els.guideToggleBtn.getAttribute('aria-expanded') !== 'true');
      });
    }

    els.guideBody.addEventListener('click', function (ev) {
      const b = ev.target.closest('button.try-btn');
      if (!b) return;
      els.ruleInput.value = b.dataset.rule;
      els.xInput.value = b.dataset.x;
      runCalc(true, true);
      /* 설명서에서 넣어도 편집창은 닫힌 상태 유지 — 박스 표시는 현재 토글 상태(보이기/숨기기)를 따른다 */
      if (isEditing) closeEditor({ focusClosed: false });
      showToast(showRule ? '규칙이 적용됐어요!' : '규칙이 적용됐어요! 박스를 누르면 확인할 수 있어요');
      if (els.stage && els.stage.scrollIntoView) {
        els.stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });

    if (els.ruleVisToggle) {
      els.ruleVisToggle.addEventListener('click', function (ev) {
        ev.stopPropagation();
        setShowRule(!showRule);
      });
    }

    if (els.toggleHistoryRules) {
      els.toggleHistoryRules.addEventListener('click', function () {
        setShowRule(!showRule);
      });
    }

    els.historyList.addEventListener('click', function (ev) {
      const b = ev.target.closest('button.history-item');
      if (!b) return;
      const h = history[Number(b.dataset.index)];
      if (!h) return;
      els.ruleInput.value = h.rule;
      els.xInput.value = h.xText;
      runCalc(false, true);
    });

    els.clearHistory.addEventListener('click', function () {
      history = [];
      saveHistory();
      renderHistory();
    });
  }

  function init() {
    els.stage = document.getElementById('stage');
    els.xInput = document.getElementById('xInput');
    els.ruleInput = document.getElementById('ruleInput');
    els.applyRuleBtn = document.getElementById('applyRuleBtn');
    els.fnBox = document.getElementById('fnBox');
    els.fnClosed = document.getElementById('fnClosed');
    els.fnClosedHint = document.getElementById('fnClosedHint');
    els.fnClosedPill = document.getElementById('fnClosedPill');
    els.fnVisibleView = document.getElementById('fnVisibleView');
    els.fnHiddenView = document.getElementById('fnHiddenView');
    els.fnRuleName = document.getElementById('fnRuleName');
    els.fnFormulaBadge = document.getElementById('fnFormulaBadge');
    els.ruleVisToggle = document.getElementById('ruleVisToggle');
    els.ruleVisLabel = document.getElementById('ruleVisLabel');
    els.fnEditor = document.getElementById('fnEditor');
    els.xChips = document.getElementById('xChips');
    els.ruleChips = document.getElementById('ruleChips');
    els.funcBadge = document.getElementById('funcBadge');
    els.badgeAsk = document.getElementById('badgeAsk');
    els.badgeAskTitle = document.getElementById('badgeAskTitle');
    els.badgeCheckBtn = document.getElementById('badgeCheckBtn');
    els.badgeReveal = document.getElementById('badgeReveal');
    els.badgeHideBtn = document.getElementById('badgeHideBtn');
    els.badgeLabel = document.getElementById('badgeLabel');
    els.badgeRestricted = document.getElementById('badgeRestricted');
    els.badgeReason = document.getElementById('badgeReason');
    els.badgeBeep = document.getElementById('badgeBeep');
    els.badgeBeepReason = document.getElementById('badgeBeepReason');
    els.previewExpr = document.getElementById('previewExpr');
    els.outputArea = document.getElementById('outputArea');
    els.historyList = document.getElementById('historyList');
    els.clearHistory = document.getElementById('clearHistory');
    els.toggleHistoryRules = document.getElementById('toggleHistoryRules');
    els.toast = document.getElementById('toast');
    els.guideTabs = document.getElementById('guideTabs');
    els.guideBody = document.getElementById('guideBody');
    els.guideSection = document.getElementById('guide');
    els.guidePanel = document.getElementById('guidePanel');
    els.guideToggleBtn = document.getElementById('guideToggleBtn');
    els.guideToggleLabel = document.getElementById('guideToggleLabel');
    els.guideSub = document.getElementById('guideSub');
    const fy = document.getElementById('footerYear');
    if (fy) fy.textContent = String(new Date().getFullYear());

    loadHistory();
    loadShowRule();
    buildGuideTabs();
    renderGuideBody();
    setGuideOpen(false);
    bindEvents();
    /* 저장된 토글 상태를 버튼·기록·박스에 먼저 반영한 뒤 첫 계산 */
    if (els.ruleVisToggle) {
      els.ruleVisToggle.setAttribute('aria-pressed', showRule ? 'true' : 'false');
      els.ruleVisToggle.setAttribute('aria-label', showRule ? '규칙 숨기기' : '규칙 보이기');
    }
    if (els.ruleVisLabel) els.ruleVisLabel.textContent = showRule ? '규칙 숨기기' : '규칙 보이기';
    if (els.toggleHistoryRules) {
      els.toggleHistoryRules.textContent = showRule ? '규칙 숨기기' : '규칙 보기';
      els.toggleHistoryRules.setAttribute('aria-pressed', showRule ? 'true' : 'false');
    }
    renderHistory();
    runCalc(false);
  }

  /* 테스트/디버그용 (앱 내부에서만 읽기 전용으로 노출) */
  window.FunctionRuleBox = Object.freeze({
    compute: compute,
    computeSymbolic: computeSymbolic,
    parseInputValue: parseInputValue,
    isRuleVisible: function () { return showRule; },
    isRevealed: function () { return revealed; },
    isGuideOpen: function () { return !!(els.guidePanel && !els.guidePanel.hidden); }
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
