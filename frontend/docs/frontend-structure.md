# โครงสร้างหน้าบ้าน

```
index.html            เปลือกแอป: ไซด์บาร์ + ที่ว่าง #view + #dialogs + แท็ก <link>/<script>
login.html            หน้าเข้าสู่ระบบ (แยกอิสระ)
config.js, roles.js   ค่าตั้งค่า / รายการ Role (โหลดก่อน)
css/
  themes.css          ตัวแปรสี/ฟอนต์ของแต่ละธีม
  layout.css          reset, ไซด์บาร์, โปรไฟล์, ปุ่มย่อเมนู
  components.css      ปุ่ม การ์ด ตาราง แท็บ ไดอะล็อก ฯลฯ ที่ใช้ร่วมกัน
  pages/<เมนู>.css    สไตล์เฉพาะเมนู (plan, trend, agent, sharepoint)
js/
  core.js             helper กลาง ($, esc, store, confirmDel, icBtn, drawDonut, jget) + ทะเบียน Pages
  api.js              เรียก API หลังบ้านพร้อม refresh token
  pages/<เมนู>.js     1 ไฟล์ต่อเมนู: Pages.<ชื่อ> = { nav, html, dialogs, init(), render() }
  shell.js            ลำดับเมนู (ORDER), สร้างหน้า/เมนูจากทะเบียน, show() สลับหน้าแล้วเรียก render(), ไซด์บาร์/ธีม/โปรไฟล์
```

- `init()` ผูกอีเวนต์ครั้งเดียวหลังสร้างหน้าใน DOM · `render()` วาดข้อมูลทุกครั้งที่เปิดเมนู
- เพิ่มเมนูใหม่: สร้าง `js/pages/xxx.js` ที่ลงทะเบียน `Pages.xxx` → เพิ่มบรรทัดใน `MENU` (js/shell.js — ย้ายบรรทัด = สลับลำดับ, `on:false` = ซ่อนเมนู) → เพิ่มแท็ก `<script>` ใน index.html (ก่อน shell.js)
- สคริปต์เป็นแบบ classic (ไม่ใช้ ES module) เพื่อให้เปิดผ่าน file:// ได้ ตัวแปรระดับบนสุดของทุกไฟล์จึงใช้ร่วมกัน
