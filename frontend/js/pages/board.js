// เมนู "ติดตามงาน": หลายโปรเจกต์ แต่ละโปรเจกต์มีขั้นตอน (คอลัมน์) และช่องข้อมูลการ์ดของตัวเอง ลากการ์ดย้ายขั้นตอน/สลับลำดับได้
// ข้อมูลเก็บที่หลังบ้าน (/board, ดู backend/docs/board-design.md) ใน localStorage เหลือแค่ 'boardCur' (โปรเจกต์ที่เปิดอยู่); ข้อมูลเก่า 'boards'/'board' นำเข้าครั้งเดียวผ่าน POST /board/import
// ลากด้วย Pointer Events (ไม่ใช้ HTML5 drag ที่ใช้บนมือถือไม่ได้): เมาส์ลากทั้งการ์ด, นิ้วลากที่จุดจับ ⋮⋮ เพื่อให้ปัดเลื่อนหน้าได้ปกติ
// ข้อมูลในหน้า: bd = {cur, projects: [{id, name}] (รายการ), p: โปรเจกต์ที่เปิด {id, name, cols: [{id, name, color}], fields: [{id, name, type}], cards: [{id, title, desc, col, pri, due, color, tags, f: {fieldId: value}}]}}
// สีว่าง/ความสำคัญว่าง/วันที่ว่าง = '' ในหน้า <-> null ที่ API
// ขั้นตอนสุดท้ายของโปรเจกต์นับเป็น "เสร็จแล้ว" (ขีดฆ่า ไม่เตือนเลยกำหนด นับในสรุป)
const BD_PRI = {'': 'ไม่ระบุ', low: 'ต่ำ', mid: 'กลาง', high: 'สูง'};
const BD_COLORS = [['', 'ไม่มีสี'], ['#ef4444', 'แดง'], ['#f59e0b', 'ส้ม'], ['#22c55e', 'เขียว'], ['#3b82f6', 'ฟ้า'], ['#a855f7', 'ม่วง'], ['#ec4899', 'ชมพู']];
const BD_TYPES = {text: 'ข้อความ', number: 'ตัวเลข', date: 'วันที่', link: 'ลิงก์'};
const bdId = () => Math.random().toString(36).slice(2, 9);
const bdNewProject = name => ({id: bdId(), name, fields: [], cards: [],
  cols: [['จะทำ', ''], ['กำลังทำ', '#3b82f6'], ['เสร็จแล้ว', '#22c55e']].map(([n, c]) => ({id: bdId(), name: n, color: c}))});

const bd = {cur: store.get('boardCur'), projects: [], p: null};
const bdUuid = id => /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(id); // id ที่ browser สร้างชั่วคราว (bdId) ไม่ใช่ uuid
const bdFromApi = b => ({id: b.id, name: b.name, cols: b.columns.map(c => ({id: c.id, name: c.name, color: c.color || ''})), fields: b.fields.map(f => ({id: f.id, name: f.name, type: f.type})), cards: b.cards.map(bdCardFromApi)});
const bdCardFromApi = c => ({id: c.id, title: c.title, desc: c.description, col: c.columnId, pri: c.priority || '', due: c.dueDate || '', color: c.color || '', tags: c.tags, f: c.fieldValues});
const bdCardBody = x => ({columnId: x.col, title: x.title, description: x.desc, priority: x.pri || null, dueDate: x.due || null, color: x.color || null, tags: x.tags, fieldValues: x.f});
const bdSettingsBody = (p, ids) => ({name: p.name,
  columns: p.cols.map(c => ({...(ids && bdUuid(c.id) && {id: c.id}), name: c.name, color: c.color || null})),
  fields: p.fields.map(f => ({...(ids && bdUuid(f.id) && {id: f.id}), name: f.name, type: f.type}))});
function bdLocal(){ // ข้อมูลเก่าในเบราว์เซอร์ (รูปแบบเดิมของหน้านี้) ถ้ามี
  const s = store.get('boards'); if (s && s.projects && s.projects.length) return s.projects;
  const old = store.get('board'); if (!Array.isArray(old) || !old.length) return [];
  const p = bdNewProject('งานทั่วไป'), map = {todo: p.cols[0].id, doing: p.cols[1].id, done: p.cols[2].id}; // บอร์ดรุ่นแรก (ไม่มีโปรเจกต์)
  p.cards = old.map(x => ({...x, col: map[x.col] || p.cols[0].id, color: '', tags: [], f: {}}));
  return [p];
}
const bdImportBody = p => ({name: p.name,
  columns: p.cols.map(c => ({clientId: c.id, name: c.name, color: c.color || null})),
  fields: p.fields.map(f => ({clientId: f.id, name: f.name, type: f.type})),
  cards: p.cards.map(x => ({columnClientId: x.col, title: x.title, description: x.desc || '', priority: x.pri || null, dueDate: x.due || null, color: x.color || null, tags: x.tags || [], fieldValues: x.f || {}}))});
async function bdLoad(){ // โหลดรายการโปรเจกต์ (+นำเข้าข้อมูลเก่า/สร้างโปรเจกต์แรกถ้าบัญชีว่าง) แล้วเปิดโปรเจกต์ปัจจุบัน
  try {
    bd.projects = await api('/board/projects');
    if (!bd.projects.length) {
      const loc = bdLocal(); let bs = [];
      if (loc.length) {
        try { bs = (await api('/board/import', 'POST', {projects: loc.map(bdImportBody)})).projects; ['boards', 'board'].forEach(k => { try { localStorage.removeItem(k); } catch {} }); } // ลบของเก่าหลังสำเร็จเท่านั้น
        catch (e) { alert('นำเข้าข้อมูลเดิมในเครื่องไม่สำเร็จ (ข้อมูลเดิมยังอยู่ในเครื่อง): ' + e.message); }
      }
      if (!bs.length) bs = [await api('/board/projects', 'POST', bdSettingsBody(bdNewProject('งานทั่วไป')))];
      bd.projects = bs.map(b => ({id: b.id, name: b.name}));
      const oc = (store.get('boards') || {}).cur, k = loc.findIndex(p => p.id === oc);
      bd.cur = bs[Math.max(k, 0)].id; bd.p = bdFromApi(bs[Math.max(k, 0)]);
    } else {
      if (!bd.projects.some(q => q.id === bd.cur)) bd.cur = bd.projects[0].id;
      bd.p = bdFromApi(await api('/board/projects/' + bd.cur));
    }
    store.set('boardCur', bd.cur);
  } catch (e) { bd.p = null; $('bdBoard').textContent = e.message; $('bdSum').textContent = ''; return; }
  bdRender();
}
let bdEdit = -1, bdDrag = null, bdDraft = null;

const P = () => bd.p;
let bdQ = Promise.resolve(); // ย้ายการ์ดทีละคำขอตามลำดับ กันสลับลำดับกัน
const bdMoveApi = (id, columnId, index) => { bdQ = bdQ.then(() => api(`/board/projects/${bd.p.id}/cards/${id}/move`, 'POST', {columnId, index})).catch(async e => { alert(e.message); await bdLoad(); }); };
const bdToday = () => new Date().toLocaleDateString('sv'); // YYYY-MM-DD ตามเวลาเครื่อง
const bdDate = (d, y) => new Date(d + 'T00:00:00').toLocaleDateString('th-TH', {day: 'numeric', month: 'short', ...(y && {year: '2-digit'})});
const bdIsDone = (p, x) => x.col === p.cols[p.cols.length - 1].id;
const BD_GRIP = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/></svg>';
const BD_SVG = {
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
};

function bdFval(f, v){ // แสดงค่าช่องข้อมูลเพิ่มตามชนิด
  if (f.type === 'date') return esc(bdDate(v, true));
  if (f.type === 'number') return esc(isNaN(+v) ? v : (+v).toLocaleString('th-TH'));
  if (f.type === 'link') return /^https?:\/\//i.test(v) ? `<a href="${esc(v)}" target="_blank" rel="noopener noreferrer">${esc(v.replace(/^https?:\/\/(www\.)?/i, ''))}</a>` : esc(v);
  return esc(v);
}

function bdCard(p, x, i){
  const done = bdIsDone(p, x), late = x.due && !done && x.due < bdToday(), fv = x.f || {};
  const fields = p.fields.filter(f => fv[f.id]).map(f => `<div class="bdf"><span>${esc(f.name)}</span><span>${bdFval(f, fv[f.id])}</span></div>`).join('');
  return `<li class="bdcard${done ? ' done' : ''}${x.color ? ' tinted' : ''}" data-i="${i}" tabindex="0" aria-describedby="bdHelp"${x.color ? ` style="--cc:${x.color}"` : ''}>
    <span class="bdgrip" title="ลากเพื่อย้าย">${BD_GRIP}</span>
    <div class="bdbody"><b>${esc(x.title)}</b>${x.desc ? `<p>${esc(x.desc)}</p>` : ''}
      ${(x.tags || []).length ? `<div class="bdtags">${x.tags.map(t => `<span>#${esc(t)}</span>`).join('')}</div>` : ''}
      ${fields ? `<div class="bdfs">${fields}</div>` : ''}
      <div class="bdfoot"><span class="bdmeta">${x.pri ? `<span class="bdpri ${x.pri}">${BD_PRI[x.pri]}</span>` : ''}${x.due ? `<span class="bddue${late ? ' late' : ''}">${late ? 'เลยกำหนด · ' : ''}${bdDate(x.due)}</span>` : ''}</span>
      <span class="acts">${icBtn(`type="button" data-bdedit="${i}"`, 'แก้ไข ' + esc(x.title), 'edit')}${icBtn(`type="button" data-bddel="${i}"`, 'ลบ ' + esc(x.title), 'del')}</span></div></div></li>`;
}

function bdRender(focusI){
  const p = P(); if (!p) return;
  $('bdProj').innerHTML = bd.projects.map(q => `<option value="${q.id}"${q.id === p.id ? ' selected' : ''}>${esc(q.name)}</option>`).join('');
  $('bdBoard').style.setProperty('--n', p.cols.length);
  $('bdBoard').innerHTML = p.cols.map(c => {
    const items = p.cards.map((x, i) => [x, i]).filter(([x]) => x.col === c.id);
    return `<section class="bdcol" data-col="${c.id}" aria-labelledby="bdh-${c.id}"><header>${c.color ? `<i class="bddot" style="background:${c.color}"></i>` : ''}<h2 id="bdh-${c.id}">${esc(c.name)}</h2><span class="bdcount">${items.length}</span>
      <button type="button" class="ic" data-bdadd="${c.id}" aria-label="เพิ่มงานใน ${esc(c.name)}" title="เพิ่มงาน">${BD_SVG.plus}</button></header>
      <ul class="bdlist">${items.map(([x, i]) => bdCard(p, x, i)).join('')}</ul></section>`;
  }).join('');
  const done = p.cards.filter(x => bdIsDone(p, x)).length;
  $('bdSum').textContent = p.cards.length ? `เสร็จแล้ว ${done} จาก ${p.cards.length} งาน` : '';
  if (focusI != null) document.querySelector(`.bdcard[data-i="${focusI}"]`)?.focus();
}
const bdCounts = () => document.querySelectorAll('#bdBoard .bdcol').forEach(c => { c.querySelector('.bdcount').textContent = c.querySelectorAll('.bdcard').length; });

// อ่านลำดับใหม่จากหน้าจอหลังวางการ์ด แล้วคืน index ใหม่ของการ์ดที่ลาก
function bdFromDom(moved){
  const p = P(), lis = [...document.querySelectorAll('#bdBoard .bdcard')]; // เรียงตามคอลัมน์แล้วตามลำดับบนจอ
  p.cards = lis.map(li => ({...p.cards[+li.dataset.i], col: li.closest('.bdcol').dataset.col}));
  return lis.indexOf(moved);
}

// ---- ลากวาง ----
function bdDown(e){
  const card = e.target.closest('.bdcard');
  if (!card || e.button > 0 || e.target.closest('button, a')) return;
  if (e.pointerType !== 'mouse' && !e.target.closest('.bdgrip')) return;
  bdDrag = {card, id: e.pointerId, x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, on: false};
  addEventListener('pointermove', bdMove, {passive: false}); addEventListener('pointerup', bdUp); addEventListener('pointercancel', bdUp);
}
function bdMove(e){
  const d = bdDrag; if (!d || e.pointerId !== d.id) return;
  d.px = e.clientX; d.py = e.clientY;
  if (!d.on) {
    if (Math.hypot(d.px - d.x, d.py - d.y) < 6) return; // ขยับนิดเดียว = ยังไม่ใช่การลาก (กันคลิกพลาด)
    const r = d.card.getBoundingClientRect(); d.on = true; d.dx = d.x - r.left; d.dy = d.y - r.top;
    d.ghost = Object.assign(d.card.cloneNode(true), {className: d.card.className + ' bdghost'}); d.ghost.removeAttribute('tabindex');
    d.ghost.style.width = r.width + 'px'; document.body.appendChild(d.ghost);
    d.card.classList.add('bdph'); document.body.classList.add('bddragging'); bdAuto();
  }
  e.preventDefault();
  d.ghost.style.transform = `translate(${d.px - d.dx}px,${d.py - d.dy}px) rotate(2deg)`;
  bdPlace();
}
function bdPlace(){ // ย้ายการ์ดจริง (ตัวจองที่) ไปตำแหน่งใต้นิ้ว/เมาส์
  const d = bdDrag, col = document.elementFromPoint(d.px, d.py)?.closest('#bdBoard .bdcol'); if (!col) return;
  const list = col.querySelector('.bdlist');
  const before = [...list.querySelectorAll('.bdcard:not(.bdph)')].find(c => { const r = c.getBoundingClientRect(); return d.py < r.top + r.height / 2; });
  if (before) { if (d.card.nextElementSibling !== before) list.insertBefore(d.card, before); }
  else if (list.lastElementChild !== d.card) list.appendChild(d.card);
  bdCounts();
}
function bdAuto(){ // ลากใกล้ขอบ = เลื่อนหน้า/บอร์ดให้เอง
  const d = bdDrag; if (!d || !d.on) return;
  const b = $('bdBoard'), r = b.getBoundingClientRect(), E = 48, S = 14;
  if (d.py < E) scrollBy(0, -S); else if (d.py > innerHeight - E) scrollBy(0, S);
  if (b.scrollWidth > b.clientWidth) { if (d.px < r.left + E) b.scrollLeft -= S; else if (d.px > r.right - E) b.scrollLeft += S; }
  bdPlace(); requestAnimationFrame(bdAuto);
}
function bdUp(e){
  const d = bdDrag; if (!d || e.pointerId !== d.id) return;
  removeEventListener('pointermove', bdMove); removeEventListener('pointerup', bdUp); removeEventListener('pointercancel', bdUp);
  bdDrag = null; if (!d.on) return;
  d.ghost.remove(); d.card.classList.remove('bdph'); document.body.classList.remove('bddragging');
  const x = P().cards[+d.card.dataset.i], col = d.card.closest('.bdcol').dataset.col, at = [...d.card.parentElement.children].indexOf(d.card);
  bdRender(bdFromDom(d.card)); bdMoveApi(x.id, col, at);
}

// ---- คีย์บอร์ด: Alt + ←/→ ย้ายขั้นตอน, Alt + ↑/↓ เลื่อนลำดับ ----
function bdKey(e){
  const card = e.target.closest('.bdcard');
  if (!card || e.target !== card) return;
  if (e.key === 'Enter') return bdOpen(+card.dataset.i);
  if (!e.altKey || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
  e.preventDefault();
  const p = P(), cs = p.cards, i = +card.dataset.i, x = cs[i], ci = p.cols.findIndex(c => c.id === x.col);
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const nc = p.cols[ci + (e.key === 'ArrowLeft' ? -1 : 1)]; if (!nc) return;
    const n = cs.filter(y => y.col === nc.id).length; cs.splice(i, 1); x.col = nc.id; cs.push(x); bdMoveApi(x.id, nc.id, n); return bdRender(cs.length - 1);
  }
  const same = cs.map((y, k) => [y, k]).filter(([y]) => y.col === x.col).map(([, k]) => k), at = same.indexOf(i);
  const j = same[at + (e.key === 'ArrowUp' ? -1 : 1)]; if (j == null) return;
  [cs[i], cs[j]] = [cs[j], cs[i]]; bdMoveApi(x.id, x.col, at + (e.key === 'ArrowUp' ? -1 : 1)); bdRender(j);
}

// ---- หน้าต่างการ์ด ----
function bdOpen(i, col){
  const p = P(); bdEdit = i;
  const x = p.cards[i] || {title: '', desc: '', col: col || p.cols[0].id, pri: '', due: '', color: '', tags: [], f: {}};
  $('bdTitle').textContent = i >= 0 ? 'แก้ไขงาน' : 'เพิ่มงาน';
  $('bdCol').innerHTML = p.cols.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  $('bdName').value = x.title; $('bdDesc').value = x.desc; $('bdCol').value = x.col; $('bdPri').value = x.pri; $('bdWhen').value = x.due;
  $('bdTags').value = (x.tags || []).join(', ');
  document.querySelectorAll('#bddlg [name=bdColor]').forEach(r => { r.checked = r.value === (x.color || ''); });
  const fv = x.f || {}, IT = {text: 'text', number: 'number', date: 'date', link: 'url'};
  $('bdFields').innerHTML = p.fields.map(f => `<label>${esc(f.name)}<input data-fid="${f.id}" type="${IT[f.type]}" value="${esc(String(fv[f.id] ?? ''))}"${f.type === 'number' ? ' step="any"' : ''}${f.type === 'link' ? ' placeholder="https://"' : ' maxlength="200"'}></label>`).join('');
  $('bddlg').showModal();
}

// ---- หน้าต่างตั้งค่าโปรเจกต์ (แก้บนสำเนา กดบันทึกจึงใช้จริง) ----
function bdpOpen(isNew){
  const p = P();
  bdDraft = isNew ? {...bdNewProject(''), isNew: true} : {id: p.id, name: p.name, cols: p.cols.map(c => ({...c})), fields: p.fields.map(f => ({...f}))};
  $('bdpTitle').textContent = isNew ? 'โปรเจกต์ใหม่' : 'ตั้งค่าโปรเจกต์';
  $('bdpName').value = bdDraft.name;
  $('bdpDel').hidden = isNew || bd.projects.length < 2;
  bdpRows(); $('bdpdlg').showModal();
}
function bdpRows(){
  const mv = (k, n, kind) => `<button type="button" class="ic" data-${kind}up="${k}" aria-label="เลื่อน ${esc(n)} ขึ้น" title="เลื่อนขึ้น">${BD_SVG.up}</button><button type="button" class="ic" data-${kind}down="${k}" aria-label="เลื่อน ${esc(n)} ลง" title="เลื่อนลง">${BD_SVG.down}</button>`;
  $('bdpCols').innerHTML = bdDraft.cols.map((c, k) => `<li><i class="bddot" style="background:${c.color || 'var(--line)'}"></i>
    <input data-cn="${k}" value="${esc(c.name)}" required pattern=".*\\S.*" aria-label="ชื่อขั้นตอนที่ ${k + 1}">
    <select data-cc="${k}" aria-label="สีของขั้นตอนที่ ${k + 1}">${BD_COLORS.map(([v, n]) => `<option value="${v}"${v === c.color ? ' selected' : ''}>${n}</option>`).join('')}</select>
    <span class="acts">${mv(k, c.name || 'ขั้นตอน', 'c')}${icBtn(`type="button" data-cdel="${k}"`, 'ลบขั้นตอน ' + esc(c.name), 'del')}</span></li>`).join('');
  $('bdpFields').innerHTML = bdDraft.fields.length ? bdDraft.fields.map((f, k) => `<li>
    <input data-fn="${k}" value="${esc(f.name)}" required maxlength="30" pattern=".*\\S.*" aria-label="ชื่อช่องที่ ${k + 1}" placeholder="เช่น ผู้รับผิดชอบ">
    <select data-ft="${k}" aria-label="ชนิดของช่องที่ ${k + 1}">${Object.entries(BD_TYPES).map(([v, n]) => `<option value="${v}"${v === f.type ? ' selected' : ''}>${n}</option>`).join('')}</select>
    <span class="acts">${mv(k, f.name || 'ช่อง', 'f')}${icBtn(`type="button" data-fdel="${k}"`, 'ลบช่อง ' + esc(f.name), 'del')}</span></li>`).join('')
    : '<li class="note">ยังไม่มีช่องข้อมูลเพิ่ม</li>';
}
async function bdpSave(e){
  e.preventDefault();
  const d = bdDraft; d.name = $('bdpName').value.trim();
  try {
    if (d.isNew) {
      const b = await api('/board/projects', 'POST', bdSettingsBody(d));
      bd.projects.push({id: b.id, name: b.name}); bd.cur = b.id; bd.p = bdFromApi(b); store.set('boardCur', bd.cur);
    } else {
      const p = P(), keep = new Set(d.cols.map(c => c.id)), lost = p.cards.filter(x => !keep.has(x.col));
      if (lost.length && !(await confirmDel(`ขั้นตอนที่ลบมีงาน ${lost.length} งาน จะย้ายไปไว้ที่ "${d.cols[0].name}" ยืนยันไหม?`))) return;
      const b = await api('/board/projects/' + p.id, 'PUT', bdSettingsBody(d, true)); // หลังบ้านย้ายการ์ดและล้างค่าช่องที่ลบให้เอง
      bd.p = bdFromApi(b); bd.projects.find(q => q.id === b.id).name = b.name;
    }
  } catch (err) { alert(err.message); return; }
  $('bdpdlg').close(); bdRender();
}

Pages.board = {
  nav: {label: 'ติดตามงาน', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="10" rx="1.5"/><rect x="17" y="4" width="4" height="13" rx="1.5"/></svg>'},
  html: `
    <h1>ติดตามงาน</h1>
    <p class="sub">แยกงานเป็นโปรเจกต์ ลากการ์ดไปตามขั้นตอนของแต่ละโปรเจกต์</p>
    <div class="bdproj">
      <select id="bdProj" aria-label="เลือกโปรเจกต์"></select>
      <button type="button" class="sm" id="bdProjEdit">${BD_SVG.gear}<span>ตั้งค่าโปรเจกต์</span></button>
      <button type="button" class="sm" id="bdProjNew">+ โปรเจกต์ใหม่</button>
    </div>
    <div class="lbar"><span class="note" id="bdSum" role="status" style="align-self:center"></span><button type="button" class="pri" id="bdNew">+ เพิ่มงาน</button></div>
    <div class="bdboard" id="bdBoard"></div>
    <p class="note" id="bdHelp">เมาส์: ลากที่การ์ด · มือถือ: แตะค้างที่ ⋮⋮ แล้วลาก · คีย์บอร์ด: เลือกการ์ดแล้วกด Alt + ลูกศร เพื่อย้าย, Enter เพื่อแก้ไข · ขั้นตอนสุดท้ายนับเป็นงานที่เสร็จแล้ว</p>
`,
  dialogs: `
<dialog id="bddlg" aria-labelledby="bdTitle">
  <form id="bdform">
    <h2 id="bdTitle"></h2>
    <label>ชื่องาน<input id="bdName" required maxlength="80" pattern=".*\\S.*"></label>
    <label>รายละเอียด<textarea id="bdDesc" rows="3" maxlength="500"></textarea></label>
    <div class="bdrow">
      <label>ขั้นตอน<select id="bdCol"></select></label>
      <label>ความสำคัญ<select id="bdPri">${Object.entries(BD_PRI).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
    </div>
    <div class="bdrow">
      <label>กำหนดเสร็จ (ไม่บังคับ)<input id="bdWhen" type="date"></label>
      <label>แท็ก (คั่นด้วยจุลภาค)<input id="bdTags" maxlength="120" placeholder="ด่วน, ลูกค้า A"></label>
    </div>
    <fieldset class="bdsw"><legend>สีการ์ด</legend>${BD_COLORS.map(([v, n]) => `<label title="${n}"><input type="radio" name="bdColor" value="${v}"><i style="background:${v || 'var(--card)'}"></i><span class="sr">${n}</span></label>`).join('')}</fieldset>
    <div id="bdFields" class="bdfields"></div>
    <div class="btns"><button type="button" id="bdCancel">ยกเลิก</button><button class="pri">บันทึก</button></div>
  </form>
</dialog>
<dialog id="bdpdlg" aria-labelledby="bdpTitle">
  <form id="bdpform">
    <h2 id="bdpTitle"></h2>
    <label>ชื่อโปรเจกต์<input id="bdpName" required maxlength="40" pattern=".*\\S.*"></label>
    <div class="bdpsec"><b>ขั้นตอน (คอลัมน์)</b><small>เรียงจากซ้ายไปขวา ขั้นตอนสุดท้ายนับเป็นงานที่เสร็จแล้ว</small>
      <ul id="bdpCols" class="bdplist"></ul><button type="button" class="sm" id="bdpAddCol">+ เพิ่มขั้นตอน</button></div>
    <div class="bdpsec"><b>ช่องข้อมูลเพิ่มในการ์ด</b><small>เช่น ผู้รับผิดชอบ งบประมาณ ลิงก์เอกสาร — ทุกการ์ดในโปรเจกต์นี้จะมีช่องเหล่านี้</small>
      <ul id="bdpFields" class="bdplist"></ul><button type="button" class="sm" id="bdpAddField">+ เพิ่มช่อง</button></div>
    <div class="btns"><button type="button" class="danger" id="bdpDel" style="margin-right:auto">ลบโปรเจกต์</button><button type="button" id="bdpCancel">ยกเลิก</button><button class="pri">บันทึก</button></div>
  </form>
</dialog>
`,
  init() {
    $('bdNew').onclick = () => bdOpen(-1);
    $('bdCancel').onclick = () => $('bddlg').close();
    $('bdProj').onchange = async e => { bd.cur = e.target.value; store.set('boardCur', bd.cur); try { bd.p = bdFromApi(await api('/board/projects/' + bd.cur)); } catch (err) { alert(err.message); } bdRender(); };
    $('bdProjEdit').onclick = () => bdpOpen(false);
    $('bdProjNew').onclick = () => bdpOpen(true);
    $('bdform').onsubmit = async e => {
      e.preventDefault();
      const p = P(), cs = p.cards, f = {};
      document.querySelectorAll('#bdFields [data-fid]').forEach(el => { const v = el.value.trim(); if (v) f[el.dataset.fid] = v; });
      let x = {title: $('bdName').value.trim(), desc: $('bdDesc').value.trim(), col: $('bdCol').value, pri: $('bdPri').value, due: $('bdWhen').value,
        color: (document.querySelector('#bddlg [name=bdColor]:checked') || {}).value || '',
        tags: [...new Set($('bdTags').value.split(/[,，]/).map(t => t.trim().replace(/^#/, '')).filter(Boolean))].slice(0, 8), f};
      try { x = bdCardFromApi(await api(`/board/projects/${p.id}/cards` + (bdEdit >= 0 ? '/' + cs[bdEdit].id : ''), bdEdit >= 0 ? 'PUT' : 'POST', bdCardBody(x))); }
      catch (err) { alert(err.message); return; }
      let at;
      if (bdEdit >= 0 && cs[bdEdit].col === x.col) { cs[bdEdit] = x; at = bdEdit; } // ขั้นตอนเดิม = คงตำแหน่งเดิม
      else { if (bdEdit >= 0) cs.splice(bdEdit, 1); cs.push(x); at = cs.length - 1; } // ใหม่/ย้ายขั้นตอน = ไปท้ายคอลัมน์
      $('bddlg').close(); bdRender(at);
    };
    const b = $('bdBoard');
    b.addEventListener('pointerdown', bdDown);
    b.addEventListener('keydown', bdKey);
    b.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      const cs = P().cards;
      if (t.dataset.bdadd) bdOpen(-1, t.dataset.bdadd);
      else if (t.dataset.bdedit) bdOpen(+t.dataset.bdedit);
      else if (t.dataset.bddel && await confirmDel(`ลบงาน "${cs[+t.dataset.bddel].title}"?`)) { try { await api(`/board/projects/${P().id}/cards/${cs[+t.dataset.bddel].id}`, 'DELETE'); } catch (err) { return alert(err.message); } cs.splice(+t.dataset.bddel, 1); bdRender(); }
    };
    // ตั้งค่าโปรเจกต์: พิมพ์ = แก้สำเนา, ปุ่ม = เพิ่ม/ลบ/สลับแถวแล้ววาดใหม่
    $('bdpform').oninput = e => {
      const t = e.target, d = bdDraft;
      if (t.dataset.cn) d.cols[+t.dataset.cn].name = t.value.trim();
      else if (t.dataset.fn) d.fields[+t.dataset.fn].name = t.value.trim();
    };
    $('bdpform').onchange = e => {
      const t = e.target, d = bdDraft;
      if (t.dataset.cc) { d.cols[+t.dataset.cc].color = t.value; t.closest('li').querySelector('.bddot').style.background = t.value || 'var(--line)'; }
      else if (t.dataset.ft) d.fields[+t.dataset.ft].type = t.value;
    };
    $('bdpform').onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      const d = bdDraft, ds = t.dataset, swap = (a, k, j) => { if (j >= 0 && j < a.length) [a[k], a[j]] = [a[j], a[k]]; };
      if (t.id === 'bdpAddCol') { d.cols.push({id: bdId(), name: '', color: ''}); bdpRows(); $('bdpCols').lastElementChild.querySelector('input').focus(); return; }
      if (t.id === 'bdpAddField') { d.fields.push({id: bdId(), name: '', type: 'text'}); bdpRows(); $('bdpFields').lastElementChild.querySelector('input').focus(); return; }
      if (t.id === 'bdpCancel') return $('bdpdlg').close();
      if (t.id === 'bdpDel') {
        const p = P();
        if (await confirmDel(`ลบโปรเจกต์ "${p.name}" และงานทั้งหมด ${p.cards.length} งาน? ย้อนกลับไม่ได้`)) {
          try { await api('/board/projects/' + p.id, 'DELETE'); } catch (err) { return alert(err.message); }
          bd.projects = bd.projects.filter(q => q.id !== p.id); bd.cur = bd.projects[0].id; $('bdpdlg').close(); $('bdProj').value = bd.cur; $('bdProj').onchange({target: $('bdProj')});
        }
        return;
      }
      if (ds.cup) swap(d.cols, +ds.cup, +ds.cup - 1); else if (ds.cdown) swap(d.cols, +ds.cdown, +ds.cdown + 1);
      else if (ds.fup) swap(d.fields, +ds.fup, +ds.fup - 1); else if (ds.fdown) swap(d.fields, +ds.fdown, +ds.fdown + 1);
      else if (ds.cdel) { if (d.cols.length < 2) return; d.cols.splice(+ds.cdel, 1); }
      else if (ds.fdel) d.fields.splice(+ds.fdel, 1);
      else return;
      bdpRows();
    };
    $('bdpform').onsubmit = bdpSave;
  },
  render() { bdLoad(); },
};
