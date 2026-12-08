/* P-11: มุมมอง PDF สาธารณะ อ่านเฉพาะข้อมูลที่อนุญาต ไม่อ่านชื่อหรือหลักฐาน COSHEM */
(function () {
  'use strict';

  var EXCLUDED = ['บังคับล้อ', 'ปรับ รปภ.'];
  // ใช้รายการค่าควบคุมเดียวกับตัวรับฟอร์ม (Apps Script v25)
  // ไม่รวม AV:AW หรือ AY:AZ ไม่ว่าชีตจะมีข้อมูลหรือไม่
  var FIELDS = {
    assessment: ["ผลประเมินเบื้องต้น P-11",["เหตุทั่วไป","เข้าเกณฑ์แจ้งทันที","ยังไม่แน่ใจ"]],
    causeStatus: ["สถานะข้อมูลสาเหตุ",["ยังไม่ทราบ","มีข้อมูลเบื้องต้น"]],
    causeSource: ["ที่มาของข้อมูลสาเหตุ",["ผู้แจ้ง","ผู้ประสบเหตุ","ผู้เห็นเหตุการณ์","เจ้าหน้าที่ที่ตรวจพบ","กล้องวงจรปิด","หลายแหล่ง"]],
    actionTaken: ["การดำเนินการเบื้องต้น",["ปฐมพยาบาลเบื้องต้น","กั้นพื้นที่","จัดการจราจร","ประสานรถพยาบาล","ช่วยเหลือและกั้นพื้นที่","ดำเนินการหลายอย่าง","ไม่ได้ดำเนินการ"]],
    coordinated: ["หน่วยงานที่ประสาน",["ไม่ได้ประสาน","ศูนย์ศาลายา","หน่วยงานเจ้าของพื้นที่","งานอาคารหรือช่าง","หน่วยแพทย์ฉุกเฉิน","COSHEM","หลายหน่วยงาน"]],
    constraints: ["ข้อจำกัด/อันตรายคงเหลือ",["ไม่มีข้อจำกัดที่ทราบ","ยังมีอันตรายคงเหลือ","รอหน่วยงานตรวจสอบ"]],
    areaReturnStatus: ["สถานะการคืนพื้นที่",["ไม่มีการกั้นหรือปิดพื้นที่","ยังไม่คืนพื้นที่","คืนพื้นที่แล้ว"]],
    areaConfirmer: ["ผู้ยืนยันการคืนพื้นที่ (ตำแหน่ง/หน่วยงาน)",["เจ้าของพื้นที่","หัวหน้างาน","เจ้าหน้าที่เทคนิค","หน่วยงานผู้รับผิดชอบ"]],
    areaReturnAt: ["วันเวลาคืนพื้นที่",null],
    areaConditions: ["เงื่อนไขการคืนพื้นที่",["ไม่มีเงื่อนไขเพิ่มเติม","เปิดใช้บางส่วน","เปิดใช้โดยมีมาตรการควบคุม","เฝ้าระวังต่อ"]],
    coshemStatus: ["สถานะการแจ้ง COSHEM",["ยังไม่ได้แจ้ง","แจ้งแล้ว รอตอบรับ","COSHEM รับเรื่องแล้ว"]],
    coshemAt: ["วันเวลาแจ้ง COSHEM",null],
    coshemChannel: ["ช่องทางแจ้ง COSHEM",["โทรศัพท์","อีเมล","LINE","แจ้งด้วยตนเอง","ช่องทางอื่นที่กำหนด"]]
  };

  function clean(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function column(header, title, start) {
    var index = -1;
    for (var i = start; i < header.length; i++) {
      if (clean(header[i]) !== title) continue;
      if (index !== -1) return -1; // ชื่อซ้ำ ไม่เดาว่าต้องใช้คอลัมน์ใด
      index = i;
    }
    return index;
  }

  function parseCheckedDate(text, hasTime) {
    var str = clean(text);
    var parts = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    var year, month, day;
    if (parts) {
      year = Number(parts[1]); month = Number(parts[2]); day = Number(parts[3]);
    } else {
      parts = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?: (\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
      if (!parts) return null;
      day = Number(parts[1]); month = Number(parts[2]); year = Number(parts[3]);
    }
    if (year >= 2500) year -= 543;
    if (year < 2000 || year > 2099) return null;
    var dayObj = new Date(Date.UTC(year, month - 1, day));
    if (dayObj.getUTCFullYear() !== year || dayObj.getUTCMonth() + 1 !== month || dayObj.getUTCDate() !== day) return null;
    if (hasTime && (!parts[4] || Number(parts[4]) > 23 || Number(parts[5]) > 59 || Number(parts[6] || 0) > 59)) return null;
    return {
      key: [year, month, day].join('-'),
      label: day + ' ' + ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'][month - 1] + ' ' + (year + 543),
      time: hasTime ? parts[4].padStart(2, '0') + ':' + parts[5] : ''
    };
  }

  function safeValues(row, header) {
    var vals = {};
    Object.keys(FIELDS).forEach(function (key) {
      var field = FIELDS[key];
      var pos = column(header, field[0], 34);
      var value = pos >= 0 ? clean(row[pos]) : '';
      if (!value) return;
      if (field[1]) {
        if (field[1].indexOf(value) !== -1) vals[key] = value;
      } else {
        var date = parseCheckedDate(value, true);
        if (date) vals[key] = date.label + ' เวลา ' + date.time + ' น.';
      }
    });
    return vals;
  }

  function linesFor(row, header) {
    var list = [];
    var add = function (name, value) { if (value) list.push([name, value]); };
    // AG เป็นส่วนของโครงสร้างเดิม: ใช้เมื่อชื่อหัวและรูปแบบตรงเท่านั้น
    var code = clean(row[32]);
    add('รหัสเหตุการณ์', clean(header[32]) === 'รหัสเหตุการณ์' && /^INC-\d{8}-\d{6}$/.test(code) ? code : 'ไม่พบข้อมูลบันทึก');

    var occurred = parseCheckedDate(row[8], false);
    var recorded = parseCheckedDate(row[0], false);
    if (occurred && recorded && occurred.key !== recorded.key) {
      add('วันที่เกิดเหตุ', occurred.label + ' (บันทึกเมื่อ ' + recorded.label + ')');
    }
    if (EXCLUDED.indexOf(clean(row[14])) !== -1) return list;

    var initialLength = list.length;
    var v = safeValues(row, header);
    add('ผลประเมินเบื้องต้น', v.assessment);
    if (v.causeStatus) {
      var source = v.causeStatus === 'มีข้อมูลเบื้องต้น' && v.causeSource ? ' (ที่มา: ' + v.causeSource + ')' : '';
      add('ข้อมูลสาเหตุ', v.causeStatus + source + ' (ยังไม่ใช่ผลสอบสวน)');
    }
    add('การดำเนินการ', v.actionTaken);
    add('ประสาน', v.coordinated);
    add('ข้อจำกัด/อันตรายคงเหลือ', v.constraints);
    if (v.areaReturnStatus === 'คืนพื้นที่แล้ว') {
      var area = [v.areaReturnAt, v.areaConfirmer && 'หน่วยงาน/บทบาทผู้ยืนยัน: ' + v.areaConfirmer,
        v.areaConditions && 'เงื่อนไข: ' + v.areaConditions].filter(Boolean).join(' / ');
      var note = !v.areaReturnAt || !v.areaConfirmer
        ? ' (ยังไม่พบข้อมูลวันเวลาหรือผู้ยืนยันครบในรายงาน)'
        : ' (ไม่ใช่หลักฐานยืนยันการปิดงาน)';
      add('การคืนพื้นที่ (ตามที่บันทึก)', 'คืนพื้นที่แล้ว' + (area ? ' — ' + area : '') + note);
    } else {
      add('การคืนพื้นที่ (ตามที่บันทึก)', v.areaReturnStatus);
    }
    if (v.coshemStatus && v.coshemStatus !== 'ยังไม่ได้แจ้ง') {
      var info = [v.coshemAt, v.coshemChannel && 'ช่องทาง: ' + v.coshemChannel].filter(Boolean).join(' / ');
      var status = v.coshemStatus === 'COSHEM รับเรื่องแล้ว' ? 'ผู้รายงานระบุว่า COSHEM รับเรื่องแล้ว' : v.coshemStatus;
      var missing = !v.coshemAt || !v.coshemChannel ? ' (รายละเอียดวันเวลาหรือช่องทางบันทึกไม่ครบ)' : '';
      var evidence = v.coshemStatus === 'COSHEM รับเรื่องแล้ว' ? ' — ให้ตรวจหลักฐานตอบรับในระบบจำกัดสิทธิ์' : '';
      add('การแจ้ง COSHEM (ตามที่บันทึก)', status + (info ? ' — ' + info : '') + missing + evidence);
    } else {
      add('การแจ้ง COSHEM (ตามที่บันทึก)', v.coshemStatus);
    }
    if (list.length === initialLength) add('ข้อมูลตาม OPPE-01-P-11', 'ไม่พบข้อมูลบันทึก (ไม่ได้แปลว่าไม่ได้ดำเนินการ)');
    return list;
  }

  window.createP11RecordedBox = function (row, header) {
    if (!Array.isArray(row) || !Array.isArray(header)) return null;
    var box = document.createElement('div');
    box.className = 'p11-recorded';
    var title = document.createElement('div');
    title.className = 'p11-recorded-title';
    title.textContent = 'ข้อมูลที่บันทึกไว้ (ไม่ใช่ข้อความสรุปโดย AI)';
    box.appendChild(title);
    linesFor(row, header).forEach(function (pair) {
      var line = document.createElement('div');
      line.className = 'p11-line';
      var label = document.createElement('span');
      label.className = 'p11-label';
      label.textContent = pair[0] + ': ';
      line.appendChild(label);
      line.appendChild(document.createTextNode(pair[1]));
      box.appendChild(line);
    });
    return box;
  };
})();
