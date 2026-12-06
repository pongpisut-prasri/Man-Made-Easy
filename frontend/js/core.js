// ส่วนกลาง: helper ที่ทุกเมนูใช้ + ทะเบียนเมนู (Pages) แต่ละเมนูลงทะเบียนตัวเองใน js/pages/*.js
const Pages = {};
const B = n => '฿' + Math.round(n).toLocaleString('th-TH');
const $ = id => document.getElementById(id);
const store = { // เบราว์เซอร์บางโหมด (เช่น data: URL) ห้ามใช้ localStorage — ข้อมูลจะไม่ถูกเก็บแต่หน้ายังใช้ได้
  get(k){ try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const esc = s => s.replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
// ถามยืนยันก่อนลบ: คืน Promise<boolean> (ปุ่ม Esc/ยกเลิก = false)
function confirmDel(msg){
  const d = $('cdlg'); $('cMsg').textContent = msg; d.returnValue = ''; d.showModal();
  return new Promise(r => d.addEventListener('close', () => r(d.returnValue === 'yes'), {once:true}));
}
const IC = {
  dl:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12"/><path d="M7 11l5 5 5-5"/><path d="M5 21h14"/></svg>',
  edit:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  del:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>',
};
// ปุ่มไอคอน: label ใช้เป็นทั้ง aria-label และ tooltip (ต้อง esc ก่อนส่งเข้ามาถ้ามีข้อความผู้ใช้)
const icBtn = (attrs, label, kind) => `<button class="ic ${kind}" ${attrs} aria-label="${label}" title="${label}">${IC[kind]}</button>`;
const colors = ['--c1','--c2','--c3','--c4','--c5','--c6'].map(c=>`var(${c})`);
const jget = async u => (await fetch(u, {signal: AbortSignal.timeout(8000)})).json();
// ---- circle chart ----
// items = [[ชื่อ, จำนวนเงิน, เปอร์เซ็นต์ (ไม่บังคับ)], ...] เรียงมากไปน้อยแล้ว
function drawDonut(svgId, legendId, items){
  const T = items.reduce((s,x)=>s+x[1],0), R = 56, C = 2*Math.PI*R; let off = 0;
  $(svgId).innerHTML = T ? items.map(([,v],i)=>{
    const len = v/T*C, s = `<circle cx="80" cy="80" r="${R}" fill="none" stroke="${colors[i]}" stroke-width="26" stroke-dasharray="${len} ${C-len}" stroke-dashoffset="${-off}"/>`;
    off += len; return s;
  }).join('') : '<circle cx="80" cy="80" r="56" fill="none" stroke="var(--line)" stroke-width="26"/>';
  $(legendId).innerHTML = T ? items.map(([n,v,p],i)=>`<li><i style="background:${colors[i]}"></i>${esc(n)}<span><b>${B(v)}</b><small>${(p ?? v/T*100).toFixed(1)}%</small></span></li>`).join('')
    : '<li class="note">เดือนนี้ไม่มีรายการ</li>';
  return T;
}
