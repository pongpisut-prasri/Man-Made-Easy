// เปลือกแอป: สร้างเมนู/หน้าจากทะเบียน Pages, สลับหน้า แล้วเรียก render() ของหน้านั้น + ไซด์บาร์ ธีม โปรไฟล์
// รายการเมนูซ้าย: สลับลำดับ = ย้ายบรรทัด, ซ่อน/แสดง = on:false/true (เพิ่มเมนูใหม่ = เพิ่มไฟล์ใน js/pages + แท็ก script + เพิ่มบรรทัดที่นี่)
const MENU = [
  { id: 'agent', on: true },
  { id: 'lyfta', on: true },
  { id: 'plan', on: true },
  { id: 'finance', on: true },
  { id: 'inprogress', on: true },
  { id: 'board', on: true },
  { id: 'memo', on: true },
  { id: 'excel', on: false }


  // {id:'asset',   on:true},
  // {id:'news',    on:true},
  // {id:'trend',   on:true},

  // {id:'sp',      on:true},
];
const ORDER = MENU.filter(m => m.on && Pages[m.id]).map(m => m.id);
let current = '';
function show(name){
  current = name;
  document.querySelectorAll('#mainnav a').forEach(a => a.dataset.page === name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  ORDER.forEach(n => $('page-' + n).hidden = n !== name);
  Pages[name].render && Pages[name].render();
}
function mount(){
  $('mainnav').innerHTML = ORDER.map(n => `<a href="#" data-page="${n}">${Pages[n].nav.icon}<span>${Pages[n].nav.label}</span></a>`).join('');
  $('view').innerHTML = ORDER.map(n => `<div id="page-${n}" hidden>${Pages[n].html}</div>`).join('');
  $('dialogs').insertAdjacentHTML('beforeend', ORDER.map(n => Pages[n].dialogs || '').join(''));
  ORDER.forEach(n => Pages[n].init && Pages[n].init()); // ผูกอีเวนต์ของทุกหน้า (ยังไม่วาดข้อมูล)
  $('mainnav').onclick = e => { const a = e.target.closest('a'); if (a) { e.preventDefault(); show(a.dataset.page); } };
}
function initShell(){
  const mobile = matchMedia('(max-width:700px)'); // ต้องตรงกับ breakpoint ใน layout.css
  function setMin(v){
    document.body.classList.toggle('min', v && !mobile.matches); store.set('sidemin', v); // จอมือถือไม่ใช้โหมดย่อ
    $('sideTog').setAttribute('aria-expanded', !v); $('sideTog').title = v ? 'ขยายเมนู' : 'ย่อเมนู';
  }
  $('sideTog').onclick = () => setMin(!document.body.classList.contains('min'));
  setMin(!!store.get('sidemin'));
  // เมนูบนมือถือ: ระหว่างเปิด ส่วนอื่นของหน้ากดและโฟกัสไม่ได้
  const setNav = open => {
    document.body.classList.toggle('nav-open', open); $('navOpen').setAttribute('aria-expanded', open);
    [document.querySelector('main'), document.querySelector('.themes'), $('navOpen')].forEach(el => el.inert = open);
  };
  const closeNav = () => { if (document.body.classList.contains('nav-open')) { setNav(false); $('navOpen').focus(); } };
  $('navOpen').onclick = () => { setNav(true); document.querySelector('#mainnav a[aria-current]').focus(); };
  $('navScrim').onclick = closeNav;
  $('mainnav').addEventListener('click', e => { if (e.target.closest('a')) closeNav(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) closeNav(); });
  mobile.onchange = () => { setNav(false); setMin(!!store.get('sidemin')); };
  let prof = store.get('profile') || {name:'ฉัน', img:''};
  const avSet = (el, p) => { const src = p.img || p.google || ''; // รูปที่อัปโหลดเองมาก่อนรูป Google
    el.style.backgroundImage = src ? `url("${src.replace(/["\\\n]/g, '')}")` : ''; el.textContent = src ? '' : (p.name || '?').trim().charAt(0).toUpperCase(); };
  function renderProf(){ avSet($('profAv'), prof); $('profName').textContent = prof.name; }
  $('profBtn').onclick = () => { $('pfName').textContent = prof.name; avSet($('pfAv'), prof); $('pfdlg').showModal(); };
  const saveProf = () => { store.set('profile', prof); renderProf(); avSet($('pfAv'), prof); };
  $('pfAv').onclick = () => $('pfFile').click();
  $('pfFile').onchange = e => { // ย่อรูปเป็นสี่เหลี่ยมจัตุรัส 160px แล้วบันทึกทันที (แก้ได้เฉพาะรูป ชื่อแก้ไม่ได้)
    const f = e.target.files[0]; if (!f) return;
    const im = new Image(), u = URL.createObjectURL(f);
    im.onload = () => { const c = document.createElement('canvas'), n = 160, m = Math.min(im.width, im.height); c.width = c.height = n;
      c.getContext('2d').drawImage(im, (im.width - m) / 2, (im.height - m) / 2, m, m, 0, 0, n, n);
      prof.img = c.toDataURL('image/jpeg', .85); URL.revokeObjectURL(u); saveProf(); };
    im.onerror = () => URL.revokeObjectURL(u); im.src = u; e.target.value = '';
  };
  $('pfDel').onclick = () => { prof.img = ''; saveProf(); };
  $('pfOut').onclick = async () => { // POST /logout เพื่อ revoke refresh token ทั้ง family (ล้างในเครื่องเสมอ แม้เรียกไม่สำเร็จ)
    let rt = ''; try { rt = (JSON.parse(localStorage.getItem('auth')) || {}).refreshToken || ''; } catch {}
    const C = window.APP_CONFIG;
    if (rt && C) { try { await fetch(C.apiBase + '/logout', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({[C.fields.refreshToken]: rt})}); } catch {} }
    try { localStorage.removeItem('auth'); } catch {}
    location.href = 'login.html';
  };
  renderProf();
  api('/me').then(({user}) => { // ชื่อจากบัญชี (ไม่มี displayName ใช้ชื่อหน้า @ ของอีเมล) โหลดไม่ได้ก็คงชื่อเดิม
    prof.name = user.displayName || user.email.split('@')[0];
    prof.google = /^https:\/\//.test(user.avatarUrl || '') ? user.avatarUrl : ''; saveProf();
  }).catch(() => {});
  const CHEV = '<svg class="cv" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>';
  function setTheme(t, sync = true){
    if (sync && t !== document.documentElement.dataset.theme) api('/me/theme', 'PUT', {theme: t}).catch(() => {}); // บันทึกลงบัญชี (ล้มเหลวก็ใช้ค่าในเครื่องต่อ)
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('theme', t); } catch {}
    let cur;
    document.querySelectorAll('#themeMenu button').forEach(b => { const on = b.dataset.t === t; b.setAttribute('aria-selected', on); if (on) cur = b; });
    $('themeBtn').innerHTML = cur.innerHTML + CHEV;
  }
  // ตัวเลือกธีมแบบ dropdown (เมนู position:fixed เพื่อไม่ถูกแถบข้างตัดขอบ)
  const menu = $('themeMenu'), tb = $('themeBtn');
  const closeMenu = () => { menu.hidden = true; tb.setAttribute('aria-expanded', false); };
  tb.onclick = e => {
    e.stopPropagation();
    if (!menu.hidden) return closeMenu();
    menu.hidden = false; tb.setAttribute('aria-expanded', true);
    const r = tb.getBoundingClientRect();
    menu.style.right = (document.documentElement.clientWidth - r.right) + 'px'; menu.style.top = (r.bottom + 6) + 'px'; menu.style.maxHeight = (innerHeight - r.bottom - 14) + 'px'; menu.style.overflowY = 'auto';
    menu.querySelector('[aria-selected=true]').focus();
  };
  menu.onclick = e => { const b = e.target.closest('button[data-t]'); if (b) { setTheme(b.dataset.t); tb.focus(); } };
  document.addEventListener('click', closeMenu);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { closeMenu(); tb.focus(); } });
  const saved = document.documentElement.dataset.theme;
  setTheme(['heavy','blue','matcha','kuromi','solo','dark','kobe','gundam','sage','sao','aomine','ironman','doom'].includes(saved) ? saved : 'heavy', false); // ค่าเก่า 'ocean' ถูกแทนด้วย heavy
  const THEMES = [...menu.querySelectorAll('button[data-t]')].map(b => b.dataset.t);
  api('/me/theme').then(d => { if (d && THEMES.includes(d.theme)) setTheme(d.theme, false); }).catch(() => {}); // null/ไม่รู้จัก = ใช้ค่าเริ่มต้นในเครื่อง
}
mount();
initShell();
show(ORDER[0]);
