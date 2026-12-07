// ค่าตั้งต้นการเชื่อมหลังบ้าน ใช้ร่วมกันทั้ง login.html และ index.html — แก้ที่ไฟล์นี้ที่เดียว
window.APP_CONFIG = {
  apiBase: ['localhost', '127.0.0.1', ''].includes(location.hostname) ? 'http://localhost:3000/api/v1/auth' : 'https://man-made-easy.onrender.com/api/v1/auth',   // URL ฐานของ auth.routes.ts เช่น 'http://localhost:3000/api/auth' (ถ้าเปิดไฟล์ตรงๆ ต้องใส่ URL เต็ม และหลังบ้านต้องเปิด CORS ให้)
  googleClientId: '758963534216-bce2ae9dqahc1feunr8krp5eos0pkdm7.apps.googleusercontent.com',   // Google OAuth Client ID สำหรับปุ่ม Google (เว้นว่าง = ปุ่มจะแจ้งว่ายังไม่ตั้งค่า)
  // ชื่อ field ใน request/response ที่หลังบ้านใช้ (ปรับให้ตรงกับ controller จริง)
  fields: {accessToken: 'accessToken', refreshToken: 'refreshToken', googleIdToken: 'idToken'},
};
