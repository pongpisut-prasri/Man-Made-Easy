// เมนู "Lyfta Progress": HTML + CSS(โหลดจาก css/pages) + logic ของหน้านี้อยู่ในไฟล์นี้ที่เดียว ลงทะเบียนใน Pages (ดู js/core.js, js/shell.js)
// บันทึกการยกของเดิมในเบราว์เซอร์ (หน้ากรอกถูกเอาออกแล้ว ยังใช้วาดกราฟท่าที่ไม่มีใน Lyfta) ไม่เอาแถวตัวอย่างที่เคยใส่มาให้
const L_DEMO = new Set([
  'Bench Press,2026-10-06,50,8','Bench Press,2026-10-20,52.5,8','Bench Press,2026-11-03,55,6','Bench Press,2026-11-17,57.5,6','Bench Press,2026-12-01,60,5',
  'Squat,2026-10-08,70,8','Squat,2026-10-22,75,8','Squat,2026-11-05,80,6','Squat,2026-11-19,85,5',
]);
const lifts = (store.get('lifts') || []).filter(l => !L_DEMO.has(String(l)));

// แถบล่องหนรอบแต่ละจุด (กว้างถึงกึ่งกลางจุดข้างๆ) เอาเมาส์ชี้ง่ายกว่าชี้ตัวจุด
const hitCols = (xs, tips, h) => xs.map((x, i) => {
  const l = i ? (xs[i-1] + x) / 2 : x - 20, r = i < xs.length - 1 ? (x + xs[i+1]) / 2 : x + 20;
  return `<rect class="lhit" x="${l}" y="0" width="${r - l}" height="${h}" data-tip="${esc(tips[i])}"/>`;
}).join('');

// Lyfta ไม่ส่งกลุ่มกล้ามเนื้อมา จึงเดาจากชื่อท่า (ลำดับกฎสำคัญ: กฎที่เจาะจงต้องมาก่อน เช่น Leg Press ก่อน press ของอก)
// shortcut: ท่าที่เดาผิด/ชื่อไทยจะลง "อื่นๆ" หรือผิดกลุ่ม ถ้าต้องแม่นให้เก็บกลุ่มรายท่าให้ผู้ใช้แก้เอง
const L_RULES = [
  ['ท้อง', /crunch|plank|sit.?up|leg raise|knee raise|russian twist|\babs?\b|core|hollow|mountain climber|side bend|wood.?chop/],
  ['ขา/ก้น', /squat|lunge|\bleg\b|calf|hip |glute|hamstring|romanian|stiff|step.?up|abductor|adductor/],
  ['คาร์ดิโอ', /\brun|treadmill|cycling|\bbike|rowing machine|elliptical|\bwalk|jump rope|cardio|stair/],
  ['หลัง', /\blats?\b|straight.?arm/],
  ['แขน', /tricep|skull|push.?down|close.?grip bench|(overhead|lying).*extension|bicep|curl|forearm|wrist/],
  ['ไหล่', /shoulder|lateral raise|front raise|delt|overhead press|military|arnold|upright row|face pull|shrug|reverse fl/],
  ['หลัง', /\brow|pull.?up|chin.?up|pull.?down|pullover|deadlift|back extension|hyperextension|good morning/],
  ['อก', /bench|chest|\bfly|flye|push.?up|\bpec|\bdips?\b|press/],
];
const L_GROUPS = ['อก','หลัง','ไหล่','แขน','ขา/ก้น','ท้อง','คาร์ดิโอ','อื่นๆ'];
const muscleOf = n => (L_RULES.find(([, re]) => re.test(n.toLowerCase())) || ['อื่นๆ'])[0];
console.assert([['Leg Press','ขา/ก้น'],['Lat Pulldown','หลัง'],['Lateral Raise','ไหล่'],['Incline Bench Press','อก'],['Triceps Pushdown','แขน'],['Hanging Leg Raise','ท้อง']].every(([n, g]) => muscleOf(n) === g), 'muscleOf จัดกลุ่มผิด');

// ประวัติรายท่าที่หลังบ้านเก็บจากการซิงก์ (น้ำหนักเป็นกิโล หลังบ้านแปลงท่าที่บันทึกเป็นปอนด์ให้แล้ว)
let hist = [], hErr = '', hLoaded = false;
const hName = e => e.name || 'ท่า #' + e.exerciseId;
const hNum = v => v === undefined ? '–' : v.toLocaleString('th-TH', {maximumFractionDigits: 2});
const hDay = d => new Date(d).toLocaleDateString('th-TH', {day:'numeric', month:'short', year:'2-digit', timeZone:'UTC'});

async function loadHistory(){
  try { hist = (await api('/lyfta/history')).exercises; hErr = ''; }
  catch (err) { hErr = err.message; }
  hLoaded = true;
  renderPage();
}

// ประวัติการเล่นจากที่ซิงก์ไว้: [วันที่, [ชื่อท่า]] ล่าสุดก่อน
function playDays(){
  const by = new Map();
  hist.forEach(e => e.days.forEach(d => { if (!by.has(d.date)) by.set(d.date, new Set()); by.get(d.date).add(hName(e)); }));
  return [...by].map(([date, names]) => [date, [...names]]).sort((a, b) => b[0].localeCompare(a[0]));
}
const playDay = d => new Date(d).toLocaleDateString('th-TH', {weekday: 'short', day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC'});
function playAgo(d){
  const n = Math.round((Date.parse(new Intl.DateTimeFormat('en-CA').format(new Date())) - Date.parse(d)) / 864e5);
  return n <= 0 ? 'วันนี้' : n === 1 ? 'เมื่อวาน' : `${n} วันที่แล้ว`;
}

function renderPlayed(){
  const days = playDays(), keep = $('lDay').value;
  $('lLast').hidden = !days.length;
  if (!days.length) return;
  $('lLastDay').textContent = `${playDay(days[0][0])} (${playAgo(days[0][0])}) · ${days[0][1].length} ท่า`;
  $('lDay').innerHTML = days.map(([d, names]) => `<option value="${esc(d)}">${playDay(d)} · ${names.length} ท่า</option>`).join('');
  $('lDay').value = days.some(([d]) => d === keep) ? keep : days[0][0]; // ซิงก์ใหม่แล้วยังอยู่วันที่เลือกไว้
  renderDay();
}

// ท่าที่เล่นในวันที่เลือก (ท่า Lyfta ชื่อซ้ำกันรวมเป็นแถวเดียว)
function renderDay(){
  const date = $('lDay').value, by = new Map();
  hist.forEach(e => e.days.filter(d => d.date === date).forEach(d => {
    const x = by.get(hName(e)) || {sets: 0};
    x.sets += d.sets || 0;
    if (d.topWeight !== undefined) x.top = Math.max(x.top || 0, d.topWeight);
    by.set(hName(e), x);
  }));
  $('lDayList').innerHTML = [...by].map(([name, x]) => `<li><button type="button" data-pgshow="${esc(name)}" title="ดูกราฟ ${esc(name)}">${pgImg(name)}<span>${esc(name)}</span><small>${[x.sets && `${x.sets} เซ็ต`, x.top && `สูงสุด ${hNum(x.top)} กก.`].filter(Boolean).join(' · ')}</small></button></li>`).join('');
}

function renderPage(){
  renderPlayed();
  $('hMsg').textContent = hErr ? 'โหลดประวัติจาก Lyfta ไม่สำเร็จ: ' + hErr : hLoaded && !hist.length ? 'ยังไม่มีประวัติ กด "ซิงก์จาก Lyfta" เพื่อดึงข้อมูล' : '';
  progRender(); // การ์ดลิงก์ท่าตามรายชื่อที่รู้จัก จึงวาดใหม่ทุกครั้งที่ประวัติเปลี่ยน
}

// ท่าที่รู้จัก: จาก Lyfta มาก่อน ตามด้วยที่เคยบันทึกเอง
// shortcut: ท่า Lyfta ที่ชื่อซ้ำกันนับเป็นท่าเดียว ถ้าต้องแยกให้ใช้ exerciseId
const exNames = () => [...new Set([...hist.map(hName), ...lifts.map(l => l[0])])];

const H_LEGEND = '<b style="color:var(--accent)">●</b> น้ำหนักสูงสุด (เส้นทึบ) · <b style="color:var(--ink)">●</b> 1RM โดยประมาณ (เส้นประ)';
function histSvg(name, pts){
  const vals = pts.flatMap(d => [d.topWeight, d.estimated1RM]), lo = Math.min(...vals), hi = Math.max(...vals);
  const t0 = Date.parse(pts[0].date), t1 = Date.parse(pts.at(-1).date);
  const X = d => t1 > t0 ? 50 + (Date.parse(d.date) - t0) / (t1 - t0) * 500 : 300, Y = v => hi > lo ? 140 - (v - lo) / (hi - lo) * 120 : 80;
  const series = (k, color, dash) => `<polyline points="${pts.map(d => `${X(d)},${Y(d[k])}`).join(' ')}" fill="none" stroke="${color}" stroke-width="2.5" stroke-dasharray="${dash}"/>`
    + pts.map(d => `<circle cx="${X(d)}" cy="${Y(d[k])}" r="3.5" fill="${color}"/>`).join('');
  const text = (x, y, anchor, s) => `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="12" fill="var(--muted)">${s}</text>`;
  return `<svg viewBox="0 0 600 175" class="lchart" role="img" aria-label="กราฟพัฒนาการ ${esc(name)}">
        ${text(44, Y(hi) + 4, 'end', hNum(hi))}${hi > lo ? text(44, Y(lo) + 4, 'end', hNum(lo)) : ''}
        ${series('estimated1RM', 'var(--ink)', '6 5')}${series('topWeight', 'var(--accent)', 'none')}
        ${t1 > t0 ? text(50, 168, 'start', hDay(pts[0].date)) + text(550, 168, 'end', hDay(pts.at(-1).date)) : text(300, 168, 'middle', hDay(pts[0].date))}
        ${hitCols(pts.map(X), pts.map(d => `${hDay(d.date)}
น้ำหนักสูงสุด ${hNum(d.topWeight)} กก. × ${hNum(d.bestSetReps)}
1RM โดยประมาณ ${hNum(d.estimated1RM)} กก.`), 175)}
      </svg>`;
}

// โปรแกรมออกกำลังกาย: {name, day, items: [{name, sets | mins, group}]} (ของเดิมเป็นข้อความทั้งบรรทัด อ่านเป็นชื่อท่าที่ไม่มีจำนวนเซ็ต)
// เก็บที่บัญชี (หลังบ้าน) libOk = โหลดสำเร็จแล้ว ก่อนนั้นห้ามบันทึก ไม่งั้นรายการว่างจะไปทับของจริง
// shortcut: บันทึกทั้งชุด แก้พร้อมกันสองเครื่อง ครั้งหลังชนะ
let programs = [], lImg = {}, libOk = false, libErr = '';
const L_DAYS = ['จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์','อาทิตย์'];
let pgEdit = -1;
const pgNorm = x => typeof x === 'string' ? {name: x, sets: ''} : x;
const pgClean = p => ({name: p.name.slice(0, 100), day: p.day || '', items: p.items.map(pgNorm).map(x => ({...x, name: x.name.slice(0, 200)}))});
const savePrograms = async next => { await api('/lyfta/programs', 'PUT', {programs: next}); programs = next; };
// ย้ายของเดิมในเบราว์เซอร์ขึ้นบัญชีครั้งเดียว (ไม่ลบต้นฉบับ) ธง libMoved กันไม่ให้ไปเข้าบัญชีอื่นที่ล็อกอินเครื่องเดียวกันทีหลัง
async function moveLocal(){
  if (store.get('libMoved')) return;
  const extra = (store.get('programs') || []).map(pgClean).filter(p => p.name && !programs.some(x => x.name === p.name));
  const images = Object.entries(store.get('lyftaImages') || {}).filter(([name, url]) => !Object.hasOwn(lImg, name) && String(url).startsWith('https://'));
  if (extra.length) await savePrograms([...programs, ...extra]);
  if (images.length) { await api('/lyfta/exercises', 'PUT', {exercises: images.map(([name, image]) => ({name, image}))}); Object.assign(lImg, Object.fromEntries(images)); }
  store.set('libMoved', true);
}
async function loadLibrary(){
  try {
    ({programs, images: lImg} = await api('/lyfta/library'));
    libOk = true; libErr = '';
    await moveLocal();
  } catch (err) { libErr = err.message; }
  renderPage();
}
// รูปท่าจาก Lyfta (ลิงก์ https) ยังไม่มีรูปจะเห็นไอคอนดัมเบลแทน
const L_BELL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/></svg>';
const pgImg = name => `<span class="pgimg">${L_BELL}${Object.hasOwn(lImg, name) ? `<img src="${esc(lImg[name])}" alt="" loading="lazy">` : ''}</span>`;
// แถวเลือกท่า: ติ๊กแล้วช่องตัวเลขจึงโผล่ (disabled ตอนซ่อน เพื่อไม่ให้ฟอร์มตรวจค่าช่องที่มองไม่เห็น)
// คาร์ดิโอกรอกระยะเวลา (mins) กลุ่มอื่นกรอกจำนวนเซ็ต (sets)
const pgRow = (item, on, group) => {
  const {name} = item, [val, max, hint, unit] = group === 'คาร์ดิโอ' ? [item.mins, 600, 'ระยะเวลา', 'นาที'] : [item.sets, 99, 'จำนวนเซ็ต', 'เซ็ต'];
  return `<div class="pgrow"><label><input type="checkbox" value="${esc(name)}"${on ? ' checked' : ''}>${pgImg(name)}<span>${esc(name)}</span></label><input type="number" min="1" max="${max}" step="1" value="${esc(String(val || ''))}" placeholder="${hint}" aria-label="${hint} (${unit}) ${esc(name)}"${on ? '' : ' hidden disabled'}><span class="pgunit" aria-hidden="true">${unit}</span></div>`;
};

function pgCount(){ // ตัวเลขบนแท็บ = จำนวนท่าที่เลือกในกลุ่มนั้น
  $('pgTabs').querySelectorAll('button').forEach(b => { const n = $('pgPick').querySelectorAll(`[data-g="${b.dataset.g}"] :checked`).length; b.textContent = b.dataset.g + (n ? ` (${n})` : ''); });
}
function pgShow(g){
  $('pgTabs').querySelectorAll('button').forEach(b => b.setAttribute('aria-selected', b.dataset.g === g));
  $('pgPick').querySelectorAll('.pgpanel').forEach(x => x.hidden = x.dataset.g !== g);
}

// ชื่อท่าในโปรแกรม → ชื่อท่าที่รู้จัก (เลือกชื่อที่ยาวสุด กัน "Press" ชนะ "Press Incline")
const pgKnown = name => exNames().sort((a, b) => b.length - a.length).find(n => name === n || name.startsWith(n + ' '));
const PG_MAX = 4; // การ์ดแสดงไม่เกินนี้ ที่เหลือดูในหน้าต่าง
function pgTiles(items){
  const tile = ({name, sets, mins}) => {
    const n = pgKnown(name);
    const body = `${pgImg(n || name)}<span>${esc(name)}</span>${mins ? `<small>${esc(String(mins))} นาที</small>` : sets ? `<small>${esc(String(sets))} เซ็ต</small>` : ''}`;
    return n ? `<li><button type="button" data-pgshow="${esc(n)}" title="ดูกราฟ ${esc(n)}">${body}</button></li>` : `<li><div>${body}</div></li>`;
  };
  return items.map(pgNorm).map(tile).join('');
}

function progRender(){
  const order = p => p.day ? L_DAYS.indexOf(p.day) : L_DAYS.length; // เรียง จันทร์→อาทิตย์ ไม่ระบุวันไว้ท้าย
  const days = playDays();
  $('pgNew').disabled = !libOk;
  // วันล่าสุดที่เล่นท่าใดท่าหนึ่งของโปรแกรมนี้
  const played = p => { const names = new Set(p.items.map(pgNorm).map(x => pgKnown(x.name) || x.name)); return days.find(([, list]) => list.some(n => names.has(n)))?.[0]; };
  $('pgErr').textContent = libErr ? (libOk ? 'ย้ายข้อมูลเดิมในเบราว์เซอร์ขึ้นบัญชีไม่สำเร็จ: ' : 'โหลดโปรแกรมจากบัญชีไม่สำเร็จ: ') + libErr : libOk ? '' : 'กำลังโหลดโปรแกรม...';
  $('pgList').innerHTML = programs.length ? programs.map((p, i) => [p, i]).sort((a, b) => order(a[0]) - order(b[0])).map(([p, i]) => `<div class="skcard">
    <div class="pgtop"><b>${esc(p.name)}</b><span class="acts">${icBtn(`type="button" data-pgedit="${i}"`, 'แก้ไข ' + esc(p.name), 'edit')}${icBtn(`type="button" data-pgdel="${i}"`, 'ลบ ' + esc(p.name), 'del')}</span></div>
    <small style="color:var(--muted)">${p.day ? 'วัน' + esc(p.day) : 'ไม่ระบุวัน'} · ${p.items.length} ท่า${played(p) ? ` · เล่นล่าสุด ${playDay(played(p))}` : ''}</small>
    <ol class="pgtiles">${pgTiles(p.items.slice(0, PG_MAX))}</ol><div class="pgfoot">${p.items.length > PG_MAX ? `<button type="button" data-pgmore="${i}">ดูเพิ่มเติม</button>` : ''}<button type="button" data-pgprog="${i}">ดู progress</button></div></div>`).join('') : libOk ? '<p class="note">ยังไม่มีโปรแกรม กด "+ สร้างโปรแกรม" เพื่อเริ่มต้น</p>' : '';
}

function progView(i){
  const p = programs[i];
  $('pgvTitle').textContent = p.name;
  $('pgvSub').textContent = `${p.day ? 'วัน' + p.day : 'ไม่ระบุวัน'} · ${p.items.length} ท่า`;
  $('pgvList').innerHTML = pgTiles(p.items);
  $('pgvdlg').showModal(); $('pgvdlg').scrollTop = 0; // โฟกัสไปที่ปุ่มปิดจะเลื่อนลงล่างเอง
}

// จุดกราฟของท่าหนึ่ง: ประวัติจาก Lyfta ก่อน ถ้าไม่มีใช้ที่บันทึกเอง (น้ำหนักสูงสุดต่อวัน)
function pgPoints(n){
  const ex = hist.find(e => hName(e) === n);
  if (ex) return ex.days.filter(d => d.topWeight !== undefined);
  const by = new Map();
  lifts.filter(l => l[0] === n).forEach(([, date, kg, reps]) => {
    const d = by.get(date) || {date, topWeight: 0, bestSetReps: reps, estimated1RM: 0};
    if (kg >= d.topWeight) { d.topWeight = kg; d.bestSetReps = reps; }
    d.estimated1RM = Math.max(d.estimated1RM, Math.round(kg * (1 + reps / 30) * 10) / 10);
    by.set(date, d);
  });
  return [...by.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function pgPos(){ // ตำแหน่งท่าที่กำลังดูในหน้าต่าง progress
  const box = $('pgpList'), n = box.children.length, i = Math.round(box.scrollLeft / (box.clientWidth || 1));
  $('pgpPos').textContent = `ท่าที่ ${i + 1} จาก ${n}`;
  $('pgpPrev').disabled = i <= 0; $('pgpNext').disabled = i >= n - 1;
}

function progChart(title, items){
  $('pgpTitle').textContent = 'พัฒนาการ: ' + title;
  $('pgpErr').textContent = hErr ? 'โหลดประวัติจาก Lyfta ไม่สำเร็จ: ' + hErr : hLoaded ? '' : 'กำลังโหลดประวัติ ปิดแล้วเปิดใหม่อีกครั้ง';
  $('pgpList').innerHTML = items.map(pgNorm).map(({name}) => {
    const n = pgKnown(name) || name, pts = pgPoints(n);
    let body = '<p class="note">ยังไม่มีข้อมูลน้ำหนักของท่านี้ จึงไม่มีกราฟ</p>';
    if (pts.length) {
      const last = pts.at(-1).topWeight, d = last - pts[0].topWeight;
      body = `<p class="note">ล่าสุด <b>${hNum(last)} กก.</b> · สูงสุด <b>${hNum(Math.max(...pts.map(x => x.topWeight)))} กก.</b> · เปลี่ยนแปลง <b>${d > 0 ? '+' : ''}${hNum(d)} กก.</b> จากครั้งแรก</p>${histSvg(n, pts)}`;
    }
    return `<section class="pgprog"><div class="pgproghead">${pgImg(n)}<h3>${esc(name)}</h3></div>${body}</section>`;
  }).join('');
  $('pgpdlg').showModal(); $('pgpdlg').scrollTop = 0; // โฟกัสไปที่ปุ่มปิดจะเลื่อนลงล่างเอง
  $('pgpList').scrollLeft = 0; $('pgpTip').hidden = true; $('pgpPrev').parentElement.hidden = items.length < 2; pgPos();
}

function progOpen(i){
  pgEdit = i;
  const p = programs[i] || {name:'', day:'', items:[]};
  $('pgTitle').textContent = i >= 0 ? 'แก้ไขโปรแกรม' : 'สร้างโปรแกรม';
  $('pgName').value = p.name; $('pgDay').value = p.day; $('pgOther').value = $('pgMsg').textContent = '';
  const chosen = p.items.map(pgNorm), all = [...new Set([...chosen.map(x => x.name), ...exNames()])];
  const groupOf = name => chosen.find(x => x.name === name)?.group || muscleOf(name); // ท่าที่เพิ่มเองจำแท็บที่เพิ่มไว้
  $('pgPick').innerHTML = L_GROUPS.map(g => { const list = all.filter(n => groupOf(n) === g);
    return `<div class="pgpanel" role="tabpanel" aria-label="${g}" data-g="${g}">${list.map(name => { const c = chosen.find(x => x.name === name); return pgRow(c || {name}, !!c, g); }).join('') || '<p class="note pgnone">ยังไม่มีท่าในกลุ่มนี้ เพิ่มเองได้ด้านล่าง</p>'}</div>`; }).join('');
  if (!all.some(n => Object.hasOwn(lImg, n))) $('pgMsg').textContent = 'ยังไม่มีรูปท่า: ปิดหน้าต่างนี้ แล้วกด "ซิงก์จาก Lyfta" หนึ่งครั้ง';
  pgCount();
  pgShow(chosen.length ? groupOf(chosen[0].name) : L_GROUPS[0]);
  $('pgdlg').showModal();
}

Pages.lyfta = {
  nav: {label: "Lyfta Progress", icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/></svg>'},
  html: `
    <h1>Lyfta Progress</h1>
    <p class="sub">จัดโปรแกรมออกกำลังกาย แล้วซิงก์จาก Lyfta เพื่อดูพัฒนาการของแต่ละท่า</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
      <button type="button" id="lSync">ซิงก์จาก Lyfta (90 วัน)</button>
      <button type="button" id="lKeyDel">ลบ API key ที่บันทึกไว้</button>
      <button type="button" class="pri" id="pgNew" style="margin-left:auto">+ สร้างโปรแกรม</button>
    </div>
    <p class="note" id="hMsg" role="status"></p>
    <p class="note" id="pgErr" role="status"></p>
    <details class="card" id="lLast" hidden>
      <summary>ประวัติการเล่น · เล่นล่าสุด <b id="lLastDay"></b></summary>
      <label class="lf" style="max-width:320px;margin:12px 0 10px">เลือกวันที่<select id="lDay"></select></label>
      <ol class="pgtiles" id="lDayList"></ol>
    </details>
    <div class="skgrid" id="pgList"></div>
`,
  dialogs: `
<dialog id="pgvdlg" aria-labelledby="pgvTitle">
  <h2 id="pgvTitle"></h2>
  <p class="note" id="pgvSub" style="margin:0"></p>
  <ol class="pgtiles" id="pgvList"></ol>
  <div class="btns"><button type="button" id="pgvClose">ปิด</button></div>
</dialog>
<dialog id="pgpdlg" aria-labelledby="pgpTitle">
  <h2 id="pgpTitle"></h2>
  <p class="note" style="margin:0">${H_LEGEND}</p>
  <p class="note" id="pgpErr" role="alert" style="margin:0"></p>
  <div id="pgpList" tabindex="0" aria-label="กราฟของแต่ละท่า เลื่อนซ้ายขวาเพื่อดู"></div>
  <div class="pgpnav"><button type="button" id="pgpPrev">‹ ก่อนหน้า</button><span id="pgpPos" role="status"></span><button type="button" id="pgpNext">ถัดไป ›</button></div>
  <div id="pgpTip" class="ltip" role="tooltip" hidden></div>
  <div class="btns"><button type="button" id="pgpClose">ปิด</button></div>
</dialog>
<dialog id="pgdlg" aria-labelledby="pgTitle">
  <form id="pgform">
    <h2 id="pgTitle"></h2>
    <div class="pghead">
      <label>ชื่อโปรแกรม<input id="pgName" required maxlength="40" placeholder="เช่น Push Day"></label>
      <label>วันที่เล่น<select id="pgDay"><option value="">ไม่ระบุ</option>${L_DAYS.map(d => `<option>${d}</option>`).join('')}</select></label>
    </div>
    <div class="tabs pgtabs" id="pgTabs" role="tablist" aria-label="กลุ่มกล้ามเนื้อ">${L_GROUPS.map(g => `<button type="button" role="tab" data-g="${g}">${g}</button>`).join('')}</div>
    <div class="pgpick" id="pgPick"></div>
    <div class="pgadd"><input id="pgOther" maxlength="40" placeholder="เพิ่มท่าอื่นเข้ากลุ่มที่เปิดอยู่" aria-label="เพิ่มท่าอื่นเข้ากลุ่มที่เปิดอยู่"><button type="button" id="pgAdd">เพิ่ม</button></div>
    <p class="note" id="pgMsg" role="status" style="margin:0"></p>
    <div class="btns"><button type="button" id="pgCancel">ยกเลิก</button><button class="pri">บันทึก</button></div>
  </form>
</dialog>
`,
  init() { // ผูกอีเวนต์ครั้งเดียวหลังหน้าถูกสร้างใน DOM
    $('pgNew').onclick = () => progOpen(-1);
    $('pgCancel').onclick = () => $('pgdlg').close();
    const pgToggle = box => { const n = box.closest('.pgrow').querySelector('[type=number]'); n.hidden = n.disabled = !box.checked; };
    $('pgPick').onchange = e => { if (e.target.type === 'checkbox') { pgToggle(e.target); pgCount(); } };
    $('pgTabs').onclick = e => { const b = e.target.closest('button'); if (b) pgShow(b.dataset.g); };
    $('pgPick').addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.remove(); }, true); // รูปโหลดไม่ได้ = เหลือไอคอน
    $('pgPick').addEventListener('invalid', e => pgShow(e.target.closest('.pgpanel').dataset.g), true); // ช่องผิดอยู่แท็บอื่น: เปิดแท็บนั้นให้เห็น
    $('pgAdd').onclick = () => {
      const name = $('pgOther').value.trim(); if (!name) return;
      let box = [...$('pgPick').querySelectorAll('[type=checkbox]')].find(b => b.value === name);
      if (!box) {
        const panel = $('pgPick').querySelector('.pgpanel:not([hidden])');
        panel.querySelector('.pgnone')?.remove(); panel.insertAdjacentHTML('beforeend', pgRow({name}, true, panel.dataset.g));
        box = panel.lastElementChild.querySelector('[type=checkbox]');
      }
      box.checked = true; pgToggle(box); pgCount(); pgShow(box.closest('.pgpanel').dataset.g); $('pgOther').value = ''; box.closest('.pgrow').querySelector('[type=number]').focus();
    };
    $('pgOther').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('pgAdd').click(); } }; // Enter = เพิ่มท่า ไม่ใช่บันทึกฟอร์ม
    $('pgform').onsubmit = async e => {
      e.preventDefault();
      const items = [...$('pgPick').querySelectorAll('[type=checkbox]:checked')].map(b => {
        const group = b.closest('.pgpanel').dataset.g, value = +b.closest('.pgrow').querySelector('[type=number]').value || '';
        return {name: b.value, [group === 'คาร์ดิโอ' ? 'mins' : 'sets']: value, group};
      });
      const p = {name: $('pgName').value.trim(), day: $('pgDay').value, items};
      if (!p.name || !items.length) { $('pgMsg').textContent = !p.name ? 'กรอกชื่อโปรแกรมก่อน' : 'เลือกอย่างน้อย 1 ท่า'; return; }
      try { await savePrograms(pgEdit >= 0 ? programs.with(pgEdit, p) : [...programs, p]); }
      catch (err) { $('pgMsg').textContent = 'บันทึกไม่สำเร็จ: ' + err.message; return; } // ฟอร์มยังเปิด ข้อมูลที่เลือกไม่หาย
      $('pgdlg').close(); progRender();
    };
    const pgOne = name => progChart(name, [{name}]);
    $('lDay').onchange = renderDay;
    $('lDayList').onclick = e => { const t = e.target.closest('button'); if (t) pgOne(t.dataset.pgshow); };
    $('lDayList').addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);
    $('pgvClose').onclick = () => $('pgvdlg').close();
    $('pgpClose').onclick = () => $('pgpdlg').close();
    $('pgpList').addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);
    $('pgvList').onclick = e => { const t = e.target.closest('button'); if (t) { $('pgvdlg').close(); pgOne(t.dataset.pgshow); } };
    $('pgvList').addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);
    $('pgList').onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.pgshow) pgOne(t.dataset.pgshow);
      else if (t.dataset.pgmore) progView(+t.dataset.pgmore);
      else if (t.dataset.pgprog) { const p = programs[+t.dataset.pgprog]; progChart(p.name, p.items); }
      else if (t.dataset.pgedit) progOpen(+t.dataset.pgedit);
      else if (await confirmDel(`ลบโปรแกรม "${programs[+t.dataset.pgdel].name}"?`)) {
        try { await savePrograms(programs.toSpliced(+t.dataset.pgdel, 1)); } catch (err) { alert('ลบไม่สำเร็จ: ' + err.message); }
        progRender();
      }
    };
    $('pgList').addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);
    const dlg = $('pgpdlg'), tip = $('pgpTip');
    dlg.onpointermove = dlg.onpointerdown = e => { // pointerdown = แตะบนจอสัมผัส
      const t = e.target.dataset.tip; tip.hidden = !t; if (!t) return;
      tip.textContent = t;
      tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + 'px';
      tip.style.top = Math.max(e.clientY - tip.offsetHeight - 12, 8) + 'px';
    };
    dlg.onpointerleave = () => { tip.hidden = true; };
    const slide = step => $('pgpList').scrollBy({left: step * $('pgpList').clientWidth, behavior: 'smooth'});
    $('pgpPrev').onclick = () => slide(-1);
    $('pgpNext').onclick = () => slide(1);
    $('pgpList').onscroll = () => { $('pgpTip').hidden = true; pgPos(); };
    $('lSync').onclick = async () => {
      const btn = $('lSync'), label = btn.textContent; btn.disabled = true; btn.textContent = 'กำลังซิงก์...'; // กันกดซ้ำ
      const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
      try {
        if (!(await api('/lyfta/key')).saved) { // ครั้งแรก: ถาม key แล้วบันทึกไว้ที่บัญชี (เข้ารหัสฝั่งหลังบ้าน)
          const apiKey = (prompt('Lyfta API key (จะบันทึกแบบเข้ารหัสไว้กับบัญชีของคุณ)') || '').trim(); if (!apiKey) return;
          await api('/lyfta/key', 'PUT', {apiKey});
        }
        const { workouts } = await api('/lyfta/workouts', 'POST', {from: day(90), to: day(0)});
        let n = 0;
        for (const w of workouts) n += w.exercises.length;
        await loadLibrary(); // หลังบ้านบันทึกชื่อท่าและรูปตอนซิงก์แล้ว
        alert(`ซิงก์แล้ว ${n} รายการ · มีรูปท่า ${Object.keys(lImg).length} ท่า`);
      } catch (err) { alert(err.message); }
      finally { btn.disabled = false; btn.textContent = label; loadHistory(); } // ซิงก์ล้มเหลวก็ยังแสดงประวัติที่เก็บไว้
    };
    $('lKeyDel').onclick = async () => {
      try { await api('/lyfta/key', 'DELETE'); alert('ลบ API key แล้ว'); } catch (err) { alert(err.message); }
    };
  },
  render() { // เรียกทุกครั้งที่เปิดเมนูนี้
    renderPage();
    loadLibrary();
    loadHistory();
  },
};
