// เมนู "เป้าหมาย": HTML + CSS(โหลดจาก css/pages) + logic ของหน้านี้อยู่ในไฟล์นี้ที่เดียว ลงทะเบียนใน Pages (ดู js/core.js, js/shell.js)
const FREQ = {daily:{n:'รายวัน', r:'ทุกวัน'}, weekly:{n:'รายสัปดาห์', r:'ทุกสัปดาห์ (เริ่มวันจันทร์)'}, monthly:{n:'รายเดือน', r:'ทุกเดือน'}, none:{n:'ไม่มีกำหนด'}};

// ข้อมูลมาจาก API /goals ทั้งหมด (รีเซ็ตรอบของ To-do ทำที่หลังบ้าน)
let goals = [], cur = 0, dragFrom = -1, dragParent, onText = null;

// เรียก API แล้วแสดงข้อผิดพลาด; คืน undefined ถ้าล้มเหลว
async function act(path, method, body){
  try { return (await api(path, method, body)) ?? true; } catch (e) { alert(e.message); }
}
// แทน Goal ที่ได้จาก API กลับเข้ารายการ
const putGoal = g => { const i = goals.findIndex(x => x.id === g?.id); if (i >= 0) goals[i] = g; renderPlans(); };

async function loadPlans(keepId){
  try { goals = await api('/goals'); } catch (e) { $('pDetail').innerHTML = `<div class="card"><p class="note">${esc(e.message)}</p></div>`; return; }
  const i = goals.findIndex(g => g.id === keepId); if (i >= 0) cur = i;
  renderPlans();
}

function renderPlans(){
  cur = Math.max(0, Math.min(cur, goals.length - 1));
  $('pChips').innerHTML = goals.map((p,i)=>`<button role="tab" class="chip" aria-selected="${i===cur}" data-c="${i}">${esc(p.name)}</button>`).join('')
    + '<button class="chip add" data-new="1">+ สร้างเป้าหมายใหม่</button>';
  const p = goals[cur];
  if (!p) { $('pDetail').innerHTML = '<div class="card"><p class="note">ยังไม่มีเป้าหมาย กด "+ สร้างเป้าหมายใหม่" เพื่อเริ่มต้น</p></div>'; return; }
  const todo = p.type === 'todo', u = todo ? 'รายการ' : 'ขั้นตอน', {done, total, percent: pct} = p.progress;
  $('pDetail').innerHTML = `<div class="card">
    <h2 class="sec" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:0"><span>${esc(p.name)} <span class="tag">${todo ? 'To-do · ' + FREQ[p.freq].n : 'Workflow'}</span>${p.done ? ' <span class="tag done">✓ เสร็จครบแล้ว</span>' : ''}</span>
      <span class="acts">${icBtn('data-act="rename"','เปลี่ยนชื่อเป้าหมาย','edit')}${icBtn('data-act="delplan"','ลบเป้าหมาย','del')}</span></h2>
    <p class="note">เสร็จแล้ว ${done} จาก ${total} ${u} (${pct}%)</p>
    <div class="bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="ความคืบหน้า"><i style="width:${pct}%"></i></div>
    <p class="note" style="margin:16px 0 8px">${todo ? `ติ๊กเมื่อทำเสร็จแล้ว • ${p.freq === 'none' ? 'ไม่รีเซ็ตอัตโนมัติ' : 'รีเซ็ตอัตโนมัติ' + FREQ[p.freq].r}` : 'ลากการ์ดเพื่อเรียงลำดับขั้นตอน'}</p>
    <div id="steps" class="${todo ? '' : 'cards'}">${p.steps.map((s,i)=>`<div class="step ${s.done?'done':''} ${!todo && s.id===p.currentStepId?'current':''} ${todo?'todo':''}" ${todo?'':'draggable="true"'} data-i="${i}" data-id="${s.id}">
      <div class="srow">
        ${todo ? '' : `<span class="num">${i+1}</span>`}
        <input type="checkbox" data-act="toggle" ${s.done?'checked':''} aria-label="เสร็จแล้ว: ${esc(s.title)}">
        <span class="t">${esc(s.title)}${!todo && s.id === p.currentStepId ? ' <span class="tag doing">ขั้นตอนปัจจุบัน</span>' : ''}${s.subSteps.length ? ` <small class="cnt">(${s.subProgress.done}/${s.subProgress.total})</small>` : ''}</span>
        <span class="acts"><button data-act="sadd" aria-label="เพิ่มขั้นตอนย่อยใน ${esc(s.title)}">+ ย่อย</button>${icBtn('data-act="edit"','แก้ไข '+esc(s.title),'edit')}${icBtn('data-act="del"','ลบ '+esc(s.title),'del')}</span>
      </div>
      ${s.subSteps.length ? `<div class="subs">${s.subSteps.map((x,j)=>`<div class="ssub ${x.done?'done':''}" draggable="true" data-sid="${x.id}" data-j="${j}">
        <input type="checkbox" data-act="stoggle" ${x.done?'checked':''} aria-label="เสร็จแล้ว: ${esc(x.title)}">
        <span class="t">${esc(x.title)}</span>
        <span class="acts"><button data-act="sup" ${j?'':'disabled'} aria-label="เลื่อนขึ้น ${esc(x.title)}">↑</button><button data-act="sdown" ${j<s.subSteps.length-1?'':'disabled'} aria-label="เลื่อนลง ${esc(x.title)}">↓</button>${icBtn('data-act="sedit"','แก้ไข '+esc(x.title),'edit')}${icBtn('data-act="sdel"','ลบ '+esc(x.title),'del')}</span>
      </div>`).join('')}</div>` : ''}
    </div>`).join('') || `<p class="note">ยังไม่มี${u}</p>`}</div>
    <button class="pri" data-act="add" style="margin-top:6px">+ เพิ่ม${u}</button>
  </div>`;
}

// o.type: แสดงตัวเลือกรูปแบบ (ตอนสร้างเป้าหมาย) / o.freq: แสดงตัวเลือกความถี่ของ To-do พร้อมค่าเริ่มต้น

let askOpt = {};

const syncFreq = () => { $('pFreqWrap').hidden = !(askOpt.freq || (askOpt.type && document.querySelector('input[name=ptype]:checked').value === 'todo')); };

function ask(title, value, cb, o = {}){
  askOpt = o;
  $('pDlgTitle').textContent = title; $('pText').value = value; onText = cb; $('pTypeWrap').hidden = !o.type;
  if (o.type) document.querySelector('input[name=ptype][value=todo]').checked = true;
  document.querySelector(`input[name=pfreq][value=${o.freq || 'daily'}]`).checked = true;
  syncFreq(); $('pdlg').showModal();
}

// parentStepId = เรียงขั้นตอนย่อยของขั้นนั้น; ไม่ส่ง = เรียงขั้นตอนหลัก
const move = async (from, to, parentStepId) => {
  const p = goals[cur], list = parentStepId ? p.steps.find(s => s.id === parentStepId).subSteps : p.steps;
  const ids = list.map(s => s.id); ids.splice(to, 0, ids.splice(from, 1)[0]);
  putGoal(await act(`/goals/${p.id}/steps/order`, 'PUT', {stepIds: ids, parentStepId}));
};

// ลากวาง (HTML5 drag & drop) ใช้ไม่ได้บนจอสัมผัสส่วนใหญ่ — ขั้นตอนย่อยมีปุ่ม ↑↓ ด้วย
// แถวที่วางได้: ลากขั้นตอนหลัก = .step ใดก็ได้, ลากขั้นย่อย = .ssub ใต้ขั้นหลักเดียวกันเท่านั้น
const dropRow = e => {
  const row = e.target.closest?.(dragParent ? '.ssub' : '.step');
  return row && (!dragParent || row.closest('.step').dataset.id === dragParent) ? row : null;
};

Pages.plan = {
  nav: {label: "เป้าหมาย", icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/></svg>'},
  html: `
    <h1>เป้าหมาย</h1>
    <p class="sub">สร้างเป้าหมายของคุณเอง เลือกเป็นรายการ To-do หรือขั้นตอนแบบ Workflow</p>
    <div class="chips" id="pChips" role="tablist" aria-label="เป้าหมายของฉัน"></div>
    <div id="pDetail"></div>
`,
  dialogs: `
<dialog id="pdlg">
  <form id="pform">
    <h2 id="pDlgTitle"></h2>
    <label>ชื่อ<input id="pText" required maxlength="80"></label>
    <fieldset id="pTypeWrap">
      <legend>รูปแบบเป้าหมาย</legend>
      <label class="opt"><input type="radio" name="ptype" value="todo" checked><span><b>To-do</b><small>รายการสิ่งที่ต้องทำ ติ๊กเมื่อเสร็จ ไม่มีลำดับ มีขั้นตอนย่อยได้</small></span></label>
      <label class="opt"><input type="radio" name="ptype" value="steps"><span><b>Step / Workflow</b><small>ขั้นตอนเรียงลำดับ ลากสลับได้ และมีขั้นตอนย่อย</small></span></label>
    </fieldset>
    <fieldset id="pFreqWrap" class="seg">
      <legend>ทำซ้ำ (รายการจะรีเซ็ตเป็นยังไม่เสร็จเมื่อขึ้นรอบใหม่ ยกเว้น "ไม่มีกำหนด")</legend>
      <label class="opt"><input type="radio" name="pfreq" value="daily" checked><span><b>รายวัน</b></span></label>
      <label class="opt"><input type="radio" name="pfreq" value="weekly"><span><b>รายสัปดาห์</b></span></label>
      <label class="opt"><input type="radio" name="pfreq" value="monthly"><span><b>รายเดือน</b></span></label>
      <label class="opt"><input type="radio" name="pfreq" value="none"><span><b>ไม่มีกำหนด</b></span></label>
    </fieldset>
    <div class="btns"><button type="button" id="pCancel">ยกเลิก</button><button class="pri">บันทึก</button></div>
  </form>
</dialog>
`,
  init() { // ผูกอีเวนต์ครั้งเดียวหลังหน้าถูกสร้างใน DOM
    document.querySelectorAll('input[name=ptype]').forEach(r => r.onchange = syncFreq);
    $('pCancel').onclick = () => $('pdlg').close();
    $('pform').onsubmit = async e => {
      e.preventDefault(); $('pdlg').close();
      await onText($('pText').value.trim(), document.querySelector('input[name=ptype]:checked').value, document.querySelector('input[name=pfreq]:checked').value);
    };
    $('pChips').onclick = e => {
      const t = e.target;
      if (t.dataset.c) { cur = +t.dataset.c; renderPlans(); }
      if (t.dataset.new) ask('สร้างเป้าหมายใหม่', '', async (name, type, freq) => {
        const g = await act('/goals', 'POST', type === 'todo' ? {name, type, freq} : {name, type});
        if (g && g !== true) { goals.push(g); cur = goals.length - 1; } renderPlans();
      }, {type:true});
    };
    $('pDetail').onclick = async e => {
      const t = e.target.closest('[data-act]'), p = goals[cur]; if (!t || !p) return;
      const a = t.dataset.act, row = t.closest('.step'), s = row && p.steps.find(x => x.id === row.dataset.id), sub = t.closest('.ssub');
      const sx = sub && s && s.subSteps.find(x => x.id === sub.dataset.sid), base = `/goals/${p.id}/steps/`;
      if (a === 'add') ask(p.type === 'todo' ? 'เพิ่มรายการ' : 'เพิ่มขั้นตอน', '', async title => putGoal(await act(`/goals/${p.id}/steps`, 'POST', {title})));
      if (a === 'rename') ask('เปลี่ยนชื่อเป้าหมาย', p.name, async (name, _t, freq) => {
        putGoal(await act('/goals/' + p.id, 'PUT', p.type === 'todo' ? {name, freq} : {name}));
      }, {freq: p.type === 'todo' ? p.freq : null});
      if (a === 'delplan' && await confirmDel(`ลบเป้าหมาย "${p.name}" และทุกขั้นตอนในนั้น?`) && await act('/goals/' + p.id, 'DELETE')) { goals.splice(cur, 1); cur = Math.max(0, cur - 1); renderPlans(); }
      if (a === 'edit') ask(p.type === 'todo' ? 'แก้ไขรายการ' : 'แก้ไขขั้นตอน', s.title, async title => putGoal(await act(base + s.id, 'PUT', {title})));
      if (a === 'del' && await confirmDel(`ลบ "${s.title}"?`)) putGoal(await act(base + s.id, 'DELETE'));
      if (a === 'sadd') ask('เพิ่มขั้นตอนย่อย', '', async title => putGoal(await act(`/goals/${p.id}/steps`, 'POST', {title, parentStepId: s.id})));
      if (a === 'sedit') ask('แก้ไขขั้นตอนย่อย', sx.title, async title => putGoal(await act(base + sx.id, 'PUT', {title})));
      if (a === 'sup' || a === 'sdown') {
        const j = s.subSteps.indexOf(sx);
        await move(j, j + (a === 'sup' ? -1 : 1), s.id);
        const moved = $('pDetail').querySelector(`.ssub[data-sid="${sx.id}"]`); // render ใหม่แล้ว คืน focus ให้คีย์บอร์ด
        (moved?.querySelector(`[data-act=${a}]:not(:disabled)`) || moved?.querySelector('button:not(:disabled)'))?.focus();
      }
      if (a === 'sdel' && await confirmDel(`ลบ "${sx.title}"?`)) putGoal(await act(base + sx.id, 'DELETE'));
    };
    $('pDetail').onchange = async e => {
      const a = e.target.dataset.act, p = goals[cur];
      const el = a === 'toggle' ? e.target.closest('.step') : e.target.closest('.ssub'); if (!el || !(a === 'toggle' || a === 'stoggle')) return;
      const id = a === 'toggle' ? el.dataset.id : el.dataset.sid;
      putGoal(await act(`/goals/${p.id}/steps/${id}`, 'PUT', {done: e.target.checked}));
    };
    $('pDetail').ondragstart = e => {
      const row = e.target.closest?.('.ssub, .step[draggable]'); if (!row) return;
      dragParent = row.matches('.ssub') ? row.closest('.step').dataset.id : undefined;
      dragFrom = +(dragParent ? row.dataset.j : row.dataset.i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragFrom);
      row.classList.add('dragging');
    };
    $('pDetail').ondragover = e => {
      const row = dropRow(e); if (dragFrom < 0 || !row) return;
      e.preventDefault();
      document.querySelectorAll('.step.over, .ssub.over').forEach(x => x.classList.remove('over'));
      row.classList.add('over');
    };
    $('pDetail').ondrop = e => {
      const row = dropRow(e); if (dragFrom < 0 || !row) return;
      e.preventDefault(); const from = dragFrom, to = +(dragParent ? row.dataset.j : row.dataset.i); dragFrom = -1;
      if (to !== from) move(from, to, dragParent); else renderPlans();
    };
    $('pDetail').ondragend = () => { dragFrom = -1; renderPlans(); };
  },
  render() { // เรียกทุกครั้งที่เปิดเมนูนี้
    loadPlans(goals[cur]?.id);
  },
};
