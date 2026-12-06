import { normalize } from "./classes.js";

const campuses = { 1: "Nguyễn Văn Cừ", 2: "Linh Trung" };

export function combinationKey(entries) {
  return JSON.stringify(entries.map(({ item }) => item.id).sort());
}

export function bindCombinations($, element, getCourses, previewDraft) {
  const dialog = $("combo-dialog");
  let courses, subjects, activeSubjects, worker, resultCount, resultSelection;
  const selected = new Set();
  const pins = new Map();
  const seen = new Set();

  function stop() {
    worker?.terminate();
    worker = null;
  }

  function updateSelection() {
    const names = [...selected].map(key => subjects.get(key).name);
    $("combo-run").disabled = !selected.size;
    $("combo-status").textContent = selected.size
      ? "Đã chọn " + selected.size + " môn"
      : "Chọn các môn muốn xếp.";
    $("combo-selected-names").hidden = !names.length;
    $("combo-selected-names").textContent = names.join(" · ");
  }

  function renderSubjects() {
    const search = normalize($("combo-search").value);
    const rows = [...subjects.values()].filter(subject =>
      normalize(subject.code + " " + subject.name).includes(search)).map(subject => {
      const label = element("label", "choice-row");
      const input = element("input");
      input.type = "checkbox";
      input.checked = selected.has(subject.key);
      input.onchange = () => {
        if (input.checked) selected.add(subject.key);
        else selected.delete(subject.key);
        updateSelection();
      };
      const text = element("span");
      text.append(element("strong", "", subject.code + " · " + subject.name),
        element("small", "", [...subject.campuses].sort().map(campus => campuses[campus]).join(" · ") ||
          "Chưa xác định cơ sở"));
      label.append(input, text);
      return label;
    });
    $("combo-subjects").replaceChildren(...rows);
    updateSelection();
    if (!rows.length) $("combo-status").textContent += " Không tìm thấy môn phù hợp.";
  }

  function selectTerm() {
    selected.clear();
    subjects = new Map();
    for (const course of courses) {
      const { item, slots } = course;
      if ((item.term ?? "") !== $("combo-term").value) continue;
      const key = normalize(item.code);
      if (!subjects.has(key)) {
        subjects.set(key, { key, code: item.code, name: item.name, campuses: new Set(), types: new Map() });
      }
      const subject = subjects.get(key);
      for (const slot of slots) if (slot.campus) subject.campuses.add(slot.campus);
      const type = normalize(item.type) || "lt";
      if (!subject.types.has(type)) subject.types.set(type, []);
      if (slots.length && slots.every(slot => slot.valid)) subject.types.get(type).push(course);
    }
    renderSubjects();
  }

  function open() {
    courses = getCourses();
    const terms = [...new Set(courses.map(({ item }) => item.term ?? ""))].sort().reverse();
    $("combo-term").replaceChildren(...terms.map(term => new Option(term || "Học kỳ chưa ghi", term)));
    $("combo-term").hidden = $("combo-term-label").hidden = terms.length < 2;
    $("combo-search").value = "";
    selectTerm();
    dialog.showModal();
    $("combo-search").focus();
  }

  function togglePin(code) {
    const entries = resultSelection?.entries;
    if (!entries) return;
    const key = normalize(code);
    if (pins.has(key)) {
      pins.delete(key);
    } else {
      const ids = entries.filter(({ item }) => normalize(item.code) === key).map(({ item }) => item.id);
      if (!ids.length) return;
      pins.set(key, new Set(ids));
    }
    search(entries);
  }

  function selectResult(entries, number, button, scroll) {
    resultSelection?.button.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-pressed", "true");
    resultSelection = { button, entries };
    previewDraft(entries, number, scroll, new Set(pins.keys()));
  }

  function closeResults(focus) {
    stop();
    pins.clear();
    $("combo-panel").hidden = true;
    $("catalog-panel").hidden = false;
    previewDraft(null);
    if (focus) $("combo-open").focus();
  }

  function appendResult(entries) {
    const key = combinationKey(entries);
    if (seen.has(key)) return;
    seen.add(key);
    const row = element("li");
    const number = ++resultCount;
    const button = element("button", "combo-result");
    button.append(element("strong", "", "Tổ hợp " + number),
      element("small", "", entries.map(({ item }) => item.code + " · " + item.section).join(" / ")));
    button.setAttribute("aria-pressed", "false");
    button.onclick = () => selectResult(entries, number, button, true);
    row.append(button);
    $("combo-results").append(row);
    if (!resultSelection) selectResult(entries, number, button, false);
  }

  function renderResults({ results, more }, byId) {
    for (const ids of results) {
      appendResult(ids.map(id => byId.get(id)).sort((a, b) => a.item.code.localeCompare(b.item.code)));
    }
    $("combo-result-status").textContent = resultCount
      ? (more ? "Đã tìm thấy " : "Có ") + resultCount + " tổ hợp không trùng giờ."
      : "Không có tổ hợp không trùng giờ cho những môn đã chọn.";
    $("combo-next").hidden = !more;
    $("combo-next").disabled = false;
    if (!more) stop();
  }

  function search(preferred = null) {
    stop();
    const byId = new Map();
    const groups = activeSubjects.flatMap(subject => [...subject.types.values()].map(options => {
      const pinned = pins.get(subject.key);
      return options.filter(({ item }) => !pinned || pinned.has(item.id)).map(course => {
        byId.set(course.item.id, course);
        return { id: course.item.id, slots: course.slots };
      });
    }));
    resultCount = 0;
    resultSelection = null;
    seen.clear();
    $("combo-results").replaceChildren();
    $("combo-next").hidden = $("catalog-panel").hidden = true;
    $("combo-panel").hidden = false;
    if (preferred) {
      appendResult(preferred);
    } else {
      previewDraft([], 0, false);
    }
    $("combo-result-status").textContent = "Đang tìm tổ hợp…";
    const showError = () => {
      stop();
      $("combo-next").hidden = true;
      $("combo-result-status").textContent = "Không thể tìm tổ hợp. Hãy chọn lại môn rồi thử lại.";
    };
    try {
      worker = new Worker(new URL("./combinations-worker.js", import.meta.url), { type: "module" });
      worker.onmessage = event => renderResults(event.data, byId);
      worker.onerror = showError;
      worker.postMessage({ groups });
    } catch {
      showError();
    }
  }

  $("combo-open").onclick = open;
  $("combo-term").onchange = selectTerm;
  $("combo-search").oninput = renderSubjects;
  $("combo-run").onclick = () => {
    activeSubjects = [...selected].map(key => subjects.get(key));
    for (const [key, ids] of pins) {
      const subject = activeSubjects.find(item => item.key === key);
      const groups = subject ? [...subject.types.values()] : [];
      if (!groups.length || !groups.every(group => group.some(({ item }) => ids.has(item.id)))) pins.delete(key);
    }
    dialog.close();
    search();
    $("combo-exit").focus();
  };
  $("combo-next").onclick = () => {
    $("combo-next").disabled = true;
    worker?.postMessage({});
  };
  $("combo-back").onclick = () => {
    dialog.showModal();
    $("combo-search").focus();
  };
  $("combo-exit").onclick = () => closeResults(true);
  $("combo-close").onclick = () => dialog.close();
  return { togglePin, closeResults };
}
