const prefix = "savedPlan:";
const legacy = "savedPlan";
const formatter = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
});

function savedAtLabel(value) {
  const { day, month, year, hour, minute, second } = Object.fromEntries(
    formatter.formatToParts(value).map(part => [part.type, part.value]));
  return hour + ":" + minute + ":" + second + " " + day + "/" + month + "/" + year;
}

export function readSavedPlans(storage) {
  const plans = Object.entries(storage).filter(([key, value]) => key.startsWith(prefix) &&
    Array.isArray(value?.blocks)).map(([key, value]) => ({ ...value, key }));
  if (Array.isArray(storage[legacy]) && storage[legacy].length) {
    plans.push({ key: legacy, blocks: storage[legacy], savedAt: 0 });
  }
  return plans.sort((a, b) => b.savedAt - a.savedAt);
}

export async function savePlan(blocks) {
  const key = prefix + crypto.randomUUID();
  await chrome.storage.local.set({ [key]: { blocks, savedAt: Date.now() } });
}

export async function deleteSavedData() {
  const storage = await chrome.storage.local.get(null);
  await chrome.storage.local.remove(["catalog", legacy, ...Object.keys(storage).filter(key => key.startsWith(prefix))]);
}

export function bindSavedPlans($, element, openDraft) {
  const dialog = $("saved-dialog");
  const selected = new Set();
  let busy = false;
  const remove = $("saved-delete");
  const updateDelete = () => { remove.disabled = busy || !selected.size; };

  async function render() {
    const plans = readSavedPlans(await chrome.storage.local.get(null));
    const keys = new Set(plans.map(plan => plan.key));
    for (const key of selected) if (!keys.has(key)) selected.delete(key);
    $("saved-status").textContent = plans.length ? plans.length + " thời khóa biểu" : "Chưa có thời khóa biểu đã lưu.";
    $("saved-list").replaceChildren(...plans.map(plan => {
      const title = plan.savedAt ? "Lịch lưu lúc " + savedAtLabel(plan.savedAt) : "Lịch lưu từ phiên bản trước";
      const row = element("li", "choice-row");
      const label = element("label");
      const input = element("input");
      input.type = "checkbox";
      input.checked = selected.has(plan.key);
      input.onchange = () => {
        if (input.checked) selected.add(plan.key);
        else selected.delete(plan.key);
        updateDelete();
      };
      const description = element("span");
      const names = new Map();
      for (const block of plan.blocks) {
        const previous = names.get(block.code);
        names.set(block.code, previous && previous !== block.code ? previous : block.name || block.code);
      }
      description.append(element("strong", "", title), element("small", "",
        [plan.blocks.length + " buổi/tuần", [...names.values()].join(", ")].filter(Boolean).join(" · ")));
      label.append(input, description);
      const open = element("button", "", "Mở");
      open.setAttribute("aria-label", "Mở " + title.toLowerCase());
      open.onclick = () => { if (openDraft(plan.blocks, true)) dialog.close(); };
      row.append(label, open);
      return row;
    }));
    updateDelete();
  }

  async function open() {
    selected.clear();
    $("saved-list").replaceChildren();
    $("saved-status").textContent = "Đang đọc lịch đã lưu…";
    updateDelete();
    dialog.showModal();
    try {
      await render();
    } catch {
      $("saved-status").textContent = "Không đọc được lịch đã lưu.";
    }
  }

  remove.onclick = async () => {
    if (busy || !selected.size || !confirm("Xóa " + selected.size + " thời khóa biểu đã chọn?")) return;
    busy = true;
    updateDelete();
    try {
      await chrome.storage.local.remove([...selected]);
      await render();
    } catch {
      $("saved-status").textContent = "Không cập nhật được danh sách lịch. Hãy mở lại và thử lại.";
    } finally {
      busy = false;
      updateDelete();
    }
  };
  $("saved-new").onclick = () => { if (openDraft([], false)) dialog.close(); };
  $("saved-close").onclick = () => dialog.close();
  return open;
}
