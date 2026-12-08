/**
 * ทดสอบหน้า PDF ด้วยเบราว์เซอร์จริง + CSV สมมติ (ไม่ดึงชีตจริง)
 * SITE_DIR=<โฟลเดอร์ PDF> TESTENV=<โฟลเดอร์ node_modules> EXPECT_P11=1|0 node --test tests/p11/pdf.test.js
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');

const SITE_DIR = process.env.SITE_DIR || path.resolve(__dirname, '../..');
const TESTENV = process.env.TESTENV || '/home/claude/p11-testenv';
const EXPECT_P11 = process.env.EXPECT_P11 !== '0';
const OUT = process.env.OUT_JSON || '';
const SHOTS = process.env.SHOTS || '';
const NM = path.join(TESTENV, 'node_modules');
const results = [];
let browser;
before(async () => { browser = await chromium.launch(process.env.CHROMIUM_EXECUTABLE ? { executablePath: process.env.CHROMIUM_EXECUTABLE } : {}); });
after(async () => { if (browser) await browser.close(); if (OUT) fs.writeFileSync(OUT, JSON.stringify(results, null, 2)); });
function run(name, fn, { p11Only = false } = {}) {
  test(name, async (t) => {
    if (p11Only && !EXPECT_P11) { results.push({ suite: 'pdf', name, status: 'SKIP', note: 'ไม่มีในโค้ดเดิม' }); t.skip(); return; }
    try { await fn(); results.push({ suite: 'pdf', name, status: 'PASS' }); }
    catch (e) { results.push({ suite: 'pdf', name, status: 'FAIL', note: e.message.split('\n')[0] }); throw e; }
  });
}

// ---------- CSV สมมติ ----------
const ORIGINAL = ['วันเวลาที่บันทึก', 'ชื่อผู้รายงาน', 'เบอร์โทรผู้รายงาน', 'ชื่อผู้แจ้ง', 'เบอร์โทรผู้แจ้ง', 'ช่องทางรับแจ้ง', 'ประเภทผู้แจ้ง', 'หน่วยงานที่แจ้ง', 'วันที่เกิดเหตุ', 'เวลาเกิดเหตุ', 'เวลาได้รับแจ้ง', 'เวลาเข้าถึงที่เกิดเหตุ', 'สถานที่เกิดเหตุ', 'พิกัด (Lat, Lng)', 'ประเภทเหตุการณ์', 'พาหนะคันที่ 1', 'ประเภทผู้ขับขี่คันที่ 1', 'คู่กรณี/พาหนะคันที่ 2', 'ประเภทผู้ขับขี่คันที่ 2', 'การเสียหายของทรัพย์สิน', 'รายละเอียดทรัพย์สินเสียหาย', 'การมีผู้บาดเจ็บ/ผู้ป่วย', 'จำนวนคนเจ็บ/ป่วย', 'รายละเอียดผู้บาดเจ็บ/ป่วยทั้งหมด', 'สาเหตุของเหตุการณ์', 'วิธีการเคลื่อนย้าย', 'ส่งต่อสถานพยาบาลปลายทาง', 'เวลาที่รถบริการเข้าถึง', 'เวลาที่ส่งถึงสถานพยาบาล', 'รายละเอียดเหตุการณ์เพิ่มเติม', 'ลิงก์รูปภาพเหตุการณ์', 'ข้อมูลสรุป KPI', 'รหัสเหตุการณ์', 'AI สรุปรายงาน'];
const NEW = ['ผลประเมินเบื้องต้น P-11', 'สถานะข้อมูลสาเหตุ', 'ที่มาของข้อมูลสาเหตุ', 'การดำเนินการเบื้องต้น', 'หน่วยงานที่ประสาน', 'ข้อจำกัด/อันตรายคงเหลือ', 'สถานะการคืนพื้นที่', 'ผู้ยืนยันการคืนพื้นที่ (ตำแหน่ง/หน่วยงาน)', 'วันเวลาคืนพื้นที่', 'เงื่อนไขการคืนพื้นที่', 'สถานะการแจ้ง COSHEM', 'วันเวลาแจ้ง COSHEM', 'ช่องทางแจ้ง COSHEM', 'หน่วยงาน/ผู้รับเรื่อง COSHEM', 'เลขอ้างอิง/หลักฐานตอบรับ COSHEM', 'เวอร์ชันฟอร์ม P-11'];

function row(rec, incDate, type, code, ai, p11) {
  const r = ORIGINAL.map(() => '');
  r[0] = rec; r[1] = 'ผู้ทดสอบ สมมติ'; r[8] = incDate; r[14] = type; r[32] = code; r[33] = ai;
  return p11 ? r.concat(NEW.map(h => p11[h] || '')) : r;
}
const csvCell = v => /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
const toCsv = rows => rows.map(r => r.map(csvCell).join(',')).join('\n');

function incidentsCsv(withNewCols) {
  const pad = (r) => withNewCols && r.length === 34 ? r.concat(NEW.map(() => '')) : r;
  const header = withNewCols ? ORIGINAL.concat(NEW) : ORIGINAL;
  const rows = [
    pad(row('01/12/2026 08:10:00', '2026-12-01', 'รับส่งผู้ป่วย', 'INC-20261201-081000', 'ข้อความ AI แถวเก่า (สมมติ)')),
    pad(row('01/12/2026 17:30:00', '2026-12-01', 'เพลิงไหม้', 'INC-20261201-173000', 'ข้อความ AI แถวใหม่ (สมมติ)', withNewCols ? {
      'ผลประเมินเบื้องต้น P-11': 'เข้าเกณฑ์แจ้งทันที', 'สถานะข้อมูลสาเหตุ': 'ยังไม่ทราบ', 'การดำเนินการเบื้องต้น': 'กั้นพื้นที่',
      'หน่วยงานที่ประสาน': 'หน่วยงานเจ้าของพื้นที่', 'สถานะการคืนพื้นที่': 'คืนพื้นที่แล้ว', 'ผู้ยืนยันการคืนพื้นที่ (ตำแหน่ง/หน่วยงาน)': 'หัวหน้างาน',
      'วันเวลาคืนพื้นที่': '2026-12-01 19:00', 'เงื่อนไขการคืนพื้นที่': 'เปิดใช้บางส่วน', 'สถานะการแจ้ง COSHEM': 'COSHEM รับเรื่องแล้ว',
      'วันเวลาแจ้ง COSHEM': '2026-12-01 17:12', 'ช่องทางแจ้ง COSHEM': 'โทรศัพท์', 'หน่วยงาน/ผู้รับเรื่อง COSHEM': 'ชื่อส่วนตัวสมมติ', 'เลขอ้างอิง/หลักฐานตอบรับ COSHEM': 'https://private.example/abc', 'ข้อจำกัด/อันตรายคงเหลือ': '<script>window.__xss=1</script>', 'เวอร์ชันฟอร์ม P-11': 'p11-phase1-2026-12'
    } : null)),
    pad(row('01/12/2026 09:00:00', '2026-11-30', 'บังคับล้อ', 'INC-20261201-090000', 'ข้อความ AI บังคับล้อ (สมมติ)')),
    pad(row('02/12/2026 10:00:00', '2026-12-02', 'อุบัติเหตุทั่วไป', 'INC-20261202-100000', 'วันอื่น ไม่ควรแสดง')),
  ];
  return toCsv([header].concat(rows));
}
const SCHEDULE = toCsv([
  ['01/12/2026', 'เช้า', 'บ่าย', 'ดึก', 'หยุด', ''], ['02/12/2026', 'บ่าย', 'ดึก', 'หยุด', 'เช้า', ''], ['03/12/2026', 'ดึก', 'หยุด', 'เช้า', 'บ่าย', ''], ['', '', '', '', '', ''],
  ['', 'นายสมมติ หนึ่ง', 'นายสมมติ สอง', 'นายสมมติ สาม', 'นายสมมติ สี่', 'นายสมมติ ห้า'],
  ['', '', '', '', '', ''], ['', '', '', '', '', ''], ['', '', '', '', '', '']]);
const OFFICER = toCsv([['ชื่อ-สกุล', 'ตำแหน่ง'], ['นายสมมติ หนึ่ง', 'สายตรวจ1']]);

async function openPdf({ withNewCols }) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const blocked = [];
  page.on('pageerror', e => blocked.push('pageerror: ' + e.message));
  await page.route('**/*', async (route) => {
    const url = route.request().url();
    if (url.startsWith('http://site.test/')) {
      const rel = url.replace('http://site.test/', '').split('?')[0] || 'index.html';
      const fp = path.join(SITE_DIR, decodeURIComponent(rel));
      if (!fs.existsSync(fp)) return route.fulfill({ status: 404, body: '' });
      const type = fp.endsWith('.js') ? 'application/javascript' : fp.endsWith('.css') ? 'text/css' : fp.endsWith('.png') ? 'image/png' : 'text/html';
      return route.fulfill({ status: 200, contentType: type, body: fs.readFileSync(fp) });
    }
    if (url.includes('PapaParse/5.3.2/papaparse.min.js')) return route.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(path.join(NM, 'papaparse/papaparse.min.js')) });
    if (url === 'https://cdn.jsdelivr.net/npm/chart.js') return route.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(path.join(NM, 'chart.js/dist/chart.umd.min.js')) });
    if (url.includes('docs.google.com/spreadsheets')) {
      const gid = (url.match(/gid=(\d+)/) || [])[1];
      const body = gid === '480256005' ? incidentsCsv(withNewCols) : gid === '371055398' ? SCHEDULE : gid === '1850713009' ? OFFICER : 'a,b\n';
      return route.fulfill({ status: 200, contentType: 'text/csv; charset=utf-8', body });
    }
    if (url.includes('drive.google.com/thumbnail')) return route.fulfill({ status: 404, body: '' });
    blocked.push(url);
    return route.abort();
  });
  await page.goto('http://site.test/index.html');
  await page.waitForFunction(() => document.getElementById('datePicker').value !== '', null, { timeout: 8000 });
  await page.evaluate(() => { document.getElementById('datePicker').value = '2026-12-01'; updateReport(); });
  await page.waitForTimeout(400);
  return { ctx, page, blocked };
}

async function snapshot(page) {
  return page.evaluate(() => ({
    intro: document.getElementById('incidentIntroText').innerText,
    summary: document.getElementById('incidentSummaryList').innerText,
    items: [...document.querySelectorAll('#incidentDetailList > .incident-detail-item')].map(e => e.innerText.trim()),
    boxes: [...document.querySelectorAll('#incidentDetailList > .p11-recorded')].map(e => e.innerText.trim()),
    xss: window.__xss || 0,
  }));
}

let beforeSnap = null;
for (const withNewCols of [false, true]) run(`เลือกวันที่เดิม: แถวที่เลือกและข้อความ AI ไม่เปลี่ยน (ชีต${withNewCols ? 'มี' : 'ยังไม่มี'}คอลัมน์ใหม่)`, async () => {
  const { ctx, page } = await openPdf({ withNewCols });
  const s = await snapshot(page);
  assert.equal(s.intro, 'พบเหตุการณ์ไม่ปกติ โดยมีรายละเอียดดังนี้');
  assert.equal(s.items.length, 3, 'ต้องเลือก 3 แถวตามวันที่บันทึก (คอลัมน์ A) ตามเดิม');
  assert.match(s.items[0], /ข้อความ AI แถวเก่า/);
  assert.ok(!s.items.some(t => /วันอื่น/.test(t)));
  const f = path.join(require('os').tmpdir(), `p11-pdf-items-${withNewCols ? 'newcols' : 'oldcols'}-${EXPECT_P11 ? 'after' : 'before'}.json`);
  fs.writeFileSync(f, JSON.stringify({ intro: s.intro, summary: s.summary, items: s.items }));
  await ctx.close();
});

run('แถวเก่า/ชีตยังไม่มีคอลัมน์ใหม่: แสดงรหัส และ "ไม่พบข้อมูลบันทึก"', async () => {
  const { ctx, page, blocked } = await openPdf({ withNewCols: false });
  const s = await snapshot(page);
  assert.equal(s.boxes.length, 3);
  assert.match(s.boxes[0], /INC-20261201-081000/);
  assert.match(s.boxes[0], /ข้อมูลตาม OPPE-01-P-11: ไม่พบข้อมูลบันทึก/);
  assert.match(s.boxes[0], /ไม่ใช่ข้อความสรุปโดย AI/);
  assert.match(s.boxes[0], /ไม่ได้แปลว่าไม่ได้ดำเนินการ/);
  assert.deepEqual(blocked.filter(u => !/fonts\.(googleapis|gstatic)/.test(u)), []);
  await ctx.close();
}, { p11Only: true });

run('แถวใหม่: แสดงข้อมูลที่บันทึกแยกจาก AI และกันโค้ดแปลกปลอม', async () => {
  const { ctx, page } = await openPdf({ withNewCols: true });
  const s = await snapshot(page);
  const b = s.boxes[1];
  assert.match(b, /รหัสเหตุการณ์: INC-20261201-173000/);
  assert.match(b, /ผลประเมินเบื้องต้น: เข้าเกณฑ์แจ้งทันที/);
  assert.match(b, /ข้อมูลสาเหตุ: ยังไม่ทราบ \(ยังไม่ใช่ผลสอบสวน\)/);
  assert.match(b, /การคืนพื้นที่ \(ตามที่บันทึก\): คืนพื้นที่แล้ว — 1 ธ.ค. 2569 เวลา 19:00 น. \/ หน่วยงาน\/บทบาทผู้ยืนยัน: หัวหน้างาน \/ เงื่อนไข: เปิดใช้บางส่วน \(ไม่ใช่หลักฐานยืนยันการปิดงาน\)/);
  assert.match(b, /ผู้รายงานระบุว่า COSHEM รับเรื่องแล้ว — 1 ธ.ค. 2569 เวลา 17:12 น. \/ ช่องทาง: โทรศัพท์ — ให้ตรวจหลักฐานตอบรับในระบบจำกัดสิทธิ์/);
  assert.doesNotMatch(b, /window\.__xss|ชื่อส่วนตัวสมมติ|private\.example/);
  assert.equal(s.xss, 0);
  assert.ok(!s.items[1].includes('เข้าเกณฑ์แจ้งทันที'), 'ข้อความ AI ไม่ถูกแก้');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'pdf-after.png'), fullPage: true });
  await ctx.close();
}, { p11Only: true });

run('วันที่เกิดเหตุต่างจากวันที่บันทึก: แสดงทั้งสองวัน บังคับล้อไม่แสดงส่วน P-11', async () => {
  const { ctx, page } = await openPdf({ withNewCols: true });
  const s = await snapshot(page);
  const b = s.boxes[2];
  assert.match(b, /วันที่เกิดเหตุ: 30 พ.ย. 2569 \(บันทึกเมื่อ 1 ธ.ค. 2569\)/);
  assert.ok(!/OPPE-01-P-11/.test(b));
  assert.ok(!/วันที่เกิดเหตุ/.test(s.boxes[0]), 'วันเดียวกันไม่ต้องแสดงซ้ำ');
  await ctx.close();
}, { p11Only: true });

run('วันที่ไม่พบรายการ: ไม่สรุปว่าไม่มีเหตุ และไม่มีกล่อง P-11', async () => {
  const { ctx, page } = await openPdf({ withNewCols: true });
  await page.evaluate(() => { document.getElementById('datePicker').value = '2026-12-03'; updateReport(); });
  await page.waitForTimeout(200);
  const s = await snapshot(page);
  assert.equal(s.intro, EXPECT_P11 ? 'ไม่พบรายการที่บันทึกในวันที่เลือก' : 'เหตุการณ์ปกติ');
  assert.equal(s.boxes.length, 0);
  await ctx.close();
});
