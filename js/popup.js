import { fromTable } from "./classes.js";
import { portalUrl, readPortal } from "./portal.js";

const status = document.querySelector("#portal-state");
const alertBox = document.querySelector("#portal-error");
const load = document.querySelector("#load-portal");
const link = document.querySelector("#portal-link");
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const portal = portalUrl(tab?.url);

if (portal) {
  status.textContent = portal.hostname;
  link.textContent = "Xem Danh Sách Lớp Mở";
  link.href = new URL("/SinhVien.aspx?pid=327", portal.origin).href;
  load.disabled = false;
} else {
  status.textContent = "Tab hiện tại chưa mở Portal HCMUS.";
}

load.addEventListener("click", async () => {
  alertBox.hidden = true;
  alertBox.textContent = "";
  status.textContent = "Đang tải danh sách lớp mở…";
  load.disabled = true;
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: readPortal,
      args: [portal.origin]
    });
    if (!result || result.error) throw new Error(result?.error || "Không đọc được tab Portal. Hãy tải lại trang rồi thử lại.");
    const catalog = fromTable([result.headers, ...result.rows], result.term);
    await chrome.storage.local.set({ catalog });
    await chrome.tabs.create({ url: chrome.runtime.getURL("planner.html") });
  } catch (error) {
    alertBox.hidden = false;
    alertBox.textContent = error.message;
  } finally {
    status.textContent = portal.hostname;
    load.disabled = false;
  }
});
