// เมนู "เทรนด์": HTML + CSS(โหลดจาก css/pages) + logic ของหน้านี้อยู่ในไฟล์นี้ที่เดียว ลงทะเบียนใน Pages (ดู js/core.js, js/shell.js)
let trend = store.get('trend') || {at:null}, tBusy = false, tMsg = '';

const ago = n => new Date(Date.now() - n * 864e5);

const TREND_SRC = {
  wiki: async () => {
    const d = ago(2).toISOString().slice(0, 10).replaceAll('-', '/'); // ข้อมูลรายวันของวิกิมักออกช้า จึงใช้ของ 2 วันก่อน
    const r = await jget(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/th.wikipedia/all-access/${d}`);
    return r.items[0].articles.filter(a => !a.article.includes(':') && a.article !== 'หน้าหลัก').slice(0, 10).map(a => ({t:a.article.replaceAll('_', ' '), u:`https://th.wikipedia.org/wiki/${encodeURIComponent(a.article)}`, m:`อ่าน ${a.views.toLocaleString('th-TH')} ครั้ง`}));
  },
  gh: async () => (await jget(`https://api.github.com/search/repositories?q=created:%3E${ago(7).toISOString().slice(0, 10)}&sort=stars&order=desc&per_page=10`)).items
    .map(x => ({t:x.full_name, u:x.html_url, m:`★ ${x.stargazers_count.toLocaleString('th-TH')}${x.language ? ' · ' + x.language : ''}${x.description ? ' · ' + x.description.slice(0, 110) : ''}`})),
  hn: async () => (await jget('https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=10')).hits
    .map(h => ({t:h.title, u:h.url || `https://news.ycombinator.com/item?id=${h.objectID}`, m:`${h.points} คะแนน · ${h.num_comments ?? 0} ความคิดเห็น`})),
};

async function refreshTrend(){
  tBusy = true; tMsg = 'กำลังดึงข้อมูล...'; renderTrend();
  const keys = Object.keys(TREND_SRC), res = await Promise.allSettled(keys.map(k => TREND_SRC[k]()));
  let ok = 0;
  keys.forEach((k, i) => { if (res[i].status === 'fulfilled' && res[i].value.length) { trend[k] = res[i].value; ok++; } });
  if (ok) trend.at = Date.now();
  store.set('trend', trend);
  tMsg = ok === keys.length ? '' : `ดึงได้ ${ok} จาก ${keys.length} แหล่ง — ที่เหลือแสดงข้อมูลครั้งล่าสุด (ถ้ามี)`;
  tBusy = false; renderTrend();
}

function renderTrend(){
  $('tRef').disabled = tBusy;
  $('tMsg').textContent = tMsg || (trend.at ? `อัปเดตล่าสุด ${new Date(trend.at).toLocaleString('th-TH')} · ข้อมูลจากแหล่งสาธารณะ ไม่ได้คัดกรองเนื้อหา` : 'กด "รีเฟรช" เพื่อดึงข้อมูล');
  const list = (id, k) => $(id).innerHTML = (trend[k] || []).map((x, i) => `<div class="tcard"><b>#${i + 1}</b><a href="${esc(x.u)}" target="_blank" rel="noopener noreferrer">${esc(x.t)}</a><small>${esc(x.m)}</small></div>`).join('') || '<p class="note">ยังไม่มีข้อมูล</p>';
  list('tWiki', 'wiki'); list('tGh', 'gh'); list('tHn', 'hn');
  document.querySelectorAll('#page-trend .tgrid').forEach(g => { // ปุ่มดูทั้งหมดอยู่แถวเดียวกับหัวข้อ สร้างครั้งเดียว
    let h = g.previousElementSibling; while (h && h.tagName !== 'H2') h = h.previousElementSibling;
    let btn = h.querySelector('button');
    if (!btn) { h.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap'; btn = h.appendChild(document.createElement('button')); btn.type = 'button'; btn.onclick = () => { g.classList.toggle('all'); renderTrend(); }; }
    btn.textContent = g.classList.contains('all') ? 'ย่อ' : `ดูทั้งหมด (${g.children.length})`; btn.hidden = !g.querySelector('.tcard');
  });
}

Pages.trend = {
  nav: {label: "เทรนด์", icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg>'},
  html: `
    <h1>เทรนด์ช่วงนี้</h1>
    <p class="sub">สิ่งที่กำลังมาแรง ดึงจากแหล่งสาธารณะ (อ่านอย่างเดียว)</p>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px"><p class="note" id="tMsg" style="margin:0"></p><button type="button" id="tRef"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/></svg>รีเฟรช</button></div>
    <div class="tabs" id="tTabs" role="tablist" aria-label="เมนูย่อยเทรนด์">
      <button type="button" role="tab" id="tt-wiki" aria-selected="true">คอนเทนต์ที่คนไทยกำลังให้ความสนใจ</button>
      <button type="button" role="tab" id="tt-gh" aria-selected="false">โปรเจกต์ใหม่ (GitHub)</button>
      <button type="button" role="tab" id="tt-hn" aria-selected="false">ข่าวเทคโนโลยี (Hacker News)</button>
    </div>
    <div id="tp-wiki" role="tabpanel">
    <h2 class="sec">คอนเทนต์ที่คนไทยกำลังให้ความสนใจ</h2><p class="note" style="margin:-6px 0 10px">จัดอันดับจากยอดอ่านวิกิพีเดียไทยล่าสุด · ดูคำค้นหายอดนิยมแบบเต็มที่ <a href="https://trends.google.com/trending?geo=TH" target="_blank" rel="noopener noreferrer">Google Trends ประเทศไทย ↗</a></p><div class="tgrid" id="tWiki"></div>
    </div>
    <div id="tp-gh" role="tabpanel" hidden>
    <h2 class="sec">โปรเจกต์ใหม่ที่ได้ดาวมากสุดใน 7 วัน (GitHub)</h2><div class="tgrid" id="tGh"></div>
    </div>
    <div id="tp-hn" role="tabpanel" hidden>
    <h2 class="sec">ข่าวเทคโนโลยีหน้าแรก (Hacker News)</h2><div class="tgrid" id="tHn"></div>
    </div>
`,
  init() { // ผูกอีเวนต์ครั้งเดียวหลังหน้าถูกสร้างใน DOM
    $('tRef').onclick = refreshTrend;
    document.querySelectorAll('#tTabs button').forEach(b => b.onclick = () => {
      document.querySelectorAll('#tTabs button').forEach(x => { const on = x === b; x.setAttribute('aria-selected', on); $('tp-' + x.id.slice(3)).hidden = !on; });
    });
  },
  render() { // เรียกทุกครั้งที่เปิดเมนูนี้
    renderTrend();
    if (!trend.at || Date.now() - trend.at > 36e5) refreshTrend();
  },
};
