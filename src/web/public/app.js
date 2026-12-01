const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

let currentId = null;
let searchTimer = null;

async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(t || res.statusText);
  }
  if (res.status === 204) return null;
  return res.json();
}

async function loadList() {
  const q = $("#search").value.trim();
  const pinnedOnly = $("#pinned-only").checked;
  let items = [];
  if (q) {
    const data = await api(`/api/search?q=${encodeURIComponent(q)}&limit=50`);
    items = data.results.map(r => ({ ...r.entry, score: r.score, matchedIn: r.matchedIn }));
  } else {
    const data = await api(`/api/entries?${pinnedOnly ? "pinned=true" : ""}`);
    items = data.entries;
  }
  renderList(items, !!q);
}

function renderList(items, isSearch) {
  const ul = $("#entry-list");
  ul.innerHTML = "";
  $("#list-empty").hidden = items.length > 0;
  for (const e of items) {
    const li = document.createElement("li");
    li.className = "entry-item" + (e.id === currentId ? " active" : "");
    li.innerHTML = `
      <div class="cmd">${e.pinned ? '<span class="pin-badge">📌</span>' : ""}${esc(e.command)}${isSearch && e.score ? `<span class="score">${e.score.toFixed(1)}</span>` : ""}</div>
      <div class="why">${esc(e.why)}</div>
      ${e.project ? `<div class="meta">${esc(e.project)}</div>` : ""}
    `;
    li.onclick = () => selectEntry(e.id);
    ul.appendChild(li);
  }
}

async function selectEntry(id) {
  currentId = id;
  await $("#export-btn").onclick = async () => {
  const data = await api("/api/export");
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `scriptshelf-export-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
};
$("#import-btn").onclick = () => $("#import-file").click();
$("#import-file").onchange = async (ev) => {
  const file = ev.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const r = await api("/api/import", { method: "POST", body: JSON.stringify(data) });
    alert(`Imported ${r.entries} entries (${r.outputs} outputs, ${r.notes} notes)`);
    loadList();
  } catch (err) {
    alert("Import failed: " + err.message);
  } finally {
    ev.target.value = "";
  }
};

loadList();
  const data = await api(`/api/entries/${id}`);
  renderDetail(data.entry);
}

function renderDetail(e) {
  $("#detail-empty").hidden = true;
  $("#detail-body").hidden = false;
  $("#d-command").textContent = e.command;
  $("#d-meta").textContent = `#${e.id} · ${e.project ? esc(e.project) + " · " : ""}created ${new Date(e.createdAt).toLocaleString()}`;
  $("#d-why").textContent = e.why;
  $("#pin-btn").textContent = e.pinned ? "📌 Pinned" : "📌 Pin";
  $("#d-tags").innerHTML = (e.tags || []).map(t => `<span class="tag">${esc(t.name)}</span>`).join("");

  const out = $("#d-outputs");
  out.innerHTML = "";
  if (!e.outputs?.length) out.innerHTML = '<div class="empty" style="padding:20px">No outputs recorded.</div>';
  for (const o of e.outputs || []) {
    const div = document.createElement("div");
    div.className = "output";
    div.innerHTML = `
      <div class="output-head"><span>${new Date(o.createdAt).toLocaleString()}</span><span>exit ${o.exitCode ?? "?"} · ${o.durationMs ?? "?"}ms</span></div>
      ${o.stdout ? `<pre>${esc(o.stdout)}</pre>` : ""}
      ${o.stderr ? `<pre class="stderr">${esc(o.stderr)}</pre>` : ""}
    `;
    out.appendChild(div);
  }

  const notes = $("#d-notes");
  notes.innerHTML = "";
  if (!e.notes?.length) notes.innerHTML = '<div class="empty" style="padding:20px">No linked notes.</div>';
  for (const n of e.notes || []) {
    const div = document.createElement("div");
    div.className = "note";
    div.innerHTML = `<h4>${esc(n.title)}</h4><div class="body">${esc(n.body)}</div>`;
    notes.appendChild(div);
  }
}

$("#search").addEventListener("input", () => {
  $("#clear-search").hidden = !$("#search").value;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadList, 180);
});
$("#clear-search").onclick = () => { $("#search").value = ""; $("#clear-search").hidden = true; $("#export-btn").onclick = async () => {
  const data = await api("/api/export");
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `scriptshelf-export-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
};
$("#import-btn").onclick = () => $("#import-file").click();
$("#import-file").onchange = async (ev) => {
  const file = ev.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const r = await api("/api/import", { method: "POST", body: JSON.stringify(data) });
    alert(`Imported ${r.entries} entries (${r.outputs} outputs, ${r.notes} notes)`);
    loadList();
  } catch (err) {
    alert("Import failed: " + err.message);
  } finally {
    ev.target.value = "";
  }
};

loadList(); };
$("#pinned-only").onchange = loadList;

$("#pin-btn").onclick = async () => {
  if (!currentId) return;
  const data = await api(`/api/entries/${currentId}`);
  await api(`/api/entries/${currentId}`, { method: "PATCH", body: JSON.stringify({ pinned: !data.entry.pinned }) });
  selectEntry(currentId);
};
$("#delete-btn").onclick = async () => {
  if (!currentId) return;
  if (!confirm("Delete this entry?")) return;
  await api(`/api/entries/${currentId}`, { method: "DELETE" });
  currentId = null;
  $("#detail-empty").hidden = false;
  $("#detail-body").hidden = true;
  $("#export-btn").onclick = async () => {
  const data = await api("/api/export");
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `scriptshelf-export-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
};
$("#import-btn").onclick = () => $("#import-file").click();
$("#import-file").onchange = async (ev) => {
  const file = ev.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const r = await api("/api/import", { method: "POST", body: JSON.stringify(data) });
    alert(`Imported ${r.entries} entries (${r.outputs} outputs, ${r.notes} notes)`);
    loadList();
  } catch (err) {
    alert("Import failed: " + err.message);
  } finally {
    ev.target.value = "";
  }
};

loadList();
};

$("#note-form").onsubmit = async (ev) => {
  ev.preventDefault();
  if (!currentId) return;
  const title = $("#note-title").value.trim();
  const body = $("#note-body").value;
  if (!title) return;
  await api(`/api/entries/${currentId}/notes`, { method: "POST", body: JSON.stringify({ title, body }) });
  $("#note-title").value = ""; $("#note-body").value = "";
  selectEntry(currentId);
};

// modal
$("#new-btn").onclick = () => { $("#modal").hidden = false; $("#f-command").focus(); };
$("#modal-cancel").onclick = () => { $("#modal").hidden = true; };
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") $("#modal").hidden = true; });
$("#entry-form").onsubmit = async (ev) => {
  ev.preventDefault();
  const tags = $("#f-tags").value.split(",").map(s => s.trim()).filter(Boolean);
  const data = await api("/api/entries", { method: "POST", body: JSON.stringify({
    command: $("#f-command").value.trim(),
    why: $("#f-why").value.trim(),
    project: $("#f-project").value.trim() || null,
    tags,
  }) });
  $("#modal").hidden = true;
  $("#entry-form").reset();
  await $("#export-btn").onclick = async () => {
  const data = await api("/api/export");
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `scriptshelf-export-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
};
$("#import-btn").onclick = () => $("#import-file").click();
$("#import-file").onchange = async (ev) => {
  const file = ev.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const r = await api("/api/import", { method: "POST", body: JSON.stringify(data) });
    alert(`Imported ${r.entries} entries (${r.outputs} outputs, ${r.notes} notes)`);
    loadList();
  } catch (err) {
    alert("Import failed: " + err.message);
  } finally {
    ev.target.value = "";
  }
};

loadList();
  selectEntry(data.entry.id);
};

$("#export-btn").onclick = async () => {
  const data = await api("/api/export");
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `scriptshelf-export-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
};
$("#import-btn").onclick = () => $("#import-file").click();
$("#import-file").onchange = async (ev) => {
  const file = ev.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const r = await api("/api/import", { method: "POST", body: JSON.stringify(data) });
    alert(`Imported ${r.entries} entries (${r.outputs} outputs, ${r.notes} notes)`);
    loadList();
  } catch (err) {
    alert("Import failed: " + err.message);
  } finally {
    ev.target.value = "";
  }
};

loadList();
