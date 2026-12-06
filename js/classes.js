export const headers = [
  "Mã MH", "Tên Môn Học", "Tên Lớp", "Số TC", "Sĩ Số", "Đã ĐK",
  "Khóa", "Lịch Học", "Nhóm TH", "Nhóm BT", "Địa Điểm", "Học Kỳ", "Ngày bắt đầu"
];

export function normalize(value) {
  return String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d").toLowerCase().trim();
}

const aliases = [
  ["ma mon hoc", "ma hoc phan"], ["ten mon", "ten hoc phan"], ["ma lop", "lop"],
  ["so tin chi", "tin chi"], [], ["da dang ky"], ["khoa hoc"], ["lich", "thoi khoa bieu"],
  ["nhom thuc hanh"], ["nhom bai tap"], ["dia diem hoc"], ["hoc ky"],
  ["ngay bat dau hoc", "bat dau", "tu ngay", "ngay khai giang"]
];
const key = value => normalize(value).replace(/[^a-z0-9]/g, "");
const headingKeys = headers.map((heading, index) => [heading, ...aliases[index]].map(key));

export function fromTable(table, sourceTerm = "") {
  const head = table.findIndex(row => headingKeys.slice(0, 3).every(
    names => row.some(cell => names.includes(key(cell)))));
  if (head < 0) throw new Error("Tệp cần có các cột Mã MH, Tên Môn Học, Tên Lớp và Lịch Học.");
  const positions = headingKeys.map(names => table[head].findIndex(cell => names.includes(key(cell))));
  if (positions[7] < 0) throw new Error("Thiếu cột Lịch Học.");

  const unique = new Map();
  for (const row of table.slice(head + 1)) {
    const values = positions.map(position => String(row[position] ?? "").trim());
    const [code, name, section, credits, capacity, registered, cohort, schedule, lab, exercise, type] = values;
    if (!code || !name || !section) continue;
    const term = sourceTerm || values[11];
    const startDate = readStartDate(values[12]);
    const id = JSON.stringify([term, code, section, schedule, type]);
    if (!unique.has(id)) {
      unique.set(id, { id, code, name, section, credits, capacity, registered, cohort, schedule, lab, exercise, type, term, startDate });
    }
  }
  if (!unique.size) throw new Error("Danh sách không có dòng nào đủ mã môn, tên môn và tên lớp.");
  const classes = [...unique.values()];
  const terms = [...new Set(classes.map(item => item.term).filter(Boolean))];
  return { classes, term: terms.join(" · ") };
}

export function toTable(classes) {
  return [headers, ...classes.map(item => [
    item.code, item.name, item.section, item.credits, item.capacity, item.registered, item.cohort,
    item.schedule, item.lab, item.exercise, item.type, item.term, item.startDate ?? ""
  ])];
}

export function readStartDate(value) {
  const iso = value?.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  const local = value?.match(/\b(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4}|\d{2})\b/);
  if (!iso && !local) return "";
  const [, year, month, day] = iso ?? [null, local[3].length === 2 ? "20" + local[3] : local[3],
    local[2].padStart(2, "0"), local[1].padStart(2, "0")];
  const date = year + "-" + month + "-" + day;
  const time = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date ? date : "";
}

function minutes(time) {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

// HCMUS timetable in effect from 26 February 2024, including the Linh Trung break.
const campusStarts = {
  1: ["07:00", "07:50", "08:40", "09:40", "10:30", "11:20", "12:50", "13:40",
      "14:30", "15:30", "16:20", "17:10", "18:00", "18:50", "19:40"].map(minutes),
  2: ["07:30", "08:20", "09:10", "10:10", "11:00", "12:40", "13:30", "14:20",
      "15:20", "16:10"].map(minutes)
};

// Sổ tay Sinh viên HCMUS ghi ca Linh Trung cuối buổi bắt đầu lúc 14:55.
const linhTrungLabs = new Map(Object.entries({
  "1-2.5": ["07:30", "09:35"],
  "3.5-5": ["09:45", "11:50"],
  "6-7.5": ["12:40", "14:45"],
  "8.5-10": ["14:55", "17:00"]
}).map(([periods, times]) => [periods, times.map(minutes)]));

export function periodTable(campus) {
  const lectures = campusStarts[campus].map((start, index) => [index + 1, start, start + 50]);
  const labs = campus === "2" ? Array.from(linhTrungLabs, ([periods, times]) =>
    [periods.replace("-", "–"), ...times]) : [];
  return { lectures, labs };
}

export function meetings(item) {
  const matches = [...item.schedule.matchAll(/\b(T[2-7]|CN|T8)\s*\(\s*(\d+(?:[.,]5)?)\s*(?:[-–]\s*(\d+(?:[.,]5)?))?\s*\)/gi)];
  return matches.map((match, index) => {
    const last = matches[index + 1]?.index ?? item.schedule.length;
    const details = item.schedule.slice(match.index + match[0].length, last);
    const dateInfo = /(?:từ(?:\s+ngày)?|bắt đầu(?:\s+từ)?(?:\s+ngày)?)\s*:?\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[/.\-]\d{1,2}[/.\-](?:\d{4}|\d{2}))\b/i.exec(details);
    const startDate = readStartDate(dateInfo?.[1]) || item.startDate || "";
    const room = (dateInfo ? details.slice(0, dateInfo.index) : details)
      .trim().replace(/^[-–]\s*(?:P\.\s*)?/i, "").replace(/[\s|;,(\[]+$/, "");
    const campus = /\bcs\s*2\s*:|linh trung/.test(normalize(room)) ? 2 :
      /\bcs\s*1\s*:|nguyen van cu/.test(normalize(room)) ? 1 : null;
    const firstPeriod = Number(match[2].replace(",", "."));
    const lastPeriod = Number((match[3] || match[2]).replace(",", "."));
    const starts = campusStarts[campus] ?? [];
    const halfPeriod = !Number.isInteger(firstPeriod) || !Number.isInteger(lastPeriod);
    const [start, end] = halfPeriod
      ? (campus === 2 ? linhTrungLabs.get(firstPeriod + "-" + lastPeriod) : null) ?? []
      : [starts[firstPeriod - 1], starts[lastPeriod - 1] + 50];
    return {
      day: match[1].toUpperCase() === "CN" ? 6 : Number(match[1].slice(1)) - 2,
      start, end, room, campus, startDate,
      period: match[3] ? match[2] + "–" + match[3] : match[2],
      valid: Number.isFinite(start) && Number.isFinite(end) && start < end,
      halfPeriod
    };
  });
}

export function classKey(item) {
  return JSON.stringify([item.term, item.code, item.section, item.type ?? ""]);
}

// Older plans contain the source schedule in classId and may include manually edited hours.
export function restoreMeeting(block) {
  if (block.originalEnd !== undefined) return block;
  const [, , , schedule, type] = JSON.parse(block.classId);
  const slots = meetings({ schedule });
  const original = slots.find(slot => slot.day === block.originalDay && slot.room === block.room &&
    slot.start === block.originalStart) ?? slots.find(slot => slot.day === block.originalDay && slot.room === block.room);
  const start = original?.start ?? block.originalStart;
  return {
    ...block, type, start, end: original?.end ?? start + (block.end - block.start),
    originalStart: start, originalEnd: original?.end ?? start + (block.end - block.start),
    originalRoom: block.room
  };
}

export const dayNames = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];
export const timeLabel = value => String(Math.floor(value / 60)).padStart(2, "0") +
  ":" + String(value % 60).padStart(2, "0");

export function conflicts(blocks) {
  const pairs = [];
  blocks.forEach((first, index) => {
    for (const second of blocks.slice(index + 1)) {
      if (first.day === second.day && first.start < second.end && second.start < first.end) {
        pairs.push([first, second]);
      }
    }
  });
  return pairs;
}

export function layoutDay(events) {
  const sorted = [...events].sort((a, b) => a.start - b.start || b.end - a.end);
  const laidOut = [];
  let group = [], lanes = [], groupEnd = -1;
  for (const event of sorted) {
    if (event.start >= groupEnd) {
      laidOut.push(...group.map(item => ({ ...item, lanes: lanes.length })));
      group = [];
      lanes = [];
      groupEnd = -1;
    }
    let lane = lanes.findIndex(end => end <= event.start);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = event.end;
    groupEnd = Math.max(groupEnd, event.end);
    group.push({ ...event, lane });
  }
  laidOut.push(...group.map(item => ({ ...item, lanes: lanes.length })));
  return laidOut;
}
