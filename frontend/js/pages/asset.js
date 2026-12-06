// เมนู "สินทรัพย์": HTML + CSS(โหลดจาก css/pages) + logic ของหน้านี้อยู่ในไฟล์นี้ที่เดียว ลงทะเบียนใน Pages (ดู js/core.js, js/shell.js)
const KINDS = {
  stock:{n:'หุ้น', u:'หุ้น', cu:'ต้นทุนต่อหุ้น'},
  gold:{n:'ทองคำ', u:'บาททอง', cu:'ต้นทุนต่อบาททอง'},
  bond:{n:'ตราสารหนี้', u:'หน่วย', cu:'ต้นทุนต่อหน่วย'},
};

const holds = store.get('holds2') || {
  stock:[['PTT',100,34,36.5],['AOT',50,60,58]],
  gold:[['ทองคำแท่ง',2,35000,38500]],
  bond:[['พันธบัตรออมทรัพย์',100,1000,1000]],
};

const tgt = store.get('atgt') || {stock:50, gold:10, bond:40};

let aTab = 'all', aEdit = -1, yMsg = 'ใส่ Symbol ให้ตรงกับ Yahoo Finance เช่น AAPL หรือ PTT.BK (หุ้นไทยต่อท้าย .BK)';

const U = n => '฿' + (+n).toLocaleString('th-TH', {maximumFractionDigits:2});

const pl = n => (n >= 0 ? '+' : '−') + B(Math.abs(n));

const plTxt = (v, c) => pl(v - c) + (c > 0 ? ` (${((v - c) / c * 100).toFixed(1)}%)` : '');

const stats = (x, cl) => `<div class="stats"><div class="stat"><span>${cl}</span><b>${B(x.c)}</b></div><div class="stat"><span>มูลค่าปัจจุบัน</span><b>${B(x.v)}</b></div><div class="stat"><span>กำไร/ขาดทุน</span><b>${plTxt(x.v, x.c)}</b></div></div>`;

const sumK = k => holds[k].reduce((a, [,q,c,p]) => ({v:a.v + q*p, c:a.c + q*c}), {v:0, c:0});

function renderAssets(){
  document.querySelectorAll('#aTabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.k === aTab));
  store.set('holds2', holds); store.set('atgt', tgt);
  aTab === 'all' ? renderAll() : renderKind(aTab);
}

function renderAll(){
  const ks = Object.keys(KINDS), S = ks.map(k => [k, sumK(k)]);
  const V = S.reduce((s,[,x]) => s + x.v, 0), C = S.reduce((s,[,x]) => s + x.c, 0), tg = ks.reduce((s,k) => s + tgt[k], 0);
  $('aBody').innerHTML = stats({v:V, c:C}, 'ต้นทุนรวมของพอร์ต') + `<div class="card"><div class="donut"><svg viewBox="0 0 160 160" id="donut3" role="img" aria-label="กราฟวงกลมสัดส่วนการลงทุน"></svg><ul class="legend" id="legend3"></ul></div></div>
    <div class="card tbl"><h2 class="sec" style="margin-top:0">สัดส่วนปัจจุบันเทียบเป้าหมาย</h2><table><thead><tr><th>หมวด</th><th class="n">มูลค่า</th><th class="n">ต้นทุน</th><th class="n">กำไร/ขาดทุน</th><th class="n">สัดส่วนปัจจุบัน</th><th class="n">เป้าหมาย (%)</th><th class="n">ปรับให้ตรงเป้า</th></tr></thead><tbody>${S.map(([k,x]) => {
      const cur = V ? x.v / V * 100 : 0, gap = V * tgt[k] / 100 - x.v, g = x.c > 0 ? (x.v - x.c) / x.c * 100 : 0;
      const hint = Math.abs(gap) < 1 ? 'ตรงเป้าหมาย' : gap > 0 ? `ควรเพิ่ม ${B(gap)}` : `ควรลด ${B(-gap)}`;
      return `<tr><th scope="row">${KINDS[k].n}</th><td class="n">${B(x.v)}</td><td class="n">${B(x.c)}</td><td class="n"><span class="pct ${g >= 0 ? 'up' : 'down'}">${g >= 0 ? '▲ +' : '▼ '}${g.toFixed(2)}%</span><br><small>${pl(x.v - x.c)}</small></td><td class="n">${cur.toFixed(1)}%</td>
        <td class="n"><input type="number" min="0" max="100" step="any" data-tk="${k}" value="${tgt[k]}" style="width:72px;text-align:right" aria-label="สัดส่วนเป้าหมาย ${KINDS[k].n} (%)"></td><td class="n">${hint}</td></tr>`;
    }).join('')}</tbody><tfoot><tr><th scope="row">รวม</th><td class="n"><b>${B(V)}</b></td><td class="n"><b>${B(C)}</b></td><td class="n"><b>${pl(V - C)}</b></td><td class="n">${V ? '100.0%' : '–'}</td><td class="n"><b>${+tg.toFixed(2)}%</b></td><td class="n"></td></tr></tfoot></table>${tg !== 100 ? `<p class="note"><b style="color:var(--accent)">เป้าหมายรวม ${+tg.toFixed(2)}% (ควรรวมได้ 100%)</b></p>` : ''}</div>`;
  drawDonut('donut3', 'legend3', S.map(([k,x]) => [KINDS[k].n, x.v]).sort((a,b) => b[1] - a[1]));
  if (!V) $('legend3').innerHTML = '<li class="note">ยังไม่มีสินทรัพย์</li>';
}

function renderKind(k){
  const x = sumK(k), K = KINDS[k];
  $('aBody').innerHTML = stats(x, 'ต้นทุนทั้งหมด') + `<h2 class="sec" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">รายการ${K.n} <span class="acts">${k === 'stock' ? '<button type="button" data-yf="1"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/></svg>อัปเดตราคาจาก Yahoo Finance</button>' : ''}<button class="pri" data-hadd="1">+ เพิ่ม${K.n}</button></span></h2>${k === 'stock' ? `<p class="note" id="yStat">${esc(yMsg)}</p>` : ''}
    <div class="card tbl">${holds[k].length ? `<table><thead><tr><th>${k === 'stock' ? 'Symbol' : 'ชื่อ'}</th><th class="n">จำนวน (${K.u})</th><th class="n">${K.cu}</th><th class="n">ต้นทุนทั้งหมด</th><th class="n">ราคาปัจจุบัน</th><th class="n">มูลค่า</th><th class="n">กำไร/ขาดทุน</th><th></th></tr></thead><tbody>${holds[k].map(([n,q,c,p],i) => { const g = c > 0 ? (p - c) / c * 100 : 0;
      return `<tr><th scope="row">${esc(n)}</th><td class="n">${q}</td><td class="n">${U(c)}</td><td class="n">${B(q*c)}</td><td class="n">${U(p)}</td><td class="n">${B(q*p)}</td>
      <td class="n"><span class="pct ${g >= 0 ? 'up' : 'down'}">${g >= 0 ? '▲ +' : '▼ '}${g.toFixed(2)}%</span><br><small>${pl(q*p - q*c)}</small></td>
      <td class="acts">${icBtn(`data-hedit="${i}"`,'แก้ไข '+esc(n),'edit')}${icBtn(`data-hdel="${i}"`,'ลบ '+esc(n),'del')}</td></tr>`; }).join('')}</tbody></table>` : '<p class="note">ยังไม่มีรายการ</p>'}</div>`;
}

const aTot = () => $('aTot').textContent = `ต้นทุนทั้งหมด = ${B(+$('aQty').value * +$('aCost').value)}`;

function openHold(i){
  aEdit = i; const K = KINDS[aTab];
  const [n,q,c,p] = i >= 0 ? holds[aTab][i] : ['', '', '', ''];
  $('aTitle').textContent = (i >= 0 ? 'แก้ไข' : 'เพิ่ม') + K.n;
  $('aName').previousSibling.textContent = aTab === 'stock' ? 'Symbol (เช่น AAPL, PTT.BK)' : 'ชื่อ';
  $('aQL').textContent = `จำนวน (${K.u})`; $('aCL').textContent = `${K.cu} (บาท)`;
  $('aName').value = n; $('aQty').value = q; $('aCost').value = c; $('aPrice').value = p; aTot();
  $('adlg').showModal();
}

// ดึงราคาล่าสุดจาก Yahoo Finance (API ไม่เป็นทางการ) — ถ้าเบราว์เซอร์บล็อก (CORS) หรือไม่มีเน็ต จะคงราคาเดิมและแจ้งผล

async function updatePrices(){
  const list = holds.stock; let ok = 0;
  $('yStat').textContent = 'กำลังอัปเดตราคา...';
  await Promise.allSettled(list.map(async h => {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(h[0].trim())}?interval=1d&range=1d`, {signal: AbortSignal.timeout(8000)});
    const p = (await r.json()).chart.result[0].meta.regularMarketPrice;
    if (!(p > 0)) throw 0; h[3] = p; ok++;
  }));
  yMsg = ok === list.length ? `อัปเดตราคาจาก Yahoo Finance แล้ว ${new Date().toLocaleTimeString('th-TH')}`
    : `อัปเดตได้ ${ok} จาก ${list.length} รายการ — ที่เหลือใช้ราคาเดิม (Symbol ผิด หรือเบราว์เซอร์เข้าถึง Yahoo ไม่ได้) แก้ราคาเองได้ที่ปุ่มแก้ไข`;
  renderAssets();
}

Pages.asset = {
  nav: {label: "สินทรัพย์", icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3v18h18"/><path d="M7 15l4-5 3 3 5-6"/></svg>'},
  html: `
    <h1>สินทรัพย์</h1>
    <p class="sub">จัดสัดส่วนการลงทุน และบันทึกต้นทุนของหุ้น ทองคำ ตราสารหนี้</p>
    <div class="tabs" id="aTabs" role="tablist" aria-label="เมนูย่อยสินทรัพย์">
      <button role="tab" data-k="all" aria-selected="true">ภาพรวม</button><button role="tab" data-k="stock" aria-selected="false">หุ้น</button><button role="tab" data-k="gold" aria-selected="false">ทองคำ</button><button role="tab" data-k="bond" aria-selected="false">ตราสารหนี้</button>
    </div>
    <div id="aBody"></div>
`,
  dialogs: `
<dialog id="adlg">
  <form id="aform">
    <h2 id="aTitle"></h2>
    <label>ชื่อ<input id="aName" required maxlength="40"></label>
    <label><span id="aQL">จำนวน</span><input id="aQty" type="number" min="0" step="any" required></label>
    <label><span id="aCL">ต้นทุนต่อหน่วย (บาท)</span><input id="aCost" type="number" min="0" step="any" required></label>
    <label>ราคาปัจจุบันต่อหน่วย (บาท)<input id="aPrice" type="number" min="0" step="any" required></label>
    <p class="note" id="aTot"></p>
    <div class="btns"><button type="button" id="aCancel">ยกเลิก</button><button class="pri">บันทึก</button></div>
  </form>
</dialog>
`,
  init() { // ผูกอีเวนต์ครั้งเดียวหลังหน้าถูกสร้างใน DOM
    $('aQty').oninput = $('aCost').oninput = aTot;
    $('aTabs').onclick = e => { if (e.target.dataset.k) { aTab = e.target.dataset.k; renderAssets(); } };
    $('aCancel').onclick = () => $('adlg').close();
    $('aform').onsubmit = e => {
      e.preventDefault();
      const row = [$('aName').value.trim(), +$('aQty').value, +$('aCost').value, +$('aPrice').value];
      aEdit >= 0 ? holds[aTab][aEdit] = row : holds[aTab].push(row);
      $('adlg').close(); renderAssets();
    };
    $('aBody').onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.yf) updatePrices();
      if (t.dataset.hadd) openHold(-1);
      if (t.dataset.hedit) openHold(+t.dataset.hedit);
      if (t.dataset.hdel && await confirmDel(`ลบ "${holds[aTab][+t.dataset.hdel][0]}"?`)) { holds[aTab].splice(+t.dataset.hdel, 1); renderAssets(); }
    };
    $('aBody').onchange = e => { if (e.target.dataset.tk) { tgt[e.target.dataset.tk] = Math.max(0, +e.target.value || 0); renderAssets(); } };
  },
  render() { // เรียกทุกครั้งที่เปิดเมนูนี้
    renderAssets();
  },
};
