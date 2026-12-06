// เรียก API หลังบ้าน (แนบ access token, ต่ออายุด้วย refresh token ให้อัตโนมัติ)
const API = ((window.APP_CONFIG || {}).apiBase || '/api/v1/auth').replace(/\/auth$/, '');
const authGet = () => { try { return JSON.parse(localStorage.getItem('auth')) || {}; } catch { return {}; } };
// ใช้ promise เดียวร่วมกัน: refresh token ใช้ได้ครั้งเดียว ยิงซ้อนกันหลังบ้านจะถือว่า reuse แล้วเตะออกจากระบบ
// shortcut: กันได้เฉพาะในแท็บเดียว ถ้าเปิดหลายแท็บพร้อมกันค่อยใช้ navigator.locks
let refreshing;
const refreshTok = () => refreshing ||= doRefresh().finally(() => { refreshing = null; });
async function doRefresh(){
  const rt = authGet().refreshToken; if (!rt) return false;
  try {
    const r = await fetch(API + '/auth/refresh', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({refreshToken: rt})});
    if (!r.ok) return false;
    const d = (await r.json()).data; localStorage.setItem('auth', JSON.stringify({accessToken: d.accessToken, refreshToken: d.refreshToken})); return true;
  } catch { return false; }
}
// ตัวบอกการโหลด: แสดงตราบที่ยังมีคำขอค้างอยู่ (CSS หน่วง 150ms กันกะพริบตอนตอบเร็ว)
const spin = document.body.appendChild(Object.assign(document.createElement('div'), {id: 'loading'}));
spin.setAttribute('role', 'status');
let pending = 0;
const busy = d => { pending += d; spin.classList.toggle('on', pending > 0); spin.textContent = pending > 0 ? 'กำลังโหลด...' : ''; };
async function api(...args){
  busy(1);
  try { return await apiCall(...args); } finally { busy(-1); }
}
async function apiCall(path, method = 'GET', body, retry = true){
  const res = await fetch(API + path, {method, headers: {Authorization: 'Bearer ' + authGet().accessToken, ...(body && {'Content-Type': 'application/json'})}, body: body && JSON.stringify(body)});
  if (res.status === 401) { if (retry && await refreshTok()) return apiCall(path, method, body, false); location.href = 'login.html'; throw new Error('เซสชันหมดอายุ'); }
  if (!res.ok) { const j = await res.json().catch(() => ({})); const er = j.error || {}, dt = Array.isArray(er.details) ? ': ' + er.details.map(x => (x.field ? x.field + ' ' : '') + x.message).join('; ') : ''; throw Object.assign(new Error((er.message || 'ดำเนินการไม่สำเร็จ (' + res.status + ')') + dt), {code: er.code, status: res.status}); }
  if (res.status === 204) return null;
  return (res.headers.get('content-type') || '').includes('json') ? (await res.json()).data : res.text();
}
