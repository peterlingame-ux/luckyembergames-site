// 由 tools/site-zh-hant.mjs 从 tools.js 生成，不要手改。
// Lucky Ember Games：官網上的撲克小工具——勝率計算器、底池賠率計算器、盲注計時器、邊池計算器。
// 沒有依賴。頁面上放一個 <div class="tool" data-tool="odds|potodds|timer|sidepot"></div>，這裡把介面畫進去。
// 介面文字跟著 <html lang> 走：zh 開頭顯示中文，其餘顯示英文。
(() => {
  'use strict';
  const zh = /^zh/i.test(document.documentElement.lang || '');
  const T = (en, cn) => (zh ? cn : en);
  const h = (tag, props, kids) => {
    const e = document.createElement(tag);
    for (const k in props || {}) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of [].concat(kids == null ? [] : kids)) if (c != null) e.append(c);
    return e;
  };
  const num = (n) => Math.round(n).toLocaleString('en-US');
  const pct = (x, d = 1) => (x * 100).toFixed(d) + '%';

  // <core> 牌和牌力：一張牌是 0-51 的整數，點數 = c >> 2（0 是 2，12 是 A），花色 = c & 3（♠♥♦♣）
  const RL = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  const SU = ['♠', '♥', '♦', '♣'];
  const cardText = (c) => RL[c >> 2] + SU[c & 3];
  const _rc = new Int8Array(13), _sc = new Int8Array(4), _sm = new Int32Array(4);
  const score = (cat, a, b, c, d, e) => ((((cat * 13 + a) * 13 + b) * 13 + c) * 13 + d) * 13 + e;
  const CAT_BASE = 13 ** 5;
  function straightHigh(m) {
    for (let x = 12; x >= 4; x--) if (((m >> (x - 4)) & 31) === 31) return x;
    if ((m & 0x100f) === 0x100f) return 3; // A-2-3-4-5
    return -1;
  }
  // 5 到 7 張牌裡最大的五張，返回可以直接比大小的整數
  function evaluate(cards) {
    _rc.fill(0); _sc.fill(0); _sm.fill(0);
    let mask = 0;
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i], r = c >> 2, s = c & 3;
      _rc[r]++; _sc[s]++; _sm[s] |= 1 << r; mask |= 1 << r;
    }
    let fs = -1;
    for (let s = 0; s < 4; s++) if (_sc[s] >= 5) fs = s;
    if (fs >= 0) {
      const sh = straightHigh(_sm[fs]);
      if (sh >= 0) return score(8, sh, 0, 0, 0, 0);
    }
    let quad = -1, t1 = -1, t2 = -1, p1 = -1, p2 = -1;
    for (let r = 12; r >= 0; r--) {
      const n = _rc[r];
      if (n === 4) { if (quad < 0) quad = r; }
      else if (n === 3) { if (t1 < 0) t1 = r; else if (t2 < 0) t2 = r; }
      else if (n === 2) { if (p1 < 0) p1 = r; else if (p2 < 0) p2 = r; }
    }
    if (quad >= 0) {
      let k = 0;
      for (let r = 12; r >= 0; r--) if (r !== quad && _rc[r] > 0) { k = r; break; }
      return score(7, quad, k, 0, 0, 0);
    }
    if (t1 >= 0 && (t2 >= 0 || p1 >= 0)) return score(6, t1, Math.max(t2, p1), 0, 0, 0);
    if (fs >= 0) {
      const k = [];
      for (let r = 12; r >= 0 && k.length < 5; r--) if (_sm[fs] & (1 << r)) k.push(r);
      return score(5, k[0], k[1], k[2], k[3], k[4]);
    }
    const kick = (n, ex1, ex2) => {
      const k = [];
      for (let r = 12; r >= 0 && k.length < n; r--) if (_rc[r] > 0 && r !== ex1 && r !== ex2) k.push(r);
      while (k.length < 5) k.push(0);
      return k;
    };
    const sh = straightHigh(mask);
    if (sh >= 0) return score(4, sh, 0, 0, 0, 0);
    if (t1 >= 0) { const k = kick(2, t1, -1); return score(3, t1, k[0], k[1], 0, 0); }
    if (p1 >= 0 && p2 >= 0) { const k = kick(1, p1, p2); return score(2, p1, p2, k[0], 0, 0); }
    if (p1 >= 0) { const k = kick(3, p1, -1); return score(1, p1, k[0], k[1], k[2], 0); }
    const k = kick(5, -1, -1);
    return score(0, k[0], k[1], k[2], k[3], k[4]);
  }
  // 勝率：players 是每人兩張牌（-1 = 不知道，按隨機牌算），board 是五張公共牌（-1 = 還沒發）。
  // 不知道的牌不超過兩張時把所有可能數一遍（精確）；否則隨機發 iters 次。
  // onStep(結果, 是否算完) 會被調用多次；返回一個取消函數。
  function equityJob(players, board, iters, onStep, chunk) {
    const n = players.length;
    const used = new Uint8Array(52);
    const hands = players.map((p) => p.slice());
    const bd = board.slice();
    const slots = [];
    hands.forEach((p, i) => p.forEach((c, j) => { if (c >= 0) used[c] = 1; else slots.push([i, j]); }));
    bd.forEach((c, i) => { if (c >= 0) used[c] = 1; else slots.push([-1, i]); });
    const deck = [];
    for (let c = 0; c < 52; c++) if (!used[c]) deck.push(c);
    const need = slots.length;
    const win = new Float64Array(n), tie = new Float64Array(n), eq = new Float64Array(n);
    const sc = new Array(n), seven = [0, 0, 0, 0, 0, 0, 0];
    let total = 0, dead = false;
    const put = (k, c) => { const s = slots[k]; if (s[0] < 0) bd[s[1]] = c; else hands[s[0]][s[1]] = c; };
    const tally = () => {
      let best = -1, cnt = 0;
      for (let k = 0; k < 5; k++) seven[2 + k] = bd[k];
      for (let p = 0; p < n; p++) {
        seven[0] = hands[p][0]; seven[1] = hands[p][1];
        const s = evaluate(seven); sc[p] = s;
        if (s > best) { best = s; cnt = 1; } else if (s === best) cnt++;
      }
      for (let p = 0; p < n; p++) if (sc[p] === best) { if (cnt === 1) win[p]++; else tie[p]++; eq[p] += 1 / cnt; }
      total++;
    };
    const out = (exact, done) => onStep({ win: Array.from(win, (x) => x / total), tie: Array.from(tie, (x) => x / total), eq: Array.from(eq, (x) => x / total), total, exact }, done);
    if (need <= 2) {
      if (need === 0) tally();
      else if (need === 1) for (let i = 0; i < deck.length; i++) { put(0, deck[i]); tally(); }
      else {
        // 兩張未知的牌屬於同一處（都是公共牌，或同一個人的兩張手牌）時先後順序無所謂，只數一遍
        const same = slots[0][0] === slots[1][0];
        for (let i = 0; i < deck.length; i++) for (let j = same ? i + 1 : 0; j < deck.length; j++) { if (i === j) continue; put(0, deck[i]); put(1, deck[j]); tally(); }
      }
      out(true, true);
      return () => {};
    }
    const CH = chunk || 4000;
    const step = () => {
      if (dead) return;
      const m = Math.min(CH, iters - total);
      for (let it = 0; it < m; it++) {
        for (let i = 0; i < need; i++) {
          const j = i + Math.floor(Math.random() * (deck.length - i));
          const t = deck[i]; deck[i] = deck[j]; deck[j] = t;
          put(i, deck[i]);
        }
        tally();
      }
      const done = total >= iters;
      out(false, done);
      if (!done) (typeof setTimeout === 'function' ? setTimeout : (f) => f())(step, 0);
    };
    step();
    return () => { dead = true; };
  }
  // 補牌機率：outs 張補牌，way = 'both'（翻牌後看兩張）、'turn'（翻牌後只看一張）、'river'（轉牌後看最後一張）
  function hitChance(outs, way) {
    if (way === 'turn') return outs / 47;
    if (way === 'river') return outs / 46;
    return 1 - ((47 - outs) / 47) * ((46 - outs) / 46);
  }
  // </core>

  const CAT = [T('High card', '高牌'), T('One pair', '一對'), T('Two pair', '兩對'), T('Three of a kind', '三條'), T('Straight', '順子'), T('Flush', '同花'), T('Full house', '葫蘆'), T('Four of a kind', '四條'), T('Straight flush', '同花順')];
  const catName = (sc) => { const c = Math.floor(sc / CAT_BASE); return c === 8 && Math.floor(sc / 13 ** 4) % 13 === 12 ? T('Royal flush', '皇家同花順') : CAT[c]; };

  // ---------------------------------------------------------------- 勝率計算器
  function oddsTool(root) {
    const MAXP = 6, ITERS = 60000;
    const st = { players: [[-1, -1], [-1, -1]], board: [-1, -1, -1, -1, -1], on: 'p0-0' };
    let cancel = () => {};
    const rows = h('div', { class: 't-rows' });
    const boardRow = h('div', { class: 't-row t-board' });
    const picker = h('div', { class: 't-picker', role: 'group', 'aria-label': T('Choose a card', '選一張牌') });
    const status = h('p', { class: 't-status', 'aria-live': 'polite' });
    const addBtn = h('button', { class: 't-btn', type: 'button', text: T('Add a player', '加一位玩家'), onclick: () => { if (st.players.length < MAXP) { st.players.push([-1, -1]); st.on = 'p' + (st.players.length - 1) + '-0'; draw(); } } });
    const clearBtn = h('button', { class: 't-btn', type: 'button', text: T('Clear all', '全部清空'), onclick: () => { st.players = [[-1, -1], [-1, -1]]; st.board = [-1, -1, -1, -1, -1]; st.on = 'p0-0'; draw(); } });
    root.append(rows, boardRow, h('div', { class: 't-ctrl l' }, [addBtn, clearBtn]), picker, status);

    const order = () => { const o = []; st.players.forEach((p, i) => o.push('p' + i + '-0', 'p' + i + '-1')); for (let k = 0; k < 5; k++) o.push('b' + k); return o; };
    const get = (id) => (id[0] === 'b' ? st.board[+id.slice(1)] : st.players[+id.slice(1, id.indexOf('-'))][+id.slice(-1)]);
    const set = (id, c) => { if (id[0] === 'b') st.board[+id.slice(1)] = c; else st.players[+id.slice(1, id.indexOf('-'))][+id.slice(-1)] = c; };
    const slotBtn = (id, label) => {
      const c = get(id);
      return h('button', {
        class: 't-slot' + (c >= 0 ? ' f' + ((c & 3) === 1 || (c & 3) === 2 ? ' r' : '') : '') + (st.on === id ? ' on' : ''), type: 'button',
        'aria-label': label + (c >= 0 ? ': ' + cardText(c) + T(' (tap to remove)', '（點一下拿掉）') : T(': empty', '：空')),
        text: c >= 0 ? cardText(c) : '+',
        onclick: () => { if (get(id) >= 0) set(id, -1); st.on = id; draw(); },
      });
    };
    const resEls = [];
    function draw() {
      rows.textContent = ''; resEls.length = 0;
      st.players.forEach((p, i) => {
        const name = i === 0 ? T('You', '你') : T('Player ', '玩家 ') + (i + 1);
        const res = { pct: h('span', { class: 't-pct', text: '–' }), sub: h('span', { class: 't-sub' }), bar: h('i') };
        resEls.push(res);
        rows.append(h('div', { class: 't-row' }, [
          h('span', { class: 't-name', text: name }),
          h('span', { class: 't-slots' }, [slotBtn('p' + i + '-0', name + T(', card 1', '的第一張牌')), slotBtn('p' + i + '-1', name + T(', card 2', '的第二張牌'))]),
          h('span', { class: 't-res' }, [h('span', { class: 't-line' }, [res.pct, res.sub]), h('span', { class: 't-bar' }, res.bar)]),
          i >= 2 ? h('button', { class: 't-x', type: 'button', 'aria-label': T('Remove ', '去掉') + name, text: '×', onclick: () => { st.players.splice(i, 1); st.on = 'p0-0'; draw(); } }) : null,
        ]));
      });
      boardRow.textContent = '';
      const names = [T('Flop 1', '翻牌 1'), T('Flop 2', '翻牌 2'), T('Flop 3', '翻牌 3'), T('Turn', '轉牌'), T('River', '河牌')];
      boardRow.append(h('span', { class: 't-name', text: T('Board', '公共牌') }), h('span', { class: 't-slots' }, names.map((nm, k) => slotBtn('b' + k, nm))));
      addBtn.disabled = st.players.length >= MAXP;
      const used = new Set([...st.players.flat(), ...st.board].filter((c) => c >= 0));
      picker.textContent = '';
      for (const s of [0, 1, 2, 3]) {
        const line = h('div', { class: 't-suit' });
        for (let r = 12; r >= 0; r--) {
          const c = (r << 2) | s;
          line.append(h('button', { class: 't-card' + (s === 1 || s === 2 ? ' r' : ''), type: 'button', disabled: used.has(c), 'aria-label': cardText(c), text: cardText(c), onclick: () => pick(c) }));
        }
        picker.append(line);
      }
      calc();
    }
    function pick(c) {
      if (!st.on || get(st.on) >= 0) st.on = order().find((id) => get(id) < 0) || '';
      if (!st.on) return;
      set(st.on, c);
      const o = order(), at = o.indexOf(st.on);
      st.on = o.slice(at + 1).concat(o.slice(0, at)).find((id) => get(id) < 0) || '';
      draw();
    }
    function calc() {
      cancel();
      const me = st.players[0];
      const nb = st.board.filter((c) => c >= 0).length;
      if (me[0] < 0 || me[1] < 0) {
        resEls.forEach((r) => { r.pct.textContent = '–'; r.sub.textContent = ''; r.bar.style.width = '0'; });
        status.textContent = T('Pick your two cards to start. Leave another player empty to play a random hand.', '先選你的兩張手牌。別的玩家不選牌，就按隨機手牌算。');
        return;
      }
      if (nb === 1 || nb === 2) { status.textContent = T('The flop is three cards: pick three board cards, or none.', '翻牌是三張：公共牌要麼不選，要麼至少選三張。'); resEls.forEach((r) => { r.pct.textContent = '–'; r.sub.textContent = ''; r.bar.style.width = '0'; }); return; }
      cancel = equityJob(st.players, st.board, ITERS, (r, done) => {
        st.players.forEach((p, i) => {
          const el = resEls[i];
          el.pct.textContent = pct(r.eq[i]);
          let sub = T('win ', '贏 ') + pct(r.win[i]) + T(' · tie ', ' · 平 ') + pct(r.tie[i]);
          if (nb >= 3 && p[0] >= 0 && p[1] >= 0) sub += ' · ' + catName(evaluate(p.concat(st.board.filter((c) => c >= 0))));
          else if (p[0] < 0 && p[1] < 0) sub += ' · ' + T('random hand', '隨機手牌');
          el.sub.textContent = sub;
          el.bar.style.width = (r.eq[i] * 100).toFixed(1) + '%';
        });
        status.textContent = r.exact
          ? T('Exact: every possible outcome counted (' + num(r.total) + ').', '精確結果：把所有可能都數了一遍（' + num(r.total) + ' 種）。')
          : done ? T('Simulated ' + num(r.total) + ' random deals. Accurate to about ±0.4 points.', '隨機發了 ' + num(r.total) + ' 次牌，誤差大約 ±0.4 個百分點。')
            : T('Simulating… ', '正在模擬…… ') + num(r.total);
      });
    }
    draw();
  }

  // ---------------------------------------------------------------- 底池賠率計算器
  function potTool(root) {
    const DRAWS = [
      [9, T('Flush draw', '同花聽牌')], [8, T('Open-ended straight draw', '兩頭順子聽牌')], [4, T('Gutshot straight draw', '卡順聽牌')],
      [6, T('Two overcards', '兩張高牌')], [15, T('Flush draw + open-ended straight draw', '同花聽牌 + 兩頭順')], [12, T('Flush draw + gutshot', '同花聽牌 + 卡順')],
      [7, T('Set, to a full house or better', '暗三條，聽葫蘆或四條')], [5, T('One pair, to two pair or trips', '一對，聽兩對或三條')], [-1, T('Other: enter the outs', '其他：自己填補牌數')],
    ];
    const field = (label, input) => h('div', { class: 't-field' }, [h('label', { for: input.id, text: label }), input]);
    const pot = h('input', { id: 'po-pot', type: 'number', inputmode: 'numeric', min: '0', step: '1', value: '150' });
    const call = h('input', { id: 'po-call', type: 'number', inputmode: 'numeric', min: '0', step: '1', value: '50' });
    const draw = h('select', { id: 'po-draw' }, DRAWS.map(([o, name]) => h('option', { value: String(o), text: o > 0 ? name + T(' (' + o + ' outs)', '（' + o + ' 張補牌）') : name })));
    const outs = h('input', { id: 'po-outs', type: 'number', inputmode: 'numeric', min: '1', max: '21', step: '1', value: '9' });
    const way = h('select', { id: 'po-way' }, [
      h('option', { value: 'both', text: T('On the flop, seeing both the turn and river', '在翻牌圈，能看到轉牌和河牌兩張') }),
      h('option', { value: 'turn', text: T('On the flop, next card only', '在翻牌圈，只看下一張') }),
      h('option', { value: 'river', text: T('On the turn, one card to come', '在轉牌圈，還剩河牌一張') }),
    ]);
    const o1 = h('dd'), o2 = h('dd'), o3 = h('dd'), o3s = h('span', { class: 't-sub' });
    const verdict = h('p', { class: 't-verdict', 'aria-live': 'polite' });
    root.append(
      h('div', { class: 't-grid' }, [field(T('Pot now, including the bet you face', '現在的底池（含對手這一注）'), pot), field(T('Amount you have to call', '你要跟的籌碼'), call)]),
      h('div', { class: 't-grid' }, [field(T('Your draw', '你在聽什麼牌'), draw), field(T('Outs', '補牌數'), outs)]),
      field(T('Cards to come', '還能看幾張牌'), way),
      h('dl', { class: 't-out' }, [
        h('div', {}, [h('dt', { text: T('Pot odds', '底池賠率') }), o1]),
        h('div', {}, [h('dt', { text: T('Equity you need', '至少需要的勝率') }), o2]),
        h('div', {}, [h('dt', { text: T('Chance to hit', '中牌的機率') }), o3, o3s]),
      ]),
      verdict,
    );
    const run = () => {
      if (+draw.value > 0) outs.value = draw.value;
      outs.disabled = +draw.value > 0;
      const P = Math.max(0, +pot.value || 0), C = Math.max(0, +call.value || 0), O = Math.min(21, Math.max(0, Math.round(+outs.value || 0)));
      if (!(C > 0) || !(P > 0)) { o1.textContent = o2.textContent = '–'; o3.textContent = '–'; o3s.textContent = ''; verdict.className = 't-verdict'; verdict.textContent = T('Enter the pot and the amount to call.', '填上底池和要跟的籌碼。'); return; }
      const need = C / (P + C), ratio = P / C, hit = hitChance(O, way.value);
      o1.textContent = (Math.round(ratio * 10) / 10).toString().replace(/\.0$/, '') + T(' to 1', ' : 1');
      o2.textContent = pct(need);
      o3.textContent = O > 0 ? pct(hit) : '–';
      o3s.textContent = O > 0 ? T('rule of ' + (way.value === 'both' ? 4 : 2) + ': about ' + O * (way.value === 'both' ? 4 : 2) + '%', '二四法則估算（補牌數 × ' + (way.value === 'both' ? 4 : 2) + '）：約 ' + O * (way.value === 'both' ? 4 : 2) + '%') : '';
      if (!(O > 0)) { verdict.className = 't-verdict'; verdict.textContent = T('You need to win more than ' + pct(need) + ' of the time for a call to pay.', '勝率要超過 ' + pct(need) + '，跟注才划算。'); return; }
      const ok = hit >= need;
      verdict.className = 't-verdict ' + (ok ? 'ok' : 'no');
      verdict.textContent = ok
        ? T('The price is right: you hit ' + pct(hit) + ' of the time and only need ' + pct(need) + '. Calling pays in the long run.', '價錢合適：中牌機率 ' + pct(hit) + '，只需要 ' + pct(need) + '。長期看跟注是賺的。')
        : T('The price is too high: you hit ' + pct(hit) + ' of the time but need ' + pct(need) + '. Fold, unless you expect to win a lot more when you hit.', '價錢太貴：中牌機率 ' + pct(hit) + '，卻需要 ' + pct(need) + '。除非中牌後還能再贏一大筆，否則棄牌。');
    };
    for (const e of [pot, call, draw, outs, way]) { e.addEventListener('input', run); e.addEventListener('change', run); }
    run();
  }

  // ---------------------------------------------------------------- 盲注計時器
  function timerTool(root) {
    const SETS = {
      s3000: { name: T('3,000 chips each, blinds from 25 / 50', '每人 3,000 籌碼，盲注從 25 / 50 起'), lv: [[25, 50], [50, 100], [75, 150], [100, 200], [150, 300], [200, 400], [300, 600], [400, 800], [500, 1000], [700, 1400], [1000, 2000]] },
      s1500: { name: T('1,500 chips each, blinds from 10 / 20', '每人 1,500 籌碼，盲注從 10 / 20 起'), lv: [[10, 20], [15, 30], [25, 50], [50, 100], [75, 150], [100, 200], [150, 300], [200, 400], [300, 600], [400, 800], [500, 1000]] },
      s200: { name: T('200 chips each, blinds from 1 / 2', '每人 200 籌碼，盲注從 1 / 2 起'), lv: [[1, 2], [2, 4], [3, 6], [4, 8], [6, 12], [8, 16], [10, 20], [15, 30], [20, 40], [30, 60], [50, 100]] },
    };
    const KEY = 'le-blinds-timer';
    let st = { set: 's3000', mins: 15, level: 0, left: 15 * 60, running: false, endAt: 0, sound: true };
    try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && SETS[s.set]) st = Object.assign(st, s); } catch (e) { /* 存不了就算了 */ }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* ignore */ } };
    const lv = () => SETS[st.set].lv;
    const bl = (i) => { const x = lv()[Math.min(i, lv().length - 1)]; return num(x[0]) + ' / ' + num(x[1]); };

    const elLevel = h('p', { class: 't-level' }), elTime = h('p', { class: 't-time', role: 'timer' }), elBlinds = h('p', { class: 't-blinds' }), elNext = h('p', { class: 't-next' });
    const bGo = h('button', { class: 't-btn pri', type: 'button', onclick: () => (st.running ? pause() : start()) });
    const bPrev = h('button', { class: 't-btn', type: 'button', text: T('Previous level', '上一級'), onclick: () => jump(-1) });
    const bNext = h('button', { class: 't-btn', type: 'button', text: T('Next level', '下一級'), onclick: () => jump(1) });
    const bReset = h('button', { class: 't-btn', type: 'button', text: T('Reset', '重置'), onclick: () => { pause(); st.level = 0; st.left = st.mins * 60; paint(); save(); } });
    const bSound = h('button', { class: 't-btn', type: 'button', onclick: () => { st.sound = !st.sound; if (st.sound) beep(1); paint(); save(); } });
    const bFull = h('button', { class: 't-btn', type: 'button', text: T('Full screen', '全螢幕'), onclick: () => { if (document.fullscreenElement) document.exitFullscreen(); else if (root.requestFullscreen) root.requestFullscreen().catch(() => {}); } });
    const selSet = h('select', { id: 'bt-set' }, Object.keys(SETS).map((k) => h('option', { value: k, text: SETS[k].name })));
    const selMin = h('select', { id: 'bt-min' }, [5, 8, 10, 12, 15, 20, 30].map((m) => h('option', { value: String(m), text: m + T(' minutes', ' 分鐘') })));
    const tbody = h('tbody');
    root.append(
      h('div', { class: 't-clock' }, [elLevel, elTime, elBlinds, elNext]),
      h('div', { class: 't-ctrl' }, [bGo, bPrev, bNext, bReset, bSound, bFull]),
      h('div', { class: 't-grid t-set' }, [
        h('div', { class: 't-field' }, [h('label', { for: 'bt-set', text: T('Blind structure', '盲注結構') }), selSet]),
        h('div', { class: 't-field' }, [h('label', { for: 'bt-min', text: T('Level length', '每級時長') }), selMin]),
      ]),
      h('div', { class: 'table-wrap' }, h('table', { style: 'min-width:0' }, [h('thead', {}, h('tr', {}, [h('th', { text: T('Level', '級別') }), h('th', { text: T('Small blind', '小盲') }), h('th', { text: T('Big blind', '大盲') }), h('th', { text: T('Starts at', '開始於') })])), tbody])),
    );
    selSet.value = st.set; selMin.value = String(st.mins);
    selSet.addEventListener('change', () => { st.set = selSet.value; st.level = Math.min(st.level, lv().length - 1); paint(); save(); });
    selMin.addEventListener('change', () => { const was = st.running; pause(); st.mins = +selMin.value; st.left = st.mins * 60; if (was) start(); else { paint(); save(); } });

    let ac = null, wake = null, tick = 0, warned = false;
    function beep(times) {
      if (!st.sound) return;
      try {
        ac = ac || new (window.AudioContext || window.webkitAudioContext)();
        if (ac.state === 'suspended') ac.resume();
        for (let i = 0; i < times; i++) {
          const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.32;
          o.type = 'sine'; o.frequency.value = times > 1 ? 880 : 660;
          g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
          o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.28);
        }
      } catch (e) { /* 沒有聲音裝置 */ }
    }
    const lock = async () => { try { if (navigator.wakeLock && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch (e) { /* 不支援就算了 */ } };
    const unlock = () => { try { if (wake) wake.release(); } catch (e) { /* ignore */ } wake = null; };
    function start() { st.running = true; st.endAt = Date.now() + st.left * 1000; warned = st.left <= 60; beep(1); lock(); clearInterval(tick); tick = setInterval(update, 250); paint(); save(); }
    function pause() { if (st.running) st.left = Math.max(0, Math.round((st.endAt - Date.now()) / 1000)); st.running = false; clearInterval(tick); unlock(); paint(); save(); }
    function jump(d) { st.level = Math.max(0, Math.min(lv().length - 1, st.level + d)); st.left = st.mins * 60; if (st.running) st.endAt = Date.now() + st.left * 1000; warned = false; paint(); save(); }
    function update() {
      if (!st.running) return;
      let ms = st.endAt - Date.now();
      // 時間到了就升一級；頁面在後台停了很久的話，一次補升好幾級
      while (ms <= 0) {
        if (st.level >= lv().length - 1) { st.left = 0; st.running = false; clearInterval(tick); unlock(); beep(3); paint(); save(); return; }
        st.level++; st.endAt += st.mins * 60000; ms = st.endAt - Date.now(); warned = false;
        if (ms > st.mins * 60000 - 2000) beep(3);
        save();
      }
      st.left = Math.ceil(ms / 1000);
      if (!warned && st.left <= 60 && st.mins > 1) { warned = true; beep(1); }
      paint();
    }
    function paint() {
      const m = Math.floor(st.left / 60), s = st.left % 60;
      elLevel.textContent = T('Level ', '第 ') + (st.level + 1) + T(' of ' + lv().length, ' 級 / 共 ' + lv().length + ' 級');
      elTime.textContent = String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
      elTime.classList.toggle('warn', st.left <= 60);
      elBlinds.textContent = T('Blinds ', '盲注 ') + bl(st.level);
      elNext.textContent = st.level >= lv().length - 1 ? T('Final level', '最後一級') : T('Next: ', '下一級：') + bl(st.level + 1);
      bGo.textContent = st.running ? T('Pause', '暫停') : st.left < st.mins * 60 || st.level > 0 ? T('Resume', '繼續') : T('Start', '開始');
      bSound.textContent = st.sound ? T('Sound: on', '提示音：開') : T('Sound: off', '提示音：關');
      bPrev.disabled = st.level === 0; bNext.disabled = st.level >= lv().length - 1;
      tbody.textContent = '';
      lv().forEach((x, i) => {
        const at = i * st.mins;
        tbody.append(h('tr', { class: i === st.level ? 'cur' : '' }, [h('td', { text: String(i + 1) }), h('td', { text: num(x[0]) }), h('td', { text: num(x[1]) }), h('td', { text: Math.floor(at / 60) + ':' + String(at % 60).padStart(2, '0') })]));
      });
      document.title = (st.running ? elTime.textContent + ' · ' + bl(st.level) + ' · ' : '') + baseTitle;
    }
    const baseTitle = document.title;
    document.addEventListener('visibilitychange', () => { if (!document.hidden && st.running) { update(); lock(); } });
    if (st.running) { if (st.endAt > Date.now() - 6 * 3600 * 1000) { tick = setInterval(update, 250); update(); } else { st.running = false; st.level = 0; st.left = st.mins * 60; } }
    paint();
  }

  // ---------------------------------------------------------------- 邊池計算器
  // <pots> players：每人這手牌一共放進去多少（put）、有沒有棄牌（folded）、攤牌名次（rank，1 最大，0 沒定）
  // 返回主池和各個邊池：金額、誰有資格贏
  function sidePots(players) {
    const levels = [...new Set(players.filter((p) => !p.folded && p.put > 0).map((p) => p.put))].sort((a, b) => a - b);
    const pots = [];
    let prev = 0;
    for (const L of levels) {
      let amount = 0;
      const elig = [];
      players.forEach((p, i) => { amount += Math.max(0, Math.min(p.put, L) - prev); if (!p.folded && p.put >= L) elig.push(i); });
      if (amount > 0) pots.push({ amount, elig });
      prev = L;
    }
    // 棄牌的人放得比所有沒棄牌的人都多的那部分，算進最後一個池
    let extra = 0;
    for (const p of players) extra += Math.max(0, p.put - prev);
    if (extra > 0 && pots.length) pots[pots.length - 1].amount += extra;
    return pots;
  }
  // 按名次分：名次數字小的牌大，名次相同平分；除不盡的零頭按列表順序一人一個
  function potPayouts(players, pots) {
    const won = players.map(() => 0);
    let open = 0, odd = false;
    for (const pot of pots) {
      if (pot.elig.length === 1) { won[pot.elig[0]] += pot.amount; pot.winners = pot.elig; continue; }
      if (pot.elig.some((i) => !(players[i].rank > 0))) { open++; pot.winners = null; continue; }
      const best = Math.min(...pot.elig.map((i) => players[i].rank));
      const w = pot.elig.filter((i) => players[i].rank === best);
      const share = Math.floor(pot.amount / w.length);
      let rem = pot.amount - share * w.length;
      if (rem > 0) odd = true;
      for (const i of w) { won[i] += share + (rem > 0 ? 1 : 0); if (rem > 0) rem--; }
      pot.winners = w;
    }
    return { won, open, odd };
  }
  // </pots>

  function sidePotTool(root) {
    const MAXP = 9;
    const blank = (n) => ({ name: T('Player ', '玩家 ') + n, put: 0, folded: false, rank: 0 });
    const def = () => [500, 1500, 1500].map((put, i) => Object.assign(blank(i + 1), { put }));
    let ps = def();
    const ord = (n) => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
    const nm = (i) => ps[i].name.trim() || T('Player ', '玩家 ') + (i + 1);
    const join = (ids) => ids.map(nm).join(T(', ', '、'));
    const list = h('div', { class: 't-plist' });
    const outPots = h('div', { class: 't-pots' });
    const outPay = h('div', { class: 't-pay' });
    const status = h('p', { class: 't-status', 'aria-live': 'polite' });
    const addBtn = h('button', { type: 'button', class: 't-btn', text: T('Add a player', '加一個人'), onclick: () => { if (ps.length < MAXP) { ps.push(blank(ps.length + 1)); draw(); } } });
    const resetBtn = h('button', { type: 'button', class: 't-btn', text: T('Reset', '重置'), onclick: () => { ps = def(); draw(); } });
    root.append(list, h('div', { class: 't-ctrl l' }, [addBtn, resetBtn]), outPots, outPay, status);

    function calc() {
      const pots = sidePots(ps);
      outPots.textContent = '';
      outPay.textContent = '';
      const total = ps.reduce((s, p) => s + p.put, 0);
      if (!pots.length) { status.textContent = T('Enter how many chips each player put into the pot during this hand.', '填上每個人這手牌一共放進底池多少籌碼。'); return; }
      const res = potPayouts(ps, pots);
      let side = 0;
      pots.forEach((pot, k) => {
        const solo = pot.elig.length === 1;
        const sideNo = !(solo && pots.length > 1) && k > 0 ? ++side : 0;
        const title = solo && pots.length > 1 ? T('Not called', '沒人跟的部分') : k === 0 ? T('Main pot', '主池') : T('Side pot ' + sideNo, '邊池 ' + sideNo);
        const who = solo ? T('Goes to ' + nm(pot.elig[0]) + ' without a showdown', '不用比牌，直接歸' + nm(pot.elig[0]))
          : T('Can be won by: ', '有資格贏的人：') + join(pot.elig);
        const win = !solo && pot.winners ? h('span', { class: 't-sub t-win', text: (pot.winners.length > 1 ? T('Split between ', '平分：') : T('Won by ', '贏家：')) + join(pot.winners) }) : null;
        outPots.append(h('div', { class: 't-pot' + (solo ? ' solo' : '') }, [h('b', { text: title }), h('span', { class: 't-pct', text: num(pot.amount) }), h('span', { class: 't-sub', text: who }), win]));
      });
      const anyRank = ps.some((p) => p.rank > 0);
      if (anyRank || pots.some((p) => p.elig.length === 1)) {
        const rows = ps.map((p, i) => {
          const net = res.won[i] - p.put;
          return h('tr', {}, [h('td', { text: nm(i) + (p.folded ? T(' (folded)', '（已棄牌）') : '') }), h('td', { text: num(p.put) }), h('td', { text: res.open && !p.folded ? (res.won[i] ? num(res.won[i]) + ' +' : '…') : num(res.won[i]) }), h('td', { text: res.open && !p.folded ? '…' : (net > 0 ? '+' : net < 0 ? '−' : '') + num(Math.abs(net)) })]);
        });
        outPay.append(h('div', { class: 'table-wrap' }, h('table', { style: 'min-width:0' }, [
          h('thead', {}, h('tr', {}, [h('th', { text: T('Player', '玩家') }), h('th', { text: T('Put in', '放進去') }), h('th', { text: T('Gets back', '拿回') }), h('th', { text: T('Net', '淨輸贏') })])),
          h('tbody', {}, rows),
        ])));
      }
      const live = ps.filter((p) => !p.folded && p.put > 0).length;
      status.textContent = T('Total in the middle: ' + num(total) + '. ', '底池合計 ' + num(total) + '。')
        + (live < 2 ? '' : res.open ? T('Set a showdown rank for every player still in to see who gets what. Give tied hands the same rank.', '給每個沒棄牌的人選一個攤牌名次，就能看到每人拿回多少。牌一樣大的選同一個名次。')
          : T('Every pot is settled.', '每個池都分完了。') + (res.odd ? T(' An odd chip that cannot be split goes to the earlier player in this list; at a real table it goes to the first player left of the button.', ' 除不盡的零頭給了列表裡靠前的人；牌桌上一般給莊位左手邊的第一個人。') : ''));
    }

    function draw() {
      list.textContent = '';
      ps.forEach((p, i) => {
        const name = h('input', { type: 'text', id: 'sp-n' + i, value: p.name, maxlength: '14', autocomplete: 'off', oninput: (e) => { p.name = e.target.value; calc(); } });
        const put = h('input', { type: 'number', id: 'sp-c' + i, inputmode: 'numeric', min: '0', step: '1', value: String(p.put), oninput: (e) => { p.put = Math.max(0, Math.floor(+e.target.value || 0)); calc(); } });
        const rank = h('select', { id: 'sp-r' + i, onchange: (e) => { p.rank = +e.target.value; calc(); } }, [
          h('option', { value: '0', text: T('Not set', '未定') }),
          ...ps.map((_, k) => h('option', { value: String(k + 1), text: T(k === 0 ? 'Best hand' : ord(k + 1) + ' best', k === 0 ? '牌最大' : '第 ' + (k + 1) + ' 大') })),
        ]);
        if (p.rank > ps.length) p.rank = 0;
        rank.value = String(p.rank);
        rank.disabled = p.folded;
        const fold = h('input', { type: 'checkbox', id: 'sp-f' + i, onchange: (e) => { p.folded = e.target.checked; if (p.folded) p.rank = 0; draw(); } });
        fold.checked = p.folded;
        const x = h('button', { type: 'button', class: 't-x', 'aria-label': T('Remove ' + nm(i), '刪掉' + nm(i)), text: '×', onclick: () => { if (ps.length > 2) { ps.splice(i, 1); draw(); } } });
        x.disabled = ps.length <= 2;
        list.append(h('div', { class: 't-prow' + (p.folded ? ' off' : '') }, [
          h('div', { class: 't-field' }, [h('label', { for: name.id, text: T('Player', '玩家') }), name]),
          h('div', { class: 't-field' }, [h('label', { for: put.id, text: T('Chips put in', '放進去的籌碼') }), put]),
          h('div', { class: 't-field' }, [h('label', { for: rank.id, text: T('Showdown rank', '攤牌名次') }), rank]),
          h('label', { class: 't-check', for: fold.id }, [fold, T('Folded', '已棄牌')]),
          x,
        ]));
      });
      addBtn.disabled = ps.length >= MAXP;
      calc();
    }
    draw();
  }

  const TOOLS = { odds: oddsTool, potodds: potTool, timer: timerTool, sidepot: sidePotTool };
  const boot = () => document.querySelectorAll('.tool[data-tool]').forEach((el) => { const f = TOOLS[el.dataset.tool]; if (f && !el.dataset.ready) { el.dataset.ready = '1'; el.textContent = ''; f(el); } });
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot(); }
})();
