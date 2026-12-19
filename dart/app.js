(() => {

const ORDER = [20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];
const R = { board:260, dOut:228.98, dIn:185.4, tOut:138.12, tIn:78.3, bull:78.3, eye:38.41, num:245.25 };
const COL = { black:'#1F1F1F', white:'#EFE6CF', green:'#1B9E5A', red:'#D7263D', bull:'#1B9E5A', eye:'#D7263D', bg:'#EFE6CF', ink:'#1F1F1F', dark:'#1F1F1F' };
const KEY = 'dart-scorer-v2', SKEY = 'dart-stats-v1';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const lsGet = k => { try{ const s = localStorage.getItem(k); return s ? JSON.parse(s) : null; }catch(e){ return null; } };
const lsSet = (k,v) => { try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(e){ return false; } };

/* ================= LOCAL DATABASE (IndexedDB, fallback localStorage) ================= */
const DB = (() => {
  let dbp = null;
  function open(){
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error('no idb'));
      const rq = indexedDB.open('dart-scorer', 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    });
    return dbp;
  }
  async function get(k){
    try{
      const db = await open();
      return await new Promise((res, rej) => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    }catch(e){ return lsGet('idb-' + k); }
  }
  async function set(k, v){
    try{
      const db = await open();
      await new Promise((res, rej) => { const tx = db.transaction('kv','readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
      return 'idb';
    }catch(e){ return lsSet('idb-' + k, v) ? 'ls' : 'fail'; }
  }
  return { get, set };
})();
let ST = { rev:0, legs:[] }, syncState = 'idb', stLoaded = false;
/* nic nie zapisuje się do bazy, zanim statystyki z tabletu nie zostaną wczytane */
const saveStatsQuiet = () => saveStats();
async function saveStats(){
  if (typeof undoTimer !== 'undefined' && undoTimer){ clearTimeout(undoTimer); undoTimer = null; undoSnap = null; $('undoBar').classList.remove('show'); }
  lsSet(KEY, S);
  if (!stLoaded) return;
  ST.rev = (ST.rev||0) + 1;
  syncState = await DB.set('stats', ST);
  renderSyncInfo();
}
const legWord = n => n + ' ' + (n===1 ? 'leg' : (n%10>=2 && n%10<=4 && (n%100<12 || n%100>14)) ? 'legi' : 'legów');
function renderSyncInfo(){
  const el = $('syncInfo'); if (!el) return;
  el.textContent = { idb:`✓ Zapisane na tym urządzeniu · ${legWord(ST.legs.length)}`, ls:'✓ Zapisane w pamięci przeglądarki', fail:'⚠ Nie udało się zapisać – zrób kopię zapasową' }[syncState] || '';
}

/* ================= GAME STATE ================= */
let S = lsGet(KEY) || lsGet('dart-scorer-v1') || { phase:'setup', players:['Gracz 1','Gracz 2'], start:501, out:'double' };
if (S.phase === 'game' && !S.finished) { S.finished = []; S.pending = null; }
let tab = 'board', view = 'main';
const save = () => lsSet(KEY, S);

/* ---------- SETUP ---------- */
function renderSetup(){
  $('setup').style.display = ''; $('game').style.display = 'none'; $('btnNew').style.display = 'none';
  $('modeInfo').textContent = '';
  $('plist').innerHTML = S.players.map((p,i) => `<div class="p ${isVP(p) ? 'vp' : ''}"><div class="n">${vpTag(p)}${esc(p)}${isVP(p) ? ` <span class="small">wirtualny · ${esc(vpOf(p).level)}</span>` : ''}</div>
    <button class="btn" data-up="${i}" title="W górę" ${i===0?'disabled style="opacity:.3"':''}>↑</button>
    <button class="btn danger" data-del="${i}" title="Usuń">✕</button></div>`).join('') || '<div class="small">Dodaj przynajmniej jednego gracza.</div>';
  const inGame = new Set(S.players.map(p => p.toLowerCase()));
  const everyone = allPlayers();
  const known = everyone.filter(a => !inGame.has(a.key)).sort((x,y) => y.legs - x.legs || x.name.localeCompare(y.name,'pl')).slice(0,3).map(a => a.name);
  $('known').innerHTML = known.length ? '<span class="small">Dodaj szybko:</span> ' + known.map(n => `<button class="chip" data-add="${esc(n)}">+ ${esc(n)}</button>`).join('') : '';
  $('pnames').innerHTML = everyone.filter(a => !inGame.has(a.key)).map(a => `<option value="${esc(a.name)}">`).join('');
  $('startOpts').innerHTML = [301,501,701].map(v => `<button class="btn ${S.start===v?'sel':''}" data-start="${v}">${v}</button>`).join('');
  $('outOpts').innerHTML = [['double','Na podwójnym (double out)'],['single','Dowolnie']].map(([v,t]) => `<button class="btn ${S.out===v?'sel':''}" data-out="${v}">${t}</button>`).join('');
  renderVpSetup();
  renderTrain();
}
$('plist').onclick = e => {
  const d = e.target.dataset;
  if (d.del !== undefined){ const nm = S.players.splice(+d.del,1)[0]; S.vp = vpList().filter(x => x.toLowerCase() !== String(nm).toLowerCase()); }
  else if (d.up !== undefined && +d.up > 0){ const i=+d.up; [S.players[i-1],S.players[i]] = [S.players[i],S.players[i-1]]; }
  else return;
  save(); renderSetup();
};
function addPlayer(v){
  v = v.trim(); if (!v) return;
  if (S.players.some(p => p.toLowerCase() === v.toLowerCase())){ $('setupErr').textContent = `Gracz „${v}” już jest na liście.`; return; }
  $('setupErr').textContent = '';
  { const vd = vpDef(v); if (vd){ v = vd.name; if (!isVP(v)) vpList().push(v); } }
  S.players.push(v); save(); renderSetup();
}
$('addForm').onsubmit = e => { e.preventDefault(); addPlayer($('pname').value); $('pname').value=''; $('pname').focus(); };
$('known').onclick = e => { const n = e.target.dataset.add; if (n) addPlayer(n); };
$('startOpts').onclick = e => { if (e.target.dataset.start){ S.start=+e.target.dataset.start; save(); renderSetup(); } };
$('outOpts').onclick = e => { if (e.target.dataset.out){ S.out=e.target.dataset.out; save(); renderSetup(); } };
$('btnStart').onclick = () => {
  if (!S.players.length){ $('setupErr').textContent = 'Dodaj przynajmniej jednego gracza.'; return; }
  if (registerNames(S.players.filter(p => !isVP(p)))) saveStatsQuiet();
  S.tour = null;
  S.phase = 'game';
  S.legs = S.players.map(() => 0);
  S.legStarter = 0;
  newLeg();
};
function newLeg(){
  S.turns = []; S.cur = []; S.player = S.legStarter; S.finished = []; S.pending = null; S.msg = '';
  marks = [];
  save(); render();
}

/* ---------- GAME LOGIC ---------- */
const turnTotal = darts => darts.reduce((a,d) => a + d.score, 0);
const isFinished = pi => S.finished.some(f => f.p === pi);
const placeOf = pi => { const i = S.finished.findIndex(f => f.p === pi); return i < 0 ? 0 : i+1; };
function remaining(pi){
  let r = S.start;
  for (const t of S.turns) if (t.p === pi && !t.bust) r -= t.total;
  if (pi === S.player) r -= turnTotal(S.cur);
  return r;
}
function legStats(pi, includeCur){
  let pts=0, darts=0, best=0, co=0, c180=0, c140=0, c100=0, busts=0;
  for (const t of S.turns) if (t.p === pi){
    darts += t.n;
    if (t.bust){ busts++; continue; }
    pts += t.total;
    if (t.n && t.total > best) best = t.total;
    if (t.fin) co = t.total;
    if (t.total === 180) c180++; else if (t.total >= 140) c140++; else if (t.total >= 100) c100++;
  }
  if (includeCur !== false && pi === S.player){ darts += S.cur.length; pts += turnTotal(S.cur); }
  return { pts, darts, best, co, c180, c140, c100, busts, avg: darts ? pts/darts*3 : 0 };
}
const isDoubleDart = d => d.m === 2;
const canThrow = () => S.phase==='game' && !S.pending && S.cur.length < 3 && !isFinished(S.player);
function nextActive(from){
  const n = S.players.length;
  for (let k=1;k<=n;k++){ const i=(from+k)%n; if (!isFinished(i)) return i; }
  return from;
}

function addDart(score, m, label){
  if (!canThrow()) return;
  const before = remaining(S.player);
  const d = { score, m, label };
  const after = before - score;
  S.msg = '';
  S.cur.push(d);
  if (after < 0 || (S.out==='double' && after === 1) || (after === 0 && S.out==='double' && !isDoubleDart(d))){ endTurn(true); return; }
  if (after === 0){ endTurn(false, true); return; }
  if (S.cur.length === 3) endTurn(false);
  else { save(); render(); }
}
function endTurn(bust, fin){
  const t = { p:S.player, darts:S.cur, total:turnTotal(S.cur), n:S.cur.length, bust:!!bust, fin:!!fin };
  S.turns.push(t);
  S.cur = [];
  const name = S.players[S.player];
  if (fin){
    S.finished.push({ p:S.player });
    const left = S.players.map((_,i)=>i).filter(i => !isFinished(i));
    if (left.length <= 1){
      if (left.length === 1) S.finished.push({ p:left[0], auto:true });
      S.pending = { type:'legEnd' };
    } else {
      S.pending = { type:'finish', p:S.player };
    }
    S.msg = '';
    save(); render(); showPending(); return;
  }
  S.msg = bust ? `${name}: przerzut (bust) – tura nie liczy się` : `${name}: ${t.total}`;
  S.msgBust = !!bust;
  S.player = nextActive(S.player);
  save(); render();
}
function undo(){
  S.msg='';
  if (S.pending && S.pending.early){
    S.finished = S.finished.filter(f => !f.auto);
    S.pending = { type:'finish', p:S.pending.from };
    save(); render(); showPending(); return;
  }
  if (S.pending){ S.pending = null; hideModal('finModal'); }
  if (S.cur.length){ S.cur.pop(); save(); render(); return; }
  const t = S.turns.pop();
  if (!t){ render(); return; }
  if (t.fin) S.finished = S.finished.filter(f => f.p !== t.p && !f.auto);
  S.player = t.p;
  S.cur = t.darts.slice(0,-1);
  save(); render();
}
function nextPlayer(){
  if (S.pending || isFinished(S.player) || vpTurnNow()) return;
  endTurn(false);
}
function continueLeg(){
  S.pending = null; hideModal('finModal');
  S.player = nextActive(S.player);
  save(); render();
}
function endLegEarly(){
  const from = S.pending && S.pending.p;
  const left = S.players.map((_,i)=>i).filter(i => !isFinished(i)).sort((x,y) => remaining(x)-remaining(y));
  left.forEach(p => S.finished.push({ p, auto:true }));
  S.pending = { type:'legEnd', early:true, from };
  save(); render(); showPending();
}
function recordLeg(){
  const np = S.players.length;
  const entry = { d:new Date().toISOString(), start:S.start, out:S.out, np, players:[] };
  S.finished.forEach((f,idx) => {
    const st = legStats(f.p, false);
    entry.players.push({ n:S.players[f.p], pl:idx+1, dt:st.darts, pt:st.pts, bt:st.best, co:st.co, c180:st.c180, c140:st.c140, c100:st.c100, fin:!f.auto, tu:turnsStr(f.p) });
  });
  if (S.tour){ entry.tm = S.tour.tid + ':' + S.tour.mid; }
  if (!vpTraining()) ST.legs.push(entry);
  const w = S.finished[0].p;
  S.legs[w] = (S.legs[w]||0) + 1;
}
function saveLegAnd(next){
  recordLeg();
  hideModal('finModal');
  if (S.tour) return tourAfterLeg(next);
  if (next === 'leg'){ S.legStarter = (S.legStarter+1) % S.players.length; newLeg(); }
  else { S.phase='setup'; S.pending=null; save(); view = vpTraining() ? 'main' : 'stats'; render(); }
  if (vpTraining()) save(); else saveStats();
}

/* ---------- CHECKOUT HINTS ---------- */
const ALL = [];
for (let n=20;n>=1;n--) ALL.push({s:n*3,l:'T'+n});
for (let n=20;n>=1;n--) ALL.push({s:n,l:String(n)});
ALL.push({s:25,l:'25'});
const DBL = [];
for (let n=20;n>=1;n--) DBL.push({s:n*2,l:'D'+n});
DBL.push({s:50,l:'Bull'});
const SETUP = [...ALL, ...DBL].sort((a,b)=>b.s-a.s);
function checkout(rem, left){
  if (rem <= 0 || left <= 0) return null;
  const pref = r => { const d = (S.out==='double' ? DBL : [...DBL, ...ALL]).find(x=>x.s===r); return d?[d.l]:null; };
  let r = pref(rem); if (r) return r;
  if (left >= 2) for (const a of SETUP){ const x = pref(rem - a.s); if (x) return [a.l, ...x]; }
  if (left >= 3) for (const a of SETUP) for (const b of SETUP){ const x = pref(rem - a.s - b.s); if (x) return [a.l, b.l, ...x]; }
  return null;
}

/* ---------- BOARD ---------- */
function polar(r, deg){ const a = deg*Math.PI/180; return [r*Math.cos(a), r*Math.sin(a)]; }
function arc(r1, r2, a1, a2){
  const [x1,y1]=polar(r2,a1),[x2,y2]=polar(r2,a2),[x3,y3]=polar(r1,a2),[x4,y4]=polar(r1,a1);
  return `M${x1},${y1}A${r2},${r2} 0 0 1 ${x2},${y2}L${x3},${y3}A${r1},${r1} 0 0 0 ${x4},${y4}Z`;
}
function buildBoard(){
  // tarcza_dart_social.svg (1000×1000, środek 500) przeskalowana ×0,5306 do r = 260:
  // bull 0–72,39 · 25 do 147,56 · potrójne do 260,31 · pojedyncze do 349,40 · podwójne do 431,53 · obwódka z cyframi do 490
  let h = `<circle r="${R.board}" fill="${COL.bg}"/><g stroke="${COL.bg}" stroke-width="3.2" stroke-linejoin="round">`;
  ORDER.forEach((n,i) => {
    const mid = -90 + i*18, a1 = mid-9, a2 = mid+9;
    const dark = i % 2 === 0;
    const base = dark ? COL.black : COL.white;
    const ring = dark ? COL.red : COL.green;
    h += `<path d="${arc(R.tIn,R.tOut,a1,a2)}" fill="${ring}"/>`;
    h += `<path d="${arc(R.tOut,R.dIn,a1,a2)}" fill="${base}"/>`;
    h += `<path d="${arc(R.dIn,R.dOut,a1,a2)}" fill="${ring}"/>`;
  });
  h += `<path d="M${R.bull},0A${R.bull},${R.bull} 0 1 1 ${-R.bull},0A${R.bull},${R.bull} 0 1 1 ${R.bull},0ZM${R.eye},0A${R.eye},${R.eye} 0 1 0 ${-R.eye},0A${R.eye},${R.eye} 0 1 0 ${R.eye},0Z" fill="${COL.bull}" fill-rule="evenodd"/>`;
  h += `<circle r="${R.eye}" fill="${COL.eye}"/></g>`;
  h += `<g fill="${COL.ink}" font-family="'Space Grotesk', ui-sans-serif, system-ui, sans-serif" font-size="24.4" font-weight="500" text-anchor="middle" dominant-baseline="central" pointer-events="none">`;
  ORDER.forEach((n,i) => { const [x,y] = polar(R.num, -90 + i*18); h += `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}">${n}</text>`; });
  h += `</g>`;
  h += `<g id="hl" class="hl" pointer-events="none"></g><g id="flash" pointer-events="none"></g><g id="marks" pointer-events="none"></g><g id="vph" pointer-events="none"></g><g id="vpg" pointer-events="none"></g>`;
  $('board').innerHTML = h;
}
function hitAt(ev){
  const svg = $('board');
  const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
  const p = pt.matrixTransform(svg.getScreenCTM().inverse());
  const r = Math.hypot(p.x, p.y);
  if (r > R.board) return null;
  let n, m, shape;
  const ring = (ro, ri) => `<path d="M${ro},0A${ro},${ro} 0 1 1 ${-ro},0A${ro},${ro} 0 1 1 ${ro},0ZM${ri},0A${ri},${ri} 0 1 0 ${-ri},0A${ri},${ri} 0 1 0 ${ri},0Z" fill-rule="evenodd"/>`;
  if (r <= R.eye){ n=25; m=2; shape=`<circle r="${R.eye}"/>`; }
  else if (r <= R.bull){ n=25; m=1; shape=ring(R.bull,R.eye); }
  else if (r > R.dOut){ n=0; m=0; shape=ring(R.board,R.dOut); }
  else {
    let deg = Math.atan2(p.y, p.x)*180/Math.PI + 90 + 9;
    deg = ((deg % 360) + 360) % 360;
    const i = Math.floor(deg/18);
    n = ORDER[i];
    let r1, r2;
    if (r > R.dIn){ m=2; r1=R.dIn; r2=R.dOut; }
    else if (r > R.tOut){ m=1; r1=R.tOut; r2=R.dIn; }
    else if (r > R.tIn){ m=3; r1=R.tIn; r2=R.tOut; }
    else { m=1; r1=R.bull; r2=R.tIn; }
    const mid = -90 + i*18;
    shape = `<path d="${arc(r1,r2,mid-9,mid+9)}"/>`;
  }
  const label = n===0 ? 'Pudło' : n===25 ? (m===2?'Bull':'25') : (m===3?'T':m===2?'D':'') + n;
  return { x:p.x, y:p.y, n, m, score:n*m, label, shape };
}
function showHL(h, strong){
  const g = $('hl'), tip = $('tip');
  if (!h || !canThrow() || vpTurnNow()){ g.innerHTML=''; tip.classList.remove('show'); return; }
  g.innerHTML = h.shape + h.shape;
  g.setAttribute('class', strong ? 'hl strong' : 'hl');
  const word = h.m===3 ? 'potrójne' : h.m===2 ? (h.n===25?'środek':'podwójne') : h.n===0 ? 'poza polem punktowym' : 'pojedyncze';
  tip.innerHTML = `<b>${h.label}</b> <span>= ${h.score}</span><small>${word}</small>`;
  tip.classList.add('show');
}
function flash(h){
  const g = $('flash');
  g.innerHTML = h.shape;
  g.classList.remove('go'); void g.getBBox(); g.classList.add('go');
}
let pressing = false, lastHit = null, marks = [];
const svgEl = $('board');
svgEl.addEventListener('pointerdown', ev => {
  if (!canThrow() || vpTurnNow()) return;
  pressing = true; lastHit = hitAt(ev);
  try{ svgEl.setPointerCapture(ev.pointerId); }catch(e){}
  showHL(lastHit, true);
  ev.preventDefault();
});
svgEl.addEventListener('pointermove', ev => {
  const h = hitAt(ev);
  if (pressing) lastHit = h;
  showHL(h, pressing);
});
svgEl.addEventListener('pointerup', ev => {
  if (!pressing) return;
  pressing = false;
  const h = hitAt(ev) || lastHit;
  lastHit = null;
  if (!h || !canThrow() || vpTurnNow()){ showHL(null); return; }
  flash(h);
  marks.push([h.x,h.y]);
  addDart(h.score, h.m, h.n===0 ? '0' : h.label);
  showHL(ev.pointerType==='mouse' ? hitAt(ev) : null, false);
});
svgEl.addEventListener('pointercancel', () => { pressing=false; lastHit=null; showHL(null); });
svgEl.addEventListener('pointerleave', () => { if (!pressing) showHL(null); });
function drawMarks(){
  const g = document.getElementById('marks'); if (!g) return;
  if (!S.cur || !S.cur.length) marks = [];
  marks = marks.slice(0, S.cur ? S.cur.length : 0);
  g.innerHTML = marks.map(([x,y],i) => `<circle cx="${x}" cy="${y}" r="7" fill="#efe6cf" stroke="#000" stroke-width="2"/><text x="${x}" y="${y-12}" fill="#efe6cf" font-size="16" font-weight="700" text-anchor="middle" stroke="#000" stroke-width="3" paint-order="stroke">${i+1}</text>`).join('');
}

/* ---------- MODALS ---------- */
const showModal = id => $(id).classList.add('show');
const hideModal = id => $(id).classList.remove('show');
const MEDAL = ["<svg class=\"ico medal\" aria-hidden=\"true\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"1232.9 1279.0 471.1 822.8\"><g transform=\"matrix(1.240238,0,0,1.240238,-137.799595,-511.806695)\"><path d=\"M1302.084,1746.33C1400.385,1746.33 1480.192,1826.138 1480.192,1924.438C1480.192,2022.739 1400.385,2102.547 1302.084,2102.547C1203.784,2102.547 1123.976,2022.739 1123.976,1924.438C1123.976,1826.138 1203.784,1746.33 1302.084,1746.33ZM1302.084,1770.971C1217.383,1770.971 1148.617,1839.737 1148.617,1924.438C1148.617,2009.139 1217.383,2077.906 1302.084,2077.906C1386.785,2077.906 1455.551,2009.139 1455.551,1924.438C1455.551,1839.737 1386.785,1770.971 1302.084,1770.971Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(1,0,0,1,-622.905403,390.274669)\"><circle cx=\"2100\" cy=\"1484.68\" r=\"164.004\" style=\"fill:rgb(200,162,74);\"/></g><g transform=\"matrix(1.534573,2.657958,-0.923474,0.533168,782.736974,-1269.602942)\"><path d=\"M938.635,748.759L816.722,748.759L816.722,719.869L949.546,719.869C945.655,728.456 941.999,738.101 938.635,748.759Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(1.534573,2.657958,-0.923474,0.533168,782.736974,-1269.602942)\"><path d=\"M925.148,806.398L816.722,806.398L816.722,777.508L930.86,777.508C929.899,781.679 928.977,785.962 928.095,790.355C927.036,795.638 926.054,800.989 925.148,806.398Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(1.534573,2.657958,-0.923474,0.533168,730.233095,-1239.289813)\"><path d=\"M918.522,806.398L816.722,806.398L816.722,777.508L921.197,777.508C920.088,787.043 919.198,796.692 918.522,806.398Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(-1.534573,2.657958,0.923474,0.533168,2154.087847,-1269.393947)\"><path d=\"M868.314,719.869L816.722,719.869L816.722,748.759L874.109,748.759L868.314,719.869Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(-1.534573,2.657958,0.923474,0.533168,2154.087847,-1269.393947)\"><path d=\"M879.876,777.508L816.722,777.508L816.722,806.398L885.671,806.398L879.876,777.508Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(-1.534573,2.657958,0.923474,0.533168,2206.591726,-1239.080818)\"><path d=\"M891.281,777.508L816.722,777.508L816.722,806.398L897.076,806.398L891.281,777.508Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(3.84449,0,0,3.84449,-2007.75963,-3036.127095)\"><path d=\"M905.13 1296.319V1265.019H904.3299999999999L898.5799999999999 1276.819H893.03L900.78 1261.319H910.38V1296.319Z\" style=\"fill:rgb(31,31,31);\"/></g></svg>","<svg class=\"ico medal\" aria-hidden=\"true\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"1864.3 1282.8 471.1 822.8\"><g transform=\"matrix(1.240238,0,0,1.240238,493.607963,-508.038637)\"><path d=\"M1302.084,1746.33C1400.385,1746.33 1480.192,1826.138 1480.192,1924.438C1480.192,2022.739 1400.385,2102.547 1302.084,2102.547C1203.784,2102.547 1123.976,2022.739 1123.976,1924.438C1123.976,1826.138 1203.784,1746.33 1302.084,1746.33ZM1302.084,1770.971C1217.383,1770.971 1148.617,1839.737 1148.617,1924.438C1148.617,2009.139 1217.383,2077.906 1302.084,2077.906C1386.785,2077.906 1455.551,2009.139 1455.551,1924.438C1455.551,1839.737 1386.785,1770.971 1302.084,1770.971Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(1,0,0,1,8.502155,394.042727)\"><circle cx=\"2100\" cy=\"1484.68\" r=\"164.004\" style=\"fill:rgb(207,203,192);\"/></g><g transform=\"matrix(1.534573,2.657958,-0.923474,0.533168,1414.144532,-1265.834884)\"><path d=\"M938.635,748.759L816.722,748.759L816.722,719.869L949.546,719.869C945.655,728.456 941.999,738.101 938.635,748.759Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(1.534573,2.657958,-0.923474,0.533168,1414.144532,-1265.834884)\"><path d=\"M925.148,806.398L816.722,806.398L816.722,777.508L930.86,777.508C929.899,781.679 928.977,785.962 928.095,790.355C927.036,795.638 926.054,800.989 925.148,806.398Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(1.534573,2.657958,-0.923474,0.533168,1361.640653,-1235.521755)\"><path d=\"M918.522,806.398L816.722,806.398L816.722,777.508L921.197,777.508C920.088,787.043 919.198,796.692 918.522,806.398Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(-1.534573,2.657958,0.923474,0.533168,2785.495405,-1265.625889)\"><path d=\"M868.314,719.869L816.722,719.869L816.722,748.759L874.109,748.759L868.314,719.869Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(-1.534573,2.657958,0.923474,0.533168,2785.495405,-1265.625889)\"><path d=\"M879.876,777.508L816.722,777.508L816.722,806.398L885.671,806.398L879.876,777.508Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(-1.534573,2.657958,0.923474,0.533168,2837.999284,-1235.31276)\"><path d=\"M891.281,777.508L816.722,777.508L816.722,806.398L897.076,806.398L891.281,777.508Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(3.84449,0,0,3.84449,-1364.147981,-3036.336514)\"><path d=\"M890.605 1296.319V1292.369Q890.605 1288.719 891.855 1286.3690000000001Q893.105 1284.019 895.4300000000001 1282.5439999999999Q897.755 1281.069 901.0550000000001 1280.069L904.105 1279.119Q906.1550000000001 1278.469 907.6300000000001 1277.519Q909.105 1276.569 909.905 1275.144Q910.705 1273.719 910.705 1271.819V1271.619Q910.705 1268.6689999999999 908.705 1266.994Q906.705 1265.319 903.455 1265.319Q900.105 1265.319 898.03 1267.119Q895.955 1268.9189999999999 895.955 1272.4189999999999V1273.219H890.755V1272.469Q890.755 1268.6689999999999 892.405 1266.0439999999999Q894.0550000000001 1263.4189999999999 896.955 1262.0189999999998Q899.855 1260.619 903.455 1260.619Q907.0550000000001 1260.619 909.8800000000001 1261.969Q912.705 1263.319 914.33 1265.769Q915.955 1268.219 915.955 1271.519V1271.969Q915.955 1275.369 914.605 1277.619Q913.255 1279.869 910.88 1281.319Q908.505 1282.769 905.4050000000001 1283.769L902.455 1284.6689999999999Q900.105 1285.369 898.6800000000001 1286.194Q897.255 1287.019 896.58 1288.1689999999999Q895.9050000000001 1289.319 895.9050000000001 1291.119V1291.619H915.6550000000001V1296.319Z\" style=\"fill:rgb(31,31,31);\"/></g></svg>","<svg class=\"ico medal\" aria-hidden=\"true\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"2496.0 1283.0 471.1 822.8\"><g transform=\"matrix(1.240238,0,0,1.240238,1125.344027,-507.829642)\"><path d=\"M1302.084,1746.33C1400.385,1746.33 1480.192,1826.138 1480.192,1924.438C1480.192,2022.739 1400.385,2102.547 1302.084,2102.547C1203.784,2102.547 1123.976,2022.739 1123.976,1924.438C1123.976,1826.138 1203.784,1746.33 1302.084,1746.33ZM1302.084,1770.971C1217.383,1770.971 1148.617,1839.737 1148.617,1924.438C1148.617,2009.139 1217.383,2077.906 1302.084,2077.906C1386.785,2077.906 1455.551,2009.139 1455.551,1924.438C1455.551,1839.737 1386.785,1770.971 1302.084,1770.971Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(1,0,0,1,640.238219,394.251722)\"><circle cx=\"2100\" cy=\"1484.68\" r=\"164.004\" style=\"fill:rgb(201,142,102);\"/></g><g transform=\"matrix(1.534573,2.657958,-0.923474,0.533168,2045.880596,-1265.625889)\"><path d=\"M938.635,748.759L816.722,748.759L816.722,719.869L949.546,719.869C945.655,728.456 941.999,738.101 938.635,748.759Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(1.534573,2.657958,-0.923474,0.533168,2045.880596,-1265.625889)\"><path d=\"M925.148,806.398L816.722,806.398L816.722,777.508L930.86,777.508C929.899,781.679 928.977,785.962 928.095,790.355C927.036,795.638 926.054,800.989 925.148,806.398Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(1.534573,2.657958,-0.923474,0.533168,1993.376717,-1235.31276)\"><path d=\"M918.522,806.398L816.722,806.398L816.722,777.508L921.197,777.508C920.088,787.043 919.198,796.692 918.522,806.398Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(-1.534573,2.657958,0.923474,0.533168,3417.231469,-1265.416894)\"><path d=\"M868.314,719.869L816.722,719.869L816.722,748.759L874.109,748.759L868.314,719.869Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(-1.534573,2.657958,0.923474,0.533168,3417.231469,-1265.416894)\"><path d=\"M879.876,777.508L816.722,777.508L816.722,806.398L885.671,806.398L879.876,777.508Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(-1.534573,2.657958,0.923474,0.533168,3469.735348,-1235.103765)\"><path d=\"M891.281,777.508L816.722,777.508L816.722,806.398L897.076,806.398L891.281,777.508Z\" style=\"fill:rgb(239,230,207);\"/></g><g transform=\"matrix(3.84449,0,0,3.84449,-747.886412,-3038.818238)\"><path d=\"M907.48 1297.019Q903.63 1297.019 900.63 1295.6190000000001Q897.63 1294.219 895.9549999999999 1291.569Q894.28 1288.9189999999999 894.28 1285.269V1284.369H899.53V1285.1689999999999Q899.53 1288.469 901.7049999999999 1290.394Q903.88 1292.319 907.48 1292.319Q911.0799999999999 1292.319 913.0799999999999 1290.519Q915.0799999999999 1288.719 915.0799999999999 1285.969V1285.519Q915.0799999999999 1283.569 914.1299999999999 1282.369Q913.18 1281.1689999999999 911.5799999999999 1280.594Q909.98 1280.019 907.98 1280.019H901.63V1273.969L913.93 1266.719V1266.019H895.13V1261.319H919.63V1268.4189999999999L907.88 1275.4189999999999V1276.119H910.03Q912.68 1276.119 915.03 1277.119Q917.38 1278.119 918.855 1280.1689999999999Q920.3299999999999 1282.219 920.3299999999999 1285.369V1285.969Q920.3299999999999 1289.319 918.73 1291.7939999999999Q917.13 1294.269 914.23 1295.644Q911.3299999999999 1297.019 907.48 1297.019Z\" style=\"fill:rgb(31,31,31);\"/></g></svg>"];
const placeTxt = n => (MEDAL[n-1] || '') + ' ' + n + '.';
function standingsTable(){
  const ps = S.finished.map((f,idx) => ({ n:S.players[f.p], pl:idx+1 }));
  const counts = !vpTraining() && legCountsN(ps.length, S.tour);
  const pre = counts ? legDeltas(computeElo(), ps) : null;
  const rows = S.finished.map((f,idx) => {
    const st = legStats(f.p, false);
    const eloCell = pre ? `<b>${eloInt((pre.before[idx]+pre.d[idx])/100)}</b> <span class="${dCls(pre.d[idx])}">${fmtD(pre.d[idx]/100)}</span>` : '–';
    return `<tr><td>${placeTxt(idx+1)}</td><td class="l">${esc(S.players[f.p])}</td><td>${st.darts}</td><td>${st.avg.toFixed(1)}</td><td>${st.best||'–'}</td><td>${f.auto ? (remaining(f.p) ? `<span class="small">zost. ${remaining(f.p)}</span>` : '–') : st.co}</td><td class="nowrap">${eloCell}</td></tr>`;
  }).join('');
  return `<div class="tblwrap"><table class="tbl sm"><tr><th></th><th class="l">Gracz</th><th>Lotki</th><th>Śr.</th><th>Max</th><th>Check</th><th title="Punkty w rankingu po zapisaniu legu i punkty za miejsce">Ranking</th></tr>${rows}</table></div>${pre ? '<div class="small" style="margin-top:6px">Punkty za miejsce dopiszą się po kliknięciu „Zapisz”.</div>' : vpTraining() ? '<div class="small" style="margin-top:6px">Trening – leg nie zapisuje się w statystykach ani w rankingu.</div>' : ps.length === 2 ? '<div class="small" style="margin-top:6px">Leg na 2 graczy nie liczy się do rankingu (wyjątek: leg turniejowy). Statystyki zapiszą się normalnie.</div>' : ''}`;
}
function showPending(){
  const P = S.pending; if (!P){ hideModal('finModal'); return; }
  if (P.type === 'finish'){
    const place = placeOf(P.p), st = legStats(P.p, false);
    $('finSub').textContent = `Miejsce ${place}. · checkout ${st.co}`;
    $('finTitle').innerHTML = `${MEDAL[place-1]||''} ${esc(S.players[P.p])}`;
    const left = S.players.length - S.finished.length;
    $('finBody').innerHTML = `<div class="small">Średnia ${st.avg.toFixed(1)} · ${st.darts} lotek</div><p style="margin:12px 0 0">Zostało ${left} graczy – gracie dalej o kolejne miejsca, czy kończycie?</p><p class="small" style="margin:6px 0 0">„Zakończ leg” zapisze wynik; reszta dostanie miejsca wg pozostałych punktów.</p>`;
    $('finBtns').innerHTML = `<button class="btn" data-f="undo">↶ Cofnij</button><button class="btn" data-f="stop">Zakończ leg</button><button class="btn primary" data-f="cont">Gramy dalej</button>`;
  } else {
    $('finSub').textContent = S.pending.early ? 'Leg zakończony wcześniej' : 'Koniec legu';
    $('finTitle').innerHTML = `${MEDAL[0]} ${esc(S.players[S.finished[0].p])}`;
    $('finBody').innerHTML = standingsTable();
    const ti = S.tour ? tourLegInfo() : null;
    if (ti) $('finSub').textContent = `${ti.t.name} · ${ti.lbl} · stan po legu ${ti.sc.join(':')}${ti.decided ? ' – koniec meczu' : ''}`;
    $('finBtns').innerHTML = ti ? `<button class="btn" data-f="undo">↶ Cofnij</button><button class="btn" data-f="end">Zapisz i wróć</button><button class="btn primary" data-f="next">${ti.decided ? 'Zapisz – koniec meczu' : 'Zapisz i następny leg'}</button>` : vpTraining() ? `<button class="btn" data-f="undo">↶ Cofnij</button><button class="btn" data-f="end">Zakończ trening</button><button class="btn primary" data-f="next">Następny leg</button>` : `<button class="btn" data-f="undo">↶ Cofnij</button><button class="btn" data-f="end">Zapisz i zakończ</button><button class="btn primary" data-f="next">Zapisz i nowy leg</button>`;
  }
  showModal('finModal');
}
$('finBtns').onclick = e => {
  const f = e.target.dataset.f;
  if (f==='undo') undo();
  else if (f==='cont') continueLeg();
  else if (f==='stop') endLegEarly();
  else if (f==='next') saveLegAnd('leg');
  else if (f==='end') saveLegAnd('end');
};
let cfFn = null;
function promptBox(title, text, value, ok, fn, secret){
  confirmBox(title, text, ok, () => fn($('cfInput').value));
  $('cfInput').type = secret ? 'password' : 'text'; $('cfInput').maxLength = secret ? 40 : 20;
  $('cfIcon').style.display = secret ? '' : 'none';
  $('cfInput').style.display = ''; $('cfInput').value = value; setTimeout(() => { $('cfInput').focus(); $('cfInput').select(); }, 30);
}
$('cfInput').addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); $('cfOk').click(); } });
function confirmBox(title, text, ok, fn){
  $('cfInput').style.display = 'none'; $('cfIcon').style.display = 'none';
  $('cfTitle').textContent = title; $('cfText').textContent = text; $('cfOk').textContent = ok; cfFn = fn; showModal('cfModal');
}
$('cfCancel').onclick = () => hideModal('cfModal');
$('cfOk').onclick = () => { hideModal('cfModal'); const f = cfFn; cfFn = null; if (f) f(); };

/* ---------- RANKING: PUNKTY ZA MIEJSCE W LEGU ----------
   Każdy gracz zaczyna z 1000 pkt.
   2 graczy: leg nie liczy się do rankingu – wyjątek: leg turniejowy (+20 / −20).
   3 graczy: +20, 0, −20 · 4 graczy: +20, +10, 0, −20.
   Od 5 graczy: miejsca 1–3 = +20, +10, +5; ostatnie = −20, a każde miejsce wyżej dostaje połowę
   kary miejsca pod nim (−10, −5, −2,5…); od 7 graczy 4. miejsce = 0. Ułamków się nie zaokrągla.
   Wynik = 1000 + suma punktów z liczonych legów (+ bonusy turniejowe za miejsce).
   Miejsce w rankingu od 10 liczonych legów; remis: więcej 1. miejsc w liczonych legach, dalej miejsce dzielone.
   Ranking jest zawsze przeliczany od zera ze wszystkich zapisanych legów w kolejności dat. */
const ELO_START = 1000;
const RANK_MIN_LEGS = 10;
function legPointsTable(n){
  if (n < 2) return [];
  if (n === 2) return [20, -20];
  if (n === 3) return [20, 0, -20];
  if (n === 4) return [20, 10, 0, -20];
  const top = n >= 7 ? [20, 10, 5, 0] : [20, 10, 5];
  const pen = [];
  for (let i = 0, v = -20; i < n - top.length; i++, v /= 2) pen.unshift(v);
  return top.concat(pen);
}
const legCountsN = (n, tour) => n >= 3 || (n === 2 && !!tour);
/* leg turniejowy = należy do istniejącego turnieju (legi usuniętego turnieju liczą się jak zwykłe) */
const legCounts = L => legCountsN(L.players.length, L.tm && tours().some(t => L.tm.startsWith(t.id + ':')));
let eloState = null;
/* punkty (w setnych) dla graczy legu; ten sam numer miejsca = średnia punktów zajętych pozycji */
function legDeltas(state, ps){
  const n = ps.length, tbl = legPointsTable(n);
  const keys = ps.map(p => p.n.toLowerCase());
  const before = keys.map(k => state.R.has(k) ? state.R.get(k) : ELO_START * 100);
  const order = ps.map((p, i) => i).sort((x, y) => ps[x].pl - ps[y].pl);
  const pts = new Array(n).fill(0);
  for (let i = 0; i < n; ){
    let j = i; while (j + 1 < n && ps[order[j + 1]].pl === ps[order[i]].pl) j++;
    let sum = 0; for (let q = i; q <= j; q++) sum += tbl[q];
    for (let q = i; q <= j; q++) pts[order[q]] = sum / (j - i + 1);
    i = j + 1;
  }
  return { keys, before, d:pts.map(v => v * 100), Ks:[] };
}
function computeElo(){
  const state = { R:new Map(), M:new Map(), W:new Map(), PL:new Map(), PEAK:new Map(), LAST:new Map(), hist:new Map(), matches:[], bonuses:[] };
  const evs = ST.legs.map((L, i) => ({ d:L.d, L, i })).concat(tourBonusEvents().map((b, i) => ({ d:b.d, B:b, i:1e9 + i })))
    .sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.i - b.i);
  for (const ev of evs){
    if (ev.B){
      const rec = { d:ev.d, t:ev.B.t, rows:[] };
      ev.B.awards.forEach(aw => {
        const k = aw.n.toLowerCase(), b = state.R.has(k) ? state.R.get(k) : ELO_START * 100, after = b + aw.pts;
        state.R.set(k, after);
        state.PEAK.set(k, Math.max(state.PEAK.has(k) ? state.PEAK.get(k) : ELO_START * 100, after));
        state.LAST.set(k, aw.pts);
        if (!state.hist.has(k)) state.hist.set(k, []);
        state.hist.get(k).push({ d:ev.d, idx:state.matches.length - 0.5, b:b / 100, dd:aw.pts / 100, a:after / 100, k:'–', pl:aw.place, np:ev.B.np, bonus:true, tname:ev.B.t.name, mult:aw.mult, base:aw.base });
        rec.rows.push({ key:k, name:aw.n, pl:aw.place, b:b / 100, dd:aw.pts / 100, a:after / 100 });
      });
      state.bonuses.push(rec);
      continue;
    }
    const L = ev.L;
    L.players.forEach(p => { delete p.eb; delete p.ed; delete p.ea; delete p.k; });
    if (!legCounts(L)) continue;
    const ps = L.players;
    const { keys, before, d } = legDeltas(state, ps);
    const mi = state.matches.length;
    const rec = { L, idx:mi, rows:[] };
    ps.forEach((p, i) => {
      const k = keys[i], after = before[i] + d[i];
      state.R.set(k, after);
      state.M.set(k, (state.M.get(k) || 0) + 1);
      if (p.pl === 1) state.W.set(k, (state.W.get(k) || 0) + 1);
      { const c = state.PL.get(k) || [0, 0, 0]; if (p.pl >= 1 && p.pl <= 3) c[p.pl - 1]++; state.PL.set(k, c); }
      state.PEAK.set(k, Math.max(state.PEAK.has(k) ? state.PEAK.get(k) : ELO_START * 100, after));
      state.LAST.set(k, d[i]);
      p.eb = before[i] / 100; p.ed = d[i] / 100; p.ea = after / 100;
      if (!state.hist.has(k)) state.hist.set(k, []);
      state.hist.get(k).push({ d:L.d, idx:mi, b:p.eb, dd:p.ed, a:p.ea, pl:p.pl, np:ps.length, start:L.start, tour:!!L.tm });
      rec.rows.push({ key:k, name:p.n, pl:p.pl, b:p.eb, dd:p.ed, a:p.ea });
    });
    rec.rows.sort((a, b) => a.pl - b.pl);
    state.matches.push(rec);
  }
  eloState = state;
  return state;
}
/* punkty bez zaokrąglania (ułamki zostają: −2.5, −0.625…) */
const fmtNum = v => { const r = Math.round(v * 1e6) / 1e6; return (r < 0 ? '−' : '') + String(Math.abs(r)); };
const fmtElo = fmtNum;
const eloInt = fmtNum;
const fmtD = v => v ? (v > 0 ? '+' : '−') + fmtNum(Math.abs(v)) : '0';
const dCls = v => v > 0 ? 'eup' : v < 0 ? 'edown' : 'esame';

/* line chart: series = [{name, color, muted, pts:[{x,y,tip}]}] */
function eloLineChart(series, opt){
  const W = 640, H = opt.h || 230, pl = 44, pr = opt.pr || 130, pt = 14, pb = 26;
  const all = series.flatMap(s => s.pts);
  if (!all.length) return '<div class="small">Brak meczów z rywalami.</div>';
  let yMin = Math.min(ELO_START, ...all.map(p => p.y)), yMax = Math.max(ELO_START, ...all.map(p => p.y));
  const span = Math.max(20, yMax - yMin); yMin -= span * 0.12; yMax += span * 0.12;
  const STEPS = [5,10,20,25,50,100,200,250,500,1000,2000,5000];
  const step = STEPS[STEPS.findIndex(s => (yMax - yMin) / s <= 6)] || 5000;
  const xMin = opt.xMin, xMax = Math.max(opt.xMax, xMin + 1);
  const X = x => pl + (W - pl - pr) * (x - xMin) / (xMax - xMin), Y = v => pt + (H - pt - pb) * (1 - (v - yMin) / (yMax - yMin));
  let g = '';
  for (let v = Math.ceil(yMin / step) * step; v <= yMax; v += step) g += `<line x1="${pl}" x2="${W-pr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="grid"/><text x="${pl-6}" y="${(Y(v)+4).toFixed(1)}" class="ax" text-anchor="end">${v}</text>`;
  g += `<line x1="${pl}" x2="${W-pr}" y1="${Y(ELO_START).toFixed(1)}" y2="${Y(ELO_START).toFixed(1)}" class="base"/>`;
  const order = series.slice().sort((a, b) => (a.muted ? 0 : 1) - (b.muted ? 0 : 1));
  let lines = '', dots = '', labels = [];
  order.forEach(s => {
    if (!s.pts.length) return;
    const d = s.pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
    lines += `<path d="${d}" fill="none" stroke="${s.muted ? 'rgba(239,230,207,.16)' : s.color}" stroke-width="${s.muted ? 1.5 : 2.5}" stroke-linejoin="round" stroke-linecap="round"/>`;
    if (!s.muted){
      s.pts.forEach(p => { if (p.tip) dots += `<g class="hit" data-tip="${esc(p.tip)}"><circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="10" fill="transparent"/><circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="4" fill="${s.color}" stroke="#1f1f1f" stroke-width="2"/></g>`; });
      const last = s.pts[s.pts.length - 1];
      labels.push({ y:Y(last.y), x:X(last.x), text:`${s.name} ${eloInt(last.y)}`, color:s.color });
    }
  });
  labels.sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i-1].y < 13) labels[i].y = labels[i-1].y + 13;
  const lab = labels.map(l => `<text x="${(l.x + 8).toFixed(1)}" y="${(l.y + 4).toFixed(1)}" class="lbl" fill="${l.color}">${esc(l.text)}</text>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.aria || 'Rozwój punktów')}">${g}${lines}${dots}${lab}
    <text x="${pl}" y="${H-6}" class="ax">${esc(opt.left || '')}</text><text x="${W-pr}" y="${H-6}" class="ax" text-anchor="end">${esc(opt.right || '')}</text></svg>`;
}
const HL_COLORS = ['#efe6cf', '#d7263d', '#1b9e5a'];
let eloHL = null, eloRecentN = 6;
function renderEloRanking(ag){
  const st = eloState;
  const ranked = ag.filter(a => a.mElo > 0).sort((x, y) => (y.ranked - x.ranked) || y.elo - x.elo);
  if (!st.matches.length){ $('eloChart').innerHTML = '<div class="small">Wykres pojawi się po pierwszym legu liczonym do rankingu (3+ graczy albo leg turniejowy).</div>'; $('eloChips').innerHTML = ''; $('eloRecent').innerHTML = '<div class="small">Brak meczów.</div>'; $('eloMore').style.display = 'none'; return; }
  if (!eloHL) eloHL = ranked.slice(0, 3).map(a => a.key);
  eloHL = eloHL.filter(k => ranked.some(a => a.key === k));
  const series = ranked.map(a => {
    const h = st.hist.get(a.key) || [];
    const ci = eloHL.indexOf(a.key);
    const pts = h.length ? [{ x:h[0].idx - 0.5, y:h[0].b }].concat(h.map(e => ({ x:e.idx, y:e.a, tip: e.bonus ? `${a.name} · ${fmtDate(e.d)} · bonus: ${e.tname} · ${fmtD(e.dd)} → ${fmtElo(e.a)}` : `${a.name} · ${fmtDate(e.d)} · ${e.pl}/${e.np} miejsce · ${fmtD(e.dd)} → ${fmtElo(e.a)}` }))) : [];
    return { name:a.name, color:ci >= 0 ? HL_COLORS[ci] : null, muted:ci < 0, pts };
  });
  const first = st.matches[0].L.d, last = st.matches[st.matches.length - 1].L.d;
  $('eloChart').innerHTML = eloLineChart(series, { xMin:-0.6, xMax:st.matches.length - 1, left:fmtDate(first), right:`${fmtDate(last)} · ${st.matches.length} meczów`, aria:'Rozwój rankingu – suma punktów' });
  $('eloChips').innerHTML = '<span class="small">Wyróżnij (max 3):</span> ' + ranked.map(a => {
    const ci = eloHL.indexOf(a.key);
    return `<button class="chip ${ci >= 0 ? 'on' : ''}" data-hl="${esc(a.key)}">${ci >= 0 ? `<span class="dot" style="background:${HL_COLORS[ci]}"></span>` : ''}${esc(a.name)} <span class="small">${eloInt(a.elo)}</span></button>`;
  }).join('');
  const recent = st.matches.map(m => ({ d:m.L.d, m })).concat(st.bonuses.map(b => ({ d:b.d, b }))).sort((x, y) => x.d < y.d ? 1 : x.d > y.d ? -1 : (y.b ? 1 : 0) - (x.b ? 1 : 0)).slice(0, eloRecentN)
    .map(x => x.m || Object.assign({ bonus:true }, x.b));
  $('eloRecent').innerHTML = recent.map(m => m.bonus ? `<div class="erow ebonus"><div class="small">${fmtDate(m.d)}, ${fmtTime(m.d)} · ${ICO_TOUR} bonus turniejowy · <a class="plink" data-tour="${esc(m.t.id)}">${esc(m.t.name)}</a></div><div class="echips">${m.rows.map(r => `<span class="echip"><b>${MEDAL[r.pl-1] || r.pl + '.'}</b> <a class="plink" data-prof="${esc(r.key)}">${esc(r.name)}</a> ${eloInt(r.a)} <span class="${dCls(r.dd)}">${fmtD(r.dd)}</span></span>`).join('')}</div></div>` : `<div class="erow"><div class="small">${fmtDate(m.L.d)}, ${fmtTime(m.L.d)} · ${m.L.start} · ${m.L.np} graczy</div><div class="echips">${m.rows.map(r => `<span class="echip"><b>${MEDAL[r.pl-1] || r.pl + '.'}</b> <a class="plink" data-prof="${esc(r.key)}">${esc(r.name)}</a> ${eloInt(r.a)} <span class="${dCls(r.dd)}">${fmtD(r.dd)}</span></span>`).join('')}</div></div>`).join('');
  $('eloMore').style.display = st.matches.length + st.bonuses.length > eloRecentN ? '' : 'none';
}
$('eloChips').addEventListener('click', e => {
  const b = e.target.closest('[data-hl]'); if (!b) return;
  const k = b.dataset.hl, i = eloHL.indexOf(k);
  if (i >= 0) eloHL.splice(i, 1); else { if (eloHL.length >= 3) eloHL.shift(); eloHL.push(k); }
  renderEloRanking(aggregate());
});
$('eloMore').onclick = () => { eloRecentN += 10; renderEloRanking(aggregate()); };
function eloProfileHtml(P){
  const h = (eloState && eloState.hist.get(P.key)) || [];
  if (!h.length) return tourProfileHtml(P) + `<div class="card" style="margin-top:12px"><div class="sechead">Ranking</div><div class="small">Brak legów liczonych do rankingu (3+ graczy albo turniejowych) – 0 pkt.</div></div>`;
  const pts = [{ x:h[0].idx - 0.5, y:h[0].b }].concat(h.map(e => ({ x:e.idx, y:e.a, tip: e.bonus ? `${fmtDate(e.d)} · bonus turniejowy · ${e.tname} · ${e.pl}. miejsce · ${fmtD(e.dd)} → ${fmtElo(e.a)}` : `${fmtDate(e.d)} · ${e.pl}/${e.np} miejsce · ${fmtD(e.dd)} → ${fmtElo(e.a)}` })));
  const chart = eloLineChart([{ name:P.name, color:HL_COLORS[0], muted:false, pts }], { xMin:h[0].idx - 0.6, xMax:h[h.length-1].idx, left:fmtDate(h[0].d), right:`${fmtDate(h[h.length-1].d)} · ${h.length} meczów`, pr:104, aria:'Rozwój punktów gracza' });
  const rows = h.slice().reverse().map(e => e.bonus ? `<tr class="ebonus"><td class="l">${fmtDate(e.d)}, ${fmtTime(e.d)}</td><td colspan="2" class="l">${ICO_TOUR} ${esc(e.tname)} · ${MEDAL[e.pl-1] || ''} ${e.pl}. miejsce</td><td>${fmtElo(e.b)}</td><td class="${dCls(e.dd)}">${fmtD(e.dd)}</td><td><b>${fmtElo(e.a)}</b></td></tr>` : `<tr><td class="l">${fmtDate(e.d)}, ${fmtTime(e.d)}</td><td>${e.start}${e.tour ? ' ' + ICO_TOUR : ''}</td><td>${MEDAL[e.pl-1] || ''} ${e.pl}/${e.np}</td><td>${fmtElo(e.b)}</td><td class="${dCls(e.dd)}">${fmtD(e.dd)}</td><td><b>${fmtElo(e.a)}</b></td></tr>`).join('');
  return tourProfileHtml(P) + `<div class="pgrid">
    <div class="card"><div class="sechead">Rozwój punktów</div>${chart}<div class="small">Przerywana linia = 1000 pkt (start). Najedź na punkt, żeby zobaczyć leg.</div></div>
    <div class="card"><div class="sechead">Historia punktów</div><div class="tblwrap ehist"><table class="tbl sm"><tr><th class="l">Data</th><th>Gra</th><th>Miejsce</th><th>Przed</th><th>Punkty</th><th>Po</th></tr>${rows}</table></div></div>
  </div>`;
}

/* ================= TURNIEJE – silnik =================
   Turniej = zapisana struktura (format, ustawienia, zawodnicy w kolejności rozstawienia z ELO na starcie)
   + legi z ST.legs oznaczone tm = "<id turnieju>:<id meczu>". Wyniki meczów, drabinka, miejsca i bonusy
   są zawsze wyliczane od nowa, więc usunięcie legu w zarządzaniu cofa też wynik meczu. */
const T_FMT = { se:'Puchar (pojedyncza eliminacja)', de:'Podwójna eliminacja', rr:'Każdy z każdym', gk:'Grupy + puchar' };
const T_FMT_SHORT = { se:'Puchar', de:'Podwójna eliminacja', rr:'Każdy z każdym', gk:'Grupy + puchar' };
const BYE = '\u0000BYE';
const tours = () => (Array.isArray(ST.tournaments) ? ST.tournaments : (ST.tournaments = []));
const GLET = 'ABCDEFGHIJKLMNOP';

function seedOrder(n){
  let o = [0];
  while (o.length < n){ const m = o.length * 2; o = o.flatMap(s => [s, m - 1 - s]); }
  return o;
}
const pow2 = n => { let N = 1; while (N < n) N *= 2; return N; };
function koRoundName(cnt){
  return cnt === 1 ? 'Finał' : cnt === 2 ? 'Półfinał' : cnt === 4 ? 'Ćwierćfinał' : `1/${cnt} finału`;
}
function rrRounds(n){
  const a = [...Array(n).keys()]; if (n % 2) a.push(-1);
  const m = a.length, rounds = [];
  for (let r = 0; r < m - 1; r++){
    const pr = [];
    for (let i = 0; i < m / 2; i++){ const x = a[i], y = a[m - 1 - i]; if (x >= 0 && y >= 0) pr.push(r % 2 ? [y, x] : [x, y]); }
    rounds.push(pr);
    a.splice(1, 0, a.pop());
  }
  return rounds;
}
/* podział na grupy wężykiem wg rozstawienia: A B C D D C B A … */
function groupSplit(n, g){
  const G = [...Array(g)].map(() => []);
  for (let i = 0; i < n; i++){ const row = Math.floor(i / g), c = i % g; G[row % 2 ? g - 1 - c : c].push(i); }
  return G;
}

function seBracket(ms, P, srcs, t, lblPre){
  const n = srcs.length, N = Math.max(2, pow2(n)), ord = seedOrder(N), R = Math.log2(N);
  let prev = [];
  for (let r = 1; r <= R; r++){
    const cnt = N >> r, cur = [];
    for (let i = 0; i < cnt; i++){
      const slots = r === 1 ? [ord[2*i], ord[2*i+1]].map(s => s < n ? srcs[s] : { bye:1 }) : [{ w:prev[2*i] }, { w:prev[2*i+1] }];
      const id = `${P}${r}-${i+1}`;
      ms.push({ id, st:P, r, i, slots, bo: r === R ? t.boF : t.bo, lbl:(lblPre || '') + koRoundName(cnt), col:r });
      cur.push(id);
    }
    prev = cur;
  }
  const out = { R, final:prev[0], third:null };
  if (t.third && R >= 2){
    const sf = ms.filter(m => m.st === P && m.r === R - 1).map(m => m.id);
    out.third = P + '3P';
    ms.push({ id:out.third, st:P + '3', r:R, i:1, slots:[{ l:sf[0] }, { l:sf[1] }], bo:t.bo, lbl:'Mecz o 3. miejsce', col:R });
  }
  return out;
}
function deBracket(ms, srcs, t){
  const n = srcs.length, N = Math.max(4, pow2(n)), K = Math.log2(N), ord = seedOrder(N);
  const W = [null];
  for (let r = 1; r <= K; r++){
    const cnt = N >> r, ids = [];
    for (let i = 0; i < cnt; i++){
      const slots = r === 1 ? [ord[2*i], ord[2*i+1]].map(s => s < n ? srcs[s] : { bye:1 }) : [{ w:W[r-1][2*i] }, { w:W[r-1][2*i+1] }];
      const id = `W${r}-${i+1}`;
      ms.push({ id, st:'W', r, i, slots, bo:t.bo, lbl: r === K ? 'Finał górnej drabinki' : `Górna · ${koRoundName(cnt)}`, col:r });
      ids.push(id);
    }
    W.push(ids);
  }
  let L = [], lr = 1;
  for (let i = 0; i < N / 4; i++){ const id = `L1-${i+1}`; ms.push({ id, st:'L', r:1, i, slots:[{ l:W[1][2*i] }, { l:W[1][2*i+1] }], bo:t.bo, lbl:'Dolna · runda 1', col:1 }); L.push(id); }
  for (let r = 2; r <= K; r++){
    lr++;
    const cnt = L.length, nx = [];
    for (let i = 0; i < cnt; i++){
      const j = r % 2 === 0 ? cnt - 1 - i : i;
      const id = `L${lr}-${i+1}`;
      ms.push({ id, st:'L', r:lr, i, slots:[{ w:L[i] }, { l:W[r][j] }], bo:t.bo, lbl: r === K ? 'Finał dolnej drabinki' : `Dolna · runda ${lr}`, col:lr });
      nx.push(id);
    }
    L = nx;
    if (r < K){
      lr++;
      const nx2 = [];
      for (let i = 0; i < L.length / 2; i++){ const id = `L${lr}-${i+1}`; ms.push({ id, st:'L', r:lr, i, slots:[{ w:L[2*i] }, { w:L[2*i+1] }], bo:t.bo, lbl:`Dolna · runda ${lr}`, col:lr }); nx2.push(id); }
      L = nx2;
    }
  }
  ms.push({ id:'GF', st:'GF', r:1, i:0, slots:[{ w:W[K][0] }, { w:L[0] }], bo:t.boF, lbl:'Wielki finał', col:1 });
  return { K, LR:lr, final:'GF' };
}
function buildStructure(t){
  const n = t.players.length, ms = [], srcs = t.players.map((_, i) => ({ seed:i }));
  const S = { ms, groups:null, ko:null };
  if (t.fmt === 'se') S.ko = seBracket(ms, 'K', srcs, t);
  else if (t.fmt === 'de') S.ko = deBracket(ms, srcs, t);
  else if (t.fmt === 'rr'){
    rrRounds(n).forEach((pr, r) => pr.forEach(([a, b], i) => ms.push({ id:`R${r+1}-${i+1}`, st:'R', r:r+1, i, g:0, slots:[srcs[a], srcs[b]], bo:t.bo, lbl:`Kolejka ${r+1}` })));
    S.groups = [{ name:'Tabela', idx:[...Array(n).keys()] }];
  } else if (t.fmt === 'gk'){
    const G = groupSplit(n, t.groups);
    S.groups = G.map((idx, g) => ({ name:'Grupa ' + GLET[g], idx }));
    G.forEach((idx, g) => rrRounds(idx.length).forEach((pr, r) => pr.forEach(([a, b], i) => ms.push({ id:`G${GLET[g]}${r+1}-${i+1}`, st:'G', g, r:r+1, i, slots:[srcs[idx[a]], srcs[idx[b]]], bo:t.bo, lbl:`Grupa ${GLET[g]} · kolejka ${r+1}` }))));
    const ksrc = [];
    for (let q = 0; q < t.adv; q++) G.forEach((idx, g) => { if (q < idx.length) ksrc.push({ gp:[g, q] }); });
    S.ko = seBracket(ms, 'K', ksrc, t);
  }
  return S;
}

function rrTable(t, grp, matches){
  const names = t.players.map(p => p.n);
  const rows = grp.idx.map(i => ({ i, n:names[i], seed:i, mp:0, w:0, l:0, lw:0, ll:0, pts:0 }));
  const R = new Map(rows.map(r => [r.n.toLowerCase(), r]));
  let done = true;
  for (const m of matches){
    if (!m.done){ done = false; continue; }
    const a = R.get(m.p[0].toLowerCase()), b = R.get(m.p[1].toLowerCase());
    if (!a || !b) continue;
    a.mp++; b.mp++; a.lw += m.sc[0]; a.ll += m.sc[1]; b.lw += m.sc[1]; b.ll += m.sc[0];
    const wa = m.win.toLowerCase() === a.n.toLowerCase();
    (wa ? a : b).w++; (wa ? b : a).l++; (wa ? a : b).pts += 2;
  }
  const h2h = (x, y) => { const m = matches.find(m => m.done && m.p.some(p => p.toLowerCase() === x.n.toLowerCase()) && m.p.some(p => p.toLowerCase() === y.n.toLowerCase())); return m ? (m.win.toLowerCase() === x.n.toLowerCase() ? -1 : 1) : 0; };
  rows.sort((x, y) => (y.pts - x.pts) || ((y.lw - y.ll) - (x.lw - x.ll)) || (y.lw - x.lw) || h2h(x, y) || (x.seed - y.seed));
  return { name:grp.name, rows, done:done && matches.length > 0 };
}

const tmKey = (t, m) => t.id + ':' + m.id;
function resolveTour(t){
  if (t.fmt === 'de' && DE_SIZES.includes(t.players.length)) return resolveDE(t);
  const S0 = buildStructure(t), by = new Map(), names = t.players.map(p => p.n);
  const legsBy = new Map();
  ST.legs.forEach(L => { if (L.tm && L.tm.startsWith(t.id + ':')){ const k = L.tm; if (!legsBy.has(k)) legsBy.set(k, []); legsBy.get(k).push(L); } });
  const res = { t, ms:S0.ms, by, groups:S0.groups, ko:S0.ko, tables:null };
  const gMatches = g => S0.ms.filter(m => (m.st === 'G' || m.st === 'R') && m.g === g);
  const val = src => {
    if (src.seed !== undefined) return names[src.seed];
    if (src.bye) return BYE;
    if (src.w || src.l){ const m = by.get(src.w || src.l); if (!m || !m.done) return null; return src.w ? m.win : m.lose; }
    if (src.gp){ const tb = res.tables && res.tables[src.gp[0]]; if (!tb || !tb.done) return null; const row = tb.rows[src.gp[1]]; return row ? row.n : BYE; }
    return null;
  };
  for (const m of S0.ms){
    if (m.st === 'K' && t.fmt === 'gk' && !res.tables) res.tables = S0.groups.map((grp, g) => rrTable(t, grp, gMatches(g)));
    m.p = m.slots.map(val); m.sc = [0, 0]; m.legs = []; m.done = false; m.win = m.lose = null; m.dEnd = null;
    if (m.p[0] === null || m.p[1] === null){ m.state = 'wait'; by.set(m.id, m); continue; }
    if (m.p[0] === BYE || m.p[1] === BYE){
      m.done = true; m.bye = true; m.state = 'bye';
      m.win = m.p[0] === BYE ? m.p[1] : m.p[0]; m.lose = BYE;
      by.set(m.id, m); continue;
    }
    const keys = m.p.map(x => x.toLowerCase());
    m.legs = (legsBy.get(tmKey(t, m)) || []).filter(L => L.players.length === 2 && L.players.every(p => keys.includes(p.n.toLowerCase()))).sort((a, b) => a.d < b.d ? -1 : 1);
    m.legs.forEach(L => { const w = L.players.find(p => p.pl === 1); const wi = w ? keys.indexOf(w.n.toLowerCase()) : -1; if (wi >= 0) m.sc[wi]++; });
    const wo = t.wo && t.wo[m.id];
    let wi = -1;
    if (wo && keys.includes(String(wo.w).toLowerCase())){ wi = keys.indexOf(String(wo.w).toLowerCase()); m.wo = true; m.dEnd = wo.d; }
    else if (m.sc[0] >= m.bo || m.sc[1] >= m.bo){ wi = m.sc[0] >= m.bo ? 0 : 1; m.dEnd = m.legs[m.legs.length - 1].d; }
    if (wi >= 0){ m.done = true; m.state = 'done'; m.win = m.p[wi]; m.lose = m.p[1 - wi]; }
    else m.state = m.legs.length ? 'live' : 'ready';
    by.set(m.id, m);
  }
  if (S0.groups && !res.tables) res.tables = S0.groups.map((grp, g) => rrTable(t, grp, gMatches(g)));
  finishTour(res);
  return res;
}

/* miejsca końcowe; przy remisie (np. dwóch przegranych półfinalistów) to samo miejsce */
function finishTour(res){
  const { t, by, ms } = res;
  const real = x => x && x !== BYE;
  let done = false;
  const places = [];
  const elimGroups = [];
  if (t.fmt === 'rr'){
    done = ms.length > 0 && ms.every(m => m.done);
    if (done) res.tables[0].rows.forEach((r, i) => places.push({ n:r.n, place:i + 1 }));
  } else {
    const fin = by.get(res.ko.final);
    const third = res.ko.third ? by.get(res.ko.third) : null;
    done = !!(fin && fin.done && (!third || third.done));
    if (done){
      if (t.fmt === 'de'){
        for (let r = 1; r <= res.ko.LR; r++) elimGroups.push(ms.filter(m => m.st === 'L' && m.r === r).map(m => m.lose));
        elimGroups.push([fin.lose]);
      } else {
        for (let r = 1; r < res.ko.R; r++){
          if (third && r === res.ko.R - 1) continue;
          elimGroups.push(ms.filter(m => m.st === 'K' && m.r === r).map(m => m.lose));
        }
        if (third){ elimGroups.push([third.lose]); elimGroups.push([third.win]); }
        elimGroups.push([fin.lose]);
      }
      const koN = new Set(ms.filter(m => m.st === 'K' || m.st === 'W').flatMap(m => m.p).filter(real).map(x => x.toLowerCase())).size;
      let remaining = koN;
      for (const g of elimGroups){
        const el = g.filter(real); if (!el.length) continue;
        const place = remaining - el.length + 1;
        el.forEach(n => places.push({ n, place }));
        remaining -= el.length;
      }
      places.push({ n:fin.win, place:1 });
      if (t.fmt === 'gk'){
        const inKo = new Set(places.map(p => p.n.toLowerCase()));
        const rest = [];
        res.tables.forEach(tb => tb.rows.forEach((r, pos) => { if (!inKo.has(r.n.toLowerCase())) rest.push({ ...r, pos }); }));
        rest.sort((x, y) => (x.pos - y.pos) || (y.pts / Math.max(1, y.mp) - x.pts / Math.max(1, x.mp)) || ((y.lw - y.ll) - (x.lw - x.ll)) || (y.lw - x.lw) || (x.seed - y.seed));
        rest.forEach((r, i) => places.push({ n:r.n, place:koN + i + 1 }));
      }
      places.sort((a, b) => a.place - b.place);
    }
  }
  res.done = done;
  res.started = ms.some(m => m.done && !m.bye);
  res.dEnd = done ? ms.reduce((mx, m) => (m.dEnd && m.dEnd > mx ? m.dEnd : mx), t.created) : null;
  res.places = places;
  res.champion = done ? (places.find(p => p.place === 1) || {}).n : null;
  res.awards = done ? tourAwards(t, places) : [];
  res.next = ms.filter(m => m.state === 'ready' || m.state === 'live');
  return res;
}
const avgE0 = t => t.players.reduce((s, p) => s + p.e0, 0) / Math.max(1, t.players.length);
/* bonus za miejsce w turnieju: punkty bez mnożnika (dawny mnożnik za ELO wyłączony) */
function upsetMult(t, e0){
  return 1; /* system punktów: bonus bez mnożnika */
  const m = 1 + (avgE0(t) - e0) / 200;
  return Math.round(Math.min(2, Math.max(0.5, m)) * 100) / 100;
}
function tourAwards(t, places){
  return places.map(p => {
    const pl = t.players.find(x => x.n.toLowerCase() === p.n.toLowerCase());
    const base = (t.bonus && t.bonus[p.place - 1]) || 0;
    const mult = upsetMult(t, pl ? pl.e0 : ELO_START);
    return { n:p.n, place:p.place, base, mult, pts:Math.round(base * mult * 100) };
  }).filter(a => a.pts);
}
/* zdarzenia bonusowe do przeliczania ELO (po ostatnim legu turnieju) */
function tourBonusEvents(){
  const ev = [];
  tours().forEach(t => {
    let r; try{ r = resolveTour(t); }catch(e){ return; }
    if (!r.done || !r.awards.length) return;
    const d = new Date(new Date(r.dEnd).getTime() + 1).toISOString();
    ev.push({ d, t, awards:r.awards, np:t.players.length });
  });
  return ev;
}

/* ===== Podwójna eliminacja wg regulaminu: 4/8/16/32 graczy, bez wolnych losów,
   pary ustalane przed każdą rundą wg ELO na starcie (najwyższe z najniższym),
   w rundach dołączenia unikanie rewanżów, wielki finał + ewentualny mecz decydujący. ===== */
const DE_SIZES = [4, 8, 16, 32];
function resolveDE(t){
  const names = t.players.map(p => p.n), n = names.length, K = Math.round(Math.log2(n));
  const rank = new Map(names.map((x, i) => [x.toLowerCase(), i]));          // 0 = najwyższe ELO (remisy rozlosowane przy tworzeniu)
  const byRank = arr => arr.slice().sort((a, b) => rank.get(a.toLowerCase()) - rank.get(b.toLowerCase()));
  const legsBy = new Map();
  ST.legs.forEach(L => { if (L.tm && L.tm.startsWith(t.id + ':')){ if (!legsBy.has(L.tm)) legsBy.set(L.tm, []); legsBy.get(L.tm).push(L); } });
  const ms = [], by = new Map(), played = new Set();
  const pairKey = (a, b) => [a.toLowerCase(), b.toLowerCase()].sort().join('|');
  const mk = (id, st, r, col, lbl, bo, p) => {
    const m = { id, st, r, i:ms.filter(x => x.st === st && x.r === r).length, col, lbl, bo, slots:[], p:p || [null, null], sc:[0, 0], legs:[], done:false, win:null, lose:null, dEnd:null };
    if (m.p[0] === null || m.p[1] === null){ m.state = 'wait'; }
    else {
      const keys = m.p.map(x => x.toLowerCase());
      m.legs = (legsBy.get(t.id + ':' + id) || []).filter(L => L.players.length === 2 && L.players.every(q => keys.includes(q.n.toLowerCase()))).sort((a, b) => a.d < b.d ? -1 : 1);
      m.legs.forEach(L => { const w = L.players.find(q => q.pl === 1); const wi = w ? keys.indexOf(w.n.toLowerCase()) : -1; if (wi >= 0) m.sc[wi]++; });
      const wo = t.wo && t.wo[id];
      let wi = -1;
      if (wo && keys.includes(String(wo.w).toLowerCase())){ wi = keys.indexOf(String(wo.w).toLowerCase()); m.wo = true; m.dEnd = wo.d; }
      else if (m.sc[0] >= bo || m.sc[1] >= bo){ wi = m.sc[0] >= bo ? 0 : 1; m.dEnd = m.legs[m.legs.length - 1].d; }
      if (wi >= 0){ m.done = true; m.state = 'done'; m.win = m.p[wi]; m.lose = m.p[1 - wi]; played.add(pairKey(m.p[0], m.p[1])); }
      else m.state = m.legs.length ? 'live' : 'ready';
    }
    ms.push(m); by.set(id, m); return m;
  };
  /* runda: lista par albo null (jeszcze nieznana) -> mecze; zwraca {win, lose} albo null gdy nie wszystkie rozegrane */
  const round = (st, r, col, lbl, bo, pairs, count) => {
    const list = [];
    for (let i = 0; i < count; i++) list.push(mk(`${st}${r}-${i + 1}`, st, r, col, lbl, bo, pairs ? pairs[i] : null));
    if (!pairs || list.some(m => !m.done)) return null;
    return { win:list.map(m => m.win), lose:list.map(m => m.lose) };
  };
  const highLow = arr => { const a = byRank(arr), out = []; for (let i = 0; i < a.length / 2; i++) out.push([a[i], a[a.length - 1 - i]]); return out; };
  const joinPairs = (surv, drop) => {
    const sv = byRank(surv), d = byRank(drop).reverse(), m = sv.length;
    const re = (a, b) => played.has(pairKey(a, b));
    if (!sv.some((x, i) => re(x, d[i]))) return sv.map((x, i) => [x, d[i]]);
    /* para z ELO byłaby rewanżem: szukamy ustawienia bez rewanży, jak najbliższego kolejności ELO
       (najpierw zamiana z sąsiednią parą, potem coraz dalej); rewanż zostaje tylko, gdy nie da się go uniknąć */
    const used = new Array(m).fill(false), pick = [];
    const dfs = i => {
      if (i === m) return true;
      const cand = [i]; for (let k = 1; k < m; k++) cand.push(i + k, i - k);
      for (const j of cand){
        if (j < 0 || j >= m || used[j] || re(sv[i], d[j])) continue;
        used[j] = true; pick.push(j);
        if (dfs(i + 1)) return true;
        used[j] = false; pick.pop();
      }
      return false;
    };
    if (dfs(0)) return sv.map((x, i) => [x, d[pick[i]]]);
    const pr = sv.map((x, i) => [x, d[i]]);
    for (let i = 0; i < m; i++){
      if (!re(pr[i][0], pr[i][1])) continue;
      for (const j of [i + 1, i - 1]){
        if (j < 0 || j >= m) continue;
        if (!re(pr[i][0], pr[j][1]) && !re(pr[j][0], pr[i][1])){ const tmp = pr[i][1]; pr[i][1] = pr[j][1]; pr[j][1] = tmp; break; }
      }
    }
    return pr;
  };
  const LR = 2 * K - 2;
  let wAlive = names.slice(), drops = [], wRes = [];
  for (let r = 1; r <= K; r++){
    const cnt = n >> r;
    const res = round('W', r, r, r === K ? 'Finał koszyka 1' : `Koszyk 1 · runda ${r}`, t.bo, wAlive ? highLow(wAlive) : null, cnt);
    wRes[r] = res; drops[r] = res ? res.lose : null; wAlive = res ? res.win : null;
  }
  let lAlive = null, lr = 0;
  { lr = 1; const res = round('L', 1, 1, K === 1 ? 'Finał koszyka 2' : 'Koszyk 2 · runda 1', t.bo, drops[1] ? highLow(drops[1]) : null, n / 4); lAlive = res ? res.win : null; }
  for (let r = 2; r <= K; r++){
    lr++;
    const cnt = n >> r;
    const res = round('L', lr, lr, r === K ? 'Finał koszyka 2' : `Koszyk 2 · runda ${lr} (dołączenie)`, t.bo, lAlive && drops[r] ? joinPairs(lAlive, drops[r]) : null, cnt);
    lAlive = res ? res.win : null;
    if (r < K){
      lr++;
      const res2 = round('L', lr, lr, `Koszyk 2 · runda ${lr}`, t.bo, lAlive ? highLow(lAlive) : null, cnt / 2);
      lAlive = res2 ? res2.win : null;
    }
  }
  const wChamp = wAlive && wAlive[0], lChamp = lAlive && lAlive[0];
  const gf = mk('GF', 'GF', 1, 1, 'Wielki finał', t.boF, wChamp && lChamp ? [wChamp, lChamp] : null);
  let final = 'GF';
  if (gf.done && gf.win === lChamp){ mk('GF2', 'GF', 2, 2, 'Mecz decydujący', t.boF, [gf.p[0], gf.p[1]]); final = 'GF2'; }
  const res = { t, ms, by, groups:null, tables:null, ko:{ final, LR, K } };
  finishTour(res);
  return res;
}

/* ---------- STATS / RANKING ---------- */
const RATING_K = 6, RATING_MIN = 3;
function aggregate(){
  const E = computeElo();
  const M = new Map();
  for (const L of ST.legs) for (const p of L.players){
    const key = p.n.toLowerCase();
    let a = M.get(key);
    if (!a){ a = { key, name:p.n, legs:0, w:0, s:0, t:0, pts:0, dt:0, bt:0, co:0, c180:0, c140:0, c100:0, bestLeg:null, beat:0, opp:0, plSum:0, npSum:0, mp:0 }; M.set(key,a); }
    a.name = p.n; a.legs++;
    if (L.np > 1){ if (p.pl===1) a.w++; else if (p.pl===2) a.s++; else if (p.pl===3) a.t++; a.beat += L.np - p.pl; a.opp += L.np - 1; a.plSum += p.pl; a.npSum += L.np; a.mp++; }
    a.pts += p.pt; a.dt += p.dt;
    a.bt = Math.max(a.bt, p.bt||0); a.co = Math.max(a.co, p.co||0);
    a.c180 += p.c180||0; a.c140 += p.c140||0; a.c100 += p.c100||0;
    if (p.fin && (!a.bestLeg || p.dt < a.bestLeg.dt)) a.bestLeg = { dt:p.dt, start:L.start };
  }
  const list = [...M.values()];
  // Współczynnik: % pokonanych rywali; start od 50 (RATING_K wirtualnych rywali), klasyfikacja od RATING_MIN legów z rywalami
  list.forEach(a => {
    a.avg = a.dt ? a.pts/a.dt*3 : 0; a.wp = a.legs ? a.w/a.legs : 0;
    a.rating = (a.beat + RATING_K/2) / (a.opp + RATING_K) * 100;
    a.ranked = a.mp >= RATING_MIN;
    a.avgPl = a.mp ? a.plSum/a.mp : 0; a.avgNp = a.mp ? a.npSum/a.mp : 0;
  });
  list.forEach(a => {
    a.elo = (E.R.has(a.key) ? E.R.get(a.key) : ELO_START*100) / 100;
    a.mElo = E.M.get(a.key) || 0;
    a.firsts = E.W.get(a.key) || 0;
    a.cpl = E.PL.get(a.key) || [0, 0, 0];
    a.peak = (E.PEAK.has(a.key) ? E.PEAK.get(a.key) : ELO_START*100) / 100;
    a.lastD = E.LAST.has(a.key) ? E.LAST.get(a.key) / 100 : null;
    a.ranked = a.mElo >= RANK_MIN_LEGS;
  });
  list.sort((x,y) => (y.ranked - x.ranked) || y.elo - x.elo || y.firsts - x.firsts || y.mElo - x.mElo || x.name.localeCompare(y.name,'pl'));
  /* miejsce dzielone przy tej samej sumie punktów i liczbie 1. miejsc */
  list.forEach((a,i) => {
    if (!a.ranked){ a.rank = null; return; }
    const prev = list[i - 1];
    a.rank = prev && prev.ranked && prev.elo === a.elo && prev.firsts === a.firsts ? prev.rank : i + 1;
  });
  return list;
}
const fmtDate = iso => { try{ const d = new Date(iso); return d.toLocaleDateString('pl-PL',{day:'numeric',month:'short'}); }catch(e){ return ''; } };
function topList(items, el, fmt){
  $(el).innerHTML = items.length ? items.map(fmt).join('') : '<li class="small">Brak danych – zagrajcie leg!</li>';
}
function renderStats(){
  const ag = aggregate();
  const firstUn = ag.findIndex(a => !a.ranked);
  $('rankTbl').innerHTML = `<tr><th>#</th><th class="l">Gracz</th><th title="Suma punktów za miejsca w liczonych legach">Punkty</th><th title="Punkty z ostatniego liczonego legu">Ost. zmiana</th><th title="Legi liczone do rankingu: 3+ graczy oraz legi turniejowe">Legi</th><th title="Najwyższa osiągnięta suma">Najwyżej</th><th title="Średnie zajęte miejsce / średnia liczba graczy w legu">Śr. miejsce</th><th title="1. miejsca w liczonych legach">${MEDAL[0]}</th><th title="2. miejsca w liczonych legach">${MEDAL[1]}</th><th title="3. miejsca w liczonych legach">${MEDAL[2]}</th><th>% wygr.</th><th>Śr.</th><th>Max tura</th><th>Max check</th><th>180</th><th>140+</th><th>100+</th><th>Najkr. leg</th></tr>` +
    (ag.length ? ag.map((a,i) => (i === firstUn ? `<tr class="unr-h"><td colspan="18" class="l small">Niesklasyfikowani – mniej niż ${RANK_MIN_LEGS} liczonych legów</td></tr>` : '') +
      `<tr class="${a.ranked ? '' : 'unr'}"><td>${a.rank || '–'}</td><td class="l"><a class="plink" data-prof="${esc(a.key)}"><b>${esc(a.name)}</b></a></td><td class="coef"><b>${eloInt(a.elo)}</b></td><td class="${a.lastD == null ? '' : dCls(a.lastD)}">${a.lastD == null ? '–' : fmtD(a.lastD)}</td><td>${a.mElo}${a.ranked ? '' : ` <span class="small">/ ${RANK_MIN_LEGS}</span>`}</td><td>${a.mElo ? eloInt(a.peak) : '–'}</td><td>${a.mp ? `${a.avgPl.toFixed(1)} <span class="small">/ ${a.avgNp.toFixed(1)}</span>` : '–'}</td><td>${a.cpl[0]}</td><td>${a.cpl[1]}</td><td>${a.cpl[2]}</td><td>${Math.round(a.wp*100)}%</td><td>${a.avg.toFixed(1)}</td><td>${a.bt||'–'}</td><td>${a.co||'–'}</td><td>${a.c180}</td><td>${a.c140}</td><td>${a.c100}</td><td>${a.bestLeg ? a.bestLeg.dt + (a.bestLeg.start!==501?` <span class="small">(${a.bestLeg.start})</span>`:'') : '–'}</td></tr>`).join('')
      : `<tr><td colspan="18" class="small" style="text-align:center;padding:16px">Jeszcze nie ma zapisanych legów.</td></tr>`);
  renderEloRanking(ag);
  const flat = [];
  ST.legs.forEach(L => L.players.forEach(p => flat.push({ ...p, d:L.d, start:L.start })));
  const li = (main, who, extra) => `<li><span class="rv">${main}</span><span class="rn">${esc(who)}</span><span class="small">${extra}</span></li>`;
  topList(flat.filter(p=>p.bt>0).sort((a,b)=>b.bt-a.bt).slice(0,5), 'recTurn', p => li(p.bt, p.n, fmtDate(p.d)));
  topList(flat.filter(p=>p.co>0).sort((a,b)=>b.co-a.co).slice(0,5), 'recCo', p => li(p.co, p.n, fmtDate(p.d)));
  topList(flat.filter(p=>p.fin && p.pl===1).sort((a,b)=>a.dt-b.dt).slice(0,5), 'recLeg', p => li(p.dt + ' lotek', p.n, `${p.start} · ${fmtDate(p.d)}`));
  topList(flat.filter(p=>p.dt>=9).map(p=>({...p, avg:p.pt/p.dt*3})).sort((a,b)=>b.avg-a.avg).slice(0,5), 'recAvg', p => li(p.avg.toFixed(1), p.n, fmtDate(p.d)));
  renderManage();
  renderSyncInfo();
}
$('btnRank').onclick = () => { view = view==='stats' ? 'main' : 'stats'; render(); };
$('btnPlayers').onclick = () => { view = view==='players' ? 'main' : 'players'; render(); if (view==='players') setTimeout(() => { try{ $('plSearch').focus({preventScroll:true}); }catch(e){} }, 50); };
$('plBack').onclick = () => { view = 'main'; render(); };
document.addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g){ view = g.dataset.go; render(); } });
$('statsBack').onclick = () => { view = 'main'; render(); };
$('delAll').onclick = () => requireAdmin(() => { if (!ST.legs.length) return; confirmBox('Wyczyścić wszystkie statystyki?', `Ranking, rekordy i ${legsWord(ST.legs.length)} zostaną usunięte. Lista zawodników zostaje.`, 'Wyczyść', () => mutate('Wyczyszczono wszystkie statystyki', () => { ST.legs = []; })); });
$('mgUnlock').onclick = () => requireAdmin(() => {}, 'Podaj hasło, żeby zarządzać historią legów.');
$('mgLock').onclick = lockAdmin;
$('mgPin').onclick = changePin;

/* ---------- ADMIN LOCK (password for managing / deleting stats) ---------- */
// compact SHA-256 (sync, works without secure context)
function sha256(str){
  const K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const bytes = Array.from(unescape(encodeURIComponent(str)), c => c.charCodeAt(0));
  const l = bytes.length * 8;
  bytes.push(0x80); while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (l >>> (i*8)) & 255);
  let H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const rot = (x,n) => (x >>> n) | (x << (32-n));
  for (let o = 0; o < bytes.length; o += 64){
    const W = new Array(64);
    for (let i = 0; i < 16; i++) W[i] = (bytes[o+i*4]<<24)|(bytes[o+i*4+1]<<16)|(bytes[o+i*4+2]<<8)|bytes[o+i*4+3];
    for (let i = 16; i < 64; i++){ const s0 = rot(W[i-15],7)^rot(W[i-15],18)^(W[i-15]>>>3), s1 = rot(W[i-2],17)^rot(W[i-2],19)^(W[i-2]>>>10); W[i] = (W[i-16]+s0+W[i-7]+s1)|0; }
    let [a,b,c,d,e,f,g,h] = H;
    for (let i = 0; i < 64; i++){
      const t1 = (h + (rot(e,6)^rot(e,11)^rot(e,25)) + ((e&f)^(~e&g)) + K[i] + W[i])|0;
      const t2 = ((rot(a,2)^rot(a,13)^rot(a,22)) + ((a&b)^(a&c)^(b&c)))|0;
      h = g; g = f; f = e; e = (d + t1)|0; d = c; c = b; b = a; a = (t1 + t2)|0;
    }
    H = [H[0]+a|0,H[1]+b|0,H[2]+c|0,H[3]+d|0,H[4]+e|0,H[5]+f|0,H[6]+g|0,H[7]+h|0];
  }
  return H.map(x => (x >>> 0).toString(16).padStart(8,'0')).join('');
}
const PIN_DEFAULT = { s:'dart-social', h:sha256('dart-social|2112') };
const pinCfg = () => (ST.pin && ST.pin.s && ST.pin.h) ? ST.pin : PIN_DEFAULT;
const pinOk = pw => sha256(pinCfg().s + '|' + pw) === pinCfg().h;
const UNLOCK_MS = 5 * 60 * 1000;
let unlockedUntil = 0, badTries = 0, lockoutUntil = 0;
const isUnlocked = () => Date.now() < unlockedUntil;
const touchAdmin = () => { if (isUnlocked()) unlockedUntil = Date.now() + UNLOCK_MS; };
function lockAdmin(){ unlockedUntil = 0; if (view === 'stats') renderManage(); }
function requireAdmin(fn, why){
  if (isUnlocked()){ touchAdmin(); fn(); return; }
  if (Date.now() < lockoutUntil){
    confirmBox('Za dużo prób', `Spróbuj ponownie za ${Math.ceil((lockoutUntil - Date.now())/1000)} s.`, 'OK', null); return;
  }
  promptBox('Podaj hasło', why || 'Ta czynność zmienia statystyki, więc jest chroniona hasłem.', '', 'Odblokuj', pw => {
    if (pinOk(pw)){
      badTries = 0; unlockedUntil = Date.now() + UNLOCK_MS;
      fn();
      if (view === 'stats') renderManage();
    } else {
      badTries++;
      if (badTries >= 5){ lockoutUntil = Date.now() + 30000; badTries = 0; confirmBox('Złe hasło', 'Za dużo nieudanych prób – blokada na 30 sekund.', 'OK', null); }
      else setTimeout(() => requireAdmin(fn, `Złe hasło – spróbuj jeszcze raz (próba ${badTries + 1} z 5).`), 30);
    }
  }, true);
}
function changePin(){
  requireAdmin(() => promptBox('Nowe hasło', 'Co najmniej 4 znaki. Zapamiętaj je – bez niego nie da się nic usunąć.', '', 'Dalej', p1 => {
    if (p1.length < 4){ confirmBox('Za krótkie', 'Hasło musi mieć co najmniej 4 znaki.', 'OK', null); return; }
    setTimeout(() => promptBox('Powtórz nowe hasło', 'Wpisz to samo hasło jeszcze raz.', '', 'Zapisz hasło', p2 => {
      if (p1 !== p2){ confirmBox('Hasła się różnią', 'Spróbuj jeszcze raz.', 'OK', null); return; }
      const s = Math.random().toString(36).slice(2, 10);
      ST.pin = { s, h:sha256(s + '|' + p1) };
      saveStats();
      confirmBox('Hasło zmienione', 'Nowe hasło działa od teraz.', 'OK', null);
    }, true), 30);
  }, true));
}
setInterval(() => { if (!isUnlocked() && view === 'stats' && $('mgBody') && $('mgBody').style.display !== 'none') renderManage(); }, 10000);

/* ---------- STATS MANAGEMENT (delete with undo) ---------- */
let undoSnap = null, undoTimer = null, undoDesc = '';
const MF = { p:'', from:'', to:'' };
const pad2 = n => String(n).padStart(2,'0');
const dayKey = iso => { const d = new Date(iso); return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`; };
const fmtDay = k => { try{ const [y,m,d] = k.split('-').map(Number); return new Date(y, m-1, d).toLocaleDateString('pl-PL', { weekday:'long', day:'numeric', month:'long', year:'numeric' }); }catch(e){ return k; } };
const fmtTime = iso => { try{ return new Date(iso).toLocaleTimeString('pl-PL', { hour:'2-digit', minute:'2-digit' }); }catch(e){ return ''; } };
const plural = (n, one, few, many) => n === 1 ? one : (n%10>=2 && n%10<=4 && (n%100<12 || n%100>14)) ? few : many;
const legsWord = n => `${n} ${plural(n,'leg','legi','legów')}`;

/* removes one player's entry from a leg; remaining players keep their order, places close up */
function dropPlayer(L, key){
  L.players = L.players.filter(p => p.n.toLowerCase() !== key);
  L.players.sort((a,b) => a.pl - b.pl).forEach((p,i) => p.pl = i + 1);
  L.np = L.players.length;
}
function mutate(desc, fn){
  if (undoTimer) commitPending();
  undoSnap = JSON.stringify({ legs:ST.legs, roster:roster() });
  fn();
  ST.legs = ST.legs.filter(L => L.players.length);
  undoDesc = desc;
  render();
  showUndo();
  undoTimer = setTimeout(commitPending, 9000);
}
function commitPending(){
  if (!undoTimer) return;
  clearTimeout(undoTimer); undoTimer = null; undoSnap = null;
  $('undoBar').classList.remove('show');
  saveStats();
}
function undoLast(){
  if (!undoSnap) return;
  clearTimeout(undoTimer); undoTimer = null;
  const s = JSON.parse(undoSnap); undoSnap = null;
  ST.legs = s.legs; ST.roster = s.roster;
  $('undoBar').classList.remove('show');
  render();
}
function showUndo(){
  const b = $('undoBar');
  $('undoText').textContent = undoDesc;
  const bar = $('undoProg'); bar.style.transition = 'none'; bar.style.width = '100%';
  b.classList.add('show');
  requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = 'width 9s linear'; bar.style.width = '0%'; }));
}
$('undoBtn').onclick = undoLast;
$('undoOk').onclick = commitPending;
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') commitPending(); });
window.addEventListener('pagehide', commitPending);

function filteredLegs(){
  return ST.legs.map((L,i) => ({ L, i })).filter(({L}) => {
    const k = dayKey(L.d);
    if (MF.from && k < MF.from) return false;
    if (MF.to && k > MF.to) return false;
    if (MF.p && !L.players.some(p => p.n.toLowerCase() === MF.p)) return false;
    return true;
  });
}
function renderManage(){
  const un = isUnlocked();
  $('mgBody').style.display = un ? '' : 'none';
  $('mgLocked').style.display = un ? 'none' : '';
  if (!un) return;
  const names = allPlayers().filter(a => a.legs).sort((x,y) => x.name.localeCompare(y.name,'pl'));
  if (MF.p && !names.some(a => a.key === MF.p)) MF.p = '';
  $('mfPlayer').innerHTML = '<option value="">Wszyscy gracze</option>' + names.map(a => `<option value="${esc(a.key)}" ${a.key===MF.p?'selected':''}>${esc(a.name)}</option>`).join('');
  $('mfFrom').value = MF.from; $('mfTo').value = MF.to;
  const list = filteredLegs();
  const pName = MF.p ? (names.find(a => a.key === MF.p) || {}).name : '';
  const filtered = MF.p || MF.from || MF.to;
  $('mfSummary').innerHTML = ST.legs.length
    ? `${filtered ? 'Pasuje' : 'Wszystkich'}: <b>${legsWord(list.length)}</b>${filtered ? ` z ${ST.legs.length}` : ''}`
    : 'Brak zapisanych legów.';
  $('mfBulk').innerHTML = !list.length ? '' :
    (MF.p ? `<button class="btn" data-bulk="player">Usuń wyniki: ${esc(pName)} (${legsWord(list.length)})</button>` : '') +
    (filtered ? `<button class="btn danger" data-bulk="legs">Usuń ${MF.p ? 'całe ' : ''}pokazane legi (${list.length})</button>` : '');
  $('mfClear').style.display = filtered ? '' : 'none';
  // group by day, newest first
  const days = new Map();
  list.slice().reverse().forEach(x => { const k = dayKey(x.L.d); if (!days.has(k)) days.set(k, []); days.get(k).push(x); });
  let h = '';
  days.forEach((arr, k) => {
    h += `<div class="day"><div class="day-h"><div><b class="day-t">${fmtDay(k)}</b><span class="small"> · ${legsWord(arr.length)}</span></div>
      <button class="btn sm danger" data-delday="${k}">Usuń ${arr.length === 1 ? 'leg' : 'te legi'} z dnia</button></div>`;
    arr.forEach(({L,i}) => {
      const ps = L.players.slice().sort((a,b) => a.pl - b.pl);
      h += `<details class="legrow"><summary><span class="lr-time">${fmtTime(L.d)}</span><span class="lr-game">${L.start}${L.out==='double'?' DO':''}</span><span class="lr-pl">${ps.map(p => `<span class="${MF.p===p.n.toLowerCase()?'me':''}">${MEDAL[p.pl-1]||p.pl+'.'} ${esc(p.n)}</span>`).join('')}</span><span class="lr-more">▾</span></summary>
        <div class="lr-body"><div class="tblwrap"><table class="tbl sm"><tr><th>Miejsce</th><th class="l">Gracz</th><th>Śr.</th><th>Lotki</th><th>Max</th><th>Checkout</th><th title="Ranking przed → po i punkty za miejsce">Ranking</th></tr>
        ${ps.map(p => `<tr><td>${MEDAL[p.pl-1]||''} ${p.pl}.</td><td class="l"><a class="plink" data-prof="${esc(p.n.toLowerCase())}">${esc(p.n)}</a> <button class="btn sm rmx" data-rmp="${i}" data-key="${esc(p.n.toLowerCase())}" title="Usuń tylko tego gracza z tego legu">✕ usuń z legu</button></td><td>${p.dt ? (p.pt/p.dt*3).toFixed(1) : '–'}</td><td>${p.dt}</td><td>${p.bt||'–'}</td><td>${p.co||'–'}</td><td class="nowrap">${p.ea != null ? `${fmtElo(p.eb)} → <b>${fmtElo(p.ea)}</b> <span class="${dCls(p.ed)}">${fmtD(p.ed)}</span>` : '<span class="small">nie liczy się</span>'}</td></tr>`).join('')}
        </table></div>
        <div class="actions" style="margin-top:8px"><button class="btn sm danger" data-delleg="${i}">🗑 Usuń cały leg</button></div>
        <div class="small" style="margin-top:6px">Po usunięciu gracza z legu pozostali przesuwają się na wolne miejsca.</div></div></details>`;
    });
    h += `</div>`;
  });
  $('legLog').innerHTML = h || (ST.legs.length ? '<div class="small" style="padding:8px 0">Nic nie pasuje do filtrów.</div>' : '');
}
$('mfPlayer').onchange = e => { MF.p = e.target.value; renderManage(); };
$('mfFrom').onchange = e => { MF.from = e.target.value; renderManage(); };
$('mfTo').onchange = e => { MF.to = e.target.value; renderManage(); };
$('mfClear').onclick = () => { MF.p = MF.from = MF.to = ''; renderManage(); };
$('legLog').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (!isUnlocked()){ renderManage(); return; } touchAdmin();
  if (b.dataset.delleg !== undefined){
    const L = ST.legs[+b.dataset.delleg]; if (!L) return;
    mutate(`Usunięto leg z ${fmtDate(L.d)}, ${fmtTime(L.d)}`, () => { ST.legs.splice(+b.dataset.delleg, 1); });
  } else if (b.dataset.rmp !== undefined){
    const L = ST.legs[+b.dataset.rmp]; if (!L) return;
    const p = L.players.find(x => x.n.toLowerCase() === b.dataset.key);
    mutate(`Usunięto ${p ? p.n : 'gracza'} z legu ${fmtTime(L.d)}`, () => dropPlayer(L, b.dataset.key));
  } else if (b.dataset.delday){
    const k = b.dataset.delday;
    const idx = new Set(filteredLegs().filter(x => dayKey(x.L.d) === k).map(x => x.i));
    confirmBox('Usunąć legi z tego dnia?', `${fmtDay(k)}: ${legsWord(idx.size)}${MF.p ? ' (tylko te z wybranym graczem)' : ''}. Przez kilka sekund będzie można to cofnąć.`, 'Usuń', () =>
      mutate(`Usunięto ${legsWord(idx.size)} z ${fmtDay(k)}`, () => { ST.legs = ST.legs.filter((_,i) => !idx.has(i)); }));
  }
});
$('mfBulk').addEventListener('click', e => {
  const b = e.target.closest('[data-bulk]'); if (!b) return;
  if (!isUnlocked()){ renderManage(); return; } touchAdmin();
  const list = filteredLegs(), idx = new Set(list.map(x => x.i));
  if (b.dataset.bulk === 'legs'){
    confirmBox('Usunąć pokazane legi?', `${legsWord(idx.size)} zostanie usuniętych w całości, ze wszystkimi graczami.`, 'Usuń', () =>
      mutate(`Usunięto ${legsWord(idx.size)}`, () => { ST.legs = ST.legs.filter((_,i) => !idx.has(i)); }));
  } else {
    const key = MF.p, name = (allPlayers().find(a => a.key === key) || {}).name || key;
    confirmBox(`Usunąć wyniki: ${name}?`, `${name} zniknie z ${legsWord(idx.size)}${MF.from||MF.to ? ' z wybranego okresu' : ''}. Pozostali gracze w tych legach zostają.`, 'Usuń', () =>
      mutate(`Usunięto wyniki: ${name} (${legsWord(idx.size)})`, () => { ST.legs.forEach((L,i) => { if (idx.has(i)) dropPlayer(L, key); }); }));
  }
});
function wipePlayerStats(key, name, alsoRoster){
  const n = ST.legs.filter(L => L.players.some(p => p.n.toLowerCase() === key)).length;
  mutate(alsoRoster ? `Usunięto zawodnika ${name}` : `Usunięto statystyki: ${name} (${legsWord(n)})`, () => {
    ST.legs.forEach(L => dropPlayer(L, key));
    if (alsoRoster){ ST.roster = roster().filter(rr => rr.n.toLowerCase() !== key); ST.drills = drills().filter(d => d.p.toLowerCase() !== key); }
  });
}

function saveFile(name, text){
  const blob = new Blob([text], { type: /\.csv$/i.test(name) ? 'text/csv;charset=utf-8' : 'application/json' });
  const url = URL.createObjectURL(blob);
  const el = document.createElement('a'); el.href = url; el.download = name;
  document.body.appendChild(el); el.click(); el.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return Promise.resolve('saved');
}
/* ---------- EXPORT (JSON backup + CSV for Excel) ---------- */
const csvCell = v => { const s = String(v == null ? '' : v); return /[";\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const dec = (v, d) => (Number(v) || 0).toFixed(d === undefined ? 1 : d).replace('.', ',');
const toCSV = rows => '﻿' + rows.map(r => r.map(csvCell).join(';')).join('\r\n') + '\r\n';
const stamp = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`; };
function exportJSON(){
  const stats = { rev:ST.rev || 0, legs:ST.legs, roster:roster(), tournaments:tours(), drills:drills() };
  return JSON.stringify({ app:'dart-scorer', version:1, exported:new Date().toISOString(), stats }, null, 1);
}
function exportRankingCSV(){
  const rows = [['Miejsce','Gracz','Punkty','Najwyżej','Liczone legi','1. miejsca (liczone legi)','Ostatnie punkty za miejsce','Pokonani rywale','Wszyscy rywale','Śr. miejsce','Śr. graczy w legu','Legi','1. miejsca','2. miejsca','3. miejsca','% wygranych','Średnia (3 lotki)','Najwyższa tura','Największy checkout','180','140+','100+','Najkrótszy wygrany leg (lotki)','Sklasyfikowany']];
  allPlayers().sort((x,y) => (x.rank||1e9) - (y.rank||1e9) || x.name.localeCompare(y.name,'pl')).forEach(a => {
    rows.push([a.rank || '', a.name, dec(a.elo, 4), dec(a.mElo ? a.peak : ELO_START, 4), a.mElo || 0, a.firsts || 0, a.lastD == null ? '' : dec(a.lastD, 4), a.beat || 0, a.opp || 0, a.mp ? dec(a.avgPl,2) : '', a.mp ? dec(a.avgNp,2) : '', a.legs || 0, a.w || 0, a.s || 0, a.t || 0,
      a.legs ? dec((a.wp||0)*100, 0) : '', a.legs ? dec(a.avg) : '', a.bt || '', a.co || '', a.c180 || 0, a.c140 || 0, a.c100 || 0, a.bestLeg ? a.bestLeg.dt : '', a.ranked ? 'tak' : 'nie']);
  });
  return toCSV(rows);
}
function exportLegsCSV(){
  computeElo();
  const rows = [['Data','Godzina','Gra','Zakończenie','Liczba graczy','Miejsce','Gracz','Skończył','Lotki','Punkty','Średnia (3 lotki)','Najwyższa tura','Checkout','180','140+','100+','Ranking przed','Punkty za miejsce','Ranking po','Tury (rzuty)']];
  ST.legs.slice().sort((x,y) => x.d < y.d ? -1 : 1).forEach(L => {
    L.players.slice().sort((a,b) => a.pl - b.pl).forEach(p => {
      rows.push([dayKey(L.d), fmtTime(L.d), L.start, L.out === 'double' ? 'double out' : 'dowolne', L.np, p.pl, p.n, p.fin ? 'tak' : 'nie', p.dt, p.pt,
        p.dt ? dec(p.pt/p.dt*3) : '', p.bt || '', p.co || '', p.c180 || 0, p.c140 || 0, p.c100 || 0, p.ea != null ? dec(p.eb, 4) : '', p.ea != null ? dec(p.ed, 4) : '', p.ea != null ? dec(p.ea, 4) : '', Array.isArray(p.tu) ? p.tu.join(' | ') : '']);
    });
  });
  return toCSV(rows);
}
async function runExport(kind){
  const info = $('exInfo');
  const files = {
    json:[`dart-social-kopia-${stamp()}.json`, exportJSON],
    rank:[`dart-social-ranking-${stamp()}.csv`, exportRankingCSV],
    legs:[`dart-social-legi-${stamp()}.csv`, exportLegsCSV]
  };
  const [name, make] = files[kind];
  if (kind !== 'json' && !ST.legs.length && !roster().length){ if (info) info.textContent = 'Nie ma jeszcze czego eksportować.'; return; }
  try{
    const res = await saveFile(name, make());
    if (info) info.textContent = res === 'copied' ? `Nie można tu zapisać pliku – zawartość ${name} skopiowano do schowka.` : `Gotowe: ${name}`;
  }catch(e){
    if (info) info.textContent = (e && e.code === 'declined') ? 'Zapis anulowany.' : 'Nie udało się zapisać pliku.';
  }
}
[['exJson','json'],['exRank','rank'],['exLegs','legs']].forEach(([id,k]) => { const b = $(id); if (b) b.onclick = () => runExport(k); });

/* ---------- PLAYERS & PROFILES ---------- */
let profKey = null;
const roster = () => (Array.isArray(ST.roster) ? ST.roster : (ST.roster = []));
function allPlayers(){
  const ag = aggregate();
  const M = new Map(ag.map((a,i) => [a.key, Object.assign({}, a)]));
  roster().forEach(r => {
    const k = r.n.toLowerCase();
    if (!M.has(k)) M.set(k, { key:k, name:r.n, legs:0, w:0, s:0, t:0, avg:0, wp:0, rank:null, elo:ELO_START, mElo:0, peak:ELO_START, lastD:null, ranked:false, mp:0 });
    M.get(k).added = r.added;
  });
  return [...M.values()];
}
function registerNames(names){
  const have = new Set(allPlayers().map(a => a.key));
  let changed = false;
  names.forEach(n => { const k = n.trim().toLowerCase(); if (k && !have.has(k)){ roster().push({ n:n.trim(), added:new Date().toISOString() }); have.add(k); changed = true; } });
  return changed;
}
function turnsStr(pi){
  return S.turns.filter(t => t.p === pi).map(t => t.n ? t.darts.map(d => d.label).join(' ') + (t.bust ? '!' : t.fin ? '*' : '') : '-');
}
function parseLabel(l){
  if (l === '0') return { n:0, m:0, s:0 };
  if (l === 'Bull') return { n:25, m:2, s:50 };
  if (l === '25') return { n:25, m:1, s:25 };
  const m = l[0]==='T' ? 3 : l[0]==='D' ? 2 : 1;
  const n = +(m > 1 ? l.slice(1) : l);
  return { n, m, s:n*m };
}
function profileData(key){
  const r = { legs:0, w:0, s:0, t:0, pts:0, dt:0, bt:0, co:0, coSum:0, coN:0, c180:0, c140:0, c100:0, c60:0, busts:0,
    f9p:0, f9d:0, dd:0, ddHit:0, bestLeg:null, bestAvg:0, hits:new Map(), buckets:[0,0,0,0,0,0,0], doubles:new Map(),
    form:[], h2h:new Map(), recent:[], first:null, last:null, detailed:0, turns:0 };
  ST.legs.forEach(L => L.players.forEach(p => {
    if (p.n.toLowerCase() !== key) return;
    r.legs++;
    if (L.np > 1){ if (p.pl===1) r.w++; else if (p.pl===2) r.s++; else if (p.pl===3) r.t++; }
    r.pts += p.pt; r.dt += p.dt; r.bt = Math.max(r.bt, p.bt||0);
    if (p.co){ r.co = Math.max(r.co, p.co); r.coSum += p.co; r.coN++; }
    r.c180 += p.c180||0; r.c140 += p.c140||0; r.c100 += p.c100||0;
    if (p.fin && (!r.bestLeg || p.dt < r.bestLeg.dt)) r.bestLeg = { dt:p.dt, start:L.start };
    const avg = p.dt ? p.pt/p.dt*3 : 0;
    if (p.dt >= 9) r.bestAvg = Math.max(r.bestAvg, avg);
    r.form.push({ d:L.d, avg, pl:p.pl, np:L.np, start:L.start });
    if (!r.first || L.d < r.first) r.first = L.d;
    if (!r.last || L.d > r.last) r.last = L.d;
    L.players.forEach(o => {
      if (o === p) return;
      const k = o.n.toLowerCase();
      let h = r.h2h.get(k);
      if (!h){ h = { key:k, name:o.n, n:0, win:0, loss:0 }; r.h2h.set(k, h); }
      h.name = o.n; h.n++; if (p.pl < o.pl) h.win++; else h.loss++;
    });
    r.recent.push({ L, p, avg });
    if (!Array.isArray(p.tu)) return;
    r.detailed++;
    let rem = L.start;
    p.tu.forEach((ts, ti) => {
      if (ts === '-') return;
      const bust = ts.endsWith('!'), fin = ts.endsWith('*');
      const labels = ts.replace(/[!*]$/, '').split(' ').filter(Boolean);
      const before = rem; let sum = 0;
      labels.forEach((lb, di) => {
        const h = parseLabel(lb);
        const k = h.m === 0 ? '0' : lb;
        r.hits.set(k, (r.hits.get(k)||0) + 1);
        if (L.out === 'double' && (rem === 50 || (rem <= 40 && rem > 0 && rem % 2 === 0))){ r.dd++; if (fin && di === labels.length-1) r.ddHit++; }
        rem -= h.s; sum += h.s;
      });
      if (bust){ rem = before; r.busts++; }
      const tot = bust ? 0 : sum;
      if (ti < 3){ r.f9p += tot; r.f9d += labels.length; }
      if (labels.length === 3 || bust || fin){
        r.turns++;
        r.buckets[tot>=180?6 : tot>=140?5 : tot>=100?4 : tot>=60?3 : tot>=40?2 : tot>=20?1 : 0]++;
      }
      if (tot >= 60 && tot < 100) r.c60++;
      if (fin){ const lb = labels[labels.length-1]; r.doubles.set(lb, (r.doubles.get(lb)||0) + 1); }
    });
  }));
  r.avg = r.dt ? r.pts/r.dt*3 : 0;
  r.wp = r.legs ? r.w/r.legs : 0;
  r.f9 = r.f9d ? r.f9p/r.f9d*3 : 0;
  r.recent.sort((a,b) => a.L.d < b.L.d ? 1 : -1);
  r.form.sort((a,b) => a.d < b.d ? -1 : 1);
  return r;
}

/* players list */
function hlMatch(name, q){
  if (!q) return esc(name);
  const i = name.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return esc(name);
  return esc(name.slice(0,i)) + '<mark>' + esc(name.slice(i, i+q.length)) + '</mark>' + esc(name.slice(i+q.length));
}
function renderPlayers(){
  const q = $('plSearch').value.trim();
  const list = allPlayers()
    .filter(a => !q || a.name.toLowerCase().includes(q.toLowerCase()))
    .sort((x,y) => (x.rank||1e9) - (y.rank||1e9) || x.name.localeCompare(y.name, 'pl'));
  let h = list.map(a => `<button class="pcard" data-prof="${esc(a.key)}">
      <div class="pc-top"><span class="pc-name">${hlMatch(a.name, q)}</span>${a.rank ? `<span class="pc-rank">#${a.rank}</span>` : ''}</div>
      <div class="pc-meta">${a.legs ? `${eloInt(a.elo)} pkt · ${legsWord(a.legs)} · śr. ${a.avg.toFixed(1)}` : `jeszcze nie grał(a)`}</div>
    </button>`).join('');
  if (!list.length) h = `<div class="small" style="padding:10px 0">${q ? `Nie ma zawodnika „${esc(q)}”. <button class="chip" id="plAddQ">+ Dodaj „${esc(q)}”</button>` : 'Brak zawodników – dodaj pierwszego poniżej.'}</div>`;
  $('plList').innerHTML = h;
  $('plCount').textContent = allPlayers().length ? `${allPlayers().length} zawodników` : '';
  const b = $('plAddQ'); if (b) b.onclick = () => addRosterPlayer(q);
}
function addRosterPlayer(name){
  name = (name||'').trim();
  if (!name){ return; }
  if (allPlayers().some(a => a.key === name.toLowerCase())){ $('plErr').textContent = `„${name}” już jest na liście.`; return; }
  $('plErr').textContent = '';
  roster().push({ n:name, added:new Date().toISOString() });
  $('plNew').value = ''; $('plSearch').value = '';
  profKey = name.toLowerCase(); view = 'profile';
  render(); saveStats();
}
$('plSearch').addEventListener('input', renderPlayers);
$('plAdd').onsubmit = e => { e.preventDefault(); addRosterPlayer($('plNew').value); };
document.addEventListener('click', e => {
  const t = e.target.closest('[data-prof]');
  if (!t) return;
  profKey = t.dataset.prof; view = 'profile'; render(); window.scrollTo(0,0);
});

/* profile */
const tile = (label, value, sub) => `<div class="tile"><div class="t-l">${label}</div><div class="t-v">${value}</div>${sub ? `<div class="t-s">${sub}</div>` : ''}</div>`;
const pct = (a, b) => b ? Math.round(a/b*100) + '%' : '–';
function formChart(form){
  const data = form.slice(-20);
  if (!data.length) return '<div class="small">Brak legów.</div>';
  const W = 600, H = 190, pl = 34, pr = 8, pt = 14, pb = 26;
  const max = Math.max(60, Math.ceil(Math.max(...data.map(d => d.avg)) / 20) * 20);
  const bw = (W - pl - pr) / data.length, y = v => pt + (H-pt-pb) * (1 - v/max);
  const all = data.reduce((s,d) => s + d.avg, 0) / data.length;
  let g = '';
  for (let v = 0; v <= max; v += max/4){ g += `<line x1="${pl}" x2="${W-pr}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${pl-6}" y="${y(v)+4}" class="ax" text-anchor="end">${Math.round(v)}</text>`; }
  const bars = data.map((d,i) => {
    const w = Math.min(34, Math.max(3, bw*0.64)), x = pl + i*bw + (bw - w)/2, top = y(d.avg), h = Math.max(0, y(0) - top), r = Math.min(4, w/2, h);
    const path = `M${x},${y(0)}V${top+r}Q${x},${top} ${x+r},${top}H${x+w-r}Q${x+w},${top} ${x+w},${top+r}V${y(0)}Z`;
    const tip = `${fmtDate(d.d)} · ${d.start} · śr. ${d.avg.toFixed(1)} · miejsce ${d.pl}/${d.np}`;
    return `<g class="hit" data-tip="${esc(tip)}"><rect x="${pl+i*bw}" y="${pt}" width="${bw}" height="${H-pt-pb}" fill="transparent"/><path d="${path}" class="bar"/>${d.pl===1 && d.np>1 ? `<circle cx="${x+w/2}" cy="${top-7}" r="3.5" class="win"/>` : ''}</g>`;
  }).join('');
  const avgLine = `<line x1="${pl}" x2="${W-pr}" y1="${y(all)}" y2="${y(all)}" class="avgl"/><text x="${W-pr}" y="${y(all)-5}" class="ax" text-anchor="end">średnio ${all.toFixed(1)}</text>`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Średnia w ostatnich legach">${g}${bars}${avgLine}<text x="${pl}" y="${H-6}" class="ax">starsze</text><text x="${W-pr}" y="${H-6}" class="ax" text-anchor="end">najnowszy leg</text></svg>
    <div class="small">Słupek = średnia na 3 lotki w jednym legu (ostatnie ${data.length}). Kropka = wygrany leg.</div>`;
}
function bucketBars(b, total){
  const names = ['0–19','20–39','40–59','60–99','100–139','140–179','180'];
  const max = Math.max(1, ...b);
  return names.map((n,i) => `<div class="hb" data-tip="${n}: ${b[i]} tur (${pct(b[i], total)})"><span class="hb-l">${n}</span><span class="hb-t"><span style="width:${(b[i]/max*100).toFixed(1)}%"></span></span><span class="hb-v">${b[i]}</span></div>`).join('');
}
function heatBoard(hits){
  let max = 0; hits.forEach((v,k) => { if (k !== '0') max = Math.max(max, v); });
  const a = (k) => { const v = hits.get(k)||0; return v ? (0.18 + 0.82*Math.sqrt(v/max)).toFixed(2) : 0; };
  const tip = (k, name) => `${name}: ${hits.get(k)||0}×`;
  let h = `<circle r="${R.board}" fill="#1f1f1f"/><g stroke="#1f1f1f" stroke-width="2">`;
  ORDER.forEach((n,i) => {
    const mid = -90 + i*18, a1 = mid-9, a2 = mid+9;
    [['T'+n, R.tIn, R.tOut, 'T'+n], [String(n), R.tOut, R.dIn, String(n)], ['D'+n, R.dIn, R.dOut, 'D'+n]].forEach(([k, r1, r2, nm]) => {
      h += `<path d="${arc(r1,r2,a1,a2)}" fill="#2a2a2a"/><path d="${arc(r1,r2,a1,a2)}" fill="#efe6cf" fill-opacity="${a(k)}" data-tip="${tip(k,nm)}"/>`;
    });
  });
  h += `<circle r="${R.bull}" fill="#2a2a2a"/><circle r="${R.bull}" fill="#efe6cf" fill-opacity="${a('25')}" data-tip="${tip('25','25')}"/>`;
  h += `<circle r="${R.eye}" fill="#2a2a2a" stroke="#1f1f1f" stroke-width="4"/><circle r="${R.eye}" fill="#efe6cf" fill-opacity="${a('Bull')}" data-tip="${tip('Bull','Bull')}"/></g>`;
  h += `<g fill="rgba(239,230,207,.55)" font-family="'Space Grotesk', sans-serif" font-size="24.4" font-weight="500" dominant-baseline="central" text-anchor="middle" pointer-events="none">`;
  ORDER.forEach((n,i) => { const [x,y] = polar(R.num, -90 + i*18); h += `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}">${n}</text>`; });
  return `<svg class="heat" viewBox="-262 -262 524 524">${h}</g></svg>`;
}
function renderProfile(){
  const P = allPlayers().find(a => a.key === profKey);
  if (!P){ view = 'players'; render(); return; }
  const r = profileData(profKey);
  const coAvg = r.coN ? (r.coSum / r.coN).toFixed(1) : '–';
  const totalHits = [...r.hits.values()].reduce((s,v) => s+v, 0);
  const topHits = [...r.hits.entries()].filter(([k]) => k !== '0').sort((a,b) => b[1]-a[1]).slice(0,6);
  const trebles = [...r.hits.entries()].filter(([k]) => k[0]==='T').reduce((s,[,v]) => s+v, 0);
  const misses = r.hits.get('0') || 0;
  const fav = [...r.doubles.entries()].sort((a,b) => b[1]-a[1]).slice(0,5);
  const h2h = [...r.h2h.values()].sort((a,b) => b.n - a.n);
  let h = `<div class="row" style="justify-content:space-between;margin-bottom:10px">
      <button class="btn" data-go="players">← Zawodnicy</button>
      <div class="row pr-admin"><button class="btn sm" id="prRename">✎ Zmień nazwę</button><button class="btn sm danger" id="prDelete">Usuń zawodnika</button></div>
    </div>
    <div class="card prof-head">
      <div class="ph-av">${esc(P.name.slice(0,1).toUpperCase())}</div>
      <div style="flex:1;min-width:0">
        <div class="ph-name">${esc(P.name)}</div>
        <div class="small">${P.rank ? `#${P.rank} w rankingu · ${eloInt(P.elo)} pkt · ` : `${eloInt(P.elo)} pkt · niesklasyfikowany(a) · `}${r.legs ? `${legsWord(r.legs)} · gra od ${fmtDate(r.first)} · ostatnio ${fmtDate(r.last)}` : (P.added ? `dodany(a) ${fmtDate(P.added)} · ` : '') + 'jeszcze bez rozegranych legów'}</div>
      </div>
      <div class="ph-acts">
        <button class="btn h2hbtn ${h2hOpen ? 'on' : ''}" id="prH2H" title="Porównaj z innym zawodnikiem" aria-label="Porównanie H2H">${ICO_H2H}<span>Porównaj</span></button>
        ${S.phase !== 'game' && !S.players.some(n => n.toLowerCase() === P.key) ? `<button class="btn primary" id="prToGame">+ Do następnej gry</button>` : ''}
      </div>
    </div>`;
  h += h2hPanelHtml(P) + h2hCardHtml(P);
  if (!r.legs){
    $('profileView').innerHTML = h + `<div class="card" style="margin-top:12px"><p class="small" style="margin:0">Statystyki pojawią się po pierwszym zapisanym legu.</p></div>`;
    bindProfile(P); return;
  }
  h += `<div class="tiles">
      ${tile('Punkty', eloInt(P.elo), P.mElo ? `najwyżej ${eloInt(P.peak)} · ${P.mElo} liczonych legów${P.mElo < RANK_MIN_LEGS ? ` · do klasyfikacji brakuje ${RANK_MIN_LEGS - P.mElo}` : ''}` : `brak liczonych legów (3+ graczy lub turniejowych)`)}
      ${tile('Śr. miejsce', P.mp ? P.avgPl.toFixed(1) : '–', P.mp ? `z ${P.avgNp.toFixed(1)} graczy · pokonał(a) ${P.beat} z ${P.opp} rywali` : 'brak legów z rywalami')}
      ${tile('Wygrane', `${r.w}`, `${pct(r.w, r.legs)} legów`)}
      ${tile('Podium', `${r.w + r.s + r.t}`, `${MEDAL[1]} ${r.s} · ${MEDAL[2]} ${r.t}`)}
      ${tile('Średnia (3 lotki)', r.avg.toFixed(1), `najlepszy leg ${r.bestAvg ? r.bestAvg.toFixed(1) : '–'}`)}
      ${tile('Średnia 9 pierwszych', r.f9 ? r.f9.toFixed(1) : '–', 'pierwsze 3 tury legu')}
      ${tile('Najwyższa tura', r.bt || '–', `180 × ${r.c180} · 140+ × ${r.c140}`)}
      ${tile('Tury 100+', `${r.c100 + r.c140 + r.c180}`, `60–99 × ${r.c60}`)}
      ${tile('Największy checkout', r.co || '–', `średni ${coAvg} · ${r.coN}× zamknięte`)}
      ${tile('Skuteczność na podwójnych', r.dd ? pct(r.ddHit, r.dd) : '–', r.dd ? `${r.ddHit} z ${r.dd} lotek` : '')}
      ${tile('Najkrótszy wygrany leg', r.bestLeg ? `${r.bestLeg.dt}` : '–', r.bestLeg ? `lotek · ${r.bestLeg.start}` : '')}
      ${tile('Lotki łącznie', `${r.dt}`, `${r.busts} bustów`)}
    </div>
    ${eloProfileHtml(P)}
    <div class="pgrid">
      <div class="card"><div class="sechead">Forma</div>${formChart(r.form)}</div>
      <div class="card"><div class="sechead">Rozkład tur</div>${r.turns ? bucketBars(r.buckets, r.turns) + `<div class="small" style="margin-top:6px">${r.turns} pełnych tur</div>` : '<div class="small">Brak szczegółowych danych.</div>'}</div>
      <div class="card"><div class="sechead">Gdzie trafia</div>${totalHits ? `<div class="heatwrap">${heatBoard(r.hits)}<div><ol class="rec">${topHits.map(([k,v]) => `<li><span class="rv">${k}</span><span class="small">${v}× · ${pct(v,totalHits)}</span></li>`).join('')}</ol><div class="small" style="margin-top:8px">Potrójne: ${pct(trebles,totalHits)} lotek<br>Pudła: ${pct(misses,totalHits)} lotek</div></div></div>` : '<div class="small">Brak szczegółowych danych.</div>'}</div>
      <div class="card"><div class="sechead">Ulubione zamknięcia</div>${fav.length ? `<ol class="rec">${fav.map(([k,v]) => `<li><span class="rv">${k}</span><span class="small">${v}×</span></li>`).join('')}</ol>` : '<div class="small">Jeszcze nic nie zamknął(a).</div>'}</div>
    </div>
    <div class="card" style="margin-top:12px"><div class="sechead">Pojedynki</div>
      ${h2h.length ? `<div class="tblwrap"><table class="tbl sm"><tr><th class="l">Przeciwnik</th><th>Wspólne legi</th><th>Wyżej</th><th>Niżej</th><th class="l" style="width:40%">Bilans</th></tr>${h2h.map(o => `<tr><td class="l"><a class="plink" data-prof="${esc(o.key)}">${esc(o.name)}</a> <button class="btn sm h2hmini" data-h2h="${esc(o.key)}" title="Porównaj H2H">H2H</button></td><td>${o.n}</td><td>${o.win}</td><td>${o.loss}</td><td class="l"><span class="duel"><span style="width:${(o.win/o.n*100).toFixed(1)}%"></span></span></td></tr>`).join('')}</table></div><div class="small" style="margin-top:6px">„Wyżej” = skończył(a) leg na lepszym miejscu niż przeciwnik.</div>` : '<div class="small">Grał(a) tylko sam(a).</div>'}
    </div>
    <div class="card" style="margin-top:12px"><div class="sechead">Ostatnie legi</div>
      <div class="tblwrap"><table class="tbl sm"><tr><th class="l">Data</th><th>Gra</th><th>Miejsce</th><th>Śr.</th><th>Lotki</th><th>Max</th><th>Checkout</th><th></th></tr>${r.recent.slice(0,15).map(x => `<tr><td class="l">${fmtDate(x.L.d)}</td><td>${x.L.start}</td><td>${MEDAL[x.p.pl-1]||''} ${x.p.pl}/${x.L.np}</td><td>${x.avg.toFixed(1)}</td><td>${x.p.dt}</td><td>${x.p.bt||'–'}</td><td>${x.p.co||'–'}</td><td><button class="btn sm" data-prm="${ST.legs.indexOf(x.L)}" title="Usuń ten leg ze statystyk gracza">🗑</button></td></tr>`).join('')}</table></div>
      <div class="actions" style="margin-top:8px"><button class="btn sm" id="prAllLegs">Wszystkie legi gracza (${r.legs}) – zarządzaj →</button></div>
    </div>`;
  if (r.detailed < r.legs) h += `<p class="small">Mapa trafień, rozkład tur, średnia z 9 lotek i skuteczność na podwójnych liczą się z ${r.detailed} z ${r.legs} legów (starsze legi nie miały zapisanych pojedynczych rzutów).</p>`;
  $('profileView').innerHTML = h;
  bindProfile(P);
}
function bindProfile(P){
  bindH2H(P);
  const ren = $('prRename');
  if (ren) ren.onclick = () => promptBox('Zmień nazwę', 'Nowa nazwa zmieni się też we wszystkich zapisanych legach.', P.name, 'Zapisz', v => {
    v = v.trim();
    if (!v || v === P.name) return;
    const nk = v.toLowerCase();
    if (nk !== P.key && allPlayers().some(a => a.key === nk)){ confirmBox('Nazwa zajęta', `Zawodnik „${v}” już istnieje.`, 'OK', null); return; }
    ST.legs.forEach(L => L.players.forEach(p => { if (p.n.toLowerCase() === P.key) p.n = v; }));
    roster().forEach(rr => { if (rr.n.toLowerCase() === P.key) rr.n = v; });
    drills().forEach(d => { if (d.p.toLowerCase() === P.key) d.p = v; });
    if (S.drillP && S.drillP.toLowerCase() === P.key) S.drillP = v;
    if (!roster().some(rr => rr.n.toLowerCase() === nk)) roster().push({ n:v, added:new Date().toISOString() });
    S.players = S.players.map(n => n.toLowerCase() === P.key ? v : n); save();
    profKey = nk; render(); saveStats();
  });
  const del = $('prDelete');
  if (del) del.onclick = () => {
    const n = ST.legs.filter(L => L.players.some(p => p.n.toLowerCase() === P.key)).length;
    confirmBox(`Usunąć zawodnika ${P.name}?`, n ? `Zniknie z listy zawodników razem ze swoimi wynikami z ${legsWord(n)}. Pozostali gracze w tych legach zostają.` : `${P.name} zniknie z listy zawodników.`, 'Usuń', () => {
      view = 'players'; wipePlayerStats(P.key, P.name, true);
    });
  };
  const all = $('prAllLegs');
  if (all) all.onclick = () => { MF.p = P.key; MF.from = MF.to = ''; view = 'stats'; render(); setTimeout(() => $('manageCard').scrollIntoView({ behavior:'smooth' }), 30); };
  $('profileView').querySelectorAll('[data-prm]').forEach(b => b.onclick = () => {
    const L = ST.legs[+b.dataset.prm]; if (!L) return;
    mutate(`Usunięto leg z ${fmtDate(L.d)} ze statystyk: ${P.name}`, () => dropPlayer(L, P.key));
  });
  ['prRename','prDelete'].forEach(id => { const el = $(id); if (el && el.onclick){ const f = el.onclick; el.onclick = ev => requireAdmin(() => f.call(el, ev)); } });
  $('profileView').querySelectorAll('[data-prm]').forEach(el => { const f = el.onclick; el.onclick = ev => requireAdmin(() => f.call(el, ev)); });
  const tg = $('prToGame');
  if (tg) tg.onclick = () => { if (!S.players.some(n => n.toLowerCase() === P.key)) S.players.push(P.name); save(); view = 'main'; render(); };
}
/* ---------- H2H – porównanie dwóch zawodników ---------- */
const ICO_H2H = "<svg class=\"ico h2hico\" aria-hidden=\"true\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"1821.1 1342.6 566.0 360.4\"><g transform=\"matrix(1,0,0,1,-793.1591,-353.354554)\"><g transform=\"matrix(0.716846,0,0,0.716846,1812.575404,448.089315)\"><path d=\"M1221.901,2083.493C1163.83,2054.135 1123.976,1993.904 1123.976,1924.438C1123.976,1826.138 1203.784,1746.33 1302.084,1746.33C1400.385,1746.33 1480.192,1826.138 1480.192,1924.438C1480.192,1959.34 1470.131,1991.911 1452.754,2019.406C1451.246,2021.793 1449.682,2024.142 1448.065,2026.451L1416.701,2026.451C1418.739,2024.163 1420.71,2021.813 1422.61,2019.406C1443.236,1993.273 1455.551,1960.282 1455.551,1924.438C1455.551,1839.737 1386.785,1770.971 1302.084,1770.971C1217.383,1770.971 1148.617,1839.737 1148.617,1924.438C1148.617,1979.759 1177.951,2028.283 1221.901,2055.29C1229.642,2060.046 1237.836,2064.135 1246.403,2067.476C1263.668,2074.21 1282.448,2077.906 1302.084,2077.906C1317.52,2077.906 1332.426,2075.622 1346.484,2071.374C1348.857,2070.657 1351.205,2069.884 1353.529,2069.057L1353.529,2094.992C1351.2,2095.694 1348.851,2096.35 1346.484,2096.958C1332.288,2100.606 1317.411,2102.547 1302.084,2102.547C1282.642,2102.547 1263.923,2099.425 1246.403,2093.655C1237.938,2090.868 1229.753,2087.463 1221.901,2083.493Z\" style=\"fill:rgb(27,158,90);\"/></g><g transform=\"matrix(0.450987,0,0,0.450987,2158.74608,959.718427)\"><path d=\"M1174.633,2086.139C1126.852,2048.415 1096.164,1989.982 1096.164,1924.438C1096.164,1810.788 1188.433,1718.518 1302.084,1718.518C1415.735,1718.518 1508.005,1810.788 1508.005,1924.438C1508.005,1984.046 1482.623,2037.773 1442.087,2075.39C1438.119,2079.072 1434.006,2082.6 1429.757,2085.964C1429.493,2086.172 1429.229,2086.38 1428.965,2086.588L1426.254,2086.588C1415.009,2086.588 1404.225,2091.055 1396.273,2099.006C1394.272,2101.007 1392.492,2103.187 1390.948,2105.509C1389.608,2107.524 1388.447,2109.645 1387.473,2111.848C1383.034,2113.876 1378.511,2115.751 1373.91,2117.466C1351.543,2125.802 1327.341,2130.359 1302.084,2130.359C1270.41,2130.359 1240.396,2123.192 1213.578,2110.393C1199.665,2103.753 1186.611,2095.597 1174.633,2086.139ZM1429.757,2031.663C1454.142,2002.665 1468.838,1965.254 1468.838,1924.438C1468.838,1832.404 1394.118,1757.685 1302.084,1757.685C1210.05,1757.685 1135.33,1832.404 1135.33,1924.438C1135.33,1965.378 1150.115,2002.891 1174.633,2031.926C1185.765,2045.11 1198.905,2056.546 1213.578,2065.76C1239.234,2081.872 1269.579,2091.192 1302.084,2091.192C1334.74,2091.192 1365.216,2081.785 1390.948,2065.535C1405.574,2056.298 1418.667,2044.85 1429.757,2031.663Z\" style=\"fill:rgb(27,158,90);\"/></g><g transform=\"matrix(0.450987,0,0,0.450987,2158.74608,959.718427)\"><path d=\"M1302.084,1796.766C1372.549,1796.766 1429.757,1853.974 1429.757,1924.438C1429.757,1994.903 1372.549,2052.111 1302.084,2052.111C1231.62,2052.111 1174.411,1994.903 1174.411,1924.438C1174.411,1853.974 1231.62,1796.766 1302.084,1796.766ZM1302.084,1835.932C1253.236,1835.932 1213.578,1875.59 1213.578,1924.438C1213.578,1973.286 1253.236,2012.945 1302.084,2012.945C1350.932,2012.945 1390.59,1973.286 1390.59,1924.438C1390.59,1875.59 1350.932,1835.932 1302.084,1835.932Z\" style=\"fill:rgb(27,158,90);\"/></g><g transform=\"matrix(0.450987,0,0,0.450987,2158.74608,959.718427)\"><path d=\"M1302.084,1875.65C1329.011,1875.65 1350.873,1897.511 1350.873,1924.438C1350.873,1951.365 1329.011,1973.227 1302.084,1973.227C1275.157,1973.227 1253.296,1951.365 1253.296,1924.438C1253.296,1897.511 1275.157,1875.65 1302.084,1875.65ZM1302.084,1914.816C1296.774,1914.816 1292.462,1919.128 1292.462,1924.438C1292.462,1929.749 1296.774,1934.06 1302.084,1934.06C1307.395,1934.06 1311.706,1929.749 1311.706,1924.438C1311.706,1919.128 1307.395,1914.816 1302.084,1914.816Z\" style=\"fill:rgb(27,158,90);\"/></g><g transform=\"matrix(0.612238,0,0,0.266945,1096.460286,1529.397747)\"><rect x=\"2817.06\" y=\"1726.678\" width=\"28.851\" height=\"232.232\" style=\"fill:rgb(27,158,90);\"/></g><g transform=\"matrix(0.612238,0,0,0.266945,1131.268945,1529.397747)\"><path d=\"M2845.91,1802.02L2845.91,1958.909L2817.06,1958.909L2817.06,1726.678C2827.566,1749.871 2837.223,1775.075 2845.91,1802.02Z\" style=\"fill:rgb(27,158,90);\"/></g><g transform=\"matrix(0.612238,0,0,0.266945,893.580549,1529.397747)\"><path d=\"M2845.91,1726.677L2845.91,1958.909L2817.06,1958.909L2817.06,1802.02C2825.747,1775.075 2835.404,1749.87 2845.91,1726.677Z\" style=\"fill:rgb(27,158,90);\"/></g><g transform=\"matrix(0.612238,0,0,0.266945,928.389209,1529.397747)\"><path d=\"M2845.91,1631.443L2845.91,1958.909L2817.06,1958.909L2817.06,1672.985C2826.243,1657.749 2835.878,1643.86 2845.91,1631.443Z\" style=\"fill:rgb(27,158,90);\"/></g><g transform=\"matrix(0.612238,0,0,0.561243,928.869188,932.550613)\"><rect x=\"2874.077\" y=\"1602.52\" width=\"28.688\" height=\"388.772\" style=\"fill:rgb(27,158,90);\"/></g><g transform=\"matrix(0.612238,0,0,0.612238,991.074349,850.829465)\"><path d=\"M2960.404,1861.197L2960.404,1958.909L2931.817,1958.909L2931.817,1847.259C2932.954,1848.969 2934.265,1850.575 2935.739,1852.049C2941.596,1857.906 2949.54,1861.197 2957.823,1861.197L2960.404,1861.197ZM2960.404,1602.52L2960.404,1714.874L2957.823,1714.874C2949.54,1714.874 2941.596,1718.165 2935.739,1724.022C2934.265,1725.496 2932.954,1727.102 2931.817,1728.812L2931.817,1602.52L2960.404,1602.52Z\" style=\"fill:rgb(27,158,90);\"/></g><g transform=\"matrix(0.716846,0,0,0.716846,2115.245621,448.089315)\"><path d=\"M1151.414,2019.406C1134.037,1991.911 1123.976,1959.34 1123.976,1924.438C1123.976,1826.138 1203.784,1746.33 1302.084,1746.33C1400.385,1746.33 1480.192,1826.138 1480.192,1924.438C1480.192,1993.849 1440.402,2054.039 1382.406,2083.423C1374.582,2087.387 1366.425,2090.791 1357.991,2093.581C1340.405,2099.398 1321.609,2102.547 1302.084,2102.547C1294.067,2102.547 1286.173,2102.016 1278.435,2100.987C1276.072,2100.673 1273.723,2100.313 1271.39,2099.907L1271.39,2074.83C1273.72,2075.304 1276.068,2075.725 1278.435,2076.091C1286.144,2077.286 1294.042,2077.906 1302.084,2077.906C1321.806,2077.906 1340.664,2074.178 1357.991,2067.388C1366.528,2064.043 1374.693,2059.955 1382.406,2055.204C1426.279,2028.181 1455.551,1979.701 1455.551,1924.438C1455.551,1839.737 1386.785,1770.971 1302.084,1770.971C1217.383,1770.971 1148.617,1839.737 1148.617,1924.438C1148.617,1960.282 1160.932,1993.273 1181.558,2019.406C1183.458,2021.813 1185.429,2024.163 1187.467,2026.451L1156.104,2026.451C1154.486,2024.142 1152.923,2021.793 1151.414,2019.406Z\" style=\"fill:rgb(215,38,61);\"/></g><g transform=\"matrix(0.450987,0,0,0.450987,2461.416298,959.718427)\"><path d=\"M1162.082,2075.39C1121.545,2037.773 1096.164,1984.046 1096.164,1924.438C1096.164,1810.788 1188.433,1718.518 1302.084,1718.518C1415.735,1718.518 1508.005,1810.788 1508.005,1924.438C1508.005,1989.881 1477.41,2048.234 1429.757,2085.964C1417.82,2095.415 1404.813,2103.572 1390.948,2110.222C1364.039,2123.128 1333.899,2130.359 1302.084,2130.359C1289.233,2130.359 1276.655,2129.179 1264.454,2126.922C1260.616,2126.212 1256.815,2125.396 1253.055,2124.476C1252.03,2114.889 1247.758,2105.887 1240.877,2099.006C1233.56,2091.689 1223.844,2087.322 1213.578,2086.672C1212.688,2086.616 1211.794,2086.588 1210.897,2086.588L1175.203,2086.588C1175.013,2086.438 1174.823,2086.289 1174.633,2086.139C1170.305,2082.722 1166.118,2079.136 1162.082,2075.39ZM1429.757,2031.663C1454.142,2002.665 1468.838,1965.254 1468.838,1924.438C1468.838,1832.404 1394.118,1757.685 1302.084,1757.685C1210.05,1757.685 1135.33,1832.404 1135.33,1924.438C1135.33,1965.378 1150.115,2002.891 1174.633,2031.926C1185.765,2045.11 1198.905,2056.546 1213.578,2065.76C1239.234,2081.872 1269.579,2091.192 1302.084,2091.192C1334.74,2091.192 1365.216,2081.785 1390.948,2065.535C1405.574,2056.298 1418.667,2044.85 1429.757,2031.663Z\" style=\"fill:rgb(215,38,61);\"/></g><g transform=\"matrix(0.450987,0,0,0.450987,2461.416298,959.718427)\"><path d=\"M1302.084,1796.766C1372.549,1796.766 1429.757,1853.974 1429.757,1924.438C1429.757,1994.903 1372.549,2052.111 1302.084,2052.111C1231.62,2052.111 1174.411,1994.903 1174.411,1924.438C1174.411,1853.974 1231.62,1796.766 1302.084,1796.766ZM1302.084,1835.932C1253.236,1835.932 1213.578,1875.59 1213.578,1924.438C1213.578,1973.286 1253.236,2012.945 1302.084,2012.945C1350.932,2012.945 1390.59,1973.286 1390.59,1924.438C1390.59,1875.59 1350.932,1835.932 1302.084,1835.932Z\" style=\"fill:rgb(215,38,61);\"/></g><g transform=\"matrix(0.450987,0,0,0.450987,2461.416298,959.718427)\"><path d=\"M1302.084,1875.65C1329.011,1875.65 1350.873,1897.511 1350.873,1924.438C1350.873,1951.365 1329.011,1973.227 1302.084,1973.227C1275.157,1973.227 1253.296,1951.365 1253.296,1924.438C1253.296,1897.511 1275.157,1875.65 1302.084,1875.65ZM1302.084,1914.816C1296.774,1914.816 1292.462,1919.128 1292.462,1924.438C1292.462,1929.749 1296.774,1934.06 1302.084,1934.06C1307.395,1934.06 1311.706,1929.749 1311.706,1924.438C1311.706,1919.128 1307.395,1914.816 1302.084,1914.816Z\" style=\"fill:rgb(215,38,61);\"/></g><g transform=\"matrix(0.612238,0,0,0.266945,1399.130503,1529.397747)\"><path d=\"M2845.91,1672.985L2845.91,1958.909L2817.06,1958.909L2817.06,1631.443C2827.091,1643.86 2836.727,1657.75 2845.91,1672.985Z\" style=\"fill:rgb(215,38,61);\"/></g><g transform=\"matrix(0.612238,0,0,0.266945,1433.939162,1529.397747)\"><path d=\"M2845.91,1802.02L2845.91,1958.909L2817.06,1958.909L2817.06,1726.678C2827.566,1749.871 2837.223,1775.075 2845.91,1802.02Z\" style=\"fill:rgb(215,38,61);\"/></g><g transform=\"matrix(0.612238,0,0,0.266945,1196.250767,1529.397747)\"><path d=\"M2845.91,1726.677L2845.91,1958.909L2817.06,1958.909L2817.06,1802.02C2825.747,1775.075 2835.404,1749.87 2845.91,1726.677Z\" style=\"fill:rgb(215,38,61);\"/></g><g transform=\"matrix(0.612238,0,0,0.266945,1231.059426,1529.397747)\"><rect x=\"2817.06\" y=\"1726.677\" width=\"28.85\" height=\"232.232\" style=\"fill:rgb(215,38,61);\"/></g><g transform=\"matrix(0.612238,0,0,0.561243,1231.539405,932.550613)\"><path d=\"M2902.765,1884.632L2902.765,1991.291L2874.077,1991.291L2874.077,1884.7L2900.791,1884.701C2901.451,1884.701 2902.11,1884.678 2902.765,1884.632ZM2874.077,1725.083L2874.077,1602.52L2902.765,1602.52L2902.765,1725.151C2902.11,1725.106 2901.451,1725.083 2900.791,1725.083L2874.077,1725.083Z\" style=\"fill:rgb(215,38,61);\"/></g><g transform=\"matrix(0.612238,0,0,0.612238,1293.744566,850.829465)\"><rect x=\"2931.817\" y=\"1602.52\" width=\"28.587\" height=\"356.39\" style=\"fill:rgb(215,38,61);\"/></g><g transform=\"matrix(0.526966,0,0,0.526966,1497.628118,702.742774)\"><path d=\"M2435.864,2307.524L2439.704,2289.534L2459.047,2273.341L2484.791,2268.007L2554.574,2270.564L2859.097,2267.591L2882.577,2273.341L2902.332,2287.545L2906.568,2306.792L2906.651,2389.449L2905.759,2415.307L2893.276,2438.807L2868.341,2449.189L2472.124,2447.406L2445.774,2435.814L2437.053,2418.724L2433.784,2354.51L2435.864,2307.524Z\" style=\"fill:rgb(238,229,206);\"/></g><g transform=\"matrix(3.854705,0,0,3.854705,-951.135967,-2569.778572)\"><g transform=\"matrix(0.526966,0,0,0.526966,975.330654,1180.783313)\"><text x=\"0px\" y=\"0px\" style=\"font-family:'Space Grotesk', sans-serif;font-weight:500;font-size:50px;fill:rgb(31,31,31);\">H2H</text></g></g><g transform=\"matrix(0.417448,0,0,0.526966,2406.821194,776.928454)\"><path d=\"M1438.966,2123.028C1454.323,2123.028 1469.051,2127.861 1479.909,2136.463C1490.768,2145.065 1496.869,2156.731 1496.869,2168.897L1496.869,2266.326C1496.869,2278.491 1490.768,2290.158 1479.909,2298.76C1469.051,2307.362 1454.323,2312.195 1438.966,2312.195L946.576,2312.195C931.219,2312.195 916.491,2307.362 905.633,2298.76C894.774,2290.158 888.673,2278.491 888.673,2266.326L888.673,2168.897C888.673,2156.731 894.774,2145.065 905.633,2136.463C916.491,2127.861 931.219,2123.028 946.576,2123.028L1438.966,2123.028ZM1438.966,2132.611L946.576,2132.611C934.428,2132.611 922.777,2136.434 914.187,2143.239C905.597,2150.044 900.771,2159.273 900.771,2168.897L900.771,2266.326C900.771,2275.95 905.597,2285.179 914.187,2291.984C922.777,2298.788 934.428,2302.611 946.576,2302.611L1438.966,2302.611C1451.114,2302.611 1462.765,2298.788 1471.355,2291.984C1479.945,2285.179 1484.771,2275.95 1484.771,2266.326L1484.771,2168.897C1484.771,2159.273 1479.945,2150.044 1471.355,2143.239C1462.765,2136.434 1451.114,2132.611 1438.966,2132.611Z\" style=\"fill:rgb(238,229,206);\"/></g></g></svg>";
const ICO_SEARCH = "<svg class=\"ico\" aria-hidden=\"true\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"824.3 508.9 151.5 182.3\"><g id=\"lupa\"><g transform=\"matrix(0.199435,-0.115144,0.115144,0.199435,410.190469,342.182751)\"><path d=\"M1302.084,1718.518C1415.735,1718.518 1508.005,1810.788 1508.005,1924.438C1508.005,2038.089 1415.735,2130.359 1302.084,2130.359C1188.433,2130.359 1096.164,2038.089 1096.164,1924.438C1096.164,1810.788 1188.433,1718.518 1302.084,1718.518ZM1302.084,1757.685C1210.05,1757.685 1135.33,1832.404 1135.33,1924.438C1135.33,2016.472 1210.05,2091.192 1302.084,2091.192C1394.118,2091.192 1468.838,2016.472 1468.838,1924.438C1468.838,1832.404 1394.118,1757.685 1302.084,1757.685Z\" style=\"fill:currentColor;\"/></g><g transform=\"matrix(0.199435,-0.115144,0.115144,0.199435,410.190469,342.182751)\"><path d=\"M1302.084,1796.766C1372.549,1796.766 1429.757,1853.974 1429.757,1924.438C1429.757,1994.903 1372.549,2052.111 1302.084,2052.111C1231.62,2052.111 1174.411,1994.903 1174.411,1924.438C1174.411,1853.974 1231.62,1796.766 1302.084,1796.766ZM1302.084,1835.932C1253.236,1835.932 1213.578,1875.59 1213.578,1924.438C1213.578,1973.286 1253.236,2012.945 1302.084,2012.945C1350.932,2012.945 1390.59,1973.286 1390.59,1924.438C1390.59,1875.59 1350.932,1835.932 1302.084,1835.932Z\" style=\"fill:currentColor;\"/></g><g transform=\"matrix(0.199435,-0.115144,0.115144,0.199435,410.190469,342.182751)\"><path d=\"M1302.084,1875.65C1329.011,1875.65 1350.873,1897.511 1350.873,1924.438C1350.873,1951.365 1329.011,1973.227 1302.084,1973.227C1275.157,1973.227 1253.296,1951.365 1253.296,1924.438C1253.296,1897.511 1275.157,1875.65 1302.084,1875.65ZM1302.084,1914.816C1296.774,1914.816 1292.462,1919.128 1292.462,1924.438C1292.462,1929.749 1296.774,1934.06 1302.084,1934.06C1307.395,1934.06 1311.706,1929.749 1311.706,1924.438C1311.706,1919.128 1307.395,1914.816 1302.084,1914.816Z\" style=\"fill:currentColor;\"/></g><g transform=\"matrix(1,0,0,1,-358.462153,-2554.837992)\"><path d=\"M1281.32,3243.979L1259.269,3205.786C1262.396,3205.399 1265.514,3204.812 1268.606,3204.021L1284.602,3231.727L1319.976,3211.304L1303.969,3183.578C1306.189,3181.3 1308.248,3178.898 1310.139,3176.391L1332.201,3214.603L1324.461,3219.071L1289.087,3239.494L1281.32,3243.979Z\" style=\"fill:currentColor;\"/></g><g transform=\"matrix(1,0,0,1,-358.462153,-2554.837992)\"><path d=\"M1272.305,3192.135C1243.108,3202.837 1209.535,3191.335 1193.459,3163.491C1175.468,3132.33 1186.161,3092.424 1217.322,3074.433C1248.484,3056.442 1288.39,3067.135 1306.381,3098.296C1322.411,3126.061 1315.67,3160.767 1291.968,3180.729L1307.725,3208.021L1288.039,3219.387L1272.305,3192.135ZM1284.683,3186.049C1283.973,3186.496 1283.251,3186.931 1282.518,3187.355C1281.861,3187.734 1281.2,3188.1 1280.536,3188.454L1291.322,3207.136L1295.474,3204.739L1284.683,3186.049ZM1221.832,3082.244C1194.982,3097.746 1185.768,3132.131 1201.27,3158.981C1216.773,3185.832 1251.157,3195.045 1278.008,3179.543C1304.858,3164.041 1314.071,3129.656 1298.569,3102.806C1283.067,3075.955 1248.683,3066.742 1221.832,3082.244Z\" style=\"fill:currentColor;\"/></g></g></svg>";
let h2hOpen = false, h2hKey = null, h2hFor = null;
const H2H_A = '#1b9e5a', H2H_B = '#d7263d';
function h2hPanelHtml(P){
  if (h2hFor !== P.key){ h2hFor = P.key; h2hOpen = false; h2hKey = null; }
  const others = allPlayers().filter(a => a.key !== P.key).sort((x,y) => (x.rank||1e9) - (y.rank||1e9) || x.name.localeCompare(y.name,'pl'));
  return `<div class="h2hpanel ${h2hOpen ? 'open' : ''}" id="h2hPanel"><div class="h2hpanel-in">
    <div class="small" style="margin-bottom:8px">Porównaj zawodnika <b>${esc(P.name)}</b> z:</div>
    <div class="searchbox">${ICO_SEARCH}<input type="search" id="h2hSearch" placeholder="Szukaj rywala…" autocomplete="off" aria-label="Szukaj rywala"></div>
    <div class="h2hlist" id="h2hList">${others.length ? others.map(a => `<button class="pcard" data-h2hpick="${esc(a.key)}" data-name="${esc(a.name.toLowerCase())}"><div class="pc-top"><span class="pc-name">${esc(a.name)}</span>${a.rank ? `<span class="pc-rank">#${a.rank}</span>` : ''}</div><div class="pc-meta">${eloInt(a.elo)} pkt · ${legsWord(a.legs)}</div></button>`).join('') : '<div class="small">Nie ma jeszcze innych zawodników.</div>'}</div>
    <div class="small" id="h2hNone" style="display:none;padding:8px 0">Nikt nie pasuje do wyszukiwania.</div>
  </div></div>`;
}
function h2hCardHtml(P){
  if (!h2hKey) return '';
  const all = allPlayers();
  const A = all.find(a => a.key === P.key), B = all.find(a => a.key === h2hKey);
  if (!A || !B) return '';
  const ra = profileData(A.key), rb = profileData(B.key);
  // bezpośrednie legi
  const common = [];
  ST.legs.forEach(L => {
    const pa = L.players.find(p => p.n.toLowerCase() === A.key), pb = L.players.find(p => p.n.toLowerCase() === B.key);
    if (pa && pb) common.push({ L, pa, pb });
  });
  common.sort((x,y) => x.L.d < y.L.d ? 1 : -1);
  const aW = common.filter(c => c.pa.pl < c.pb.pl).length, bW = common.filter(c => c.pb.pl < c.pa.pl).length;
  // statystyki obok siebie
  const f1 = v => v == null ? '–' : (Math.round(v * 10) / 10).toFixed(1);
  const pctv = (a, b) => b ? a / b * 100 : null;
  const rows = [
    ['Punkty', A.elo, B.elo, 'hi', v => eloInt(v)],
    ['Najwyżej', A.mElo ? A.peak : null, B.mElo ? B.peak : null, 'hi', v => v == null ? '–' : eloInt(v)],
    ['Liczone legi', A.mElo, B.mElo, null, v => v],
    ['Wygrane legi', ra.legs ? pctv(ra.w, ra.legs) : null, rb.legs ? pctv(rb.w, rb.legs) : null, 'hi', v => v == null ? '–' : Math.round(v) + '%'],
    ['Śr. miejsce', A.mp ? A.avgPl : null, B.mp ? B.avgPl : null, 'lo', f1],
    ['Średnia (3 lotki)', ra.dt ? ra.avg : null, rb.dt ? rb.avg : null, 'hi', f1],
    ['Średnia 9 pierwszych', ra.f9 || null, rb.f9 || null, 'hi', f1],
    ['Najwyższa tura', ra.bt || null, rb.bt || null, 'hi', v => v == null ? '–' : v],
    ['Tury 100+', ra.legs ? ra.c100 + ra.c140 + ra.c180 : null, rb.legs ? rb.c100 + rb.c140 + rb.c180 : null, 'hi', v => v == null ? '–' : v],
    ['Największy checkout', ra.co || null, rb.co || null, 'hi', v => v == null ? '–' : v],
    ['Średni checkout', ra.coN ? ra.coSum / ra.coN : null, rb.coN ? rb.coSum / rb.coN : null, 'hi', f1],
    ['Skuteczność na podwójnych', ra.dd ? pctv(ra.ddHit, ra.dd) : null, rb.dd ? pctv(rb.ddHit, rb.dd) : null, 'hi', v => v == null ? '–' : Math.round(v) + '%'],
    ['Najkrótszy wygrany leg', ra.bestLeg ? ra.bestLeg.dt : null, rb.bestLeg ? rb.bestLeg.dt : null, 'lo', v => v == null ? '–' : v + ' lot.'],
    ['Busty na leg', ra.detailed ? ra.busts / ra.detailed : null, rb.detailed ? rb.busts / rb.detailed : null, 'lo', v => v == null ? '–' : (Math.round(v * 10) / 10).toFixed(1)],
  ];
  const cmp = rows.map(([lab, va, vb, better, fmt]) => {
    const both = va != null && vb != null;
    let wa = false, wb = false;
    if (both && better && va !== vb){ const aBetter = better === 'hi' ? va > vb : va < vb; wa = aBetter; wb = !aBetter; }
    // dłuższy pasek = lepszy wynik (przy „mniej = lepiej” skala jest odwrócona)
    const bar = (v, o) => {
      if (v == null || typeof v !== 'number') return 0;
      if (better === 'lo'){ if (v <= 0) return 100; const mn = o != null ? Math.min(v, o) : v; return Math.max(4, mn / v * 100); }
      const mx = Math.max(Math.abs(v), o != null ? Math.abs(o) : 0);
      return mx ? Math.max(4, Math.abs(v) / mx * 100) : 0;
    };
    const barA = bar(va, vb), barB = bar(vb, va);
    return `<div class="cmp-row">
      <div class="cmp-v a ${wa ? 'win' : ''}">${fmt(va)}</div>
      <div class="cmp-mid"><div class="cmp-lab">${lab}</div><div class="cmp-bars"><span class="cb a"><i style="width:${barA.toFixed(1)}%"></i></span><span class="cb b"><i style="width:${barB.toFixed(1)}%"></i></span></div></div>
      <div class="cmp-v b ${wb ? 'win' : ''}">${fmt(vb)}</div></div>`;
  }).join('');
  // wspólny wykres punktów
  const st = eloState; let chart = '<div class="small">Brak meczów z rywalami.</div>';
  const ha = st && st.hist.get(A.key) || [], hb = st && st.hist.get(B.key) || [];
  if (ha.length || hb.length){
    const mk = (h, nm) => h.length ? [{ x:h[0].idx - 0.5, y:h[0].b }].concat(h.map(e => ({ x:e.idx, y:e.a, tip:`${nm} · ${fmtDate(e.d)} · ${e.pl}/${e.np} miejsce · ${fmtD(e.dd)} → ${fmtElo(e.a)}` }))) : [];
    const xs = ha.concat(hb).map(e => e.idx);
    chart = eloLineChart([{ name:A.name, color:H2H_A, pts:mk(ha, A.name) }, { name:B.name, color:H2H_B, pts:mk(hb, B.name) }],
      { xMin:Math.min(...xs) - 0.6, xMax:Math.max(...xs), left:fmtDate(st.matches[Math.min(...xs)].L.d), right:fmtDate(st.matches[Math.max(...xs)].L.d), aria:'Punkty obu zawodników' });
  }
  const list = common.slice(0, 10).map(c => `<tr><td class="l">${fmtDate(c.L.d)}, ${fmtTime(c.L.d)}</td><td>${c.L.start} · ${c.L.np} gr.</td>
      <td class="${c.pa.pl < c.pb.pl ? 'win' : ''}">${MEDAL[c.pa.pl-1] || ''} ${c.pa.pl}. ${c.pa.ed != null ? `<span class="${dCls(c.pa.ed)}">${fmtD(c.pa.ed)}</span>` : ''}</td>
      <td class="${c.pb.pl < c.pa.pl ? 'win' : ''}">${MEDAL[c.pb.pl-1] || ''} ${c.pb.pl}. ${c.pb.ed != null ? `<span class="${dCls(c.pb.ed)}">${fmtD(c.pb.ed)}</span>` : ''}</td></tr>`).join('');
  return `<div class="card h2hcard" id="h2hCard">
    <div class="h2h-top">
      <div class="h2h-p a"><span class="h2h-dot" style="background:${H2H_A}"></span><div><div class="h2h-name">${esc(A.name)}</div><div class="small">${eloInt(A.elo)} pkt${A.rank ? ` · #${A.rank}` : ''}</div></div></div>
      <div class="h2h-vs">${ICO_H2H}</div>
      <div class="h2h-p b"><div><div class="h2h-name"><a class="plink" data-prof="${esc(B.key)}">${esc(B.name)}</a></div><div class="small">${eloInt(B.elo)} pkt${B.rank ? ` · #${B.rank}` : ''}</div></div><span class="h2h-dot" style="background:${H2H_B}"></span></div>
    </div>
    <div class="h2h-sum">
      <div class="h2h-score"><b class="sa">${aW}</b><span class="small">bilans w ${legsWord(common.length)}</span><b class="sb">${bW}</b></div>
      <div class="duel2"><span style="width:${common.length ? (aW / common.length * 100).toFixed(1) : 50}%;background:${H2H_A}"></span><span style="flex:1;background:${common.length ? H2H_B : 'rgba(239,230,207,.15)'}"></span></div>
      
    </div>
    <div class="cmp">${cmp}</div>
    <div class="sechead" style="margin-top:16px">Punkty obu zawodników</div>${chart}
    ${common.length ? `<div class="sechead" style="margin-top:16px">Wspólne legi</div><div class="tblwrap"><table class="tbl sm h2htbl"><tr><th class="l">Data</th><th>Gra</th><th><span class="h2h-dot sm" style="background:${H2H_A}"></span>${esc(A.name)}</th><th><span class="h2h-dot sm" style="background:${H2H_B}"></span>${esc(B.name)}</th></tr>${list}</table></div>${common.length > 10 ? `<div class="small" style="margin-top:6px">Pokazano 10 ostatnich z ${common.length}.</div>` : ''}` : '<div class="small" style="margin-top:12px">Ci zawodnicy nie grali jeszcze ze sobą.</div>'}
    <div class="actions" style="margin-top:14px"><button class="btn" id="h2hSwap">⇄ Zamień strony</button><button class="btn" id="h2hOther">Inny rywal</button><button class="btn" id="h2hClose">✕ Zamknij porównanie</button></div>
  </div>`;
}
function bindH2H(P){
  const btn = $('prH2H'), panel = $('h2hPanel');
  if (btn) btn.onclick = () => {
    h2hOpen = !h2hOpen;
    panel.classList.toggle('open', h2hOpen); btn.classList.toggle('on', h2hOpen);
    if (h2hOpen) setTimeout(() => { try{ $('h2hSearch').focus({ preventScroll:true }); }catch(e){} }, 220);
  };
  const s = $('h2hSearch');
  if (s) s.addEventListener('input', () => {
    const q = s.value.trim().toLowerCase(); let n = 0;
    $('h2hList').querySelectorAll('[data-h2hpick]').forEach(b => { const ok = !q || b.dataset.name.includes(q); b.style.display = ok ? '' : 'none'; if (ok) n++; });
    $('h2hNone').style.display = n ? 'none' : '';
  });
  if (panel) panel.addEventListener('click', e => {
    const b = e.target.closest('[data-h2hpick]'); if (!b) return;
    h2hKey = b.dataset.h2hpick; h2hOpen = false; render();
    setTimeout(() => { const c = $('h2hCard'); if (c) c.scrollIntoView({ behavior:'smooth', block:'start' }); }, 40);
  });
  $('profileView').querySelectorAll('[data-h2h]').forEach(b => b.onclick = () => {
    h2hKey = b.dataset.h2h; h2hOpen = false; render();
    setTimeout(() => { const c = $('h2hCard'); if (c) c.scrollIntoView({ behavior:'smooth', block:'start' }); }, 40);
  });
  const sw = $('h2hSwap'); if (sw) sw.onclick = () => { const a = P.key; profKey = h2hKey; h2hFor = h2hKey; h2hKey = a; h2hOpen = false; render(); };
  const ot = $('h2hOther'); if (ot) ot.onclick = () => { h2hOpen = true; const p = $('h2hPanel'); p.classList.add('open'); $('prH2H').classList.add('on'); p.scrollIntoView({ behavior:'smooth', block:'center' }); setTimeout(() => { try{ $('h2hSearch').focus({ preventScroll:true }); }catch(e){} }, 220); };
  const cl = $('h2hClose'); if (cl) cl.onclick = () => { h2hKey = null; render(); };
}

/* floating tooltip for charts */
document.addEventListener('pointerover', e => {
  const t = e.target.closest && e.target.closest('[data-tip]');
  const f = $('tipf');
  if (!t || !(t.closest('#profileView') || t.closest('#stats'))){ f.classList.remove('show'); return; }
  f.textContent = t.dataset.tip; f.classList.add('show');
});
document.addEventListener('pointermove', e => {
  const f = $('tipf'); if (!f.classList.contains('show')) return;
  const x = Math.min(window.innerWidth - f.offsetWidth - 8, e.clientX + 12);
  f.style.left = Math.max(8, x) + 'px'; f.style.top = (e.clientY - f.offsetHeight - 12) + 'px';
});

/* ---------- RENDER ---------- */
function render(){
  lsSet('dart-view', { view, prof:profKey, t:Date.now() });
  ['stats','playersView','profileView','tourView'].forEach(id => $(id).style.display = 'none');
  $('btnTour').classList.toggle('sel', view === 'tour');
  $('btnRank').classList.toggle('sel', view === 'stats');
  $('btnPlayers').classList.toggle('sel', view === 'players' || view === 'profile');
  if (view !== 'main'){
    $('modeInfo').textContent = ''; $('setup').style.display = 'none'; $('game').style.display = 'none'; $('btnNew').style.display = 'none';
    if (view === 'stats'){ $('stats').style.display = ''; renderStats(); }
    else if (view === 'players'){ $('playersView').style.display = ''; renderPlayers(); }
    else if (view === 'tour'){ $('tourView').style.display = ''; renderTour(); }
    else { $('profileView').style.display = ''; renderProfile(); }
    return;
  }
  if (S.phase !== 'game'){ renderSetup(); return; }
  $('setup').style.display = 'none'; $('game').style.display = ''; $('btnNew').style.display = '';
  $('modeInfo').textContent = `${S.start} · ${S.out==='double'?'double out':'dowolne zakończenie'}`;
  { const tb = S.tour ? tourBarHtml() : ''; $('tourBar').innerHTML = tb; $('tourBar').style.display = tb ? '' : 'none'; }
  $('players').innerHTML = S.players.map((p,i) => {
    const st = legStats(i), pl = placeOf(i);
    return `<div class="pl ${i===S.player && !S.pending && !pl?'active':''} ${pl?'done':''}">
      <div class="nm">${vpTag(p)}${esc(p)}</div><div class="legs">${pl ? placeTxt(pl) : (S.legs[i] ? '★'+S.legs[i] : '')}</div>
      <div class="sc">${pl ? (S.finished[pl-1].auto ? '–' : '✓') : remaining(i)}</div>
      <div class="meta">śr. ${st.avg.toFixed(1)} · lotki ${st.darts} · legi ${S.legs[i]||0}</div></div>`;
  }).join('');
  const rem = remaining(S.player);
  $('who').textContent = S.pending ? (S.pending.type==='legEnd' ? 'Leg zakończony' : `${S.players[S.pending.p]} skończył(a)!`) : `Rzuca: ${S.players[S.player]} · lotka ${Math.min(S.cur.length+1,3)}/3`;
  $('remain').textContent = rem;
  $('turnSum').textContent = turnTotal(S.cur);
  $('darts').innerHTML = [0,1,2].map(i => S.cur[i] ? `<div class="dart${i===S.cur.length-1?' new':''}">${S.cur[i].label}</div>` : `<div class="dart empty">–</div>`).join('');
  const co = !S.pending && rem <= 170 ? checkout(rem, 3 - S.cur.length) : null;
  $('hint').textContent = co ? 'Zejście: ' + co.join(' · ') : '';
  $('msg').textContent = S.msg || '';
  $('msg').className = 'msg' + (S.msgBust ? ' bust' : '');
  const h = [];
  for (let i=S.turns.length-1; i>=0 && h.length<30; i--){
    const t = S.turns[i];
    h.push(`<div><b>${esc(S.players[t.p])}</b>: ${t.n ? t.darts.map(d=>d.label).join(', ') : '(pominięta)'} ${t.bust ? '→ <span style="color:#ef4b62">bust</span>' : '= '+t.total}${t.fin?' <span style="color:#efe6cf">✓ checkout</span>':''}</div>`);
  }
  $('hist').innerHTML = h.join('');
  drawMarks();
  vpTick();
}

/* ---------- EVENTS ---------- */
$('btnMiss').onclick = () => { if (vpTurnNow()) return; marks.push([-1000,-1000]); addDart(0,0,'0'); };
$('btnUndo').onclick = () => vpUndo();
$('btnNext').onclick = nextPlayer;
$('btnNew').onclick = () => confirmBox('Nowa gra?', 'Bieżący, niezapisany leg zostanie usunięty. Zapisane statystyki zostają.', 'Tak, nowa gra', () => { hideModal('finModal'); if (S.tour) endTourGame(); S.phase='setup'; S.pending=null; save(); render(); });
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => {
  tab = b.dataset.tab;
  document.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('sel', x===b));
  $('tabBoard').style.display = tab==='board' ? '' : 'none';
  $('tabKeys').style.display = tab==='keys' ? '' : 'none';
});
let mult = 1;
function setMult(m){
  mult = m;
  document.querySelectorAll('[data-mult]').forEach(b => b.classList.toggle('sel', +b.dataset.mult===m));
  const b25 = document.querySelector('[data-num="25"]');
  if (b25){ b25.disabled = m===3; b25.textContent = m===2 ? 'Bull' : '25'; }
}
$('nums').innerHTML = Array.from({length:20},(_,i)=>`<button class="btn" data-num="${i+1}">${i+1}</button>`).join('')
  + `<button class="btn wide" data-num="25">25</button><button class="btn wide danger" data-num="0">Pudło</button><button class="btn" data-act="undo" title="Cofnij">↶</button>`;
$('mults').onclick = e => { const m = e.target.dataset.mult; if (m) setMult(mult===+m && +m!==1 ? 1 : +m); };
function pickDart(n){
  if (!canThrow() || vpTurnNow()) return;
  const m = n===0 ? 0 : mult;
  if (n===25 && m===3) return;
  const label = n===0 ? '0' : n===25 ? (m===2?'Bull':'25') : (m===3?'T':m===2?'D':'') + n;
  marks.push([-1000,-1000]);
  addDart(n*m, m, label);
  setMult(1);
}
$('nums').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.act==='undo'){ vpUndo(); return; }
  if (b.dataset.num!==undefined) pickDart(+b.dataset.num);
};
let kbuf = '';
document.addEventListener('keydown', e => {
  if (S.phase!=='game' || view!=='main' || tab!=='keys' || e.target.tagName==='INPUT') return;
  const k = e.key.toLowerCase();
  if (k==='d') setMult(mult===2?1:2);
  else if (k==='t') setMult(mult===3?1:3);
  else if (k==='s') setMult(1);
  else if (/^\d$/.test(k)){ kbuf=(kbuf+k).slice(-2); }
  else if (k==='enter'){ const n=+(kbuf||0); kbuf=''; if (n===0||n===25||(n>=1&&n<=20)) pickDart(n); }
  else if (k==='backspace'){ if (kbuf) kbuf=kbuf.slice(0,-1); else vpUndo(); }
  else return;
  e.preventDefault();
});

/* ================= TURNIEJE – widok ================= */
const ICO_TOUR = '<svg class="ico" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="1736.21 1343.87 727.58 612.26"><g transform="matrix(2.911265,0,0,2.911265,-2103.264975,-3674.56214)"><g transform="matrix(0.230288,0,0,0.230288,1203.704439,1385.777786)"><path d="M1302.084,1718.518C1415.735,1718.518 1508.005,1810.788 1508.005,1924.438C1508.005,2038.089 1415.735,2130.359 1302.084,2130.359C1188.433,2130.359 1096.164,2038.089 1096.164,1924.438C1096.164,1810.788 1188.433,1718.518 1302.084,1718.518ZM1302.084,1757.685C1210.05,1757.685 1135.33,1832.404 1135.33,1924.438C1135.33,2016.472 1210.05,2091.192 1302.084,2091.192C1352.932,2091.192 1398.496,2068.384 1429.092,2032.448C1453.875,2003.342 1468.838,1965.624 1468.838,1924.438C1468.838,1832.404 1394.118,1757.685 1302.084,1757.685Z" style="fill:currentColor;"/></g><g transform="matrix(0.230288,0,0,0.230288,1203.704439,1385.777786)"><path d="M1302.084,1796.766C1372.549,1796.766 1429.757,1853.974 1429.757,1924.438C1429.757,1994.903 1372.549,2052.111 1302.084,2052.111C1231.62,2052.111 1174.411,1994.903 1174.411,1924.438C1174.411,1853.974 1231.62,1796.766 1302.084,1796.766ZM1302.084,1835.932C1253.236,1835.932 1213.578,1875.59 1213.578,1924.438C1213.578,1973.286 1253.236,2012.945 1302.084,2012.945C1350.932,2012.945 1390.59,1973.286 1390.59,1924.438C1390.59,1875.59 1350.932,1835.932 1302.084,1835.932Z" style="fill:currentColor;"/></g><g transform="matrix(0.230288,0,0,0.230288,1203.704439,1385.777786)"><path d="M1302.084,1875.65C1329.011,1875.65 1350.873,1897.511 1350.873,1924.438C1350.873,1951.365 1329.011,1973.227 1302.084,1973.227C1275.157,1973.227 1253.296,1951.365 1253.296,1924.438C1253.296,1897.511 1275.157,1875.65 1302.084,1875.65ZM1302.084,1914.816C1296.774,1914.816 1292.462,1919.128 1292.462,1924.438C1292.462,1929.749 1296.774,1934.06 1302.084,1934.06C1307.395,1934.06 1311.706,1929.749 1311.706,1924.438C1311.706,1919.128 1307.395,1914.816 1302.084,1914.816Z" style="fill:currentColor;"/></g><g transform="matrix(0.184361,0,0,0.343493,960.819396,1201.484968)"><g transform="matrix(6.982726,0,0,1,-9682.926456,353.343365)"><g transform="matrix(0.266823,0,0,1,1201.53932,-176.622416)"><path d="M1899.679,1709.342L1899.679,1590.667L1736.21,1590.667L1736.21,1564.516L1899.679,1564.516L1899.679,1538.76L1736.21,1538.76L1736.21,1512.609L1899.679,1512.609L1899.679,1486.35L1736.21,1486.35L1736.21,1460.199L1919.562,1460.199L1919.562,1460.201L1925.83,1460.201L1925.83,1839.717L1919.562,1839.717L1919.562,1839.801L1736.21,1839.801L1736.21,1813.65L1899.679,1813.65L1899.679,1788.06L1736.21,1788.06L1736.21,1761.909L1899.679,1761.909L1899.679,1735.493L1736.21,1735.493L1736.21,1709.342L1899.679,1709.342Z" style="fill:currentColor;"/></g><g transform="matrix(0.266823,0,0,1,1201.53932,-176.622416)"><rect x="1952.129" y="1460.201" width="26.151" height="379.6" style="fill:currentColor;"/></g><g transform="matrix(0.266823,0,0,1,1201.53932,-176.622416)"><path d="M2004.431,1839.801L2004.431,1460.199L2030.582,1460.199L2030.582,1584.627L2095.766,1584.627C2122.431,1512.041 2192.205,1460.199 2273.99,1460.199C2378.744,1460.199 2463.79,1545.246 2463.79,1649.999C2463.79,1754.754 2378.744,1839.801 2273.99,1839.801C2192.208,1839.801 2122.437,1787.964 2095.77,1715.382L2030.582,1715.382L2030.582,1839.801L2004.431,1839.801ZM2088.254,1610.778L2030.582,1610.778L2030.582,1636.929L2084.633,1636.929C2085.24,1628.03 2086.461,1619.299 2088.254,1610.778ZM2088.256,1689.231C2086.462,1680.71 2085.241,1671.979 2084.634,1663.08L2030.582,1663.08L2030.582,1689.231L2088.256,1689.231ZM2273.99,1486.458C2183.729,1486.458 2110.448,1559.738 2110.448,1649.999C2110.448,1740.261 2183.729,1813.542 2273.99,1813.542C2364.251,1813.542 2437.532,1740.261 2437.532,1649.999C2437.532,1559.738 2364.251,1486.458 2273.99,1486.458Z" style="fill:currentColor;"/></g></g></g></g></svg>';
let tourId = null, tourDraft = null, tourMatchOpen = null;
const tourById = id => tours().find(x => x.id === id);
const tStatus = r => r.done ? 'zakończony' : r.started ? 'w trakcie' : 'nie rozpoczęty';
const tStatCls = r => r.done ? 'done' : r.started ? 'live' : '';
const boTxt = n => `do ${n} ${n === 1 ? 'wygranego legu' : 'wygranych legów'}`;
const boShort = n => `bo${2 * n - 1}`;
const winProb = (a, b) => {
  const E = eloState || computeElo();
  const ra = E.R.has(a.toLowerCase()) ? E.R.get(a.toLowerCase()) : ELO_START * 100, rb = E.R.has(b.toLowerCase()) ? E.R.get(b.toLowerCase()) : ELO_START * 100;
  return 1 / (1 + Math.pow(10, (rb - ra) / 100 / 400));
};
const curElo = n => { const E = eloState || computeElo(), k = n.toLowerCase(); return (E.R.has(k) ? E.R.get(k) : ELO_START * 100) / 100; };
const multTxt = m => '×' + String(Math.round(m * 100) / 100).replace('.', ',');

function renderTour(){
  const el = $('tourView');
  if (tourDraft){ el.innerHTML = tourFormHtml(); return; }
  const t = tourId && tourById(tourId);
  if (!t) tourId = null;
  el.innerHTML = t ? tourDetailHtml(t) : tourListHtml();
}

/* ---------- lista ---------- */
function tourListHtml(){
  computeElo();
  const list = tours().map(t => ({ t, r:resolveTour(t) })).sort((a, b) => (a.r.done - b.r.done) || (a.t.created < b.t.created ? 1 : -1));
  const cards = list.map(({ t, r }) => `<button class="tcard" data-tour="${esc(t.id)}">
      <div class="tc-h"><span class="tc-n">${esc(t.name)}</span><span class="tstat ${tStatCls(r)}">${tStatus(r)}</span></div>
      <div class="small">${T_FMT_SHORT[t.fmt]} · ${t.players.length} zawodników · ${t.start} · ${fmtDate(t.created)}</div>
      ${r.done ? `<div class="tc-w">${MEDAL[0]} <b>${esc(r.champion)}</b></div>` : `<div class="small">Do rozegrania teraz: ${r.next.length}</div>`}
    </button>`).join('');
  return `<div class="row" style="justify-content:space-between;margin-bottom:10px"><button class="btn" data-go="main">← Wróć</button><span class="small">${tours().length ? `${tours().length} ${plural(tours().length, 'turniej', 'turnieje', 'turniejów')}` : ''}</span></div>
  <div class="card">
    <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:6px"><div class="sechead" style="margin:0">Turnieje</div><button class="btn primary" data-tact="new">+ Nowy turniej</button></div>
    ${cards ? `<div class="tgrid">${cards}</div>` : '<p class="small" style="margin:6px 0 0">Nie ma jeszcze turniejów. Utwórz pierwszy: wybierz zawodników, format i bonus punktowy dla najlepszych.</p>'}
  </div>`;
}

/* ---------- tworzenie ---------- */
function newDraft(){
  const d = new Date();
  return { name:`Turniej ${d.getDate()}.${pad2(d.getMonth() + 1)}`, fmt:'se', sel:[], seeding:'elo', bo:2, boF:2, third:false, start:S.start || 501, out:S.out || 'double', groups:2, adv:2, bonus:[15, 8, 3, 3], upset:true, err:'' };
}
function draftPlayers(){
  const D = tourDraft, A = new Map(allPlayers().map(a => [a.key, a]));
  let ps = D.sel.map(n => ({ n, e0:(A.has(n.toLowerCase()) ? A.get(n.toLowerCase()).elo : ELO_START) }));
  if (D.seeding === 'elo') ps.sort((a, b) => b.e0 - a.e0 || a.n.localeCompare(b.n, 'pl'));
  return ps;
}
function gkOptions(n){
  const gs = []; for (let g = 2; g <= 8; g++) if (n >= g * 2) gs.push(g);
  return gs;
}
function draftCheck(){
  const D = tourDraft, n = D.sel.length;
  if (!D.name.trim()) return 'Podaj nazwę turnieju.';
  if (n < 2) return 'Wybierz przynajmniej 2 zawodników.';
  if (n > 32) return 'Maksymalnie 32 zawodników.';
  if (D.fmt === 'de' && !DE_SIZES.includes(n)) return `Podwójna eliminacja: dokładnie 4, 8, 16 lub 32 zawodników (bez wolnych losów). Wybrano ${n}.`;
  if (D.fmt === 'rr' && n > 16) return 'Każdy z każdym – maksymalnie 16 zawodników.';
  if (D.fmt === 'gk'){
    if (n < 4) return 'Grupy + puchar wymagają co najmniej 4 zawodników.';
    const minG = Math.floor(n / D.groups);
    if (D.adv >= minG) return `Z grupy może awansować najwyżej ${minG - 1} – zmniejsz awans albo liczbę grup.`;
  }
  return '';
}
function tourFormHtml(){
  const D = tourDraft, n = D.sel.length;
  if (D.fmt === 'gk'){
    const gs = gkOptions(n);
    if (gs.length && !gs.includes(D.groups)) D.groups = gs[gs.length - 1] >= 2 ? Math.min(Math.max(2, D.groups), gs[gs.length - 1]) : 2;
  }
  const everyone = allPlayers().sort((a, b) => b.elo - a.elo || a.name.localeCompare(b.name, 'pl'));
  D.sel.forEach(n => { if (!everyone.some(a => a.key === n.toLowerCase())) everyone.push({ key:n.toLowerCase(), name:n, elo:ELO_START }); });
  const selK = new Set(D.sel.map(x => x.toLowerCase()));
  const chips = everyone.map(a => `<button class="chip ${selK.has(a.key) ? 'on' : ''}" data-tsel="${esc(a.name)}">${selK.has(a.key) ? '✓ ' : '+ '}${esc(a.name)} <span class="small">${eloInt(a.elo)}</span></button>`).join('');
  /* grupa opcji: równe kafelki w jednym rzędzie, opis wybranej opcji pod spodem */
  const seg = (key, items, cls) => {
    const cur = items.find(it => D[key] === it[0]);
    const hint = cur && cur[2] ? `<div class="tseg-hint">${cur[2]}</div>` : '';
    return `<div class="tseg ${cls || ''}" style="--n:${items.length}">${items.map(([val, label]) => `<button class="btn ${D[key] === val ? 'sel' : ''}" data-tset="${key}" data-tval="${esc(JSON.stringify(val))}">${label}</button>`).join('')}</div>${hint}`;
  };
  const ps = draftPlayers();
  const fake = { upset:D.upset, players:ps };
  const minG = D.fmt === 'gk' ? Math.floor(n / D.groups) : 0;
  const prevRows = ps.map((p, i) => {
    return `<tr><td>${D.seeding === 'random' ? '?' : i + 1}</td><td class="l">${esc(p.n)}${D.seeding === 'manual' && i > 0 ? ` <button class="btn sm tup" data-tup="${i}" title="Wyżej">↑</button>` : ''}</td><td>${eloInt(p.e0)}</td></tr>`;
  }).join('');
  let groupsPrev = '';
  if (D.fmt === 'gk' && n >= 4 && D.seeding !== 'random'){
    groupsPrev = `<div class="tgroups-prev">${groupSplit(n, D.groups).map((idx, g) => `<div><b>Grupa ${GLET[g]}</b><div class="small">${idx.map(i => esc(ps[i].n)).join(', ')}</div></div>`).join('')}</div>`;
  }
  const err = draftCheck();
  return `<div class="row" style="justify-content:space-between;margin-bottom:10px"><button class="btn" data-tact="cancel">← Anuluj</button></div>
  <div class="card tform">
    <div class="sechead">Nowy turniej</div>
    <label class="lbl" for="tfName" style="margin-top:0">Nazwa</label>
    <input type="text" id="tfName" maxlength="40" value="${esc(D.name)}">
    <label class="lbl">Zawodnicy · wybrano ${n}</label>
    <div class="chips" style="margin-top:0">${chips}</div>
    <form class="row" id="tfAdd" style="margin-top:8px"><input type="text" id="tfNew" placeholder="Nowy zawodnik" maxlength="20" autocomplete="off"><button class="btn" type="submit">Dodaj</button></form>
    <label class="lbl">Format</label>
    ${seg('fmt', [['se', 'Puchar', 'Drabinka 1 na 1 – przegrany odpada.'], ['de', 'Podwójna eliminacja', 'Dwa koszyki – odpadasz po 2 porażkach. Tylko 4, 8, 16 lub 32 zawodników, bez wolnych losów.'], ['rr', 'Każdy z każdym', 'Każdy gra z każdym, o kolejności decyduje tabela.'], ['gk', 'Grupy + puchar', 'Najpierw grupy (każdy z każdym), najlepsi grają drabinkę.']], 'tseg-fmt')}
    ${D.fmt === 'gk' ? `<div class="tf2">
      <div><label class="lbl">Liczba grup</label>${gkOptions(n).length ? seg('groups', gkOptions(n).map(g => [g, String(g)])) : '<div class="tseg-hint">Wybierz co najmniej 4 zawodników.</div>'}</div>
      <div><label class="lbl">Awans z grupy</label>${[1, 2, 3].filter(a => !minG || a < minG).length ? seg('adv', [1, 2, 3].filter(a => !minG || a < minG).map(a => [a, String(a)])) : '<div class="tseg-hint">–</div>'}</div>
    </div>${groupsPrev}` : ''}
    <div class="tf2">
      <div><label class="lbl">Mecz</label>${seg('bo', [1, 2, 3, 4].map(b => [b, `Do ${b}`, `${boTxt(b)} (${boShort(b)})`]))}</div>
      <div><label class="lbl">Finał</label>${seg('boF', [1, 2, 3, 4, 5].filter(b => b >= D.bo).slice(0, 3).map(b => [b, `Do ${b}`, `${boTxt(b)} (${boShort(b)})`]))}</div>
    </div>
    ${D.fmt === 'se' || D.fmt === 'gk' ? `<label class="lbl">Mecz o 3. miejsce</label>${seg('third', [[false, 'Nie', 'Obaj przegrani półfinaliści zajmują 3. miejsce.'], [true, 'Tak', 'Przegrani półfinaliści grają o 3. miejsce.']], 'tseg-half')}` : ''}
    <div class="tf2">
      <div><label class="lbl">Punkty startowe</label>${seg('start', [301, 501, 701].map(v => [v, String(v)]))}</div>
      <div><label class="lbl">Kończenie</label>${seg('out', [['double', 'Double out'], ['single', 'Dowolnie']])}</div>
    </div>
    <label class="lbl">Rozstawienie</label>
    ${D.fmt === 'de' ? '<div class="tseg-hint" style="margin-top:0">Pary w każdej rundzie ustalane wg punktów rankingu na starcie: najwyższe z najniższym, osobno w obu koszykach. Przy równych punktach decyduje losowanie przed startem. W rundach dołączenia unika się rewanży.</div>' : seg('seeding', [['elo', 'Wg punktów', 'Najwięcej punktów w rankingu = nr 1. Najlepsi trafiają na przeciwne strony drabinki i dostają wolne losy.'], ['random', 'Losowe', 'Kolejność zostanie wylosowana przy tworzeniu turnieju.'], ['manual', 'Ręczne', 'Kolejność z listy poniżej – przesuwasz strzałką ↑.']])}
    <label class="lbl">Bonus punktowy za miejsce</label>
    <div class="tbonus">${[0, 1, 2, 3].map(i => `<label><span>${MEDAL[i] || ''} ${i + 1}.</span><input type="number" min="0" max="100" step="1" inputmode="numeric" data-tbonus="${i}" value="${D.bonus[i] || 0}"></label>`).join('')}</div>

    <p class="small" style="margin:6px 0 0">Legi turniejowe liczą się do rankingu (także przy 2 graczach: +20 / −20), a bonus za miejsce dochodzi do punktów po zakończeniu turnieju.</p>
    ${n ? `<label class="lbl">Rozstawienie</label>
    <div class="tblwrap"><table class="tbl sm"><tr><th>#</th><th class="l">Zawodnik</th><th>Punkty na starcie</th></tr>${prevRows}</table></div>
` : ''}
    <div class="actions" style="margin-top:16px"><button class="btn" data-tact="cancel">Anuluj</button><button class="btn primary" data-tact="create">Utwórz turniej</button></div>
    <p class="small terr">${err && n ? esc(err) : ''}</p>
  </div>`;
}
function createTour(){
  const D = tourDraft, err = draftCheck();
  if (err){ D.err = err; renderTour(); const e = document.querySelector('.terr'); if (e) e.textContent = err; return; }
  let ps = draftPlayers();
  if (D.fmt === 'de'){ /* remisy ELO rozstrzyga losowanie przed startem */ for (let i = ps.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [ps[i], ps[j]] = [ps[j], ps[i]]; } ps.sort((a, b) => b.e0 - a.e0); }
  else if (D.seeding === 'random'){ for (let i = ps.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [ps[i], ps[j]] = [ps[j], ps[i]]; } }
  const t = { id:'t' + Date.now().toString(36), name:D.name.trim(), created:new Date().toISOString(), fmt:D.fmt, start:D.start, out:D.out,
    bo:D.bo, boF:Math.max(D.bo, D.boF), third:(D.fmt === 'se' || D.fmt === 'gk') && D.third, groups:D.fmt === 'gk' ? D.groups : 0, adv:D.fmt === 'gk' ? D.adv : 0,
    bonus:D.bonus.map(x => Math.max(0, Math.min(100, Math.round(+x || 0)))), upset:false, seeding:D.fmt === 'de' ? 'elo' : D.seeding, players:ps.map(p => ({ n:p.n, e0:p.e0 })), wo:{} };
  registerNames(t.players.map(p => p.n));
  tours().push(t);
  tourDraft = null; tourId = t.id;
  saveStats();
  render();
}

/* ---------- szczegóły ---------- */
function bmHtml(t, m){
  const seedOf = n => { const i = t.players.findIndex(p => p.n.toLowerCase() === String(n).toLowerCase()); return i >= 0 ? i + 1 : ''; };
  const row = k => {
    const n = m.p[k], real = n && n !== BYE;
    const win = m.done && real && m.win === n, lose = m.done && real && !win;
    const nm = n === null ? '<span class="small">…</span>' : n === BYE ? '<span class="small">wolny los</span>' : esc(n);
    const sc = m.state === 'wait' || m.bye ? '' : m.wo ? (win ? 'W' : '–') : m.sc[k];
    return `<div class="bm-r ${win ? 'win' : ''} ${lose ? 'lose' : ''}"><span class="sd">${real ? seedOf(n) : ''}</span><span class="nm">${nm}</span><span class="sc">${sc}</span></div>`;
  };
  return `<button class="bm st-${m.state}" data-tm="${esc(m.id)}" title="${esc(m.lbl)}">${row(0)}${row(1)}</button>`;
}
function bracketHtml(t, ms, colName){
  const cols = new Map();
  ms.forEach(m => { if (!cols.has(m.col)) cols.set(m.col, []); cols.get(m.col).push(m); });
  return `<div class="brkwrap"><div class="brk">${[...cols.entries()].sort((a, b) => a[0] - b[0]).map(([c, list]) =>
    `<div class="brk-col"><div class="brk-h">${esc(colName ? colName(list[0]) : list[0].lbl)}</div><div class="brk-ms">${list.map(m => bmHtml(t, m)).join('')}</div></div>`).join('')}</div></div>`;
}
function tableHtml(tb, adv){
  return `<div class="tblwrap"><table class="tbl sm ttbl"><tr><th>#</th><th class="l">Zawodnik</th><th title="Mecze">M</th><th title="Wygrane mecze">W</th><th title="Przegrane mecze">P</th><th title="Legi wygrane:przegrane">Legi</th><th title="Punkty: 2 za wygrany mecz">Pkt</th></tr>${tb.rows.map((r, i) =>
    `<tr class="${adv && i < adv ? 'adv' : ''}"><td>${i + 1}</td><td class="l"><a class="plink" data-prof="${esc(r.n.toLowerCase())}">${esc(r.n)}</a></td><td>${r.mp}</td><td>${r.w}</td><td>${r.l}</td><td>${r.lw}:${r.ll}</td><td><b>${r.pts}</b></td></tr>`).join('')}</table></div>`;
}
function roundsHtml(t, ms){
  const byR = new Map(); ms.forEach(m => { if (!byR.has(m.lbl)) byR.set(m.lbl, []); byR.get(m.lbl).push(m); });
  return `<div class="trounds">${[...byR.entries()].map(([l, list]) => `<div><div class="brk-h">${esc(l)}</div>${list.map(m => bmHtml(t, m)).join('')}</div>`).join('')}</div>`;
}
function tourDetailHtml(t){
  computeElo();
  const r = resolveTour(t);
  const set = `${T_FMT[t.fmt]} · ${t.start} ${t.out === 'double' ? 'double out' : 'dowolne zakończenie'} · mecz ${boTxt(t.bo)}${t.boF !== t.bo ? `, finał ${boTxt(t.boF)}` : ''}${t.fmt === 'gk' ? ` · ${t.groups} grupy, awans ${t.adv}` : ''}${t.third ? ' · mecz o 3. miejsce' : ''}`;
  let html = `<div class="row" style="justify-content:space-between;margin-bottom:10px"><button class="btn" data-tact="list">← Turnieje</button><button class="btn sm danger" data-tact="del">Usuń turniej</button></div>
  <div class="card thead">
    <div class="row" style="justify-content:space-between;align-items:center;gap:8px"><div class="sechead" style="margin:0">${esc(t.name)}</div><span class="tstat ${tStatCls(r)}">${tStatus(r)}</span></div>
    <div class="small">${set}</div>
    <div class="small">Utworzony ${fmtDate(t.created)}, ${fmtTime(t.created)} · rozstawienie ${t.fmt === 'de' ? 'pary wg punktów w każdej rundzie' : t.seeding === 'elo' ? 'wg punktów' : t.seeding === 'random' ? 'losowe' : 'ręczne'} · bonus ${t.bonus.join(' / ')}${t.upset ? ' z premią za ELO na starcie' : ''}</div>
  </div>`;
  if (r.done){
    const top = r.places.filter(p => p.place <= 3);
    html += `<div class="card tpodium"><div class="sechead">Wyniki</div><div class="tpod">${top.map(p => {
      const aw = r.awards.find(a => a.n === p.n);
      return `<div class="tpod-i p${p.place}">${MEDAL[p.place - 1]}<div class="tpod-n"><a class="plink" data-prof="${esc(p.n.toLowerCase())}">${esc(p.n)}</a></div><div class="small">${p.place}. miejsce</div>${aw ? `<div class="eup">+${fmtElo(aw.pts / 100)} pkt</div>` : ''}</div>`;
    }).join('')}</div></div>`;
  } else if (r.next.length){
    html += `<div class="card"><div class="sechead">Do rozegrania</div><div class="tnext">${r.next.map(m => {
      return `<div class="tn-row"><div class="tn-l small">${esc(m.lbl)} · ${boShort(m.bo)}</div><div class="tn-p"><b>${esc(m.p[0])}</b> <span class="tn-sc">${m.sc[0]}:${m.sc[1]}</span> <b>${esc(m.p[1])}</b></div><div class="tn-b"><button class="btn sm" data-tm="${esc(m.id)}">Szczegóły</button><button class="btn sm primary" data-tplay="${esc(m.id)}">${m.state === 'live' ? 'Kontynuuj' : 'Graj'}</button></div></div>`;
    }).join('')}</div></div>`;
  }
  if (t.fmt === 'se'){
    html += `<div class="card"><div class="sechead">Drabinka</div>${bracketHtml(t, r.ms.filter(m => m.st === 'K'))}${r.ko.third ? `<div class="brk-third"><div class="brk-h">Mecz o 3. miejsce</div>${bmHtml(t, r.by.get(r.ko.third))}</div>` : ''}</div>`;
  } else if (t.fmt === 'de'){
    const strip = m => m.lbl.replace(/^Koszyk \d · /, '').replace('Górna · ', '').replace('Dolna · ', '');
    html += `<div class="card"><div class="sechead">Koszyk 1 <span class="small">· bez porażki</span></div>${bracketHtml(t, r.ms.filter(m => m.st === 'W'), strip)}</div>`;
    html += `<div class="card"><div class="sechead">Koszyk 2 <span class="small">· jedna porażka, kolejna odpada</span></div>${bracketHtml(t, r.ms.filter(m => m.st === 'L'), strip)}</div>`;
    const gfs = r.ms.filter(m => m.st === 'GF');
    html += `<div class="card"><div class="sechead">Wielki finał</div><div class="brk-gf">${gfs.map(m => `<div><div class="brk-h">${esc(m.lbl)}</div>${bmHtml(t, m)}</div>`).join('')}</div><p class="small" style="margin:8px 0 0">Zwycięzca koszyka 1 gra ze zwycięzcą koszyka 2. Jeśli wygra zwycięzca koszyka 2, obaj mają po porażce i grają mecz decydujący.</p></div>`;
  } else if (t.fmt === 'rr'){
    html += `<div class="card"><div class="sechead">Tabela</div>${tableHtml(r.tables[0], 0)}<p class="small" style="margin:6px 0 0">2 pkt za wygrany mecz. Przy remisie decydują: bilans legów, wygrane legi, mecz bezpośredni, rozstawienie.</p></div>`;
    html += `<div class="card"><div class="sechead">Mecze</div>${roundsHtml(t, r.ms)}</div>`;
  } else {
    html += `<div class="tgroups">${r.tables.map((tb, g) => `<div class="card"><div class="sechead">${esc(tb.name)}</div>${tableHtml(tb, t.adv)}${roundsHtml(t, r.ms.filter(m => m.st === 'G' && m.g === g))}</div>`).join('')}</div>`;
    html += `<div class="card"><div class="sechead">Faza pucharowa</div>${bracketHtml(t, r.ms.filter(m => m.st === 'K'))}${r.ko.third ? `<div class="brk-third"><div class="brk-h">Mecz o 3. miejsce</div>${bmHtml(t, r.by.get(r.ko.third))}</div>` : ''}<p class="small" style="margin:8px 0 0">Awansuje ${t.adv} najlepszych z każdej grupy. Zwycięzcy grup trafiają na drugie miejsca z innych grup.</p></div>`;
  }
  const place = new Map(r.places.map(p => [p.n.toLowerCase(), p.place]));
  html += `<div class="card"><div class="sechead">Zawodnicy</div><div class="tblwrap"><table class="tbl sm"><tr><th title="Rozstawienie">#</th><th class="l">Zawodnik</th><th>Punkty na starcie</th><th>Punkty teraz</th><th>Miejsce</th><th>Bonus</th></tr>${t.players.map((p, i) => {
    const k = p.n.toLowerCase(), pl = place.get(k), aw = r.awards.find(a => a.n.toLowerCase() === k);
    return `<tr><td>${i + 1}</td><td class="l"><a class="plink" data-prof="${esc(k)}">${esc(p.n)}</a></td><td>${eloInt(p.e0)}</td><td>${eloInt(curElo(p.n))}</td><td>${pl ? `${MEDAL[pl - 1] || ''} ${pl}.` : '–'}</td><td class="${aw ? 'eup' : ''}">${aw ? '+' + fmtElo(aw.pts / 100) : '–'}</td></tr>`;
  }).join('')}</table></div>
  <p class="small" style="margin:8px 0 0">Bonus za miejsce dolicza się do punktów rankingu po ostatnim meczu turnieju, a usunięcie turnieju go cofa. Legi turniejowe liczą się do rankingu także przy 2 graczach (+20 / −20).</p></div>`;
  return html;
}

/* ---------- okno meczu ---------- */
function openTourMatch(t, m){
  if (!m || m.state === 'wait'){ return; }
  tourMatchOpen = { tid:t.id, mid:m.id };
  const playable = m.state === 'ready' || m.state === 'live';
  const legs = m.legs.map((L, i) => { const w = L.players.find(p => p.pl === 1); return `<tr><td>${i + 1}</td><td class="l">${esc(w ? w.n : '')}</td><td>${w ? w.dt : ''}</td><td>${w && w.dt ? (w.pt / w.dt * 3).toFixed(1) : ''}</td><td class="small">${fmtDate(L.d)}, ${fmtTime(L.d)}</td></tr>`; }).join('');
  $('tmSub').textContent = `${t.name} · ${m.lbl} · ${boShort(m.bo)}`;
  $('tmTitle').innerHTML = m.bye ? `${esc(m.win)} <span class="small">wolny los</span>` : `${esc(m.p[0])} <span class="tm-sc">${m.wo ? (m.win === m.p[0] ? 'W' : '–') : m.sc[0]}:${m.wo ? (m.win === m.p[1] ? 'W' : '–') : m.sc[1]}</span> ${esc(m.p[1])}`;
  $('tmBody').innerHTML = m.bye ? '<p class="small">Zawodnik przechodzi dalej bez gry.</p>' :
    `${m.done ? `<p style="margin:4px 0 10px">Wygrał(a) <b>${esc(m.win)}</b>${m.wo ? ' (walkower)' : ''}</p>` : `<p class="small" style="margin:4px 0 10px">Legi tego meczu liczą się do rankingu: +20 dla zwycięzcy legu, −20 dla przegranego.</p>`}
    ${legs ? `<div class="tblwrap"><table class="tbl sm"><tr><th>Leg</th><th class="l">Wygrał</th><th>Lotki</th><th>Śr.</th><th></th></tr>${legs}</table></div>` : ''}
    ${playable || m.wo ? `<div class="tm-adm"><div class="small">Walkower (wymaga hasła):</div><div class="row">${m.wo ? '<button class="btn sm" data-two="">Cofnij walkower</button>' : m.p.map((p, i) => `<button class="btn sm" data-two="${esc(p)}">dla ${esc(p)}</button>`).join('')}</div></div>` : ''}`;
  $('tmBtns').innerHTML = `<button class="btn" data-tmb="close">Zamknij</button>${playable ? `<button class="btn primary" data-tplay="${esc(m.id)}">${m.state === 'live' ? 'Kontynuuj mecz' : 'Graj mecz'}</button>` : ''}`;
  showModal('tmModal');
}
function setWalkover(t, mid, name){
  requireAdmin(() => {
    t.wo = t.wo || {};
    if (name) t.wo[mid] = { w:name, d:new Date().toISOString() }; else delete t.wo[mid];
    hideModal('tmModal'); saveStats(); render();
  }, name ? 'Podaj hasło, żeby przyznać walkower.' : 'Podaj hasło, żeby cofnąć walkower.');
}

/* ---------- granie meczu w zwykłym liczniku ---------- */
function startTourMatch(t, mid){
  const r = resolveTour(t), m = r.by.get(mid);
  if (!m || !(m.state === 'ready' || m.state === 'live')) return;
  const go = () => {
    hideModal('tmModal'); hideModal('finModal');
    const prev = S.tour ? S.tour.prev : S.players.slice();
    S.tour = { tid:t.id, mid, prev, prevStart:S.tour ? S.tour.prevStart : S.start, prevOut:S.tour ? S.tour.prevOut : S.out };
    S.players = m.p.slice(); S.start = t.start; S.out = t.out;
    S.legs = m.sc.slice(); S.legStarter = m.legs.length % 2;
    S.phase = 'game'; view = 'main';
    newLeg();
  };
  if (S.phase === 'game' && ((S.turns && S.turns.length) || (S.cur && S.cur.length)) && !(S.tour && S.tour.tid === t.id && S.tour.mid === mid))
    confirmBox('Przerwać bieżący leg?', 'Trwa niezapisany leg. Zostanie usunięty, a zapisane legi zostają.', 'Graj mecz', go);
  else if (S.phase === 'game' && S.tour && S.tour.tid === t.id && S.tour.mid === mid){ view = 'main'; render(); if (S.pending) showPending(); }
  else go();
}
function endTourGame(){
  const T = S.tour; if (!T) return;
  if (T.prev && T.prev.length) S.players = T.prev;
  if (T.prevStart) S.start = T.prevStart;
  if (T.prevOut) S.out = T.prevOut;
  S.tour = null; S.phase = 'setup'; S.pending = null;
  save();
}
function tourMatchNow(){
  const T = S.tour; if (!T) return null;
  const t = tourById(T.tid); if (!t) return null;
  const r = resolveTour(t);
  return { t, r, m:r.by.get(T.mid) };
}
function tourAfterLeg(next){
  const T = S.tour, cur = tourMatchNow();
  const m = cur && cur.m;
  if (!m || m.done || next !== 'leg'){
    tourId = T.tid; endTourGame(); view = 'tour'; render(); saveStats();
    return;
  }
  S.legStarter = (S.legStarter + 1) % 2;
  newLeg(); saveStats();
}
function tourLegInfo(){
  const cur = tourMatchNow(); if (!cur || !cur.m) return null;
  const w = S.finished[0] ? S.finished[0].p : -1, sc = (S.legs || [0, 0]).slice();
  if (w >= 0) sc[w] = (sc[w] || 0) + 1;
  return { lbl:cur.m.lbl, t:cur.t, sc, decided:Math.max(...sc) >= cur.m.bo, bo:cur.m.bo };
}
function tourBarHtml(){
  const cur = tourMatchNow(); if (!cur || !cur.m) return '';
  return `${ICO_TOUR}<span><b>${esc(cur.t.name)}</b> · ${esc(cur.m.lbl)} · ${boTxt(cur.m.bo)} · stan <b>${(S.legs || [0, 0]).join(':')}</b></span><button class="btn sm" data-tour="${esc(cur.t.id)}">Drabinka</button>`;
}

/* ---------- profil ---------- */
function tourProfileHtml(P){
  const rows = tours().filter(t => t.players.some(p => p.n.toLowerCase() === P.key)).map(t => {
    const r = resolveTour(t), pl = r.places.find(p => p.n.toLowerCase() === P.key), aw = r.awards.find(a => a.n.toLowerCase() === P.key);
    return { t, r, pl, aw };
  }).sort((a, b) => a.t.created < b.t.created ? 1 : -1);
  if (!rows.length) return '';
  const wins = rows.filter(x => x.pl && x.pl.place === 1).length;
  return `<div class="card" style="margin-top:12px"><div class="sechead">Turnieje <span class="small">· ${rows.length} · wygrane ${wins}</span></div><div class="tblwrap"><table class="tbl sm"><tr><th class="l">Turniej</th><th>Format</th><th>Data</th><th>Miejsce</th><th>Bonus</th></tr>${rows.map(x =>
    `<tr><td class="l"><a class="plink" data-tour="${esc(x.t.id)}">${esc(x.t.name)}</a></td><td class="small">${T_FMT_SHORT[x.t.fmt]}</td><td>${fmtDate(x.t.created)}</td><td>${x.pl ? `${MEDAL[x.pl.place - 1] || ''} ${x.pl.place}./${x.t.players.length}` : `<span class="small">${tStatus(x.r)}</span>`}</td><td class="${x.aw ? 'eup' : ''}">${x.aw ? '+' + fmtElo(x.aw.pts / 100) : '–'}</td></tr>`).join('')}</table></div></div>`;
}

/* ---------- zdarzenia ---------- */
$('tourView').addEventListener('click', e => {
  const b = e.target.closest('[data-tact],[data-tset],[data-tsel],[data-tup],[data-tm],[data-tplay]'); if (!b) return;
  const d = b.dataset;
  if (d.tact === 'new'){ tourDraft = newDraft(); renderTour(); window.scrollTo(0, 0); return; }
  if (d.tact === 'cancel'){ tourDraft = null; renderTour(); return; }
  if (d.tact === 'create'){ createTour(); return; }
  if (d.tact === 'list'){ tourId = null; renderTour(); return; }
  if (d.tact === 'del'){
    const t = tourById(tourId); if (!t) return;
    requireAdmin(() => confirmBox('Usunąć turniej?', `„${t.name}”: drabinka i bonusy punktowe zostaną usunięte. Rozegrane legi zostają w statystykach.`, 'Usuń', () => { ST.tournaments = tours().filter(x => x.id !== t.id); tourId = null; saveStats(); render(); }), 'Podaj hasło, żeby usunąć turniej.');
    return;
  }
  if (d.tset !== undefined && tourDraft){ tourDraft[d.tset] = JSON.parse(d.tval); if (d.tset === 'bo' && tourDraft.boF < tourDraft.bo) tourDraft.boF = tourDraft.bo; renderTour(); return; }
  if (d.tsel !== undefined && tourDraft){
    const k = d.tsel.toLowerCase(), i = tourDraft.sel.findIndex(x => x.toLowerCase() === k);
    if (i >= 0) tourDraft.sel.splice(i, 1); else tourDraft.sel.push(d.tsel);
    renderTour(); return;
  }
  if (d.tup !== undefined && tourDraft){ const i = +d.tup; const s = tourDraft.sel; [s[i - 1], s[i]] = [s[i], s[i - 1]]; renderTour(); return; }
  const t = tourById(tourId); if (!t) return;
  if (d.tplay){ startTourMatch(t, d.tplay); return; }
  if (d.tm){ openTourMatch(t, resolveTour(t).by.get(d.tm)); }
});
$('tourView').addEventListener('input', e => {
  if (!tourDraft) return;
  if (e.target.id === 'tfName') tourDraft.name = e.target.value;
  else if (e.target.dataset.tbonus !== undefined){ tourDraft.bonus[+e.target.dataset.tbonus] = Math.max(0, Math.min(100, Math.round(+e.target.value || 0))); }
});
$('tourView').addEventListener('change', e => { if (tourDraft && e.target.dataset.tbonus !== undefined) renderTour(); });
$('tourView').addEventListener('submit', e => {
  if (e.target.id !== 'tfAdd' || !tourDraft) return;
  e.preventDefault();
  const v = $('tfNew').value.trim(); if (!v) return;
  const ex = allPlayers().find(a => a.key === v.toLowerCase());
  const name = ex ? ex.name : v;
  if (!tourDraft.sel.some(x => x.toLowerCase() === name.toLowerCase())) tourDraft.sel.push(name);
  renderTour();
  setTimeout(() => { const i = $('tfNew'); if (i) i.focus(); }, 0);
});
$('tmModal').addEventListener('click', e => {
  const b = e.target.closest('[data-tmb],[data-tplay],[data-two]'); if (!b){ if (e.target === $('tmModal')) hideModal('tmModal'); return; }
  const T = tourMatchOpen, t = T && tourById(T.tid); if (!t) return;
  if (b.dataset.tmb === 'close') hideModal('tmModal');
  else if (b.dataset.tplay) startTourMatch(t, b.dataset.tplay);
  else if (b.dataset.two !== undefined) setWalkover(t, T.mid, b.dataset.two);
});
document.addEventListener('click', e => {
  const a = e.target.closest('[data-tour]'); if (!a || a.closest('#tourView .tform')) return;
  e.preventDefault();
  tourId = a.dataset.tour; tourDraft = null; view = 'tour';
  render(); window.scrollTo(0, 0);
});
$('btnTour').onclick = () => { if (view === 'tour' && !tourDraft){ view = 'main'; } else { view = 'tour'; tourDraft = null; } render(); };

/* ================= WIRTUALNI GRACZE – dane =================
   Dodawani tylko tutaj, w pliku. Pola: name (max 20 znaków), level, desc, style (zachowawczy / normalny / ryzykowny),
   nerves (0–1, odporność na presję), tempo (mnożnik czasu celowania), fav (ulubione podwójne),
   spread (rozrzut w mm w 4 osiach: up, down, left, right), tails (odsetek „dzikich” rzutów),
   sigma (średni rozrzut, gdy brak spread), bias (stałe ściąganie w mm: [x, y]),
   stats: { cel: { gdzie trafiła lotka: ile razy } } – np. "T20": { "T20": 83, "20": 170, "1": 16, "5": 15 }. */
const VIRTUAL_PLAYERS = [
  {"id":"zenek","name":"ZENEK","level":"Początkujący","desc":"Rzuca od miesiąca, cieszy się z każdej setki. Gra zachowawczo – woli dużą 20 niż ryzykowną potrójną.","sigma":20.5,"tails":0.12,"bias":[2,5],"style":"zachowawczy","nerves":0.3,"tempo":1.3,"fav":[16,8,20],"spread":{"up":19.5,"down":26.6,"left":21.5,"right":18.4},"stats":{"20":{"1":27,"3":3,"4":3,"5":16,"6":1,"7":1,"8":1,"9":5,"10":2,"12":5,"13":2,"14":4,"18":2,"20":24,"25":3,"Bull":1},"25":{"1":2,"2":1,"3":1,"4":1,"5":2,"6":1,"9":5,"10":2,"11":4,"12":3,"13":5,"14":1,"15":1,"16":1,"17":1,"18":9,"19":3,"20":3,"25":10,"Bull":3,"T19":1},"T20":{"0":4,"1":58,"3":1,"5":41,"9":1,"11":2,"12":5,"13":1,"14":1,"15":1,"18":8,"20":136,"T20":23,"T5":11,"T1":6,"D20":1},"T19":{"0":3,"3":23,"7":29,"17":3,"19":69,"T19":16,"D19":2,"T7":2,"T16":1,"D3":1,"T3":1},"D20":{"0":32,"1":5,"4":1,"5":4,"13":1,"18":1,"20":42,"D20":11,"D5":2,"D1":1},"D16":{"0":70,"7":8,"8":3,"16":24,"D16":12,"D7":3},"D8":{"0":36,"8":21,"11":3,"16":8,"D8":6,"D16":4,"D11":2},"Bull":{"1":4,"2":5,"3":4,"4":4,"5":2,"6":2,"7":5,"8":6,"9":2,"10":3,"12":6,"13":5,"14":2,"15":4,"16":4,"17":8,"18":2,"19":7,"20":5,"25":13,"Bull":7}}},
  {"id":"mirek","name":"MIREK Z PUBU","level":"Amator","desc":"Bywalec pubowej ligi. Lubi ryzyko i często ściąga w lewo, na piątkę.","sigma":17.3,"tails":0.09,"bias":[-4,1],"style":"ryzykowny","nerves":0.45,"tempo":0.9,"fav":[20,10],"spread":{"up":18.2,"down":17.3,"left":22.5,"right":13.9},"stats":{"20":{"0":1,"1":16,"5":25,"9":4,"12":14,"14":1,"18":5,"20":32,"T5":1,"T12":1},"25":{"1":4,"4":1,"5":4,"6":2,"9":8,"10":1,"11":3,"12":5,"13":1,"14":3,"16":3,"18":1,"20":8,"25":10,"Bull":6},"T20":{"0":1,"1":18,"5":70,"9":1,"12":8,"18":3,"20":146,"T20":37,"T5":10,"T12":3,"T1":2,"D5":1},"T19":{"0":1,"3":13,"7":27,"8":2,"11":1,"16":2,"19":84,"T19":13,"T7":4,"T3":1,"T8":1,"T16":1},"D20":{"0":48,"5":4,"20":34,"D20":11,"D5":3},"D16":{"0":69,"7":1,"8":1,"16":34,"D16":13,"D8":2},"D8":{"0":38,"8":20,"11":4,"16":1,"D8":15,"D14":1,"D11":1},"Bull":{"1":5,"2":3,"3":4,"4":2,"5":1,"7":3,"8":6,"9":8,"10":1,"11":11,"12":3,"13":1,"14":7,"15":1,"16":2,"17":2,"18":2,"19":1,"20":1,"25":31,"Bull":5}}},
  {"id":"leszek","name":"LESZEK LIGOWY","level":"Ligowiec","desc":"Regularny zawodnik ligowy. Liczy zejścia i najchętniej kończy na D16.","sigma":11.8,"tails":0.05,"bias":[0,-1.5],"style":"normalny","nerves":0.65,"tempo":1,"fav":[16,8,20],"spread":{"up":14.1,"down":11.8,"left":10.6,"right":11.2},"stats":{"20":{"1":22,"5":12,"12":2,"13":1,"18":1,"20":61,"T20":1},"25":{"1":5,"4":1,"5":7,"12":2,"13":1,"14":1,"16":1,"20":13,"25":22,"Bull":7},"T20":{"1":13,"5":7,"18":2,"20":211,"T20":54,"T1":11,"T5":1,"D1":1},"T19":{"3":7,"7":15,"16":1,"19":81,"T19":38,"T7":5,"T3":3},"D20":{"0":41,"20":37,"D20":22},"D16":{"0":34,"7":2,"8":1,"16":39,"D16":43,"T16":1},"D8":{"0":19,"8":31,"11":2,"16":1,"D8":25,"D11":1,"D16":1},"Bull":{"1":2,"2":1,"3":2,"4":2,"5":3,"6":1,"7":3,"9":4,"10":3,"11":4,"12":1,"13":1,"14":1,"15":3,"16":1,"17":2,"18":4,"19":3,"20":2,"25":45,"Bull":12}}},
  {"id":"profesor","name":"PROFESOR","level":"Zawodowiec","desc":"Średnia w okolicach 95 i zimna krew przy zejściach. Nie boi się 170.","sigma":6.8,"tails":0.03,"bias":[0.6,0],"style":"normalny","nerves":0.85,"tempo":0.8,"fav":[20,16,8],"spread":{"up":8.4,"down":7.1,"left":5.7,"right":6.1},"stats":{"20":{"1":3,"5":4,"20":93},"25":{"1":5,"5":5,"12":2,"15":1,"20":10,"25":30,"Bull":7},"T20":{"1":1,"5":2,"20":173,"T20":123,"T5":1},"T19":{"3":1,"19":83,"T19":66},"D20":{"0":35,"5":1,"20":23,"D20":41},"D16":{"0":31,"8":1,"16":36,"D16":52},"D8":{"0":18,"8":28,"D8":34},"Bull":{"3":2,"5":1,"6":1,"20":2,"25":55,"Bull":39}}}
];
const ICO_VP = "<svg class=\"ico\" aria-hidden=\"true\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"1795.0 1436.6 144.8 194.3\">    <g transform=\"matrix(1,0,0,1,-347.739023,-676.883499)\"><g transform=\"matrix(0.366043,0,0,0.366043,791.081261,1131.642903)\"><g><g transform=\"matrix(1,0,0,1,2588.230285,955.632444)\"><path d=\"M1302.084,1746.33C1400.385,1746.33 1480.192,1826.138 1480.192,1924.438C1480.192,2022.739 1400.385,2102.547 1302.084,2102.547C1203.784,2102.547 1123.976,2022.739 1123.976,1924.438C1123.976,1826.138 1203.784,1746.33 1302.084,1746.33ZM1302.084,1770.971C1217.383,1770.971 1148.617,1839.737 1148.617,1924.438C1148.617,2009.139 1217.383,2077.906 1302.084,2077.906C1386.785,2077.906 1455.551,2009.139 1455.551,1924.438C1455.551,1839.737 1386.785,1770.971 1302.084,1770.971Z\" style=\"fill:currentColor;\"/></g><g transform=\"matrix(0.629128,0,0,0.629128,3071.139323,1669.356452)\"><path d=\"M1302.084,1718.518C1415.735,1718.518 1508.005,1810.788 1508.005,1924.438C1508.005,2038.089 1415.735,2130.359 1302.084,2130.359C1188.433,2130.359 1096.164,2038.089 1096.164,1924.438C1096.164,1810.788 1188.433,1718.518 1302.084,1718.518ZM1302.084,1757.685C1210.05,1757.685 1135.33,1832.404 1135.33,1924.438C1135.33,2016.472 1210.05,2091.192 1302.084,2091.192C1394.118,2091.192 1468.838,2016.472 1468.838,1924.438C1468.838,1832.404 1394.118,1757.685 1302.084,1757.685Z\" style=\"fill:currentColor;\"/></g><g transform=\"matrix(0.629128,0,0,0.629128,3071.139323,1669.356452)\"><path d=\"M1302.084,1796.766C1372.549,1796.766 1429.757,1853.974 1429.757,1924.438C1429.757,1994.903 1372.549,2052.111 1302.084,2052.111C1231.62,2052.111 1174.411,1994.903 1174.411,1924.438C1174.411,1853.974 1231.62,1796.766 1302.084,1796.766ZM1302.084,1835.932C1253.236,1835.932 1213.578,1875.59 1213.578,1924.438C1213.578,1973.286 1253.236,2012.945 1302.084,2012.945C1350.932,2012.945 1390.59,1973.286 1390.59,1924.438C1390.59,1875.59 1350.932,1835.932 1302.084,1835.932Z\" style=\"fill:currentColor;\"/></g><g transform=\"matrix(0.629128,0,0,0.629128,3071.139323,1669.356452)\"><path d=\"M1302.084,1875.65C1329.011,1875.65 1350.873,1897.511 1350.873,1924.438C1350.873,1951.365 1329.011,1973.227 1302.084,1973.227C1275.157,1973.227 1253.296,1951.365 1253.296,1924.438C1253.296,1897.511 1275.157,1875.65 1302.084,1875.65ZM1302.084,1914.816C1296.774,1914.816 1292.462,1919.128 1292.462,1924.438C1292.462,1929.749 1296.774,1934.06 1302.084,1934.06C1307.395,1934.06 1311.706,1929.749 1311.706,1924.438C1311.706,1919.128 1307.395,1914.816 1302.084,1914.816Z\" style=\"fill:currentColor;\"/></g><g transform=\"matrix(0.854075,0,0,0.372388,1589.247742,2464.060656)\"><path d=\"M2845.91,1672.985L2845.91,1958.909L2817.06,1958.909L2817.06,1631.443C2827.091,1643.86 2836.727,1657.75 2845.91,1672.985Z\" style=\"fill:currentColor;\"/></g><g transform=\"matrix(0.854075,0,0,0.372388,1637.805917,2464.060656)\"><path d=\"M2845.91,1802.02L2845.91,1958.909L2817.06,1958.909L2817.06,1726.678C2827.566,1749.871 2837.223,1775.075 2845.91,1802.02Z\" style=\"fill:currentColor;\"/></g><g transform=\"matrix(0.854075,0,0,0.372388,1306.229957,2464.060656)\"><path d=\"M2845.91,1726.677L2845.91,1958.909L2817.06,1958.909L2817.06,1802.02C2825.747,1775.075 2835.404,1749.87 2845.91,1726.677Z\" style=\"fill:currentColor;\"/></g><g transform=\"matrix(0.854075,0,0,0.372388,1354.788132,2464.060656)\"><path d=\"M2845.91,1631.443L2845.91,1958.909L2817.06,1958.909L2817.06,1672.985C2826.243,1657.749 2835.878,1643.86 2845.91,1631.443Z\" style=\"fill:currentColor;\"/></g><g transform=\"matrix(0.854075,0,0,0.782935,1355.457703,1631.457276)\"><rect x=\"2874.077\" y=\"1602.52\" width=\"28.688\" height=\"388.772\" style=\"fill:currentColor;\"/></g><g transform=\"matrix(0.854075,0,0,0.854075,1442.234074,1517.456053)\"><rect x=\"2931.817\" y=\"1602.52\" width=\"28.587\" height=\"356.39\" style=\"fill:currentColor;\"/></g></g></g></g></svg>";
const ICO_VSPIN = "<svg class=\"ico\" aria-hidden=\"true\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"2151.8 1537.9 37.7 37.7\">    <g transform=\"matrix(1,0,0,1,-347.739023,-676.883499)\"><g transform=\"matrix(0.366043,0,0,0.366043,791.081261,1131.642903)\"><g><g transform=\"matrix(1.088595,0,0,1.088595,3494.790711,1918.104622)\"><circle cx=\"1087.733\" cy=\"1003.465\" r=\"7.004\" style=\"fill:rgb(26,157,89);\"/></g><g transform=\"matrix(1.088595,0,0,1.088595,3574.957608,1918.104621)\"><circle cx=\"1087.733\" cy=\"1003.465\" r=\"7.004\" style=\"fill:rgb(26,157,89);\"/></g><g transform=\"matrix(1.088595,0,0,1.088595,3534.874159,1878.021172)\"><circle cx=\"1087.733\" cy=\"1003.465\" r=\"7.004\" style=\"fill:rgb(26,157,89);\"/></g><g transform=\"matrix(1.088595,0,0,1.088595,3534.874161,1958.188069)\"><circle cx=\"1087.733\" cy=\"1003.465\" r=\"7.004\" style=\"fill:rgb(26,157,89);\"/></g><g transform=\"matrix(0.769753,0.769753,-0.769753,0.769753,4625.766428,1372.422483)\"><circle cx=\"1087.733\" cy=\"1003.465\" r=\"7.004\" style=\"fill:rgb(26,157,89);\"/></g><g transform=\"matrix(0.769753,0.769753,-0.769753,0.769753,4682.452985,1429.109038)\"><circle cx=\"1087.733\" cy=\"1003.465\" r=\"7.004\" style=\"fill:rgb(26,157,89);\"/></g><g transform=\"matrix(0.769753,0.769753,-0.769753,0.769753,4682.452985,1372.422482)\"><circle cx=\"1087.733\" cy=\"1003.465\" r=\"7.004\" style=\"fill:rgb(26,157,89);\"/></g><g transform=\"matrix(0.769753,0.769753,-0.769753,0.769753,4625.766429,1429.109039)\"><circle cx=\"1087.733\" cy=\"1003.465\" r=\"7.004\" style=\"fill:rgb(26,157,89);\"/></g></g></g></g></svg>";
const ICO_VDART = "<svg class=\"ico\" aria-hidden=\"true\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"2116.4 1781.0 45.1 16.2\">    <g transform=\"matrix(1,0,0,1,-347.739023,-676.883499)\"><g transform=\"matrix(0.366043,0,0,0.366043,791.081261,1131.642903)\"><g><g transform=\"matrix(-1.200727,0,-0,-1.200727,8348.689283,5785.876369)\"><path d=\"M3059.028,1783.151L3050.41,1783.151L3050.41,1782.442L3059.028,1782.442C3059.122,1781.692 3059.507,1781.033 3060.068,1780.583C3060.784,1779.511 3062.004,1778.805 3063.389,1778.805L3082.166,1778.805C3083.475,1778.805 3084.636,1779.435 3085.364,1780.408L3114.415,1780.408L3119.37,1773.113C3120.241,1771.83 3121.691,1771.062 3123.243,1771.062L3133.445,1771.062C3135.493,1771.062 3137.304,1772.393 3137.914,1774.348L3139.806,1780.408L3139.806,1785.185L3139.058,1787.581C3137.767,1791.716 3133.939,1794.531 3129.608,1794.531L3125.583,1794.531C3122.568,1794.531 3119.749,1793.038 3118.055,1790.544L3114.415,1785.185L3085.364,1785.185C3084.636,1786.158 3083.475,1786.788 3082.166,1786.788L3063.389,1786.788C3062.004,1786.788 3060.784,1786.082 3060.068,1785.01C3059.507,1784.56 3059.122,1783.901 3059.028,1783.151ZM3117.915,1785.185L3120.598,1789.259C3121.911,1791.253 3124.139,1792.453 3126.527,1792.453L3129.149,1792.453C3132.542,1792.453 3135.535,1790.232 3136.519,1786.985L3137.063,1785.185L3117.915,1785.185Z\" style=\"fill:rgb(239,230,207);\"/><path d=\"M3057.147,1785.995L3050.41,1785.995L3047.566,1783.131L3047.566,1782.458L3050.41,1779.598L3057.147,1779.598C3057.38,1779.256 3057.649,1778.942 3057.941,1778.668C3059.189,1777.023 3061.165,1775.961 3063.389,1775.961L3082.166,1775.961C3083.842,1775.961 3085.377,1776.564 3086.565,1777.564L3112.909,1777.564L3117.017,1771.515C3118.418,1769.453 3120.749,1768.218 3123.243,1768.218L3133.445,1768.218C3136.738,1768.218 3139.648,1770.358 3140.629,1773.501L3142.65,1779.975L3142.65,1785.618L3141.773,1788.429C3140.111,1793.751 3135.183,1797.375 3129.608,1797.375L3125.583,1797.375C3121.626,1797.375 3117.925,1795.415 3115.702,1792.142L3112.909,1788.029L3086.566,1788.027C3085.378,1789.029 3083.842,1789.632 3082.166,1789.632L3063.389,1789.632C3061.163,1789.632 3059.185,1788.568 3057.952,1786.936C3057.651,1786.653 3057.381,1786.337 3057.147,1785.995ZM3059.028,1783.151C3059.122,1783.901 3059.507,1784.56 3060.068,1785.01C3060.784,1786.082 3062.004,1786.788 3063.389,1786.788L3082.166,1786.788C3083.475,1786.788 3084.636,1786.158 3085.364,1785.185L3114.415,1785.185L3118.055,1790.544C3119.749,1793.038 3122.568,1794.531 3125.583,1794.531L3129.608,1794.531C3133.939,1794.531 3137.767,1791.716 3139.058,1787.581L3139.806,1785.185L3139.806,1780.408L3137.914,1774.348C3137.304,1772.393 3135.493,1771.062 3133.445,1771.062L3123.243,1771.062C3121.691,1771.062 3120.241,1771.83 3119.37,1773.113L3114.415,1780.408L3085.364,1780.408C3084.636,1779.435 3083.475,1778.805 3082.166,1778.805L3063.389,1778.805C3062.004,1778.805 3060.784,1779.511 3060.068,1780.583C3059.507,1781.033 3059.122,1781.692 3059.028,1782.442L3050.41,1782.442L3050.41,1783.151L3059.028,1783.151ZM3117.915,1785.185L3137.063,1785.185L3136.519,1786.985C3135.535,1790.232 3132.542,1792.453 3129.149,1792.453L3126.527,1792.453C3124.139,1792.453 3121.911,1791.253 3120.598,1789.259L3117.915,1785.185ZM3123.217,1788.029C3124.021,1789.023 3125.235,1789.609 3126.527,1789.609L3129.149,1789.609C3130.546,1789.609 3131.835,1789.013 3132.734,1788.029L3123.217,1788.029Z\" style=\"fill:rgb(31,31,31);\"/></g></g></g></g></svg>";
/* ================= WIRTUALNI GRACZE – silnik =================
   Geometria prawdziwej tarczy w mm (środek 0,0; oś y w dół jak w SVG).
   Rzut: najpierw cel (plan), potem wynik – ze statystyk zawodnika zapisanych w pliku (ile razy, celując w X, trafił w Y),
   uzupełnionych rozrzutem (sigma w mm). Presja zwiększa rozrzut i zmniejsza zaufanie do „spokojnych” statystyk. */
const VB = { eye:6.35, bull:15.9, tIn:99, tOut:107, dIn:162, dOut:170 };
const vpRand = () => Math.random();
function vpGauss(){ let u = 0, v = 0; while (!u) u = vpRand(); while (!v) v = vpRand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
const vpAngle = n => -90 + ORDER.indexOf(n) * 18;
function vpSegAt(x, y){
  const r = Math.hypot(x, y);
  if (r <= VB.eye) return { m:2, n:25 };
  if (r <= VB.bull) return { m:1, n:25 };
  if (r > VB.dOut) return { m:0, n:0 };
  let deg = Math.atan2(y, x) * 180 / Math.PI + 90 + 9; deg = ((deg % 360) + 360) % 360;
  const n = ORDER[Math.floor(deg / 18) % 20];
  const m = r > VB.dIn ? 2 : (r > VB.tIn && r <= VB.tOut) ? 3 : 1;
  return { m, n };
}
const vpKey = a => a.n === 0 ? '0' : a.n === 25 ? (a.m === 2 ? 'Bull' : '25') : (a.m === 3 ? 'T' : a.m === 2 ? 'D' : '') + a.n;
const vpParse = k => k === '0' ? { m:0, n:0 } : k === 'Bull' ? { m:2, n:25 } : k === '25' ? { m:1, n:25 } : k[0] === 'T' ? { m:3, n:+k.slice(1) } : k[0] === 'D' ? { m:2, n:+k.slice(1) } : { m:1, n:+k };
const vpScore = a => a.n === 25 ? (a.m === 2 ? 50 : 25) : a.m * a.n;
/* punkt celowania (mm); pojedyncze – w duże wewnętrzne pole */
function vpAimPoint(a){
  if (a.n === 25) return [0, a.m === 2 ? 0 : -11];
  const r = a.m === 3 ? (VB.tIn + VB.tOut) / 2 : a.m === 2 ? (VB.dIn + VB.dOut) / 2 : 58;
  const t = vpAngle(a.n) * Math.PI / 180;
  return [r * Math.cos(t), r * Math.sin(t)];
}
/* losowy punkt wewnątrz pola (do pokazania wyniku ze statystyk na tarczy) */
function vpPointIn(a){
  const t0 = a.n === 0 || a.n === 25 ? vpRand() * 360 : vpAngle(a.n) + (vpRand() - 0.5) * 14;
  let r;
  if (a.n === 0) r = VB.dOut + 4 + vpRand() * 12;
  else if (a.n === 25) r = a.m === 2 ? vpRand() * (VB.eye - 1) : VB.eye + 1 + vpRand() * (VB.bull - VB.eye - 2);
  else if (a.m === 3) r = VB.tIn + 1 + vpRand() * (VB.tOut - VB.tIn - 2);
  else if (a.m === 2) r = VB.dIn + 1 + vpRand() * (VB.dOut - VB.dIn - 2);
  else r = vpRand() < 0.6 ? VB.bull + 4 + vpRand() * (VB.tIn - VB.bull - 8) : VB.tOut + 4 + vpRand() * (VB.dIn - VB.tOut - 8);
  const t = t0 * Math.PI / 180;
  return [r * Math.cos(t), r * Math.sin(t)];
}
/* rozrzut w 4 osiach: osobny zasięg (odchylenie standardowe w mm) w górę, w dół, w lewo i w prawo.
   Każda oś to połówka rozkładu normalnego, więc lotka chybia na każdą stronę równie często,
   ale na stronę z większym zasięgiem leci dalej (np. „ucieka” nisko albo w lewo).
   tails = odsetek „dzikich” rzutów z ponad 2× większym rozrzutem (zerwany rzut). */
const vpPressK = (vp, press) => 1 + 1.25 * press * (1 - vp.nerves);
const vpSpread = vp => vp.spread || { up:vp.sigma, down:vp.sigma, left:vp.sigma, right:vp.sigma };
const vpSigma = (vp, press) => { const s = vpSpread(vp); return (s.up + s.down + s.left + s.right) / 4 * vpPressK(vp, press); };
function vpScatter(vp, press, noTails){
  const sp = vpSpread(vp), k = vpPressK(vp, press);
  const wild = !noTails && vpRand() < (vp.tails || 0) ? 2.2 : 1;
  const zx = vpGauss(), zy = vpGauss();
  return [zx * (zx < 0 ? sp.left : sp.right) * k * wild, zy * (zy < 0 ? sp.up : sp.down) * k * wild];
}
/* jeden rzut: { aim, hit:{m,n}, x, y (mm), src:'stats'|'model' } */
function vpThrow(vp, aim, press){
  const k = vpKey(aim), emp = vp.stats && vp.stats[k];
  const shaken = press * (1 - vp.nerves);
  if (emp){
    const tot = Object.values(emp).reduce((s, v) => s + v, 0);
    const wEmp = tot / (tot + 40) * (1 - Math.min(0.85, shaken * 1.6));
    if (vpRand() < wEmp){
      let x = vpRand() * tot;
      for (const [key, c] of Object.entries(emp)){ x -= c; if (x <= 0){ const hit = vpParse(key); const [px, py] = vpPointIn(hit); return { aim, hit, x:px, y:py, src:'stats' }; } }
    }
  }
  const [ax, ay] = vpAimPoint(aim), b = vp.bias || [0, 0], [dx, dy] = vpScatter(vp, press);
  const x = ax + b[0] + dx, y = ay + b[1] + dy;
  return { aim, hit:vpSegAt(x, y), x, y, src:'model' };
}
/* szanse trafienia (do planowania) – ze statystyk, a gdy ich brak, z modelu */
function vpProbs(vp){
  if (vp._p) return vp._p;
  const est = (aim, ok) => {
    const emp = vp.stats && vp.stats[vpKey(aim)];
    if (emp){ const tot = Object.values(emp).reduce((s, v) => s + v, 0); return (emp[vpKey(aim)] || 0) / tot; }
    let hit = 0; const N = 3000, [ax, ay] = vpAimPoint(aim), b = vp.bias || [0, 0];
    for (let i = 0; i < N; i++){ const [dx, dy] = vpScatter(vp, 0); const h = vpSegAt(ax + b[0] + dx, ay + b[1] + dy); if (ok(h)) hit++; }
    return hit / N;
  };
  const same = a => h => h.m === a.m && h.n === a.n;
  const T = { m:3, n:20 }, D = { m:2, n:16 }, Sg = { m:1, n:16 }, B = { m:2, n:25 }, Q = { m:1, n:25 };
  vp._p = { T:est(T, same(T)), D:est(D, same(D)), S:est(Sg, h => h.n === 16 && h.m === 1), B:est(B, same(B)), Q:est(Q, h => h.n === 25) };
  return vp._p;
}
const VP_DARTS = (() => {
  const a = [];
  for (let n = 1; n <= 20; n++){ a.push({ m:1, n }); a.push({ m:2, n }); a.push({ m:3, n }); }
  a.push({ m:1, n:25 }); a.push({ m:2, n:25 });
  return a.map(d => ({ ...d, v:vpScore(d) }));
})();
/* najlepsza lotka kończąca dla danej wartości (double out: podwójne/Bull; inaczej dowolne – największe pole) */
const VP_FINMAP = {};
function VP_FIN(out){
  if (VP_FINMAP[out]) return VP_FINMAP[out];
  const m = new Map();
  VP_DARTS.filter(d => out === 'double' ? d.m === 2 : true).sort((a, b) => (b.m === 2) - (a.m === 2)).forEach(d => { if (!m.has(d.v)) m.set(d.v, d); });
  return (VP_FINMAP[out] = m);
}
const VP_BOGEY = new Set([169, 168, 166, 165, 163, 162, 159]);
/* jakość zostawionej liczby punktów na następną turę (double out) */
function vpLeaveQ(vp, x, out){
  const fav = vp.fav || [16, 20, 8];
  if (x < 0 || (out === 'double' && x === 1)) return -1;
  if (x === 0) return 2;
  if (out !== 'double') return x <= 20 || x === 25 || x === 50 ? 0.9 : x <= 60 ? 0.6 : x <= 120 ? 0.35 : 0.15;
  if (x <= 40 && x % 2 === 0) return fav.includes(x / 2) ? 1 : x >= 4 ? 0.8 : 0.55;
  if (x === 50) return 0.5;
  if (x <= 60) return 0.6;
  if (x <= 100) return 0.45;
  if (x <= 170 && !VP_BOGEY.has(x)) return 0.25;
  return 0.1;
}
/* plan: w co celuje następna lotka */
function vpPlan(vp, rem, dl, out){
  const P = vpProbs(vp), style = vp.style || 'normalny';
  const ph = d => d.n === 25 ? (d.m === 2 ? P.B : P.Q) : d.m === 3 ? P.T : d.m === 2 ? P.D : P.S;
  const risk = style === 'ryzykowny' ? 0.7 : style === 'zachowawczy' ? 1.35 : 1;          // wykładnik dla trudnych pól
  const pw = d => { const p = ph(d); return d.m === 3 || (d.n === 25 && d.m === 2) ? Math.pow(p, risk) : p; };
  const fav = vp.fav || [16, 20, 8];
  const finOk = d => out === 'double' ? d.m === 2 : d.n !== 0;
  /* 1) zejście w tej turze */
  if (rem <= (out === 'double' ? 170 : 180)){
    let best = null;
    const consider = (seq, p) => {
      const last = seq[seq.length - 1];
      let q = p * (last.m === 2 && fav.includes(last.n) ? 1.12 : 1) * Math.pow(0.97, seq.length);
      if (!best || q > best.q) best = { seq, q };
    };
    for (const a of VP_DARTS){
      if (a.v === rem && finOk(a)) consider([a], pw(a));
      if (dl >= 2 && a.v < rem) for (const b of VP_DARTS){
        if (a.v + b.v === rem && finOk(b)) consider([a, b], pw(a) * pw(b));
        if (dl >= 3 && a.v + b.v < rem){ const c = VP_FIN(out).get(rem - a.v - b.v); if (c) consider([a, b, c], pw(a) * pw(b) * pw(c)); }
      }
    }
    if (best && (best.seq.length === 1 || best.q > (style === 'zachowawczy' ? 0.05 : 0.02))) return { m:best.seq[0].m, n:best.seq[0].n, plan:best.seq.map(vpKey), fin:best.seq.length === 1 };
  }
  /* 2) ustawienie na następną turę / bezpieczne punktowanie */
  if (rem <= 130){
    const bustW = style === 'zachowawczy' ? 2.2 : style === 'ryzykowny' ? 0.6 : 1.2;
    let best = null;
    for (const d of VP_DARTS){
      if (d.n === 25 && rem > 60) continue;
      const p = ph(d);
      const miss = d.m === 3 || d.m === 2 ? d.n : d.v;                     // chybiony treble/double zwykle ląduje w pojedynczym
      let qHit = vpLeaveQ(vp, rem - d.v, out), qMiss = vpLeaveQ(vp, rem - miss, out);
      if (qHit < 0) qHit *= bustW; if (qMiss < 0) qMiss *= bustW;
      if (qHit === 2 && !finOk(d)) qHit = -bustW;
      const q = p * qHit + (1 - p) * qMiss + (d.m === 1 && style === 'zachowawczy' ? 0.04 : 0);
      if (!best || q > best.q) best = { d, q };
    }
    if (best) return { m:best.d.m, n:best.d.n, plan:[vpKey(best.d)], fin:false };
  }
  /* 3) punktowanie: T20 (słabszy i zachowawczy – duża 20) */
  if (style === 'zachowawczy' && P.T < 0.08) return { m:1, n:20, plan:['20'], fin:false };
  return { m:3, n:20, plan:['T20'], fin:false };
}

/* ================= WIRTUALNI GRACZE – w meczu ================= */
const VP_PRESS = {
  calm:{ l:'Spokojnie', v:0, d:'Tylko presja sytuacji: zejście na wygraną, rywal blisko końca.' },
  normal:{ l:'Normalnie', v:0.15, d:'Lekka presja przez cały mecz plus presja sytuacji.' },
  high:{ l:'Duża presja', v:0.4, d:'Gra o wszystko – rozrzut rośnie, zwłaszcza u mniej odpornych.' }
};
const vpList = () => (Array.isArray(S.vp) ? S.vp : (S.vp = []));
const vpDef = name => VIRTUAL_PLAYERS.find(v => v.name.toLowerCase() === String(name).toLowerCase());
const isVP = name => vpList().some(x => x.toLowerCase() === String(name).toLowerCase()) && !!vpDef(name);
const vpOf = name => isVP(name) ? vpDef(name) : null;
const vpTraining = () => S.mode === 'training' || S.players.some(isVP);
const vpTurnNow = () => S.phase === 'game' && !S.pending && !S.tour && !!vpOf(S.players[S.player]) && !isFinished(S.player);
const vpTag = name => isVP(name) ? `<span class="vptag" title="Wirtualny gracz">${ICO_VP}</span>` : '';

/* ---------- konfiguracja meczu ---------- */
/* ---------- przełącznik trybu: TRYB → rozwija się tryb alternatywny do wybranego ---------- */
let modeOpen = false;
function renderModeSwitch(){
  const tr = S.mode === 'training';
  $('modeSw').innerHTML = `<button class="btn modebtn ${modeOpen ? 'sel' : ''}" data-mode-toggle aria-expanded="${modeOpen}" title="Tryb gry: ${tr ? 'treningowy' : 'normalny'}">Tryb</button>${modeOpen ? `<button class="btn modebtn alt" data-mode-set="${tr ? 'normal' : 'training'}">${tr ? 'Normalny' : 'Treningowy'}</button>` : ''}`;
  $('setupTitle').innerHTML = tr ? `Gracze <span class="modetag">${ICO_VP}Tryb treningowy</span>` : 'Gracze';
  $('setup').classList.toggle('training', tr);
}
$('modeSw').onclick = e => {
  e.stopPropagation();
  const t = e.target.closest('[data-mode-toggle],[data-mode-set]'); if (!t) return;
  if (t.dataset.modeSet){
    S.mode = t.dataset.modeSet === 'training' ? 'training' : 'normal';
    if (S.mode === 'normal'){ S.players = S.players.filter(p => !isVP(p)); S.vp = []; }
    modeOpen = false; save(); renderSetup(); return;
  }
  modeOpen = !modeOpen; renderModeSwitch();
};
document.addEventListener('click', e => { if (modeOpen && !e.target.closest('#modeSw')){ modeOpen = false; renderModeSwitch(); } });
function renderVpSetup(){
  renderModeSwitch();
  if (S.mode !== 'training'){ $('vpChips').innerHTML = ''; $('vpChips').style.display = 'none'; $('vpPress').style.display = 'none'; $('vpPress').innerHTML = ''; return; }
  $('vpChips').style.display = '';
  const inG = new Set(S.players.map(p => p.toLowerCase()));
  const free = VIRTUAL_PLAYERS.filter(v => !inG.has(v.name.toLowerCase()));
  $('vpChips').innerHTML = free.length ? `<span class="small">Wirtualni gracze:</span> ${free.map(v => `<button class="chip vpchip" data-vpadd="${esc(v.id)}" title="${esc(v.desc)}">${ICO_VP}<span>${esc(v.name)}</span><span class="vpl">${esc(v.level)}</span></button>`).join('')}` : '';
  const any = S.players.some(isVP), k = VP_PRESS[S.vpPress] ? S.vpPress : 'normal';
  $('vpPress').style.display = '';
  $('vpPress').innerHTML = !any ? '<p class="small vpnote">Tryb treningowy: dodaj wirtualnego gracza z listy powyżej. Legi w tym trybie nie zapisują się w statystykach ani w rankingu.</p>' : `<label class="lbl">Presja w meczu z wirtualnym graczem</label>
    <div class="tseg" style="--n:3">${Object.entries(VP_PRESS).map(([key, o]) => `<button class="btn ${k === key ? 'sel' : ''}" data-vppress="${key}">${o.l}</button>`).join('')}</div>
    <div class="tseg-hint">${VP_PRESS[k].d}</div>
    <div class="vpinfo">${S.players.filter(isVP).map(n => { const v = vpOf(n); return `<div class="vpcard">${ICO_VP}<div><b>${esc(v.name)}</b> <span class="small">· ${esc(v.level)} · styl ${esc(v.style)} · odporność na presję ${Math.round(v.nerves * 100)}%</span><div class="small">${esc(v.desc)}</div></div></div>`; }).join('')}</div>
    <p class="small vpnote">Tryb treningowy – legi nie zapisują się w statystykach ani w rankingu.</p>`;
}
$('vpChips').onclick = e => {
  const b = e.target.closest('[data-vpadd]'); if (!b) return;
  const v = VIRTUAL_PLAYERS.find(x => x.id === b.dataset.vpadd); if (!v) return;
  if (!isVP(v.name)) vpList().push(v.name);
  addPlayer(v.name);
};
$('vpPress').onclick = e => { const b = e.target.closest('[data-vppress]'); if (!b) return; S.vpPress = b.dataset.vppress; save(); renderSetup(); };

/* ---------- tarcza: przeliczenie mm prawdziwej tarczy na rysunek aplikacji ---------- */
function vpToSvg(x, y){
  const r = Math.hypot(x, y), t = Math.atan2(y, x), half = (R.dIn - R.tOut) / 2;
  let rs;
  if (r <= VB.eye) rs = r / VB.eye * R.eye * 0.9;
  else if (r <= VB.bull) rs = R.eye + (r - VB.eye) / (VB.bull - VB.eye) * (R.bull - R.eye);
  else if (r <= VB.tIn) rs = R.tOut + 3 + (r - VB.bull) / (VB.tIn - VB.bull) * (half - 6);
  else if (r <= VB.tOut) rs = R.tIn + 2 + (r - VB.tIn) / (VB.tOut - VB.tIn) * (R.tOut - R.tIn - 4);
  else if (r <= VB.dIn) rs = R.tOut + half + (r - VB.tOut) / (VB.dIn - VB.tOut) * (half - 3);
  else if (r <= VB.dOut) rs = R.dIn + 1 + (r - VB.dIn) / (VB.dOut - VB.dIn) * (R.dOut - R.dIn - 2);
  else rs = Math.min(R.board - 5, R.dOut + 4 + (r - VB.dOut) * 1.4);
  return [rs * Math.cos(t), rs * Math.sin(t)];
}
function vpShape(h){
  const ring = (ro, ri) => `<path d="M${ro},0A${ro},${ro} 0 1 1 ${-ro},0A${ro},${ro} 0 1 1 ${ro},0ZM${ri},0A${ri},${ri} 0 1 0 ${-ri},0A${ri},${ri} 0 1 0 ${ri},0Z" fill-rule="evenodd"/>`;
  if (h.n === 25) return h.m === 2 ? `<circle r="${R.eye}"/>` : ring(R.bull, R.eye);
  if (h.n === 0) return ring(R.board, R.dOut);
  const mid = vpAngle(h.n), [r1, r2] = h.m === 3 ? [R.tIn, R.tOut] : h.m === 2 ? [R.dIn, R.dOut] : [R.tOut, R.dIn];
  return `<path d="${arc(r1, r2, mid - 9, mid + 9)}"/>`;
}
function vpDrawAim(aim, sig){
  const g = $('vpg'); if (!g) return;
  if (!aim){ g.innerHTML = ''; return; }
  const [x, y] = vpToSvg(...vpAimPoint(aim)), rr = Math.max(10, Math.min(120, sig * (R.dOut / VB.dOut)));
  g.innerHTML = `<g class="vpaim" transform="translate(${x.toFixed(1)},${y.toFixed(1)})"><circle r="${rr.toFixed(1)}" class="vpaim-c"/><circle r="5" class="vpaim-d"/><path d="M-14,0H-7M7,0H14M0,-14V-7M0,7V14" class="vpaim-x"/></g>`;
}
function vpDrawHit(px, py){
  const g = $('vph'); if (!g) return;
  g.innerHTML = `<g class="vphit" transform="translate(${px.toFixed(1)},${py.toFixed(1)})"><circle r="16" class="vphit-r"/><circle r="7" class="vphit-d"/></g>`;
}

/* ---------- pasek stanu ---------- */
function vpPressNow(aim){
  let p = (VP_PRESS[S.vpPress] || VP_PRESS.normal).v;
  if (aim && aim.fin) p += 0.22;
  const others = S.players.map((_, i) => i).filter(i => i !== S.player && !isFinished(i));
  const oppMin = others.length ? Math.min(...others.map(remaining)) : 999;
  if (oppMin <= 40) p += 0.25; else if (oppMin <= 100) p += 0.15; else if (oppMin <= 170) p += 0.05;
  return Math.min(1, p);
}
function vpBar(prof, phase, aim, press){
  const el = $('vpBar'); if (!el) return;
  if (!prof){ el.style.display = 'none'; el.innerHTML = ''; return; }
  const lvl = press < 0.15 ? 'niska' : press < 0.38 ? 'średnia' : 'wysoka';
  const bars = [0.01, 0.15, 0.38].map(t => `<i class="${press >= t ? 'on' : ''}"></i>`).join('');
  const what = phase === 'pause' ? 'Pauza' : phase === 'aim' ? `Celuję <b>${vpKey(aim)}</b>` : `Rzuca <b>${vpKey(aim)}</b>`;
  const plan = aim && aim.plan && aim.plan.length > 1 ? `<div class="vp-plan">zejście: ${aim.plan.join(' · ')}</div>` : aim && aim.fin ? '<div class="vp-plan">rzut na wygraną</div>' : '';
  el.style.display = '';
  el.innerHTML = `<div class="vp-ico">${ICO_VP}</div>
    <div class="vp-txt"><div class="vp-l">Wirtualny gracz · ${esc(prof.name)}</div><div class="vp-s">${what} <span class="vp-anim ${phase}">${phase === 'aim' ? ICO_VSPIN : phase === 'throw' ? ICO_VDART : ''}</span></div>${plan}</div>
    <div class="vp-side"><div class="vp-press" title="Presja"><span>presja ${lvl}</span><span class="vp-pbars">${bars}</span></div><button class="btn sm" data-vppause>${S.vpPaused ? '▶ Wznów' : '❚❚ Pauza'}</button></div>`;
}

/* ---------- automatyczna tura ---------- */
let vpTimer = null, vpRun = 0;
const vpStateKey = () => [S.phase, S.player, S.turns ? S.turns.length : 0, S.cur ? S.cur.length : 0, S.finished ? S.finished.length : 0, !!S.pending, view].join('|');
function vpCancel(){ if (vpTimer){ clearTimeout(vpTimer); vpTimer = null; } vpRun++; vpDrawAim(null); }
/* w turze wirtualnego gracza zawsze pokazujemy tarczę (żeby było widać, gdzie celuje), potem wracamy do wybranej zakładki */
function vpBoardView(on){
  const inp = $('inputCard'); if (!inp) return;
  inp.classList.toggle('vpturn', !!on);
  $('tabBoard').style.display = on || tab === 'board' ? '' : 'none';
  $('tabKeys').style.display = !on && tab === 'keys' ? '' : 'none';
}
function vpTick(){
  if (vpTimer) return;
  const prof = view === 'main' && canThrow() && vpTurnNow() ? vpOf(S.players[S.player]) : null;
  vpBoardView(!!prof);
  if (!prof){ vpBar(null); vpDrawAim(null); return; }
  const rem = remaining(S.player), dl = 3 - S.cur.length;
  const aim = vpPlan(prof, rem, dl, S.out), press = vpPressNow(aim);
  if (S.vpPaused){ vpBar(prof, 'pause', aim, press); vpDrawAim(null); return; }
  const run = ++vpRun, key = vpStateKey();
  vpBar(prof, 'aim', aim, press);
  vpDrawAim(aim, vpSigma(prof, press));
  vpTimer = setTimeout(() => {
    if (run !== vpRun || vpStateKey() !== key || S.vpPaused){ vpTimer = null; vpTick(); return; }
    const t = vpThrow(prof, aim, press);
    const [px, py] = vpToSvg(t.x, t.y);
    vpBar(prof, 'throw', aim, press);
    vpTimer = setTimeout(() => {
      vpTimer = null;
      if (run !== vpRun || vpStateKey() !== key){ vpTick(); return; }
      vpDrawHit(px, py);
      flash({ shape:vpShape(t.hit) });
      marks.push([px, py]);
      const h = t.hit;
      addDart(vpScore(h), h.m, h.n === 0 ? '0' : vpKey(h));
      setTimeout(() => { const g = $('vph'); if (g) g.innerHTML = ''; }, 900);
    }, 750);
  }, Math.round(((S.cur.length ? 1500 : 2300) + Math.random() * 600) * (prof.tempo || 1)));
}
function vpUndo(){
  if (vpTurnNow()){
    vpCancel();
    let guard = 0;
    do { undo(); } while (vpTurnNow() && (S.turns.length || S.cur.length) && ++guard < 12);
    return;
  }
  undo();
}
$('vpBar').addEventListener('click', e => {
  if (!e.target.closest('[data-vppause]')) return;
  S.vpPaused = !S.vpPaused; save();
  vpCancel(); render();
});

/* ---------- podpowiedzi przy wpisywaniu imienia gracza (własna lista – natywna nie działa w każdej przeglądarce) ---------- */
let psIdx = -1;
function psList(){
  const q = $('pname').value.trim().toLowerCase();
  const inGame = new Set(S.players.map(p => p.toLowerCase()));
  const st = a => (q && a.key.startsWith(q) ? 0 : 1);
  return allPlayers().filter(a => !inGame.has(a.key) && (!q || a.key.includes(q)))
    .sort((x, y) => st(x) - st(y) || y.legs - x.legs || x.name.localeCompare(y.name, 'pl')).slice(0, 8);
}
function psRender(open){
  const box = $('pSugg'), list = open ? psList() : [];
  if (!list.length){ box.innerHTML = ''; box.classList.remove('show'); psIdx = -1; return; }
  if (psIdx >= list.length) psIdx = list.length - 1;
  box.innerHTML = list.map((a, i) => `<button type="button" class="ps-i ${i === psIdx ? 'on' : ''}" data-ps="${esc(a.name)}"><span class="ps-n">${esc(a.name)}</span><span class="small">${a.legs} ${plural(a.legs, 'leg', 'legi', 'legów')} · ${eloInt(a.elo)} pkt</span></button>`).join('');
  box.classList.add('show');
}
function psPick(name){ $('pname').value = ''; psIdx = -1; psRender(false); addPlayer(name); }
$('pname').addEventListener('input', () => { psIdx = -1; psRender(true); });
$('pname').addEventListener('focus', () => psRender(true));
$('pname').addEventListener('keydown', e => {
  const items = $('pSugg').querySelectorAll('.ps-i'), n = items.length;
  if (e.key === 'Escape'){ psRender(false); return; }
  if (!n) return;
  if (e.key === 'ArrowDown'){ e.preventDefault(); psIdx = (psIdx + 1) % n; psRender(true); }
  else if (e.key === 'ArrowUp'){ e.preventDefault(); psIdx = (psIdx - 1 + n) % n; psRender(true); }
  else if (e.key === 'Enter' && psIdx >= 0){ e.preventDefault(); psPick(items[psIdx].dataset.ps); }
});
$('pSugg').addEventListener('pointerdown', e => e.preventDefault());   // nie zabieraj fokusu z pola
$('pSugg').addEventListener('click', e => { const b = e.target.closest('[data-ps]'); if (!b) return; e.preventDefault(); e.stopPropagation(); psPick(b.dataset.ps); });
document.addEventListener('pointerdown', e => { if (!e.target.closest('#pname,#pSugg')) psRender(false); });

/* ================= TRYB TRENINGOWY: zakładki MECZ / WORLD TOUR / TRENING SOLO ================= */
const TR_TABS = [['spar','Mecz'],['tour','World Tour'],['solo','Trening solo']];
const ICO_LOCK = '<svg class="ico lock" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><rect x="4" y="10" width="16" height="11" rx="3" fill="currentColor"/></svg>';
const drills = () => (Array.isArray(ST.drills) ? ST.drills : (ST.drills = []));
const DR_CAP = 9;                      // maks. lotek na jeden cel (3 tury)
const DR_TIERS = {
  S:{ l:'Pojedyncze', s:'x1', d:'Pola pojedyncze 1–20 i 25.' },
  T:{ l:'Potrójne', s:'x3', d:'Potrójne T1–T20.' },
  D:{ l:'Podwójne', s:'x2', d:'Podwójne D1–D20 i Bull.' }
};
/* próg odblokowania kolejnego poziomu – jedna sesja (min. 10 celów) spełniająca warunek */
const DR_UNLOCK = {
  T:{ from:'S', avg:2.0, hit:0.9, txt:'Odblokujesz po sesji na polach pojedynczych: trafione min. 90% celów, średnio za ≤ 2,0 razem.' },
  D:{ from:'T', avg:5.0, hit:0.7, txt:'Odblokujesz po sesji na potrójnych: trafione min. 70% celów, średnio za ≤ 5,0 razem.' }
};
const drNum = k => +k.slice(1);
const drLabel = k => { const n = drNum(k), t = k[0]; if (n === 25) return t === 'D' ? 'BULL' : '25'; return t === 'S' ? String(n) : t + n; };
const drLong = k => { const n = drNum(k), t = k[0]; if (n === 25) return t === 'D' ? 'środek tarczy (50)' : 'zielony pierścień wokół środka'; return (t === 'S' ? 'pojedyncze ' : t === 'T' ? 'potrójne ' : 'podwójne ') + n; };
const drFmt = (v, d) => (v == null || !isFinite(v)) ? '–' : v.toFixed(d === undefined ? 1 : d).replace('.', ',');
function drPool(tier){ const a = []; for (let n = 1; n <= 20; n++) a.push(tier + n); if (tier !== 'T') a.push(tier + 25); return a; }
function drShuffle(a){ a = a.slice(); for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function drTargets(tier, n){ const out = []; while (out.length < n) out.push(...drShuffle(drPool(tier))); return out.slice(0, n); }
/* sesja: d[i] = za którym razem trafiony cel (1–9), 0 = nietrafiony w 9 lotkach */
function drSum(s){
  const hit = s.d.filter(x => x > 0), n = s.d.length;
  return { n, hits:hit.length, rate:n ? hit.length / n : 0, avg:hit.length ? hit.reduce((a, b) => a + b, 0) / hit.length : null,
    first:n ? s.d.filter(x => x === 1).length / n : 0, darts:s.d.reduce((a, x) => a + (x || DR_CAP), 0) };
}
const drOf = (p, tier) => drills().filter(s => s.p.toLowerCase() === String(p).toLowerCase() && s.k === 'prec' && (!tier || s.tier === tier)).sort((a, b) => a.date < b.date ? -1 : 1);
function drOpen(p, tier){
  const u = DR_UNLOCK[tier]; if (!u) return true;
  return drOf(p, u.from).some(s => { const m = drSum(s); return m.n >= 10 && m.rate >= u.hit && m.avg != null && m.avg <= u.avg; });
}

/* ---------- tarcza w prawdziwych wymiarach (mm, wg norm WDF/PDC) z podświetlonym celem ---------- */
const RB = { board:225.5, num:196, dOut:170, dIn:162, tOut:107, tIn:99, bull:15.9, eye:6.35 };
function drBoard(key){
  const n = drNum(key), t = key[0], Rr = RB;
  const ring = (ro, ri) => `M${ro},0A${ro},${ro} 0 1 1 ${-ro},0A${ro},${ro} 0 1 1 ${ro},0ZM${ri},0A${ri},${ri} 0 1 0 ${-ri},0A${ri},${ri} 0 1 0 ${ri},0Z`;
  let h = `<circle r="${Rr.board}" fill="#1f1f1f" stroke="${COL.white}" stroke-width="1.5"/><circle r="${Rr.dOut}" fill="${COL.black}"/><g stroke="#cfc6b0" stroke-width=".9" stroke-linejoin="round">`;
  ORDER.forEach((m, i) => {
    const mid = -90 + i * 18, a1 = mid - 9, a2 = mid + 9, dark = i % 2 === 0;
    const base = dark ? COL.black : COL.white, rc = dark ? COL.red : COL.green;
    h += `<path d="${arc(Rr.bull, Rr.tIn, a1, a2)}" fill="${base}"/><path d="${arc(Rr.tIn, Rr.tOut, a1, a2)}" fill="${rc}"/><path d="${arc(Rr.tOut, Rr.dIn, a1, a2)}" fill="${base}"/><path d="${arc(Rr.dIn, Rr.dOut, a1, a2)}" fill="${rc}"/>`;
  });
  h += `<path d="${ring(Rr.bull, Rr.eye)}" fill="${COL.bull}" fill-rule="evenodd"/><circle r="${Rr.eye}" fill="${COL.eye}"/></g>`;
  h += `<g fill="${COL.white}" font-family="'Space Grotesk', ui-sans-serif, system-ui, sans-serif" font-size="27" font-weight="500" text-anchor="middle" dominant-baseline="central">`;
  ORDER.forEach((m, i) => { const [x, y] = polar(Rr.num, -90 + i * 18); h += `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" ${m === n ? 'font-weight="700" font-size="34"' : 'opacity=".45"'}>${m}</text>`; });
  h += `</g><circle r="${Rr.dOut + 1}" fill="#1f1f1f" opacity=".6"/>`;
  let shape, fill;
  if (n === 25){
    shape = t === 'D' ? `<circle r="${Rr.eye}"/>` : `<path d="${ring(Rr.bull, Rr.eye)}" fill-rule="evenodd"/>`;
    fill = t === 'D' ? COL.eye : COL.bull;
  } else {
    const i = ORDER.indexOf(n), mid = -90 + i * 18, dark = i % 2 === 0;
    if (t === 'S'){ shape = `<path d="${arc(Rr.tOut, Rr.dIn, mid - 9, mid + 9)} ${arc(Rr.bull, Rr.tIn, mid - 9, mid + 9)}"/>`; fill = dark ? COL.black : COL.white; }
    else { const [r1, r2] = t === 'T' ? [Rr.tIn, Rr.tOut] : [Rr.dIn, Rr.dOut]; shape = `<path d="${arc(r1, r2, mid - 9, mid + 9)}"/>`; fill = dark ? COL.red : COL.green; }
  }
  h += `<g fill="none" stroke="${COL.white}" stroke-width="9" stroke-linejoin="round" class="dr-glow">${shape}</g><g fill="${fill}" stroke="${COL.white}" stroke-width="2.6" stroke-linejoin="round">${shape}</g>`;
  return `<svg class="dr-board" viewBox="-228 -228 456 456" aria-label="Cel: ${esc(drLong(key))}">${h}</svg>`;
}

/* ---------- wykres postępów: średnio za którym razem (niżej = lepiej) ---------- */
function drChart(list){
  const pts = list.slice(-12).map(s => drSum(s)).filter(m => m.avg != null);
  if (pts.length < 2) return '';
  const W = 320, H = 96, pad = 4, max = Math.max(3, Math.ceil(Math.max(...pts.map(m => m.avg)))), bw = Math.min(30, (W - pad * 2) / 12);
  const bars = pts.map((m, i) => {
    const h = Math.max(3, (m.avg / max) * (H - 18)), x = pad + i * bw + 2, last = i === pts.length - 1;
    return `<rect x="${x.toFixed(1)}" y="${(H - h).toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${last ? 'var(--red)' : 'rgba(239,230,207,.45)'}"><title>${drFmt(m.avg)} · trafione ${m.hits}/${m.n}</title></rect>`;
  }).join('');
  return `<div class="dr-chart"><div class="small">Średnio za którym razem – ostatnie sesje (niżej = lepiej)</div><svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px;height:auto">${bars}</svg></div>`;
}
function drFields(list){
  if (!list.length) return '';
  const agg = {};
  list.forEach(s => s.t.forEach((k, i) => { const a = agg[k] || (agg[k] = { n:0, sum:0 }); a.n++; a.sum += s.d[i] || DR_CAP + 1; }));
  const arr = Object.entries(agg).map(([k, a]) => ({ k, v:a.sum / a.n, n:a.n }));
  if (arr.length < 6) return '';
  arr.sort((a, b) => a.v - b.v);
  const chip = (x, cls) => `<span class="dr-f ${cls}"><b>${esc(drLabel(x.k))}</b> ${drFmt(x.v)}</span>`;
  return `<div class="dr-fields"><div><div class="small">Najlepsze pola</div>${arr.slice(0, 3).map(x => chip(x, 'g')).join('')}</div><div><div class="small">Do poprawy</div>${arr.slice(-3).reverse().map(x => chip(x, 'r')).join('')}</div></div>`;
}

/* ---------- render ---------- */
let drName = '';
function renderTrain(){
  const tr = S.mode === 'training';
  if (!TR_TABS.some(t => t[0] === S.tmode)) S.tmode = 'spar';
  const nav = $('trainNav'), pane = $('trainPane');
  nav.style.display = tr ? '' : 'none';
  const other = tr && (S.tmode !== 'spar' || S.drill);
  $('setup').classList.toggle('tpane', !!other);
  pane.style.display = other ? '' : 'none';
  if (!tr){ nav.innerHTML = ''; pane.innerHTML = ''; return; }
  nav.innerHTML = S.drill ? '' : `<div class="tseg trnav" style="--n:3">${TR_TABS.map(([k, l]) => `<button class="btn ${S.tmode === k ? 'sel' : ''}" data-tmode="${k}">${l}</button>`).join('')}</div>`;
  if (!other){ pane.innerHTML = ''; return; }
  $('setupTitle').innerHTML = `${S.drill ? 'Trening solo' : S.tmode === 'tour' ? 'World Tour' : 'Trening solo'} <span class="modetag">${ICO_VP}Tryb treningowy</span>`;
  pane.innerHTML = S.drill ? (S.drill.done ? drDoneHtml() : drRunHtml()) : S.tmode === 'tour' ? tourWtHtml() : drSetupHtml();
  if (S.drill && !S.drill.done){ const f = $('drFocus'); if (f) f.focus({ preventScroll:true }); }
}
function tourWtHtml(){
  const steps = ['Debiutant', 'Pub', 'Liga regionalna', 'Challenge Tour', 'Pro Tour', 'Top 16', 'Mistrz świata'];
  return `<div class="wt">
    <div class="wt-head">${ICO_VP}<div><div class="wt-t">World Tour</div><div class="small">Kariera z wirtualnymi rywalami wzorowanymi na zawodowcach. Pokonaj rywala, żeby odblokować następnego.</div></div></div>
    <ol class="wt-ladder">${steps.map((s, i) => `<li class="${i ? 'lock' : 'next'}"><span class="wt-n">${i + 1}</span><span class="wt-s">${s}</span><span class="wt-st">${i ? ICO_LOCK : 'wkrótce'}</span></li>`).reverse().join('')}</ol>
    <p class="small" style="margin:10px 0 0">Sekcja w przygotowaniu – rywale i pełny interfejs dojdą w kolejnej wersji.</p></div>`;
}
function drSetupHtml(){
  const ever = allPlayers().filter(a => !isVP(a.name)).sort((x, y) => y.legs - x.legs || x.name.localeCompare(y.name, 'pl'));
  const ppl = ever.slice(0, 8).map(a => a.name);
  const p = S.drillP && ever.some(a => a.key === S.drillP.toLowerCase()) ? ever.find(a => a.key === S.drillP.toLowerCase()).name : (S.drillP || '');
  if (p && !ppl.some(x => x.toLowerCase() === p.toLowerCase())) ppl.unshift(p);
  const tier = DR_TIERS[S.drillT] && (!p || drOpen(p, S.drillT)) ? S.drillT : 'S', len = S.drillN === 20 ? 20 : 10;
  let prog = '';
  if (p){
    const list = drOf(p, tier), last = list.length ? drSum(list[list.length - 1]) : null;
    const best = list.map(drSum).filter(m => m.avg != null && m.n >= 10).sort((a, b) => a.avg - b.avg || b.rate - a.rate)[0];
    prog = list.length ? `<label class="lbl">Postępy · ${DR_TIERS[tier].l}</label>
      <div class="dr-kpis"><div><b>${list.length}</b><span>sesji</span></div><div><b>${last ? drFmt(last.avg) : '–'}</b><span>ostatnio, średnio za którym razem</span></div><div><b>${best ? drFmt(best.avg) : '–'}</b><span>najlepsza sesja</span></div><div><b>${last ? Math.round(last.rate * 100) + '%' : '–'}</b><span>trafione cele (ostatnio)</span></div></div>
      ${drChart(list)}${drFields(list)}` : `<p class="small" style="margin-top:12px">${esc(p)} nie ma jeszcze sesji na tym poziomie.</p>`;
  }
  return `<div class="dr-setup">
    <label class="lbl" style="margin-top:4px">Trening</label>
    <div class="tseg" style="--n:3"><button class="btn sel">Precyzja</button><button class="btn" disabled title="Wkrótce">Wkrótce</button><button class="btn" disabled title="Wkrótce">Wkrótce</button></div>
    <div class="tseg-hint">Aplikacja wskazuje pole, a Ty rzucasz, aż trafisz (maks. ${DR_CAP} lotek na cel). Liczy się, za którym razem trafiasz.</div>
    <label class="lbl">Kto trenuje</label>
    <div class="chips" style="margin-top:0">${ppl.map(n => `<button class="chip ${p && n.toLowerCase() === p.toLowerCase() ? 'on' : ''}" data-drp="${esc(n)}">${esc(n)}</button>`).join('')}</div>
    <form class="row" id="drForm" style="margin-top:8px"><input type="text" id="drName" placeholder="Inny gracz – wpisz imię" maxlength="20" autocomplete="off" value="${esc(drName)}"><button class="btn" type="submit">Wybierz</button></form>
    <label class="lbl">Poziom</label>
    <div class="tseg" style="--n:3">${Object.entries(DR_TIERS).map(([k, o]) => { const open = !p || drOpen(p, k); return `<button class="btn ${tier === k ? 'sel' : ''} ${open ? '' : 'locked'}" data-drt="${k}" ${open ? '' : 'aria-disabled="true"'}><span>${o.l}</span><span class="dr-x">${open ? o.s : ICO_LOCK + o.s}</span></button>`; }).join('')}</div>
    <div class="tseg-hint">${DR_TIERS[tier].d}${(() => { const nx = tier === 'S' ? 'T' : tier === 'T' ? 'D' : null; return p && nx && !drOpen(p, nx) ? ' ' + DR_UNLOCK[nx].txt : ''; })()}</div>
    <label class="lbl">Liczba celów</label>
    <div class="tseg" style="--n:2"><button class="btn ${len === 10 ? 'sel' : ''}" data-drn="10">10</button><button class="btn ${len === 20 ? 'sel' : ''}" data-drn="20">20</button></div>
    ${prog}
    <div style="margin-top:18px"><button class="btn primary" data-drgo ${p ? '' : 'disabled'} style="width:100%;padding:14px">${p ? 'Start' : 'Wybierz gracza'}</button></div>
    <p class="small vpnote">Wyniki treningu zapisują się tylko w postępach gracza – nie wpływają na statystyki meczowe ani na ranking.</p></div>`;
}
function drRunHtml(){
  const D = S.drill, k = D.t[D.i], m = drSum({ d:D.d });
  const slots = Array.from({ length:DR_CAP }, (_, i) => `<i class="${i < D.cur ? 'x' : ''} ${i % 3 === 2 ? 'sep' : ''}"></i>`).join('');
  return `<div class="dr-run" id="drFocus" tabindex="-1">
    <div class="dr-top"><div><div class="small">${esc(D.p)} · ${DR_TIERS[D.tier].l}</div><div class="dr-prog">Cel <b>${D.i + 1}</b> / ${D.t.length}</div></div><button class="btn" data-drstop>Przerwij</button></div>
    <div class="dr-bar"><i style="width:${(D.i / D.t.length * 100).toFixed(1)}%"></i></div>
    <div class="dr-main">${drBoard(k)}<div class="dr-tgt"><div class="small">Trafiaj</div><div class="dr-big">${esc(drLabel(k))}</div><div class="small">${esc(drLong(k))}</div>
      <div class="dr-slots" title="Rzucone lotki w ten cel">${slots}</div><div class="small">${D.cur ? `${D.cur} ${plural(D.cur, 'pudło', 'pudła', 'pudeł')} · zostało ${DR_CAP - D.cur}` : 'pierwsza lotka'}</div></div></div>
    <div class="dr-act"><button class="btn dr-miss" data-drmiss>Pudło</button><button class="btn dr-hit" data-drhit>Trafione</button></div>
    <div class="dr-foot"><button class="btn" data-drundo ${D.i || D.cur ? '' : 'disabled'}>↶ Cofnij</button><span class="small">${m.n ? `trafione ${m.hits}/${m.n} · średnio za ${drFmt(m.avg)} razem` : 'Rzucaj i zaznaczaj każdą lotkę'}</span></div>
    <p class="small" style="margin:8px 0 0">Klawiatura: <b>spacja</b>/<b>T</b> trafione, <b>P</b>/<b>0</b> pudło, <b>Backspace</b> cofnij.</p></div>`;
}
function drDoneHtml(){
  const D = S.drill, m = drSum(D), prev = drOf(D.p, D.tier).filter(s => s.id !== D.id), pm = prev.length ? drSum(prev[prev.length - 1]) : null;
  const diff = pm && pm.avg != null && m.avg != null ? m.avg - pm.avg : null;
  const nextT = D.tier === 'S' ? 'T' : D.tier === 'T' ? 'D' : null;
  const unlocked = nextT && !D.wasOpen && drOpen(D.p, nextT);
  return `<div class="dr-done">
    <div class="dr-top"><div><div class="small">${esc(D.p)} · ${DR_TIERS[D.tier].l} · ${D.t.length} celów</div><div class="dr-prog">Sesja zakończona</div></div></div>
    <div class="dr-kpis"><div><b>${drFmt(m.avg)}</b><span>średnio za którym razem</span></div><div><b>${m.hits}/${m.n}</b><span>trafione cele</span></div><div><b>${Math.round(m.first * 100)}%</b><span>za pierwszym razem</span></div><div><b>${m.darts}</b><span>lotek łącznie</span></div></div>
    ${diff != null ? `<p class="dr-cmp ${diff <= 0 ? 'up' : 'down'}">${diff <= 0 ? 'Lepiej' : 'Słabiej'} niż ostatnio o ${drFmt(Math.abs(diff), 2)} lotki (poprzednio ${drFmt(pm.avg)}).</p>` : ''}
    ${unlocked ? `<p class="dr-cmp up">Odblokowano poziom: ${DR_TIERS[nextT].l} (${DR_TIERS[nextT].s})!</p>` : ''}
    <div class="dr-list">${D.t.map((k, i) => `<span class="dr-f ${D.d[i] === 1 ? 'g' : D.d[i] ? '' : 'r'}"><b>${esc(drLabel(k))}</b> ${D.d[i] || '✕'}</span>`).join('')}</div>
    <div class="dr-act" style="margin-top:16px"><button class="btn" data-drback>Wróć</button><button class="btn primary" data-dragain>Jeszcze raz</button></div></div>`;
}

/* ---------- akcje ---------- */
function drStart(){
  const p = S.drillP; if (!p) return;
  const tier = DR_TIERS[S.drillT] && drOpen(p, S.drillT) ? S.drillT : 'S', n = S.drillN === 20 ? 20 : 10;
  const nextT = tier === 'S' ? 'T' : tier === 'T' ? 'D' : null;
  S.drill = { id:'d' + Date.now().toString(36), p, tier, t:drTargets(tier, n), d:[], i:0, cur:0, hist:[], started:new Date().toISOString(), wasOpen:nextT ? drOpen(p, nextT) : true };
  save(); renderTrain();
}
function drMark(hit){
  const D = S.drill; if (!D || D.done) return;
  D.hist.push([D.i, D.cur]);
  if (hit){ D.d[D.i] = D.cur + 1; D.i++; D.cur = 0; }
  else { D.cur++; if (D.cur >= DR_CAP){ D.d[D.i] = 0; D.i++; D.cur = 0; } }
  if (D.i >= D.t.length){
    D.done = true;
    drills().push({ id:D.id, k:'prec', p:D.p, tier:D.tier, date:new Date().toISOString(), t:D.t.slice(), d:D.d.slice() });
    save(); renderTrain(); saveStats(); return;
  }
  save(); renderTrain();
  const el = document.querySelector('.dr-run'); if (el && hit){ el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
}
function drUndo(){
  const D = S.drill; if (!D || D.done || !D.hist.length) return;
  const [i, c] = D.hist.pop(); D.i = i; D.cur = c; D.d.length = i; save(); renderTrain();
}
$('trainNav').onclick = e => { const b = e.target.closest('[data-tmode]'); if (!b) return; S.tmode = b.dataset.tmode; save(); renderSetup(); };
$('trainPane').onclick = e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const d = b.dataset;
  if (d.drp !== undefined){ S.drillP = d.drp; drName = ''; save(); renderTrain(); }
  else if (d.drt){ if (b.classList.contains('locked')) return; S.drillT = d.drt; save(); renderTrain(); }
  else if (d.drn){ S.drillN = +d.drn; save(); renderTrain(); }
  else if (d.drgo !== undefined) drStart();
  else if (d.drhit !== undefined) drMark(true);
  else if (d.drmiss !== undefined) drMark(false);
  else if (d.drundo !== undefined) drUndo();
  else if (d.drstop !== undefined) confirmBox('Przerwać trening?', 'Niedokończona sesja nie zapisze się w postępach.', 'Przerwij', () => { S.drill = null; save(); renderSetup(); });
  else if (d.drback !== undefined){ S.drill = null; save(); renderSetup(); }
  else if (d.dragain !== undefined){ S.drill = null; drStart(); }
};
$('trainPane').addEventListener('submit', e => {
  if (e.target.id !== 'drForm') return; e.preventDefault();
  const v = ($('drName').value || '').trim().slice(0, 20); if (!v) return;
  if (vpDef(v)){ $('drName').value = ''; return; }
  const ex = allPlayers().find(a => a.key === v.toLowerCase());
  S.drillP = ex ? ex.name : v; drName = ''; save(); renderTrain();
});
$('trainPane').addEventListener('input', e => { if (e.target.id === 'drName') drName = e.target.value; });
document.addEventListener('keydown', e => {
  if (view !== 'main' || S.phase === 'game' || !S.drill || S.drill.done || S.mode !== 'training') return;
  if (e.target.closest && e.target.closest('input,textarea,.modal')) return;
  const k = e.key.toLowerCase();
  if (k === ' ' || k === 't' || k === 'enter'){ e.preventDefault(); drMark(true); }
  else if (k === 'p' || k === '0'){ e.preventDefault(); drMark(false); }
  else if (k === 'backspace'){ e.preventDefault(); drUndo(); }
});


/* ---------- telefon: przyciski górnego paska w rozwijanym menu ---------- */
{
  const NAV_IDS = ['btnNew', 'btnPlayers', 'btnRank', 'btnTour'];
  const mq = window.matchMedia('(orientation:portrait) and (max-width:520px), (orientation:landscape) and (max-height:520px) and (pointer:coarse)');
  const menuBtn = $('btnMenu'), drop = $('navDrop'), bar = document.querySelector('.topbar');
  const setOpen = on => { bar.classList.toggle('menu-open', on); menuBtn.setAttribute('aria-expanded', on ? 'true' : 'false'); };
  const place = () => {
    const phone = mq.matches;
    bar.classList.toggle('compact', phone);
    NAV_IDS.forEach(id => { const b = $(id); if (!b) return; if (phone){ if (b.parentNode !== drop) drop.appendChild(b); } else if (b.parentNode === drop) menuBtn.before(b); });
    if (!phone) setOpen(false);
  };
  menuBtn.addEventListener('click', e => { e.stopPropagation(); setOpen(!bar.classList.contains('menu-open')); });
  drop.addEventListener('click', e => { if (e.target.closest('button')) setOpen(false); });
  document.addEventListener('click', e => { if (bar.classList.contains('menu-open') && !e.target.closest('#navDrop')) setOpen(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setOpen(false); });
  (mq.addEventListener ? mq.addEventListener('change', place) : mq.addListener(place));
  place();
}

/* ---------- KOPIA: wczytanie z pliku (dopisuje brakujące legi, zawodników, turnieje i treningi) ---------- */
$('btnImport').onclick = () => requireAdmin(() => $('importFile').click(), 'Wczytanie kopii zmienia statystyki, więc jest chronione hasłem.');
$('importFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  let data;
  try{ data = JSON.parse(await f.text()); }catch(err){ confirmBox('Błędny plik', 'To nie jest kopia statystyk z tej aplikacji.', 'OK', null); return; }
  const st = data && data.stats ? data.stats : data;
  const legs = st && Array.isArray(st.legs) ? st.legs : null;
  if (!legs){ confirmBox('Błędny plik', 'Nie znaleziono legów w pliku.', 'OK', null); return; }
  confirmBox('Wczytać kopię?', `Plik zawiera ${legWord(legs.length)}. Te, których jeszcze nie ma, zostaną dopisane do obecnych (${legWord(ST.legs.length)}).`, 'Wczytaj', () => {
    const seen = new Set(ST.legs.map(L => L.d + '|' + L.players.map(p=>p.n).join(',')));
    legs.forEach(L => { const k = L.d + '|' + L.players.map(p=>p.n).join(','); if (!seen.has(k)){ ST.legs.push(L); seen.add(k); } });
    ST.legs.sort((x,y) => x.d < y.d ? -1 : 1);
    (Array.isArray(st.roster) ? st.roster : []).forEach(rr => { if (rr && rr.n && !allPlayers().some(p => p.key === rr.n.toLowerCase())) roster().push(rr); });
    (Array.isArray(st.tournaments) ? st.tournaments : []).forEach(t => { if (t && t.id && !tours().some(x => x.id === t.id)) tours().push(t); });
    (Array.isArray(st.drills) ? st.drills : []).forEach(d => { if (d && d.id && !drills().some(x => x.id === d.id)) drills().push(d); });
    saveStats(); render();
  });
};

/* ---------- TABLET: pełny ekran, ekran nie gaśnie, praca offline ---------- */
let wakeLock = null;
async function keepAwake(){
  try{ if ('wakeLock' in navigator && document.visibilityState === 'visible') wakeLock = await navigator.wakeLock.request('screen'); }catch(e){}
}
document.addEventListener('visibilitychange', keepAwake);
document.addEventListener('pointerdown', () => { if (!wakeLock || wakeLock.released) keepAwake(); });
$('btnFull').onclick = () => {
  const d = document;
  if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  else { const el = d.documentElement; const fn = el.requestFullscreen || el.webkitRequestFullscreen; if (fn) fn.call(el); }
};
if ('serviceWorker' in navigator && location.protocol !== 'file:'){
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  if (navigator.serviceWorker.controller){
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded){ reloaded = true; location.reload(); } });
  }
}

/* ---------- START: najpierw statystyki z bazy tabletu ---------- */
(async () => {
  const stored = await DB.get('stats');
  if (stored && Array.isArray(stored.legs)) ST = stored;
  stLoaded = true;
  try{ if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); }catch(e){}
  if (registerNames(S.players.filter(p => !isVP(p)))) saveStats();
  { const vv = lsGet('dart-view'); if (vv && vv.view && Date.now() - vv.t < 600000){ view = vv.view; profKey = vv.prof || null; } }
  buildBoard();
  render();
  if (S.phase==='game' && S.pending) showPending();
  keepAwake();
})();
})();
