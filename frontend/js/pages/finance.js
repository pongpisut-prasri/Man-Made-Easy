// เมนู "แผนการเงิน": HTML + CSS(โหลดจาก css/pages) + logic ของหน้านี้อยู่ในไฟล์นี้ที่เดียว ลงทะเบียนใน Pages (ดู js/core.js, js/shell.js)
// ข้อมูลมาจาก API /finance ทั้งหมด (สเปก backend/docs/finance-design.md) จำนวนเงินจาก API เป็น string "0.00"
// act() อยู่ใน plan.js: เรียก API แล้ว alert ถ้าล้มเหลว
let fixed = [], extras = [];
const errNote = e => `<p class="note">${esc(e.message)}</p>`;
const catName = x => x.category ? ' · ' + esc(x.category.name) : '';

// ---- fix cost ----

async function renderFixed(){
  let d;
  try { d = await api('/finance/fixed-costs'); }
  catch (e) { fixed = []; $('ftotal').textContent = '–'; $('fyear').textContent = ''; $('flist').innerHTML = errNote(e); return; }
  fixed = d.items;
  $('ftotal').textContent = B(d.summary.monthlyTotal);
  $('fyear').textContent = `ประมาณ ${B(d.summary.yearlyEstimate)} ต่อปี`;
  $('flist').innerHTML = fixed.map(x=>`<div class="row"><div>${esc(x.name)}<small>ทุกวันที่ ${x.dayOfMonth}${catName(x)}${x.isActive ? '' : ' · หยุดชั่วคราว'}</small></div>
    <div class="acts"><b>${B(x.amount)}</b>${icBtn(`data-edit="${x.id}"`,'แก้ไข '+esc(x.name),'edit')}${icBtn(`data-del="${x.id}"`,'ลบ '+esc(x.name),'del')}</div></div>`).join('')
    || '<p class="note">ยังไม่มีรายการ</p>';
}

// โหลดหมวดทุกครั้งที่เปิดฟอร์ม: ถ้าโหลดไม่ได้ต้องไม่เปิด ไม่งั้นกดบันทึกแล้วหมวดเดิมถูกล้าง
async function fillCats(id, value){
  const d = await act('/finance/categories'); if (!d) return false;
  $(id).innerHTML = '<option value="">ไม่ระบุหมวด</option>' + d.items.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('');
  $(id).value = value || '';
  return true;
}

let editing = '';

async function openForm(row){
  if (!await fillCats('fCat', row?.categoryId)) return;
  editing = row?.id || '';
  $('dlgTitle').textContent = row ? 'แก้ไขรายการ' : 'เพิ่มรายการ';
  $('fName').value = row?.name || ''; $('fDay').value = row?.dayOfMonth || 1; $('fAmt').value = row?.amount || '';
  $('dlg').showModal();
}

// ---- ค่าใช้จ่ายนอกแผน ----

const fmtDay = d => new Date(d).toLocaleDateString('th-TH', {day:'numeric', month:'short', timeZone:'UTC'});

async function renderExtra(){
  const m = $('xMonth').value;
  $('cMonth').value = m;
  let d, c;
  try { [d, c] = await Promise.all([api('/finance/extra-expenses?month=' + m), api('/finance/charts/extra-by-name?month=' + m)]); }
  catch (e) { extras = []; $('xTotal').textContent = '–'; $('xList').innerHTML = errNote(e); drawDonut('donut2', 'legend2', []); $('legend2').innerHTML = `<li>${errNote(e)}</li>`; return; }
  if (m !== $('xMonth').value) return; // เปลี่ยนเดือนไปแล้วระหว่างรอ
  extras = d.items;
  $('xTotal').textContent = B(d.total);
  drawDonut('donut2', 'legend2', c.items.map(x=>[x.label, +x.total, x.percent]));
  $('xList').innerHTML = extras.map(x=>`<div class="row"><div>${esc(x.name)}<small>${fmtDay(x.date)}${catName(x)}</small></div>
    <div class="acts"><b>${B(x.amount)}</b>${icBtn(`data-xedit="${x.id}"`,'แก้ไข '+esc(x.name),'edit')}${icBtn(`data-xdel="${x.id}"`,'ลบ '+esc(x.name),'del')}</div></div>`).join('')
    || '<p class="note">เดือนนี้ไม่มีรายการ</p>';
}

let xEditing = '';

async function openX(row){
  const m = $('xMonth').value; if (!m || !await fillCats('xCat', row?.categoryId)) return;
  xEditing = row?.id || '';
  const [y,mo] = m.split('-').map(Number);
  $('xDate').min = m+'-01'; $('xDate').max = `${m}-${new Date(y,mo,0).getDate()}`; // รายการอยู่ในเดือนที่เลือกเสมอ
  $('xTitle').textContent = row ? 'แก้ไขรายการ' : 'เพิ่มรายการ';
  $('xName').value = row?.name || ''; $('xDate').value = row?.date || m+'-01'; $('xAmt').value = row?.amount || '';
  $('xdlg').showModal();
}

async function renderDonut(){
  let d;
  try { d = await api('/finance/charts/spending-by-category'); }
  catch (e) { drawDonut('donut', 'legend', []); $('legend').innerHTML = ''; $('topline').textContent = e.message; return; }
  const items = d.items.map(x=>[x.category, +x.total, x.percent]);
  // มีสีให้ 6 สี: เกินนั้นรวมเป็น "อื่นๆ"
  if (items.length > 6) items.splice(5, items.length, ['อื่นๆ', items.slice(5).reduce((s,x)=>s+x[1],0), items.slice(5).reduce((s,x)=>s+x[2],0)]);
  drawDonut('donut', 'legend', items);
  $('topline').textContent = d.top ? `${d.top.category} มากที่สุด ${B(d.top.total)} (${d.top.percent.toFixed(0)}% ของรายจ่ายทั้งหมด ${B(d.total)})` : 'เดือนนี้ยังไม่มีรายจ่าย';
}

async function saveRow(e, dlg, path, id, body){
  e.preventDefault();
  const btn = e.submitter; btn.disabled = true; // กันกดซ้ำ
  const ok = await act(id ? `${path}/${id}` : path, id ? 'PATCH' : 'POST', body);
  btn.disabled = false;
  if (ok) { $(dlg).close(); Pages.finance.render(); } // ล้มเหลว: ฟอร์มยังเปิด ข้อมูลที่กรอกไม่หาย
}

async function delRow(path, row){
  if (row && await confirmDel(`ลบ "${row.name}"?`) && await act(`${path}/${row.id}`, 'DELETE')) Pages.finance.render();
}

// ---- ข้อมูลเดิมในเบราว์เซอร์ (key 'fixed' = [ชื่อ,วันที่จ่าย,เงิน], 'extras' = [ชื่อ,YYYY-MM-DD,เงิน]) ----
// ไม่ลบ key เดิม; ขึ้นบัญชีเมื่อผู้ใช้กดนำเข้าเองเท่านั้น

// หน้าเดิมบันทึกข้อมูลตัวอย่างลง 'fixed' เองตอนเปิดหน้า: ถ้ายังตรงตัวอย่างทุกแถว ไม่นับเป็นข้อมูลของผู้ใช้
const OLD_SAMPLE = JSON.stringify([['ผ่อนบ้าน / ค่าเช่า',1,12000],['ผ่อนรถ',5,6500],['ประกันชีวิต',10,2800],['ค่าน้ำ ค่าไฟ',15,2100],['อินเทอร์เน็ตและมือถือ',20,1290],['สมาชิกรายเดือน (Netflix, Spotify)',25,540]]);

function oldData(){
  const f = store.get('fixed'), x = store.get('extras');
  return {f: Array.isArray(f) && JSON.stringify(f) !== OLD_SAMPLE ? f : [], x: Array.isArray(x) ? x : []};
}

function renderOld(){
  const {f, x} = oldData();
  $('finOld').hidden = !!store.get('financeImported') || !(f.length + x.length);
  $('finOldText').textContent = `พบข้อมูลเดิมในเบราว์เซอร์นี้ (ค่าใช้จ่ายคงที่ ${f.length} รายการ, นอกแผน ${x.length} รายการ) ยังไม่ได้อยู่ในบัญชีของคุณ`;
}

async function importOld(){
  const {f, x} = oldData();
  // ข้ามแถวที่มีในบัญชีแล้ว (นับจำนวน) เพื่อให้กดซ้ำหลังล้มเหลวบางส่วนได้โดยไม่ซ้ำ
  const have = new Map(), key = (n, d, v) => JSON.stringify([String(n).trim(), d, +v]);
  const seen = k => have.set(k, (have.get(k) || 0) + 1);
  const failed = [];
  try {
    (await api('/finance/fixed-costs')).items.forEach(r => seen(key(r.name, r.dayOfMonth, r.amount)));
    for (const m of new Set(x.map(r => String(r[1]).slice(0, 7))))
      (await api('/finance/extra-expenses?month=' + m)).items.forEach(r => seen(key(r.name, r.date, r.amount)));
  } catch (e) { alert(e.message); return; }
  const rows = [
    ...f.map(([name, dayOfMonth, amount]) => ['/finance/fixed-costs', key(name, dayOfMonth, amount), {name, dayOfMonth, amount}]),
    ...x.map(([name, date, amount]) => ['/finance/extra-expenses', key(name, date, amount), {name, date, amount}]),
  ];
  for (const [path, k, body] of rows) {
    if (have.get(k)) { have.set(k, have.get(k) - 1); continue; }
    try { await api(path, 'POST', body); } catch (e) { failed.push(`${body.name}: ${e.message}`); }
  }
  if (!failed.length) store.set('financeImported', true);
  alert(failed.length ? `นำเข้าไม่สำเร็จ ${failed.length} รายการ (ข้อมูลเดิมยังอยู่)\n` + failed.slice(0, 5).join('\n') : 'นำเข้าเรียบร้อย');
  Pages.finance.render();
}

Pages.finance = {
  nav: {label: "แผนการเงิน", icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/></svg>'},
  html: `
  <h1>ค่าใช้จ่าย</h1>
  <p class="sub">ค่าใช้จ่ายคงที่ และสัดส่วนว่าเราเสียเงินไปกับอะไรมากที่สุด</p>
  <div class="card" id="finOld" hidden>
    <p id="finOldText" style="margin-top:0"></p>
    <span class="acts"><button type="button" class="pri" id="finImport">นำเข้าบัญชี</button><button type="button" id="finSkip">ไม่ต้องแสดงอีก</button></span>
  </div>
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
      <span class="acts"><label class="mlabel">เดือน <input type="month" id="xMonth" required></label>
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
    <label>จำนวนเงิน (บาท)<input id="xAmt" type="number" min="0" step="0.01" required></label>
    <label>หมวด<select id="xCat"></select></label>
    <div class="btns"><button type="button" id="xCancel">ยกเลิก</button><button class="pri">บันทึก</button></div>
  </form>
</dialog>
<dialog id="dlg">
  <form id="form">
    <h2 id="dlgTitle"></h2>
    <label>ชื่อรายการ<input id="fName" required maxlength="60"></label>
    <label>จ่ายทุกวันที่ (1–31)<input id="fDay" type="number" min="1" max="31" required></label>
    <label>จำนวนเงิน (บาท)<input id="fAmt" type="number" min="0" step="0.01" required></label>
    <label>หมวด<select id="fCat"></select></label>
    <div class="btns"><button type="button" id="cancel">ยกเลิก</button><button class="pri">บันทึก</button></div>
  </form>
</dialog>
`,
  init() { // ผูกอีเวนต์ครั้งเดียวหลังหน้าถูกสร้างใน DOM
    $('xMonth').value = new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Bangkok'}).format(new Date()).slice(0, 7);
    $('finImport').onclick = async () => { $('finImport').disabled = true; await importOld(); $('finImport').disabled = false; };
    $('finSkip').onclick = () => { store.set('financeImported', true); renderOld(); };
    $('addBtn').onclick = () => openForm();
    $('cancel').onclick = () => $('dlg').close();
    $('form').onsubmit = e => saveRow(e, 'dlg', '/finance/fixed-costs', editing,
      {name: $('fName').value.trim(), dayOfMonth: +$('fDay').value, amount: +$('fAmt').value, categoryId: $('fCat').value || null});
    $('flist').onclick = e => {
      const {edit, del} = e.target.dataset;
      if (edit) openForm(fixed.find(x => x.id === edit));
      if (del) delRow('/finance/fixed-costs', fixed.find(x => x.id === del));
    };
    $('xMonth').onchange = () => $('xMonth').value && renderExtra();
    $('cMonth').onchange = () => { if ($('cMonth').value) { $('xMonth').value = $('cMonth').value; renderExtra(); } };
    $('xAdd').onclick = () => openX();
    $('xCancel').onclick = () => $('xdlg').close();
    $('xform').onsubmit = e => saveRow(e, 'xdlg', '/finance/extra-expenses', xEditing,
      {name: $('xName').value.trim(), date: $('xDate').value, amount: +$('xAmt').value, categoryId: $('xCat').value || null});
    $('xList').onclick = e => {
      const {xedit, xdel} = e.target.dataset;
      if (xedit) openX(extras.find(x => x.id === xedit));
      if (xdel) delRow('/finance/extra-expenses', extras.find(x => x.id === xdel));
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
    renderOld();
    renderFixed();
    renderExtra();
    renderDonut();
  },
};
