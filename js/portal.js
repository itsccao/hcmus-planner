export function portalUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  return url.protocol === "https:" && !url.port &&
    /^(?:new-)?portal\d*\.hcmus\.edu\.vn$/i.test(url.hostname) ? url : null;
}

// This function runs in the extension's isolated world on the active Portal tab.
export async function readPortal(expectedOrigin) {
  if (location.origin !== expectedOrigin) {
    return { error: "Tab đã đổi trang. Hãy mở lại tiện ích từ Portal." };
  }
  const url = new URL("/SinhVien.aspx?pid=327", location.origin);
  let page = document;
  if (location.pathname.toLowerCase() !== url.pathname.toLowerCase() ||
      new URLSearchParams(location.search).get("pid") !== "327") {
    let response;
    try {
      response = await fetch(url, {
        credentials: "same-origin",
        signal: AbortSignal.timeout(15000)
      });
    } catch {
      return { error: "Không tải được danh sách. Hãy kiểm tra kết nối hoặc mở mục Danh Sách Lớp Mở trong Portal rồi thử lại." };
    }
    if (!response.ok) return { error: "Portal trả về lỗi HTTP " + response.status + "." };
    if (new URL(response.url).origin !== expectedOrigin) {
      return { error: "Hãy đăng nhập Portal rồi thử lại." };
    }
    page = new DOMParser().parseFromString(await response.text(), "text/html");
  }

  const container = page.querySelector("#ketqua-dkhp");
  const table = container?.querySelector("#tbPDTKQ, table.dkhp-table, table");
  if (!table?.tHead?.rows.length) {
    return { error: "Không thấy bảng lớp mở. Hãy đăng nhập, mở mục Danh Sách Lớp Mở, chọn học kỳ rồi thử lại." };
  }
  const readCells = row => Array.from(row.cells, cell => {
    const copy = cell.cloneNode(true);
    copy.querySelectorAll("br").forEach(br => br.replaceWith(" | "));
    copy.querySelectorAll("script, style").forEach(node => node.remove());
    return copy.textContent.replace(/\s+/g, " ").trim();
  });
  const headers = readCells(table.tHead.rows[table.tHead.rows.length - 1]);
  const rows = Array.from(table.tBodies).flatMap(body => Array.from(body.rows))
    .filter(row => row.cells.length === headers.length)
    .map(readCells);
  if (!rows.length) return { error: "Học kỳ đang xem chưa có lớp mở. Hãy chọn học kỳ khác trên Portal." };
  const term = Array.from(page.querySelectorAll("h1"))
    .map(heading => heading.textContent.replace(/\s+/g, " ").trim())
    .find(title => /^Danh sách lớp mở/i.test(title));
  return { headers, rows, term: term?.replace(/^Danh sách lớp mở(?: trong)?\s*/i, "") || "" };
}
