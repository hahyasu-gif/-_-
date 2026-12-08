/* =========================================================
   컬러 퀘스트 - 게임 로직
   ========================================================= */
(() => {
  const $ = (s) => document.querySelector(s);
  const TIME_LIMIT = 30;
  const HINT_COST = 100; // 힌트 1번에 차감되는 별(점수)
  const STAGE_COUNT = 10; // 단원별 문제 수
  const ALL_PER_STAGE = 3; // 전체 도전: 단원마다 3문제씩 = 15문제

  /* ---------- 저장소 (사용할 수 없으면 조용히 무시) ---------- */
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  };
  // 저장 형식이 바뀌면 숫자를 올려요. 그러면 예전 입장·진행·순위 기록이 한 번 깨끗이 지워져요.
  const STORE_VERSION = 'v4';
  try {
    if (localStorage.getItem('cq_ver') !== STORE_VERSION) {
      Object.keys(localStorage).filter((k) => k.startsWith('cq_')).forEach((k) => localStorage.removeItem(k));
      localStorage.setItem('cq_ver', STORE_VERSION);
    }
  } catch {}

  /* ---------- 효과음 ---------- */
  let actx = null;
  function beep(freqs, dur = 0.12, type = 'sine', vol = 0.15) {
    if (!$('#soundToggle').checked) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      freqs.forEach((f, i) => {
        const o = actx.createOscillator(); const g = actx.createGain();
        o.type = type; o.frequency.value = f;
        const t = actx.currentTime + i * dur;
        g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur);
      });
    } catch {}
  }
  const sfx = {
    ok: () => beep([660, 880], 0.1, 'triangle'),
    no: () => beep([392, 370, 349, 311], 0.2, 'sawtooth', 0.06),
    tick: () => beep([1000], 0.04, 'square', 0.04),
    win: () => beep([523, 659, 784, 1046], 0.13, 'triangle'),
  };

  /* ---------- 유틸 ---------- */
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const stageOf = (id) => STAGES.find((s) => s.id === id);
  function show(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    $('#' + id).classList.add('active');
    window.scrollTo(0, 0);
  }
  function optText(o) {
    if (typeof o === 'string') return o;
    if (o.sign) return o.t || '비상구 표지판';
    return o.t;
  }

  function setProgress(r) {
    $('#progressBar').style.width = `${r * 100}%`;
    $('#runner').style.left = `${r * 100}%`;
  }
  function burst(el) {
    const marks = ['♥', '★', '✦', '♥', '★', '●', '✿', '♥'];
    const cols = ['#ff6f91', '#ffc93c', '#33c7a2', '#5ab4ff', '#a98bff'];
    marks.forEach((m, k) => {
      const sp = document.createElement('span');
      sp.className = 'spark'; sp.textContent = m;
      const ang = (k / marks.length) * Math.PI * 2;
      sp.style.cssText = `--x:${Math.cos(ang) * 70}px;--y:${Math.sin(ang) * 50 - 20}px;color:${cols[k % cols.length]}`;
      el.appendChild(sp); setTimeout(() => sp.remove(), 900);
    });
  }
  const TALK = ['안녕! 나는 화가 방울이야 🎨', '색의 3속성은 색상·명도·채도!', '빛은 섞을수록 밝아져 ✨', '물감은 섞을수록 어두워져~', '노랑 + 검정 = 최고의 명시성!', '빨강의 보색은 청록이야 💚', '같이 색채 마스터가 되자!', '간지러워~ 히히 😆'];
  let talkI = 0;
  function talk() {
    const b = $('#bubble'); talkI = (talkI + 1) % TALK.length;
    b.textContent = TALK[talkI]; b.classList.remove('say'); void b.offsetWidth; b.classList.add('say');
    const m = $('#heroMascot'); m.classList.remove('boing'); void m.offsetWidth; m.classList.add('boing');
    beep([700 + Math.random() * 300], 0.08, 'triangle', 0.08);
  }

  function callout(c) {
    const words = { 2: '좋아요!', 3: '말랑말랑!', 4: '반짝반짝!', 5: '꿀맛 정답!' };
    const el = $('#callout');
    el.textContent = c >= 6 ? '색깔 폭발!!' : words[c];
    el.style.setProperty('--cc', ['#ff6f91', '#ff9f5a', '#f2b200', '#33c7a2', '#5ab4ff', '#a35cff'][c % 6]);
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  }

  /* ---------- 롤리 (반응 캐릭터) ---------- */
  const BUDDY = `<svg class="buddy-svg" viewBox="0 0 160 200" aria-hidden="true">
    <defs><radialGradient id="lolG" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#fff4f9"/><stop offset=".35" stop-color="#ff9cc2"/><stop offset="1" stop-color="#ff4f86"/></radialGradient></defs>
    <ellipse class="shadow" cx="80" cy="193" rx="34" ry="6" fill="rgba(45,42,74,.16)"/>
    <g class="whole">
      <rect x="72" y="120" width="16" height="58" rx="8" fill="#fff" stroke="#f2a6c4" stroke-width="3"/>
      <path d="M74 132l12 7M74 148l12 7M74 164l12 7" stroke="#ff8fb1" stroke-width="4" stroke-linecap="round"/>
      <ellipse cx="67" cy="182" rx="12" ry="7.5" fill="#ff6f91" stroke="#fff" stroke-width="3"/>
      <ellipse cx="93" cy="182" rx="12" ry="7.5" fill="#ff6f91" stroke="#fff" stroke-width="3"/>
      <g class="arm armL"><path d="M72 142L50 162" stroke="#f2a6c4" stroke-width="11" stroke-linecap="round"/><path d="M72 142L50 162" stroke="#fff" stroke-width="5" stroke-linecap="round"/><circle cx="50" cy="162" r="8" fill="#fff" stroke="#f2a6c4" stroke-width="3"/></g>
      <g class="arm armR"><path d="M88 142L110 162" stroke="#f2a6c4" stroke-width="11" stroke-linecap="round"/><path d="M88 142L110 162" stroke="#fff" stroke-width="5" stroke-linecap="round"/><circle cx="110" cy="162" r="8" fill="#fff" stroke="#f2a6c4" stroke-width="3"/></g>
      <g class="head">
        <circle cx="80" cy="70" r="54" fill="url(#lolG)" stroke="#fff" stroke-width="6"/>
        <path d="M80 70m0-7a7 7 0 1 1-7 7a14 14 0 1 1 14 14a23 23 0 1 1-23-23a33 33 0 1 1 33 33a43 43 0 1 1-43-43" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" opacity=".32"/>
        <ellipse cx="56" cy="40" rx="13" ry="7" fill="#fff" opacity=".75" transform="rotate(-30 56 40)"/>
        <ellipse cx="50" cy="86" rx="8" ry="5" fill="#ff5d8f" opacity=".55"/><ellipse cx="110" cy="86" rx="8" ry="5" fill="#ff5d8f" opacity=".55"/>
        <g class="e-normal"><circle cx="62" cy="70" r="7.5" fill="#2d2a4a"/><circle cx="98" cy="70" r="7.5" fill="#2d2a4a"/><circle cx="64.5" cy="67" r="2.6" fill="#fff"/><circle cx="100.5" cy="67" r="2.6" fill="#fff"/></g>
        <g class="e-happy" fill="none" stroke="#2d2a4a" stroke-width="5" stroke-linecap="round"><path d="M53 73q9-12 18 0"/><path d="M89 73q9-12 18 0"/></g>
        <g class="e-wink"><path d="M54 63l14 7l-14 7" fill="none" stroke="#2d2a4a" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="98" cy="70" r="7.5" fill="#2d2a4a"/><circle cx="100.5" cy="67" r="2.6" fill="#fff"/></g>
        <path class="m-normal" d="M70 88q10 10 20 0" fill="none" stroke="#2d2a4a" stroke-width="4.5" stroke-linecap="round"/>
        <g class="m-happy"><path d="M63 85q17 28 34 0z" fill="#2d2a4a" stroke="#2d2a4a" stroke-width="3" stroke-linejoin="round"/><ellipse cx="80" cy="97" rx="8" ry="5" fill="#ff7aa2"/></g>
        <g class="m-tease"><path d="M69 89q11 6 22 0" fill="none" stroke="#2d2a4a" stroke-width="4.5" stroke-linecap="round"/><path d="M75 91q0 15 8 15q8 0 7-14" fill="#ff5d8f" stroke="#2d2a4a" stroke-width="3" stroke-linejoin="round"/><path d="M82.5 94v8" stroke="#c9306a" stroke-width="2" stroke-linecap="round"/></g>
      </g>
      <g class="fx-yay" font-size="20" fill="#ffc93c" stroke="#fff" stroke-width="2" paint-order="stroke"><text x="8" y="34">★</text><text x="136" y="26">★</text><text x="140" y="96">✦</text><text x="4" y="104">✦</text></g>
      <g class="fx-boo" font-family="Jua, sans-serif" font-size="20" fill="#8a5cff" stroke="#fff" stroke-width="3" paint-order="stroke"><text x="118" y="22">ㅋㅋ</text><text x="2" y="30">메롱~</text></g>
    </g>
  </svg>`;
  document.querySelectorAll('.buddy').forEach((b, i) => { b.innerHTML = BUDDY.replace(/lolG/g, `lolG${i}`); });
  function react(buddy, say, ok) {
    buddy.classList.remove('yay', 'boo'); say.classList.remove('yay', 'boo');
    void buddy.offsetWidth;
    buddy.classList.add(ok ? 'yay' : 'boo'); say.classList.add(ok ? 'yay' : 'boo');
    say.textContent = ok ? 'Congratulations!' : 'Fail!';
  }

  /* ---------- 상태 ---------- */
  const S = { mode: null, stageId: null, list: [], idx: 0, score: 0, combo: 0, maxCombo: 0, correct: 0, wrong: [], hinted: -1, timer: null, left: 0, locked: false, cur: null };

  /* ---------- 홈 ---------- */
  /* ---------- 캔디 로드 (레벨 지도) ---------- */
  const CANDY = { 1: ['#ff8fb1', '#e83e75'], 2: ['#ffc07a', '#f07b1d'], 3: ['#ffe066', '#e9a800'], 4: ['#7ee8c4', '#1fae84'], 5: ['#8cc8ff', '#2f82e0'] };
  const starsFor = (acc) => (acc >= 90 ? 3 : acc >= 70 ? 2 : 1);
  const getProg = (label) => (label && store.get('cq_prog', {})[label]) || {};
  // 별 3개를 받아야 다음 스테이지가 열려요
  const isPerfect = (prog, id) => ((prog[id] || {}).stars || 0) >= 3;
  const isUnlocked = (prog, id) => id === 1 || isPerfect(prog, id - 1);
  // 숫자 뒤 조사: 1·3(일·삼) → 이/으로, 2·4·5(이·사·오) → 가/로
  const iga = (n) => ([1, 3, 6, 7, 8].includes(n % 10) || n % 10 === 0 ? '이' : '가');
  const ro = (n) => ([3, 6, 0].includes(n % 10) ? '으로' : '로');
  // 풀이 시간 표시 (문제를 보고 답을 고르기까지 걸린 시간만 잼)
  function fmtTime(ms, long) {
    const t = Math.max(0, Math.round(ms / 100)) / 10; const m = Math.floor(t / 60); const s = t - m * 60;
    if (long) return m ? `${m}분 ${s.toFixed(1)}초` : `${s.toFixed(1)}초`;
    return `${m}:${s.toFixed(1).padStart(4, '0')}`;
  }
  /* ---------- 캔디 로드 꾸미기: 풍경 + 롤리 친구들 ---------- */
  const LOLLY_COLORS = {
    pink: ['#fff4f9', '#ff9cc2', '#ff4f86', '#ff6f91'],
    mint: ['#effff8', '#8fe8c8', '#18a57c', '#33c7a2'],
    sky: ['#f2f9ff', '#9fd3ff', '#2f7fe0', '#5ab4ff'],
    lemon: ['#fffbe6', '#ffe27a', '#e6a200', '#ffc93c'],
    lilac: ['#f7f2ff', '#cdb8ff', '#7b4dff', '#a98bff'],
    peach: ['#fff6ef', '#ffc59e', '#f0762d', '#ff9f5a'],
  };
  const LOLLY_TALK = ['화이팅!', '별 3개 가자!', '틀려도 괜찮아~', '색채 마스터!', '나 잡아 봐라~', '왕관까지 가자!', '보색은 정반대!', '명도는 밝기야!'];
  let lollyUid = 0;
  function lollySvg(colorKey) {
    const c = LOLLY_COLORS[colorKey]; const id = `ml${lollyUid++}`;
    return BUDDY.replace(/lolG/g, id).replace('#fff4f9', c[0]).replace('#ff9cc2', c[1]).replace('#ff4f86', c[2])
      .replace(/#ff6f91/g, c[3]).replace('#ff8fb1', c[3]);
  }
  function mapScene(pts, H) {
    const mids = pts.slice(0, -1).map((p, i) => (p[1] + pts[i + 1][1]) / 2);
    const crown = pts[pts.length - 1];
    // 롤리 친구들: 길 사이 빈 곳에 서로 다른 색과 동작으로
    const friends = [
      { x: 86, y: mids[0], c: 'pink', pose: 'wave' },
      { x: 13, y: mids[1], c: 'mint', pose: 'dance' },
      { x: 87, y: mids[2], c: 'lemon', pose: 'jump' },
      { x: 13, y: mids[3], c: 'sky', pose: 'wave' },
      { x: 86, y: mids[4], c: 'lilac', pose: 'tease', say: '여기까지 와 봐~' },
      { x: 16, y: crown[1] - 92, c: 'peach', pose: 'jump' },
    ];
    // 나무와 막대사탕: 롤리 반대편 가장자리
    const props = [
      `<i class="ctree" style="left:4%;top:${mids[0] - 40}px;--t:#ffb3d6;--t2:#ffd6ea"></i>`,
      `<i class="lolly" style="right:5%;top:${mids[1] - 46}px;--a:#ff8fb1"></i>`,
      `<i class="ctree" style="left:3%;top:${mids[2] - 44}px;--t:#9fd3ff;--t2:#d4ecff"></i>`,
      `<i class="lolly" style="right:5%;top:${mids[3] - 46}px;--a:#7ee8c4"></i>`,
      `<i class="ctree" style="left:4%;top:${mids[4] - 40}px;--t:#cdb8ff;--t2:#ebe2ff"></i>`,
      `<i class="lolly" style="right:4%;top:${crown[1] - 120}px;--a:#ffc07a"></i>`,
    ];
    const clouds = [[62, 26], [6, crown[1] + 40], [70, mids[2] + 30], [30, mids[0] + 20], [78, mids[3] - 10]]
      .map(([x, y], i) => `<i class="cloud" style="left:${x}%;top:${y}px;animation-delay:-${i * 3}s"></i>`).join('');
    const sparkles = Array.from({ length: 14 }, (_, i) => `<b class="msp" style="left:${(i * 37) % 96 + 2}%;top:${(i * 131) % (H - 40) + 10}px;animation-delay:-${(i * 0.37).toFixed(2)}s">${i % 2 ? '✦' : '★'}</b>`).join('');
    return `
      <i class="rainbow" style="left:${crown[0]}%;top:${crown[1] + 24}px"></i>
      ${clouds}
      <i class="hill" style="left:-8%;--h:#ffb3d6"></i><i class="hill big" style="left:30%;--h:#b8f0dc"></i><i class="hill" style="right:-10%;--h:#d7c4ff"></i>
      ${props.join('')}
      ${sparkles}
      ${friends.map((f) => `<span class="mlolly pose-${f.pose}" style="left:${f.x}%;top:${f.y}px" data-say="${f.say || ''}">
        <span class="mb-say ${f.say ? 'on' : ''}">${f.say || ''}</span>
        <span class="buddy mb ${f.pose === 'tease' ? 'boo' : ''}">${lollySvg(f.c)}</span>
      </span>`).join('')}`;
  }
  function pokeLolly(el) {
    const say = el.querySelector('.mb-say'); const b = el.querySelector('.buddy');
    say.textContent = LOLLY_TALK[Math.floor(Math.random() * LOLLY_TALK.length)];
    say.classList.remove('on'); void say.offsetWidth; say.classList.add('on');
    b.classList.remove('poke'); void b.offsetWidth; b.classList.add('poke');
    beep([600 + Math.random() * 400, 900], 0.07, 'triangle', 0.08);
    clearTimeout(el._t);
    el._t = setTimeout(() => { if (el.dataset.say) say.textContent = el.dataset.say; else say.classList.remove('on'); }, 1800);
  }

  function renderMap() {
    const prog = getProg(currentLabel());
    const nodes = STAGES.map((st) => ({ key: String(st.id), st })).concat({ key: 'crown' });
    const cleared = STAGES.filter((st) => isPerfect(prog, st.id)).length;
    const totalTime = STAGES.reduce((t, st) => t + ((prog[st.id] || {}).time || 0), 0);
    const X = [24, 74, 30, 72, 28, 54];
    // 1단원이 맨 아래, 전체 도전이 맨 위 (아래에서 위로 올라가는 지도)
    const rowH = 132, top = 150, H = top + (nodes.length - 1) * rowH + 70;
    const pts = nodes.map((n, i) => [X[i], top + (nodes.length - 1 - i) * rowH]);
    let d = `M${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) { const my = (pts[i - 1][1] + pts[i][1]) / 2; d += ` C${pts[i - 1][0]} ${my} ${pts[i][0]} ${my} ${pts[i][0]} ${pts[i][1]}`; }
    const cur = cleared === STAGES.length ? nodes.length - 1 : nodes.findIndex((n) => n.key !== 'crown' && !isPerfect(prog, +n.key));
    const here = cur === -1 ? nodes.length - 1 : cur;
    const map = $('#map');
    map.style.height = H + 'px';
    map.innerHTML = `
      <svg class="road" viewBox="0 0 100 ${H}" preserveAspectRatio="none" aria-hidden="true">
        <path d="${d}" class="road-base" vector-effect="non-scaling-stroke"/>
        <path d="${d}" class="road-mid" vector-effect="non-scaling-stroke"/>
        <path d="${d}" class="road-dash" vector-effect="non-scaling-stroke"/>
      </svg>
      ${mapScene(pts, H)}` +
      nodes.map((n, i) => {
        const p = prog[n.key] || {}; const st = n.st; const boss = n.key === 'crown'; const done = cleared === STAGES.length;
        const locked = boss ? !done : !isUnlocked(prog, st.id);
        const [c1, c2] = boss ? ['#ffb3e6', '#a35cff'] : CANDY[st.id];
        const side = pts[i][0] < 50 ? 'r' : 'l';
        const stars = boss ? `<i class="crown-cnt">${cleared}/${STAGES.length}</i>` : [1, 2, 3].map((k) => `<i class="${(p.stars || 0) >= k ? 'on' : ''}">★</i>`).join('');
        return `<button class="lv ${boss ? 'boss' : ''} ${locked ? 'locked' : ''} ${boss && done ? 'won' : ''} ${i === here ? 'here' : ''}" data-key="${n.key}" style="left:${pts[i][0]}%;top:${pts[i][1]}px;--c1:${c1};--c2:${c2}">
          <span class="lv-stars">${stars}</span>
          <span class="candy"><b>${boss ? '👑' : st.id}</b>${locked ? '<span class="lock">🔒</span>' : ''}</span>
          <span class="lv-lbl ${side}"><em>${boss ? (done ? '👑 퀘스트 달성!' : '👑 퀘스트 달성') : `${st.icon} ${st.name}`}</em><small>${boss ? (done ? `⏱ 총 ${fmtTime(totalTime, true)} · 명예의 전당` : '모든 스테이지 별 3개면 왕관!') : locked ? `🔒 스테이지 ${st.id - 1}에서 별 3개 필요` : st.sub}</small>${!boss && p.time ? `<small class="bs">⏱ 최고 기록 ${fmtTime(p.time, true)}</small>` : !boss && p.stars ? `<small class="bs">별 3개까지 ${3 - p.stars}개 남았어요</small>` : ''}</span>
          ${i === here ? `<span class="me">${$('#runner').innerHTML}</span>` : ''}
        </button>`;
      }).join('');
  }

  (function initEntry() {
    const opts = (max, ph) => `<option value="">${ph}</option>` + Array.from({ length: max }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('');
    $('#gradeSel').innerHTML = opts(3, '-'); $('#classSel').innerHTML = opts(15, '-'); $('#numSel').innerHTML = opts(40, '-');
    $('#gradeSel').value = ''; $('#classSel').value = ''; $('#numSel').value = ''; $('#nameInput').value = '';
  })();
  // 입장 정보가 실제로 바뀔 때만 지도를 다시 그려요.
  // (이름 칸에서 바로 사탕을 누를 때, 칸을 벗어나며 생기는 change 이벤트 때문에 지도가 다시 그려져 첫 클릭이 사라지던 버그 수정)
  let lastLabel = null;
  function refreshForLabel() {
    const l = currentLabel();
    if (l === lastLabel) return;
    lastLabel = l; renderResume(); renderMap();
  }
  function renderHome() {
    lastLabel = currentLabel();
    renderResume();
    renderMap();
  }

  const meLabel = (me) => `${me.g}-${me.c} ${me.n}번 ${me.name}`;
  function currentLabel() {
    const me = { g: $('#gradeSel').value, c: $('#classSel').value, n: $('#numSel').value, name: $('#nameInput').value.trim() };
    return me.g && me.c && me.n && me.name ? meLabel(me) : null;
  }

  /* ---------- 이어서 도전하기 (학생별 저장) ---------- */
  function saveProgress(resumeIdx) {
    const saves = store.get('cq_saves', {});
    if (resumeIdx >= S.list.length) delete saves[S.owner];
    else saves[S.owner] = {
      mode: S.mode, stageId: S.stageId, list: S.list.map((q) => QUESTIONS.indexOf(q)), idx: resumeIdx,
      score: S.score, combo: S.combo, maxCombo: S.maxCombo, correct: S.correct, hinted: S.hinted, elapsed: S.elapsed,
      wrong: S.wrong.map((w) => ({ qi: QUESTIONS.indexOf(w.q), answer: w.answer, mine: w.mine })), t: Date.now(),
    };
    store.set('cq_saves', saves);
  }
  function getSave(label) {
    const sv = label && store.get('cq_saves', {})[label];
    if (!sv || !Array.isArray(sv.list) || sv.list.some((i) => !QUESTIONS[i]) || sv.wrong.some((w) => !QUESTIONS[w.qi])) return null;
    return sv;
  }
  function dropSave(label) { const saves = store.get('cq_saves', {}); delete saves[label]; store.set('cq_saves', saves); }
  function renderResume() {
    const label = currentLabel(); const sv = getSave(label); const box = $('#resumeBox');
    if (!sv) { box.classList.add('hidden'); return; }
    const where = sv.mode === 'all' ? '🌈 전체 도전' : `${stageOf(sv.stageId).icon} ${stageOf(sv.stageId).name}`;
    $('#resumeText').innerHTML = `<b>${esc(label)}</b>님, 풀다 만 도전이 있어요!<br><span>${esc(where)} · ${sv.list.length}문제 중 ${sv.idx}문제 완료 · ⏱ ${fmtTime(sv.elapsed || 0)}</span>`;
    $('#resumeBar').style.width = `${(sv.idx / sv.list.length) * 100}%`;
    box.classList.remove('hidden');
  }
  function resume() {
    const label = needName(); if (!label) return;
    const sv = getSave(label); if (!sv) { renderResume(); return; }
    Object.assign(S, {
      owner: label, mode: sv.mode, stageId: sv.stageId, list: sv.list.map((i) => QUESTIONS[i]), idx: sv.idx,
      score: sv.score, combo: sv.combo, maxCombo: sv.maxCombo, correct: sv.correct, hinted: sv.hinted ?? -1, elapsed: sv.elapsed || 0,
      wrong: sv.wrong.map((w) => ({ q: QUESTIONS[w.qi], answer: w.answer, mine: w.mine })),
    });
    $('#comboLabel').textContent = S.combo >= 2 ? `🔥 ${S.combo} 콤보!` : '';
    show('quiz'); renderQ();
  }

  function needName() {
    const f = { g: $('#gradeSel'), c: $('#classSel'), n: $('#numSel'), name: $('#nameInput') };
    const empty = Object.values(f).find((el) => !el.value.trim());
    if (empty) {
      empty.classList.remove('shake'); void empty.offsetWidth; empty.classList.add('shake'); empty.focus();
      return null;
    }
    return meLabel({ g: f.g.value, c: f.c.value, n: f.n.value, name: f.name.value.trim() });
  }

  /* ---------- 게임 시작 ---------- */
  function stageClick(id) {
    const label = currentLabel();
    if (label && !isUnlocked(getProg(label), id)) {
      toast(`🔒 스테이지 ${id - 1}에서 별 3개를 모아야 열려요!`);
      const el = document.querySelector(`.lv[data-key="${id}"] .candy`);
      if (el) { el.classList.remove('nope'); void el.offsetWidth; el.classList.add('nope'); }
      beep([300, 220], 0.1, 'square', 0.05);
      return;
    }
    start('stage', id);
  }
  function start(mode, stageId) {
    const owner = needName(); if (!owner) return;
    if (mode === 'stage' && !isUnlocked(getProg(owner), stageId)) { stageClick(stageId); return; }
    S.owner = owner; S.mode = mode; S.stageId = stageId;
    let list;
    if (mode === 'stage') {
      list = shuffle(QUESTIONS.filter((q) => q.s === stageId)).slice(0, STAGE_COUNT);
    } else {
      list = STAGES.flatMap((st) => shuffle(QUESTIONS.filter((q) => q.s === st.id)).slice(0, ALL_PER_STAGE));
    }
    S.list = list; S.idx = 0; S.score = 0; S.combo = 0; S.maxCombo = 0; S.correct = 0; S.wrong = []; S.hinted = -1; S.elapsed = 0;
    $('#comboLabel').textContent = '';
    show('quiz');
    renderQ();
  }

  /* ---------- 문제 표시 ---------- */
  function renderQ() {
    const q = S.list[S.idx];
    const isOX = q.type === 'ox';
    // 보기 섞기 (정답 위치 기억)
    let opts;
    if (isOX) opts = [{ v: 'O', ok: q.a === 0 }, { v: 'X', ok: q.a === 1 }];
    else opts = shuffle(q.o.map((v, i) => ({ v, ok: i === q.a })));
    S.cur = { q, opts };
    S.locked = false;

    const st = stageOf(q.s);
    $('#stageLabel').textContent = `${st.icon} ${st.name}`;
    $('#stageLabel').style.color = st.color;
    $('#countLabel').textContent = `${S.idx + 1}/${S.list.length}`;
    setProgress(S.idx / S.list.length);
    $('#qnum').textContent = `Q${S.idx + 1}`;
    $('#scoreLabel').textContent = S.score;
    $('#visual').innerHTML = q.v || '';
    $('#questionText').innerHTML = (isOX ? '<span class="qtype">O / X</span>' : '') + esc(q.q);

    const box = $('#options');
    const isSwatch = !isOX && opts.every((o) => typeof o.v === 'object');
    box.className = 'options' + (isOX ? ' ox' : isSwatch ? ' swatch' : '');
    box.innerHTML = opts.map((o, i) => {
      if (isOX) return `<button class="opt oxb ${o.v.toLowerCase()}" data-i="${i}">${o.v}</button>`;
      const v = o.v;
      if (typeof v === 'string') return `<button class="opt" data-i="${i}"><span class="k">${i + 1}</span><span>${esc(v)}</span></button>`;
      if (v.sign) return `<button class="opt sw" data-i="${i}"><span class="k">${i + 1}</span><div class="sign" style="background:${v.sign[0]};color:${v.sign[1]}">비상구</div></button>`;
      return `<button class="opt sw" data-i="${i}"><span class="k">${i + 1}</span><div class="swc" style="background:${v.c}"></div><span>${esc(v.t)}</span></button>`;
    }).join('');

    $('#feedback').classList.add('hidden');
    updateHint(isOX || opts.length <= 2);
    if (S.hinted === S.idx) removeTwo(); // 이어서 풀기: 이미 별을 내고 쓴 힌트는 그대로

    saveProgress(S.idx);
    startTimer();
    S.qStart = performance.now();
    tickClock();
  }

  /* ---------- 스톱워치 (명예의 전당 기록용) ---------- */
  let clockT = null;
  function liveElapsed() { return S.elapsed + (S.locked || !S.qStart ? 0 : performance.now() - S.qStart); }
  function tickClock() {
    clearInterval(clockT);
    const draw = () => { $('#clockLabel').textContent = fmtTime(liveElapsed()); };
    draw(); clockT = setInterval(draw, 100);
  }

  /* ---------- 타이머 ---------- */
  function startTimer() {
    clearInterval(S.timer);
    const on = $('#timerToggle').checked;
    $('#timerWrap').style.display = on ? '' : 'none';
    if (!on) return;
    S.left = TIME_LIMIT;
    const bar = $('#timerBar');
    bar.style.transition = 'none'; bar.style.width = '100%'; bar.classList.remove('warn');
    $('#timerNum').textContent = S.left;
    requestAnimationFrame(() => { bar.style.transition = ''; });
    S.timer = setInterval(() => {
      S.left--;
      $('#timerNum').textContent = S.left;
      bar.style.width = `${(S.left / TIME_LIMIT) * 100}%`;
      if (S.left <= 5) { bar.classList.add('warn'); if (S.left > 0) sfx.tick(); }
      if (S.left <= 0) { clearInterval(S.timer); answer(-1); }
    }, 1000);
  }

  /* ---------- 정답 확인 ---------- */
  function answer(i) {
    if (S.locked) return;
    S.elapsed += i === -1 ? TIME_LIMIT * 1000 : performance.now() - S.qStart;
    S.locked = true;
    clearInterval(clockT); $('#clockLabel').textContent = fmtTime(S.elapsed);
    clearInterval(S.timer);
    const { q, opts } = S.cur;
    const btns = [...document.querySelectorAll('#options .opt')];
    const okIdx = opts.findIndex((o) => o.ok);
    const right = i === okIdx;
    btns.forEach((b, k) => {
      b.disabled = true;
      if (k === okIdx) b.classList.add('correct');
      else if (k === i) b.classList.add('wrong');
      else b.classList.add('dim');
    });

    const fb = $('#feedback');
    fb.classList.remove('hidden', 'ok', 'no');
    if (right) {
      S.correct++; S.combo++; S.maxCombo = Math.max(S.maxCombo, S.combo);
      const timeBonus = $('#timerToggle').checked ? S.left * 5 : 50;
      const comboBonus = Math.min(S.combo - 1, 5) * 20;
      const gain = 100 + timeBonus + comboBonus;
      S.score += gain;
      fb.classList.add('ok');
      const cheers = ['정답! 🎉', '완벽해요! ✨', '역시! 👏', '색채 천재! 🌈', '좋아요! 💯'];
      $('#fbHead').textContent = `${cheers[Math.floor(Math.random() * cheers.length)]}  +${gain}점`;
      sfx.ok();
      react($('#fbBuddy'), $('#fbSay'), true);
      burst(btns[okIdx]);
      if (S.combo >= 2) callout(S.combo);
      if (S.combo >= 2) { const c = $('#comboLabel'); c.textContent = `🔥 ${S.combo} 콤보!`; c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); }
    } else {
      S.combo = 0; $('#comboLabel').textContent = '';
      fb.classList.add('no');
      $('#fbHead').textContent = i === -1 ? '⏰ 시간 초과!' : '아쉬워요! 😅';
      S.wrong.push({ q, answer: optText(opts[okIdx].v), mine: i >= 0 ? optText(opts[i].v) : '시간 초과' });
      sfx.no();
      react($('#fbBuddy'), $('#fbSay'), false);
    }
    const okLabel = q.type === 'ox' ? opts[okIdx].v : optText(opts[okIdx].v);
    $('#fbText').innerHTML = `<b>정답: ${esc(okLabel)}</b><br>${esc(q.e || '')}`;
    $('#scoreLabel').textContent = S.score;
    saveProgress(S.idx + 1);
    $('#nextBtn').textContent = S.idx + 1 < S.list.length ? '다음 문제 →' : '결과 보기 🏁';
    $('#nextBtn').focus({ preventScroll: true });
    fb.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function next() {
    if (!S.locked) return; // Enter 키와 버튼 클릭이 겹쳐 문제를 건너뛰지 않도록
    S.idx++;
    if (S.idx < S.list.length) renderQ();
    else finish();
  }

  /* ---------- 힌트: 모은 별 100개를 내고 쓰기 ---------- */
  function updateHint(noHint) {
    const btn = $('#hintBtn'); const can = S.score >= HINT_COST;
    btn.disabled = noHint || !can;
    btn.classList.toggle('locked', !can);
    $('#hintCount').textContent = noHint ? 'OX 문제는 힌트 없음' : can ? `⭐ -${HINT_COST}` : `🔒 ⭐ ${HINT_COST}개 필요 (지금 ${S.score})`;
  }
  function removeTwo() {
    const { opts } = S.cur;
    const wrongIdx = shuffle(opts.map((o, k) => (o.ok ? -1 : k)).filter((k) => k >= 0)).slice(0, 2);
    const btns = document.querySelectorAll('#options .opt');
    wrongIdx.forEach((k) => { btns[k].classList.add('gone'); btns[k].disabled = true; });
    $('#hintBtn').disabled = true;
    $('#hintCount').textContent = '사용 완료';
  }
  function useHint() {
    if (S.locked || S.score < HINT_COST) return;
    S.score -= HINT_COST;
    const sc = $('#scoreLabel'); sc.textContent = S.score;
    const pill = sc.closest('.pill'); pill.classList.remove('spend'); void pill.offsetWidth; pill.classList.add('spend');
    S.hinted = S.idx;
    removeTwo();
    saveProgress(S.idx);
    beep([520, 780], 0.08, 'triangle', 0.1);
  }

  /* ---------- 결과 ---------- */
  function finish() {
    clearInterval(S.timer); clearInterval(clockT);
    dropSave(S.owner);
    setProgress(1);
    const total = S.list.length;
    const acc = Math.round((S.correct / total) * 100);
    let badge, title, msg;
    if (acc >= 90) { badge = '🏆'; title = '색채 마스터'; msg = '색의 원리를 완벽하게 이해했어요! 친구들에게 설명해 줄 수 있겠는걸요?'; }
    else if (acc >= 70) { badge = '🌈'; title = '컬러 탐험가'; msg = '거의 다 왔어요! 틀린 문제만 다시 보면 마스터 등급이에요.'; }
    else if (acc >= 50) { badge = '🎨'; title = '색채 견습생'; msg = '기본은 잡혔어요. 개념 노트로 헷갈린 부분을 정리해 봐요.'; }
    else { badge = '🌱'; title = '색채 새싹'; msg = '괜찮아요! 개념 노트를 읽고 다시 도전하면 쑥쑥 자랄 거예요.'; }
    $('#badge').textContent = badge; $('#rankTitle').textContent = title; $('#rankMsg').textContent = msg;
    $('#rScore').textContent = S.score; $('#rAcc').textContent = acc + '%'; $('#rCombo').textContent = S.maxCombo;

    $('#reviewList').innerHTML = S.wrong.length
      ? S.wrong.map((w) => `
        <div class="review-item">
          <div class="rq">${esc(w.q.q)}</div>
          <div class="ra">✔ 정답: ${esc(w.answer)}</div>
          <div class="rm">✘ 내 답: ${esc(w.mine)}</div>
          <div class="re">${esc(w.q.e || '')}</div>
        </div>`).join('')
      : '<div class="perfect">🎯 틀린 문제가 하나도 없어요! 완벽해요!</div>';

    // 기록 저장: 별 3개로 깬 판만 시간 기록이 남아요
    const key = S.mode === 'all' ? 'all' : String(S.stageId);
    const stars = starsFor(acc);
    const all = store.get('cq_prog', {}); const mine = all[S.owner] || {}; const old = mine[key] || {};
    const wasOpen = S.mode === 'stage' && S.stageId < STAGES.length && isPerfect(mine, S.stageId);
    const newRecord = stars === 3 && (!old.time || S.elapsed < old.time);
    mine[key] = { best: Math.max(old.best || 0, S.score), stars: Math.max(old.stars || 0, stars), time: newRecord ? S.elapsed : old.time };
    all[S.owner] = mine; store.set('cq_prog', all);
    if (stars === 3) {
      const ranks = store.get('cq_rank', {});
      const list = (ranks[key] || []).filter((r) => r.n !== S.owner || r.t <= S.elapsed);
      if (!list.some((r) => r.n === S.owner)) list.push({ n: S.owner, t: S.elapsed, a: acc, d: new Date().toLocaleDateString('ko-KR') });
      ranks[key] = list.sort((x, y) => x.t - y.t).slice(0, 10);
      store.set('cq_rank', ranks);
    }
    $('#rTime').textContent = fmtTime(S.elapsed, true);
    $('#ribbon').textContent = stars === 3 ? `스테이지 ${S.stageId} 클리어!` : `스테이지 ${S.stageId} 완료`;
    const nextId = S.stageId + 1;
    $('#gateMsg').className = 'gate ' + (stars === 3 ? 'open' : 'shut');
    $('#gateMsg').innerHTML = stars === 3
      ? (nextId <= STAGES.length
        ? (wasOpen ? `🔓 스테이지 ${nextId}${ro(nextId)} 갈 수 있어요!` : `🎉 스테이지 ${nextId}${iga(nextId)} 열렸어요!`) + (newRecord ? `<br><small>⏱ 새 최고 기록 ${fmtTime(S.elapsed, true)}</small>` : '')
        : `👑 마지막 스테이지까지 별 3개!` + (newRecord ? `<br><small>⏱ 새 최고 기록 ${fmtTime(S.elapsed, true)}</small>` : ''))
      : `🔒 별 3개(10문제 중 9문제 이상 정답)를 모아야 ${nextId <= STAGES.length ? `스테이지 ${nextId}${iga(nextId)} 열려요` : '왕관을 받을 수 있어요'}. 다시 도전해 봐요!`;
    document.querySelectorAll('#stars3 i').forEach((el, k) => {
      el.className = '';
      if (k < stars) setTimeout(() => { el.className = 'on'; beep([660 + k * 220], 0.12, 'triangle', 0.1); }, 500 + k * 400);
    });

    show('result');
    react($('#rBuddy'), $('#rSay'), acc >= 50);
    if (acc >= 70) { sfx.win(); confetti(); } else if (acc < 50) sfx.no();
    // 다섯 스테이지를 모두 깨면 왕관 세리머니 → 명예의 전당
    const q = questState(S.owner);
    if (q.done) {
      const hall = store.get('cq_hall', {});
      if (hall[S.owner]) { if (q.time < hall[S.owner].time) { hall[S.owner] = { ...hall[S.owner], time: q.time }; store.set('cq_hall', hall); } }
      else setTimeout(() => openCrown(S.owner, false), 2300);
    }
  }

  /* ---------- 퀘스트 달성 (왕관) ---------- */
  function questState(label) {
    const prog = getProg(label);
    const done = STAGES.every((st) => isPerfect(prog, st.id) && prog[st.id].time);
    const time = STAGES.reduce((t, st) => t + ((prog[st.id] || {}).time || 0), 0);
    return { done, time };
  }
  let crownOwner = null;
  function openCrown(label, replay) {
    const q = questState(label); crownOwner = label;
    const registered = !!store.get('cq_hall', {})[label];
    $('#cfName').textContent = `${label}`;
    $('#cfStats').innerHTML = `<span>⭐ 별 <b>15</b>/15</span><span>⏱ 기록 <b>${fmtTime(q.time, true)}</b></span>`;
    $('#cfGo').textContent = registered ? '🏆 명예의 전당 보기' : '🏆 명예의 전당에 이름 올리기';
    $('#cfLater').classList.toggle('hidden', registered);
    const fx = $('#crownFx'); fx.classList.add('hidden'); void fx.offsetWidth; fx.classList.remove('hidden');
    beep([523, 659, 784, 1046, 1318], 0.14, 'triangle', 0.12);
    setTimeout(confetti, 600); setTimeout(confetti, 1800);
  }
  function registerHall() {
    const label = crownOwner; if (!label) return;
    const q = questState(label);
    const hall = store.get('cq_hall', {});
    hall[label] = { time: hall[label] ? Math.min(hall[label].time, q.time) : q.time, d: (hall[label] && hall[label].d) || new Date().toLocaleDateString('ko-KR') };
    store.set('cq_hall', hall);
    $('#crownFx').classList.add('hidden');
    rankTab = 'hall'; highlight = label; renderRank(); show('rank');
  }
  function crownClick() {
    const label = currentLabel();
    const q = questState(label);
    if (label && q.done) { openCrown(label, true); return; }
    const left = STAGES.length - STAGES.filter((st) => isPerfect(getProg(label), st.id)).length;
    toast(label ? `별 3개 스테이지가 ${left}개 더 필요해요! 👑` : '먼저 학년·반·번호·이름을 넣어 주세요 ✏️');
  }
  let toastT = null;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600);
  }

  /* ---------- 개념 노트 ---------- */
  const NOTES = {
    1: `<h3>🎨 색의 기초</h3>
      <h4>빛과 색</h4>
      <ul><li>색은 빛이 물체에 닿아 반사·분해·투과·굴절되어 시신경을 자극해서 보여요.</li>
      <li>흰빛(백색광)은 여러 색이 섞인 빛 → 분광하면 빨·주·노·초·파·보라의 연속된 색 띠</li>
      <li>사람이 볼 수 있는 빛 = <b>가시광선</b> (자외선과 적외선 사이)</li></ul>
      <h4>색의 3속성</h4>
      <table class="tbl"><tr><th>속성</th><th>뜻</th><th>특징</th></tr>
      <tr><td><b>색상</b></td><td>다른 색과 구별되는 고유한 성질</td><td>유채색에만 있음 · 먼셀 20색상환</td></tr>
      <tr><td><b>명도</b></td><td>밝고 어두운 정도</td><td>유채색·무채색 모두 · 검정 0 ~ 흰색 10 (11단계)</td></tr>
      <tr><td><b>채도</b></td><td>맑고 깨끗한 정도(순도)</td><td>유채색에만 있음 · 1 ~ 14단계 (빨강·노랑 14)</td></tr></table>
      <h4>색의 분류</h4>
      <ul><li><b>무채색</b>: 흰색·회색·검정, 명도만 있음 / <b>유채색</b>: 무채색을 뺀 모든 색</li>
      <li><b>순색</b>: 같은 색상 중 채도가 가장 높은 색</li>
      <li><b>명청색</b> = 순색 + 흰색 (명도↑ 채도↓) · <b>암청색</b> = 순색 + 검정 (명도↓ 채도↓)</li>
      <li><b>탁색</b> = 순색 + 회색 (채도↓, 칙칙한 색)</li></ul>
      <h4>색상환</h4>
      <ul><li>기본 5색: 빨강·노랑·녹색·파랑·보라 → 사이에 주황·연두·청록·남색·자주를 넣으면 10색상환</li>
      <li><b>보색</b>: 색상환의 정반대 색 (빨강↔청록, 노랑↔남색, 주황↔파랑, 연두↔보라, 녹색↔자주)<br>물감으로 섞으면 어두운 회색, 빛으로 섞으면 흰빛</li>
      <li><b>유사색</b>: 색상환에서 가까워 색상 차이가 작은 색</li>
      <li>먼셀 표기 <b>5R 4/14</b> = 색상 명도/채도 (가장 선명한 순색 빨강)</li></ul>
      <h4>색입체</h4>
      <ul><li>높이 = 명도, 중심에서의 거리 = 채도, 둘레 = 색상</li>
      <li>중심축은 위 흰색 ~ 아래 검정인 무채색 축, 가장 바깥쪽에 순색</li>
      <li>가로 단면 = 같은 명도(등명도면) · 세로 단면 = 같은 색상(등색상면), 반대편엔 보색</li></ul>`,
    2: `<h3>🔦 색의 혼합</h3>
      <table class="tbl"><tr><th></th><th>가산혼합 (빛)</th><th>감산혼합 (물감·잉크)</th></tr>
      <tr><td>3원색</td><td>빨강 R · 초록 G · 파랑 B</td><td>시안 C · 마젠타 M · 노랑 Y</td></tr>
      <tr><td>섞으면</td><td>점점 <b>밝아짐</b> (채도는 낮아짐)</td><td>점점 <b>어두워짐</b> (명도·채도 모두 낮아짐)</td></tr>
      <tr><td>혼합</td><td>R+G=노랑 · R+B=마젠타 · G+B=시안 · R+G+B=<b>흰빛</b></td><td>M+Y=빨강 · M+C=파랑 · Y+C=초록 · C+M+Y=<b>어두운 회색</b></td></tr>
      <tr><td>예</td><td>무대 조명, 스포트라이트, 모니터</td><td>물감, 염료·도료, 프린터 잉크</td></tr></table>
      <h4>중간혼합 (눈에서 섞여 보이는 혼합)</h4>
      <ul><li><b>병치혼합</b>: 작은 색 점·선을 섞지 않고 촘촘히 나란히 → 멀리서 섞여 보임 (눈의 해상력 한계)<br>예) 신인상주의 점묘화(쇠라, 시냐크), 직물 짜임, 디스플레이 픽셀 · 물감 혼합보다 맑고 화사함</li>
      <li><b>회전혼합</b>: 원판에 색을 나눠 칠하고 빠르게 돌리면 섞여 보임 (망막의 잔상 효과)<br>예) 색팽이, 바람개비 · 빨강+노랑 → 주황 · 섞인 색들의 <b>평균</b> 명도·채도</li>
      <li>회전혼합 = <b>시간</b>차로 번갈아 / 병치혼합 = <b>공간</b>에 나란히</li></ul>`,
    3: `<h3>👀 명시성 · 주목성 · 색의 감정</h3>
      <h4>명시성과 주목성</h4>
      <ul><li><b>명시성</b>: 멀리서도 뚜렷이 구별되는 정도. 배경과의 관계로 정해지고, <b>명도 차</b>가 클 때 가장 높음</li>
      <li>명시도 최고 배색 = <b>검정 + 노랑</b> (노랑은 유채색 중 명도·채도가 가장 높아 흰색보다 명시도가 높음)</li>
      <li>예) 유치원 노랑 유아복, 비상구·표지판 글씨</li>
      <li><b>주목성</b>: 자극이 강해 눈에 띄는 정도. 원색·난색·고명도·고채도일수록 높음<br>예) 교통 표지, 위험물 표시, 소화전, 포스터·광고</li>
      <li>명시성 높음 → 주목성도 높음. 하지만 주목성 높음 → 명시성이 꼭 높은 건 아님!</li></ul>
      <h4>색의 감정</h4>
      <table class="tbl">
      <tr><td><b>온도감</b></td><td>난색(빨강·주황·노랑) · 한색(파랑·청록·남색) · 중성색(연두·녹색·자주·보라·무채색)</td></tr>
      <tr><td><b>무게감</b></td><td>가벼움 = 고명도·고채도, 채도 높은 난색 / 무거움 = 저명도·저채도</td></tr>
      <tr><td><b>거리·크기</b></td><td>진출·팽창색 = 고명도·고채도·난색 / 후퇴·수축색 = 저명도·저채도·한색</td></tr>
      <tr><td><b>화려·소박</b></td><td>화려 = 고명도·고채도 난색 / 소박 = 저명도·저채도·무채색 혼합</td></tr>
      <tr><td><b>부드러움·딱딱함</b></td><td>부드러움 = 고명도·저채도 / 딱딱함 = 저명도·고채도</td></tr>
      <tr><td><b>흥분·진정</b></td><td>흥분 = 자극적인 밝고 선명한 색 / 진정 = 마음을 가라앉히는 차분한 색조</td></tr></table>`,
    4: `<h3>🧩 배색의 기술</h3>
      <h4>배색의 기본 조건</h4>
      <ul><li>목적과 기능 · 심리와 유행 · 실용성(주관적 선호 탈피) · 환경 요소(빛, 면적, 재질)</li></ul>
      <h4>조화로운 배색 방법과 주의사항</h4>
      <ul><li>색상 수는 계획적으로 줄여 통일감 있게 · 명도 차는 목적에 맞게 적당히</li>
      <li>넓은 면적 = 저채도, 작은 면적 = 고채도</li>
      <li><b>주조색</b>(분위기) · <b>보조색</b>(받쳐 줌) · <b>강조색</b>(포인트)의 역할 나누기</li>
      <li>애매한 중간색, 고채도 남발(눈의 피로)은 피하기</li></ul>
      <h4>속성별 배색 느낌</h4>
      <ul><li>난색이 넓으면 활력 · 한색이 넓으면 차분 · 고채도끼리 화려 · 저채도끼리 소박·은은</li>
      <li>고명도끼리 밝고 경쾌 · 저명도끼리 무거움 · 고명도+저명도(노랑+남색) 또렷</li>
      <li>유사 색상(노랑+연두) 온화·통일감 · 보색(초록+연지) 강렬·생생</li></ul>
      <h4>배색 기법</h4>
      <table class="tbl">
      <tr><td><b>도미넌트</b></td><td>지배적 — 공통 색상이나 톤으로 통일감</td></tr>
      <tr><td><b>세퍼레이션</b></td><td>분리 — 부딪히거나 애매한 색 사이에 무채색·선</td></tr>
      <tr><td><b>콘트라스트</b></td><td>대조 — 3속성이 반대인 색으로 강렬하게</td></tr>
      <tr><td><b>액센트</b></td><td>강조 — 소량의 대조색으로 포인트</td></tr>
      <tr><td><b>그라데이션</b></td><td>단계적 변화 — 리듬감, 시선 유도</td></tr>
      <tr><td><b>레피티션</b></td><td>반복 — 타일, 체크무늬처럼 규칙적으로</td></tr>
      <tr><td><b>톤온톤</b></td><td>같은 색상 + 명도 차 크게 (밝은 물색+감청색)</td></tr>
      <tr><td><b>톤인톤</b></td><td>비슷한 톤 + 인접·유사 색상 (파스텔 여러 색)</td></tr>
      <tr><td><b>토널</b></td><td>중명도·중채도의 탁한 중간색으로 은은하고 고급스럽게</td></tr>
      <tr><td><b>카마이유</b></td><td>거의 같은 색으로 아주 미묘하게 (조금 더 변화 = 포 카마이유)</td></tr></table>`,
    5: `<h3>🌀 색의 대비와 착시</h3>
      <ul><li><b>색의 대비</b>: 주위 색의 영향으로 3속성이 본래와 다르게 보이는 현상</li>
      <li><b>동시대비</b>: 두 색을 동시에 놓을 때 / <b>계속대비</b>: 시간차를 두고 잔상 때문에 (파랑 → 노랑이 초록빛)</li></ul>
      <table class="tbl">
      <tr><td><b>명도대비</b></td><td>어두운 바탕 위 회색이 밝은 바탕 위보다 밝아 보임. 무채색에서 강함</td></tr>
      <tr><td><b>색상대비</b></td><td>빨강 바탕 위 주황은 노란빛, 노랑 바탕 위 주황은 빨간빛</td></tr>
      <tr><td><b>채도대비</b></td><td>주위 채도가 낮을수록 가운데 색이 선명. 유채색-무채색 사이에서 가장 뚜렷</td></tr>
      <tr><td><b>보색대비</b></td><td>보색끼리 서로 채도를 높여 줌 — 가장 강한 대비</td></tr>
      <tr><td><b>면적대비</b></td><td>면적이 크면 명도·채도가 높아 보임 → 고명도 색은 좁게, 저명도 색은 넓게</td></tr>
      <tr><td><b>연변대비</b></td><td>경계에서 밝은 쪽은 더 밝게, 어두운 쪽은 더 어둡게</td></tr></table>
      <h4>동화와 잔상</h4>
      <ul><li><b>동화 현상</b>: 주위 색을 닮아 보임 (줄무늬 효과) — 명도 동화, 채도 동화, 색상 동화</li>
      <li><b>정의 잔상</b>: 같은 밝기·색이 남아 보임 — 쥐불놀이, 네온사인</li>
      <li><b>부의 잔상</b>: 정반대(보색)로 남아 보임 — 수술실·수술복이 청록색인 이유</li></ul>
      <h4>그 밖의 현상</h4>
      <ul><li><b>푸르키네 현상</b>: 어두워지면 빨강·노랑은 어둡게, 파랑·청록은 잘 보임 → 야간 비상구 초록, 도로표지판 파랑</li>
      <li><b>리프만 효과</b>: 보색이라도 명도 차가 작으면 경계가 흐릿함</li></ul>`,
  };
  let noteTab = 1;
  function renderNotes() {
    $('#noteTabs').innerHTML = STAGES.map((s) => `<button class="tab ${s.id === noteTab ? 'on' : ''}" data-note="${s.id}">${s.icon} ${s.name}</button>`).join('');
    $('#noteBody').innerHTML = NOTES[noteTab];
  }

  /* ---------- 명예의 전당 ---------- */
  let rankTab = 'hall', highlight = null;
  function renderRank() {
    const tabs = [{ k: 'hall', t: '👑 퀘스트 달성' }].concat(STAGES.map((s) => ({ k: String(s.id), t: `${s.icon} ${s.id}단원` })));
    $('#rankTabs').innerHTML = tabs.map((t) => `<button class="tab ${t.k === rankTab ? 'on' : ''}" data-rank="${t.k}">${t.t}</button>`).join('');
    if (rankTab === 'hall') {
      const hall = Object.entries(store.get('cq_hall', {})).map(([n, h]) => ({ n, ...h })).filter((r) => r.time).sort((a, b) => a.time - b.time);
      $('#rankList').innerHTML = hall.length
        ? hall.map((r) => `<li class="${r.n === highlight ? 'me' : ''}"><span class="nm">👑 ${esc(r.n)}</span><span class="dt">${esc(r.d)}</span><span class="sc">⏱ ${fmtTime(r.time, true)}</span></li>`).join('')
        : '<li class="empty muted">아직 왕관을 받은 사람이 없어요. 모든 스테이지에서 별 3개를 모으고 첫 주인공이 되어 보세요!</li>';
      $('#rankNote').textContent = '스테이지 1~5를 모두 별 3개로 깬 사람만 올라요. 다섯 스테이지 최고 기록을 더한 시간이 짧은 순서예요.';
      return;
    }
    $('#rankNote').textContent = '이 스테이지를 별 3개로 깬 기록만 올라요. 풀이 시간이 짧은 순서예요.';
    const list = (store.get('cq_rank', {})[rankTab] || []).filter((r) => r.t);
    $('#rankList').innerHTML = list.length
      ? list.map((r) => `<li><span class="nm">${esc(r.n)}</span><span class="dt">${esc(r.d)} · 정답률 ${r.a}%</span><span class="sc">⏱ ${fmtTime(r.t, true)}</span></li>`).join('')
      : '<li class="empty muted">아직 별 3개 기록이 없어요. 첫 번째 주인공이 되어 보세요!</li>';
  }

  /* ---------- 잔상 체험 ---------- */
  let labTimer = null;
  function openLab() {
    const stage = $('#labStage'); stage.classList.remove('white');
    $('#lab').classList.remove('hidden');
    let sec = 15;
    $('#labMsg').innerHTML = `가운데 점을 계속 바라보세요… <b id="labSec">${sec}</b>`;
    clearInterval(labTimer);
    labTimer = setInterval(() => {
      sec--;
      const el = $('#labSec'); if (el) el.textContent = sec;
      if (sec <= 0) {
        clearInterval(labTimer);
        stage.classList.add('white');
        $('#labMsg').innerHTML = '점을 그대로 바라보세요! 무슨 색 원이 보이나요?<br><small class="muted">빨강의 보색인 <b style="color:#00a3a3">청록색</b> 잔상(부의 잔상)이 보일 거예요.</small>';
        beep([880], 0.15, 'triangle', 0.1);
      }
    }, 1000);
  }
  function closeLab() { clearInterval(labTimer); $('#lab').classList.add('hidden'); }

  /* ---------- 축하 종이 ---------- */
  function confetti() {
    const cv = $('#confetti'); const ctx = cv.getContext('2d');
    cv.width = innerWidth; cv.height = innerHeight;
    const cols = ['#e5484d', '#f08c00', '#ffd400', '#2f9e44', '#00a3a3', '#3b5bdb', '#7048e8', '#c2255c'];
    const ps = Array.from({ length: 160 }, () => ({ x: Math.random() * cv.width, y: -20 - Math.random() * cv.height * 0.5, w: 6 + Math.random() * 6, h: 8 + Math.random() * 8, c: cols[Math.floor(Math.random() * cols.length)], vy: 2 + Math.random() * 3, vx: -1.5 + Math.random() * 3, r: Math.random() * 6, vr: -0.2 + Math.random() * 0.4 }));
    let f = 0;
    (function loop() {
      ctx.clearRect(0, 0, cv.width, cv.height);
      ps.forEach((p) => { p.x += p.vx; p.y += p.vy; p.r += p.vr; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore(); });
      if (++f < 220) requestAnimationFrame(loop); else ctx.clearRect(0, 0, cv.width, cv.height);
    })();
  }

  /* ---------- 이벤트 ---------- */
  $('#heroMascot').addEventListener('click', talk);
  $('#resumeBtn').addEventListener('click', resume);
  $('#resumeNew').addEventListener('click', () => { const l = currentLabel(); if (l) dropSave(l); renderResume(); });
  $('#map').addEventListener('click', (e) => { const ml = e.target.closest('.mlolly'); if (ml) { pokeLolly(ml); return; } const b = e.target.closest('[data-key]'); if (!b) return; if (b.dataset.key === 'crown') crownClick(); else stageClick(+b.dataset.key); });
  $('#options').addEventListener('click', (e) => { const b = e.target.closest('.opt'); if (b && !b.disabled) answer(+b.dataset.i); });
  $('#nextBtn').addEventListener('click', next);
  $('#hintBtn').addEventListener('click', useHint);
  $('#quitBtn').addEventListener('click', () => { if (confirmQuit()) { clearInterval(S.timer); renderHome(); show('home'); } });
  $('#retryBtn').addEventListener('click', () => start(S.mode, S.stageId));
  $('#homeBtn').addEventListener('click', () => { renderHome(); show('home'); });
  $('#notesBtn').addEventListener('click', () => { renderNotes(); show('notes'); });
  $('#rankBtn').addEventListener('click', () => { highlight = null; renderRank(); show('rank'); });
  $('#cfGo').addEventListener('click', registerHall);
  $('#cfLater').addEventListener('click', () => $('#crownFx').classList.add('hidden'));
  document.querySelectorAll('.back').forEach((b) => b.addEventListener('click', () => { renderHome(); show('home'); }));
  $('#noteTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-note]'); if (b) { noteTab = +b.dataset.note; renderNotes(); } });
  $('#rankTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-rank]'); if (b) { rankTab = b.dataset.rank; renderRank(); } });
  $('#clearRank').addEventListener('click', () => {
    const btn = $('#clearRank');
    if (btn.dataset.armed) { store.set('cq_rank', {}); store.set('cq_prog', {}); store.set('cq_hall', {}); store.set('cq_saves', {}); renderHome(); delete btn.dataset.armed; btn.textContent = '기록 지우기'; renderRank(); }
    else { btn.dataset.armed = '1'; btn.textContent = '한 번 더 누르면 모든 기록이 지워져요'; setTimeout(() => { delete btn.dataset.armed; btn.textContent = '기록 지우기'; }, 3000); }
  });
  $('#labBtn').addEventListener('click', openLab);
  $('#labClose').addEventListener('click', closeLab);
  ['#gradeSel', '#classSel', '#numSel', '#nameInput'].forEach((id) => ['change', 'input'].forEach((ev) => $(id).addEventListener(ev, (e) => { e.target.classList.remove('shake'); refreshForLabel(); })));

  // 그만하기: 브라우저 확인창 대신 버튼 두 번 누르기
  let quitArmed = false, quitT = null;
  function confirmQuit() {
    if (quitArmed) { quitArmed = false; $('#quitBtn').textContent = '✕'; return true; }
    quitArmed = true; $('#quitBtn').textContent = '?';
    $('#quitBtn').title = '한 번 더 누르면 처음으로 돌아가요';
    clearTimeout(quitT); quitT = setTimeout(() => { quitArmed = false; $('#quitBtn').textContent = '✕'; }, 2500);
    return false;
  }

  // 키보드
  document.addEventListener('keydown', (e) => {
    if (!$('#quiz').classList.contains('active') || e.target.tagName === 'INPUT') return;
    if (S.locked) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); next(); } return; }
    const isOX = S.cur && S.cur.q.type === 'ox';
    let i = -1;
    if (isOX) { if (/^[oO1ㅐ]$/.test(e.key)) i = 0; if (/^[xX2ㅌ]$/.test(e.key)) i = 1; }
    else if (/^[1-4]$/.test(e.key)) i = +e.key - 1;
    const btn = document.querySelectorAll('#options .opt')[i];
    if (btn && !btn.disabled) answer(i);
  });

  renderHome();
})();
