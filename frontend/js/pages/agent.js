// เมนู "Agent Generate": HTML + CSS(โหลดจาก css/pages) + logic ของหน้านี้อยู่ในไฟล์นี้ที่เดียว ลงทะเบียนใน Pages (ดู js/core.js, js/shell.js)
// ชนิดส่วนประกอบที่ลากมาวางได้ + คำอธิบาย (w = ใช้ทำอะไร, e = ตัวอย่างข้อความ) แสดงในคู่มือและใต้หัวข้อของแต่ละส่วน

const SK_GUIDE = {
  Role: {w:'กำหนดว่า Agent เป็นใคร มีความเชี่ยวชาญอะไร เพื่อให้ตอบด้วยมุมมองและน้ำเสียงที่ถูกต้อง', e:'คุณคือ Software Engineer ที่เน้นโค้ดอ่านง่ายและทดสอบได้'},
  Purpose: {w:'บอกเป้าหมายของ skill นี้ — ทำไมถึงมีอยู่ และผลลัพธ์ที่ต้องการคืออะไร', e:'สรุปรายจ่ายรายสัปดาห์ให้ผู้ใช้เห็นว่าเงินหมดไปกับอะไร'},
  Description: {w:'อธิบายภาพรวมว่า skill ทำอะไร ใช้เมื่อไร และรับ/ให้ข้อมูลอะไร (ละเอียดกว่าคำอธิบายสั้นด้านบน)', e:'ใช้เมื่อผู้ใช้ขอรายงานการเงิน รับข้อมูลรายการเป็น CSV แล้วส่งตารางสรุป'},
  Rules: {w:'กฎที่ต้องทำตามหรือห้ามทำเสมอ เป็นข้อๆ เช่น ข้อจำกัด รูปแบบคำตอบ สิ่งต้องห้าม', e:'- ห้ามเดาตัวเลขที่ไม่มีในข้อมูล\n- ตอบเป็นภาษาไทยเสมอ'},
  Verification: {w:'วิธีตรวจว่างานเสร็จและถูกต้อง ก่อนส่งให้ผู้ใช้ เช่น เช็กลิสต์หรือคำสั่งทดสอบ', e:'- ยอดรวมตรงกับผลรวมรายการ\n- รันเทสต์แล้วผ่านทั้งหมด'},
  Steps: {w:'ขั้นตอนที่ Agent ต้องทำเรียงตามลำดับ ตั้งแต่เริ่มจนจบ', e:'1. อ่านไฟล์ข้อมูล\n2. จัดกลุ่มตามหมวด\n3. สรุปเป็นตาราง'},
  Examples: {w:'ตัวอย่างอินพุตและเอาต์พุตที่ถูกต้อง ช่วยให้ Agent เข้าใจรูปแบบที่คาดหวังได้ชัดกว่าคำอธิบาย', e:'อินพุต: "ค่าอาหาร 120" → เอาต์พุต: หมวด=อาหาร, จำนวน=120'},
  Notes: {w:'ข้อสังเกตเพิ่มเติม ข้อจำกัดที่ทราบ หรือลิงก์อ้างอิงที่ไม่เข้าหมวดอื่น', e:'ข้อมูลจากธนาคารอาจล่าช้า 1 วัน'},
};

const SK_TYPES = Object.keys(SK_GUIDE);

const ROLES = window.SKILL_ROLES || []; // มาจาก roles.js (ถ้าโหลดไม่ได้ จะไม่มี dropdown)

let skSecs = [{k:'Role', t:''}, {k:'Purpose', t:''}, {k:'Rules', t:''}]; // [{k:ชื่อหัวข้อ, t:เนื้อหา}] เรียงตามลำดับในไฟล์

const skVal = () => ({n: $('skName').value.trim(), d: $('skDesc').value.trim()}); // description เก็บหลายบรรทัดตามหลังบ้าน (backend trim ปลายอย่างเดียว)

// ต้องตรงกับ backend/src/services/agents.render.ts: ค่า frontmatter เป็น JSON string, ส่วนว่างไม่ถูกบันทึก/ไม่แสดง
const skText = () => { const {n, d} = skVal(), j = JSON.stringify;
  return `---
name: ${j(n || 'skill-name')}
description: ${j(d || 'อธิบายว่า skill ทำอะไรและใช้เมื่อไร')}
---
` + skSecs.filter(x => x.t.trim()).map(x => `
## ${x.k}

${x.t}${x.t.endsWith('\n') ? '' : '\n'}`).join(''); };

function skRender(){
  const {n} = skVal(), bad = n && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(n);
  $('skOut').textContent = skText();
  $('skMsg').textContent = bad ? 'ชื่อ skill ใช้ได้เฉพาะตัวพิมพ์เล็ก ตัวเลข และ - (ห้ามขึ้นต้น/ลงท้ายด้วย -)' : '';
  $('skDl').disabled = $('skCopy').disabled = !!bad; // ปุ่มบันทึกกดได้เสมอ แล้วบอกเหตุผลตอนกด
}

function skBlocks(){ // วาดกรอบส่วนประกอบใหม่ (เรียกเมื่อเพิ่ม/ลบ/สลับลำดับ ไม่เรียกตอนพิมพ์ เพื่อไม่ให้เสียโฟกัส)
  $('skZone').innerHTML = skSecs.length ? skSecs.map((x, i) => `<div class="skblk" data-i="${i}"><header draggable="true"><span class="grip" aria-hidden="true">⋮⋮</span>${esc(x.k)}<button type="button" class="sm danger" data-skdel="${i}" aria-label="ลบ ${esc(x.k)}">ลบ</button></header>${SK_GUIDE[x.k] ? `<p class="skhint">${esc(SK_GUIDE[x.k].w)}</p>` : ''}${x.k === 'Role' && ROLES.length ? `<select data-role="${i}" aria-label="เลือก Role"><option value="">เลือก Role สำเร็จรูป...</option>${ROLES.map(r => `<option${r.name === x.r ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select>` : ''}<textarea rows="3" data-i="${i}" placeholder="${esc(SK_GUIDE[x.k] ? 'เช่น ' + SK_GUIDE[x.k].e.replace(/\n/g, ' / ') : 'เนื้อหา (Markdown)')}">${esc(x.t)}</textarea></div>`).join('') : '<p class="empty">ลากส่วนประกอบมาวางที่นี่</p>';
  skRender();
}

function skMove(from, to){ const [m] = skSecs.splice(from, 1); skSecs.splice(to > from ? to - 1 : to, 0, m); }

let skills = [], skCur = ''; // skills = AgentSummary[] {id,name,description,sectionTypes}; skCur = id ที่กำลังแก้ ('' = ใหม่)

const skSaveFile = (name, text) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type:'text/markdown'})); a.download = name; a.click(); URL.revokeObjectURL(a.href); };

function skListRender(){
  $('skCount').textContent = skills.length ? `${skills.length} ตัว` : '';
  $('skList').innerHTML = skills.length ? skills.map((x, i) => `<div class="skcard${x.id === skCur ? ' on' : ''}"><b>${esc(x.name)}</b><p>${esc(x.description || '(ไม่มีคำอธิบาย)')}</p><small style="color:var(--muted)">${x.sectionTypes.map(esc).join(' · ') || 'ไม่มีส่วนประกอบ'}</small><span class="acts">${icBtn(`type="button" data-use="${i}"`, 'แก้ไข ' + esc(x.name), 'edit')}${icBtn(`type="button" data-dl="${i}"`, 'ดาวน์โหลด ' + esc(x.name), 'dl')}${icBtn(`data-skrm="${i}"`, 'ลบ ' + esc(x.name), 'del')}</span></div>`).join('') : ($('skQ').value.trim() ? '<p class="note">ไม่พบ Agent ที่ชื่อตรงกับคำค้น</p>' : '<p class="note">ยังไม่มี Agent ที่บันทึกไว้ สร้างด้านบนแล้วกด "บันทึกไว้ใช้"</p>');
}

async function skLoad(){ try { const q = $('skQ').value.trim(); skills = await api('/agents' + (q ? '?q=' + encodeURIComponent(q) : '')); skListRender(); } catch (e) { $('skCount').textContent = e.message; } }

const skOpen = (on = true, title = 'สร้าง Agent') => { if (!on) return $('skdlg').close(); $('skTitleTx').textContent = title; $('skMsg').textContent = ''; if (!$('skdlg').open) $('skdlg').showModal(); skRender(); };

// ทีม Agent = ไฟล์ SKILL.md ของหัวหน้าทีมที่อ้างถึง Agent ที่บันทึกไว้
// shortcut: เก็บใน localStorage ของเบราว์เซอร์นี้เท่านั้น ย้ายไปหลังบ้านเมื่ออยากใช้ข้ามเครื่อง
let teams = store.get('agentTeams') || [], tmCur = -1, tmAll = []; // teams = [{name, desc, how, ids}]; tmAll = Agent ทั้งหมด (ไม่กรองตามคำค้น)

const tmMembers = ids => tmAll.filter(a => ids.includes(a.id));
const tmText = t => `---
name: ${JSON.stringify(t.name || 'team-name')}
description: ${JSON.stringify(t.desc || 'อธิบายว่าทีมนี้ทำอะไรและใช้เมื่อไร')}
---

## Role

คุณคือหัวหน้าทีม แบ่งงานให้สมาชิกตามความถนัด แล้วตรวจและรวมผลลัพธ์

## Members

${tmMembers(t.ids).map(a => `- **${a.name}**: ${(a.description || '').replace(/\s+/g, ' ')}`).join('\n') || '- (ยังไม่ได้เลือกสมาชิก)'}

## Steps

${t.how || '1. แตกงานเป็นส่วนย่อย\n2. มอบแต่ละส่วนให้สมาชิกที่เหมาะที่สุด\n3. ตรวจผลและสรุปรวม'}
`;
const tmForm = () => ({name: $('tmName').value.trim(), desc: $('tmDesc').value.trim(), how: $('tmHow').value.trim(), ids: [...$('tmPick').querySelectorAll('input:checked')].map(x => x.value)});
const tmPreview = () => { $('tmOut').textContent = tmText(tmForm()); $('tmMsg').textContent = ''; };

function tmListRender(){
  $('tmCount').textContent = teams.length ? `${teams.length} ทีม` : '';
  $('tmList').innerHTML = teams.length ? teams.map((t, i) => `<div class="skcard"><b>${esc(t.name)}</b><p>${esc(t.desc)}</p><small style="color:var(--muted)">${tmMembers(t.ids).map(a => esc(a.name)).join(' · ') || 'ไม่พบสมาชิก'}</small><span class="acts">${icBtn(`type="button" data-use="${i}"`, 'แก้ไข ' + esc(t.name), 'edit')}${icBtn(`type="button" data-dl="${i}"`, 'ดาวน์โหลด ' + esc(t.name), 'dl')}${icBtn(`type="button" data-tmrm="${i}"`, 'ลบ ' + esc(t.name), 'del')}</span></div>`).join('') : '<p class="note">ยังไม่มีทีม กด "+ สร้างทีม" แล้วเลือก Agent ที่บันทึกไว้</p>';
}

async function tmLoad(){ try { tmAll = await api('/agents'); tmListRender(); } catch (e) { $('tmCount').textContent = e.message; } }

function tmOpen(i){
  tmCur = i;
  const t = teams[i] || {name:'', desc:'', how:'', ids:[]};
  $('tmTitle').textContent = i < 0 ? 'สร้างทีม Agent' : 'แก้ไขทีม: ' + t.name;
  $('tmName').value = t.name; $('tmDesc').value = t.desc; $('tmHow').value = t.how;
  $('tmPick').innerHTML = tmAll.length ? tmAll.map(a => `<label><input type="checkbox" value="${esc(a.id)}"${t.ids.includes(a.id) ? ' checked' : ''}> ${esc(a.name)}</label>`).join('') : '<p class="note" style="margin:0">ยังไม่มี Agent ให้สร้าง Agent ก่อน</p>';
  tmPreview(); $('tmdlg').showModal();
}

Pages.agent = {
  nav: {label: "Agent Generate", icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/></svg>'},
  html: `
    <h1>Agent Generate</h1>
    <p class="sub">สร้างไฟล์ <code>SKILL.md</code> สำหรับ Agent: กรอกรายละเอียด ระบบประกอบไฟล์ให้ แล้วคัดลอกหรือดาวน์โหลด</p>
    <div class="tabs" id="agTabs" role="tablist" aria-label="เมนูย่อย Agent">
      <button type="button" role="tab" id="agTab-agents" data-k="agents" aria-controls="agPane-agents" aria-selected="true">Agent</button>
      <button type="button" role="tab" id="agTab-teams" data-k="teams" aria-controls="agPane-teams" aria-selected="false">Agent Team</button>
    </div>
    <div id="agPane-agents" role="tabpanel" aria-labelledby="agTab-agents">
    <h2 class="sec" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">Agent ที่สร้างไว้ <span class="acts"><span id="skCount" class="note" style="margin:0"></span><button type="button" class="pri" id="skNew">+ สร้าง Agent</button></span></h2>
    <div class="sksearch"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8"/></svg><input type="search" id="skQ" maxlength="64" placeholder="ค้นหาชื่อ Agent" aria-label="ค้นหาชื่อ Agent" autocomplete="off"></div>
    <div class="skgrid" id="skList"></div>
    </div>
    <div id="agPane-teams" role="tabpanel" aria-labelledby="agTab-teams" hidden>
    <h2 class="sec" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">ทีม Agent <span class="acts"><span id="tmCount" class="note" style="margin:0"></span><button type="button" class="pri" id="tmNew">+ สร้างทีม</button></span></h2>
    <div class="skgrid" id="tmList"></div>
    </div>
    <dialog id="tmdlg" aria-labelledby="tmTitle">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px"><h2 id="tmTitle" style="font-size:18px">สร้างทีม Agent</h2><button type="button" id="tmClose">ปิด</button></div>
    <div class="agwrap">
      <div class="card agform">
        <label>ชื่อทีม (ตัวพิมพ์เล็ก ตัวเลข และ - เท่านั้น)<input id="tmName" maxlength="64" placeholder="เช่น release-team" autocomplete="off"></label>
        <label>คำอธิบาย (ทีมนี้ทำอะไร และใช้เมื่อไร)<textarea id="tmDesc" rows="2" maxlength="1024"></textarea></label>
        <div><div class="skhd">สมาชิก (เลือกอย่างน้อย 2)</div><div class="tmpick" id="tmPick"></div></div>
        <label>วิธีทำงานร่วมกัน (ไม่บังคับ)<textarea id="tmHow" rows="4" placeholder="เช่น ให้ planner วางแผนก่อน แล้ว developer ลงมือ"></textarea></label>
      </div>
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px"><b>ตัวอย่าง SKILL.md ของทีม</b><span class="acts"><button type="button" id="tmSave">บันทึกทีม</button><button type="button" class="pri" id="tmDl">ดาวน์โหลด</button></span></div>
        <p class="note" id="tmMsg" role="status" style="margin:0 0 8px"></p>
        <pre id="tmOut" class="skout"></pre>
      </div>
    </div>
    </dialog>
    <dialog id="skdlg" aria-labelledby="skTitle">
    <h2 id="skTitle" style="display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:18px;margin-bottom:12px"><span id="skTitleTx">สร้าง Agent</span> <button type="button" id="skClose">ปิด</button></h2>
    <div class="agwrap">
      <div class="card agform">
        <label>ชื่อ skill (ตัวพิมพ์เล็ก ตัวเลข และ - เท่านั้น)<input id="skName" maxlength="64" placeholder="เช่น weekly-report" autocomplete="off"></label>
        <label>คำอธิบาย (บอกว่าทำอะไร และใช้เมื่อไร)<textarea id="skDesc" rows="3" maxlength="1024" placeholder="เช่น สรุปรายจ่ายรายสัปดาห์ ใช้เมื่อผู้ใช้ขอรายงานการเงิน"></textarea></label>
        <div><div class="skhd">ส่วนประกอบ (ลากไปวางในกรอบด้านล่าง หรือกดเพื่อเพิ่ม)</div><div class="skpal" id="skPal"></div></div>
        <div class="skzone" id="skZone" aria-label="รายการส่วนประกอบของ SKILL.md"></div>
      </div>
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px"><b>ตัวอย่าง SKILL.md</b><span class="acts"><button type="button" id="skSave">บันทึกไว้ใช้</button><button type="button" id="skCopy">คัดลอก</button><button type="button" class="pri" id="skDl">ดาวน์โหลด</button></span></div>
        <p class="note" id="skMsg" role="status" style="margin:0 0 8px"></p>
        <pre id="skOut" class="skout" style="margin-bottom:10px"></pre>
        <details class="skguide"><summary>คู่มือ: แต่ละส่วนประกอบใช้ทำอะไร</summary><dl id="skGuide"></dl></details>
      </div>
    </div>
    </dialog>
`,
  init() { // ผูกอีเวนต์ครั้งเดียวหลังหน้าถูกสร้างใน DOM
    $('skPal').innerHTML = SK_TYPES.map(t => `<button type="button" draggable="true" data-t="${t}" title="${esc(SK_GUIDE[t].w)}">+ ${t}</button>`).join('');
    $('skGuide').innerHTML = SK_TYPES.map(t => `<div><dt>${t}</dt><dd>${esc(SK_GUIDE[t].w)}<i>ตัวอย่าง: ${esc(SK_GUIDE[t].e).replace(/\n/g, ' · ')}</i></dd></div>`).join('');
    $('skPal').onclick = e => { const b = e.target.closest('button[data-t]'); if (b) { skSecs.push({k:b.dataset.t, t:''}); skBlocks(); } };
    $('skPal').ondragstart = e => { const b = e.target.closest('button[data-t]'); if (b) e.dataTransfer.setData('text/plain', 'new:' + b.dataset.t); };
    const zone = $('skZone');
    zone.ondragstart = e => { const h = e.target.closest('header'); if (!h) return; const blk = h.parentElement; e.dataTransfer.setData('text/plain', 'move:' + blk.dataset.i); setTimeout(() => blk.classList.add('drag'), 0); };
    zone.ondragend = () => { zone.classList.remove('over'); zone.querySelectorAll('.drag,.tgt').forEach(x => x.classList.remove('drag', 'tgt')); };
    zone.ondragover = e => { e.preventDefault(); zone.classList.add('over'); zone.querySelectorAll('.tgt').forEach(x => x.classList.remove('tgt')); const b = e.target.closest('.skblk'); if (b) b.classList.add('tgt'); };
    zone.ondragleave = e => { if (!zone.contains(e.relatedTarget)) { zone.classList.remove('over'); zone.querySelectorAll('.tgt').forEach(x => x.classList.remove('tgt')); } };
    zone.ondrop = e => {
      e.preventDefault(); const [kind, v] = e.dataTransfer.getData('text/plain').split(':'), b = e.target.closest('.skblk'), to = b ? +b.dataset.i : skSecs.length;
      zone.ondragend();
      if (kind === 'new' && SK_TYPES.includes(v)) skSecs.splice(to, 0, {k:v, t:''});
      else if (kind === 'move' && skSecs[+v]) skMove(+v, to);
      else return;
      skBlocks();
    };
    zone.oninput = e => { const t = e.target.closest('textarea'); if (t) { skSecs[+t.dataset.i].t = t.value; skRender(); } };
    zone.onchange = e => { const sel = e.target.closest('select[data-role]'); if (!sel) return; const x = skSecs[+sel.dataset.role], r = ROLES.find(r => r.name === sel.value); x.r = r ? r.name : ''; if (r) x.t = r.desc; skBlocks(); };
    zone.onclick = e => { const b = e.target.closest("[data-skdel]"); if (b) { skSecs.splice(+b.dataset.skdel, 1); skBlocks(); } };
    $('skDesc').oninput = skRender;
    $('skName').oninput = e => { const el = e.target, at = el.selectionStart; el.value = el.value.toLowerCase().replace(/[ _]/g, '-'); el.setSelectionRange(at, at); skRender(); }; // ตัวใหญ่/เว้นวรรคแปลงให้เอง
    $('skCopy').onclick = async () => { try { await navigator.clipboard.writeText(skText()); $('skMsg').textContent = 'คัดลอกแล้ว'; } catch { $('skMsg').textContent = 'คัดลอกไม่ได้ ให้ลากเลือกข้อความแล้วคัดลอกเอง'; } };
    $('skDl').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([skText()], {type:'text/markdown'})); a.download = 'SKILL.md'; a.click(); URL.revokeObjectURL(a.href); };
    skBlocks();
    $('agTabs').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      $('agTabs').querySelectorAll('button').forEach(x => { x.setAttribute('aria-selected', x === b); $('agPane-' + x.dataset.k).hidden = x !== b; });
      this.render();
    };
    const tmCheck = () => { // คืนข้อมูลทีมเมื่อครบ ไม่ครบแสดงเหตุผลแล้วคืน null
      const t = tmForm(), bad = !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(t.name) ? 'ตั้งชื่อทีมด้วย a-z, 0-9 และ - ก่อน' : !t.desc ? 'กรอกคำอธิบายก่อน' : t.ids.length < 2 ? 'เลือกสมาชิกอย่างน้อย 2 ตัว' : '';
      $('tmMsg').textContent = bad; return bad ? null : t;
    };
    $('tmNew').onclick = async () => { await tmLoad(); tmOpen(-1); };
    $('tmClose').onclick = () => $('tmdlg').close();
    $('tmName').oninput = e => { const el = e.target, at = el.selectionStart; el.value = el.value.toLowerCase().replace(/[ _]/g, '-'); el.setSelectionRange(at, at); tmPreview(); };
    $('tmDesc').oninput = $('tmHow').oninput = $('tmPick').onchange = tmPreview;
    $('tmSave').onclick = () => {
      const t = tmCheck(); if (!t) return;
      if (teams.some((x, i) => x.name === t.name && i !== tmCur)) { $('tmMsg').textContent = 'มีทีมชื่อนี้แล้ว'; return; }
      if (tmCur < 0) tmCur = teams.push(t) - 1; else teams[tmCur] = t;
      store.set('agentTeams', teams); tmListRender(); $('tmMsg').textContent = 'บันทึกแล้ว';
    };
    $('tmDl').onclick = () => { const t = tmCheck(); if (t) skSaveFile('SKILL.md', tmText(t)); };
    $('tmList').onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      const i = +(b.dataset.use ?? b.dataset.dl ?? b.dataset.tmrm), t = teams[i]; if (!t) return;
      if (b.dataset.use) tmOpen(i);
      else if (b.dataset.dl) skSaveFile('SKILL.md', tmText(t));
      else if (await confirmDel(`ลบทีม "${t.name}"?`)) { teams.splice(i, 1); store.set('agentTeams', teams); tmListRender(); }
    };
    let skT; $('skQ').oninput = () => { clearTimeout(skT); skT = setTimeout(skLoad, 300); }; // error (เช่น 422) แสดงที่ #skCount ผ่าน skLoad
    $('skNew').onclick = () => { $('skName').value = $('skDesc').value = ''; skSecs = [{k:'Role', t:''}, {k:'Purpose', t:''}, {k:'Rules', t:''}]; skCur = ''; skBlocks(); skListRender(); skOpen(); };
    $('skClose').onclick = () => skOpen(false);
    $('skSave').onclick = async () => {
      const {n, d} = skVal(); if (!n) { $('skMsg').textContent = 'กรอกชื่อ skill ก่อนบันทึก'; $('skName').focus(); return; }
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(n)) { skRender(); $('skName').focus(); return; }
      if (!d) { $('skMsg').textContent = 'กรอกคำอธิบายก่อนบันทึก'; $('skDesc').focus(); return; }
      const sections = skSecs.filter(x => x.t.trim()).map(x => ({type: x.k, body: x.t})); // หลังบ้านไม่รับส่วนที่ว่าง
      if (sections.length > 8) { $('skMsg').textContent = 'ใส่ได้สูงสุด 8 ส่วน'; return; }
      if (new Set(sections.map(x => x.type)).size < sections.length) { $('skMsg').textContent = 'มีส่วนประกอบชนิดเดียวกันซ้ำ ให้รวมเป็นอันเดียวก่อนบันทึก'; return; }
      const body = {name: n, description: d, sections};
      const id = skCur || (skills.find(x => x.name === n) || {}).id; // ชื่อซ้ำ = เขียนทับตัวเดิม
      try {
        const a = await api(id ? '/agents/' + id : '/agents', id ? 'PUT' : 'POST', body);
        skCur = a.id; await skLoad(); tmLoad(); $('skMsg').textContent = id ? 'อัปเดตแล้ว' : 'บันทึกแล้ว';
      } catch (e) { $('skMsg').textContent = e.message; }
    };
    $('skList').onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      const i = +(b.dataset.use ?? b.dataset.dl ?? b.dataset.skrm), x = skills[i]; if (!x) return;
      try {
        if (b.dataset.use) { const a = await api('/agents/' + x.id); $('skName').value = a.name; $('skDesc').value = a.description; skSecs = a.sections.map(s => ({k: s.type, t: s.body})); skCur = a.id; skBlocks(); skListRender(); skOpen(true, 'แก้ไข Agent: ' + a.name); }
        else if (b.dataset.dl) skSaveFile('SKILL.md', await api('/agents/' + x.id + '/skill'));
        else if (b.dataset.skrm && await confirmDel(`ลบ "${x.name}"?`)) { await api('/agents/' + x.id, 'DELETE'); if (skCur === x.id) skCur = ''; await skLoad(); tmLoad(); }
      } catch (err) { alert(err.message); }
    };
  },
  render() { // เรียกทุกครั้งที่เปิดเมนูนี้
    $('agPane-teams').hidden ? skLoad() : tmLoad();
  },
};
