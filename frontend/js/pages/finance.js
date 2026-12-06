// เมนู "แผนการเงิน": HTML + CSS(โหลดจาก css/pages) + logic ของหน้านี้อยู่ในไฟล์นี้ที่เดียว ลงทะเบียนใน Pages (ดู js/core.js, js/shell.js)
const fixed = store.get('fixed') || [
  ['ผ่อนบ้าน / ค่าเช่า',1,12000],
  ['ผ่อนรถ',5,6500],
  ['ประกันชีวิต',10,2800],
  ['ค่าน้ำ ค่าไฟ',15,2100],
  ['อินเทอร์เน็ตและมือถือ',20,1290],
  ['สมาชิกรายเดือน (Netflix, Spotify)',25,540],
];

const spend = [
  ['ที่อยู่อาศัย',12000],['อาหารและเครื่องดื่ม',6420],['ช้อปปิ้ง',3650],
  ['เดินทาง',2980],['บันเทิง',1100],['สุขภาพ',450],
].sort((a,b)=>b[1]-a[1]);

// ---- fix cost ----

function renderFixed(){
  const F = fixed.reduce((s,x)=>s+x[2],0);
  $('ftotal').textContent = B(F);
  $('fyear').textContent = `ประมาณ ${B(F*12)} ต่อปี`;
  $('flist').innerHTML = fixed.map(([n,d,v],i)=>`<div class="row"><div>${esc(n)}<small>ทุกวันที่ ${d}</small></div>
    <div class="acts"><b>${B(v)}</b>${icBtn(`data-edit="${i}"`,'แก้ไข '+esc(n),'edit')}${icBtn(`data-del="${i}"`,'ลบ '+esc(n),'del')}</div></div>`).join('')
    || '<p class="note">ยังไม่มีรายการ</p>';
  store.set('fixed', fixed);
}

let editing = -1;

function openForm(i){
  editing = i;
  const [n,d,v] = i >= 0 ? fixed[i] : ['',1,''];
  $('dlgTitle').textContent = i >= 0 ? 'แก้ไขรายการ' : 'เพิ่มรายการ';
  $('fName').value = n; $('fDay').value = d; $('fAmt').value = v;
  $('dlg').showModal();
}

// ---- ค่าใช้จ่ายนอกแผน: [ชื่อ, วันที่ YYYY-MM-DD, จำนวนเงิน] ----

const extras = store.get('extras') || [
  ['ซ่อมรถ','2026-12-03',3200],
  ['ของขวัญงานแต่งเพื่อน','2026-12-02',1500],
  ['ค่าหมอฟัน','2026-11-18',2400],
];

const fmtDay = d => new Date(d).toLocaleDateString('th-TH', {day:'numeric', month:'short', timeZone:'UTC'});

function renderExtra(){
  const m = $('xMonth').value;
  const rows = extras.map((r,i)=>[r,i]).filter(([r])=>r[1].startsWith(m)).sort((a,b)=>a[0][1].localeCompare(b[0][1]));
  $('xTotal').textContent = B(rows.reduce((s,[r])=>s+r[2],0));
  $('cMonth').value = m;
  // กราฟ: เรียงมากไปน้อย แสดง 5 อันดับแรก ที่เหลือรวมเป็น "อื่นๆ" (มีสีให้ 6 สี)
  const items = rows.map(([r])=>[r[0], r[2]]).sort((a,b)=>b[1]-a[1]);
  if (items.length > 6) items.splice(5, items.length, ['อื่นๆ', items.slice(5).reduce((s,x)=>s+x[1],0)]);
  drawDonut('donut2', 'legend2', items);
  $('xList').innerHTML = rows.map(([[n,d,v],i])=>`<div class="row"><div>${esc(n)}<small>${fmtDay(d)}</small></div>
    <div class="acts"><b>${B(v)}</b>${icBtn(`data-xedit="${i}"`,'แก้ไข '+esc(n),'edit')}${icBtn(`data-xdel="${i}"`,'ลบ '+esc(n),'del')}</div></div>`).join('')
    || '<p class="note">เดือนนี้ไม่มีรายการ</p>';
}

let xEditing = -1;

function openX(i){
  const m = $('xMonth').value; if (!m) return;
  xEditing = i;
  const [n,d,v] = i >= 0 ? extras[i] : ['', m+'-01', ''];
  const [y,mo] = m.split('-').map(Number);
  $('xDate').min = m+'-01'; $('xDate').max = `${m}-${new Date(y,mo,0).getDate()}`; // รายการอยู่ในเดือนที่เลือกเสมอ
  $('xTitle').textContent = i >= 0 ? 'แก้ไขรายการ' : 'เพิ่มรายการ';
  $('xName').value = n; $('xDate').value = d; $('xAmt').value = v;
  $('xdlg').showModal();
}

function renderDonut(){
  const T = drawDonut('donut', 'legend', spend);
$('topline').textContent = `${spend[0][0]} มากที่สุด ${B(spend[0][1])} (${(spend[0][1]/T*100).toFixed(0)}% ของรายจ่ายทั้งหมด ${B(T)})`;
}

Pages.finance = {
  nav: {label: "แผนการเงิน", icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/></svg>'},
  html: `
  <h1>ค่าใช้จ่าย</h1>
  <p class="sub">ค่าใช้จ่ายคงที่ และสัดส่วนว่าเราเสียเงินไปกับอะไรมากที่สุด</p>
  <div class="tabs" role="tablist" aria-label="เมนูย่อย">
    <button role="tab" id="t-spend" aria-controls="spend" aria-selected="true">กราฟรายจ่าย</button>
    <button role="tab" id="t-fixcost" aria-controls="fixcost" aria-selected="false">ค่าใช้จ่ายคงที่</button>
    <button role="tab" id="t-extra" aria-controls="extra" aria-selected="false">ค่าใช้จ่ายนอกแผน</button>
  </div>
  <section id="spend" role="tabpanel" aria-labelledby="t-spend">
    <h2 class="sec">สัดส่วนรายจ่ายเดือนนี้</h2>
    <div class="top" id="topline"></div>
    <div class="card"><div class="donut">
      <svg viewBox="0 0 160 160" id="donut" role="img" aria-label="กราฟวงกลมสัดส่วนรายจ่าย"></svg>
      <ul class="legend" id="legend"></ul>
    </div></div>

    <h2 class="sec" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">ค่าใช้จ่ายนอกแผน
      <label class="mlabel">เดือน <input type="month" id="cMonth" required></label></h2>
    <div class="card"><div class="donut">
      <svg viewBox="0 0 160 160" id="donut2" role="img" aria-label="กราฟวงกลมค่าใช้จ่ายนอกแผน"></svg>
      <ul class="legend" id="legend2"></ul>
    </div></div>
  </section>

  <section id="fixcost" role="tabpanel" aria-labelledby="t-fixcost" hidden>
    <h2 class="sec" style="display:flex;justify-content:space-between;align-items:center">ค่าใช้จ่ายคงที่ <button id="addBtn" class="pri">+ เพิ่มรายการ</button></h2>
    <div class="card">
      <span class="sub" style="margin:0">รวมต่อเดือน</span>
      <div class="total" id="ftotal"></div>
      <span class="note" id="fyear"></span>
    </div>
    <div class="card"><h2>รายการ</h2><div id="flist"></div></div>
  </section>
  <section id="extra" role="tabpanel" aria-labelledby="t-extra" hidden>
    <h2 class="sec" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">ค่าใช้จ่ายนอกแผน
      <span class="acts"><label class="mlabel">เดือน <input type="month" id="xMonth" value="2026-12" required></label>
      <button id="xAdd" class="pri">+ เพิ่มรายการ</button></span></h2>
    <div class="card">
      <span class="sub" style="margin:0">รวมของเดือนที่เลือก</span>
      <div class="total" id="xTotal"></div>
    </div>
    <div class="card"><h2>รายการ</h2><div id="xList"></div></div>
  </section>
`,
  dialogs: `
<dialog id="xdlg">
  <form id="xform">
    <h2 id="xTitle"></h2>
    <label>ชื่อรายการ<input id="xName" required maxlength="60"></label>
    <label>วันที่<input id="xDate" type="date" required></label>
    <label>จำนวนเงิน (บาท)<input id="xAmt" type="number" min="0" step="any" required></label>
    <div class="btns"><button type="button" id="xCancel">ยกเลิก</button><button class="pri">บันทึก</button></div>
  </form>
</dialog>
<dialog id="dlg">
  <form id="form">
    <h2 id="dlgTitle"></h2>
    <label>ชื่อรายการ<input id="fName" required maxlength="60"></label>
    <label>จ่ายทุกวันที่ (1–31)<input id="fDay" type="number" min="1" max="31" required></label>
    <label>จำนวนเงิน (บาท)<input id="fAmt" type="number" min="0" step="any" required></label>
    <div class="btns"><button type="button" id="cancel">ยกเลิก</button><button class="pri">บันทึก</button></div>
  </form>
</dialog>
`,
  init() { // ผูกอีเวนต์ครั้งเดียวหลังหน้าถูกสร้างใน DOM
    $('addBtn').onclick = () => openForm(-1);
    $('cancel').onclick = () => $('dlg').close();
    $('form').onsubmit = e => {
      e.preventDefault();
      const row = [$('fName').value.trim(), +$('fDay').value, +$('fAmt').value];
      editing >= 0 ? fixed[editing] = row : fixed.push(row);
      $('dlg').close(); renderFixed();
    };
    $('flist').onclick = async e => {
      const t = e.target;
      if (t.dataset.edit) openForm(+t.dataset.edit);
      if (t.dataset.del && await confirmDel(`ลบ "${fixed[+t.dataset.del][0]}"?`)) { fixed.splice(+t.dataset.del, 1); renderFixed(); }
    };
    $('xMonth').onchange = () => $('xMonth').value && renderExtra();
    $('cMonth').onchange = () => { if ($('cMonth').value) { $('xMonth').value = $('cMonth').value; renderExtra(); } };
    $('xAdd').onclick = () => openX(-1);
    $('xCancel').onclick = () => $('xdlg').close();
    $('xform').onsubmit = e => {
      e.preventDefault();
      const row = [$('xName').value.trim(), $('xDate').value, +$('xAmt').value];
      xEditing >= 0 ? extras[xEditing] = row : extras.push(row);
      store.set('extras', extras); $('xdlg').close(); renderExtra();
    };
    $('xList').onclick = async e => {
      const t = e.target;
      if (t.dataset.xedit) openX(+t.dataset.xedit);
      if (t.dataset.xdel && await confirmDel(`ลบ "${extras[+t.dataset.xdel][0]}"?`)) { extras.splice(+t.dataset.xdel, 1); store.set('extras', extras); renderExtra(); }
    };
    document.querySelectorAll('#page-finance .tabs button').forEach(b => b.onclick = () => {
      document.querySelectorAll('#page-finance .tabs button').forEach(x => {
        const on = x === b;
        x.setAttribute('aria-selected', on);
        $(x.id.slice(2)).hidden = !on;
      });
    });
  },
  render() { // เรียกทุกครั้งที่เปิดเมนูนี้
    renderFixed();
    renderExtra();
    renderDonut();
  },
};
