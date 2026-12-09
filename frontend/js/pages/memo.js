// เมนู "Memo": จดบันทึกสั้นๆ เพิ่ม แก้ไข ลบ ปักหมุด และค้นหาได้
// shortcut: เก็บใน localStorage ของเบราว์เซอร์นี้เท่านั้น (เหมือน In Progress) ย้ายไปหลังบ้านเมื่ออยากใช้ข้ามเครื่อง
// รูปแบบข้อความเก็บเป็นตัวอักษรธรรมดาแบบ markdown ย่อ: "## " หัวข้อย่อย, "- " bullet, "1. " ลำดับเลข, "- [ ] " checklist, **ตัวหนา**
const memos = store.get('memos') || []; // [{title, body, pinned, updated: ms}]
let mmEdit = -1;

const mmDate = t => new Date(t).toLocaleString('th-TH', {day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit'});
const mmSave = () => store.set('memos', memos);

// ---- แปลงข้อความเป็น HTML (esc ก่อนเสมอ แล้วค่อยใส่แท็กของเราเอง) ----
const MM_PRE = /^(## |- \[[ xX]\] |- |\d+\. )/; // คำนำหน้าบรรทัดทุกชนิด
const mmInline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
function mmFormat(body, i){
  let html = '', list = '';
  const close = () => { if (list) html += list === 'ol' ? '</ol>' : '</ul>'; list = ''; };
  const open = k => { if (list !== k) { close(); html += k === 'chk' ? '<ul class="mmchk">' : `<${k}>`; list = k; } };
  body.split('\n').forEach((ln, n) => {
    let m;
    if ((m = ln.match(/^## (.*)/))) { close(); html += `<h3>${mmInline(m[1])}</h3>`; }
    else if ((m = ln.match(/^- \[([ xX])\] (.*)/))) {
      const done = m[1] !== ' '; open('chk');
      html += `<li${done ? ' class="done"' : ''}><label><input type="checkbox" data-mmchk="${i}:${n}"${done ? ' checked' : ''}><span>${mmInline(m[2])}</span></label></li>`;
    }
    else if ((m = ln.match(/^- (.*)/))) { open('ul'); html += `<li>${mmInline(m[1])}</li>`; }
    else if ((m = ln.match(/^\d+\. (.*)/))) { open('ol'); html += `<li>${mmInline(m[1])}</li>`; }
    else if (!ln.trim()) { close(); html += '<div class="mmgap"></div>'; }
    else { close(); html += `<p>${mmInline(ln)}</p>`; }
  });
  close(); return html;
}

// ---- แถบเครื่องมือในกล่องเขียน: ใส่/เอาคำนำหน้าออกทุกบรรทัดที่เลือก ----
function mmReplace(ta, from, to, text, selFrom, selTo){
  ta.focus(); ta.setSelectionRange(from, to);
  if (!document.execCommand('insertText', false, text)) ta.setRangeText(text, from, to, 'end'); // execCommand = กด Ctrl+Z ย้อนได้
  if (selFrom != null) ta.setSelectionRange(selFrom, selTo);
}
const MM_KIND = {h: /^## /, ul: /^- (?!\[[ xX]\] )/, ol: /^\d+\. /, chk: /^- \[[ xX]\] /};
const mmPrefix = (k, n) => ({h: '## ', ul: '- ', ol: `${n + 1}. `, chk: '- [ ] '}[k]);
function mmTool(k){
  const ta = $('mmBody'), v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
  if (k === 'b') { // ตัวหนา: ครอบข้อความที่เลือก (ไม่ได้เลือก = วาง ** ** แล้วให้เคอร์เซอร์อยู่ตรงกลาง)
    const t = v.slice(s, e); return mmReplace(ta, s, e, `**${t}**`, s + 2, e + 2);
  }
  const ls = v.lastIndexOf('\n', s - 1) + 1, le = (i => i < 0 ? v.length : i)(v.indexOf('\n', e > s && v[e - 1] === '\n' ? e - 1 : e));
  const lines = v.slice(ls, le).split('\n'), filled = lines.filter(l => l.trim());
  const off = filled.length && filled.every(l => MM_KIND[k].test(l)); // ทุกบรรทัดเป็นชนิดนี้อยู่แล้ว = กดอีกครั้งเพื่อเอาออก
  let n = 0;
  const out = lines.map(l => { const bare = l.replace(MM_PRE, ''); return off || !l.trim() ? bare : mmPrefix(k, n++) + bare; }).join('\n');
  mmReplace(ta, ls, le, out, s === e ? ls + out.length : ls, ls + out.length); // เลือกไว้หลายบรรทัด = คงการเลือกไว้ กดซ้ำเพื่อเอาออกได้
}
// Enter ต่อรายการให้อัตโนมัติ, Enter ที่รายการว่าง = จบรายการ
function mmEnter(e){
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
  const ta = e.target, v = ta.value, s = ta.selectionStart; if (s !== ta.selectionEnd) return;
  const ls = v.lastIndexOf('\n', s - 1) + 1, line = v.slice(ls, s), m = line.match(/^(- \[[ xX]\] |- |(\d+)\. )/);
  if (!m) return;
  e.preventDefault();
  if (line === m[1]) return mmReplace(ta, ls, s, ''); // รายการว่าง: ลบคำนำหน้าทิ้ง
  const next = m[2] ? `${+m[2] + 1}. ` : m[1].startsWith('- [') ? '- [ ] ' : '- ';
  mmReplace(ta, s, s, '\n' + next);
}

function mmRender(){
  const q = $('mmQ').value.trim().toLowerCase();
  const list = memos.map((x, i) => [x, i])
    .filter(([x]) => !q || (x.title + '\n' + x.body).toLowerCase().includes(q))
    .sort(([a], [b]) => (b.pinned - a.pinned) || (b.updated - a.updated)); // ปักหมุดก่อน แล้วล่าสุดก่อน
  $('mmList').innerHTML = list.length ? list.map(([x, i]) => `<li class="mmcard${x.pinned ? ' pin' : ''}">
    <div class="mmtop"><b>${esc(x.title || 'ไม่มีหัวข้อ')}</b><span class="acts">
      <button type="button" class="ic mmpin" data-mmpin="${i}" aria-pressed="${!!x.pinned}" aria-label="${x.pinned ? 'เลิกปักหมุด' : 'ปักหมุด'} ${esc(x.title)}" title="${x.pinned ? 'เลิกปักหมุด' : 'ปักหมุด'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l-1 6 4 4H6l4-4z"/><path d="M12 14v7"/></svg></button>
      ${icBtn(`type="button" data-mmedit="${i}"`, 'แก้ไข ' + esc(x.title), 'edit')}${icBtn(`type="button" data-mmdel="${i}"`, 'ลบ ' + esc(x.title), 'del')}</span></div>
    ${x.body ? `<div class="mmtext">${mmFormat(x.body, i)}</div>` : ''}<small>${mmDate(x.updated)}</small></li>`).join('')
    : `<li class="note">${memos.length ? 'ไม่พบ memo ที่ตรงกับคำค้น' : 'ยังไม่มี memo กด "+ เขียน memo" เพื่อเริ่มจด'}</li>`;
}

function mmOpen(i){
  mmEdit = i;
  const x = memos[i] || {title: '', body: ''};
  $('mmTitle').textContent = i >= 0 ? 'แก้ไข memo' : 'เขียน memo';
  $('mmName').value = x.title; $('mmBody').value = x.body;
  $('mmdlg').showModal();
}

const MM_TOOLS = [['h', 'หัวข้อย่อย', '<b>H</b> หัวข้อย่อย'], ['ul', 'Bullet point', '• Bullet'], ['ol', 'ลำดับเลข', '1. ลำดับเลข'], ['chk', 'Checklist', '☐ Checklist'], ['b', 'ตัวหนา', '<b>B</b> ตัวหนา']];

Pages.memo = {
  nav: {label: 'Memo', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h10l4 4v14H5z"/><path d="M15 3v4h4M8 11h8M8 15h8M8 19h5"/></svg>'},
  html: `
    <h1>Memo</h1>
    <p class="sub">จดเรื่องที่อยากจำไว้ ปักหมุดอันสำคัญไว้ด้านบน</p>
    <div class="lbar"><div class="sksearch" style="margin:0;flex:1 1 220px"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8"/></svg><input type="search" id="mmQ" maxlength="64" placeholder="ค้นหา memo" aria-label="ค้นหา memo" autocomplete="off"></div><button type="button" class="pri" id="mmNew">+ เขียน memo</button></div>
    <ul id="mmList" class="mmlist"></ul>
`,
  dialogs: `
<dialog id="mmdlg" aria-labelledby="mmTitle">
  <form id="mmform">
    <h2 id="mmTitle"></h2>
    <label>หัวข้อ (ไม่บังคับ)<input id="mmName" maxlength="80"></label>
    <div class="mmfield">
      <span id="mmBodyLbl">ข้อความ</span>
      <div class="mmtools" role="toolbar" aria-label="รูปแบบข้อความ" aria-controls="mmBody">${MM_TOOLS.map(([k, t, h]) => `<button type="button" class="sm" data-fmt="${k}" title="${t}">${h}</button>`).join('')}</div>
      <textarea id="mmBody" rows="9" maxlength="5000" aria-labelledby="mmBodyLbl" aria-describedby="mmHint"></textarea>
      <small id="mmHint">เลือกบรรทัดแล้วกดปุ่มด้านบน หรือพิมพ์เอง: ## หัวข้อ · - bullet · 1. ลำดับ · - [ ] checklist · **ตัวหนา** (กด Enter ต่อรายการให้เอง)</small>
    </div>
    <div class="btns"><button type="button" id="mmCancel">ยกเลิก</button><button class="pri">บันทึก</button></div>
  </form>
</dialog>
`,
  init() {
    $('mmNew').onclick = () => mmOpen(-1);
    $('mmCancel').onclick = () => $('mmdlg').close();
    $('mmQ').oninput = mmRender;
    document.querySelector('.mmtools').onclick = e => { const b = e.target.closest('[data-fmt]'); if (b) mmTool(b.dataset.fmt); };
    $('mmBody').onkeydown = mmEnter;
    $('mmform').onsubmit = e => {
      e.preventDefault();
      const body = $('mmBody').value.replace(/\s+$/, '').replace(/^\s*\n/, ''); if (!body.trim()) return $('mmBody').focus();
      const x = {title: $('mmName').value.trim(), body, pinned: mmEdit >= 0 && !!memos[mmEdit].pinned, updated: Date.now()};
      mmEdit >= 0 ? memos[mmEdit] = x : memos.push(x);
      mmSave(); $('mmdlg').close(); mmRender();
    };
    $('mmList').onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.mmpin) { const x = memos[+t.dataset.mmpin]; x.pinned = !x.pinned; mmSave(); mmRender(); }
      else if (t.dataset.mmedit) mmOpen(+t.dataset.mmedit);
      else if (await confirmDel(`ลบ memo "${memos[+t.dataset.mmdel].title || 'ไม่มีหัวข้อ'}"?`)) { memos.splice(+t.dataset.mmdel, 1); mmSave(); mmRender(); }
    };
    $('mmList').onchange = e => { // ติ๊ก checklist บนการ์ดได้เลย ไม่ต้องเปิดแก้ไข (ไม่เลื่อนลำดับการ์ด)
      const c = e.target.closest('[data-mmchk]'); if (!c) return;
      const [i, n] = c.dataset.mmchk.split(':').map(Number), lines = memos[i].body.split('\n');
      lines[n] = lines[n].replace(/^- \[[ xX]\]/, c.checked ? '- [x]' : '- [ ]');
      memos[i].body = lines.join('\n'); mmSave(); mmRender();
    };
  },
  render() { mmRender(); },
};
