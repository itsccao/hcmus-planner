import { classKey, conflicts, dayNames, layoutDay, meetings, normalize, periodTable, restoreMeeting, timeLabel } from "./classes.js";
import { calendarFile, calendarToday, download, exportCatalog, importCatalog } from "./files.js";
import { bindCombinations, combinationKey } from "./combinations.js";
import { bindSavedPlans, deleteSavedData, readSavedPlans, savePlan } from "./saved-plans.js";

const $ = id => document.getElementById(id);
const pageSize = 18;
const gridStart = 7 * 60;
const scale = 0.92;
const actionType = "application/x-hcmus-tkb";
const emptyCatalog = { classes: [], term: "" };
let catalog = emptyCatalog, blocks = [], index = [];
const coursesByCode = new Map();
let resultPage = 0, dayFilter = 0, drag = null, targetColumn = null, draggedPreview = null, editUid = null;
let dirty = false, saving = false, pairs = [];
let editChoices = [];
let preview = null;
const savedPreviews = new Set();
let calendarBlocks = [];
let draftSaved = false, clearingData = false, dataRevision = 0;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function message(id, text, error = false) {
  const node = $(id);
  node.hidden = !text;
  node.textContent = text;
  node.classList.toggle("error", error);
}

function setCatalog(value) {
  catalog = value;
  index = value.classes.map(item => ({
    item, slots: meetings(item),
    search: normalize([item.code, item.name, item.section, item.schedule].join(" "))
  }));
  coursesByCode.clear();
  for (const course of index) {
    if (!course.slots.length || !course.slots.every(slot => slot.valid)) continue;
    const key = courseKey(course.item);
    if (!coursesByCode.has(key)) coursesByCode.set(key, []);
    coursesByCode.get(key).push(course);
  }
  $("catalog-meta").textContent = catalog.classes.length
    ? [catalog.term, catalog.classes.length + " lớp"].filter(Boolean).join(" · ")
    : "Dùng Import hoặc tải lớp từ Portal bằng biểu tượng tiện ích.";
  for (const id of ["xlsx", "csv", "search"]) $(id).disabled = !index.length;
  $("combo-open").disabled = !index.length;
  if (index.length) {
    $("download-menu").removeAttribute("inert");
  } else {
    $("download-menu").setAttribute("inert", "");
    $("download-menu").open = false;
  }
  resultPage = 0;
  renderResults();
}

function renderResults() {
  const tokens = normalize($("search").value).split(/\s+/).filter(Boolean);
  const results = index.filter(item => tokens.every(token => item.search.includes(token)));
  const chosen = new Set(blocks.map(block => block.classId));
  const pages = Math.max(1, Math.ceil(results.length / pageSize));
  resultPage = Math.min(resultPage, pages - 1);
  const first = resultPage * pageSize;
  const rows = results.slice(first, first + pageSize).map(({ item, slots }) => {
    const row = element("li", "course");
    const added = chosen.has(item.id) || (slots.length > 0 &&
      slots.every(slot => blocks.some(block => sameSlot(block, { ...item, ...slot }))));
    const available = slots.length && slots.every(slot => slot.valid);
    const label = [item.code, item.section, item.type].filter(Boolean).join(" · ");
    const info = element("div", "course-info");
    info.append(element("span", "course-code", label), element("strong", "", item.name));
    if (available) {
      for (const slot of slots) {
        const when = dayNames[slot.day] + " · " + timeLabel(slot.start) + "–" + timeLabel(slot.end);
        info.append(element("span", "course-time", [when, slot.room].filter(Boolean).join(" · ")));
      }
    } else {
      info.append(element("span", "course-time", item.schedule || "Chưa có lịch học"));
      if (item.schedule) info.append(element("span", "course-time", "Chưa quy đổi được giờ học"));
    }
    const button = element("button", "add", added ? "Đã thêm" : "Thêm");
    button.type = "button";
    button.disabled = added || !available;
    button.setAttribute("aria-label", (added ? "Đã thêm " : "Thêm ") + item.name + " " + item.section);
    button.addEventListener("click", () => addClass(item.id, true));
    row.append(info, button);
    if (available && !added) {
      row.draggable = true;
      row.addEventListener("dragstart", event => startDrag(event, { course: { item, slots } }));
    }
    return row;
  });
  $("results").replaceChildren(...rows);
  $("results-meta").textContent = !index.length ? "" : !results.length ? "Không tìm thấy lớp phù hợp."
    : tokens.length ? "Tìm thấy " + results.length + " lớp" : "";
  $("pagination").hidden = pages < 2;
  $("previous").disabled = !resultPage;
  $("next").disabled = resultPage >= pages - 1;
  $("page-number").textContent = (resultPage + 1) + " / " + pages;
}

function updateSaveControls() {
  const previewSaved = preview && savedPreviews.has(preview.key);
  const isSaved = preview ? previewSaved : draftSaved && !dirty;
  $("save-state").hidden = Boolean(preview);
  $("save").disabled = saving || (preview ? !preview.blocks.length || previewSaved : !dirty);
  $("save").querySelector("use").setAttribute("href", "icons/icons.svg#" + (isSaved ? "save-saved" : "save-unsaved"));
  $("reset").disabled = Boolean(preview) || !blocks.length || saving;
  $("settings-delete").disabled = saving || clearingData;
  message("combo-save-state", preview?.saveError || "", Boolean(preview?.saveError));
}

function renderWeek() {
  const showing = preview?.blocks ?? blocks;
  pairs = conflicts(showing);
  const overlaps = new Set(pairs.flat().map(block => block.uid));
  $("week-title").textContent = preview ? (preview.number ? "Tổ hợp " + preview.number : "Xem tổ hợp") : "Lịch tuần";
  message("week-meta", showing.length
    ? new Set(showing.map(classKey)).size + " lớp · " + showing.length + " buổi/tuần"
    : "");
  $("conflict-count").hidden = !pairs.length;
  $("conflict-count").textContent = pairs.length + " cặp trùng giờ";
  updateSaveControls();
  $("calendar").disabled = !showing.length;
  const axis = element("div", "axis");
  axis.setAttribute("aria-hidden", "true");
  for (let start = gridStart; start < 21 * 60; start += 60) {
    const hour = element("span", "", timeLabel(start));
    hour.style.top = (start - gridStart) * scale + "px";
    axis.append(hour);
  }
  const columns = dayNames.map((name, day) => {
    const column = element("section", "day" + (day === (preview?.day ?? dayFilter) ? " day-visible" : ""));
    const head = element("h3", day >= 5 ? "weekend" : "", name);
    const track = element("div", "track");
    track.dataset.day = day;
    for (const block of layoutDay(showing.filter(block => block.day === day))) {
      const color = [...block.code].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 4;
      const event = element(preview ? "div" : "button", "event color-" + color +
        (overlaps.has(block.uid) ? " overlap" : "") + (preview ? " preview-event" : ""));
      event.dataset.uid = block.uid;
      const original = block.day === block.originalDay && !block.originClassId;
      const time = element("span", "event-time", timeLabel(block.start));
      time.append(element("span", "event-end", "–" + timeLabel(block.end)));
      event.append(time,
        element("strong", "event-name", block.name),
        element("strong", "event-section", block.section),
        element("span", "event-room", [block.section, block.room].filter(Boolean).join(" · ")));
      if (overlaps.has(block.uid)) {
        const flag = element("span", "event-flag", "Trùng");
        flag.append(element("span", "event-flag-detail", " giờ"));
        event.append(flag);
      }
      if (!original) event.append(element("span", "event-flag", "Đã đổi lớp"));
      event.setAttribute("aria-label", [
        block.name, block.section, name, timeLabel(block.start) + "–" + timeLabel(block.end),
        overlaps.has(block.uid) ? "Trùng giờ" : "", !original ? "Đã đổi lớp" : ""
      ].filter(Boolean).join(", "));
      event.style.top = (block.start - gridStart) * scale + "px";
      event.style.height = (block.end - block.start) * scale + "px";
      event.style.left = "calc(" + block.lane * 100 / block.lanes + "% + 3px)";
      event.style.width = "calc(" + 100 / block.lanes + "% - 6px)";
      if (preview) {
        event.append(pinButton(block));
      } else {
        event.type = "button";
        event.draggable = sectionChoices(block).some(({ slot }) => slot.day !== block.day);
        event.addEventListener("click", () => openEdit(block.uid));
        event.addEventListener("dragstart", dragEvent => startDrag(dragEvent, { uid: block.uid }));
      }
      track.append(event);
    }
    track.addEventListener("dragover", allowDrop);
    track.addEventListener("dragleave", event => {
      if (!track.contains(event.relatedTarget)) clearDropTarget();
    });
    track.addEventListener("drop", dropBlock);
    column.append(head, track);
    return column;
  });
  $("calendar-grid").style.setProperty("--hour", 60 * scale + "px");
  $("calendar-grid").replaceChildren(axis, ...columns);
}

function pinButton(block) {
  const button = element("button", "event-pin");
  button.type = "button";
  const pinned = preview.pins.has(normalize(block.code));
  const label = (pinned ? "Bỏ ghim " : "Ghim ") + block.name;
  button.setAttribute("aria-label", label);
  button.setAttribute("aria-pressed", String(pinned));
  button.title = label;
  const id = JSON.stringify([block.classId, block.day, block.start]);
  button.dataset.pin = id;
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  const use = document.createElementNS(namespace, "use");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", "icons/icons.svg#" + (pinned ? "pin-filled" : "pin-outline"));
  svg.append(use);
  button.append(svg);
  button.onclick = () => {
    combinations.togglePin(block.code);
    $("calendar-grid").querySelector('[data-pin="' + CSS.escape(id) + '"]')?.focus({ preventScroll: true });
  };
  return button;
}

function startDrag(event, value) {
  finishDrag();
  drag = value;
  event.dataTransfer.effectAllowed = drag.uid ? "move" : "copy";
  event.dataTransfer.setData(actionType, "1");
  for (const track of $("calendar-grid").querySelectorAll(".track")) {
    track.parentElement.classList.toggle("drop-available", Boolean(dropChoice(Number(track.dataset.day), gridStart)));
  }
}

function clearDropTarget() {
  targetColumn?.classList.remove("drop-target");
  draggedPreview?.remove();
  targetColumn = null;
  draggedPreview = null;
}

function finishDrag() {
  clearDropTarget();
  for (const column of $("calendar-grid").querySelectorAll(".drop-available")) {
    column.classList.remove("drop-available");
  }
  drag = null;
}

function sameSlot(first, second) {
  return first.day === second.day && first.start === second.start && first.end === second.end &&
    classKey(first) === classKey(second);
}

function courseKey(item) {
  return JSON.stringify([item.term ?? "", normalize(item.code), normalize(item.type)]);
}

function isScheduled(course, plan) {
  return course.slots.every(slot => plan.some(block => sameSlot(block, { ...course.item, ...slot })));
}

function sectionChoices(block) {
  return (coursesByCode.get(courseKey(block)) ?? [])
    .filter(course => !isScheduled(course, blocks))
    .flatMap(course => course.slots.map(slot => ({ course, slot })))
    .sort((first, second) => first.slot.day - second.slot.day || first.slot.start - second.slot.start);
}

function dropChoice(day, minute) {
  if (drag.uid) {
    const block = blocks.find(item => item.uid === drag.uid);
    if (!block || block.day === day) return null;
    const choice = closestChoice(sectionChoices(block), day, minute);
    return choice ? { ...choice, block } : null;
  }
  const { course } = drag;
  const exact = closestChoice(course.slots.map(slot => ({ course, slot })), day, minute);
  return exact ?? closestChoice(sectionChoices(course.item), day, minute);
}

function closestChoice(choices, day, minute) {
  return choices.filter(({ slot }) => slot.day === day).reduce((closest, choice) => {
    if (!closest || Math.abs(choice.slot.start - minute) < Math.abs(closest.slot.start - minute)) return choice;
    return closest;
  }, null);
}

function choiceAt(event) {
  const track = event.currentTarget;
  const minute = gridStart + (event.clientY - track.getBoundingClientRect().top) / scale;
  return dropChoice(Number(track.dataset.day), minute);
}

function allowDrop(event) {
  if (!drag || !event.dataTransfer.types.includes(actionType)) return;
  const track = event.currentTarget;
  const choice = choiceAt(event);
  if (!choice) {
    clearDropTarget();
    event.dataTransfer.dropEffect = "none";
    return;
  }
  event.preventDefault();
  event.dataTransfer.dropEffect = drag.uid ? "move" : "copy";
  if (track !== targetColumn) {
    clearDropTarget();
    targetColumn = track;
    track.classList.add("drop-target");
  }
  const { slot } = choice;
  if (!draggedPreview) {
    draggedPreview = element("div", "drop-preview");
    draggedPreview.setAttribute("aria-hidden", "true");
    track.append(draggedPreview);
  }
  draggedPreview.textContent = choice.course.item.section + " · " + timeLabel(slot.start) + "–" + timeLabel(slot.end);
  draggedPreview.style.top = (slot.start - gridStart) * scale + "px";
  draggedPreview.style.height = (slot.end - slot.start) * scale + "px";
}

function dropBlock(event) {
  if (!drag || event.dataTransfer.getData(actionType) !== "1") return;
  const choice = choiceAt(event);
  if (!choice) return;
  event.preventDefault();
  finishDrag();
  if (choice.block) {
    switchClass(choice.block, choice);
  } else {
    addClass(choice.course.item.id, false, choice.slot);
  }
}

function focusBlock(uid) {
  const node = $("calendar-grid").querySelector('[data-uid="' + CSS.escape(uid) + '"]');
  if (!node) return;
  const grid = $("calendar-grid");
  const bounds = node.getBoundingClientRect();
  const frame = grid.getBoundingClientRect();
  if (bounds.top < frame.top + 42 || bounds.bottom > frame.bottom) {
    grid.scrollTop += bounds.top - frame.top - 58;
  }
  const visible = node.getBoundingClientRect();
  if (visible.top < 0 || visible.bottom > window.innerHeight) {
    grid.scrollIntoView({ block: "nearest" });
  }
  node.focus({ preventScroll: true });
}

function newBlocks(item, slots, plan = blocks) {
  const { id, code, name, section, term, type } = item;
  return slots.filter(slot => !plan.some(block => sameSlot(block, { ...item, ...slot }))).map(slot => ({
    ...slot, code, name, section, term, type, classId: id, uid: crypto.randomUUID(),
    originalDay: slot.day, originalStart: slot.start, originalEnd: slot.end, originalRoom: slot.room
  }));
}

function addClass(id, focus, selectedSlot) {
  const course = index.find(entry => entry.item.id === id);
  if (!course?.slots.length || !course.slots.every(slot => slot.valid)) return;
  const added = newBlocks(course.item, course.slots);
  if (added.length) addBlocks(added, added.find(block => matchesChoice(block, selectedSlot)) ?? added[0], focus);
}

function addBlocks(added, anchor, focus) {
  blocks.push(...added);
  dayFilter = anchor.day;
  $("day-select").value = dayFilter;
  changed("Đã thêm " + anchor.name + " " + anchor.section + ".");
  if (focus) focusBlock(anchor.uid);
}

function matchesChoice(block, slot) {
  return slot && block.day === slot.day && block.start === slot.start && block.end === slot.end && block.room === slot.room;
}

function switchClass(block, { course, slot }) {
  const remaining = blocks.filter(item => item.classId !== block.classId);
  const added = newBlocks(course.item, course.slots, remaining);
  if (!added.length) return null;
  const originClassId = block.originClassId || block.classId;
  if (originClassId !== course.item.id) added.forEach(item => { item.originClassId = originClassId; });
  const anchor = added.find(item => matchesChoice(item, slot)) ?? added[0];
  blocks = [...remaining, ...added];
  dayFilter = anchor.day;
  $("day-select").value = dayFilter;
  changed("Đã chọn lớp " + anchor.section + " · " + dayNames[anchor.day] + " · " + timeLabel(anchor.start) + ".");
  return anchor;
}

function changed(text) {
  dirty = true;
  $("save-state").textContent = "Chưa lưu";
  $("announcer").textContent = text;
  renderWeek();
  renderResults();
}

function openEdit(uid) {
  const block = blocks.find(item => item.uid === uid);
  editUid = uid;
  $("edit-title").textContent = block.name;
  $("edit-info").textContent = [
    block.code, block.section, block.room,
    timeLabel(block.start) + "–" + timeLabel(block.end),
    "tiết " + block.period
  ].filter(Boolean).join(" · ");
  editChoices = sectionChoices(block);
  const label = (slot, section) => [
    dayNames[slot.day], section, timeLabel(slot.start) + "–" + timeLabel(slot.end), slot.room
  ].filter(Boolean).join(" · ");
  $("edit-day").replaceChildren(new Option(label(block, block.section), ""),
    ...editChoices.map(({ course, slot }, index) => new Option(label(slot, course.item.section), index)));
  $("edit-day").disabled = !editChoices.length;
  $("move").disabled = true;
  $("restore").hidden = !editChoices.some(({ course }) => course.item.id === (block.originClassId || block.classId));
  message("edit-error", "");
  $("edit-dialog").showModal();
}

function showConflicts(allowSave) {
  const list = pairs.map(([first, second]) => element("li", "",
    dayNames[first.day] + " · " + timeLabel(Math.max(first.start, second.start)) + "–" +
    timeLabel(Math.min(first.end, second.end)) + " · " +
    first.name + " (" + first.section + ") / " + second.name + " (" + second.section + ")"));
  $("conflict-list").replaceChildren(...list);
  $("save-anyway").hidden = !allowSave;
  message("conflict-error", "");
  $("conflict-dialog").showModal();
}

async function save() {
  if (saving) return;
  const revision = dataRevision;
  const currentPreview = preview;
  saving = true;
  if (currentPreview) currentPreview.saveError = "";
  updateSaveControls();
  $("save-anyway").disabled = true;
  const snapshot = JSON.stringify(currentPreview?.blocks ?? blocks);
  try {
    await savePlan(JSON.parse(snapshot));
    if (revision !== dataRevision) return;
    if (currentPreview) {
      savedPreviews.add(currentPreview.key);
    } else {
      dirty = snapshot !== JSON.stringify(blocks);
      draftSaved = !dirty;
      $("save-state").textContent = dirty ? "Chưa lưu" : "Đã lưu trên máy";
      $("conflict-dialog").close();
    }
  } catch {
    if (revision !== dataRevision) return;
    const error = "Lưu thất bại. Hãy thử lại.";
    if (currentPreview) currentPreview.saveError = error;
    else if ($("conflict-dialog").open) message("conflict-error", error, true);
    else $("save-state").textContent = error;
  } finally {
    saving = false;
    updateSaveControls();
    $("save-anyway").disabled = false;
  }
}

function changePage(delta) {
  resultPage += delta;
  renderResults();
  $("results").scrollTop = 0;
  const current = delta < 0 ? $("previous") : $("next");
  if (current.disabled) (delta < 0 ? $("next") : $("previous")).focus();
}

function renderPeriods() {
  const { lectures, labs } = periodTable($("periods-campus").value);
  const sections = [["Lý thuyết", "Tiết", lectures], ["Thực hành và bài tập", "Ca theo tiết", labs]];
  $("periods-content").replaceChildren(...sections.filter(([, , rows]) => rows.length).map(([title, label, rows]) => {
    const table = element("table", "periods-table");
    table.createCaption().textContent = title;
    const header = table.createTHead().insertRow();
    for (const heading of [label, "Bắt đầu", "Kết thúc"]) {
      const cell = element("th", "", heading);
      cell.scope = "col";
      header.append(cell);
    }
    const body = table.createTBody();
    for (const [period, start, end] of rows) {
      const row = body.insertRow();
      row.insertCell().textContent = period;
      row.insertCell().textContent = timeLabel(start);
      row.insertCell().textContent = timeLabel(end);
    }
    return table;
  }));
}

$("day-select").append(...dayNames.map((name, day) => new Option(name, day)));
$("day-select").onchange = event => {
  if (preview) preview.day = Number(event.target.value);
  else dayFilter = Number(event.target.value);
  renderWeek();
};
$("search").oninput = () => {
  resultPage = 0;
  renderResults();
  $("results").scrollTop = 0;
};
$("previous").onclick = () => changePage(-1);
$("next").onclick = () => changePage(1);
$("import").onclick = () => $("file").click();
$("file").onchange = async event => {
  const [file] = event.target.files;
  if (!file) return;
  const revision = dataRevision;
  $("import").disabled = true;
  message("catalog-status", "Đang đọc " + file.name + "…");
  try {
    const nextCatalog = await importCatalog(file);
    if (revision !== dataRevision) return;
    await chrome.storage.local.set({ catalog: nextCatalog });
    if (revision !== dataRevision) return;
    $("search").value = "";
    setCatalog(nextCatalog);
    message("catalog-status", "Đã nhập " + file.name);
  } catch (error) {
    if (revision === dataRevision) message("catalog-status", error.message, true);
  } finally {
    event.target.value = "";
    $("import").disabled = false;
  }
};
for (const id of ["xlsx", "csv"]) {
  $(id).onclick = () => {
    try {
      exportCatalog(catalog, id);
      $("download-menu").open = false;
      $("download-menu").querySelector("summary").focus();
    } catch (error) {
      message("catalog-status", "Không tải được danh sách. " + error.message, true);
    }
  };
}
$("save").onclick = () => !preview && pairs.length ? showConflicts(true) : void save();
$("reset").onclick = () => {
  const dialog = $("reset-dialog");
  dialog.returnValue = "cancel";
  dialog.showModal();
};
$("reset-dialog").addEventListener("close", event => {
  if (event.target.returnValue !== "reset") return;
  setDraft([], false);
  $("announcer").textContent = "Đã đặt lại lịch đang xếp.";
  ($("search").disabled ? $("import") : $("search")).focus();
});
$("conflict-count").onclick = () => showConflicts(dirty);
$("conflict-close").onclick = () => $("conflict-dialog").close();
$("save-anyway").onclick = save;
$("edit-close").onclick = () => $("edit-dialog").close();
$("edit-day").onchange = () => {
  $("move").disabled = $("edit-day").value === "";
};
$("edit-form").onsubmit = event => {
  event.preventDefault();
  const block = blocks.find(item => item.uid === editUid);
  const value = $("edit-day").value;
  const choice = value === "" ? null : editChoices[Number(value)];
  const anchor = choice && switchClass(block, choice);
  if (!anchor) {
    message("edit-error", "Hãy chọn một lớp khác trong danh sách.", true);
    return;
  }
  $("edit-dialog").close();
  focusBlock(anchor.uid);
};
$("restore").onclick = () => {
  const block = blocks.find(item => item.uid === editUid);
  const choice = editChoices.find(({ course }) => course.item.id === (block.originClassId || block.classId));
  if (!choice) return;
  const anchor = switchClass(block, choice);
  $("edit-dialog").close();
  if (anchor) focusBlock(anchor.uid);
};
$("remove").onclick = () => {
  const block = blocks.find(item => item.uid === editUid);
  blocks = blocks.filter(item => classKey(item) !== classKey(block));
  $("edit-dialog").close();
  changed("Đã bỏ lớp " + block.section + " của môn " + block.name + ".");
  ($("search").disabled ? $("import") : $("search")).focus();
};
$("calendar").onclick = () => {
  if (preview && !confirm("Chép tổ hợp đang xem sang Google Calendar? Tệp xuất sẽ dùng lịch của tổ hợp này.")) return;
  calendarBlocks = (preview?.blocks ?? blocks).map(block => {
    if (block.startDate) return block;
    const slot = index.find(({ item }) => item.id === block.classId)?.slots.find(slot => matchesChoice(block, slot));
    return slot?.startDate ? { ...block, startDate: slot.startDate } : block;
  });
  $("calendar-from").value = calendarToday();
  updateCalendarEnd();
  message("calendar-error", "");
  message("calendar-note", pairs.length ? "Lịch hiện có " + pairs.length + " cặp trùng giờ." : "");
  $("calendar-dialog").showModal();
};
function updateCalendarEnd() {
  const end = $("calendar-through");
  end.min = $("calendar-from").value;
  if (end.value && end.value < end.min) end.value = "";
}
$("calendar-from").onchange = updateCalendarEnd;
$("calendar-close").onclick = () => $("calendar-dialog").close();
$("periods-open").onclick = () => {
  renderPeriods();
  $("periods-dialog").showModal();
};
$("periods-campus").onchange = renderPeriods;
$("calendar-form").onsubmit = event => {
  event.preventDefault();
  try {
    const file = calendarFile(calendarBlocks, $("calendar-from").value, $("calendar-through").value);
    download(file, "thoi-khoa-bieu-hcmus.ics", "text/calendar;charset=utf-8");
    $("calendar-dialog").close();
    void chrome.tabs.create({ url: "https://calendar.google.com/calendar/u/0/r/settings/export" });
  } catch (error) {
    message("calendar-error", error.message, true);
  }
};
document.addEventListener("dragend", finishDrag);
window.addEventListener("beforeunload", event => {
  if (dirty) {
    event.preventDefault();
    event.returnValue = "";
  }
});

function setDraft(saved, fromStorage) {
  blocks = saved.map(previous => {
    const block = restoreMeeting(previous);
    if (block === previous || block.day === block.originalDay) return block;
    const slot = (coursesByCode.get(courseKey(block)) ?? []).filter(course => classKey(course.item) === classKey(block))
      .flatMap(course => course.slots).find(candidate =>
        candidate.day === block.day && candidate.start === block.start && candidate.end === block.end);
    return slot ? { ...block, room: slot.room } : { ...block, day: block.originalDay };
  });
  const adjusted = blocks.some((block, index) =>
    ["day", "start", "end", "room"].some(key => block[key] !== saved[index][key]));
  dirty = fromStorage ? adjusted : blocks.length > 0;
  draftSaved = fromStorage;
  dayFilter = blocks[0]?.day ?? 0;
  $("day-select").value = dayFilter;
  renderResults();
  $("save-state").textContent = adjusted ? "Đã khôi phục buổi về lịch lớp mở · Chưa lưu"
    : dirty ? "Chưa lưu" : fromStorage ? "Đã lưu trên máy" : "";
  renderWeek();
}

function replaceDraft(next, fromStorage) {
  if (dirty && !confirm("Thay thời khóa biểu đang chỉnh? Các thay đổi chưa lưu sẽ mất.")) return false;
  setDraft(next, fromStorage);
  return true;
}

const openSaved = bindSavedPlans($, element, (next, fromStorage) => {
  if (!replaceDraft(next, fromStorage)) return false;
  if (preview) combinations.closeResults(false);
  return true;
});
$("saved-open").onclick = () => {
  if (preview && !confirm("Mở các thời khóa biểu đã lưu? Nếu mở một lịch khác, bạn sẽ rời màn hình tổ hợp.")) return;
  void openSaved();
};
const blocksForCombination = courses => courses.flatMap(({ item, slots }) => newBlocks(item, slots, []));

function showCombination(courses, number, scroll, pins = new Set()) {
  if (courses === null) {
    preview = null;
    savedPreviews.clear();
  } else {
    const showing = blocksForCombination(courses);
    const key = combinationKey(courses);
    const day = preview?.key === key ? preview.day
      : showing.length ? Math.min(...showing.map(block => block.day)) : dayFilter;
    preview = { blocks: showing, number, day, key, pins };
  }
  $("day-select").value = preview?.day ?? dayFilter;
  renderWeek();
  if (scroll && matchMedia("(max-width: 610px)").matches) {
    $("week-title").scrollIntoView({ block: "start" });
  }
}

const combinations = bindCombinations($, element, () => index, showCombination);
function clearDataView() {
  dataRevision++;
  finishDrag();
  if (preview) combinations.closeResults(false);
  for (const id of ["saved", "edit", "calendar", "conflict", "combo", "reset"]) {
    const dialog = $(id + "-dialog");
    if (dialog.open) {
      dialog.returnValue = "";
      dialog.close();
    }
  }
  calendarBlocks = [];
  $("search").value = "";
  $("calendar-from").value = $("calendar-through").value = "";
  $("download-menu").open = false;
  message("catalog-status", "");
  setCatalog(emptyCatalog);
  setDraft([], false);
}

$("settings-open").onclick = () => {
  $("settings-version").textContent = "HCMUS Planner v" + chrome.runtime.getManifest().version;
  message("settings-status", "");
  $("settings-dialog").showModal();
};
$("settings-delete").onclick = async () => {
  if (saving || clearingData ||
    !confirm("Xóa tất cả thời khóa biểu và danh sách lớp mở đã lưu? Dữ liệu đã xóa không thể khôi phục.")) return;
  clearingData = true;
  updateSaveControls();
  try {
    await deleteSavedData();
    clearDataView();
    void chrome.runtime.sendMessage({ type: "hcmus-data-cleared" }).catch(() => {});
    message("settings-status", "Đã xóa thời khóa biểu và danh sách lớp mở.");
  } catch {
    message("settings-status", "Không xóa được dữ liệu. Hãy thử lại.", true);
  } finally {
    clearingData = false;
    updateSaveControls();
  }
};
chrome.runtime.onMessage.addListener((payload, sender) => {
  if (sender.id === chrome.runtime.id && payload?.type === "hcmus-data-cleared") clearDataView();
});

$("home-link").onclick = event => {
  if (!preview || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  combinations.closeResults(true);
  history.replaceState(null, "", $("home-link").href);
};

try {
  const stored = await chrome.storage.local.get(null);
  setCatalog(stored.catalog || emptyCatalog);
  const latest = readSavedPlans(stored)[0];
  setDraft(latest?.blocks || [], Boolean(latest));
} catch (error) {
  setCatalog(emptyCatalog);
  message("catalog-status", "Không đọc được dữ liệu đã lưu. " + error.message, true);
  renderWeek();
}
function followLocation() {
  if (location.hash === "#import") $("import").focus();
  if (location.hash === "#saved" && !$("saved-dialog").open) void openSaved();
}

window.addEventListener("hashchange", followLocation);
followLocation();
