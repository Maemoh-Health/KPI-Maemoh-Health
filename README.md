# KPI-Maemoh-Health

แดชบอร์ด KPI แม่เมาะ ปีงบประมาณ 2569 แยกเป็นสองหน้า

- `index.html` — สรุปและค้นหาตัวชี้วัดจากไฟล์ KPI Maemoh_2569.xlsx
- `hdc.html` — ผลประเมินตัวชี้วัดจาก HDC และสถานะ snapshot

ข้อมูล Excel ที่เก็บใน `data/kpi-2569.json` ตัดรายชื่อผู้รับผิดชอบออกแล้ว ส่วนหน้า HDC ใช้ snapshot สำรองและอ่าน snapshot ล่าสุดจาก Supabase เมื่อเชื่อมต่อได้

## Supabase

โครงการที่เชื่อมอยู่คือ **MAE MOH FINANCE CONTROL** (`xhhgxkwkmfyeukfaiitk`) ตามที่เลือกไว้ ตาราง KPI แยกจากตารางธุรกรรมเดิม:

- `public.kpi_dashboard_snapshots` — snapshot จาก Excel และ HDC
- `public.kpi_update_queue` — คิวและสถานะการอัปเดต

schema ใน `db/kpi-dashboard-schema.sql` ถูกติดตั้งในโปรเจกต์แล้ว และมี snapshot ตั้งต้นสองชุดใน `kpi_dashboard_snapshots` โดย HDC snapshot ถูกทำเครื่องหมายว่าเก่าเพื่อให้เห็นสถานะชัดเจนจนกว่าจะซิงก์รอบใหม่

ตั้ง GitHub Actions secret `HDC_SUPABASE_SERVICE_ROLE_KEY` เพื่อให้ worker อ่านคิวและเขียน snapshot ได้ ห้ามใส่ service role key ในหน้าเว็บหรือ repository

## GitHub Pages

GitHub Actions deploy ไฟล์ static เมื่อมีการ push เข้า `main` ถ้า repository ยังไม่เปิด Pages ให้เลือก **Settings → Pages → Source: GitHub Actions** หน้าสรุป KPI ใช้ข้อมูลสำรองจากไฟล์ใน repository ได้แม้ Supabase จะยังไม่พร้อม

การอัปเดต HDC ทำทีละงานใน GitHub Actions จำกัดคิวไม่ให้ชนกัน และคง snapshot เก่าไว้เมื่อ upstream ช้าหรือส่งข้อมูลไม่ครบ

