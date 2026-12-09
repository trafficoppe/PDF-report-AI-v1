let incidentsData = [];
let incidentDataReady = false;
let reportDateReady = false;
let reportRevision = 0;
let scheduleData = [];
let archivedScheduleRequest = null;
let officerMap = {}; 

const cleanStr = (str) => str ? str.replace(/\s+/g, ' ').trim() : '';

// แปลงลิงก์ Google Drive จาก คอลัมน์ AC ให้แสดงผลเป็นภาพได้
function convertDriveUrl(url) {
  if (!url) return '';
  let match = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/id=([a-zA-Z0-9_-]+)/);
  if (match && match[1]) {
    return `https://drive.google.com/thumbnail?id=${match[1]}&sz=w1000`;
  }
  return url;
}

async function fetchReportCsv(url, skipEmptyLines = false) {
  const res = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('csv-http');
  const body = await res.text();
  if (!body.trim() || /^\s*</.test(body)) throw new Error('csv-format');
  const parsed = Papa.parse(body, { delimiter: ',', skipEmptyLines });
  if (parsed.errors.length) throw new Error('csv-parse');
  return parsed.data;
}

function syncReportPrintButton() {
  const button = document.querySelector('.toolbar .print-btn');
  if (button) button.disabled = !incidentDataReady || !reportDateReady;
}

function printVerifiedReport() {
  if (incidentDataReady && reportDateReady) window.print();
}

async function loadData() {
  incidentDataReady = false;
  reportDateReady = false;
  syncReportPrintButton();
  try {
    const [rows, shifts, people] = await Promise.all([
      fetchReportCsv(INCIDENT_URL, 'greedy'),
      fetchReportCsv(SCHEDULE_URL).catch(() => null),
      fetchReportCsv(OFFICER_URL).catch(() => [])
    ]);
    const headers = rows[0] || [];
    if (cleanStr(headers[0]) !== 'วันเวลาที่บันทึก' ||
        cleanStr(headers[14]) !== 'ประเภทเหตุการณ์' ||
        cleanStr(headers[33]) !== 'AI สรุปรายงาน' ||
        rows.slice(1).some(row => row.length < 34 || !parseDateString(row[0]))) {
      throw new Error('incident-csv-schema');
    }

    incidentsData = rows;
    scheduleData = shifts;
    buildOfficerMap(people);
    incidentDataReady = true;
    setInitialDatePickerDate();
  } catch (error) {
    incidentDataReady = false;
    reportDateReady = false;
    syncReportPrintButton();
    document.getElementById('incidentSummaryList').innerHTML = '';
    document.getElementById('incidentDetailSection').style.display = 'none';
    const message = 'โหลดข้อมูลรายงานไม่สำเร็จ กรุณาเปิดหน้าใหม่ก่อนพิมพ์รายงาน';
    document.getElementById('incidentIntroText').innerText = message;
    alert(message);
  }
}

function buildOfficerMap(officerData) {
  officerMap = {};
  for (let i = 1; i < officerData.length; i++) {
    let row = officerData[i];
    if (row && row[0] && row[1]) {
      let name = cleanStr(row[0]);
      let position = cleanStr(row[1]);
      if (name !== "ชื่อ-สกุล" && !name.includes("ผลัด") && name !== "วันที่") {
        officerMap[name] = position;
      }
    }
  }
  
  officerMap["นายบุญฤทธิ์ สายลือนาม"] = "วิทยุสื่อสาร";
  officerMap["บุญฤทธิ์ สายลือนาม"] = "วิทยุสื่อสาร";
}

function parseDateString(str) {
  if (!str) return null;
  let clean = str.trim().split(' ')[0];
  
  if (clean.includes('-')) {
    let parts = clean.split('-');
    if (parts.length === 3) {
      let y = parseInt(parts[0], 10);
      let m = parseInt(parts[1], 10);
      let d = parseInt(parts[2], 10);
      if (y > 2400) y -= 543;
      return { day: d, month: m, year: y };
    }
  }
  
  if (clean.includes('/')) {
    let parts = clean.split('/');
    if (parts.length === 3) {
      let d = parseInt(parts[0], 10);
      let m = parseInt(parts[1], 10);
      let y = parseInt(parts[2], 10);
      if (y < 100) y += (y < 50 ? 2000 : 2500);
      if (y > 2400) y -= 543;
      return { day: d, month: m, year: y };
    }
  }
  return null;
}

function isSameDateObj(d1, d2) {
  if (!d1 || !d2) return false;
  return d1.day === d2.day && d1.month === d2.month && d1.year === d2.year;
}

function setInitialDatePickerDate() {
  const picker = document.getElementById('datePicker');
  if (picker.value) return updateReport();
  
  for (let i = 0; i < (scheduleData || []).length; i++) {
    let row = scheduleData[i];
    if (!row || !row[0]) continue;
    let parsed = parseDateString(row[0]);
    if (parsed) {
      let yyyy = parsed.year;
      let mm = String(parsed.month).padStart(2, '0');
      let dd = String(parsed.day).padStart(2, '0');
      picker.value = `${yyyy}-${mm}-${dd}`;
      break;
    }
  }
  
  if (!picker.value) {
    const dates = incidentsData.slice(1).map(row => toPickerValue(parseDateString(row[0]))).filter(Boolean).sort();
    picker.value = dates.at(-1) || new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }
  updateReport();
}

function toPickerValue(date) {
  if (!date) return '';
  return [date.year, String(date.month).padStart(2, '0'), String(date.day).padStart(2, '0')].join('-');
}

function setTableStatus(id, message) {
  const body = document.getElementById(id);
  body.replaceChildren();
  if (!message) return;
  const row = body.insertRow();
  const cell = row.insertCell();
  cell.colSpan = body.closest('table').tHead.rows[0].cells.length;
  cell.style.textAlign = 'center';
  cell.textContent = message;
}

async function updateReport() {
  const revision = ++reportRevision;
  const current = () => revision === reportRevision;
  reportDateReady = false;
  syncReportPrintButton();
  if (!incidentDataReady) return;

  const date = parseDateString(document.getElementById('datePicker').value);
  const setText = (id, value) => { document.getElementById(id).innerText = value; };
  document.getElementById('incidentSummaryList').replaceChildren();
  document.getElementById('incidentDetailList').replaceChildren();
  document.getElementById('incidentDetailSection').style.display = 'none';
  setText('incidentAiNotice', '');
  setText('incidentIntroText', '');
  setTableStatus('shiftTableBody', '');
  setTableStatus('guardTableBody', '');
  clearTrafficCharts(date ? 'กำลังโหลดข้อมูลสถิติจราจร…' : '');

  const formattedDate = formatThaiDateFromObj(date);
  setText('docSubject', formattedDate ? 'รายงานเหตุการณ์ วันที่ ' + formattedDate : 'รายงานเหตุการณ์');
  setText('reportDateText', formattedDate || '…');
  if (!date) return;

  renderIncidentSummary(date);

  setTableStatus('guardTableBody', 'กำลังโหลดจำนวน รปภ. เอกชน…');
  await Promise.all([
    renderSelectedSchedule(date, current).catch(() => {
      if (current()) setTableStatus('shiftTableBody', 'โหลดข้อมูลตารางเวรไม่สำเร็จ');
    }),
    fetchGuardData(date, current).catch(() => {
      if (current()) setTableStatus('guardTableBody', 'โหลดข้อมูล รปภ. เอกชนไม่สำเร็จ');
    }),
    fetchTrafficData(date, current).catch(() => {
      if (current()) clearTrafficCharts('โหลดข้อมูลสถิติจราจรไม่สำเร็จ');
    })
  ]);
  if (!current()) return;
  reportDateReady = true;
  syncReportPrintButton();
}


function getArchivedSchedule() {
  if (!archivedScheduleRequest) {
    const url = new URL(SCHEDULE_URL);
    url.searchParams.set('gid', '2026111901');
    // Keep empty rows: group membership is stored at a fixed offset from each title.
    archivedScheduleRequest = fetchReportCsv(url).catch(error => {
      archivedScheduleRequest = null;
      throw error;
    });
  }
  return archivedScheduleRequest;
}

function findArchivedRoster(rows, date) {
  const titles = rows.flatMap((row, i) => cleanStr(row?.[0]).startsWith('ตารางเวรประจำเดือน') ? [i] : []);
  const matches = [];
  for (let j = 0; j < titles.length; j++) {
    // Expected block is a copy of columns A:F of the original monthly tab.
    // The title is row 2 and the staff names are rows 5–8.
    const start = titles[j] - 1;
    const end = titles[j + 1] ?? rows.length;
    if (start < 0 || cleanStr(rows[start + 3]?.[1]) !== 'ผลัด 1' ||
        cleanStr(rows[start + 3]?.[5]) !== 'จราจร') continue;
    const block = rows.slice(start, end);
    for (let i = 12; i < block.length; i++) {
      if (isSameDateObj(parseDateString(block[i]?.[0]), date)) matches.push({ block, i });
    }
  }
  if (matches.length > 1) throw new Error('archive-duplicate-date');
  return matches[0] || null;
}

async function renderSelectedSchedule(date, current) {
  const index = (scheduleData || []).findIndex(row => isSameDateObj(parseDateString(row?.[0]), date));
  if (index >= 0) {
    renderShiftTable(index, scheduleData);
    return;
  }
  setTableStatus('shiftTableBody', 'กำลังค้นตารางเวรย้อนหลัง…');
  const rows = await getArchivedSchedule();
  if (!current()) return;
  const match = findArchivedRoster(rows, date);
  if (match) renderShiftTable(match.i, match.block, true);
  else setTableStatus('shiftTableBody', scheduleData ? 'ไม่พบข้อมูลตารางเวรในวันที่เลือก' : 'โหลดตารางเวรปัจจุบันไม่สำเร็จ และไม่พบวันที่นี้ในตารางย้อนหลัง');
}

function renderShiftTable(rowIndex, monthlyRows, archived = false) {
  const row = monthlyRows[rowIndex];
  
  const getNamesFromCol = (colIdx) => {
    let names = [];
    for (let r = 4; r <= 7; r++) { 
      if (monthlyRows[r] && monthlyRows[r][colIdx]) {
        let name = cleanStr(monthlyRows[r][colIdx]);
        if (name && (officerMap[name] || name.startsWith("นาย") || name.startsWith("นาง"))) {
          names.push(name);
        }
      }
    }
    return names;
  };

  const groups = {
    "ผลัด 1": getNamesFromCol(1),
    "ผลัด 2": getNamesFromCol(2),
    "ผลัด 3": getNamesFromCol(3),
    "ผลัด 4": getNamesFromCol(4),
    "จราจร":  getNamesFromCol(5) 
  };

  let morningGroup = [], afternoonGroup = [], nightGroup = [];
  const trafficGroup = archived && cleanStr(row[5]) === 'พักกะ' ? [] : groups["จราจร"];
  
  for (let col = 1; col <= 4; col++) {
    let shiftType = cleanStr(row[col]);
    let groupName = `ผลัด ${col}`;
    if (shiftType === "เช้า") morningGroup = groups[groupName];
    if (shiftType === "บ่าย") afternoonGroup = groups[groupName];
    if (shiftType === "ดึก") nightGroup = groups[groupName];
  }

  const tbody = document.getElementById('shiftTableBody');
  tbody.innerHTML = '';

  const createPatrolRows = (shiftName, time, members) => {
    let validMembers = members.filter(m => officerMap[m] || m.startsWith("นาย") || m.startsWith("นาง"));
    if (validMembers.length === 0) return;

    const rolesTemplate = ["สายตรวจ1", "สายตรวจ2", "สายตรวจ3", "วิทยุสื่อสาร"];
    let matchedMembers = ["", "", "", ""];
    let usedMembers = new Set();

    validMembers.forEach(m => {
      let role = officerMap[m];
      let idx = rolesTemplate.indexOf(role);
      if (idx !== -1 && matchedMembers[idx] === "") {
        matchedMembers[idx] = m;
        usedMembers.add(m); 
      }
    });

    let leftoverMembers = validMembers.filter(m => !usedMembers.has(m));
    for (let i = 0; i < rolesTemplate.length; i++) {
      if (matchedMembers[i] === "" && leftoverMembers.length > 0) {
        matchedMembers[i] = leftoverMembers.shift();
      }
    }

    let finalRows = [];
    for (let i = 0; i < 4; i++) {
      if (matchedMembers[i] !== "") {
        finalRows.push({ role: rolesTemplate[i], name: matchedMembers[i] });
      }
    }

    if (finalRows.length === 0) return;

    let shiftCell = document.createElement('td');
    shiftCell.rowSpan = finalRows.length;
    shiftCell.innerHTML = `<b>${shiftName}</b><br>${time}`;
    shiftCell.style.textAlign = 'center';

    finalRows.forEach((rowObj, index) => {
      let tr = document.createElement('tr');
      tr.title = "ดับเบิลคลิกเพื่อลบรายชื่อนี้"; 
      tr.style.cursor = "pointer";

      tr.ondblclick = function() {
        let hasShiftCell = tr.contains(shiftCell);
        if (hasShiftCell) { 
          if (shiftCell.rowSpan > 1) { 
            let nextTr = tr.nextElementSibling;
            shiftCell.rowSpan -= 1;
            nextTr.insertBefore(shiftCell, nextTr.firstChild); 
          }
        } else { 
          shiftCell.rowSpan -= 1; 
        }
        tr.remove(); 
      };
      
      if (index === 0) {
        tr.appendChild(shiftCell);
      }
      
      let td2 = document.createElement('td');
      td2.innerText = rowObj.role;
      td2.style.textAlign = 'center';
      
      let td3 = document.createElement('td');
      td3.innerText = rowObj.name;
      td3.style.textAlign = 'left'; 
      td3.style.paddingLeft = '15px';
      
      tr.appendChild(td2);
      tr.appendChild(td3);
      tbody.appendChild(tr);
    });
  };

  const createTrafficRows = (shiftName, time, members) => {
    let validMembers = members.filter(m => officerMap[m] || m.startsWith("นาย") || m.startsWith("นาง"));
    if (validMembers.length === 0) return;

    let shiftCell = document.createElement('td');
    shiftCell.rowSpan = validMembers.length;
    shiftCell.innerHTML = `<b>${shiftName}</b><br>${time}`;
    shiftCell.style.textAlign = 'center';

    validMembers.forEach((m, index) => {
      let tr = document.createElement('tr');
      tr.title = "ดับเบิลคลิกเพื่อลบรายชื่อนี้";
      tr.style.cursor = "pointer";

      tr.ondblclick = function() {
        let hasShiftCell = tr.contains(shiftCell);
        if (hasShiftCell) {
          if (shiftCell.rowSpan > 1) {
            let nextTr = tr.nextElementSibling;
            shiftCell.rowSpan -= 1;
            nextTr.insertBefore(shiftCell, nextTr.firstChild);
          }
        } else {
          shiftCell.rowSpan -= 1;
        }
        tr.remove();
      };

      if (index === 0) {
        tr.appendChild(shiftCell);
      }
      
      let td2 = document.createElement('td');
      td2.innerText = "จราจร";
      td2.style.textAlign = 'center';
      
      let td3 = document.createElement('td');
      td3.innerText = m;
      td3.style.textAlign = 'left'; 
      td3.style.paddingLeft = '15px';
      
      tr.appendChild(td2);
      tr.appendChild(td3);
      tbody.appendChild(tr);
    });
  };

  createPatrolRows("ผลัดเช้า", "07.00 - 15.00 น.", morningGroup);
  createPatrolRows("ผลัดบ่าย", "15.00 - 23.00 น.", afternoonGroup);
  createPatrolRows("ผลัดกลางคืน", "23.00 - 07.00 น.", nightGroup);
  createTrafficRows("เจ้าหน้าที่จราจร", "08.00 - 16.00 น.", trafficGroup);
}

function renderIncidentSummary(targetDateObj) {
  const summaryDiv = document.getElementById('incidentSummaryList');
  const introText = document.getElementById('incidentIntroText');
  // เปลี่ยน ID เป้าหมายเพื่อซ่อน/แสดงเฉพาะรายละเอียด
  const detailSection = document.getElementById('incidentDetailSection'); 
  const detailList = document.getElementById('incidentDetailList');
  
  summaryDiv.innerHTML = '';
  detailList.innerHTML = '';

  let incidentCounts = Object.create(null);
  let matchedRows = [];

  for (let i = 1; i < incidentsData.length; i++) {
    let row = incidentsData[i];
    if (row && row[0]) {
      let rowDateObj = parseDateString(row[0]);
      if (isSameDateObj(rowDateObj, targetDateObj)) {
        let type = row[14] || "เหตุการณ์ทั่วไป"; 
        incidentCounts[type] = (incidentCounts[type] || 0) + 1;
        matchedRows.push(row);
      }
    }
  }

  if (matchedRows.length === 0) {
    introText.innerText = "ไม่พบรายการที่บันทึกในวันที่เลือก";
    detailSection.style.display = 'none'; // ซ่อนเฉพาะบล็อกรายละเอียดเหตุการณ์
    return;
  }

  introText.innerText = "พบเหตุการณ์ไม่ปกติ โดยมีรายละเอียดดังนี้";
  
  let counter = 1;
  for (const [type, count] of Object.entries(incidentCounts)) {
    let p = document.createElement('p');
    p.textContent = `${counter}. ${type} `;
    const countSpan = p.appendChild(document.createElement('span'));
    countSpan.style.cssText = 'display:inline-block; width:50px; text-align:right';
    countSpan.textContent = `${count} ครั้ง`;
    summaryDiv.appendChild(p);
    counter++;
  }

  let missing = 0;
  for (const row of matchedRows) {
    const reportText = cleanStr(row[33] || '');
    if (!reportText || /^แจ้งเตือนจาก\s*AI\s*[:：]/i.test(reportText)) {
      missing++;
      continue;
    }

    const item = document.createElement('div');
    item.className = 'incident-detail-item';
    const left = item.appendChild(document.createElement('div'));
    left.className = 'incident-detail-left';
    const right = item.appendChild(document.createElement('div'));
    right.className = 'incident-detail-right';
    const paragraph = right.appendChild(document.createElement('div'));
    paragraph.style.cssText = 'text-indent: 2.5cm; margin-top: 0';
    paragraph.textContent = reportText;

    const showPlaceholder = () => {
      left.replaceChildren();
      const placeholder = left.appendChild(document.createElement('div'));
      placeholder.style.cssText = 'padding: 40px; background: #eee; color: #777; border-radius: 4px; text-align: center';
      placeholder.textContent = 'ไม่มีรูปภาพประกอบ';
    };
    const imgUrl = convertDriveUrl((row[30] || '').trim());
    if (/^https?:\/\//i.test(imgUrl)) {
      const img = left.appendChild(document.createElement('img'));
      img.alt = 'รูปภาพเหตุการณ์';
      img.addEventListener('error', showPlaceholder, { once: true });
      img.src = imgUrl;
    } else showPlaceholder();
    detailList.appendChild(item);
  }
  detailSection.style.display = matchedRows.length > missing ? 'block' : 'none';
  document.getElementById('incidentAiNotice').innerText = missing ? `ยังไม่มีข้อความสรุปรายงานสำหรับ ${missing} รายการ จึงไม่แสดงในส่วนรายละเอียด` : '';
}


function formatThaiDateFromObj(dateObj) {
  if (!dateObj) return "";
  const months = ["มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน","กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม"];
  const d = dateObj.day;
  const m = months[dateObj.month - 1];
  const y = dateObj.year + 543; 
  return `${d} ${m} ${y}`;
}

window.onload = loadData;
// =====================================================================
// ส่วนที่เพิ่มใหม่สำหรับดึงข้อมูล รปภ. เอกชน (วางต่อท้ายไฟล์เดิมได้เลย)
// =====================================================================

const GUARD_DATA_CSV_URL = "https://docs.google.com/spreadsheets/d/1LD5AVbwLV2RplbUYNlzY529rkN41dgvvqcXzGjBFBW8/export?format=csv&gid=1109000347";

// กำหนดเป้าหมาย รปภ.
const guardTargets = {
  "ส่วนกลาง": { day: 32, night: 24, label: "ส่วนกลาง" },
  "ศูนย์การเรียนรู้มหิดล": { day: 12, night: 7, label: "ศูนย์การเรียนรู้มหิดล" },
  "มหิดลสิทธาคาร": { day: 10, night: 5, label: "มหิดลสิทธาคาร" },
  "อาคารสิริวิทยา": { day: 7, night: 3, label: "อาคารสิริวิทยา" },
  "โครงการจัดตั้งสถาบันอุทยานธรรมชาติวิทยาสิรีรุกขชาติ": { day: 10, night: 4, label: "สิรีฯ" },
  "หอพักนักศึกษา": { day: 13, night: 11, label: "หอพักนักศึกษา" }
};

async function fetchGuardData(date, current) {
  const [headers, ...rows] = await fetchReportCsv(GUARD_DATA_CSV_URL, 'greedy');
  const required = ['วันที่ปฏิบัติงาน', 'สัญญาจ้าง (พื้นที่)', 'ผลัดการทำงาน'];
  const [dateCol, unitCol, shiftCol] = required.map(name => (headers || []).findIndex(header => cleanStr(header) === name));
  if ([dateCol, unitCol, shiftCol].includes(-1)) throw new Error('guard-csv-schema');
  if (!current()) return;

  const matched = rows.filter(row => isSameDateObj(parseDateString(row[dateCol]), date));
  if (!matched.length) {
    setTableStatus('guardTableBody', 'ไม่พบข้อมูล รปภ. เอกชนในวันที่เลือก');
    return;
  }
  const counts = Object.fromEntries(Object.keys(guardTargets).map(unit => [unit, { day: null, night: null }]));
  for (const row of matched) {
    const unit = cleanStr(row[unitCol]);
    const shift = cleanStr(row[shiftCol]);
    if (!Object.hasOwn(counts, unit)) continue;
    if (shift === 'เช้า' || shift === 'กลางวัน') counts[unit].day = (counts[unit].day ?? 0) + 1;
    if (shift === 'กลางคืน' || shift === 'ดึก') counts[unit].night = (counts[unit].night ?? 0) + 1;
  }
  renderGuardTable(counts);
}

// =====================================================================
// ส่วนที่เพิ่มใหม่ 2: ทำให้ทุกตารางสามารถคลิกเพื่อพิมพ์/ลบ/แก้ไขข้อความได้
// =====================================================================

function makeAllTablesEditable() {
  // หาช่อง (td) ทั้งหมดในทุกตาราง
  const allTableCells = document.querySelectorAll('table td');
  
  allTableCells.forEach(td => {
    // ป้องกันการใส่การตั้งค่าซ้ำซ้อน
    if (!td.hasAttribute('contenteditable')) {
      
      // สั่งให้เซลล์นี้สามารถคลิกแก้ไขข้อความได้ (HTML5)
      td.setAttribute('contenteditable', 'true');
      
      // (ตกแต่งเสริม) เมื่อคลิกที่ช่อง ให้มีเส้นประบางๆ จะได้รู้ว่ากำลังแก้ไขอยู่
      td.addEventListener('focus', function() {
        this.style.outline = '1px dashed #999';
        this.style.backgroundColor = '#fafafa';
      });
      
      // เมื่อคลิกที่อื่น (เลิกแก้ไข) ให้เอากรอบและสีออก
      td.addEventListener('blur', function() {
        this.style.outline = 'none';
        this.style.backgroundColor = '';
      });
    }
  });
}

// สร้างตัวดักจับ (Observer) คอยดูว่าตารางมีการสร้างข้อมูลใหม่หรือไม่ 
// (เช่น ตอนดึงข้อมูลเสร็จ หรือเปลี่ยนวันที่)
const tableObserver = new MutationObserver(() => {
  makeAllTablesEditable();
});

// ให้ตัวดักจับเริ่มสอดส่องการเปลี่ยนแปลงในหน้าเว็บทันที
tableObserver.observe(document.body, { childList: true, subtree: true });

// สั่งรัน 1 รอบเผื่อมีตารางบางส่วนถูกโหลดเตรียมไว้แล้ว
makeAllTablesEditable();
// =====================================================================
// ส่วนที่เพิ่มใหม่ 3: อัปเกรดตารางให้คำนวณอัตโนมัติเมื่อพิมพ์ + เพิ่มหมายเหตุ
// (วางต่อท้ายไฟล์สุดได้เลย โค้ดจะไปแทนที่ฟังก์ชัน renderGuardTable เดิมให้อัตโนมัติ)
// =====================================================================

function renderGuardTable(dailyCounts) {
  const tbody = document.getElementById("guardTableBody");
  if (!tbody) return;
  
  // 1. ลองหาหัวตาราง (thead) เพื่อแอบเพิ่มหัวข้อ "หมายเหตุ" ให้โดยอัตโนมัติ (ถ้ายังไม่มี)
  const table = tbody.parentElement;
  const theadTr = table.querySelector("thead tr") || table.querySelector("tr");
  if (theadTr && theadTr.children.length === 5) {
      const thNote = document.createElement("th");
      thNote.innerText = "หมายเหตุ";
      thNote.style.cssText = "font-size: 16pt; text-align: center;";
      theadTr.appendChild(thNote);
  }

  tbody.innerHTML = ""; // ล้างค่าตารางเดิมเตรียมวาดใหม่

  for (const [unit, target] of Object.entries(guardTargets)) {
    const actual = dailyCounts[unit];
    
    const tr = document.createElement("tr");
    
    // --- สร้างแต่ละช่อง (td) ---
    const tdUnit = document.createElement("td");
    tdUnit.style.cssText = "text-align: left; font-size: 16pt !important;";
    tdUnit.innerText = target.label;

    const tdDay = document.createElement("td");
    tdDay.style.cssText = "font-size: 16pt !important; text-align: center;";
    tdDay.innerText = actual.day ?? '—';

    const tdNight = document.createElement("td");
    tdNight.style.cssText = "font-size: 16pt !important; text-align: center;";
    tdNight.innerText = actual.night ?? '—';

    const tdTotal = document.createElement("td");
    tdTotal.style.cssText = "font-size: 16pt !important; text-align: center; font-weight: bold;";
    
    const tdStatus = document.createElement("td");
    tdStatus.style.cssText = "font-size: 16pt !important; text-align: center; font-weight: bold;";

    const tdNote = document.createElement("td");
    tdNote.style.cssText = "font-size: 16pt !important; text-align: left;";

    // นำช่องทั้งหมดใส่ในแถว
    tr.appendChild(tdUnit);
    tr.appendChild(tdDay);
    tr.appendChild(tdNight);
    tr.appendChild(tdTotal);
    tr.appendChild(tdStatus);
    tr.appendChild(tdNote);
    tbody.appendChild(tr);

    // --- ฟังก์ชันคำนวณยอดและสถานะ (จะถูกเรียกใช้ตอนโหลด และ ตอนพิมพ์แก้เลข) ---
    const calculateAndUpdate = () => {
        const readCount = cell => {
          const value = cell.innerText.trim();
          const n = Number(value);
          return /^\d+$/.test(value) && Number.isSafeInteger(n) ? n : null;
        };
        const currentDay = readCount(tdDay);
        const currentNight = readCount(tdNight);
        if (currentDay === null || currentNight === null) {
          const bothMissing = currentDay === null && currentNight === null;
          tdTotal.innerText = '—';
          tdStatus.innerText = bothMissing ? 'ไม่พบข้อมูลการลงเวร' : 'ข้อมูลไม่ครบ';
          tdStatus.style.color = '#555';
          tdNote.innerText = bothMissing ? 'ไม่พบข้อมูลทั้งสองผลัด' :
            currentDay === null ? 'ไม่พบข้อมูลผลัดกลางวัน' : 'ไม่พบข้อมูลผลัดกลางคืน';
          tdNote.style.color = '#555';
          return;
        }

        tdTotal.innerText = currentDay + currentNight;

        // เช็คส่วนขาด
        let missingDay = target.day - currentDay;
        let missingNight = target.night - currentNight;
        
        // ถ้าเกินเป้า ให้ถือว่าไม่ขาด (ไม่ติดลบ)
        if (missingDay < 0) missingDay = 0;
        if (missingNight < 0) missingNight = 0;

        let totalMissing = missingDay + missingNight;

        if (totalMissing > 0) {
            tdStatus.innerText = `ขาด ${totalMissing}`;
            tdStatus.style.color = "red";
            
            // สรุปหมายเหตุว่าขาดผลัดไหนกี่คน
            let noteText = [];
            if (missingDay > 0) noteText.push(`กลางวันขาด ${missingDay}`);
            if (missingNight > 0) noteText.push(`กลางคืนขาด ${missingNight}`);
            
            tdNote.innerText = noteText.join(', ');
            tdNote.style.color = "red";
        } else {
            tdStatus.innerText = "ครบ";
            tdStatus.style.color = "green"; // สีเขียวเมื่อครบ
            tdNote.innerText = "-";
            tdNote.style.color = "black";
        }
    };

    // 1. คำนวณทันทีเมื่อโหลดข้อมูลเสร็จ
    calculateAndUpdate();

    // 2. ดักจับเหตุการณ์ "เมื่อมีการพิมพ์/แก้ไขข้อความ" ในช่องกลางวันหรือกลางคืน ให้คำนวณใหม่ทันที
    tdDay.addEventListener("input", calculateAndUpdate);
    tdNight.addEventListener("input", calculateAndUpdate);
  }
}
// =====================================================================
// ส่วนที่เพิ่มใหม่ 4: ดึงข้อมูลการจราจรและวาดกราฟ (อัปเดตแก้บัคกราฟไม่ขึ้น)
// =====================================================================

let vehicleChartInstance = null;
let helmetChartInstance = null;

function clearTrafficCharts(message) {
  vehicleChartInstance?.destroy();
  helmetChartInstance?.destroy();
  vehicleChartInstance = helmetChartInstance = null;
  setTrafficChartVisibility(false, message);
}

function setTrafficChartVisibility(visible, message = '') {
  for (const id of ['vehicleChart', 'helmetChart']) {
    document.getElementById(id).parentElement.hidden = !visible;
  }
  document.getElementById('trafficDataNotice').textContent = message;
}

async function fetchTrafficData(date, current) {
  const [header, ...rows] = await fetchReportCsv(TRAFFIC_URL, 'greedy');
  if (!header || header.length < 17) throw new Error('traffic-csv-schema');
  if (!current()) return;

  const latest = rows.findLast(row => isSameDateObj(parseDateString(row[0]), date));
  if (!latest) {
    clearTrafficCharts('ไม่พบข้อมูลสถิติจราจรในวันที่เลือก');
    return;
  }
  if (latest.length < 17 || typeof Chart === 'undefined') throw new Error('traffic-chart');
  const numbers = (a, b) => latest.slice(a, b).map(value => parseInt(value, 10) || 0);
  setTrafficChartVisibility(true);
  renderTrafficCharts({ car: numbers(2, 7), moto: numbers(7, 12), nohelm: numbers(12, 17) });
}

function renderTrafficCharts(td) {
  if (typeof Chart === 'undefined') {
    alert("ไม่พบไลบรารีสำหรับสร้างกราฟ กรุณาตรวจสอบโค้ด <script> ในไฟล์ HTML");
    return;
  }

  const gatesLabels = ['ประตู 1', 'ประตู 3', 'ประตู 4', 'ประตู 5', 'ประตู 6'];

  Chart.defaults.font.family = "'Sarabun', sans-serif";
  Chart.defaults.font.size = 14; 
  Chart.defaults.color = "#000";

  // Plugin สำหรับวาดตัวเลขขนาดเล็กบนหัวแท่งกราฟ
  const barDataLabelsPlugin = {
    id: 'barDataLabels',
    afterDatasetsDraw(chart) {
      const { ctx } = chart;
      chart.data.datasets.forEach((dataset, i) => {
        const meta = chart.getDatasetMeta(i);
        meta.data.forEach((bar, index) => {
          const val = dataset.data[index];
          if (val !== null && val !== undefined) {
            ctx.save();
            ctx.fillStyle = '#000';
            ctx.font = '11px Sarabun, sans-serif'; // ขนาดฟอนต์เล็กพอดีหัวแท่ง
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText(val, bar.x, bar.y - 2); // แสดงเหนือแท่งกราฟเล็กน้อย
            ctx.restore();
          }
        });
      });
    }
  };

  // --- กราฟที่ 1: ยานพาหนะ ---
  const canvasVehicle = document.getElementById('vehicleChart');
  if (!canvasVehicle) return; 

  if (vehicleChartInstance) {
    vehicleChartInstance.destroy(); 
  }
  
  vehicleChartInstance = new Chart(canvasVehicle.getContext('2d'), {
    type: 'bar',
    data: {
      labels: gatesLabels,
      datasets: [
        {
          label: 'รถยนต์',
          data: td.car,
          backgroundColor: 'rgba(54, 162, 235, 0.8)', 
          borderColor: 'rgba(54, 162, 235, 1)',
          borderWidth: 1,
          maxBarThickness: 35
        },
        {
          label: 'รถจักรยานยนต์',
          data: td.moto,
          backgroundColor: 'rgba(255, 159, 64, 0.8)', 
          borderColor: 'rgba(255, 159, 64, 1)',
          borderWidth: 1,
          maxBarThickness: 35
        }
      ]
    },
    plugins: [barDataLabelsPlugin],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      layout: {
        padding: { top: 15, right: 15 } // เว้นระยะบนเผื่อตัวเลขเหนือแท่งกราฟ
      },
      plugins: {
        legend: { position: 'top' },
        title: { display: false } 
      },
      scales: {
        y: { 
          beginAtZero: true, 
          title: { display: false },
          ticks: { font: { size: 12 } } 
        },
        x: { 
          title: { display: false },
          ticks: { font: { size: 13 } } 
        }
      }
    }
  });

  // --- กราฟที่ 2: หมวกนิรภัย ---
  const canvasHelmet = document.getElementById('helmetChart');
  if (!canvasHelmet) return;

  if (helmetChartInstance) {
    helmetChartInstance.destroy();
  }

  helmetChartInstance = new Chart(canvasHelmet.getContext('2d'), {
    type: 'bar',
    data: {
      labels: gatesLabels,
      datasets: [{
        label: 'ผู้ไม่สวมหมวกนิรภัย',
        data: td.nohelm,
        backgroundColor: 'rgba(255, 99, 132, 0.8)',
        borderColor: 'rgba(255, 99, 132, 1)',
        borderWidth: 1,
        maxBarThickness: 35
      }]
    },
    plugins: [barDataLabelsPlugin],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      layout: {
        padding: { top: 15, right: 15 }
      },
      plugins: {
        legend: { display: false },
        title: { display: false } 
      },
      scales: {
        y: { 
          beginAtZero: true, 
          title: { display: false },
          ticks: { font: { size: 12 } } 
        },
        x: { 
          title: { display: false },
          ticks: { font: { size: 13 } }
        }
      }
    }
  });
}