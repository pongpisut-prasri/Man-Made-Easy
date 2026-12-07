// เมนู "In Progress": roadmap ของเมนู/ฟีเจอร์ที่จะทำ เพิ่ม แก้ไข ลบได้เอง
// shortcut: เก็บใน localStorage ของเบราว์เซอร์นี้เท่านั้น ย้ายไปหลังบ้านเมื่ออยากใช้ข้ามเครื่อง
const roadmap = store.get('roadmap') || []; // [{title, desc, status, month: 'YYYY-MM' | ''}]
const RM_STATUS = {plan: 'จะทำ', doing: 'กำลังทำ', done: 'เสร็จแล้ว'};
let rmEdit = -1;

const rmMonth = m => m ? new Date(m + '-01T00:00:00Z').toLocaleDateString('th-TH', {month: 'long', year: 'numeric', timeZone: 'UTC'}) : 'ยังไม่กำหนดเดือน';

function rmRender(){
  const sorted = roadmap.map((x, i) => [x, i]).sort(([a], [b]) => (a.month || '9999').localeCompare(b.month || '9999'));
  const months = [...new Set(sorted.map(([x]) => x.month))];
  $('rmSum').textContent = roadmap.length ? `เสร็จแล้ว ${roadmap.filter(x => x.status === 'done').length} จาก ${roadmap.length} รายการ` : '';
  $('rmList').innerHTML = roadmap.length ? months.map(m => `<section class="rmgroup"><h2 class="sec">${rmMonth(m)}</h2><ul>${sorted.filter(([x]) => x.month === m).map(([x, i]) => `<li class="rmitem ${x.status}">
    <div class="rmbody"><b>${esc(x.title)}</b><span class="rmchip">${RM_STATUS[x.status]}</span>${x.desc ? `<p>${esc(x.desc)}</p>` : ''}</div>
    <span class="acts">${icBtn(`type="button" data-rmedit="${i}"`, 'แก้ไข ' + esc(x.title), 'edit')}${icBtn(`type="button" data-rmdel="${i}"`, 'ลบ ' + esc(x.title), 'del')}</span></li>`).join('')}</ul></section>`).join('')
    : '<p class="note">ยังไม่มีรายการ กด "+ เพิ่มรายการ" เพื่อจดเมนูที่อยากทำ</p>';
}

function rmOpen(i){
  rmEdit = i;
  const x = roadmap[i] || {title: '', desc: '', status: 'plan', month: ''};
  $('rmTitle').textContent = i >= 0 ? 'แก้ไขรายการ' : 'เพิ่มรายการ';
  $('rmName').value = x.title; $('rmDesc').value = x.desc; $('rmState').value = x.status; $('rmWhen').value = x.month;
  $('rmdlg').showModal();
}

Pages.inprogress = {
  nav: {label: 'In Progress', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>'},
  html: `
    <h1>In Progress</h1>
    <p class="sub">จดเมนูที่อยากทำ เรียงเป็น roadmap ตามเดือน</p>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:14px"><span class="note" id="rmSum" role="status"></span><button type="button" class="pri" id="rmNew">+ เพิ่มรายการ</button></div>
    <div id="rmList"></div>
`,
  dialogs: `
<dialog id="rmdlg" aria-labelledby="rmTitle">
  <form id="rmform">
    <h2 id="rmTitle"></h2>
    <label>ชื่อเมนู / ฟีเจอร์<input id="rmName" required maxlength="60" pattern=".*\\S.*"></label>
    <label>รายละเอียด<textarea id="rmDesc" rows="4" maxlength="500"></textarea></label>
    <label>สถานะ<select id="rmState">${Object.entries(RM_STATUS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
    <label>เดือนเป้าหมาย (ไม่บังคับ)<input id="rmWhen" type="month" pattern="\\d{4}-\\d{2}" placeholder="2026-12"></label>
    <div class="btns"><button type="button" id="rmCancel">ยกเลิก</button><button class="pri">บันทึก</button></div>
  </form>
</dialog>
`,
  init() {
    $('rmNew').onclick = () => rmOpen(-1);
    $('rmCancel').onclick = () => $('rmdlg').close();
    $('rmform').onsubmit = e => {
      e.preventDefault();
      const x = {title: $('rmName').value.trim(), desc: $('rmDesc').value.trim(), status: $('rmState').value, month: $('rmWhen').value};
      rmEdit >= 0 ? roadmap[rmEdit] = x : roadmap.push(x);
      store.set('roadmap', roadmap); $('rmdlg').close(); rmRender();
    };
    $('rmList').onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.rmedit) rmOpen(+t.dataset.rmedit);
      else if (await confirmDel(`ลบรายการ "${roadmap[+t.dataset.rmdel].title}"?`)) { roadmap.splice(+t.dataset.rmdel, 1); store.set('roadmap', roadmap); rmRender(); }
    };
  },
  render() { rmRender(); },
};
