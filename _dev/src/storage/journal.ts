// 只在内存维护索引和提交队列。对象身份区分同一档的两次载入。
const journals = new WeakMap<object, any>();
const careers = new Map<string, any>();
let saveRoot: any;
let idbDb: any;
let lsFallback = false;
let activeCareer: any;
let sessionReason = "仅本次会话，请下载整档";
const IDB_NAME = "fm27_club_saves";
const IDB_STORE = "saves";
const LS_SAVES_KEY = "fm27_club_saves_ls_v1";
const fileNames = ["conversations.md", "memory.md"];
function hasPersistentStorage() {
  return !!(saveRoot || idbDb || lsFallback);
}
function openSaveIdb(): Promise<any> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined" || !indexedDB)
      return reject(Error("indexedDB 不可用"));
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE))
        db.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || Error("打开 IndexedDB 失败"));
  });
}
function idbPut(db: any, key: string, value: any): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || Error("写入 IndexedDB 失败"));
  });
}
function idbDelete(db: any, key: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || Error("删除 IndexedDB 失败"));
  });
}
function idbGetAll(db: any): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readonly");
    const req = tx.objectStore(IDB_STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error || Error("读取 IndexedDB 失败"));
  });
}
function lsReadIndex(): string[] {
  try {
    const raw = localStorage.getItem(LS_SAVES_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
function lsWriteBundle(id: string, bundle: any) {
  localStorage.setItem(LS_SAVES_KEY + ":" + id, JSON.stringify(bundle));
  const idx = lsReadIndex().filter((x) => x !== id);
  idx.push(id);
  localStorage.setItem(LS_SAVES_KEY, JSON.stringify(idx));
}
function lsDeleteBundle(id: string) {
  try {
    localStorage.removeItem(LS_SAVES_KEY + ":" + id);
    const idx = lsReadIndex().filter((x) => x !== id);
    localStorage.setItem(LS_SAVES_KEY, JSON.stringify(idx));
  } catch {}
}
async function deletePersistedCareer(id: string) {
  if (saveRoot) await saveRoot.removeEntry(id, { recursive: true });
  else if (idbDb) await idbDelete(idbDb, id);
  else if (lsFallback) lsDeleteBundle(id);
}
const codePoints = (value: string) => Array.from(value).length;
function journalState(s) {
  if (!journals.has(s)) {
    const messages = s.chatLog || [];
    s.chatLog = [];
    const j = {
      index: new Map(),
      memory: [],
      seq: 0,
      committedSeq: 0,
      work: Promise.resolve(),
      status: "待保存",
      versions: {},
      last: 0,
    };
    journals.set(s, j);
    for (const msg of messages) appendMessage(s, msg, msg.role || "旧对话");
  }
  return journals.get(s);
}
function loadCareer(obj) {
  const old = !obj.world;
  const sim = obj.career?.sim;
  if (
    sim &&
    (!Array.isArray(sim.terms) ||
      !sim.clubs ||
      !sim.owners ||
      !Number.isSafeInteger(sim.year) ||
      sim.year < 1 ||
      !sim.actions)
  ) {
    throw Error("生涯时间或俱乐部记录不完整");
  }
  Engine.ensureStateV11(obj);
  // 世界合同与租约归属先由旧档升级恢复，再按世界季序补齐旧主名单。
  migrateArchivedRosters(obj);
  // 旧版可缺少整个新功能。已开始的事件、演出或倒计时必须能按原进度继续。
  const vip = obj.vipBoxReport;
  if (
    vip?.season === obj.season &&
    (!Array.isArray(vip.moments) ||
      !vip.moments.length ||
      vip.moments.some((line) => typeof line !== "string"))
  )
    throw Error("VIP 战报缺少有效解说");
  const board = obj.deadlineBoard;
  if (
    board?.round === obj.round &&
    (!Number.isFinite(board.hoursLeft) ||
      !Array.isArray(board.lines) ||
      board.lines.some((line) => !line?.status))
  )
    throw Error("截止日计时或战线记录不完整");
  // 旧版情报板可能尚未生成竞价，读档后应先看到对手再决定是否报价。
  if (board?.round === obj.round && !footballWorld(obj).unemployed)
    openDeadlineAuctions(obj);
  if (
    obj.inboxEvents.some(
      (event) =>
        !Array.isArray(event?.options) ||
        !event.options.length ||
        event.options.some((option) => typeof option?.label !== "string"),
    )
  )
    throw Error("待决事件缺少可用选项");
  if (
    obj.round === 12 &&
    !obj.gameOver &&
    (!Number.isInteger(obj.audit?.finalRank) ||
      !Number.isFinite(obj.audit.budgetNext))
  )
    throw Error("赛季终审记录不完整");
  // 分开迁移排名栏与开场新闻，部分旧档已经修过排名但仍写着旧保级线。
  if (obj.scenario && !obj.scenarioResult) {
    const story = scenarioDef(obj.scenario.id);
    if (story) obj.scenario.summary = story.summary;
    if (story && obj.board.goal_label === story.goalLabel) {
      applyScenarioBoard(obj);
      const letter = obj.news.find(
        (n) =>
          n.kind === "board" &&
          n.title.startsWith("S" + obj.season + " 赛季定调"),
      );
      if (letter) letter.title = seasonDirectiveTitle(obj);
    }
    // 只同步该剧本的系统启动信，保留其他消息、历史审计和已完成剧本。
    if (story?.id === "selling_club_3y") {
      const launch = obj.news.find(
        (n) =>
          n.kind === "board" &&
          n.tag === "剧本挑战" &&
          n.title === story.title + "启动",
      );
      if (launch) launch.text = story.summary;
    }
  }
  // 迁移只处理传入的快照，由调用方决定何时写入本地。
  if (old) obj.world.legacy = !!obj.youthProspect;
  // 仅在旧档迁移时识别旧引擎生成的完整固定记录，不扫描自由文本。
  if (!obj.world.semanticVersion) {
    const players = conversationRoster(obj);
    const prior = new Map<number, any>(
      journals.get(obj)?.memory.map((f) => [f.id, f]),
    );
    for (const f of obj.world.facts) {
      if (f.event || f.kind !== "俱乐部" || !f.person) continue;
      const p = players.find((p) => personKey(p) === f.person);
      if (p && f.text === p.name + " · 青训提拔") {
        f.event = "academy-promotion";
        // 迁移已核对的同一条旧事实，避免再次导入时正文与进度不一致。
        const row = prior.get(f.id);
        if (row) row.event = f.event;
      }
    }
    obj.world.semanticVersion = 1;
  }
  // 旧协议只有姓名，不把无法识别的协议转给继任者。
  for (const q of obj.world.promises) {
    if (q.id !== "coach" || q.status !== "进行中") continue;
    if (obj.coach?.coach_id && q.name === obj.coach.name) {
      q.coach_id = obj.coach.coach_id;
      q.id = "coach:" + q.coach_id;
    } else q.status = "客观失效";
  }
  // 旧档会把外租球员同时放入离队池，只保留仍持有合同的记录。
  for (const lp of obj.loanedPlayers) {
    lp.loan ??= { results: [], appearances: 0 };
    profileOf(obj, lp);
    obj.world.former = obj.world.former.filter(
      (p) => personKey(p) !== personKey(lp),
    );
  }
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
function downloadFile(name: string, body: string, mime: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([body], { type: mime + ";charset=utf-8" }),
  );
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function appendMessage(s, msg, role, people = [], conversation = role) {
  const j = journalState(s);
  const record = {
    ...msg,
    id: s.chatLog.length + 1,
    save: s.world.id,
    season: s.season,
    round: s.round,
    turn: absTurn(s),
    role,
    conversation,
    people,
  };
  s.chatLog.push(record);
  indexMessage(j, record, [role, ...people]);
  return record;
}
// 识别完成后再关联人物，避免原话和回复进入不同的检索结果。
function indexMessage(j, record, keys: string[]) {
  // 主帅协议既可按签约人 ID 精确查找，也可从历史面板的主帅入口检索。
  const unique = new Set(keys);
  if (record.role === "谈判" && keys.some((key) => key.startsWith("coach:")))
    unique.add("coach");
  for (const key of unique) {
    if (!j.index.has(key)) j.index.set(key, []);
    j.index.get(key).push(record);
  }
}
function searchMessages(s, word = "", person = "", season = "", round = "") {
  const rows = person ? journalState(s).index.get(person) || [] : s.chatLog;
  return rows.filter(
    (m) =>
      (!word || m.text.includes(word)) &&
      (!season || m.season === +season) &&
      (!round || m.round === +round) &&
      m.turn <= absTurn(s),
  );
}
function memorySection(f) {
  if (f.kind === "承诺") return "承诺协议";
  if (f.kind === "关系") return "关系及原因";
  if (f.kind === "教练") return "教练经历";
  if (["主线", "世界"].includes(f.kind)) return "世界变化";
  if (["剧情", "后续"].includes(f.kind)) return "连续剧情";
  if (f.kind === "复盘") return "玩家经营风格（归纳）";
  if (f.person) return "球员经历";
  return f.kind === "俱乐部" ? "俱乐部历史" : "重大决策";
}
// 逐行 JSON 转义，正文中的换行和 Markdown 标题不会成为下一条记录。
function markdown(rows) {
  let heading = "";
  return rows
    .map((r) => {
      const title = r.section || r.conversation;
      const line =
        heading === title ? "" : "## " + JSON.stringify(title) + "\n";
      heading = title;
      return line + "- " + JSON.stringify(r) + "\n";
    })
    .join("");
}
function collectMemory(s) {
  const j = journalState(s);
  for (const f of s.world.facts) {
    if (f.id <= j.seq) continue;
    j.memory.push({ ...f, section: memorySection(f), save: s.world.id });
    j.seq = f.id;
  }
  return j;
}
function memoryBody(s) {
  const j = collectMemory(s);
  const pending = [
    ...s.world.promises.filter((q) => q.status === "进行中"),
    ...s.world.queue,
    ...(s.world.followups || []),
    ...s.delayedFlags,
    ...s.inboxEvents.map((e) => ({
      key: e.uid,
      title: e.title,
      source: e.source,
    })),
    ...(s.world.draft ? [s.world.draft] : []),
  ];
  return markdown([
    ...j.memory,
    ...pending.map((q, i) => ({
      section: "未决事项",
      open: true,
      id: q.key || i,
      save: s.world.id,
      turn: absTurn(s),
      text: JSON.stringify(q),
    })),
  ]);
}
function journalStatus(s) {
  return hasPersistentStorage() ? journalState(s).status : sessionReason;
}
function notifySave(s, status) {
  journalState(s).status = status;
  if (typeof document !== "undefined" && App.state === s) {
    const el = document.getElementById("memory-status");
    if (el) el.textContent = journalStatus(s);
  }
}
function validateCareer(s) {
  if (
    !Object.hasOwn(CLUB_BY_ID, s?.clubId) ||
    !Array.isArray(s.squad) ||
    !Array.isArray(s.inboxEvents) ||
    !s.board ||
    !s.staff ||
    !Number.isInteger(s.season) ||
    s.season < 1 ||
    !Number.isInteger(s.round) ||
    !ROUND_INFO[s.round] ||
    (s.world && !/^[\w-]{1,100}$/.test(s.world.id))
  )
    throw Error("存档结构无效");
}
function snapshot(s) {
  const { chatLog, commit, apiKey, aiConfig, systemPrompt, ...state } = s;
  const j = journalState(s);
  const files: any = {};
  const stamp = Math.max(Date.now(), j.last + 1);
  const versions: any = {};
  for (const [i, body] of [markdown(s.chatLog), memoryBody(s)].entries()) {
    const name = fileNames[i];
    const previous = j.versions[name];
    const rev = previous?.body === body ? previous.rev : stamp;
    versions[name] = rev;
    files[name] =
      "# " +
      JSON.stringify({ save: s.world.id, rev, name, version: 1 }) +
      "\n" +
      body;
  }
  files["save.json"] = JSON.stringify({
    ...state,
    commit: { stamp, versions },
  });
  return { format: "clubsave", version: 1, id: s.world.id, files };
}
function decodeBundle(data, copy = false, fromDisk = false) {
  if (!data.format) {
    // 导入时在独立副本上升级，保留旧档用于回滚。
    data = JSON.parse(JSON.stringify(data));
    validateCareer(data);
    if (data.commit) throw Error("请选择完整整档");
    if (copy && data.world) data.world.id = crypto.randomUUID();
    const legacy = loadCareer(data);
    journalState(legacy);
    return legacy;
  }
  const { files, id } = data;
  if (
    data.format !== "clubsave" ||
    data.version !== 1 ||
    Object.keys(files).length !== 3
  )
    throw Error("整档格式或版本错误");
  const s = JSON.parse(files["save.json"]);
  validateCareer(s);
  if (
    s.world.id !== id ||
    !Number.isSafeInteger(s.commit.stamp) ||
    s.world.facts.some((f) => f.turn > absTurn(s))
  )
    throw Error("进度或身份不符");
  const legacyStages = s.world.archivedUpToSeq == null;
  const facts = new Map<number, any>(s.world.facts.map((f) => [f.id, f]));
  const newId = copy ? crypto.randomUUID() : id;
  if (copy && s.world.quotes)
    s.world.quotes = Object.fromEntries(
      Object.entries(s.world.quotes).map(([key, v]) => [
        key.replace(id, newId),
        v,
      ]),
    );
  s.world.id = newId;
  s.chatLog = [];
  const j = journalState(s);
  for (const name of fileNames) {
    const part = files[name].split(/(?=^# )/m).find((v) =>
      v.startsWith(
        "# " +
          JSON.stringify({
            save: id,
            rev: s.commit.versions[name],
            name,
            version: 1,
          }) +
          "\n",
      ),
    );
    if (!part) throw Error("版本不匹配 " + name);
    const body = part.slice(part.indexOf("\n") + 1);
    const rows = body
      .split("\n")
      .filter((l) => l.startsWith("- "))
      .map((l) => JSON.parse(l.slice(2)));
    if (markdown(rows) !== body) throw Error("正文损坏");
    if (fromDisk)
      j.versions[name] = { rev: s.commit.versions[name], body, part };
    for (const r of rows) {
      if (
        r.save !== id ||
        !Number.isInteger(r.turn) ||
        r.turn > absTurn(s) ||
        typeof r.text !== "string"
      )
        throw Error("跨档或未来记录");
      r.save = newId;
      if (name === "conversations.md") {
        if (
          r.id !== s.chatLog.length + 1 ||
          !Array.isArray(r.people) ||
          r.turn !== (r.season - 1) * 12 + r.round
        )
          throw Error("消息序号或时间错误");
        Object.assign(appendMessage(s, r, r.role, r.people, r.conversation), r);
      } else if (!r.open) {
        const fact = facts.get(r.id);
        // 只迁移没有归档标记的旧版本中被季末清理的阶段记录。
        if (
          legacyStages &&
          !fact &&
          r.kind === "阶段" &&
          Number.isInteger(r.id) &&
          r.id > 0 &&
          r.id <= s.world.seq &&
          r.season >= 1 &&
          r.season <= s.season - 3 &&
          r.turn > (r.season - 1) * 12 &&
          r.turn <= r.season * 12
        ) {
          s.world.archivedUpToSeq = Math.max(
            s.world.archivedUpToSeq || 0,
            r.id,
          );
          s.world.archivedFactCount = (s.world.archivedFactCount || 0) + 1;
          j.memory.push(r);
          continue;
        }
        // 已归档原文只存在 memory.md；仅接收归档水位以内的旧编号。
        const archived =
          !legacyStages &&
          !fact &&
          Number.isInteger(r.id) &&
          r.id > 0 &&
          r.id <= s.world.archivedUpToSeq &&
          r.id <= s.world.seq;
        if (
          !archived &&
          (!fact ||
            fact.text !== r.text ||
            fact.event !== r.event ||
            fact.choice !== r.choice ||
            fact.kind !== r.kind ||
            fact.season !== r.season ||
            fact.turn !== r.turn ||
            fact.person !== r.person)
        )
          throw Error("记忆来源缺失");
        j.memory.push(r);
      }
    }
  }
  j.seq = s.world.seq;
  if (fromDisk && !copy) j.committedSeq = j.seq;
  j.last = copy ? 0 : s.commit.stamp;
  j.status = "已保存";
  return loadCareer(s);
}
async function writeText(dir, name, body) {
  const file = await dir.getFileHandle(name, { create: true });
  const out = await file.createWritable();
  await out.write(body);
  await out.close();
}
async function readText(dir, name) {
  return (await (await dir.getFileHandle(name)).getFile()).text();
}
async function readFolder(dir, id) {
  const files = {};
  for (const name of ["save.json", ...fileNames])
    files[name] = await readText(dir, name);
  return decodeBundle(
    { format: "clubsave", version: 1, id, files },
    false,
    true,
  );
}
// 两份正文保留上次提交段，最后原子替换 save.json。断电时依旧能按旧修订读回。
async function commitFiles(s) {
  const j = journalState(s);
  if (!hasPersistentStorage() || j.deleted) return;
  const bundle = snapshot(s);
  const { files, id } = bundle;
  // 只推进本次快照包含的序号，写盘期间产生的新事实仍待提交。
  const committedSeq = j.seq;
  const { stamp, versions } = JSON.parse(files["save.json"]).commit;
  const changed = fileNames.filter((n) => versions[n] !== j.versions[n]?.rev);
  if (saveRoot) {
    const dir = await saveRoot.getDirectoryHandle(id, { create: true });
    for (const n of changed)
      await writeText(dir, n, (j.versions[n]?.part || "") + files[n]);
    await writeText(dir, "save.json", files["save.json"]);
  } else if (idbDb) {
    await idbPut(idbDb, id, bundle);
  } else if (lsFallback) {
    lsWriteBundle(id, bundle);
  }
  j.committedSeq = committedSeq;
  j.last = stamp;
  for (const n of changed)
    j.versions[n] = {
      rev: stamp,
      part: files[n],
      body: files[n].slice(files[n].indexOf("\n") + 1),
    };
  if (saveRoot) {
    const dir = await saveRoot.getDirectoryHandle(id, { create: true });
    for (const n of changed) await writeText(dir, n, files[n]);
  }
}
function flushJournal(s) {
  const j = journalState(s);
  notifySave(s, "待保存");
  const ticket = (j.ticket = (j.ticket || 0) + 1);
  const job = j.work.then(() => commitFiles(s));
  j.work = job.then(
    () => {
      if (ticket === j.ticket) notifySave(s, "已保存");
    },
    (e) => notifySave(s, "待重试 · " + e.message),
  );
  return job;
}
async function bootStorage() {
  saveRoot = null;
  idbDb = null;
  lsFallback = false;
  try {
    if (!navigator?.storage?.getDirectory) throw Error("OPFS 不可用");
    const root = await navigator.storage.getDirectory();
    const probe = "probe-" + crypto.randomUUID();
    await writeText(root, probe, "ok");
    const ok = await readText(root, probe);
    await root.removeEntry(probe);
    if (ok !== "ok") throw Error("读取探测失败");
    saveRoot = await root.getDirectoryHandle("saves", { create: true });
  } catch {
    try {
      const db = await openSaveIdb();
      const probeKey = "__probe__";
      await idbPut(db, probeKey, "ok");
      await idbDelete(db, probeKey);
      idbDb = db;
    } catch {
      try {
        const probeKey = LS_SAVES_KEY + ":__probe__";
        localStorage.setItem(probeKey, "ok");
        const ok = localStorage.getItem(probeKey);
        localStorage.removeItem(probeKey);
        if (ok === "ok") lsFallback = true;
      } catch {}
    }
    if (!hasPersistentStorage()) {
      sessionReason = "仅本次会话，请下载整档";
    }
  }
  const registerLoaded = (s: any, id: string) => {
    careers.set(id, s);
    if (!activeCareer || journalState(s).last > journalState(activeCareer).last)
      activeCareer = s;
  };
  if (saveRoot) {
    for await (const [id, dir] of saveRoot.entries()) {
      try {
        const s = await readFolder(dir, id);
        registerLoaded(s, id);
      } catch (e) {
        console.warn("无法读取存档", id, e);
      }
    }
  } else if (idbDb) {
    try {
      const bundles = await idbGetAll(idbDb);
      for (const b of bundles) {
        if (!b || b.format !== "clubsave" || !b.id) continue;
        try {
          const s = decodeBundle(b, false, true);
          registerLoaded(s, b.id);
        } catch (e) {
          console.warn("无法读取本地存档", b.id, e);
        }
      }
    } catch (e) {
      console.warn("读取 IndexedDB 存档失败", e);
    }
  } else if (lsFallback) {
    for (const id of lsReadIndex()) {
      try {
        const raw = localStorage.getItem(LS_SAVES_KEY + ":" + id);
        if (!raw) continue;
        const s = decodeBundle(JSON.parse(raw), false, true);
        registerLoaded(s, id);
      } catch (e) {
        console.warn("无法读取本地存档", id, e);
      }
    }
  }
  let raw: string | null = null;
  let fromCurrentKey = false;
  try {
    if (activeCareer || localStorage.getItem(SAVE_KEY + "_opfs")) return;
    const cur = localStorage.getItem(SAVE_KEY);
    if (cur) {
      raw = cur;
      fromCurrentKey = true;
    } else if (!localStorage.getItem(SAVE_KEY + "_migrated")) {
      raw = localStorage.getItem("fd_sim_save_v5");
    }
  } catch {
    return;
  }
  if (!raw) return;
  const s = decodeBundle(JSON.parse(raw));
  if (hasPersistentStorage()) {
    try {
      await flushJournal(s);
      if (saveRoot) {
        await readFolder(
          await saveRoot.getDirectoryHandle(s.world.id),
          s.world.id,
        );
      }
      if (lsFallback && fromCurrentKey) localStorage.removeItem(SAVE_KEY);
      localStorage.setItem(SAVE_KEY + "_opfs", "1");
    } catch (e) {
      console.warn("旧档迁移写盘失败，已保留本次会话进度", e);
    }
  }
  activeCareer = s;
  careers.set(s.world.id, s);
}
// 摘要只取已核实的记录，模型只能挑选来源 ID，无法改写条款。
async function compactJournal(s, cfg = App.aiConfig) {
  const j = collectMemory(s);
  if (j.busy || j.checked === j.seq || codePoints(memoryBody(s)) < 100000)
    return;
  j.busy = true;
  const base = j.memory.slice(),
    seq = j.seq,
    turn = absTurn(s);
  const token = storyToken(s);
  try {
    const selected = new Set();
    if (cfg.enabled) {
      // 逐条分块，过大的单条只做本地归纳，避免失去同批其余记录。
      const batches = [];
      let size = 0;
      const visible = new Map(
        visibleFacts(s, "", [], base).map((f) => [f.id, f]),
      );
      for (const record of base) {
        const f = visible.get(record.id);
        if (!f) continue;
        const cost = codePoints(JSON.stringify([f.id, f.text]));
        if (cost > 24000) continue;
        if (!batches.length || size + cost > 24000) {
          batches.push([]);
          size = 0;
        }
        batches.at(-1).push(f);
        size += cost;
      }
      for (const rows of batches) {
        const result = await runSkill(s, cfg, "memory-manager", {
          rows: rows.map((f) => [f.id, f.text]),
        });
        if (
          !Array.isArray(result?.ids) ||
          !result.ids.every((id) => rows.some((f) => f.id === id))
        ) {
          selected.clear();
          break;
        }
        for (const id of result.ids) selected.add(id);
      }
    }
    if (
      j.deleted ||
      absTurn(s) !== turn ||
      (typeof document !== "undefined" && App.state !== s)
    )
      return;
    if (token !== storyToken(s)) selected.clear();
    const keep = new Set(),
      seen = new Set();
    const weight = (f) =>
      Number(selected.has(f.id)) * 2 +
      Number(
        [
          "季末",
          "承诺",
          "离队",
          "决策",
          "谈判",
          "关系",
          "传奇",
          "复盘",
        ].includes(f.kind) || f.event === "academy-promotion",
      ) *
        4;
    const ranked = base
      .slice()
      .sort((a, b) => weight(b) - weight(a) || b.turn - a.turn);
    let size = codePoints(memoryBody(s)) - codePoints(markdown(j.memory));
    for (const f of [
      ...base.filter((f) => f.turn > turn - 3).reverse(),
      ...ranked,
    ]) {
      const key = [f.season, f.person, f.text].join("|");
      const cost = codePoints(markdown([f]));
      if (seen.has(key) || size + cost > 20000) continue;
      seen.add(key);
      keep.add(f.id);
      size += cost;
    }
    // 仅替换已读取的前缀，压缩期间追加的事实按原顺序保留。
    j.memory = j.memory.filter((f) => f.id > seq || keep.has(f.id));
    j.checked = seq;
    j.reason = size > 20000 ? "未决条款超限，已完整保留" : "";
    await flushJournal(s);
  } catch (e) {
    j.memory = [...base, ...j.memory.filter((f) => f.id > seq)];
    j.checked = null;
    notifySave(s, "摘要待重试 · " + e.message);
  } finally {
    j.busy = false;
  }
}
function scheduleJournal(s) {
  void flushJournal(s);
  void compactJournal(s);
}
