// เมนู "Lyfta Progress": HTML + CSS(โหลดจาก css/pages) + logic ของหน้านี้อยู่ในไฟล์นี้ที่เดียว ลงทะเบียนใน Pages (ดู js/core.js, js/shell.js)
const lifts = store.get('lifts') || [
  ['Bench Press','2026-10-06',50,8],['Bench Press','2026-10-20',52.5,8],['Bench Press','2026-11-03',55,6],['Bench Press','2026-11-17',57.5,6],['Bench Press','2026-12-01',60,5],
  ['Squat','2026-10-08',70,8],['Squat','2026-10-22',75,8],['Squat','2026-11-05',80,6],['Squat','2026-11-19',85,5],
];

let lcur = '', lEdit = -1;

const saveL = () => store.set('lifts', lifts);

function renderLifts(){
  const names = [...new Set(lifts.map(l => l[0]))];
  if (!names.includes(lcur)) lcur = names[0] || '';
  $('lChips').innerHTML = names.map(n => `<button role="tab" class="chip" aria-selected="${n === lcur}" data-n="${esc(n)}">${esc(n)}</button>`).join('')
    + '<button class="chip add" data-new="1">+ บันทึกการยก</button>';
  $('lNames').innerHTML = names.map(n => `<option value="${esc(n)}">`).join('');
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
    <svg viewBox="0 0 600 180" style="width:100%;height:auto" role="img" aria-label="กราฟน้ำหนักที่ยก ${esc(lcur)}">
      <polyline points="${line}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linejoin="round"/>
      ${pts.map((p,i) => `<circle cx="${X(i)}" cy="${Y(p[1])}" r="4.5" fill="var(--accent)"/><text x="${X(i)}" y="${Y(p[1]) - 10}" text-anchor="middle" font-size="12" fill="var(--ink)">${p[1]}</text><text x="${X(i)}" y="172" text-anchor="middle" font-size="11" fill="var(--muted)">${fmtDay(p[0])}</text>`).join('')}
    </svg>
  </div>
  <div class="card"><h2 class="sec" style="margin-top:0">ประวัติ</h2>${[...rows].reverse().map(([[n,dt,kg,rp],i]) => `<div class="row"><div>${kg} กก. × ${rp} ครั้ง<small>${fmtDay(dt)}</small></div>
    <div class="acts">${icBtn(`data-ledit="${i}"`,'แก้ไขบันทึก','edit')}${icBtn(`data-ldel="${i}"`,'ลบบันทึก','del')}</div></div>`).join('')}</div>`;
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
    <div class="chips" id="lChips" role="tablist" aria-label="ท่าออกกำลังกาย"></div>
    <div class="card" style="display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end;margin-bottom:16px">
      <label class="lf">ตั้งแต่วันที่<input type="date" id="lFrom"></label>
      <label class="lf">ถึงวันที่<input type="date" id="lTo"></label>
      <button type="button" id="lClear">ล้างตัวกรอง</button>
      <button type="button" id="lSync">ซิงก์จาก Lyfta (90 วัน)</button>
      <button type="button" id="lKeyDel">ลบ API key ที่บันทึกไว้</button>
    </div>
    <div id="lDetail"></div>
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
    $('lClear').onclick = () => { $('lFrom').value = $('lTo').value = ''; renderLifts(); };
    $('lSync').onclick = async () => {
      const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
      try {
        if (!(await api('/lyfta/key')).saved) { // ครั้งแรก: ถาม key แล้วบันทึกไว้ที่บัญชี (เข้ารหัสฝั่งหลังบ้าน)
          const apiKey = (prompt('Lyfta API key (จะบันทึกแบบเข้ารหัสไว้กับบัญชีของคุณ)') || '').trim(); if (!apiKey) return;
          await api('/lyfta/key', 'PUT', {apiKey});
        }
        const { workouts } = await api('/lyfta/workouts', 'POST', {from: day(90), to: day(0)});
        let n = 0;
        for (const w of workouts) for (const e of w.exercises) {
          const top = e.sets.filter(s => s.completed && s.weight !== null && s.reps !== null).reduce((a, s) => !a || s.weight > a.weight ? s : a, null);
          if (!top || !e.name) continue;
          const i = lifts.findIndex(l => l[0] === e.name && l[1] === w.date); // แทนที่แถวชื่อ+วันเดียวกัน
          const row = [e.name, w.date, top.weight, top.reps];
          i >= 0 ? lifts[i] = row : lifts.push(row); n++;
        }
        saveL(); renderLifts(); alert(`ซิงก์แล้ว ${n} รายการ`);
      } catch (err) { alert(err.message); }
    };
    $('lKeyDel').onclick = async () => {
      try { await api('/lyfta/key', 'DELETE'); alert('ลบ API key แล้ว'); } catch (err) { alert(err.message); }
    };
    $('lCancel').onclick =() => $('ldlg').close();
    $('lform').onsubmit = e => {
      e.preventDefault();
      const row = [$('lName').value.trim(), $('lDate').value, +$('lKg').value, +$('lReps').value];
      lEdit >= 0 ? lifts[lEdit] = row : lifts.push(row);
      lcur = row[0]; saveL(); $('ldlg').close(); renderLifts();
    };
    $('lChips').onclick = e => {
      if (e.target.dataset.n) { lcur = e.target.dataset.n; renderLifts(); }
      if (e.target.dataset.new) openLift(-1);
    };
    $('lDetail').onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.ledit) openLift(+t.dataset.ledit);
      if (t.dataset.ldel && await confirmDel('ลบบันทึกนี้?')) { lifts.splice(+t.dataset.ldel, 1); saveL(); renderLifts(); }
    };
  },
  render() { // เรียกทุกครั้งที่เปิดเมนูนี้
    renderLifts();
  },
};
