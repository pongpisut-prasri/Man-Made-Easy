// เมนู "Excel": เปิดไฟล์ .xlsx / .xls / .csv จากเครื่องมาดูเป็นตาราง (อ่านในเบราว์เซอร์ล้วน ไม่ส่งไฟล์ขึ้นเซิร์ฟเวอร์ ไม่บันทึกไว้)
// ใช้ SheetJS โหลดจาก CDN ทางการตอนเลือกไฟล์ครั้งแรกเท่านั้น (ไลบรารีใหญ่ ~1MB ไม่อยากให้ทุกหน้าโหลด) + integrity กันไฟล์ถูกแก้
const XL_LIB = {src: 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js', sri: 'sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT'};
const XL_MAX = 2000; // แสดงไม่เกินกี่แถวต่อชีต (ตารางใหญ่กว่านี้เบราว์เซอร์จะหน่วง) ค้นหายังค้นได้ทุกแถว
let xlBook = null, xlSheet = 0, xlRows = [], xlLoading;

const xlLoad = () => xlLoading ||= new Promise((ok, no) => {
  if (window.XLSX) return ok();
  const s = Object.assign(document.createElement('script'), {src: XL_LIB.src, integrity: XL_LIB.sri, crossOrigin: 'anonymous'});
  s.onload = ok; s.onerror = () => { xlLoading = null; s.remove(); no(new Error('โหลดตัวอ่านไฟล์ Excel ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่')); };
  document.head.appendChild(s);
});
const xlCol = n => { let s = ''; for (n++; n; n = (n - 1) / 26 | 0) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; }; // 0 → A, 26 → AA

async function xlOpen(file){
  if (!file) return;
  $('xlMsg').textContent = 'กำลังเปิด ' + file.name + '...';
  try {
    busy(1);
    await xlLoad();
    const buf = await file.arrayBuffer(), opt = {cellDates: true, dense: true};
    if (/\.(csv|txt)$/i.test(file.name) || file.type.startsWith('text/')) { // CSV: ถอดรหัสเอง ไม่งั้นภาษาไทยเพี้ยน
      let txt; try { txt = new TextDecoder('utf-8', {fatal: true}).decode(buf); } catch { txt = new TextDecoder('windows-874').decode(buf); } // Excel บน Windows ไทยเซฟ CSV เป็น TIS-620
      xlBook = XLSX.read(txt, {...opt, type: 'string'});
    } else xlBook = XLSX.read(buf, opt);
    $('xlName').textContent = file.name; $('xlMsg').textContent = '';
    $('xlQ').value = ''; xlPick(0);
  } catch (e) {
    xlBook = null; $('xlView').hidden = true;
    $('xlMsg').textContent = e.message.startsWith('โหลด') ? e.message : 'เปิดไฟล์นี้ไม่ได้ ใช้ไฟล์ .xlsx, .xls หรือ .csv';
  } finally { busy(-1); }
}

function xlPick(i){
  xlSheet = i;
  const names = xlBook.SheetNames;
  $('xlTabs').innerHTML = names.length > 1 ? names.map((n, k) => `<button type="button" role="tab" data-xl="${k}" aria-selected="${k === i}">${esc(n)}</button>`).join('') : '';
  // raw:false = ได้ข้อความตามที่ Excel แสดง (วันที่ ตัวเลขมีคอมมา เปอร์เซ็นต์) blankrows:false = ตัดแถวว่างทิ้ง
  xlRows = XLSX.utils.sheet_to_json(xlBook.Sheets[names[i]], {header: 1, raw: false, defval: '', blankrows: false});
  $('xlView').hidden = false; xlRender();
}

function xlRender(){
  const q = $('xlQ').value.trim().toLowerCase();
  const head = $('xlHead').checked && xlRows.length ? xlRows[0] : null;
  const body = xlRows.map((r, n) => [r, n]).slice(head ? 1 : 0).filter(([r]) => !q || r.some(c => String(c).toLowerCase().includes(q)));
  const cols = xlRows.reduce((m, r) => Math.max(m, r.length), 0), shown = body.slice(0, XL_MAX);
  const cell = c => `<td>${esc(String(c))}</td>`;
  $('xlTable').innerHTML = cols ? `<thead><tr><th class="xn" scope="col"></th>${Array.from({length: cols}, (_, k) => `<th scope="col">${head ? esc(String(head[k] ?? '')) || xlCol(k) : xlCol(k)}</th>`).join('')}</tr></thead>
    <tbody>${shown.map(([r, n]) => `<tr><th class="xn" scope="row">${n + 1}</th>${Array.from({length: cols}, (_, k) => cell(r[k] ?? '')).join('')}</tr>`).join('')}</tbody>` : '';
  const total = xlRows.length - (head ? 1 : 0);
  $('xlInfo').textContent = !cols ? 'ชีตนี้ว่าง'
    : (q ? `พบ ${body.length.toLocaleString('th-TH')} จาก ${total.toLocaleString('th-TH')} แถว` : `${total.toLocaleString('th-TH')} แถว × ${cols} คอลัมน์`)
      + (body.length > XL_MAX ? ` · แสดง ${XL_MAX.toLocaleString('th-TH')} แถวแรก ใช้ช่องค้นหาเพื่อหาแถวที่เหลือ` : '');
}

Pages.excel = {
  nav: {label: 'Excel', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M9 4v16"/></svg>'},
  html: `
    <h1>Excel</h1>
    <p class="sub">เปิดไฟล์ Excel หรือ CSV จากเครื่องมาดูเป็นตาราง ไฟล์ถูกอ่านในเบราว์เซอร์นี้เท่านั้น ไม่ได้อัปโหลดหรือบันทึกไว้</p>
    <label class="xldrop" id="xlDrop">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M5 21h14"/></svg>
      <span><b>เลือกไฟล์</b> หรือลากไฟล์มาวางที่นี่</span><small>.xlsx · .xls · .csv</small>
      <input type="file" id="xlFile" accept=".xlsx,.xls,.xlsm,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv">
    </label>
    <p class="note" id="xlMsg" role="status"></p>
    <div id="xlView" hidden>
      <div class="xlbar"><b id="xlName"></b>
        <div class="sksearch" style="margin:0;flex:1 1 200px;max-width:320px"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.8-3.8"/></svg><input type="search" id="xlQ" maxlength="64" placeholder="ค้นหาในชีต" aria-label="ค้นหาในชีต" autocomplete="off"></div>
        <label class="xlchk"><input type="checkbox" id="xlHead" checked> แถวแรกเป็นหัวตาราง</label>
      </div>
      <div class="tabs xltabs" id="xlTabs" role="tablist" aria-label="ชีต"></div>
      <p class="note" id="xlInfo" role="status"></p>
      <div class="xlwrap"><table id="xlTable"></table></div>
    </div>
`,
  init() {
    $('xlFile').onchange = e => { xlOpen(e.target.files[0]); e.target.value = ''; };
    const d = $('xlDrop');
    d.ondragover = e => { e.preventDefault(); d.classList.add('over'); };
    d.ondragleave = () => d.classList.remove('over');
    d.ondrop = e => { e.preventDefault(); d.classList.remove('over'); xlOpen(e.dataTransfer.files[0]); };
    $('xlTabs').onclick = e => { const b = e.target.closest('[data-xl]'); if (b) xlPick(+b.dataset.xl); };
    $('xlQ').oninput = xlRender;
    $('xlHead').onchange = xlRender;
  },
};
