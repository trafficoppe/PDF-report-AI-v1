/** Synthetic integration tests for the real report loader and renderer. No network. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const ROOT = path.join(__dirname, '../..');
const source = name => fs.readFileSync(path.join(ROOT, name), 'utf8');
const SCRIPT = source('script.js');
const P11 = source('p11-pdf.js');
const I = 480256005;
const LEGACY = Array.from({ length: 34 }, (_, index) => 'legacy-' + index);
Object.assign(LEGACY, { 0: 'วันเวลาที่บันทึก', 14: 'ประเภทเหตุการณ์', 32: 'รหัสเหตุการณ์', 33: 'AI สรุปรายงาน' });
const EXTRA = [
  'ผลประเมินเบื้องต้น P-11', 'สถานะข้อมูลสาเหตุ', 'ที่มาของข้อมูลสาเหตุ', 'การดำเนินการเบื้องต้น',
  'หน่วยงานที่ประสาน', 'ข้อจำกัด/อันตรายคงเหลือ', 'สถานะการคืนพื้นที่', 'ผู้ยืนยันการคืนพื้นที่ (ตำแหน่ง/หน่วยงาน)',
  'วันเวลาคืนพื้นที่', 'เงื่อนไขการคืนพื้นที่', 'สถานะการแจ้ง COSHEM', 'วันเวลาแจ้ง COSHEM',
  'ช่องทางแจ้ง COSHEM', 'หน่วยงาน/ผู้รับเรื่อง COSHEM', 'เลขอ้างอิง/หลักฐานตอบรับ COSHEM', 'เวอร์ชันฟอร์ม P-11',
  'สถานะติดตาม P-11', 'อัปเดตติดตามล่าสุด'
];

function makeRow({
  recorded = '08/12/2026 16:06:36', occurred = '2026-12-08', type = 'อุบัติเหตุทั่วไป',
  code = 'INC-20261208-160636', ai = 'AI สมมติ ไม่แก้ไข', extra = null, headers = EXTRA
} = {}) {
  const row = Array(34).fill('');
  Object.assign(row, { 0: recorded, 8: occurred, 14: type, 32: code, 33: ai });
  return extra ? row.concat(headers.map(name => extra[name] || '')) : row;
}

function testDocument() {
  class Node {
    constructor() { this.children = []; this.style = {}; this.value = ''; this.disabled = false; this.raw = ''; this.text = ''; }
    appendChild(c) { this.children.push(c); return c; }
    get innerHTML() { return this.raw; }
    set innerHTML(v) { this.raw = v; this.children = []; this.text = ''; }
    get textContent() { return this.text + this.children.map(x => x.textContent).join(''); }
    set textContent(v) { this.text = String(v); this.children = []; this.raw = ''; }
    get innerText() { return this.textContent; }
    set innerText(v) { this.textContent = v; }
  }
  const button = new Node();
  const nodes = new Map();
  const document = {
    body: new Node(),
    getElementById: k => { if (!nodes.has(k)) nodes.set(k, new Node()); return nodes.get(k); },
    querySelector: key => key === '.toolbar .print-btn' ? button : null,
    querySelectorAll: () => [],
    createElement: () => new Node(),
    createTextNode: s => { const node = new Node(); node.textContent = s; return node; }
  };
  return { document, button };
}

async function open({ incident, state, parserError = false, schedule = [['08/12/2026'], ['09/12/2026']] }) {
  let prints = 0;
  const alerts = [];
  const { document, button } = testDocument();
  const context = vm.createContext({
    window: { print: () => { prints++; } }, document, console,
    MutationObserver: class { observe() {} },
    alert: m => alerts.push(m),
    INCIDENT_URL: '/incidents?gid=' + I, SCHEDULE_URL: '/schedule', OFFICER_URL: '/officer', TRAFFIC_URL: '/traffic',
    // Inject fixture rows only for the loader's local CSV calls; skip legacy unrelated download=true callbacks.
    Papa: { parse: (body, opts) => {
      if (opts.download) return null;
      const rows = body === 'INCIDENT_CSV' ? incident : (body === 'SCHEDULE_CSV' ? schedule : [['ชื่อ-สกุล']]);
      return {
        errors: body === 'INCIDENT_CSV' && parserError ? [{ type: 'Quotes' }] : [],
        data: opts.skipEmptyLines === 'greedy' ? rows.filter(row => row.some(cell => String(cell).trim())) : rows
      };
    } },
    fetch: async u => ({
      ok: u.includes('incidents') ? state !== 'http' : true,
      text: async () => u.includes('incidents') ? ({ login: '<html>Login</html>', empty: '', ok: 'INCIDENT_CSV' }[state || 'ok'])
        : (u === '/schedule' ? 'SCHEDULE_CSV' : 'OFFICER_CSV')
    })
  });
  vm.runInContext(SCRIPT, context);
  vm.runInContext(P11, context);
  await context.window.onload();
  const node = id => document.getElementById(id);
  const list = () => node('incidentDetailList').children;
  return {
    node, button, alerts, prints: () => prints,
    boxes: () => list().filter(x => x.className === 'p11-recorded').map(x => x.textContent),
    items: () => list().filter(x => x.className === 'incident-detail-item').map(x => x.innerHTML),
    order: () => list().map(x => x.className),
    choose: date => { node('datePicker').value = date; context.updateReport(); },
    print: () => context.printVerifiedReport()
  };
}

test('Exact same selected rows, AI and historical date with code; optional details adjacent', async () => {
  const h = LEGACY.concat(EXTRA);
  const app = await open({ incident: [h,
    makeRow({ occurred:'2026-12-07', code:'INC-20261208-100001', ai:'AI เดิม' }),
    makeRow({ extra: { 'ผลประเมินเบื้องต้น P-11': 'ยังไม่แน่ใจ' } }),
    makeRow({ recorded:'07/12/2026 13:00:00', ai:'ต้องไม่แสดง' })
  ] });
  assert.deepEqual(app.order(), ['incident-detail-item', 'p11-recorded', 'incident-detail-item', 'p11-recorded']);
  assert.match(app.items()[0], /AI เดิม/);
  assert.match(app.items()[1], /AI สมมติ ไม่แก้ไข/);
  assert.doesNotMatch(app.items()[1], /ยังไม่แน่ใจ|ต้องไม่แสดง/);
  assert.match(app.boxes()[0], /INC-20261208-100001.*วันที่เกิดเหตุ: 7 ธ.ค. 2569 \(บันทึกเมื่อ 8 ธ.ค. 2569\)/);
  assert.match(app.boxes()[0], /ไม่พบข้อมูลบันทึก \(ไม่ได้แปลว่าไม่ได้ดำเนินการ\)/);
  assert.match(app.boxes()[1], /ผลประเมินเบื้องต้น: ยังไม่แน่ใจ/);
  assert.equal(app.button.disabled, false);
  app.print();
  assert.equal(app.prints(), 1);
  app.choose('2026-12-09');
  assert.equal(app.node('incidentIntroText').innerText, 'ไม่พบรายการที่บันทึกในวันที่เลือก');
  assert.equal(app.boxes().length, 0);
  app.choose('2026-12-08');
  assert.equal(app.boxes().length, 2);
  app.choose('2026-12-10');
  assert.equal(app.button.disabled, true);
});

test('Valid report facts are shown without publishing private fields or asserting confirmation', async () => {
  const values = {
    'สถานะข้อมูลสาเหตุ': 'มีข้อมูลเบื้องต้น', 'ที่มาของข้อมูลสาเหตุ': 'ผู้แจ้ง',
    'การดำเนินการเบื้องต้น': 'กั้นพื้นที่', 'หน่วยงานที่ประสาน': 'หน่วยงานเจ้าของพื้นที่',
    'สถานะการคืนพื้นที่': 'คืนพื้นที่แล้ว', 'ผู้ยืนยันการคืนพื้นที่ (ตำแหน่ง/หน่วยงาน)': 'หัวหน้างาน',
    'วันเวลาคืนพื้นที่': '2026-12-08 18:30', 'เงื่อนไขการคืนพื้นที่': 'เปิดใช้บางส่วน',
    'สถานะการแจ้ง COSHEM': 'COSHEM รับเรื่องแล้ว', 'วันเวลาแจ้ง COSHEM': '08/12/2569 9:04:00',
    'ช่องทางแจ้ง COSHEM': 'โทรศัพท์', 'หน่วยงาน/ผู้รับเรื่อง COSHEM': 'PRIVATE PERSON',
    'เลขอ้างอิง/หลักฐานตอบรับ COSHEM': 'https://private.example/item', 'สถานะติดตาม P-11': 'PRIVATE FOLLOWUP',
    'อัปเดตติดตามล่าสุด': 'PRIVATE TIMESTAMP', 'ข้อจำกัด/อันตรายคงเหลือ': '<img src=x onerror=alert(7)>'
  };
  const app = await open({ incident: [LEGACY.concat(EXTRA), makeRow({ extra: values })] });
  const box = app.boxes()[0];
  assert.match(box, /ข้อมูลสาเหตุ: มีข้อมูลเบื้องต้น \(ที่มา: ผู้แจ้ง\) \(ยังไม่ใช่ผลสอบสวน\)/);
  assert.match(box, /การดำเนินการ: กั้นพื้นที่/);
  assert.match(box, /คืนพื้นที่แล้ว — 8 ธ.ค. 2569 เวลา 18:30 น. \/ หน่วยงาน\/บทบาทผู้ยืนยัน: หัวหน้างาน \/ เงื่อนไข: เปิดใช้บางส่วน \(ไม่ใช่หลักฐานยืนยันการปิดงาน\)/);
  assert.match(box, /ผู้รายงานระบุว่า COSHEM รับเรื่องแล้ว — 8 ธ.ค. 2569 เวลา 09:04 น. \/ ช่องทาง: โทรศัพท์ — ให้ตรวจหลักฐานตอบรับในระบบจำกัดสิทธิ์/);
  assert.doesNotMatch(box, /PRIVATE|private\.example|onerror/);
});

test('Incomplete and invalid details are explicitly not confirmation', async () => {
  const extra = {
    'สถานะการคืนพื้นที่': 'คืนพื้นที่แล้ว', 'วันเวลาคืนพื้นที่': '2026-02-31 25:43',
    'สถานะการแจ้ง COSHEM': 'COSHEM รับเรื่องแล้ว', 'ช่องทางแจ้ง COSHEM': 'custom-private'
  };
  const app = await open({ incident: [LEGACY.concat(EXTRA), makeRow({ extra })] });
  const box = app.boxes()[0];
  assert.match(box, /ยังไม่พบข้อมูลวันเวลาหรือผู้ยืนยันครบในรายงาน/);
  assert.match(box, /รายละเอียดวันเวลาหรือช่องทางบันทึกไม่ครบ/);
  assert.match(box, /ให้ตรวจหลักฐานตอบรับในระบบจำกัดสิทธิ์/);
  assert.doesNotMatch(box, /25:43|custom-private/);
});

test('Legacy-only schema remains printable, and excluded types do not show supplied details', async () => {
  const legacy = await open({ incident: [LEGACY, makeRow()] });
  assert.equal(legacy.button.disabled, false);
  assert.match(legacy.boxes()[0], /INC-20261208-160636.*ไม่พบข้อมูลบันทึก/);
  const extra = { 'ผลประเมินเบื้องต้น P-11':'เข้าเกณฑ์แจ้งทันที' };
  const excluded = await open({ incident: [LEGACY.concat(EXTRA), makeRow({ extra, type:'บังคับล้อ' }), makeRow({ extra, type:'ปรับ รปภ.' })] });
  assert.equal(excluded.boxes().length, 2);
  assert.ok(excluded.boxes().every(x => !/แจ้งทันที|ข้อมูลตาม OPPE-01-P-11/.test(x)));
});

test('Allowlisted optional headers follow harmless reorder, and duplicates fail closed', async () => {
  const shuffled = ['ช่องทางแจ้ง COSHEM', 'ผลประเมินเบื้องต้น P-11', 'การดำเนินการเบื้องต้น', 'การดำเนินการเบื้องต้น'];
  const extra = { 'ผลประเมินเบื้องต้น P-11':'เข้าเกณฑ์แจ้งทันที', 'การดำเนินการเบื้องต้น':'กั้นพื้นที่' };
  const app = await open({ incident: [LEGACY.concat(shuffled), makeRow({ extra, headers:shuffled })] });
  assert.match(app.boxes()[0], /เข้าเกณฑ์แจ้งทันที/);
  assert.doesNotMatch(app.boxes()[0], /กั้นพื้นที่|ช่องทาง/);
});

const BAD_HEADER = LEGACY.slice();
BAD_HEADER[33] = 'unexpected';
for (const [scenario, args] of [
  ['HTTP error', {state:'http'}],
  ['login HTML', {state:'login'}],
  ['empty CSV', {state:'empty'}],
  ['CSV parser errors', {parserError:true}],
  ['unexpected headers', {incident: [BAD_HEADER]}],
  ['truncated incident rows', {incident: [LEGACY, ['08/12/2026']]}]
]) {
  test(scenario + ' never prints as no incident', async () => {
    const app = await open({ incident: [LEGACY], ...args });
    assert.match(app.node('incidentIntroText').innerText, /โหลดข้อมูลรายงานไม่สำเร็จ/);
    assert.equal(app.button.disabled, true);
    assert.equal(app.boxes().length, 0);
    app.print();
    assert.equal(app.prints(), 0);
  });
}


test('Blank roster separator preserves all names at fixed rows, while incident blank rows are ignored', async () => {
  const schedule = [
    ['08/12/2026', 'เช้า', 'บ่าย', 'ดึก', 'หยุด', ''],
    ['09/12/2026', 'เช้า', 'บ่าย', 'ดึก', 'หยุด', ''],
    ['10/12/2026', 'เช้า', 'บ่าย', 'ดึก', 'หยุด', ''],
    ['', '', '', '', '', ''],
    ['', 'นายสมมติ หนึ่ง', 'นายสมมติ สอง', 'นายสมมติ สาม', '', 'นายสมมติ จราจร'],
    ['', 'นายสมมติ สี่', '', '', '', ''],
    ['', '', '', '', '', ''],
    ['', 'นายสมมติ ห้า', '', '', '', ''],
    ['', 'นายสมมติ นอกช่วง', '', '', '', '']
  ];
  const app = await open({ incident: [LEGACY, ['   '], makeRow()], schedule });
  assert.equal(app.button.disabled, false);
  const roster = app.node('shiftTableBody').textContent;
  for (const n of ['หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'จราจร']) assert.match(roster, new RegExp('นายสมมติ ' + n));
  assert.doesNotMatch(roster, /นายสมมติ นอกช่วง/);
  assert.equal(app.items().length, 1);
});
