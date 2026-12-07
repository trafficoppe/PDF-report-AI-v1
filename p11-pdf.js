/* =====================================================================
 * p11-pdf.js — แสดง "ข้อมูลที่บันทึกไว้" ตาม OPPE-01-P-11 แยกจากข้อความ AI
 * - ไม่เปลี่ยนการเลือกวันที่และการเลือกแถวของรายงานเดิม
 * - ห่อ renderIncidentSummary เดิม แล้วเติมกล่องใต้แต่ละเหตุ
 * - หาคอลัมน์ใหม่จากชื่อหัวคอลัมน์ ไม่ใช้ตำแหน่ง
 * - แถวเก่าที่ไม่มีข้อมูลใหม่ แสดง "ไม่พบข้อมูลบันทึก" (ไม่ได้แปลว่าไม่ได้ดำเนินการ)
 * ===================================================================== */
(function () {
  'use strict';

  if (typeof renderIncidentSummary !== 'function') return;

  var COL_CODE = 32;          // AG รหัสเหตุการณ์ (ตำแหน่งเดิม)
  var COL_INCIDENT_DATE = 8;  // I วันที่เกิดเหตุ (ตำแหน่งเดิม)
  var COL_TYPE = 14;          // O ประเภทเหตุการณ์ (ตำแหน่งเดิม)
  var EXCLUDED_TYPES = ['บังคับล้อ', 'ปรับ รปภ.'];

  var H = {
    assessment: 'ผลประเมินเบื้องต้น P-11',
    causeStatus: 'สถานะข้อมูลสาเหตุ',
    causeSource: 'ที่มาของข้อมูลสาเหตุ',
    actionTaken: 'การดำเนินการเบื้องต้น',
    coordinated: 'หน่วยงานที่ประสาน',
    constraints: 'ข้อจำกัด/อันตรายคงเหลือ',
    areaReturnStatus: 'สถานะการคืนพื้นที่',
    areaConfirmer: 'ผู้ยืนยันการคืนพื้นที่ (ตำแหน่ง/หน่วยงาน)',
    areaReturnAt: 'วันเวลาคืนพื้นที่',
    areaConditions: 'เงื่อนไขการคืนพื้นที่',
    coshemStatus: 'สถานะการแจ้ง COSHEM',
    coshemAt: 'วันเวลาแจ้ง COSHEM',
    coshemChannel: 'ช่องทางแจ้ง COSHEM',
    coshemReceiver: 'หน่วยงาน/ผู้รับเรื่อง COSHEM',
    coshemRef: 'เลขอ้างอิง/หลักฐานตอบรับ COSHEM'
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function clean(s) { return s ? String(s).replace(/\s+/g, ' ').trim() : ''; }

  function headerIndex() {
    var header = (typeof incidentsData !== 'undefined' && incidentsData[0]) ? incidentsData[0] : [];
    var map = {};
    Object.keys(H).forEach(function (k) {
      var hits = [];
      header.forEach(function (h, i) { if (clean(h) === H[k]) hits.push(i); });
      map[k] = hits.length === 1 ? hits[0] : -1; // หัวซ้ำหรือไม่มี = ไม่ใช้
    });
    return map;
  }

  function sameDate(a, b) {
    return a && b && a.day === b.day && a.month === b.month && a.year === b.year;
  }

  function thaiShort(d) {
    if (!d) return '';
    var m = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    return d.day + ' ' + m[d.month - 1] + ' ' + (d.year + 543);
  }

  function line(label, value) {
    return '<div class="p11-line"><span class="p11-label">' + esc(label) + ':</span> ' + esc(value) + '</div>';
  }

  function buildBox(row, idx, targetDateObj) {
    var g = function (k) { return idx[k] >= 0 ? clean(row[idx[k]]) : ''; };
    var parts = [];

    var code = clean(row[COL_CODE]);
    parts.push(line('รหัสเหตุการณ์', code || 'ไม่พบข้อมูลบันทึก'));

    var incidentDate = parseDateString(row[COL_INCIDENT_DATE] || '');
    var recordDate = parseDateString(row[0] || '');
    if (incidentDate && recordDate && !sameDate(incidentDate, recordDate)) {
      parts.push(line('วันที่เกิดเหตุ', thaiShort(incidentDate) + ' (บันทึกเมื่อ ' + thaiShort(recordDate) + ')'));
    }

    var type = clean(row[COL_TYPE]);
    if (EXCLUDED_TYPES.indexOf(type) === -1) {
      var any = Object.keys(H).some(function (k) { return g(k) !== ''; });
      if (!any) {
        parts.push(line('ข้อมูลตาม OPPE-01-P-11', 'ไม่พบข้อมูลบันทึก'));
      } else {
        if (g('assessment')) parts.push(line('ผลประเมินเบื้องต้น', g('assessment')));
        if (g('causeStatus')) {
          var cause = g('causeStatus') + (g('causeSource') ? ' (ที่มา: ' + g('causeSource') + ')' : '');
          parts.push(line('ข้อมูลสาเหตุ', cause + ' — ยังไม่ใช่ผลสอบสวน'));
        }
        if (g('actionTaken')) parts.push(line('การดำเนินการ', g('actionTaken')));
        if (g('coordinated')) parts.push(line('ประสาน', g('coordinated')));
        if (g('constraints')) parts.push(line('ข้อจำกัด/อันตรายคงเหลือ', g('constraints')));
        if (g('areaReturnStatus')) {
          var area = g('areaReturnStatus');
          if (area === 'คืนพื้นที่แล้ว') {
            area += ' ' + [g('areaReturnAt'), g('areaConfirmer') ? 'ยืนยันโดย ' + g('areaConfirmer') : '',
              g('areaConditions') ? 'เงื่อนไข: ' + g('areaConditions') : ''].filter(Boolean).join(' / ');
          }
          parts.push(line('การคืนพื้นที่', area));
        }
        if (g('coshemStatus')) {
          var cs = g('coshemStatus');
          var extra = [g('coshemAt'), g('coshemChannel') ? 'ช่องทาง ' + g('coshemChannel') : '',
            g('coshemReceiver') ? 'ผู้รับเรื่อง ' + g('coshemReceiver') : '',
            g('coshemRef') ? 'อ้างอิง ' + g('coshemRef') : ''].filter(Boolean).join(' / ');
          parts.push(line('การแจ้ง COSHEM', cs + (extra ? ' (' + extra + ')' : '')));
        }
      }
    }

    var box = document.createElement('div');
    box.className = 'p11-recorded';
    box.innerHTML = '<div class="p11-recorded-title">ข้อมูลที่บันทึกไว้ (ไม่ใช่ข้อความสรุปโดย AI)</div>' + parts.join('');
    return box;
  }

  var originalRenderIncidentSummary = renderIncidentSummary;

  renderIncidentSummary = function (targetDateObj) {
    originalRenderIncidentSummary(targetDateObj);
    try {
      // เลือกแถวด้วยเงื่อนไขเดียวกับฟังก์ชันเดิม (คอลัมน์ A) เพื่อให้ลำดับตรงกัน
      var matched = [];
      for (var i = 1; i < incidentsData.length; i++) {
        var row = incidentsData[i];
        if (row && row[0] && isSameDateObj(parseDateString(row[0]), targetDateObj)) matched.push(row);
      }
      var list = document.getElementById('incidentDetailList');
      if (!list) return;
      var items = list.querySelectorAll(':scope > .incident-detail-item');
      if (items.length !== matched.length) return; // ไม่ตรงกัน ไม่เติมอะไร
      var idx = headerIndex();
      for (var j = 0; j < items.length; j++) {
        items[j].insertAdjacentElement('afterend', buildBox(matched[j], idx, targetDateObj));
      }
    } catch (err) {
      console.error('P11 PDF section error', err);
    }
  };
})();
