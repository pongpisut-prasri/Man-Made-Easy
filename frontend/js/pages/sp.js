// เมนู "SharePoint": HTML + CSS(โหลดจาก css/pages) + logic ของหน้านี้อยู่ในไฟล์นี้ที่เดียว ลงทะเบียนใน Pages (ดู js/core.js, js/shell.js)
const SP_SCOPES = ['User.Read', 'Sites.Read.All'], GRAPH = 'https://graph.microsoft.com/v1.0';

const MSAL_SRC = 'https://alcdn.msauth.net/browser/2.37.0/js/msal-browser.min.js', MSAL_SRI = 'sha384-DUSOaqAzlZRiZxkDi8hL7hXJDZ+X39ZOAYV9ZDx44gUv9pozmcunJH02tjSFLPnW';

let sp = store.get('sp') || {tenant:'', client:'', site:''}, spApp = null, spKey = '', spData = null, spBusy = false, spMsg = '';

const loadMsal = () => window.msal ? Promise.resolve() : new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = MSAL_SRC; sc.integrity = MSAL_SRI; sc.crossOrigin = 'anonymous'; sc.onload = ok; sc.onerror = () => no(new Error('โหลดไลบรารี Microsoft ไม่ได้ ตรวจสอบอินเทอร์เน็ต')); document.head.appendChild(sc); });

async function spClient(){ // สร้าง/ใช้ซ้ำ MSAL client ตามค่าที่กรอก
  await loadMsal(); const key = sp.tenant + '|' + sp.client;
  if (!spApp || spKey !== key) { spApp = new msal.PublicClientApplication({auth: {clientId: sp.client, authority: `https://login.microsoftonline.com/${sp.tenant}`, redirectUri: location.origin}, cache: {cacheLocation: 'sessionStorage'}}); if (spApp.initialize) await spApp.initialize(); spKey = key; }
  return spApp;
}

async function spToken(interactive){
  const app = await spClient(), account = app.getAllAccounts()[0];
  if (account) { try { return (await app.acquireTokenSilent({scopes: SP_SCOPES, account})).accessToken; } catch (e) { if (!interactive) throw e; } }
  if (!interactive) throw new Error('ยังไม่ได้ล็อกอิน');
  return (await app.acquireTokenPopup({scopes: SP_SCOPES})).accessToken;
}

async function graph(path, token){
  const r = await fetch(GRAPH + path, {headers: {Authorization: 'Bearer ' + token}});
  if (!r.ok) { const e = new Error(r.status === 401 || r.status === 403 ? 'ไม่มีสิทธิ์เข้าถึงไซต์นี้ (ตรวจ permission และ admin consent)' : r.status === 404 ? 'ไม่พบไซต์ ตรวจ Site URL อีกครั้ง' : `Microsoft Graph ตอบกลับผิดพลาด (${r.status})`); throw e; }
  return r.json();
}

async function spLoad(token){
  const u = new URL(sp.site), site = await graph(`/sites/${u.hostname}:${u.pathname.replace(/\/$/, '') || '/'}`, token);
  const items = await graph(`/sites/${site.id}/drive/root/children?$top=100&$select=name,webUrl,size,lastModifiedDateTime,folder,file`, token);
  spData = {site: {name: site.displayName || site.name, url: site.webUrl}, items: items.value || [], at: Date.now()};
}

function spValidate(){
  if (!/^(organizations|common|consumers|[0-9a-f-]{36}|[a-z0-9-]+(\.[a-z0-9-]+)+)$/i.test(sp.tenant)) return 'Tenant ID ไม่ถูกต้อง (GUID, โดเมน หรือ organizations)';
  if (!/^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(sp.client)) return 'Client ID ต้องเป็น GUID';
  try { const u = new URL(sp.site); if (u.protocol !== 'https:') throw 0; } catch { return 'Site URL ต้องเป็น https://... เช่น https://contoso.sharepoint.com/sites/team'; }
  if (!(location.protocol === 'https:' || location.hostname === 'localhost')) return 'ต้องเปิดหน้านี้ผ่าน https หรือ http://localhost (เปิดไฟล์ตรงๆ ใช้ไม่ได้)';
  return '';
}

async function spRun(interactive){
  spBusy = true; spMsg = 'กำลังเชื่อมต่อ...'; renderSp();
  try { await spLoad(await spToken(interactive)); spMsg = ''; }
  catch (e) { spData = null; spMsg = e.errorCode === 'user_cancelled' ? 'ยกเลิกการล็อกอิน' : (e.message || 'เชื่อมต่อไม่สำเร็จ'); }
  spBusy = false; renderSp();
}

function renderSp(){
  $('spOrigin').textContent = location.origin;
  [['spTenant','tenant'], ['spClient','client'], ['spSite','site']].forEach(([i, k]) => { if (document.activeElement !== $(i)) $(i).value = sp[k]; });
  const acc = spApp && spApp.getAllAccounts()[0];
  $('spConn').disabled = spBusy; $('spOut').disabled = spBusy || !acc;
  $('spConn').textContent = acc ? 'โหลดไฟล์ใหม่' : 'เชื่อมต่อ';
  $('spStat').innerHTML = spMsg ? esc(spMsg) : acc ? `<span class="spok">เชื่อมต่อแล้ว</span> · ${esc(acc.username)}` : 'ยังไม่ได้เชื่อมต่อ';
  const d = spData; const fmt = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
  $('spBody').innerHTML = d ? `<h2 class="sec">${esc(d.site.name)} <small style="font-weight:400"><a href="${esc(d.site.url)}" target="_blank" rel="noopener noreferrer">เปิดใน SharePoint ↗</a></small></h2><div class="card tbl">${d.items.length ? `<table><thead><tr><th>ชื่อ</th><th class="n">ขนาด</th><th>แก้ไขล่าสุด</th></tr></thead><tbody>${d.items.map(x => `<tr><th scope="row">${x.folder ? '📁 ' : ''}<a href="${esc(x.webUrl)}" target="_blank" rel="noopener noreferrer">${esc(x.name)}</a></th><td class="n">${x.folder ? `${x.folder.childCount} รายการ` : fmt(x.size || 0)}</td><td>${new Date(x.lastModifiedDateTime).toLocaleString('th-TH')}</td></tr>`).join('')}</tbody></table>` : '<p class="note">ไม่มีไฟล์ในไลบรารีเอกสารหลัก</p>'}</div><p class="note">แสดงสูงสุด 100 รายการแรกของไลบรารีเอกสารหลัก (ระดับบนสุด) · อัปเดต ${new Date(d.at).toLocaleString('th-TH')}</p>` : '';
}

Pages.sp = {
  nav: {label: "SharePoint", icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-7.1-7.1l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.1 0l-3 3a5 5 0 0 0 7.1 7.1l1.7-1.7"/></svg>'},
  html: `
    <h1>เชื่อมต่อ SharePoint</h1>
    <p class="sub">ล็อกอินด้วยบัญชี Microsoft แล้วอ่านไฟล์จากไซต์ SharePoint ของคุณ (อ่านอย่างเดียว) โดยหน้านี้คุยกับ Microsoft Graph โดยตรง ไม่ผ่านหลังบ้าน</p>
    <div class="card spform">
      <label>Tenant ID <small>(GUID หรือโดเมน เช่น contoso.onmicrosoft.com · ใส่ organizations ถ้าไม่ทราบ)</small><input id="spTenant" autocomplete="off" spellcheck="false" placeholder="organizations"></label>
      <label>Client ID <small>(Application ID จาก Azure app registration)</small><input id="spClient" autocomplete="off" spellcheck="false" placeholder="00000000-0000-0000-0000-000000000000"></label>
      <label>Site URL <small>(ที่อยู่ไซต์ SharePoint)</small><input id="spSite" autocomplete="off" spellcheck="false" placeholder="https://contoso.sharepoint.com/sites/team"></label>
      <div class="acts" style="flex-wrap:wrap"><button type="button" class="pri" id="spConn">เชื่อมต่อ</button><button type="button" id="spOut">ตัดการเชื่อมต่อ</button><span id="spStat" class="note" style="margin:0"></span></div>
      <details class="skguide"><summary>วิธีตั้งค่าใน Azure (ทำครั้งเดียว)</summary>
        <ol style="margin:8px 0 2px 18px;display:grid;gap:4px">
          <li>เข้า Azure Portal → Microsoft Entra ID → App registrations → New registration</li>
          <li>Redirect URI: เลือกชนิด <b>Single-page application (SPA)</b> แล้วใส่ <code id="spOrigin"></code></li>
          <li>API permissions → Microsoft Graph → Delegated: <code>User.Read</code>, <code>Sites.Read.All</code> (บางองค์กรต้องให้ผู้ดูแลกด Grant admin consent)</li>
          <li>คัดลอก Application (client) ID และ Directory (tenant) ID มาใส่ด้านบน</li>
        </ol>
      </details>
    </div>
    <div id="spBody"></div>
`,
  init() { // ผูกอีเวนต์ครั้งเดียวหลังหน้าถูกสร้างใน DOM
    $('spConn').onclick = async () => {
      sp = {tenant: $('spTenant').value.trim(), client: $('spClient').value.trim(), site: $('spSite').value.trim()};
      const bad = spValidate(); if (bad) { spMsg = bad; renderSp(); return; }
      store.set('sp', sp); spRun(true);
    };
    $('spOut').onclick = async () => {
      const acc = spApp && spApp.getAllAccounts()[0]; if (!acc) return;
      spBusy = true; renderSp();
      try { await spApp.logoutPopup({account: acc, mainWindowRedirectUri: location.origin}); } catch {}
      spData = null; spMsg = ''; spBusy = false; renderSp();
    };
  },
  render() { // เรียกทุกครั้งที่เปิดเมนูนี้
    renderSp();
  },
};
