/* BDManager Mobile — interface. */
{
  "use strict";
  const L = window.BDLogic, D = window.BDData;
  const T = { OS: L.TYPE_ONESHOT, DYP: L.TYPE_DYPTIQUE, SER: L.TYPE_SERIE, ABA: L.TYPE_ABANDONED };
  const SHORT = { [T.OS]: "OS", [T.DYP]: "DYP", [T.SER]: "SÉRIE", [T.ABA]: "ABAND." };
  const TABS = ["qg", "bd", "stats", "tasks", "data"];
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const n0 = L.fmtInt, n1 = L.fmt1;
  const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  const view = $("#view");

  const S = {
    tab: "qg", loaded: false, books: [], cats: [], stats: [], idees: [], adv: [],
    bd: { list: "ALL", q: "", flags: new Set(), sort: "nom", limit: 150 },
    catList: "ALL", advYear: null, install: null, swWaiting: null,
  };

  // ======================================================= données dérivées
  function reload() {
    if (!D.db) { S.loaded = false; return; }
    S.loaded = true;
    S.books = D.books();
    S.cats = D.categories();
    S.stats = D.stats();
    S.idees = D.idees();
    S.adv = D.statsAdv();
    S.byId = new Map(S.books.map(b => [b.id, b]));
    S.catSet = new Set(S.cats);
    const tot = L.totals(S.books);
    S.total = tot;
    const stats = S.stats.map(s => ({ ...s }));
    S.gap = null;
    if (stats.length) {
      const cur = L.deriveCurrentPeriod(stats, tot.lu, tot.lu_total);
      stats[stats.length - 1].lu = cur.lu;
      stats[stats.length - 1].lu_total = cur.lu_total;
      if (cur.rawLu < 0 || cur.rawLt < 0) S.gap = cur;
    }
    S.today = L.todayDn();
    S.rows = L.computePeriodRows(stats, S.today);
    S.summary = S.rows.length ? L.computeSummary(S.rows) : null;
    S.lanes = [
      L.lane("NOMBRE-LU", tot.lu, L.pacePerDay(S.rows, "lu"), S.today),
      L.lane("LU-TOTAL", tot.lu_total, L.pacePerDay(S.rows, "lu_total"), S.today),
    ];
    S.osRef = { lu: +D.setting("os_ref_lu", 483) || 0, lt: +D.setting("os_ref_lutotal", 486) || 0 };
  }
  const booksOf = type => S.books.filter(b => b.list_type === type);
  const curPeriod = () => S.rows.length ? S.rows[S.rows.length - 1] : null;

  // ======================================================= navigation
  function go(tab) {
    if (!TABS.includes(tab)) tab = "qg";
    S.tab = tab;
    if (location.hash !== "#" + tab) history.replaceState(null, "", "#" + tab);
    document.querySelectorAll(".tabs button").forEach(b => b.setAttribute("aria-current", b.dataset.tab === tab ? "page" : "false"));
    render();
    window.scrollTo(0, 0);
  }
  document.querySelector(".tabs").addEventListener("click", e => { const b = e.target.closest("button[data-tab]"); if (b) go(b.dataset.tab); });
  window.addEventListener("hashchange", () => { const t = location.hash.slice(1); if (t && t !== S.tab) go(t); });
  $("#syncChip").addEventListener("click", () => go("data"));

  function render() {
    updateChip();
    $("#demoBanner").hidden = !(S.loaded && D.meta.demo);
    removeFab();
    if (!S.loaded) { view.innerHTML = welcomeHTML(); return; }
    ({ qg: renderQG, bd: renderBD, stats: renderStats, tasks: renderTasks, data: renderData })[S.tab]();
  }

  function updateChip() {
    const c = $("#syncChip");
    c.className = "chip-sync";
    if (!S.loaded) { c.textContent = "Aucune base"; c.classList.add("warn"); return; }
    if (D.meta.demo) { c.textContent = "Démo"; return; }
    const p = D.meta.pending || 0;
    if (p) { c.textContent = `${p} modif${p > 1 ? "s" : ""} à exporter`; c.classList.add("warn"); }
    else { c.textContent = "À jour"; c.classList.add("ok"); }
  }

  // ======================================================= accueil (pas encore de base)
  function welcomeHTML() {
    return `<section class="panel">
      <h1>Bienvenue dans ton QG de poche</h1>
      <p>L'appli travaille sur une copie de ta base PC (<code>BDData/books.db</code>), gardée sur le téléphone. Rien n'est envoyé sur Internet.</p>
      <div class="actions"><button class="btn y wide" data-act="import" type="button">Importer mon books.db</button>
      <button class="btn w wide" data-act="demo" type="button">Essayer avec des données de démo</button></div>
    </section>
    <section class="panel"><h2 class="bubble">Récupérer le fichier du PC</h2>${guidePcToPhone()}</section>`;
  }
  const guidePcToPhone = () => `<ol class="steps">
      <li>Sur le PC, ferme BDManager (pour que le fichier soit complet).</li>
      <li>Copie <code>BDData/books.db</code> vers le téléphone : Google Drive, câble USB, e-mail à toi-même…</li>
      <li>Ici, touche « Importer mon books.db » et choisis le fichier.</li></ol>`;

  view.addEventListener("click", async e => {
    const a = e.target.closest("[data-act]");
    if (!a) return;
    const act = a.dataset.act;
    if (act === "import") $("#fileInput").click();
    else if (act === "demo") loadDemo();
    else if (act === "export") doExport();
    else if (act === "share") doShare();
    else if (act === "prev") doRestorePrev();
    else if (act === "wipe") doWipe();
    else if (act === "install") doInstall();
    else if (act === "update") { if (S.swWaiting) S.swWaiting.postMessage("skipWaiting"); }
  });

  // ======================================================= QG
  function renderQG() {
    const t = S.total, cur = curPeriod(), sm = S.summary;
    const pctNew = t.lu_total ? t.lu / t.lu_total * 100 : 0;
    let h = `<div class="hero">
      <div class="stat"><div class="k">NOMBRE-LU</div><div class="v num">${n0(t.lu)}</div><div class="s">${n1(pctNew)} % de nouveautés</div></div>
      <div class="stat green"><div class="k">LU-TOTAL</div><div class="v num">${n0(t.lu_total)}</div><div class="s">dont ${n0(t.lu_total - t.lu)} relectures</div></div>
    </div>`;

    if (cur) {
      const done = S.rows.filter(r => !r.is_current);
      const best = done.length ? done.reduce((a, b) => b.lu_total > a.lu_total ? b : a) : null;
      const projected = cur.length && cur.days_elapsed ? Math.round(cur.moy_jour * cur.length) : null;
      const elapsedPct = cur.length ? Math.min(100, (cur.days_elapsed || 0) / cur.length * 100) : 0;
      h += `<section class="panel"><h2 class="bubble">Période ${esc(cur.period)}</h2>
        <div class="spread"><span class="muted">${cur.start != null ? `Du ${L.frDate(cur.start)} au ${L.frDate(cur.end)}` : "Dates inconnues"}</span>
        <span class="num">jour ${cur.days_elapsed || 0} / ${cur.length || "?"}</span></div>
        <div class="meter" role="img" aria-label="Avancement de la période"><i style="width:${elapsedPct.toFixed(1)}%"></i></div>
        <div class="kv">
          <div><small>Lu (période)</small><b class="num">${n0(cur.lu)}</b></div>
          <div><small>Lu-total (période)</small><b class="num">${n0(cur.lu_total)}</b></div>
          <div><small>Rythme</small><b class="num">${n1(cur.moy_jour)} / jour</b></div>
          <div><small>Projection fin de période</small><b class="num">${projected != null ? n0(projected) : "–"}</b></div>
          <div><small>Record (${best ? esc(best.period) : "–"})</small><b class="num">${best ? n0(best.lu_total) : "–"}</b></div>
          <div><small>Moyenne / période${sm && sm.excludes_current ? " terminée" : ""}</small><b class="num">${sm ? n0(sm.avg_lu_total) : "–"}</b></div>
        </div>
        ${cur.status === "overdue" ? `<div class="alert">La période est terminée : la clôture de l'année (nouvelle période, avec code PIN) se fait sur le PC.</div>` : ""}
        ${cur.status === "future" ? `<div class="alert">La période n'a pas encore commencé (début le ${L.frDate(cur.start)}).</div>` : ""}
        ${S.gap ? `<div class="alert">Incohérence : le total des BD (${n0(S.total.lu)} lu / ${n0(S.total.lu_total)} total) est inférieur à la somme des périodes terminées. La période en cours est affichée à 0.</div>` : ""}
      </section>`;
    }

    h += `<section class="panel"><h2 class="bubble">Challenge</h2>${S.lanes.map(laneHTML).join("")}
      <p class="sub">Arrivée estimée au rythme de la période en cours (moyenne des périodes terminées si elle a moins de 7 jours).</p></section>`;

    const of = S.books.filter(b => b.status === "ONGO" || b.status === "FROZEN")
      .sort((a, b) => a.status.localeCompare(b.status) || a.nom.localeCompare(b.nom, "fr"));
    h += `<section class="panel"><h2 class="bubble">En cours &amp; en pause</h2>
      ${of.length ? `<ul class="list">${of.map(b => bookRow(b, true)).join("")}</ul>` : `<p class="empty">Aucune BD en ONGO ni en FROZEN.</p>`}</section>`;

    if (S.rows.length) {
      const max = Math.max(...S.rows.map(r => r.lu_total), 1);
      h += `<section class="panel"><h2 class="bubble">Lu-total par période</h2><div class="bars">
        ${S.rows.map(r => `<div class="bar${r.is_current ? " cur" : ""}"><span class="num">${esc(r.period)}</span>
          <span class="t"><i style="width:${(r.lu_total / max * 100).toFixed(1)}%"></i></span><span class="n num">${n0(r.lu_total)}</span></div>`).join("")}
        </div>
        <details style="margin-top:12px"><summary>Tableau détaillé</summary><div class="scroll" style="margin-top:8px"><table>
          <thead><tr><th>Période</th><th>Lu</th><th>Lu-total</th><th>% new</th><th>/mois</th><th>/jour</th></tr></thead><tbody>
          ${S.rows.map(r => `<tr class="${r.is_current ? "cur" : ""}"><td class="num">${esc(r.period)}</td><td class="num">${n0(r.lu)}</td><td class="num">${n0(r.lu_total)}</td>
            <td class="num">${n1(r.pct)}</td><td class="num">${n1(r.moy_mois)}</td><td class="num">${n1(r.moy_jour)}</td></tr>`).join("")}
          ${sm ? `<tr class="tot"><td>Total</td><td class="num">${n0(sm.sum_lu)}</td><td class="num">${n0(sm.sum_lu_total)}</td><td></td><td></td><td></td></tr>
          <tr class="tot"><td>Moyenne</td><td class="num">${n0(sm.avg_lu)}</td><td class="num">${n0(sm.avg_lu_total)}</td><td class="num">${n1(sm.avg_pct)}</td><td class="num">${n1(sm.avg_moy_mois)}</td><td class="num">${n1(sm.avg_moy_jour)}</td></tr>` : ""}
          </tbody></table></div><p class="sub">Moyennes calculées sur les périodes terminées, comme sur le PC.</p></details></section>`;
    }
    view.innerHTML = h;
  }

  const BOOK_SVG = `<svg viewBox="0 0 24 24"><path d="M3 5c3-1.3 6-1.3 9 .6 3-1.9 6-1.9 9-.6v14c-3-1.3-6-1.3-9 .6-3-1.9-6-1.9-9-.6z" fill="#FFD700" stroke="#111" stroke-width="2" stroke-linejoin="round"/><path d="M12 5.6v14" stroke="#111" stroke-width="2"/></svg>`;
  function laneHTML(l) {
    const color = l.name === "LU-TOTAL" ? "#18a558" : "#1E90FF";
    const span = l.goal - l.start, step = span <= 3000 ? 500 : 1000;
    let ticks = "";
    for (let v = Math.ceil((l.start + 1) / step) * step; v < l.goal; v += step) {
      const lbl = (v / 1000).toLocaleString("fr-FR") + "k";
      ticks += `<span class="tick" style="left:${((v - l.start) / span * 100).toFixed(2)}%"><span>${lbl}</span></span>`;
    }
    const pos = Math.max(4, Math.min(96, l.progress * 100));
    const eta = l.remaining <= 0 ? "objectif atteint !" : l.eta != null ? `arrivée estimée le <b>${L.frDate(l.eta)}</b> (dans ${n0(l.days)} j)` : "rythme inconnu";
    return `<div class="lane" style="--c:${color}">
      <div class="lane-head"><span class="lane-name">${esc(l.name)}</span><span class="num">${n0(l.value)} / ${n0(l.goal)}</span></div>
      <div class="road" role="img" aria-label="${esc(l.name)} : ${n0(l.value)} sur ${n0(l.goal)}">
        <span class="done" style="width:${(l.progress * 100).toFixed(2)}%"></span>${ticks}
        <span class="flag" aria-hidden="true"></span>
        <span class="tip num" style="left:${pos}%">${n1(l.pct_goal)} %</span>
        <span class="marker" style="left:${pos}%">${BOOK_SVG}</span>
      </div>
      <div class="lane-foot"><span>encore <b class="num">${n0(Math.max(0, l.remaining))}</b></span><span>${eta}</span></div>
      ${l.reached.length ? `<div>${l.reached.map(g => `<span class="reached num">${n0(g)} atteint</span>`).join("")}</div>` : ""}
    </div>`;
  }

  // ======================================================= BD (listes)
  function bookRow(b, compact) {
    const pills = [];
    if (S.bd.list === "ALL" || compact) pills.push(`<span class="pill d">${SHORT[b.list_type] || esc(b.list_type)}</span>`);
    if (b.keep === "OUI") pills.push(`<span class="pill k">KEEP</span>`);
    if (b.status === "ONGO") pills.push(`<span class="pill o">ONGO</span>`);
    if (b.status === "FROZEN") pills.push(`<span class="pill f">FROZEN</span>`);
    if (L.isRepriseCandidate(b)) pills.push(`<span class="pill r">REPRISE</span>`);
    if (b.lu2x === "OUI") pills.push(`<span class="pill">2X</span>`);
    if (!S.catSet.has(b.cat)) pills.push(`<span class="pill x">catégorie ?</span>`);
    const cls = ["bk", "s-" + b.status, b.keep === "OUI" ? "keep" : ""].join(" ");
    const canPlus = b.status === "ONGO";
    return `<li class="${cls}"><button class="main" type="button" data-edit="${b.id}">
        <div class="t">${esc(b.nom)} ${pills.join("")}</div>
        <div class="m">${esc(b.cat || "sans catégorie")}${b.note ? " · " + esc(b.note) : ""}</div></button>
      <div class="counts"><div class="lu num">${n0(b.lu)}<small>total ${n0(b.lu_total)}</small></div>
      ${canPlus ? `<button class="plus" type="button" data-plus="${b.id}" aria-label="Un tome de plus pour ${esc(b.nom)}">+1</button>` : ""}</div></li>`;
  }

  function renderBD() {
    const lists = [["ALL", "Toutes", S.books.length], ...L.TYPES.map(t => [t, t, booksOf(t).length])];
    view.innerHTML = `<div class="stickybar">
        <input id="q" class="search" type="search" placeholder="Chercher une BD, une catégorie, une note…" value="${esc(S.bd.q)}" autocomplete="off" enterkeyhint="search">
        <div class="seg" role="group" aria-label="Liste" style="margin-top:8px">${lists.map(([k, lbl, c]) =>
          `<button type="button" data-list="${esc(k)}" aria-pressed="${S.bd.list === k}">${esc(lbl)} <span class="num">${c}</span></button>`).join("")}</div>
      </div>
        <div class="spread" id="bdfilters"><div class="chips">${[["KEEP", "Keep"], ["ONGO", "ONGO"], ["FROZEN", "FROZEN"], ["REPRISE", "Reprise"], ["2X", "Lu 2X"], ["BADCAT", "Catégorie ?"]]
          .map(([k, l]) => `<button type="button" data-flag="${k}" aria-pressed="${S.bd.flags.has(k)}">${l}</button>`).join("")}</div>
          <select id="sort" class="in" style="width:auto;min-height:40px;padding:4px 34px 4px 10px;font-size:14px" aria-label="Tri">
            <option value="nom">Nom A→Z</option><option value="lu">Lu ↓</option><option value="lt">Lu total ↓</option></select></div>
      <div id="totline" class="totline"></div><ul id="blist" class="list"></ul><div id="bmore"></div>`;
    $("#sort").value = S.bd.sort;
    $("#q").addEventListener("input", e => { S.bd.q = e.target.value; S.bd.limit = 150; updateList(); });
    $("#sort").addEventListener("change", e => { S.bd.sort = e.target.value; updateList(); });
    const onBar = e => {
      const l = e.target.closest("[data-list]"), f = e.target.closest("[data-flag]");
      if (l) { S.bd.list = l.dataset.list; S.bd.limit = 150; view.querySelectorAll("[data-list]").forEach(x => x.setAttribute("aria-pressed", x === l)); updateList(); }
      if (f) { const k = f.dataset.flag; S.bd.flags.has(k) ? S.bd.flags.delete(k) : S.bd.flags.add(k); f.setAttribute("aria-pressed", S.bd.flags.has(k)); S.bd.limit = 150; updateList(); }
    };
    view.querySelector(".stickybar").addEventListener("click", onBar);
    $("#bdfilters").addEventListener("click", onBar);
    addFab();
    updateList();
  }

  function filteredBooks() {
    const q = norm(S.bd.q), F = S.bd.flags;
    let arr = S.bd.list === "ALL" ? S.books.slice() : booksOf(S.bd.list);
    if (q) arr = arr.filter(b => norm(b.nom).includes(q) || norm(b.cat).includes(q) || norm(b.note).includes(q));
    if (F.size) arr = arr.filter(b => (!F.has("KEEP") || b.keep === "OUI") && (!F.has("ONGO") || b.status === "ONGO") &&
      (!F.has("FROZEN") || b.status === "FROZEN") && (!F.has("REPRISE") || L.isRepriseCandidate(b)) &&
      (!F.has("2X") || b.lu2x === "OUI") && (!F.has("BADCAT") || !S.catSet.has(b.cat)));
    const byName = (a, b) => a.nom.localeCompare(b.nom, "fr", { sensitivity: "base" });
    arr.sort(S.bd.sort === "lu" ? (a, b) => b.lu - a.lu || byName(a, b) : S.bd.sort === "lt" ? (a, b) => b.lu_total - a.lu_total || byName(a, b) : byName);
    return arr;
  }

  function updateList() {
    const arr = filteredBooks(), t = L.totals(arr);
    let line = `${n0(arr.length)} BD · Lu <b class="num">${n0(t.lu)}</b> · Lu total <b class="num">${n0(t.lu_total)}</b> · Keep ${n0(t.keep)}${t.reprise ? ` · Reprise ${t.reprise}` : ""}`;
    if (S.bd.list === T.OS && !S.bd.q && !S.bd.flags.size) {
      const dl = t.lu - S.osRef.lu, dt = t.lu_total - S.osRef.lt, cur = curPeriod();
      line += `<br>En ${esc(cur ? cur.period : "cours")} : ${n0(Math.max(0, dl))} lu · ${n0(Math.max(0, dt))} lu total${dl < 0 || dt < 0 ? " (référence de clôture dépassée)" : ""}`;
    }
    $("#totline").innerHTML = line;
    $("#blist").innerHTML = arr.length ? arr.slice(0, S.bd.limit).map(b => bookRow(b)).join("")
      : `<li class="empty">Aucune BD ne correspond.${S.bd.q ? ` <button class="btn y sm" type="button" data-newname>Créer « ${esc(S.bd.q)} »</button>` : ""}</li>`;
    $("#bmore").innerHTML = arr.length > S.bd.limit ? `<button class="btn w more" type="button" id="moreBtn">Afficher ${n0(Math.min(300, arr.length - S.bd.limit))} de plus (${n0(arr.length - S.bd.limit)} restantes)</button>` : "";
    const mb = $("#moreBtn"); if (mb) mb.onclick = () => { S.bd.limit += 300; updateList(); };
  }

  // clics sur les fiches (QG, BD, tâches)
  view.addEventListener("click", e => {
    const ed = e.target.closest("[data-edit]"), pl = e.target.closest("[data-plus]"), nn = e.target.closest("[data-newname]");
    if (pl) { quickPlus(S.byId.get(+pl.dataset.plus)); return; }
    if (ed) openEdit(S.byId.get(+ed.dataset.edit));
    if (nn) openEdit(null, S.bd.list === "ALL" ? T.SER : S.bd.list, S.bd.q.trim());
  });

  function addFab() {
    const b = document.createElement("button");
    b.className = "fab"; b.type = "button"; b.textContent = "+"; b.setAttribute("aria-label", "Ajouter une BD");
    b.onclick = () => openEdit(null, S.bd.list === "ALL" ? T.SER : S.bd.list);
    document.body.appendChild(b);
  }
  function removeFab() { document.querySelectorAll(".fab").forEach(f => f.remove()); }

  // ======================================================= édition d'une BD
  const sheet = $("#sheet");
  function openSheet(title, html) {
    $("#sheetTitle").textContent = title;
    $("#sheetBody").innerHTML = html;
    sheet.hidden = false;
    document.body.style.overflow = "hidden";
  }
  function closeSheet() { sheet.hidden = true; document.body.style.overflow = ""; }
  sheet.addEventListener("click", e => { if (e.target.closest("[data-close]")) closeSheet(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !sheet.hidden && dlg.hidden) closeSheet(); });

  function openEdit(book, defaultList, presetName) {
    const isNew = !book;
    const f = isNew ? { id: null, list_type: defaultList || T.SER, keep: "NON", nom: presetName || "", lu: 1, status: "DONE", cat: "", lu2x: "NON", lu_total: 1, note: "" } : { ...book };
    const orig = isNew ? null : { ...book };
    if (isNew) fitToList(f, true);

    function fitToList(x, fresh) {
      const [mn, mx] = L.LU_BOUNDS[x.list_type] || [0, 99999];
      if (fresh) { x.lu = Math.max(mn, 1); x.lu_total = Math.max(x.lu, 1); x.status = x.list_type === T.ABA ? "OFF" : "DONE"; }
      x.lu = Math.min(mx, Math.max(mn, x.lu));
    }

    function draw() {
      const aba = f.list_type === T.ABA, [mn, mx] = L.LU_BOUNDS[f.list_type];
      let statuses = aba ? L.STATUSES.abandoned.slice() : L.STATUSES.normal.slice();
      if (!statuses.includes(f.status) && f.status) statuses.push(f.status);
      const catKnown = S.catSet.has(f.cat);
      const catOpts = (!catKnown && f.cat ? `<option value="${esc(f.cat)}">⚠ ${esc(f.cat)} (catégorie inconnue)</option>` : "") +
        (!f.cat ? `<option value="">— Choisir une catégorie —</option>` : "") +
        S.cats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
      openSheet(isNew ? "Nouvelle BD" : "Éditer la BD", `
        ${isNew ? `<label class="f">Liste</label><div class="seg">${L.TYPES.map(t => `<button type="button" data-type="${esc(t)}" aria-pressed="${f.list_type === t}">${esc(t)}</button>`).join("")}</div>`
          : `<p class="sub">Liste : <b>${esc(f.list_type)}</b></p>`}
        <label class="f" for="fNom">Nom BD</label><input id="fNom" class="in" value="${esc(f.nom)}" autocomplete="off" autocapitalize="sentences">
        <div class="quick" style="margin-top:14px"><button class="btn y" type="button" data-q="tome">+1 tome lu</button><button class="btn w" type="button" data-q="relu">+1 relecture</button></div>
        <div class="grid2">
          <div><label class="f" for="fLu">Lu ${mn || mx < 99999 ? `<span class="muted">(${mn}–${mx < 99999 ? mx : "∞"})</span>` : ""}</label>
            <div class="stepper"><button type="button" data-step="lu:-1" aria-label="Lu moins un">−</button><input id="fLu" inputmode="numeric" value="${f.lu}"><button type="button" data-step="lu:1" aria-label="Lu plus un">+</button></div></div>
          <div><label class="f" for="fLt">Lu total</label>
            <div class="stepper"><button type="button" data-step="lt:-1" aria-label="Lu total moins un">−</button><input id="fLt" inputmode="numeric" value="${f.lu_total}"><button type="button" data-step="lt:1" aria-label="Lu total plus un">+</button></div></div>
        </div>
        <label class="f">Status</label><div class="statusgrid">${statuses.map(s => `<button type="button" class="st-${esc(s)}" data-status="${esc(s)}" aria-pressed="${f.status === s}">${esc(s)}</button>`).join("")}</div>
        <label class="f" for="fCat">Catégorie</label><select id="fCat" class="in">${catOpts}</select>
        ${!catKnown && f.cat ? `<p class="warn-txt">Cette catégorie n'existe plus dans la liste : choisis-en une, ou garde-la telle quelle.</p>` : ""}
        ${aba ? "" : `<div class="grid2"><div><label class="f">Keep</label><div class="toggle3">${["OUI", "NON", "-"].map(k => `<button type="button" data-keep="${k}" aria-pressed="${f.keep === k}">${k}</button>`).join("")}</div></div>
          <div><label class="f">Lu 2X ?</label><div class="toggle2">${["OUI", "NON"].map(k => `<button type="button" data-lu2x="${k}" aria-pressed="${f.lu2x === k}">${k}</button>`).join("")}</div></div></div>`}
        <label class="f" for="fNote">Note</label><input id="fNote" class="in" value="${esc(f.note)}" autocomplete="off">
        <p id="fErr" class="warn-txt" role="alert"></p>
        <div class="actions"><button class="btn y wide" type="button" data-save>POW ! Enregistrer</button>
          ${isNew ? "" : `<button class="btn r" type="button" data-del>Supprimer</button>`}<button class="btn w${isNew ? " wide" : ""}" type="button" data-close>Annuler</button></div>`);
      $("#fCat").value = f.cat;
      $("#fNom").addEventListener("input", e => { f.nom = e.target.value; });
      $("#fNote").addEventListener("input", e => { f.note = e.target.value; });
      $("#fCat").addEventListener("change", e => { f.cat = e.target.value; });
      $("#fLu").addEventListener("input", e => { f.lu = parseInt(e.target.value, 10) || 0; });
      $("#fLt").addEventListener("input", e => { f.lu_total = parseInt(e.target.value, 10) || 0; });
      if (isNew && !f.nom) setTimeout(() => $("#fNom").focus(), 60);
    }

    $("#sheetBody").onclick = async e => {
      const b = e.target.closest("button");
      if (!b) return;
      const setNums = () => { $("#fLu").value = f.lu; $("#fLt").value = f.lu_total; };
      if (b.dataset.type) { f.list_type = b.dataset.type; fitToList(f, true); draw(); }
      else if (b.dataset.step) {
        const [k, d] = b.dataset.step.split(":"), [mn, mx] = L.LU_BOUNDS[f.list_type];
        if (k === "lu") f.lu = Math.min(mx, Math.max(mn, f.lu + +d)); else f.lu_total = Math.max(0, f.lu_total + +d);
        setNums();
      } else if (b.dataset.q === "tome") { f.lu += 1; f.lu_total += 1; setNums(); flash(b); }
      else if (b.dataset.q === "relu") { f.lu_total += 1; setNums(); flash(b); }
      else if (b.dataset.status) { f.status = b.dataset.status; $("#sheetBody").querySelectorAll("[data-status]").forEach(x => x.setAttribute("aria-pressed", x === b)); }
      else if (b.dataset.keep) { f.keep = b.dataset.keep; $("#sheetBody").querySelectorAll("[data-keep]").forEach(x => x.setAttribute("aria-pressed", x === b)); }
      else if (b.dataset.lu2x) { f.lu2x = b.dataset.lu2x; $("#sheetBody").querySelectorAll("[data-lu2x]").forEach(x => x.setAttribute("aria-pressed", x === b)); }
      else if ("save" in b.dataset) await saveEdit(f, orig);
      else if ("del" in b.dataset) await deleteBook(orig);
    };
    draw();
  }
  function flash(b) { b.animate?.([{ transform: "scale(1.08)" }, { transform: "none" }], { duration: 180 }); }

  function changeSummary(o, n) {
    const parts = [];
    if (o.nom !== n.nom) parts.push(`nom « ${o.nom} »`);
    if (o.lu !== n.lu) parts.push(`lu ${o.lu}→${n.lu}`);
    if (o.lu_total !== n.lu_total) parts.push(`total ${o.lu_total}→${n.lu_total}`);
    if (o.status !== n.status) parts.push(`statut ${o.status}→${n.status}`);
    if (o.cat !== n.cat) parts.push(`catégorie ${o.cat}→${n.cat}`);
    if (o.keep !== n.keep) parts.push(`keep ${o.keep}→${n.keep}`);
    if (o.lu2x !== n.lu2x) parts.push(`2X ${o.lu2x}→${n.lu2x}`);
    if (o.note !== n.note) parts.push("note");
    return parts.join(", ");
  }

  async function saveEdit(f, orig) {
    const err = $("#fErr");
    const book = { ...f, nom: (f.nom || "").trim(), note: (f.note || "").trim() };
    const [mn, mx] = L.LU_BOUNDS[book.list_type];
    if (book.list_type === T.ABA) { book.keep = "NON"; book.lu2x = "NON"; }
    if (!book.nom) { err.textContent = "Le nom de la BD est obligatoire !"; return; }
    if (!book.cat) { err.textContent = "Choisis une catégorie."; return; }
    if (book.lu < mn || book.lu > mx) { err.textContent = `« Lu » doit être entre ${mn} et ${mx} pour ${book.list_type}.`; return; }
    if (book.lu_total < 0) { err.textContent = "« Lu total » ne peut pas être négatif."; return; }

    const twin = S.books.find(b => b.id !== book.id && norm(b.nom) === norm(book.nom));
    if (twin && (!orig || norm(orig.nom) !== norm(book.nom)) &&
        !(await ask("Doublon ?", `« ${twin.nom} » existe déjà dans ${twin.list_type}. Enregistrer quand même ?`, "Oui, enregistrer"))) return;
    if (orig) {
      const w = decreaseWarning(book.lu - orig.lu, book.lu_total - orig.lu_total);
      if (w && !(await ask("Stats de la période", w, "Continuer"))) return;
    }
    const mig = L.migrationFor(book.list_type, orig, book);
    const out = mig.book;
    if (orig && !mig.migrated && !changeSummary(orig, out)) { closeSheet(); return; }
    out._log = mig.migrated
      ? { action: "Migré", nom: out.nom, detail: `${book.list_type} → ${mig.listType}${mig.adjust ? " (lu total +1)" : ""}` }
      : orig ? { action: "Modifié", nom: out.nom, detail: changeSummary(orig, out) }
             : { action: "Ajouté", nom: out.nom, detail: `${out.list_type} · lu ${out.lu} / total ${out.lu_total} · ${out.cat}` };
    await commit(() => D.saveBook(mig.listType, out),
      mig.migrated ? `BAM ! « ${out.nom} » passe dans ${mig.listType}${mig.adjust ? " (lu total +1)" : ""}.` : orig ? "Enregistré." : "BD ajoutée.");
    closeSheet();
  }

  function decreaseWarning(dLu, dLt) {
    if (dLu >= 0 && dLt >= 0) return "";
    const cur = curPeriod(), parts = [];
    if (dLu < 0) parts.push(`${-dLu} lu`);
    if (dLt < 0) parts.push(`${-dLt} lu total`);
    return `Les stats de la période en cours (${cur ? cur.period : "en cours"}) vont diminuer de ${parts.join(" / ")}. ` +
      "Les anciennes périodes ne sont pas recalculées : si cette BD date d'une période précédente, garde-le en tête.";
  }

  async function deleteBook(b) {
    let msg = `Supprimer « ${b.nom} » (${b.list_type}) ?`;
    const w = decreaseWarning(-b.lu, -b.lu_total);
    if (w) msg += "\n\n" + w;
    if (!(await ask("Supprimer", msg, "Supprimer", true))) return;
    await commit(() => D.deleteBook(b), "BD supprimée.");
    closeSheet();
  }

  async function quickPlus(b) {
    if (!b) return;
    const n = { ...b, lu: b.lu + 1, lu_total: b.lu_total + 1 };
    const [, mx] = L.LU_BOUNDS[b.list_type];
    if (n.lu > mx) { openEdit(b); return; }
    const mig = L.migrationFor(b.list_type, b, n);
    const out = mig.book;
    out._log = { action: mig.migrated ? "Migré" : "+1 tome", nom: b.nom, detail: `lu ${b.lu}→${out.lu}, total ${b.lu_total}→${out.lu_total}${mig.migrated ? ` · ${b.list_type} → ${mig.listType}` : ""}` };
    await commit(() => D.saveBook(mig.listType, out), `+1 pour « ${b.nom} » (${out.lu} lu).`);
  }

  /* Toute modification passe par ici : écriture, rechargement, fête éventuelle, toast « Annuler ». */
  async function commit(fn, message) {
    const before = { lu: S.total.lu, lt: S.total.lu_total };
    try { await fn(); }
    catch (e) { await ask("Oups", String(e.message || e), "OK", false, true); reload(); render(); return; }
    reload(); render();
    toast(message, true);
    celebrate(before, { lu: S.total.lu, lt: S.total.lu_total });
  }

  // ======================================================= STATS
  function renderStats() {
    const lists = [["ALL", "Toutes"], ...L.TYPES.map(t => [t, t])];
    const src = S.catList === "ALL" ? S.books : booksOf(S.catList);
    const rows = L.categoryStats(src, S.cats).sort((a, b) => b.lu_total - a.lu_total || a.name.localeCompare(b.name, "fr"));
    const tot = L.totals(src), max = Math.max(1, ...rows.map(r => r.lu_total));
    let h = `<section class="panel"><h2 class="bubble">Catégories</h2>
      <div class="seg">${lists.map(([k, l]) => `<button type="button" data-cl="${esc(k)}" aria-pressed="${S.catList === k}">${esc(l)}</button>`).join("")}</div>
      <div class="scroll"><table><thead><tr><th class="l">Catégorie</th><th>BD</th><th>#Lu</th><th>#Lu total</th><th>%</th></tr></thead><tbody>
      ${rows.map(r => `<tr data-cat="${esc(r.name)}" style="cursor:pointer"><td class="l">${esc(r.name || "(sans)")}${r.official ? "" : ` <span class="pill x">inconnue</span>`}
          <div class="meter" style="height:8px;margin:4px 0 0"><i style="width:${(r.lu_total / max * 100).toFixed(1)}%;background:var(--blue)"></i></div></td>
        <td class="num">${n0(r.count)}</td><td class="num">${n0(r.lu)}</td><td class="num">${n0(r.lu_total)}</td><td class="num">${tot.lu_total ? n1(r.lu_total / tot.lu_total * 100) : "0,0"}</td></tr>`).join("")}
      <tr class="tot"><td class="l">TOTAL</td><td class="num">${n0(tot.count)}</td><td class="num">${n0(tot.lu)}</td><td class="num">${n0(tot.lu_total)}</td><td class="num">100,0</td></tr>
      </tbody></table></div>
      <p class="sub">Touche une catégorie pour voir ses BD, la renommer ou la supprimer.</p>
      <div class="actions"><button class="btn y wide" type="button" data-addcat>Ajouter une catégorie</button></div></section>`;

    h += `<section class="panel"><h2 class="bubble">Collection par liste</h2><div class="scroll"><table>
      <thead><tr><th class="l">Liste</th><th>BD</th><th>Lu</th><th>Lu total</th><th>Keep</th></tr></thead><tbody>
      ${L.TYPES.map(t => { const x = L.totals(booksOf(t)); return `<tr><td class="l">${esc(t)}</td><td class="num">${n0(x.count)}</td><td class="num">${n0(x.lu)}</td><td class="num">${n0(x.lu_total)}</td><td class="num">${n0(x.keep)}</td></tr>`; }).join("")}
      <tr class="tot"><td class="l">TOTAL</td><td class="num">${n0(S.total.count)}</td><td class="num">${n0(S.total.lu)}</td><td class="num">${n0(S.total.lu_total)}</td><td class="num">${n0(S.total.keep)}</td></tr>
      </tbody></table></div>
      <p class="sub">${n0(S.books.filter(b => b.status === "ONGO").length)} ONGO · ${n0(S.books.filter(b => b.status === "FROZEN").length)} FROZEN · ${n0(booksOf(T.ABA).filter(L.isRepriseCandidate).length)} à reprendre</p></section>`;

    if (S.adv.length) {
      const last = S.adv[S.adv.length - 1], ys = L.yearlySummary(S.adv);
      const years = ys.map(y => y.year);
      if (!years.includes(S.advYear)) S.advYear = years[years.length - 1];
      const months = S.adv.filter(e => +e.ym.slice(0, 4) === S.advYear);
      h += `<section class="panel"><h2 class="bubble">Stats Advanced</h2>
        <p class="sub">Dernière mesure : ${esc(last.ym)}${last.measured_on ? ` (le ${esc(L.frDate(L.parseISO(last.measured_on) ?? 0))})` : ""}. Les mesures (comptage des dossiers) se font sur le PC.</p>
        <div class="kv"><div><small>Done &amp; Keep</small><b class="num">${n0(last.done_keep)}</b></div><div><small>À lire (ToRead)</small><b class="num">${n0(last.to_read)}</b></div>
          <div><small>Total BD</small><b class="num">${n0(L.advTotal(last))}</b></div>${last.to_read_series != null ? `<div><small>Séries à lire</small><b class="num">${n0(last.to_read_series)}</b></div>` : ""}</div>
        <h3 style="margin:16px 0 6px;font-size:20px">Par année</h3><div class="scroll"><table><thead><tr><th>Année</th><th>Done&amp;Keep</th><th>ToRead</th><th>Total</th><th>Diff</th></tr></thead><tbody>
        ${ys.map(y => `<tr><td class="num">${y.year}</td><td class="num">${n0(y.done_keep)}</td><td class="num">${n0(y.to_read)}</td><td class="num">${n0(y.total)}</td>
          <td class="num ${y.diff > 0 ? "pos" : y.diff < 0 ? "neg" : ""}">${y.diff == null ? "–" : (y.diff > 0 ? "+" : "") + n0(y.diff)}</td></tr>`).join("")}</tbody></table></div>
        <h3 style="margin:16px 0 6px;font-size:20px">Par mois</h3>
        <div class="seg">${years.map(y => `<button type="button" data-advy="${y}" aria-pressed="${y === S.advYear}">${y}</button>`).join("")}</div>
        <div class="scroll"><table><thead><tr><th>Mois</th><th>Done&amp;Keep</th><th>ToRead</th><th>Total</th></tr></thead><tbody>
        ${months.map(m => `<tr><td class="num">${esc(m.ym)}</td><td class="num">${n0(m.done_keep)}</td><td class="num">${n0(m.to_read)}</td><td class="num">${n0(L.advTotal(m))}</td></tr>`).join("")}</tbody></table></div></section>`;
    }
    view.innerHTML = h;
    view.querySelectorAll("[data-cl]").forEach(b => b.onclick = () => { S.catList = b.dataset.cl; renderStats(); });
    view.querySelectorAll("[data-advy]").forEach(b => b.onclick = () => { S.advYear = +b.dataset.advy; renderStats(); });
    view.querySelectorAll("tr[data-cat]").forEach(tr => tr.onclick = () => openCategory(tr.dataset.cat));
    $("[data-addcat]").onclick = () => openCategory(null);
  }

  function openCategory(name) {
    const isNew = name == null;
    const used = isNew ? 0 : S.books.filter(b => b.cat === name).length;
    const official = !isNew && S.catSet.has(name);
    openSheet(isNew ? "Nouvelle catégorie" : "Catégorie", `
      ${isNew ? "" : `<p><b>${esc(name || "(sans)")}</b> · ${n0(used)} BD${official ? "" : " · <span class=\"pill x\">pas dans la liste officielle</span>"}</p>`}
      ${isNew || official ? `<label class="f" for="cName">${isNew ? "Nom de la catégorie" : "Renommer en"}</label><input id="cName" class="in" value="${esc(isNew ? "" : name)}" placeholder="ex : Manga" autocomplete="off">` : ""}
      <p id="cErr" class="warn-txt" role="alert"></p>
      <div class="actions">
        ${isNew ? `<button class="btn y wide" type="button" data-c="add">POW ! Ajouter</button>` : `
          <button class="btn y wide" type="button" data-c="see">Voir ses ${n0(used)} BD</button>
          ${official ? `<button class="btn" type="button" data-c="ren">Renommer</button>` : ""}
          ${official ? `<button class="btn r" type="button" data-c="del"${used ? " disabled" : ""}>Supprimer</button>` : ""}`}
        <button class="btn w wide" type="button" data-close>Fermer</button></div>
      ${!isNew && official && used ? `<p class="sub">Une catégorie utilisée ne peut pas être supprimée : renomme-la ou change d'abord la catégorie de ses BD.</p>` : ""}
      ${!isNew && official ? `<p class="sub">Renommer change aussi la catégorie de toutes ses BD.</p>` : ""}`);
    $("#sheetBody").onclick = async e => {
      const b = e.target.closest("[data-c]"); if (!b) return;
      const val = ($("#cName") ? $("#cName").value : "").trim(), err = $("#cErr");
      if (b.dataset.c === "see") { closeSheet(); S.bd = { list: "ALL", q: name, flags: new Set(), sort: "nom", limit: 150 }; go("bd"); return; }
      if (b.dataset.c === "add") {
        if (!val) { err.textContent = "Il manque un nom de catégorie."; return; }
        if (S.cats.some(c => norm(c) === norm(val))) { err.textContent = "Cette catégorie existe déjà."; return; }
        await commit(() => D.addCategory(val), `Catégorie « ${val} » ajoutée.`); closeSheet();
      } else if (b.dataset.c === "ren") {
        if (!val || val === name) { err.textContent = "Écris le nouveau nom."; return; }
        if (S.cats.some(c => c !== name && norm(c) === norm(val))) { err.textContent = "Cette catégorie existe déjà."; return; }
        await commit(() => D.renameCategory(name, val), `Catégorie renommée en « ${val} ».`); closeSheet();
      } else if (b.dataset.c === "del") {
        if (!(await ask("Supprimer", `Supprimer la catégorie « ${name} » ?`, "Supprimer", true))) return;
        await commit(() => D.deleteCategory(name), "Catégorie supprimée."); closeSheet();
      }
    };
  }

  // ======================================================= TÂCHES
  function renderTasks() {
    const invalid = S.books.filter(b => !S.catSet.has(b.cat)).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
    const newcat = S.books.filter(b => norm(b.note).includes("new cat"));
    const reprises = booksOf(T.ABA).filter(L.isRepriseCandidate).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
    const block = (title, arr, empty) => `<section class="panel"><h2 class="bubble">${title} <span class="num">(${arr.length})</span></h2>
      ${arr.length ? `<ul class="list">${arr.map(b => bookRow(b, true)).join("")}</ul>` : `<p class="empty">${empty}</p>`}</section>`;
    let h = block("Catégories invalides", invalid, "Toutes les BD ont une catégorie valide. Bien joué !") +
      block("Notes « NEW CAT »", newcat, "Aucune note « NEW CAT ».") +
      block("Reprises possibles", reprises, "Aucune BD abandonnée à reprendre.");
    for (const [type, title, ph] of [["ADDON", "Idées d'add-ons", "Nouvelle idée…"], ["BUG", "Bugs à résoudre", "Nouveau bug…"]]) {
      const items = S.idees.filter(i => i.type === type);
      h += `<section class="panel"><h2 class="bubble">${title}</h2>
        <form class="row" data-idea="${type}"><input class="in" style="flex:1" name="t" placeholder="${ph}" autocomplete="off"><button class="btn y" type="submit">Ajouter</button></form>
        <div style="margin-top:8px">${items.length ? items.map(i => `<div class="idea${i.is_done ? " done" : ""}">
          <input type="checkbox" data-done="${i.id}" ${i.is_done ? "checked" : ""} aria-label="Fait"><span>${esc(i.description)}</span>
          <button type="button" data-rm="${i.id}" aria-label="Supprimer">×</button></div>`).join("") : `<p class="empty">Rien pour l'instant.</p>`}</div></section>`;
    }
    view.innerHTML = h;
    view.querySelectorAll("form[data-idea]").forEach(fm => fm.onsubmit = async e => {
      e.preventDefault();
      const v = fm.t.value.trim(); if (!v) return;
      await commit(() => D.addIdee(fm.dataset.idea, v), "Noté !");
    });
    const byIdee = id => S.idees.find(i => i.id === +id);
    view.querySelectorAll("[data-done]").forEach(c => c.onchange = () => commit(() => D.setIdeeDone(byIdee(c.dataset.done), c.checked), c.checked ? "Fait !" : "Rouvert."));
    view.querySelectorAll("[data-rm]").forEach(b => b.onclick = async () => {
      const i = byIdee(b.dataset.rm);
      if (await ask("Supprimer", `Supprimer « ${i.description} » ?`, "Supprimer", true)) commit(() => D.deleteIdee(i), "Supprimé.");
    });
  }

  // ======================================================= DONNÉES
  async function renderData() {
    const m = D.meta, p = m.pending || 0;
    const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    const canShare = !!(navigator.canShare && navigator.canShare({ files: [new File([new Uint8Array(1)], "test.db", { type: "application/octet-stream" })] }));
    const hasPrev = await D.hasPrevious();
    let h = `<section class="panel"><h2 class="bubble">Ta base sur le téléphone</h2>
      <div class="kv"><div><small>BD</small><b class="num">${n0(S.books.length)}</b></div><div><small>Modifs à exporter</small><b class="num">${n0(p)}</b></div></div>
      <p class="sub">${m.demo ? "Données de démonstration." : `Fichier <code>${esc(m.sourceName || "?")}</code>, importé le ${esc(m.importedAt || "?")}.`}
      ${m.basePcUpdate ? `<br>Dernière modif sur le PC avant import : ${esc(m.basePcUpdate)}.` : ""}
      ${m.lastExport ? `<br>Dernier export vers le PC : ${esc(m.lastExport)}.` : ""}
      <br>Révision de la base : ${esc(D.setting("data_revision", 0))}.${D.persistent ? "" : "<br><b>Attention : ce navigateur ne garde pas les données (navigation privée ?).</b>"}</p>
      <div class="actions">
        <button class="btn g wide" type="button" data-act="export"${m.demo ? " disabled" : ""}>Exporter pour le PC (${p ? `${n0(p)} modif${p > 1 ? "s" : ""}` : "aucune modif"})</button>
        ${canShare && !m.demo ? `<button class="btn wide" type="button" data-act="share">Partager le fichier (Drive, e-mail…)</button>` : ""}
        <button class="btn y wide" type="button" data-act="import">Importer un books.db du PC</button>
        ${hasPrev ? `<button class="btn w" type="button" data-act="prev">Revenir à la base précédente</button>` : ""}
        <button class="btn w" type="button" data-act="demo">Charger la démo</button>
        <button class="btn r" type="button" data-act="wipe">Effacer du téléphone</button>
      </div></section>`;

    h += `<section class="panel"><h2 class="bubble">Aller-retour avec le PC</h2>
      <p><b>Une seule règle :</b> on ne modifie les BD qu'à un seul endroit à la fois. Le fichier qui arrive remplace l'autre en entier.</p>
      <h3 style="font-size:20px;margin:12px 0 4px">PC → téléphone</h3>${guidePcToPhone()}
      <h3 style="font-size:20px;margin:12px 0 4px">Téléphone → PC</h3><ol class="steps">
        <li>Touche « Exporter pour le PC » : un fichier <code>books_AAAAMMJJ_HHMMSS_mobile.db</code> arrive dans Téléchargements.</li>
        <li>Envoie-le sur le PC (Drive, câble USB…) et dépose-le dans <code>BDData/backup_data</code>.</li>
        <li>Dans BDManager, clique « ♻️ Restaurer » (code PIN) et choisis le fichier <code>…_mobile.db</code>. Ta base PC est d'abord copiée en « avant restauration » : rien n'est perdu.</li></ol>
      <p class="sub">Si BDManager était resté ouvert pendant que le fichier changeait, il refuse d'enregistrer (protection de révision) : ferme-le et relance-le.</p></section>`;

    h += `<section class="panel"><h2 class="bubble">Installer l'appli</h2>
      ${standalone ? `<p>L'appli est installée sur ce téléphone. Elle marche aussi sans Internet.</p>`
        : S.install ? `<p>Ajoute BD Manager à ton écran d'accueil : elle s'ouvrira comme une vraie appli, même hors ligne.</p><button class="btn y block" type="button" data-act="install">Installer BD Manager</button>`
        : `<p>Dans Chrome : menu ⋮ puis « Installer l'application » (ou « Ajouter à l'écran d'accueil »).</p>`}
      ${S.swWaiting ? `<div class="alert">Une nouvelle version de l'appli est prête. <button class="btn sm y" type="button" data-act="update">Mettre à jour</button></div>` : ""}</section>`;

    h += `<section class="panel"><h2 class="bubble">Journal des modifs mobiles</h2>
      ${m.changes && m.changes.length ? `<p class="sub">Les ${n0(p)} plus récentes ne sont pas encore exportées.</p><ul class="log">${m.changes.map((c, i) =>
        `<li${i < p ? ' style="font-weight:700"' : ' style="font-weight:400"'}><time>${esc(c.t)}${i < p ? " · à exporter" : ""}</time>${esc(c.action)} : ${esc(c.nom)}${c.detail ? ` <span class="muted">(${esc(c.detail)})</span>` : ""}</li>`).join("")}</ul>`
        : `<p class="empty">Aucune modification depuis l'import.</p>`}</section>
      <p class="sub" style="text-align:center">BD Manager mobile 1.0 · compagnon de BDManager PC V130</p>`;
    if (S.tab === "data") view.innerHTML = h;
  }

  // ======================================================= import / export
  $("#fileInput").addEventListener("change", async e => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (S.loaded && !D.meta.demo && (D.meta.pending || 0) > 0 &&
        !(await ask("Modifs non exportées", `Tu as ${D.meta.pending} modification(s) faites sur le téléphone et pas encore exportées. Le fichier importé va les remplacer (la base actuelle reste récupérable une fois via « Revenir à la base précédente »).`, "Importer quand même", true))) return;
    try {
      const u8 = new Uint8Array(await file.arrayBuffer());
      await D.importBytes(u8, file.name, false);
      S.bd = { list: "ALL", q: "", flags: new Set(), sort: "nom", limit: 150 };
      try { await navigator.storage?.persist?.(); } catch (_) { /* facultatif */ }
      reload(); go("qg");
      toast(`Base importée : ${n0(S.books.length)} BD.`);
    } catch (err) { ask("Import impossible", String(err.message || err), "OK", false, true); }
  });

  async function loadDemo() {
    if (S.loaded && !D.meta.demo && (D.meta.pending || 0) > 0 &&
        !(await ask("Modifs non exportées", "La démo va remplacer ta base (récupérable une fois via « Revenir à la base précédente »).", "Continuer", true))) return;
    try {
      const r = await fetch("demo.db");
      if (!r.ok) throw new Error("demo.db introuvable");
      await D.importBytes(new Uint8Array(await r.arrayBuffer()), "demo.db", true);
      S.bd = { list: "ALL", q: "", flags: new Set(), sort: "nom", limit: 150 };
      reload(); go("qg");
    } catch (err) { ask("Démo indisponible", String(err.message || err), "OK", false, true); }
  }

  async function doExport() {
    try {
      const { bytes, name } = await D.exportFile();
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
      const a = document.createElement("a");
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 20000);
      reload(); render();
      toast(`Fichier ${name} enregistré (Téléchargements).`);
    } catch (err) { ask("Export impossible", String(err.message || err), "OK", false, true); }
  }
  async function doShare() {
    try {
      const { bytes, name } = await D.exportFile();
      await navigator.share({ files: [new File([bytes], name, { type: "application/octet-stream" })], title: name });
      reload(); render();
    } catch (err) { if (err.name !== "AbortError") ask("Partage impossible", String(err.message || err) + "\nUtilise plutôt « Exporter pour le PC ».", "OK", false, true); else { reload(); render(); } }
  }
  async function doRestorePrev() {
    if (!(await ask("Base précédente", "Revenir à la base qui était sur le téléphone avant le dernier import ? (La base actuelle prend sa place, tu peux donc revenir encore.)", "Revenir"))) return;
    try { await D.restorePrevious(); reload(); render(); toast("Base précédente rétablie."); }
    catch (err) { ask("Impossible", String(err.message || err), "OK", false, true); }
  }
  async function doWipe() {
    const p = D.meta.pending || 0;
    if (!(await ask("Effacer", `Effacer la base de ce téléphone ?${p && !D.meta.demo ? ` ${p} modification(s) non exportée(s) seront perdues.` : ""} Ta base du PC n'est pas touchée.`, "Effacer", true))) return;
    await D.wipe(); reload(); go("qg");
  }
  async function doInstall() {
    if (!S.install) return;
    S.install.prompt();
    await S.install.userChoice.catch(() => null);
    S.install = null; render();
  }
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); S.install = e; if (S.tab === "data") render(); });

  // ======================================================= petits outils
  const dlg = document.createElement("div");
  dlg.className = "sheet"; dlg.hidden = true; dlg.style.zIndex = 80;
  dlg.innerHTML = `<div class="sheet-back"></div><div class="sheet-card" role="alertdialog" aria-modal="true" aria-labelledby="dlgT" style="bottom:auto;top:18vh;border:3px solid #111;border-radius:16px;margin:0 12px;left:0;right:0;max-width:520px;margin-inline:auto">
    <div class="sheet-head"><h2 id="dlgT"></h2></div><div class="sheet-body"><p id="dlgM" style="white-space:pre-line"></p>
    <div class="actions"><button class="btn y" type="button" id="dlgOk"></button><button class="btn w" type="button" id="dlgNo">Annuler</button></div></div></div>`;
  document.body.appendChild(dlg);
  function ask(title, msg, okLabel, danger, alertOnly) {
    return new Promise(resolve => {
      $("#dlgT").textContent = title; $("#dlgM").textContent = msg;
      const ok = $("#dlgOk"), no = $("#dlgNo");
      ok.textContent = okLabel || "OK"; ok.className = "btn " + (danger ? "r" : "y") + (alertOnly ? " wide" : "");
      no.hidden = !!alertOnly;
      dlg.hidden = false; ok.focus();
      const done = v => { dlg.hidden = true; ok.onclick = no.onclick = null; resolve(v); };
      ok.onclick = () => done(true); no.onclick = () => done(false);
    });
  }

  let toastTimer = null;
  function toast(msg, undoable) {
    const t = $("#toast");
    $("#toastMsg").textContent = msg;
    $("#toastUndo").hidden = !(undoable && D.undoBytes);
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, undoable ? 6000 : 3500);
  }
  $("#toastUndo").addEventListener("click", async () => {
    $("#toast").hidden = true;
    if (await D.undo()) { reload(); render(); toast("Modification annulée."); }
  });

  // ======================================================= feu d'artifice (V130)
  function celebrate(before, after) {
    const goals = [...L.crossedGoals(before.lu, after.lu).map(g => ["NOMBRE-LU", g]), ...L.crossedGoals(before.lt, after.lt).map(g => ["LU-TOTAL", g])];
    const hundreds = [...L.crossedHundreds(before.lu, after.lu).map(g => ["NOMBRE-LU", g]), ...L.crossedHundreds(before.lt, after.lt).map(g => ["LU-TOTAL", g])];
    if (goals.length) fireworks("BOOM !", `${n0(goals[0][1])} ${goals[0][0]}`, true);
    else if (hundreds.length) fireworks("POW !", `${n0(hundreds[hundreds.length - 1][1])} ${hundreds[hundreds.length - 1][0]}`, false);
  }
  function fireworks(word, sub, big) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { toast(`${word} ${sub}`); return; }
    const c = $("#fx"), ctx = c.getContext("2d"), dpr = Math.min(2, devicePixelRatio || 1);
    c.hidden = false; c.width = innerWidth * dpr; c.height = innerHeight * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = innerWidth, H = innerHeight, cols = ["#FFD700", "#1E90FF", "#D32F2F", "#32CD32", "#FF69B4", "#FF9800"];
    const parts = [], bursts = big ? 7 : 4, dur = big ? 3200 : 2600, t0 = performance.now();
    for (let k = 0; k < bursts; k++) {
      const x = W * (0.15 + Math.random() * 0.7), y = H * (0.15 + Math.random() * 0.45), delay = k * 260;
      for (let i = 0; i < 46; i++) { const a = Math.random() * Math.PI * 2, s = 1.5 + Math.random() * (big ? 4.5 : 3.5);
        parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, c: cols[(k + i) % cols.length], d: delay }); }
    }
    function star(cx, cy, r1, r2, n) { ctx.beginPath(); for (let i = 0; i < n * 2; i++) { const r = i % 2 ? r2 : r1, a = i * Math.PI / n - Math.PI / 2; ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } ctx.closePath(); }
    (function frame(now) {
      const t = now - t0;
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        const lt = t - p.d; if (lt < 0) continue;
        const f = lt / 16;
        const px = p.x + p.vx * f * 2.2, py = p.y + p.vy * f * 2.2 + 0.02 * f * f;
        ctx.globalAlpha = Math.max(0, 1 - lt / (dur - p.d)); ctx.fillStyle = p.c;
        ctx.fillRect(px - 2.5, py - 2.5, 5, 5);
      }
      ctx.globalAlpha = Math.min(1, t / 200) * Math.max(0, Math.min(1, (dur - t) / 400));
      const cx = W / 2, cy = H * 0.42, sc = big ? 1.25 : 1, r = Math.min(W, 420) * 0.32 * sc;
      ctx.lineWidth = 4; ctx.strokeStyle = "#111"; ctx.fillStyle = "#FFD700";
      star(cx, cy, r, r * 0.68, 14); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#D32F2F"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = `${Math.round(r * 0.42)}px Bangers, Impact, sans-serif`; ctx.fillText(word, cx, cy - r * 0.12);
      ctx.fillStyle = "#111"; ctx.font = `${Math.round(r * 0.16)}px "Comic Neue", sans-serif`; ctx.fillText(sub, cx, cy + r * 0.28);
      if (t < dur) requestAnimationFrame(frame); else { ctx.clearRect(0, 0, W, H); c.hidden = true; }
    })(t0);
  }

  // ======================================================= service worker (hors ligne + mises à jour)
  if ("serviceWorker" in navigator && location.protocol === "https:" || location.hostname === "localhost") {
    navigator.serviceWorker?.register("sw.js").then(reg => {
      const watch = w => w && w.addEventListener("statechange", () => {
        if (w.state === "installed" && navigator.serviceWorker.controller) { S.swWaiting = w; toast("Nouvelle version disponible : onglet Données > Mettre à jour."); if (S.tab === "data") render(); }
      });
      if (reg.waiting && navigator.serviceWorker.controller) { S.swWaiting = reg.waiting; }
      reg.addEventListener("updatefound", () => watch(reg.installing));
    }).catch(() => { /* pas de hors-ligne, l'appli marche quand même */ });
    let reloading = false;
    navigator.serviceWorker?.addEventListener("controllerchange", () => { if (!reloading) { reloading = true; location.reload(); } });
  }

  // ======================================================= démarrage
  (async () => {
    const tab = location.hash.slice(1);
    S.tab = TABS.includes(tab) ? tab : "qg";
    document.querySelectorAll(".tabs button").forEach(b => b.setAttribute("aria-current", b.dataset.tab === S.tab ? "page" : "false"));
    try { await D.init(); reload(); render(); }
    catch (e) {
      view.innerHTML = `<section class="panel boot"><h1>Oups</h1><p>${esc(e.message || e)}</p><button class="btn y" type="button" onclick="location.reload()">Réessayer</button></section>`;
    }
  })();
}
