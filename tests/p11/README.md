# ชุดทดสอบ OPPE-01-P-11 (หน้า PDF)

ใช้ CSV สมมติทั้งหมด ไม่ดึงชีตจริง คำขอออกนอกเครื่องถูกตัดทิ้งทุกตัว

```
SITE_DIR=. TESTENV=<โฟลเดอร์ที่มี node_modules ของ papaparse, chart.js> node --test tests/p11/pdf.test.js
# เทียบกับโค้ดเดิม: SITE_DIR=<สำเนา main> EXPECT_P11=0 node --test tests/p11/pdf.test.js
```
