import { fromTable, toTable, dayNames, timeLabel } from "./classes.js";

export async function importCatalog(file) {
  const extension = file.name.split(".").pop().toLowerCase();
  if (!["xlsx", "csv"].includes(extension)) throw new Error("Chọn tệp .xlsx hoặc .csv.");
  if (file.size > 20 * 1024 * 1024) throw new Error("Tệp vượt quá 20 MB.");
  const data = await file.arrayBuffer();
  const book = extension === "csv"
    ? XLSX.read(new TextDecoder().decode(data).replace(/^\uFEFF/, ""), { type: "string", raw: true, dense: true })
    : XLSX.read(data, { raw: true, dense: true, dateNF: "yyyy-mm-dd" });
  let issue = new Error("Tệp không có bảng lớp mở.");
  for (const sheet of book.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(book.Sheets[sheet], {
      header: 1, defval: "", raw: false, dateNF: "yyyy-mm-dd"
    });
    try {
      return fromTable(rows);
    } catch (error) {
      issue = error;
    }
  }
  throw issue;
}

export function exportCatalog(catalog, extension) {
  let rows = toTable(catalog.classes);
  if (extension === "csv") {
    // Quoting alone does not prevent spreadsheet applications from evaluating formulas.
    rows = rows.map(row => row.map(value => /^[=+\-@\t\r\n]/.test(value) ? "'" + value : value));
  }
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!cols"] = [13, 42, 16, 9, 9, 9, 9, 37, 10, 10, 13, 18, 16].map(wch => ({ wch }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Lớp mở");
  if (extension === "csv") {
    download("\uFEFF" + XLSX.utils.sheet_to_csv(sheet, { RS: "\r\n" }), "lop-mo-hcmus.csv", "text/csv;charset=utf-8");
  } else {
    XLSX.writeFile(book, "lop-mo-hcmus.xlsx");
  }
}

export function download(data, name, type) {
  const href = URL.createObjectURL(new Blob([data], { type }));
  const link = Object.assign(document.createElement("a"), { href, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

const days = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
const dayMs = 86_400_000;
const vietnamTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit"
});

export function calendarToday(now = new Date()) {
  const { year, month, day } = Object.fromEntries(vietnamTime.formatToParts(now).map(({ type, value }) => [type, value]));
  return year + "-" + month + "-" + day;
}
const escapeText = value => String(value).replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n")
  .replace(/[,;]/g, "\\$&").replace(/\r/g, "");
const stamp = ms => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");

function foldLine(line) {
  const encoder = new TextEncoder();
  let bytes = 0, folded = "";
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 75) {
      folded += "\r\n ";
      bytes = 1;
    }
    folded += character;
    bytes += size;
  }
  return folded;
}

export function calendarFile(events, from, through) {
  const first = Date.parse(from + "T00:00:00Z");
  const last = Date.parse(through + "T00:00:00Z");
  if (!Number.isFinite(first) || !Number.isFinite(last) || last < first) {
    throw new Error("Chọn ngày bắt đầu và kết thúc hợp lệ.");
  }
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//HCMUS TKB//Weekly schedule//VI", "CALSCALE:GREGORIAN"];
  let omitted = 0;
  for (const event of events) {
    const courseStart = Date.parse(event.startDate + "T00:00:00Z");
    const earliest = Number.isFinite(courseStart) ? Math.max(first, courseStart) : first;
    const weekday = (new Date(earliest).getUTCDay() + 6) % 7;
    const date = earliest + (event.day - weekday + 7) % 7 * dayMs;
    const count = Math.floor((last - date) / (7 * dayMs)) + 1;
    if (count < 1) {
      omitted++;
      continue;
    }
    const utc = time => stamp(date + (time - 420) * 60_000);
    lines.push("BEGIN:VEVENT", "UID:" + event.uid + "@hcmus-tkb.local", "DTSTAMP:" + stamp(Date.now()),
      "DTSTART:" + utc(event.start), "DTEND:" + utc(event.end),
      "RRULE:FREQ=WEEKLY;COUNT=" + count + ";BYDAY=" + days[event.day],
      "SUMMARY:" + escapeText(event.name + " · " + event.section),
      "DESCRIPTION:" + escapeText(event.code + " · " + dayNames[event.day] + " · " + timeLabel(event.start) + "–" + timeLabel(event.end)),
      "LOCATION:" + escapeText(event.room), "END:VEVENT");
    // 07:00 Asia/Ho_Chi_Minh is midnight UTC, so the recurrence weekday is unchanged.
  }
  if (omitted) throw new Error("Khoảng ngày đã chọn chưa có buổi đầu của tất cả các lớp. Hãy chọn khoảng ngày khác.");
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
