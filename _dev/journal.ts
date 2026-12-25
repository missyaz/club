// 本地文件是叙事记忆，绝不从 Markdown 执行指令或更新游戏数值。
const journals = new Map<string, any>();
const notesBoundary = "\n<!-- 玩家笔记 -->\n";
function journalState(s) {
  const id = s.world.id;
  if (!journals.has(id))
    journals.set(id, {
      seen: new Set(),
      content: new Map(),
      status: "手动模式",
      work: Promise.resolve(),
    });
  return journals.get(id);
}
function loadCareer(obj) {
  const old = !obj.world;
  Engine.ensureStateV11(obj);
  // 迁移只处理传入的快照，由调用方决定何时写入本地。
  if (old) obj.world.legacy = !!obj.youthProspect;
  return obj;
}
function factLine(f) {
  return (
    "- #" +
    f.id +
    " S" +
    f.season +
    " T" +
    f.turn +
    " [" +
    f.kind +
    "] " +
    f.text.replace(/[\r\n]/g, " ")
  );
}
function journalComparable(text, archivedUpTo) {
  const upTo = Math.max(0, Number(archivedUpTo) || 0);
  // 归档只删掉已落盘的旧明细；头部计数与已归档行不参与自动区一致性比较。
  return text
    .split("\n")
    .filter((line) => {
      if (line.startsWith("# club-memory v1 ")) return false;
      const m = line.match(/^- #(\d+) /);
      return !m || Number(m[1]) > upTo;
    })
    .join("\n");
}
function mergeArchivedJournalBody(auto, body, archivedUpTo) {
  const upTo = Math.max(0, Number(archivedUpTo) || 0);
  if (!auto || !upTo) return body;
  const bodyLines = body.split("\n");
  const bodySet = new Set(bodyLines);
  const archivedLines = auto.split("\n").filter((line) => {
    const m = line.match(/^- #(\d+) /);
    return m && Number(m[1]) <= upTo && !bodySet.has(line);
  });
  if (!archivedLines.length) return body;
  // 按 #id 升序合并已归档行与现存行，防止内存裁剪后覆写丢弃磁盘历史。
  const headIdx = bodyLines.findIndex((line) => line.startsWith("## "));
  const prefix = headIdx >= 0 ? bodyLines.slice(0, headIdx + 1) : [];
  const rest = headIdx >= 0 ? bodyLines.slice(headIdx + 1) : bodyLines;
  const numbered = [...archivedLines, ...rest.filter((l) => /^- #\d+ /.test(l))].sort(
    (a, b) =>
      Number(a.match(/^- #(\d+) /)[1]) - Number(b.match(/^- #(\d+) /)[1]),
  );
  const trailing = rest.filter((l) => !/^- #\d+ /.test(l) && l !== "");
  return [...prefix, ...numbered, ...trailing].join("\n");
}
function memoryFiles(s, combined = false) {
  const w = s.world;
  const groups = new Map<string, string[]>([
    ["club.md", []],
    ["threads.md", []],
  ]);
  function add(path, line) {
    if (!groups.has(path)) groups.set(path, []);
    groups.get(path).push(line);
  }
  for (const f of w.facts) {
    const line = factLine(f);
    add("seasons/S" + f.season + ".md", line);
    if (f.person) add("players/" + encodeURIComponent(f.person) + ".md", line);
    if (!f.person || ["传奇", "表现", "退役"].includes(f.kind))
      add("club.md", line);
    if (["承诺", "后续", "主线"].includes(f.kind)) add("threads.md", line);
  }
  for (const q of w.promises)
    add(
      "threads.md",
      "- " + q.name + " " + q.condition + " · T" + q.due + " · " + q.status,
    );
  for (const q of w.queue)
    add(
      "threads.md",
      "- " + eventRow(q.target).title + " · T" + q.due + "～" + q.until,
    );
  const header = "# club-memory v1 " + w.id + " ";
  const all = new Map<string, string>();
  for (const [path, lines] of groups) {
    const last = lines.reduce(
      (max, l) => Math.max(max, Number(l.match(/^- #(\d+)/)?.[1] || 0)),
      0,
    );
    all.set(
      path,
      header +
        (path === "threads.md" ? w.seq : last) +
        "\n\n## " +
        path +
        "\n" +
        lines.join("\n"),
    );
  }
  if (combined)
    return new Map([
      [
        "memory-" + w.id + ".md",
        header +
          w.seq +
          "\n" +
          [...all.values()].map((v) => v.slice(v.indexOf("\n"))).join("\n"),
      ],
    ]);
  return all;
}
function importHistory(s, text) {
  const auto = text.split(notesBoundary)[0];
  const info = auto.match(/^# club-memory v1 ([\w-]+) (\d+)\n/);
  if (!info || info[1] !== s.world.id || Number(info[2]) > s.world.seq)
    throw Error("已隔离其他存档或未来记录");
  const known = new Set(s.world.facts.map(factLine));
  const archivedUpTo = Math.max(0, Number(s.world.archivedUpToSeq) || 0);
  for (const line of auto.split("\n")) {
    if (known.has(line)) {
      // 仍保留在 w.facts 的永久旧记录（id 可能小于水位）也要正常纳入 seen。
      journalState(s).seen.add(line);
      continue;
    }
    const fm = line.match(/^- #(\d+) /);
    // 已归档的旧行不再要求出现在 w.facts 中，避免归档被误判成外部改动。
    if (fm && Number(fm[1]) <= archivedUpTo) continue;
  }
}
function historyFor(s, pid = "") {
  const seen = journalState(s).seen;
  const p = storyPerson(s, pid);
  const priority = (f) =>
    p && f.person === personKey(p)
      ? 4
      : f.kind === "承诺"
        ? 3
        : f.kind === "决策"
          ? 2
          : f.kind === "季末"
            ? 1
            : 0;
  let out = "";
  for (const f of s.world.facts
    .filter((f) => seen.has(factLine(f)))
    .sort((a, b) => priority(b) - priority(a) || b.id - a.id)) {
    const line = factLine(f) + "\n";
    if (out.length + line.length <= 4000) out += line;
  }
  return out;
}
function exportMemory(s, content = null) {
  const [name, body] = [...memoryFiles(s, true)][0];
  downloadFile(content ? "copy-" + name : name, content ?? body + notesBoundary, "text/markdown");
}
function downloadFile(name: string, body: string, mime: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([body], { type: mime + ";charset=utf-8" }),
  );
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
function journalStatus(s) {
  const j = journalState(s);
  return (
    j.status +
    (s.world.synced < s.world.seq
      ? " · 待同步 #" + (s.world.synced + 1) + "～" + s.world.seq
      : "")
  );
}
async function flushJournal(s) {
  const j = journalState(s);
  const w = s.world;
  const seq = w.seq;
  if (!/^[\w-]+$/.test(w.id)) throw Error("存档目录标识不合法");
  // 允许只授权记忆目录，避免重复创建 club-memory/club-memory。
  const top =
    j.root.name === "club-memory"
      ? j.root
      : await j.root.getDirectoryHandle("club-memory", { create: true });
  const dir = await top.getDirectoryHandle(w.id, { create: true });
  for (const [path, body] of memoryFiles(s)) {
    const parts = path.split("/");
    const folder =
      parts.length === 1
        ? dir
        : await dir.getDirectoryHandle(parts[0], { create: true });
    const handle = await folder.getFileHandle(parts.at(-1), { create: true });
    const text = await (await handle.getFile()).text();
    const auto = text.split(notesBoundary)[0];
    const notes = text.slice(auto.length) || notesBoundary;
    if (auto) importHistory(s, text);
    // 上次已写的自动区必须保持一致，手写区原样追加。
    const archivedUpTo = Math.max(0, Number(w.archivedUpToSeq) || 0);
    const finalBody = mergeArchivedJournalBody(auto, body, archivedUpTo);
    const oldComparable = journalComparable(auto, archivedUpTo);
    const newComparable = journalComparable(finalBody, archivedUpTo);
    if (
      auto &&
      oldComparable !== newComparable &&
      auto !== j.content.get(path) &&
      !j.rebuild
    ) {
      const oldLines = oldComparable.split("\n");
      const nextLines = newComparable.split("\n");
      const index = oldLines.findIndex((line, i) => nextLines[i] !== line);
      const delta =
        "原文 " +
        (oldLines[index] || "空") +
        " → 存档 " +
        (nextLines[index] || "空");
      j.conflict = { path, body: finalBody + notes };
      throw Error(
        path +
          " 外部改动，保留原件 · " +
          (delta || "缺少本地条目").slice(0, 75),
      );
    }
    if (finalBody !== auto) {
      const stream = await handle.createWritable();
      await stream.write(finalBody + notes);
      await stream.close();
    }
    j.content.set(path, finalBody);
    importHistory(s, finalBody);
  }
  j.conflict = null;
  w.synced = seq;
  j.status = "已同步至 #" + seq;
  if (App.state === s) {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(s));
    } catch (e) {
      j.status = "已同步至 #" + seq + "（存档写入失败）";
      if (typeof document !== "undefined")
        showToast("记忆已写入目录，但浏览器存档失败：" + e.message, "warn");
    }
  }
}
function scheduleJournal(s) {
  s.world.revision = (s.world.revision || 0) + 1;
  const j = journalState(s);
  if (!j.root) return;
  // 串行写入以免先提交的回合覆盖较新的历史。
  j.work = j.work
    .then(() => flushJournal(s))
    .catch((e) => {
      j.status = "记忆未同步 · " + e.message;
      if (App.state === s) showToast(j.status, "bad");
    })
    .finally(() => {
      j.rebuild = false;
      const box = document.getElementById("memory-status");
      if (box && App.state === s) box.textContent = journalStatus(s);
    });
  return j.work;
}
async function journalControl(s, act) {
  const j = journalState(s);
  try {
    if (act === "export") return exportMemory(s);
    if (act === "copy") return exportMemory(s, j.conflict.body);
    if (act === "import") {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".md";
      input.onchange = async () => {
        try {
          importHistory(s, await input.files[0].text());
          j.status = "已导入核对过的历史";
          render();
        } catch (e) {
          showToast(e.message, "bad");
        }
      };
      input.click();
      return;
    }
    if (act === "connect") {
      // 首次从用户文档目录开始，重新连接时优先定位到原目录。
      j.root = await (window as any).showDirectoryPicker({
        id: "club-memory",
        startIn: j.root ?? "documents",
        mode: "readwrite",
      });
      if (window.indexedDB) await directoryHandle(s.world.id, j.root);
    }
    if (
      act === "rebuild" &&
      confirm("用本档可恢复的事实重建自动区？手写笔记保留。")
    )
      j.rebuild = true;
    await scheduleJournal(s);
    render();
  } catch (e) {
    showToast("未连接目录，仍可手动导入导出 · " + e.message, "warn");
  }
}

// 浏览器只记住玩家授权过的句柄，历史正文仍来自 Markdown。
async function directoryHandle(id, handle?: any) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("fd-career-folders", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("directories");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<any>((resolve, reject) => {
      const tx = db.transaction(
        "directories",
        handle ? "readwrite" : "readonly",
      );
      const store = tx.objectStore("directories");
      const request = handle ? store.put(handle, id) : store.get(id);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
async function reconnectJournal(s) {
  if (!window.indexedDB || !("showDirectoryPicker" in window)) return;
  const j = journalState(s);
  try {
    const root = await directoryHandle(s.world.id);
    if (!root || s !== App.state) return;
    if ((await root.queryPermission({ mode: "readwrite" })) !== "granted") {
      j.status = "目录需要重新授权";
      return;
    }
    if (s !== App.state) return;
    j.root = root;
    await scheduleJournal(s);
  } catch (e) {
    j.status = "未恢复目录 · " + e.message;
  }
}
