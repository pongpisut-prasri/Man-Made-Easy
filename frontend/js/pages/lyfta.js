// เมนู "Lyfta Progress": HTML + CSS(โหลดจาก css/pages) + logic ของหน้านี้อยู่ในไฟล์นี้ที่เดียว ลงทะเบียนใน Pages (ดู js/core.js, js/shell.js)
const lifts = store.get('lifts') || [
  ['Bench Press','2026-10-06',50,8],['Bench Press','2026-10-20',52.5,8],['Bench Press','2026-11-03',55,6],['Bench Press','2026-11-17',57.5,6],['Bench Press','2026-12-01',60,5],
  ['Squat','2026-10-08',70,8],['Squat','2026-10-22',75,8],['Squat','2026-11-05',80,6],['Squat','2026-11-19',85,5],
];

let lcur = '', lEdit = -1, lPicked = false; // lcur = ชื่อท่าที่เลือก ใช้ร่วมกันทั้งกราฟจาก Lyfta และบันทึกเอง

const saveL = () => store.set('lifts', lifts);

// แถบล่องหนรอบแต่ละจุด (กว้างถึงกึ่งกลางจุดข้างๆ) เอาเมาส์ชี้ง่ายกว่าชี้ตัวจุด
const hitCols = (xs, tips, h) => xs.map((x, i) => {
  const l = i ? (xs[i-1] + x) / 2 : x - 20, r = i < xs.length - 1 ? (x + xs[i+1]) / 2 : x + 20;
  return `<rect class="lhit" x="${l}" y="0" width="${r - l}" height="${h}" data-tip="${esc(tips[i])}"/>`;
}).join('');

function renderLifts(){
  // ท่าจาก Lyfta มาก่อน ตามด้วยท่าที่บันทึกเองซึ่งไม่มีใน Lyfta
  // shortcut: ท่า Lyfta ที่ชื่อซ้ำกันนับเป็นท่าเดียว ถ้าต้องแยกให้ใช้ exerciseId
  const fromLyfta = [...new Set(hist.map(hName))], own = [...new Set(lifts.map(l => l[0]))].filter(n => !fromLyfta.includes(n));
  const names = [...fromLyfta, ...own];
  if (!lPicked || !names.includes(lcur)) lcur = names[0] || '';
  const group = (label, list) => list.length ? `<optgroup label="${label}">${list.map(n => `<option>${esc(n)}</option>`).join('')}</optgroup>` : '';
  $('lPick').hidden = !names.length;
  $('lSel').innerHTML = group('จาก Lyfta', fromLyfta) + group('บันทึกเอง', own);
  $('lSel').value = lcur;
  $('lNames').innerHTML = names.map(n => `<option value="${esc(n)}">`).join('');
  renderHistory();
  const rows = lifts.map((l,i) => [l,i]).filter(([l]) => l[0] === lcur && (!$('lFrom').value || l[1] >= $('lFrom').value) && (!$('lTo').value || l[1] <= $('lTo').value)).sort((a,b) => a[0][1].localeCompare(b[0][1]));
  if (!rows.length) { $('lDetail').innerHTML = `<div class="card"><p class="note">${$('lFrom').value || $('lTo').value ? 'ไม่มีบันทึกในช่วงวันที่ที่เลือก' : 'ยังไม่มีบันทึก กด "+ บันทึกการยก" เพื่อเริ่มต้น'}</p></div>`; return; }
  const best = Math.max(...rows.map(([l]) => l[2])), first = rows[0][0][2], last = rows[rows.length-1][0][2], d = last - first;
  // จุดกราฟ: น้ำหนักสูงสุดของแต่ละวัน
  const byDay = new Map(); rows.forEach(([l]) => byDay.set(l[1], Math.max(byDay.get(l[1]) || 0, l[2])));
  const pts = [...byDay], lo = Math.min(...pts.map(p => p[1])), hi = Math.max(...pts.map(p => p[1])), span = hi - lo || 1;
  const X = i => pts.length > 1 ? 40 + i * 520 / (pts.length - 1) : 300, Y = v => 150 - (v - lo) / span * 110;
  const line = pts.map((p,i) => `${X(i)},${Y(p[1])}`).join(' ');
  $('lDetail').innerHTML = `<div class="card">
    <h2 class="sec" style="margin-top:0">${esc(lcur)}</h2>
    <p class="note">ดีที่สุด <b>${best} กก.</b> · ล่าสุด <b>${last} กก.</b> · เปลี่ยนแปลง <b>${d > 0 ? '+' : ''}${+d.toFixed(2)} กก.</b> จากครั้งแรก</p>
    <svg viewBox="0 0 600 180" class="lchart" role="img" aria-label="กราฟน้ำหนักที่ยก ${esc(lcur)}">
      <polyline points="${line}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linejoin="round"/>
      ${pts.map((p,i) => `<circle cx="${X(i)}" cy="${Y(p[1])}" r="4.5" fill="var(--accent)"/><text x="${X(i)}" y="${Y(p[1]) - 10}" text-anchor="middle" font-size="12" fill="var(--ink)">${p[1]}</text><text x="${X(i)}" y="172" text-anchor="middle" font-size="11" fill="var(--muted)">${fmtDay(p[0])}</text>`).join('')}
      ${hitCols(pts.map((p,i) => X(i)), pts.map(p => `${fmtDay(p[0])}
${p[1]} กก.`), 180)}
    </svg>
  </div>
  <div class="card"><h2 class="sec" style="margin-top:0">ประวัติ</h2>${[...rows].reverse().map(([[n,dt,kg,rp],i]) => `<div class="row"><div>${kg} กก. × ${rp} ครั้ง<small>${fmtDay(dt)}</small></div>
    <div class="acts">${icBtn(`data-ledit="${i}"`,'แก้ไขบันทึก','edit')}${icBtn(`data-ldel="${i}"`,'ลบบันทึก','del')}</div></div>`).join('')}</div>`;
}

// ประวัติรายท่าที่หลังบ้านเก็บจากการซิงก์ (ทุกวันที่ ไม่ผูกกับตัวกรองด้านบน) ไม่ใส่หน่วย: ยังไม่ยืนยันหน่วยของ Lyfta
let hist = [], hErr = '', hLoaded = false;
const hName = e => e.name || 'ท่า #' + e.exerciseId;
const hNum = v => v === undefined ? '–' : v.toLocaleString('th-TH', {maximumFractionDigits: 2});
const hDay = d => new Date(d).toLocaleDateString('th-TH', {day:'numeric', month:'short', year:'2-digit', timeZone:'UTC'});

async function loadHistory(){
  try { hist = (await api('/lyfta/history')).exercises; hErr = ''; }
  catch (err) { hErr = err.message; }
  hLoaded = true;
  renderLifts();
}

// เลือกท่าแล้วดึงประวัติของท่านั้นใหม่จากหลังบ้าน (ข้อมูลที่ซิงก์ไว้ ไม่ได้เรียก Lyfta)
async function pickExercise(){
  renderLifts();
  const ex = hist.find(e => hName(e) === lcur);
  if (!ex) return; // ท่าที่บันทึกเอง ไม่มีอะไรให้ดึง
  const picked = lcur;
  $('hBody').innerHTML = '<p class="note" role="status">กำลังโหลด...</p>';
  try {
    const q = ex.exerciseId ? 'exerciseId=' + ex.exerciseId : 'name=' + encodeURIComponent(ex.name);
    const [fresh] = (await api('/lyfta/history?' + q)).exercises;
    if (fresh) hist = hist.map(e => e === ex ? fresh : e);
  } catch (err) {
    if (picked === lcur) $('hBody').innerHTML = `<p class="note" role="alert">โหลดประวัติไม่สำเร็จ: ${esc(err.message)}</p>`;
    return;
  }
  renderHistory(); // วาดตาม lcur ล่าสุด คำตอบที่มาช้าจึงไม่ทับท่าที่เลือกใหม่
}

function renderHistory(){
  if (hErr) { $('hBody').innerHTML = `<p class="note" role="alert">โหลดประวัติไม่สำเร็จ: ${esc(hErr)}</p>`; return; }
  const ex = hist.find(e => hName(e) === lcur);
  if (!ex && !hLoaded) { $('hBody').innerHTML = '<p class="note" role="status">กำลังโหลด...</p>'; return; }
  if (!ex) { $('hBody').innerHTML = `<p class="note">${hist.length ? 'ท่านี้ยังไม่มีประวัติจาก Lyfta' : 'ยังไม่มีประวัติที่บันทึกไว้ กด "ซิงก์จาก Lyfta" เพื่อดึงข้อมูล'}</p>`; return; }
  const pts = ex.days.filter(d => d.topWeight !== undefined); // วันที่ไม่มีเซ็ตสำเร็จไม่มีตัวเลข: ไม่วาดเป็น 0
  let chart = '<p class="note">ยังไม่มีเซ็ตที่มีทั้งน้ำหนักและจำนวนครั้ง จึงไม่มีกราฟ</p>';
  if (pts.length) {
    const vals = pts.flatMap(d => [d.topWeight, d.estimated1RM]), lo = Math.min(...vals), hi = Math.max(...vals);
    const t0 = Date.parse(pts[0].date), t1 = Date.parse(pts.at(-1).date);
    const X = d => t1 > t0 ? 50 + (Date.parse(d.date) - t0) / (t1 - t0) * 500 : 300, Y = v => hi > lo ? 140 - (v - lo) / (hi - lo) * 120 : 80;
    const series = (k, color, dash) => `<polyline points="${pts.map(d => `${X(d)},${Y(d[k])}`).join(' ')}" fill="none" stroke="${color}" stroke-width="2.5" stroke-dasharray="${dash}"/>`
      + pts.map(d => `<circle cx="${X(d)}" cy="${Y(d[k])}" r="3.5" fill="${color}"/>`).join('');
    const text = (x, y, anchor, s) => `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="12" fill="var(--muted)">${s}</text>`;
    chart = `<p class="note"><b style="color:var(--accent)">●</b> น้ำหนักสูงสุด (เส้นทึบ) · <b style="color:var(--ink)">●</b> 1RM โดยประมาณ (เส้นประ)</p>
      <svg viewBox="0 0 600 175" class="lchart" role="img" aria-label="กราฟพัฒนาการ ${esc(ex.name)} ตัวเลขทั้งหมดอยู่ในตารางด้านล่าง">
        ${text(44, Y(hi) + 4, 'end', hNum(hi))}${hi > lo ? text(44, Y(lo) + 4, 'end', hNum(lo)) : ''}
        ${series('estimated1RM', 'var(--ink)', '6 5')}${series('topWeight', 'var(--accent)', 'none')}
        ${t1 > t0 ? text(50, 168, 'start', hDay(pts[0].date)) + text(550, 168, 'end', hDay(pts.at(-1).date)) : text(300, 168, 'middle', hDay(pts[0].date))}
        ${hitCols(pts.map(X), pts.map(d => `${hDay(d.date)}
น้ำหนักสูงสุด ${hNum(d.topWeight)} กก. × ${hNum(d.bestSetReps)}
1RM โดยประมาณ ${hNum(d.estimated1RM)} กก.`), 175)}
      </svg>`;
  }
  $('hBody').innerHTML = chart + `<div class="tbl"><table>
    <caption class="note" style="text-align:left">ประวัติรายวัน (ล่าสุดก่อน)</caption>
    <thead><tr><th scope="col">วันที่</th>${['น้ำหนักสูงสุด','ครั้ง (เซ็ตหนักสุด)','1RM โดยประมาณ','ปริมาณรวม','เซ็ตที่นับ'].map(h => `<th scope="col" class="n">${h}</th>`).join('')}</tr></thead>
    <tbody>${[...ex.days].reverse().map(d => `<tr><th scope="row">${hDay(d.date)}</th>${[d.topWeight, d.bestSetReps, d.estimated1RM, d.volume, d.sets].map(v => `<td class="n">${hNum(v)}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}

function openLift(i){
  lEdit = i;
  const [n,d,kg,rp] = i >= 0 ? lifts[i] : [lcur, new Date().toISOString().slice(0,10), '', ''];
  $('lTitle').textContent = i >= 0 ? 'แก้ไขบันทึก' : 'บันทึกการยก';
  $('lName').value = n; $('lDate').value = d; $('lKg').value = kg; $('lReps').value = rp;
  $('ldlg').showModal();
}

Pages.lyfta = {
  nav: {label: "Lyfta Progress", icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12"/></svg>'},
  html: `
    <h1>Lyfta Progress</h1>
    <p class="sub">บันทึกน้ำหนักที่ยกในแต่ละท่า แล้วดูพัฒนาการเป็นกราฟ</p>
    <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end;margin-bottom:16px">
      <label class="lf" id="lPick" style="flex:1;max-width:360px">เลือกท่า<select id="lSel"></select></label>
      <button type="button" class="pri" id="lNew">+ บันทึกการยก</button>
    </div>
    <div class="card" style="display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end;margin-bottom:16px">
      <label class="lf">ตั้งแต่วันที่<input type="date" id="lFrom"></label>
      <label class="lf">ถึงวันที่<input type="date" id="lTo"></label>
      <button type="button" id="lClear">ล้างตัวกรอง</button>
      <button type="button" id="lSync">ซิงก์จาก Lyfta (90 วัน)</button>
      <button type="button" id="lKeyDel">ลบ API key ที่บันทึกไว้</button>
    </div>
    <div class="card">
      <h2 class="sec" style="margin-top:0">พัฒนาการจาก Lyfta</h2>
      <div id="hBody"></div>
    </div>
    <div id="lDetail"></div>
    <div id="lTip" class="ltip" role="tooltip" hidden></div>
`,
  dialogs: `
<dialog id="ldlg">
  <form id="lform">
    <h2 id="lTitle"></h2>
    <label>ท่า<input id="lName" list="lNames" required maxlength="40"></label><datalist id="lNames"></datalist>
    <label>วันที่<input id="lDate" type="date" required></label>
    <label>น้ำหนัก (กก.)<input id="lKg" type="number" min="0" step="any" required></label>
    <label>จำนวนครั้ง<input id="lReps" type="number" min="1" step="1" required></label>
    <div class="btns"><button type="button" id="lCancel">ยกเลิก</button><button class="pri">บันทึก</button></div>
  </form>
</dialog>
`,
  init() { // ผูกอีเวนต์ครั้งเดียวหลังหน้าถูกสร้างใน DOM
    $('lFrom').onchange = $('lTo').onchange = renderLifts;
    const tip = $('lTip');
    $('page-lyfta').onpointermove = $('page-lyfta').onpointerdown = e => { // pointerdown = แตะบนจอสัมผัส
      const t = e.target.dataset.tip; tip.hidden = !t; if (!t) return;
      tip.textContent = t;
      tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + 'px';
      tip.style.top = Math.max(e.clientY - tip.offsetHeight - 12, 8) + 'px';
    };
    $('page-lyfta').onpointerleave = () => { tip.hidden = true; };
    $('lClear').onclick = () => { $('lFrom').value = $('lTo').value = ''; renderLifts(); };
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
        for (const w of workouts) for (const e of w.exercises) {
          const numeric = e.sets.filter(s => s.weight !== null && s.reps !== null), done = numeric.filter(s => s.completed); // ไม่มีเซ็ตไหนติ๊กเสร็จ = นับทุกเซ็ต (ตรงกับหลังบ้าน)
          const top = (done.length ? done : numeric).reduce((a, s) => !a || s.weight > a.weight ? s : a, null);
          if (!top || !e.name) continue;
          const i = lifts.findIndex(l => l[0] === e.name && l[1] === w.date); // แทนที่แถวชื่อ+วันเดียวกัน
          const row = [e.name, w.date, top.weight, top.reps];
          i >= 0 ? lifts[i] = row : lifts.push(row); n++;
        }
        saveL(); renderLifts(); alert(`ซิงก์แล้ว ${n} รายการ`);
      } catch (err) { alert(err.message); }
      finally { btn.disabled = false; btn.textContent = label; loadHistory(); } // ซิงก์ล้มเหลวก็ยังแสดงประวัติที่เก็บไว้
    };
    $('lKeyDel').onclick = async () => {
      try { await api('/lyfta/key', 'DELETE'); alert('ลบ API key แล้ว'); } catch (err) { alert(err.message); }
    };
    $('lCancel').onclick =() => $('ldlg').close();
    $('lform').onsubmit = e => {
      e.preventDefault();
      const row = [$('lName').value.trim(), $('lDate').value, +$('lKg').value, +$('lReps').value];
      lEdit >= 0 ? lifts[lEdit] = row : lifts.push(row);
      lcur = row[0]; lPicked = true; saveL(); $('ldlg').close(); renderLifts();
    };
    $('lSel').onchange = () => { lcur = $('lSel').value; lPicked = true; pickExercise(); };
    $('lNew').onclick = () => openLift(-1);
    $('lDetail').onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.ledit) openLift(+t.dataset.ledit);
      if (t.dataset.ldel && await confirmDel('ลบบันทึกนี้?')) { lifts.splice(+t.dataset.ldel, 1); saveL(); renderLifts(); }
    };
  },
  render() { // เรียกทุกครั้งที่เปิดเมนูนี้
    renderLifts();
    loadHistory();
  },
};
