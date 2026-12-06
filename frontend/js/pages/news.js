// เมนู "ข่าวการลงทุน": HTML + CSS(โหลดจาก css/pages) + logic ของหน้านี้อยู่ในไฟล์นี้ที่เดียว ลงทะเบียนใน Pages (ดู js/core.js, js/shell.js)
const NEWS_SRC = [
  ['Yahoo Finance — ข่าวตลาดหุ้น','https://finance.yahoo.com/news/'],
  ['SET — ตลาดหลักทรัพย์แห่งประเทศไทย','https://www.set.or.th/th/market/news-and-alert/news'],
  ['Kitco — ข่าวทองคำ','https://www.kitco.com/news/'],
];

// ---- เหตุการณ์ที่กำลังจะเกิดขึ้น: ดึงจากปฏิทินเศรษฐกิจ (อ่านอย่างเดียว ไม่มีเพิ่ม/แก้ไข/ลบ) ----

const EVENTS_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json'; // หลังบ้านพร้อมแล้วให้เปลี่ยนเป็น endpoint ของตัวเอง เช่น /api/events

const IMPACT = {High:'ผลกระทบสูง', Medium:'ผลกระทบปานกลาง'};

let evData = store.get('evcache') || {at:null, items:[]}, evMsg = '', evBusy = false;

async function refreshEvents(){
  evBusy = true; evMsg = 'กำลังดึงข้อมูล...'; renderEvents();
  try {
    const rows = await jget(EVENTS_URL);
    evData = {at: Date.now(), items: rows.filter(r => IMPACT[r.impact]).map(r => ({t:r.title, c:r.country, d:r.date, i:r.impact, f:r.forecast, p:r.previous}))};
    store.set('evcache', evData); evMsg = '';
  } catch { evMsg = 'ดึงเหตุการณ์ไม่สำเร็จ — แหล่งข้อมูลนี้ไม่เปิดให้เบราว์เซอร์เรียกตรงจากหน้าเว็บ ต้องดึงผ่านหลังบ้าน (แสดงข้อมูลที่ดึงได้ครั้งล่าสุด ถ้ามี)'; }
  evBusy = false; renderEvents();
}

function renderEvents(){
  const now = Date.now(), left = ms => ms < 36e5 ? `อีก ${Math.max(1, Math.round(ms / 6e4))} นาที` : ms < 864e5 ? `อีก ${Math.floor(ms / 36e5)} ชม.` : `อีก ${Math.floor(ms / 864e5)} วัน`;
  const rows = evData.items.filter(e => new Date(e.d) >= now).sort((a,b) => new Date(a.d) - new Date(b.d)).slice(0, 30);
  $('evRef').disabled = evBusy;
  $('nEvents').innerHTML = (rows.length ? `<table><thead><tr><th>วันเวลา (ไทย)</th><th>เหตุการณ์</th><th>สิ่งที่น่าจับตามอง/กังวล</th><th class="n">เหลืออีก</th></tr></thead><tbody>${rows.map(e => `<tr>
      <td>${new Date(e.d).toLocaleString('th-TH', {timeZone:'Asia/Bangkok', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'})}</td>
      <th scope="row">${esc(e.t)} <small>(${esc(e.c)})</small></th>
      <td style="min-width:200px">${IMPACT[e.i]}${e.f ? ` · คาดการณ์ ${esc(e.f)}` : ''}${e.p ? ` (ก่อนหน้า ${esc(e.p)})` : ''}</td>
      <td class="n"><b>${left(new Date(e.d) - now)}</b></td></tr>`).join('')}</tbody></table>` : '<p class="note">ยังไม่มีเหตุการณ์ที่กำลังจะเกิดขึ้น (กด "รีเฟรช" เพื่อดึงข้อมูล)</p>')
    + (evMsg || evData.at ? `<p class="note" style="margin-top:8px">${esc(evMsg) || 'อัปเดตล่าสุด ' + new Date(evData.at).toLocaleString('th-TH')}</p>` : '');
}

// ---- ตลาด: USD/THB (Frankfurter/ECB) + น้ำมันดิบ WTI/Brent (Yahoo Finance) ดึงด้วยปุ่มรีเฟรช ถ้าดึงไม่ได้ใช้ค่าเดิมหรือกรอกเอง ----

let fx = store.get('fx') || {rate:null}, oil = store.get('oil') || {wti:null, brent:null, at:null}, mktMsg = '', mktBusy = false;

const yq = async sym => { const p = (await jget(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1d&range=1d`)).chart.result[0].meta.regularMarketPrice; if (!(p > 0)) throw 0; return p; };

async function refreshMkt(){
  mktBusy = true; mktMsg = 'กำลังอัปเดต...'; renderMkt();
  const [f, w, b] = await Promise.allSettled([jget('https://api.frankfurter.dev/v2/rates?base=USD&quotes=THB').then(([j]) => { if (!(j.rate > 0)) throw 0; return j; }), yq('CL=F'), yq('BZ=F')]);
  let ok = 0;
  if (f.status === 'fulfilled') { fx = {rate:f.value.rate, at:Date.now(), src:'ecb', date:f.value.date}; ok++; }
  if (w.status === 'fulfilled') { oil.wti = w.value; ok++; }
  if (b.status === 'fulfilled') { oil.brent = b.value; ok++; }
  if (w.status === 'fulfilled' || b.status === 'fulfilled') oil.at = Date.now();
  store.set('fx', fx); store.set('oil', oil);
  mktMsg = ok === 3 ? `อัปเดตแล้ว ${new Date().toLocaleTimeString('th-TH')}` : `อัปเดตได้ ${ok} จาก 3 รายการ — ที่เหลือใช้ค่าเดิม หรือกรอกเองด้านล่าง`;
  mktBusy = false; renderMkt();
}

function renderMkt(){
  const item = (lbl, v, sub) => `<div class="stat"><span>${lbl}</span><b>${v}</b><small>${sub}</small></div>`;
  $('nMkt').innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:10px"><p class="note" style="margin:0">${esc(mktMsg) || 'USD/THB เป็นอัตราอ้างอิง ECB รายวัน · น้ำมันจาก Yahoo Finance (อาจถูกบล็อกบนบางเบราว์เซอร์)'}</p><button type="button" id="mktRef" ${mktBusy ? 'disabled' : ''}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/></svg>รีเฟรช</button></div>
    <div class="stats" style="margin-bottom:8px">
    ${item('USD/THB', fx.rate ? `฿${(+fx.rate).toFixed(2)}` : '–', 'บาทต่อ 1 ดอลลาร์')}
    ${item('น้ำมัน WTI', oil.wti ? `$${(+oil.wti).toFixed(2)}` : '–', 'ดอลลาร์ต่อบาร์เรล')}
    ${item('น้ำมัน Brent', oil.brent ? `$${(+oil.brent).toFixed(2)}` : '–', 'ดอลลาร์ต่อบาร์เรล')}
    </div>
    <details style="margin-bottom:18px"><summary class="note" style="cursor:pointer">กรอกเอง</summary><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;margin-top:8px">
      <label class="lf">USD/THB<input type="number" id="mFx" min="0" step="0.01" style="width:100px" value="${fx.rate ?? ''}"></label>
      <label class="lf">WTI ($)<input type="number" id="mW" min="0" step="0.01" style="width:100px" value="${oil.wti ?? ''}"></label>
      <label class="lf">Brent ($)<input type="number" id="mB" min="0" step="0.01" style="width:100px" value="${oil.brent ?? ''}"></label>
      <button type="button" id="mSet" class="pri">บันทึก</button></div></details>`;
  $('mktRef').onclick = refreshMkt;
  $('mSet').onclick = () => {
    const a = +$('mFx').value, w = +$('mW').value, b = +$('mB').value;
    fx = a > 0 ? {rate:a, at:Date.now(), src:'manual'} : fx; oil = {wti: w > 0 ? w : null, brent: b > 0 ? b : null, at: Date.now()};
    store.set('fx', fx); store.set('oil', oil); mktMsg = 'บันทึกค่าที่กรอกเองแล้ว'; renderMkt();
  };
}

function renderNews(){
  renderEvents(); renderMkt();
  if (!evData.at || Date.now() - evData.at > 36e5) refreshEvents();
  if (!fx.rate || (fx.src !== 'manual' && Date.now() - fx.at > 36e5)) refreshMkt(); // เปิดหน้านี้แล้วอัปเดตเองถ้ายังไม่มีหรือเก่าเกิน 1 ชม.
  const a = (u, t) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`;
  $('nStocks').innerHTML = holds.stock.length
    ? `<h2 class="sec" style="margin-top:0">ข่าวตามหุ้นที่ถือ</h2><table><thead><tr><th>Symbol</th><th>Yahoo Finance</th><th>Google News</th></tr></thead><tbody>${holds.stock.map(([n]) => {
        const q = encodeURIComponent(n.trim());
        return `<tr><th scope="row">${esc(n)}</th><td>${a(`https://finance.yahoo.com/quote/${q}/news/`, 'อ่านข่าว ↗')}</td><td>${a(`https://news.google.com/search?q=${q}%20stock&hl=th`, 'ค้นหาข่าว ↗')}</td></tr>`;
      }).join('')}</tbody></table>`
    : '<p class="note">ยังไม่มีหุ้นที่ถือ เพิ่มหุ้นได้ที่เมนูสินทรัพย์ > หุ้น</p>';
  $('nSrc').innerHTML = NEWS_SRC.map(([t,u]) => `<div class="row"><div>${esc(t)}</div><div>${a(u, 'เปิดเว็บ ↗')}</div></div>`).join('');
}

Pages.news = {
  nav: {label: "ข่าวการลงทุน", icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h13a1 1 0 0 1 1 1v13H6a2 2 0 0 1-2-2z"/><path d="M18 9h2v8a2 2 0 0 1-2 2"/><path d="M8 9h6M8 13h6"/></svg>'},
  html: `
    <h1>ข่าวการลงทุน</h1>
    <p class="sub">เปิดอ่านข่าวของหุ้นที่คุณถืออยู่ และแหล่งข่าวการลงทุนทั่วไป (เปิดในแท็บใหม่)</p>
    <div id="nMkt"></div>
    <h2 class="sec" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">เหตุการณ์ที่กำลังจะเกิดขึ้น <button type="button" id="evRef"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/></svg>รีเฟรช</button></h2>
    <div class="card tbl" id="nEvents"></div>
    <p class="note" style="margin:-8px 0 18px">ดึงจากปฏิทินเศรษฐกิจ (เฉพาะเหตุการณ์ผลกระทบสูง/ปานกลาง) แก้ไขหรือลบเองไม่ได้ · ตรวจวันประชุม Fed ที่ <a href="https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm" target="_blank" rel="noopener noreferrer">ปฏิทิน FOMC ทางการ ↗</a></p>
    <div class="card tbl" id="nStocks"></div>
    <h2 class="sec">แหล่งข่าวทั่วไป</h2>
    <div class="card" id="nSrc"></div>
`,
  init() { // ผูกอีเวนต์ครั้งเดียวหลังหน้าถูกสร้างใน DOM
    $('evRef').onclick = refreshEvents;
  },
  render() { // เรียกทุกครั้งที่เปิดเมนูนี้
    renderNews();
  },
};
