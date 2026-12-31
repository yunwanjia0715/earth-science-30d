(function () {
  'use strict';

  const D = window.EARTH_DATA;
  if (!D) {
    document.body.innerHTML = '<p style="padding:24px">题库数据没有加载出来。</p>';
    return;
  }

  const DAYS = 30;
  const TYPE_LABEL = { fill: '填空', choice: '选择', tf: '判断', terms: '名词解释', figure: '看图' };
  const STORAGE_KEY = 'earth-science-30d-state-v1';
  const all = [];
  const byId = {};

  function addGroup(type, list, convert) {
    list.forEach(function (item, i) {
      const q = convert(item);
      q.type = type;
      q.qid = item.id;
      q.day = i % DAYS;
      q.order = i;
      all.push(q);
      byId[q.qid] = q;
    });
  }

  addGroup('fill', D.fill, function (q) {
    return { id: q.id, part: q.part, num: q.num, stem: q.stem, answers: q.answers };
  });
  addGroup('choice', D.choice, function (q) {
    return { id: q.id, part: q.part, num: q.num, stem: q.stem, options: q.options, answer: q.answer };
  });
  addGroup('tf', D.tf, function (q) {
    return { id: q.id, part: q.part, num: q.num, stem: q.stem, answer: q.answer };
  });
  addGroup('terms', D.terms, function (q) {
    return { id: q.id, term: q.term, definition: q.definition };
  });
  addGroup('figure', D.figures, function (q) {
    return { id: q.id, title: q.title, question: q.question, image: q.image, labels: q.labels, answers: q.answers, source: q.source };
  });

  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, seed) {
    const rand = mulberry32(seed);
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  const dayPlans = [];
  for (let d = 0; d < DAYS; d++) dayPlans[d] = [];
  all.forEach(function (q) { dayPlans[q.day].push(q); });
  dayPlans.forEach(function (arr, d) { shuffle(arr, 0x51ED270B + d * 7919); });

  function dateString(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }
  function todayDate() { return dateString(new Date()); }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s && typeof s === 'object') {
          s.done = s.done || {};
          return s;
        }
      }
    } catch (e) {}
    return { done: {}, day: 1, index: 0, started: todayDate() };
  }
  const state = loadState();
  if (!state.started) state.started = todayDate();
  if (!state.day) state.day = 1;
  if (state.day < 1 || state.day > DAYS) state.day = 1;
  if (typeof state.index !== 'number') state.index = 0;
  if (!state.done) state.done = {};

  function todayIndex() {
    const start = new Date(state.started + 'T00:00:00');
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    start.setHours(0, 0, 0, 0);
    const diff = Math.floor((now.getTime() - start.getTime()) / 86400000);
    return Math.max(0, Math.min(DAYS - 1, diff));
  }
  const todayDay = todayIndex() + 1;

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }
  function planOf(day) { return dayPlans[day - 1] || []; }
  function doneCountIn(plan) {
    return plan.reduce(function (n, q) { return n + (state.done[q.qid] ? 1 : 0); }, 0);
  }
  function allStats() {
    let done = 0, judged = 0, correct = 0;
    all.forEach(function (q) {
      const rec = state.done[q.qid];
      if (!rec) return;
      done++;
      if (typeof rec.correct === 'boolean') {
        judged++;
        if (rec.correct) correct++;
      }
    });
    const days = dayPlans.filter(function (p) { return p.length && doneCountIn(p) === p.length; }).length;
    return { done: done, judged: judged, correct: correct, days: days };
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function normalize(s) {
    return String(s == null ? '' : s)
      .toLowerCase()
      .replace(/\s+/g, '')
      .replace(/[，。；、：,.!！?？"'“”‘’（）()【】\[\]]/g, '')
      .replace(/％/g, '%').replace(/＞/g, '>').replace(/＜/g, '<');
  }
  function matchAnswer(user, answer) {
    const u = normalize(user);
    if (!u) return false;
    const parts = String(answer).split(/[\/／]/).map(normalize);
    if (parts.indexOf(u) !== -1) return true;
    for (let i = 0; i < parts.length; i++) {
      const stripped = parts[i].replace(/^[0-9①②③④⑤⑥⑦⑧⑨⑩a-zA-Z]+/, '');
      if (stripped && u === stripped) return true;
    }
    return false;
  }
  function promptTitle(q) {
    if (q.type === 'terms') return q.term;
    if (q.type === 'figure') return q.title;
    return '第 ' + q.num + ' 题';
  }
  function promptContext(q) {
    if (q.type === 'terms') return '名词解释';
    if (q.type === 'figure') return q.source || '读图题';
    return q.part || '';
  }
  function typeLabel(q) { return TYPE_LABEL[q.type] || '题目'; }

  const $ = function (id) { return document.getElementById(id); };
  const modal = $('modal');
  const modalTitle = $('modalTitle');
  const modalSub = $('modalSub');
  const modalBody = $('modalBody');
  const modalNext = $('modalNext');
  const modalStay = $('modalStay');
  const toastEl = $('toast');

  let toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1900);
  }

  function answerBlockHtml(q, rec) {
    let body = '';
    if (q.type === 'fill') {
      body = '<ol class="ans-list">' + q.answers.map(function (a, i) {
        return '<li><span class="ans-label">' + (i + 1) + '.</span>' + esc(a) + '</li>';
      }).join('') + '</ol>';
    } else if (q.type === 'choice') {
      body = '<div class="ref-answer"><b>' + esc(q.answer) + '</b>. ' + esc(q.options[q.answer] || '') + '</div>';
    } else if (q.type === 'tf') {
      body = '<div class="ref-answer">' + (q.answer ? '正确（√）' : '错误（×）') + '</div>';
    } else if (q.type === 'terms') {
      body = '<div class="ref-answer">' + esc(q.definition) + '</div>';
    } else if (q.type === 'figure') {
      body = '<ul class="ans-list">' + q.labels.map(function (label, i) {
        return '<li><span class="ans-label">' + esc(label) + '</span>' + esc(q.answers[i] || '') + '</li>';
      }).join('') + '</ul>';
    }
    return '<div class="answer-box"><h4>正确答案</h4>' + body + '</div>';
  }

  function userAnswerText(q, user) {
    if (user == null) return '';
    if (q.type === 'fill') {
      return user.map(function (v, i) { return '第' + (i + 1) + '空：' + (v || '（空）'); }).join('；');
    }
    if (q.type === 'choice') {
      return user ? (user + '. ' + (q.options[user] || '')) : '（未选择）';
    }
    if (q.type === 'tf') return user === 'true' || user === true ? '正确（√）' : '错误（×）';
    if (q.type === 'terms') return user || '（未填写）';
    if (q.type === 'figure') return q.labels.map(function (label, i) {
      return label + '：' + ((user && user[i]) || '（空）');
    }).join('；');
    return '';
  }

  function makeStem(q, review) {
    const stem = document.createElement('div');
    stem.className = 'stem';
    const parts = q.stem.split('{{}}');
    parts.forEach(function (part, i) {
      stem.appendChild(document.createTextNode(part));
      if (i < parts.length - 1) {
        if (review) {
          const ans = document.createElement('span');
          ans.className = 'blank-answer';
          ans.textContent = q.answers[i] || '';
          stem.appendChild(ans);
        } else {
          const input = document.createElement('input');
          input.type = 'text';
          input.className = 'blank-input';
          input.dataset.blank = String(i);
          input.autocomplete = 'off';
          input.spellcheck = false;
          input.setAttribute('aria-label', '第' + (i + 1) + '空');
          const len = (q.answers[i] || '').length;
          input.style.width = Math.max(4.2, Math.min(14, len * 1.05 + 2.2)) + 'em';
          stem.appendChild(input);
        }
      }
    });
    return stem;
  }

  function figureImage(q) {
    const wrap = document.createElement('div');
    wrap.className = 'fig-wrap';
    const a = document.createElement('a');
    a.className = 'fig-link';
    a.href = 'figs/' + q.image;
    a.target = '_blank';
    a.rel = 'noopener';
    const img = document.createElement('img');
    img.src = 'figs/' + q.image;
    img.alt = q.title;
    img.loading = 'lazy';
    a.appendChild(img);
    wrap.appendChild(a);
    return wrap;
  }

  function figurePrompt(q, review, noRows) {
    const box = document.createElement('div');
    const question = document.createElement('div');
    question.className = 'stem';
    question.textContent = q.question;
    box.appendChild(question);
    box.appendChild(figureImage(q));
    if (review) {
      if (!noRows) {
        const ans = document.createElement('div');
        ans.className = 'fig-rows';
        q.labels.forEach(function (label, i) {
          const row = document.createElement('div');
          row.className = 'fig-row';
          row.innerHTML = '<label>' + esc(label) + '</label><div class="ref-answer">' + esc(q.answers[i] || '') + '</div>';
          ans.appendChild(row);
        });
        box.appendChild(ans);
      }
    } else {
      const rows = document.createElement('div');
      rows.className = 'fig-rows';
      q.labels.forEach(function (label, i) {
        const row = document.createElement('div');
        row.className = 'fig-row';
        const lab = document.createElement('label');
        lab.textContent = label;
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'blank-input';
        input.dataset.fig = String(i);
        input.autocomplete = 'off';
        input.spellcheck = false;
        input.setAttribute('aria-label', label);
        row.appendChild(lab);
        row.appendChild(input);
        rows.appendChild(row);
      });
      box.appendChild(rows);
    }
    return box;
  }

  function readUser(q, form) {
    if (q.type === 'fill') {
      return Array.prototype.map.call(form.querySelectorAll('input[data-blank]'), function (x) { return x.value.trim(); });
    }
    if (q.type === 'choice' || q.type === 'tf') {
      const checked = form.querySelector('input[name="answer"]:checked');
      return checked ? checked.value : null;
    }
    if (q.type === 'terms') {
      const t = form.querySelector('textarea');
      return t ? t.value.trim() : '';
    }
    if (q.type === 'figure') {
      return Array.prototype.map.call(form.querySelectorAll('input[data-fig]'), function (x) { return x.value.trim(); });
    }
    return null;
  }

  function evaluate(q, user) {
    if (q.type === 'fill') return user.every(function (v, i) { return matchAnswer(v, q.answers[i]); });
    if (q.type === 'choice') return user === q.answer;
    if (q.type === 'tf') return String(user) === String(q.answer);
    if (q.type === 'figure') return user.every(function (v, i) { return matchAnswer(v, q.answers[i]); });
    return null;
  }

  function formMessage(form, msg) {
    const el = form.querySelector('.form-msg');
    if (el) el.textContent = msg;
  }

  function validateForm(q, user) {
    if (q.type === 'fill') {
      if (user.some(function (v) { return !v; })) return '先把每个空都填上，再确认。';
    } else if (q.type === 'choice') {
      if (!user) return '先选一个选项，再确认。';
    } else if (q.type === 'tf') {
      if (user === null) return '先判断对错，再确认。';
    } else if (q.type === 'terms') {
      if (!user) return '先写一两句自己的理解，再确认。';
    } else if (q.type === 'figure') {
      if (user.some(function (v) { return !v; })) return '把图里的空格都填上，再确认。';
    }
    return '';
  }

  function makeForm(q) {
    const form = document.createElement('form');
    form.noValidate = true;

    if (q.type === 'fill') {
      form.appendChild(makeStem(q, false));
    } else if (q.type === 'choice') {
      const stem = document.createElement('div');
      stem.className = 'stem';
      stem.textContent = q.stem;
      form.appendChild(stem);
      const grid = document.createElement('div');
      grid.className = 'opt-grid';
      Object.keys(q.options).forEach(function (key) {
        const label = document.createElement('label');
        label.className = 'option';
        label.innerHTML = '<input type="radio" name="answer" value="' + esc(key) + '"><span class="mark">' + esc(key) + '</span><span class="opt-text">' + esc(q.options[key]) + '</span>';
        grid.appendChild(label);
      });
      form.appendChild(grid);
    } else if (q.type === 'tf') {
      const stem = document.createElement('div');
      stem.className = 'stem';
      stem.textContent = q.stem;
      form.appendChild(stem);
      const grid = document.createElement('div');
      grid.className = 'tf-grid';
      [['true', '√', '正确'], ['false', '×', '错误']].forEach(function (item) {
        const label = document.createElement('label');
        label.className = 'option';
        label.innerHTML = '<input type="radio" name="answer" value="' + item[0] + '"><span class="mark">' + item[1] + '</span><span class="opt-text">' + item[2] + '</span>';
        grid.appendChild(label);
      });
      form.appendChild(grid);
    } else if (q.type === 'terms') {
      const wrap = document.createElement('div');
      wrap.className = 'term-wrap';
      const ta = document.createElement('textarea');
      ta.className = 'term-textarea';
      ta.placeholder = '用自己的话写一遍……';
      ta.spellcheck = false;
      wrap.appendChild(ta);
      form.appendChild(wrap);
    } else if (q.type === 'figure') {
      form.appendChild(figurePrompt(q, false));
    }

    const hint = document.createElement('p');
    hint.className = 'hint';
    hint.textContent = q.type === 'terms' ? '名词解释按自己的理解写；确认后会弹出参考答案。' : '先作答，再点确认；答案会弹出来。';
    form.appendChild(hint);

    const msg = document.createElement('p');
    msg.className = 'form-msg';
    form.appendChild(msg);

    const actions = document.createElement('div');
    actions.className = 'actions';
    const ok = document.createElement('button');
    ok.type = 'submit';
    ok.className = 'btn primary';
    ok.textContent = '确认答案';
    actions.appendChild(ok);
    const reveal = document.createElement('button');
    reveal.type = 'button';
    reveal.className = 'btn link';
    reveal.textContent = '不会，直接看答案';
    reveal.addEventListener('click', function () { submitAnswer(q, true, form); });
    actions.appendChild(reveal);
    form.appendChild(actions);

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      submitAnswer(q, false, form);
    });
    return form;
  }

  function renderReview(q, rec) {
    const box = document.createElement('div');
    let cls = 'seen';
    let label = '已确认，按参考答案自评';
    if (rec.correct === true) { cls = 'ok'; label = '答对了'; }
    else if (rec.correct === false) { cls = 'bad'; label = '答错了'; }
    else if (rec.revealed) { label = '已查看答案'; }

    const banner = document.createElement('div');
    banner.className = 'review-banner ' + cls;
    banner.textContent = label;
    box.appendChild(banner);

    if (q.type === 'fill') {
      box.appendChild(makeStem(q, true));
    } else if (q.type === 'choice' || q.type === 'tf') {
      const stem = document.createElement('div');
      stem.className = 'stem';
      stem.textContent = q.stem;
      box.appendChild(stem);
    } else if (q.type === 'figure') {
      box.appendChild(figurePrompt(q, true, true));
    }

    const answer = document.createElement('div');
    answer.innerHTML = answerBlockHtml(q, rec);
    box.appendChild(answer);

    if (rec.user != null) {
      const ua = document.createElement('p');
      ua.className = 'user-answer';
      ua.innerHTML = '你的作答：<b>' + esc(userAnswerText(q, rec.user)) + '</b>';
      box.appendChild(ua);
    }

    const actions = document.createElement('div');
    actions.className = 'actions';
    const redo = document.createElement('button');
    redo.type = 'button';
    redo.className = 'btn ghost';
    redo.textContent = '重做本题';
    redo.addEventListener('click', function () {
      delete state.done[q.qid];
      save();
      renderAll();
      scrollQuestionIntoView();
    });
    actions.appendChild(redo);

    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'btn light';
    next.textContent = '下一题';
    next.addEventListener('click', goNext);
    actions.appendChild(next);
    box.appendChild(actions);
    return box;
  }

  function submitAnswer(q, reveal, form) {
    const user = readUser(q, form);
    if (!reveal) {
      const err = validateForm(q, user);
      if (err) { formMessage(form, err); return; }
    }
    let correct = null;
    if (!reveal && q.type !== 'terms') correct = evaluate(q, user);
    const rec = {
      correct: reveal ? null : (q.type === 'terms' ? null : correct),
      user: user,
      revealed: !!reveal,
      ts: Date.now()
    };
    state.done[q.qid] = rec;
    save();
    renderAll();
    openModal(q, rec);
  }

  function modalTitleText(q, rec) {
    if (q.type === 'terms' || rec.revealed) return { text: '参考答案', cls: 'seen' };
    if (rec.correct === true) return { text: '答对了', cls: 'ok' };
    if (rec.correct === false) return { text: '答错了', cls: 'bad' };
    return { text: '参考答案', cls: 'seen' };
  }

  function openModal(q, rec) {
    const t = modalTitleText(q, rec);
    modalTitle.textContent = t.text;
    modalTitle.className = 'modal-title ' + t.cls;
    if (q.type === 'terms') modalSub.textContent = '名词解释按参考答案自评，不算自动判分。';
    else if (rec.revealed) modalSub.textContent = '你没有作答，直接查看了答案。';
    else modalSub.textContent = promptContext(q);

    modalBody.innerHTML = answerBlockHtml(q, rec);
    if (rec.user != null) {
      const ua = document.createElement('p');
      ua.className = 'user-answer';
      ua.innerHTML = '你的作答：<b>' + esc(userAnswerText(q, rec.user)) + '</b>';
      modalBody.appendChild(ua);
    }
    modalNext.textContent = state.index < planOf(state.day).length - 1 ? '下一题' : '完成';
    modal.hidden = false;
    document.body.classList.add('modal-open');
    modalNext.focus();
  }

  function closeModal() {
    modal.hidden = true;
    document.body.classList.remove('modal-open');
  }

  function goNext() {
    const plan = planOf(state.day);
    if (state.index < plan.length - 1) {
      state.index++;
      save();
      renderAll();
      scrollQuestionIntoView();
      return true;
    }
    return false;
  }
  function goPrev() {
    if (state.index > 0) {
      state.index--;
      save();
      renderAll();
      scrollQuestionIntoView();
      return true;
    }
    return false;
  }
  function scrollQuestionIntoView() {
    const el = document.getElementById('questionArea');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function scrollDayIntoView() {
    const el = document.getElementById('dayHead');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderStats() {
    const s = allStats();
    $('statDone').textContent = String(s.done);
    $('statAccuracy').textContent = s.judged ? Math.round(s.correct * 100 / s.judged) + '%' : '—';
    $('statDays').textContent = String(s.days);
  }

  function renderDayStrip() {
    const strip = $('dayStrip');
    strip.innerHTML = '';
    for (let d = 1; d <= DAYS; d++) {
      const plan = planOf(d);
      const n = doneCountIn(plan);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'day-chip' + (d === state.day ? ' active' : '') + (n === plan.length && plan.length ? ' done' : '');
      btn.dataset.day = String(d);
      btn.setAttribute('aria-label', '第' + d + '天，' + n + ' / ' + plan.length + ' 题');
      btn.setAttribute('aria-pressed', d === state.day ? 'true' : 'false');
      btn.innerHTML = '<span class="n">' + d + '</span><span class="s">' + n + '/' + plan.length + '</span>';
      btn.addEventListener('click', function () { selectDay(d); });
      strip.appendChild(btn);
    }
    const active = strip.querySelector('.day-chip.active');
    if (active) active.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  function renderDayHead() {
    const head = $('dayHead');
    const plan = planOf(state.day);
    const done = doneCountIn(plan);
    const pct = plan.length ? Math.round(done * 100 / plan.length) : 0;
    const isToday = state.day === todayDay;
    let dots = '';
    plan.forEach(function (q, i) {
      const rec = state.done[q.qid];
      let cls = 'dot';
      if (rec) cls += rec.correct === true ? ' ok' : rec.correct === false ? ' bad' : ' seen';
      if (i === state.index) cls += ' current';
      dots += '<button type="button" class="' + cls + '" data-index="' + i + '" aria-label="第' + (i + 1) + '题">' + (i + 1) + '</button>';
    });
    head.innerHTML =
      '<div class="day-head-box">' +
        '<div>' +
          '<h3>第 ' + state.day + ' 天' + (isToday ? ' · 今天' : '') + '</h3>' +
          '<p class="sub">今天第 ' + todayDay + ' 天 · 每天一组，五种题型混合</p>' +
        '</div>' +
        '<div class="day-progress">' +
          '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
          '<div class="caption"><span>本日 ' + done + ' / ' + plan.length + ' 题</span><span>' + pct + '%</span></div>' +
        '</div>' +
      '</div>' +
      '<div class="dots" id="dots">' + dots + '</div>';
    Array.prototype.forEach.call(head.querySelectorAll('.dot'), function (btn) {
      btn.addEventListener('click', function () {
        state.index = Number(btn.dataset.index);
        save();
        renderDayHead();
        renderQuestion();
        scrollQuestionIntoView();
      });
    });
  }

  function renderQuestion() {
    const area = $('questionArea');
    area.innerHTML = '';
    const plan = planOf(state.day);
    if (!plan.length) {
      area.innerHTML = '<div class="empty">这一天没有题目。</div>';
      return;
    }
    if (state.index < 0) state.index = 0;
    if (state.index >= plan.length) state.index = plan.length - 1;
    const q = plan[state.index];
    const rec = state.done[q.qid];

    const card = document.createElement('article');
    card.className = 'qcard';

    const meta = document.createElement('div');
    meta.className = 'qmeta';
    meta.innerHTML =
      '<span class="badge ' + q.type + '">' + esc(typeLabel(q)) + '</span>' +
      '<span>' + esc(promptContext(q)) + '</span>' +
      '<span class="sep">/</span>' +
      '<span>' + esc(promptTitle(q)) + '</span>' +
      '<span class="qcount">' + (state.index + 1) + ' / ' + plan.length + '</span>';
    card.appendChild(meta);

    const title = document.createElement('h2');
    title.className = 'qtitle';
    title.textContent = promptTitle(q);
    card.appendChild(title);

    if (rec) {
      card.appendChild(renderReview(q, rec));
    } else {
      card.appendChild(makeForm(q));
    }

    const nav = document.createElement('div');
    nav.className = 'qnav';
    const prev = document.createElement('button');
    prev.type = 'button';
    prev.className = 'btn ghost';
    prev.textContent = '← 上一题';
    prev.disabled = state.index === 0;
    prev.addEventListener('click', goPrev);
    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'btn light';
    next.textContent = '下一题 →';
    next.disabled = state.index === plan.length - 1;
    next.addEventListener('click', function () { if (!goNext()) toast('这一天完成了。'); });
    nav.appendChild(prev);
    nav.appendChild(next);
    card.appendChild(nav);

    area.appendChild(card);
  }

  function selectDay(day) {
    state.day = Math.max(1, Math.min(DAYS, day));
    const plan = planOf(state.day);
    const firstUndone = plan.findIndex(function (q) { return !state.done[q.qid]; });
    state.index = firstUndone >= 0 ? firstUndone : 0;
    save();
    renderAll();
    scrollDayIntoView();
  }

  function renderNotes() {
    const ul = $('notesList');
    ul.innerHTML = '';
    (D.notes || []).forEach(function (note) {
      const li = document.createElement('li');
      li.textContent = note;
      ul.appendChild(li);
    });
    const note = $('readingNote');
    const count = all.length;
    note.innerHTML = '共 <strong>' + count + '</strong> 题，按 30 天均匀分配；名词解释和“直接看答案”不计入自动判分正确率。 ' +
      '<button type="button" class="btn link" id="resetBtn">重置全部进度</button>';
    const reset = document.getElementById('resetBtn');
    if (reset) {
      reset.addEventListener('click', function () {
        if (!window.confirm('确定清空全部练习记录吗？')) return;
        localStorage.removeItem(STORAGE_KEY);
        state.done = {};
        state.day = 1;
        state.index = 0;
        state.started = todayDate();
        save();
        renderAll();
        toast('进度已清空');
      });
    }
  }

  function renderAll() {
    renderStats();
    renderDayStrip();
    renderDayHead();
    renderQuestion();
  }

  function init() {
    renderNotes();
    renderAll();

    $('todayBtn').addEventListener('click', function () { selectDay(todayDay); });
    modalStay.addEventListener('click', closeModal);
    modalNext.addEventListener('click', function () {
      closeModal();
      if (!goNext()) toast('这一天完成了。');
    });
    modal.querySelector('[data-modal-close="1"]').addEventListener('click', closeModal);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !modal.hidden) closeModal();
    });
  }

  init();
})();
