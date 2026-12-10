(() => {
  "use strict";

  const app = window.JournalApp;
  const openButton = document.getElementById("write-entry");
  if (!app || !openButton) return;

  const storageKey = `window-journal:editor:${window.location.pathname}`;
  const categories = app.getCategories();
  const categoryNames = new Map(categories.map(({ key, label }) => [key, label]));
  const entryFields = ["id", "category", "date", "title", "summary", "body"];
  const fileEntries = app.getEntries();
  let lastWrittenEntries = fileEntries;
  let editingId = null;
  let previousFocus = openButton;
  let initialFormState = "";
  let startupNotice = "";
  let durableStorage = true;
  let writingFile = false;

  const dialog = document.createElement("dialog");
  dialog.className = "editor-dialog";
  dialog.setAttribute("aria-labelledby", "editor-heading");
  dialog.innerHTML = `
    <header class="editor-header">
      <h2 class="editor-title" id="editor-heading">写一篇</h2>
      <button type="button" class="editor-button editor-close" id="editor-close" aria-label="关闭编辑器">关闭</button>
    </header>

    <form id="editor-form" class="editor-form">
      <div class="editor-fields">
        <label class="editor-field" for="editor-title-input">标题
          <input id="editor-title-input" name="title" type="text" maxlength="120" required>
        </label>
        <div class="editor-row">
          <label class="editor-field" for="editor-category">分类
            <select id="editor-category" name="category" required></select>
          </label>
          <label class="editor-field" for="editor-date">日期
            <input id="editor-date" name="date" type="date" required>
          </label>
        </div>
        <label class="editor-field" for="editor-summary">摘要（可选）
          <input id="editor-summary" name="summary" type="text" maxlength="240" placeholder="留空时使用正文开头">
        </label>
        <label class="editor-field" for="editor-body">正文
          <textarea id="editor-body" name="body" rows="7" required placeholder="写下一段今天的记录"></textarea>
        </label>
      </div>
      <div class="editor-actions">
        <button type="submit" id="editor-save" class="editor-button editor-button-primary">保存记录</button>
        <button type="button" id="editor-new" class="editor-button" hidden>新建另一篇</button>
        <button type="button" id="editor-view-entry" class="editor-button" hidden>查看记录</button>
      </div>
    </form>

    <p class="editor-status" id="editor-status" role="status" aria-live="polite"></p>
    <section class="editor-portable" aria-labelledby="editor-portable-title">
      <h3 id="editor-portable-title">保存到网站文件夹</h3>
      <p>保存记录后，选择 U 盘上的「窗边手记」文件夹写入。浏览器也可以下载内容文件，由你替换文件夹里的 entries.js。</p>
      <div class="editor-actions">
        <button type="button" id="editor-write-file" class="editor-button">写入文件夹</button>
        <button type="button" id="editor-download" class="editor-button">下载内容文件</button>
      </div>
    </section>
    <details id="editor-manage" class="editor-archive">
      <summary>管理记录</summary>
      <ul class="editor-list" id="editor-list"></ul>
    </details>
  `;
  document.body.append(dialog);

  const form = dialog.querySelector("#editor-form");
  const heading = dialog.querySelector("#editor-heading");
  const titleInput = form.elements.namedItem("title");
  const categoryInput = form.elements.namedItem("category");
  const dateInput = form.elements.namedItem("date");
  const summaryInput = form.elements.namedItem("summary");
  const bodyInput = form.elements.namedItem("body");
  const status = dialog.querySelector("#editor-status");
  const newButton = dialog.querySelector("#editor-new");
  const viewButton = dialog.querySelector("#editor-view-entry");
  const directButton = dialog.querySelector("#editor-write-file");
  const downloadButton = dialog.querySelector("#editor-download");
  const closeButton = dialog.querySelector("#editor-close");
  const list = dialog.querySelector("#editor-list");
  const manage = dialog.querySelector("#editor-manage");
  const directSaveAvailable = typeof window.showDirectoryPicker === "function";

  for (const { key, label } of categories) {
    const option = document.createElement("option");
    option.value = key;
    option.textContent = label;
    categoryInput.append(option);
  }
  directButton.hidden = !directSaveAvailable;
  if (!directSaveAvailable) {
    dialog.querySelector(".editor-portable p").textContent =
      "下载内容文件后，用它替换 U 盘网站文件夹里的 entries.js，再重新打开首页。";
  }

  function today() {
    const now = new Date();
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
      .map((part) => String(part).padStart(2, "0"))
      .join("-");
  }

  function createId() {
    return typeof window.crypto?.randomUUID === "function"
      ? window.crypto.randomUUID()
      : `entry-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }

  function entrySignature(entry) {
    if (!entry) return null;
    return JSON.stringify([...entryFields.map((field) => entry[field] ?? ""), entry.sample === true]);
  }

  function sameEntries(first, second) {
    if (first.length !== second.length) return false;
    const signatures = new Map(first.map((entry) => [entry.id, entrySignature(entry)]));
    return second.every((entry) => signatures.get(entry.id) === entrySignature(entry));
  }

  function validEntries(entries) {
    if (!Array.isArray(entries)) return false;
    const ids = new Set();
    for (const entry of entries) {
      if (!entry || entryFields.some((field) => typeof entry[field] !== "string")) return false;
      if (!entry.id || ids.has(entry.id) || !categoryNames.has(entry.category)) return false;
      if (Object.keys(entry).some((field) => !entryFields.includes(field) && field !== "sample")) return false;
      if (Object.hasOwn(entry, "sample") && typeof entry.sample !== "boolean") return false;
      ids.add(entry.id);
    }
    return true;
  }

  function mergeEntries(base, local, file) {
    const baseById = new Map(base.map((entry) => [entry.id, entry]));
    const localById = new Map(local.map((entry) => [entry.id, entry]));
    const result = new Map(file.map((entry) => [entry.id, entry]));
    let conflict = false;

    for (const id of new Set([...baseById.keys(), ...localById.keys()])) {
      const original = entrySignature(baseById.get(id));
      const editedEntry = localById.get(id);
      const edited = entrySignature(editedEntry);
      const onDisk = entrySignature(result.get(id));
      if (original === edited || edited === onDisk) continue;
      if (original === onDisk) {
        if (editedEntry) result.set(id, editedEntry);
        else result.delete(id);
        continue;
      }

      conflict = true;
      if (editedEntry && onDisk !== null) {
        const copy = { ...editedEntry, id: createId(), title: `${editedEntry.title}（本机版本）` };
        result.set(copy.id, copy);
      } else if (editedEntry) {
        result.set(id, editedEntry);
      }
    }

    return { entries: [...result.values()], conflict };
  }

  function storeLocally() {
    try {
      const entries = app.getEntries();
      if (sameEntries(fileEntries, entries)) {
        window.localStorage.removeItem(storageKey);
      } else {
        window.localStorage.setItem(storageKey, JSON.stringify({ fileEntries, entries }));
      }
      durableStorage = true;
    } catch {
      durableStorage = false;
    }
  }

  function restoreLocalEntries() {
    let data;
    try {
      data = JSON.parse(window.localStorage.getItem(storageKey));
    } catch {
      durableStorage = false;
      return;
    }
    if (!data || !validEntries(data.fileEntries) || !validEntries(data.entries)) return;
    const merged = mergeEntries(data.fileEntries, data.entries, fileEntries);
    app.setEntries(merged.entries);
    if (merged.conflict) {
      startupNotice = "同一条记录在本机和文件夹中都有改动。已保留有内容的版本，请在记录列表核对。";
    }
    storeLocally();
  }

  function setStatus(message, error = false) {
    status.textContent = message;
    status.dataset.state = error ? "error" : "";
  }

  function showSaveStatus(verb) {
    if (!durableStorage) {
      setStatus(`${verb}。浏览器暂存不可用，请写入文件夹或下载内容文件。`, true);
      return;
    }
    setStatus(`${verb}。更新已暂存在浏览器中，写入文件夹或替换内容文件后即可随 U 盘携带。`);
  }

  function formState() {
    return JSON.stringify([...new FormData(form).values()]);
  }

  function hasUnsavedForm() {
    return formState() !== initialFormState;
  }

  function canReplaceForm() {
    return !writingFile && (!hasUnsavedForm() || window.confirm("这篇记录还有未保存的编辑。要舍弃这些编辑吗？"));
  }

  function canWriteContent() {
    if (!hasUnsavedForm()) return true;
    setStatus("请先保存上方正在编辑的记录。", true);
    titleInput.focus();
    return false;
  }

  function fillForm(id = null) {
    const entry = app.getEntries().find((item) => item.id === id);
    editingId = entry?.id ?? null;
    heading.textContent = entry ? "编辑记录" : "写一篇";
    titleInput.value = entry?.title ?? "";
    categoryInput.value = entry?.category ?? categories[0].key;
    dateInput.value = entry?.date ?? today();
    summaryInput.value = entry?.summary ?? "";
    bodyInput.value = entry?.body ?? "";
    newButton.hidden = !entry;
    viewButton.hidden = !entry;
    initialFormState = formState();
  }

  function articleAction(text, key, id, danger = false) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = danger ? "editor-button editor-button-danger" : "editor-button";
    button.textContent = text;
    button.dataset.editorAction = key;
    button.dataset.entryId = id;
    return button;
  }

  function renderList() {
    list.replaceChildren();
    const entries = app.getEntries().sort((a, b) => b.date.localeCompare(a.date));
    if (!entries.length) {
      const empty = document.createElement("li");
      empty.className = "editor-empty";
      empty.textContent = "愿意的话，从第一篇记录开始。";
      list.append(empty);
      return;
    }

    for (const entry of entries) {
      const item = document.createElement("li");
      item.className = "editor-list-item";
      const copy = document.createElement("div");
      const label = document.createElement("strong");
      label.textContent = entry.title;
      const meta = document.createElement("p");
      meta.textContent = [entry.date, categoryNames.get(entry.category), entry.sample ? "示例" : ""]
        .filter(Boolean)
        .join(" · ");
      copy.append(label, meta);

      const actions = document.createElement("div");
      actions.className = "editor-list-actions";
      actions.append(articleAction("编辑", "edit", entry.id), articleAction("删除", "delete", entry.id, true));
      item.append(copy, actions);
      list.append(item);
    }
  }

  function openEditor(id = null) {
    if (dialog.open) {
      if (!canReplaceForm()) return;
    } else {
      previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : openButton;
      manage.open = false;
      dialog.showModal();
    }
    fillForm(id);
    renderList();
    setStatus(startupNotice);
    startupNotice = "";
    titleInput.focus();
  }

  function closeEditor() {
    if (canReplaceForm()) dialog.close();
  }

  function serialize(entries) {
    const data = JSON.stringify(entries, null, 2).replace(/[<\u2028\u2029]/g, (character) =>
      `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`
    );
    return `window.JOURNAL_ENTRIES = ${data};\n`;
  }

  function parsePortableData(source) {
    const assignment = source.trim().match(/^window\.JOURNAL_ENTRIES\s*=\s*([\s\S]+?)\s*;?$/);
    if (!assignment) throw new Error("此文件夹的 entries.js 格式无法识别。");
    const entries = JSON.parse(assignment[1]);
    if (!validEntries(entries)) throw new Error("此文件夹的 entries.js 内容无法识别。");
    return entries;
  }

  async function writeToFolder() {
    if (!canWriteContent()) return;
    writingFile = true;
    directButton.disabled = true;
    downloadButton.disabled = true;
    try {
      const directory = await window.showDirectoryPicker({ mode: "readwrite", id: "window-journal" });
      let entriesHandle;
      let indexHandle;
      try {
        entriesHandle = await directory.getFileHandle("entries.js");
        indexHandle = await directory.getFileHandle("index.html");
      } catch {
        throw new Error("请选择含有 index.html 和 entries.js 的网站文件夹。");
      }
      const index = await (await indexHandle.getFile()).text();
      if (!/<script\b[^>]*\bsrc=["'](?:\.\/)?entries\.js["']/i.test(index) ||
          !/<script\b[^>]*\bsrc=["'](?:\.\/)?editor\.js["']/i.test(index)) {
        throw new Error("选择的文件夹不是「窗边手记」网站。");
      }
      const diskEntries = parsePortableData(await (await entriesHandle.getFile()).text());
      const current = app.getEntries();
      if (!sameEntries(fileEntries, diskEntries) &&
          !sameEntries(lastWrittenEntries, diskEntries) && !sameEntries(current, diskEntries)) {
        throw new Error("文件夹中的记录已有变化。请先从该文件夹重新打开首页并核对记录。当前编辑仍在此页。");
      }
      if (!sameEntries(current, diskEntries)) {
        const writable = await entriesHandle.createWritable({ mode: "exclusive" });
        try {
          const latest = parsePortableData(await (await entriesHandle.getFile()).text());
          if (!sameEntries(diskEntries, latest)) {
            throw new Error("写入前检测到了其他修改。请从该文件夹重新打开首页，核对记录后再保存。");
          }
          await writable.write(serialize(current));
          await writable.close();
        } catch (error) {
          try {
            await writable.abort();
          } catch {
            // The browser may have already closed the failed write.
          }
          throw error;
        }
      }

      lastWrittenEntries = current;
      storeLocally();
      setStatus("内容已保存到所选文件夹。");
    } catch (error) {
      if (error.name === "AbortError") return;
      if (error instanceof DOMException) {
        setStatus("浏览器未能写入文件夹。可以下载内容文件后手动替换。", true);
      } else if (error instanceof SyntaxError) {
        setStatus("文件夹中的内容文件格式有误。请核对 entries.js。", true);
      } else {
        setStatus(error.message, true);
      }
    } finally {
      writingFile = false;
      directButton.disabled = false;
      downloadButton.disabled = false;
    }
  }

  function downloadContents() {
    if (!canWriteContent()) return;
    const blob = new Blob([serialize(app.getEntries())], { type: "text/javascript;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "entries.js";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus("已发起下载。将下载的 entries.js 放入网站文件夹并替换同名文件。");
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (writingFile) return;
    const title = titleInput.value.trim();
    const body = bodyInput.value.trim();
    if (!title || !body) {
      setStatus("请填写标题和正文。", true);
      (title ? bodyInput : titleInput).focus();
      return;
    }

    const excerpt = body.split(/\n\s*\n/, 1)[0].replace(/\s+/g, " ");
    const entry = {
      id: editingId ?? createId(),
      category: categoryInput.value,
      date: dateInput.value,
      title,
      summary: summaryInput.value.trim() || [...excerpt].slice(0, 96).join(""),
      body
    };
    const entries = app.getEntries().filter((item) => item.id !== entry.id);
    app.setEntries([entry, ...entries]);
    storeLocally();
    fillForm(entry.id);
    renderList();
    showSaveStatus("记录已保存");
  });

  list.addEventListener("click", (event) => {
    const button = event.target.closest("[data-editor-action]");
    if (!button || writingFile) return;
    const id = button.dataset.entryId;
    if (button.dataset.editorAction === "edit") {
      if (!canReplaceForm()) return;
      fillForm(id);
      setStatus("");
      titleInput.focus();
      return;
    }
    const entry = app.getEntries().find((item) => item.id === id);
    if (!entry || (editingId === id && !canReplaceForm())) return;
    if (!window.confirm(`确定删除《${entry.title}》吗？`)) return;
    app.setEntries(app.getEntries().filter((item) => item.id !== id));
    storeLocally();
    if (editingId === id) fillForm();
    renderList();
    showSaveStatus("记录已删除");
  });

  openButton.addEventListener("click", () => openEditor());
  closeButton.addEventListener("click", closeEditor);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeEditor();
  });
  dialog.addEventListener("close", () => {
    if (previousFocus.isConnected) previousFocus.focus();
    else openButton.focus();
  });
  newButton.addEventListener("click", () => {
    if (!canReplaceForm()) return;
    fillForm();
    setStatus("");
    titleInput.focus();
  });
  viewButton.addEventListener("click", () => {
    if (editingId && canReplaceForm()) {
      dialog.close();
      app.openEntry(editingId);
    }
  });
  directButton.addEventListener("click", writeToFolder);
  downloadButton.addEventListener("click", downloadContents);
  document.addEventListener("journal:edit", (event) => openEditor(event.detail.id));

  restoreLocalEntries();
})();
