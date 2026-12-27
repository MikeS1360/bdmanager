// Company: Keyes Belgium
// BDMan on the phone: read only, everything comes from books.db, the database of the PC.
"use strict";
const C = window.Calc, $ = (s, el = document) => el.querySelector(s), view = $("#view"), sheet = $("#sheet");
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const n0 = C.fmtInt, n1 = C.fmt1;
const n2 = v => v.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const many = (n, one, more = one + "s") => `${n0(n)} ${n > 1 ? more : one}`;
const TABS = ["qg", "bd", "find", "pick", "stats"];
const THEMES = {
  steampunk: ["Steampunk", "Pleine vapeur !", "#0B0D10"], neotokyo: ["Neo-Tokyo", "Connexion !", "#090A10"],
  kaboum: ["Kaboum", "Kaboum !", "#0B0A0F"], atomique: ["Atomique", "Mise à feu !", "#0A1414"],
};
const PAGE = 60;
const S = {
  d: null, demo: false, tab: "qg", theme: "auto", old: null,
  bd: { q: "", state: "all", type: "", cat: "", sort: "name", limit: PAGE },
  find: { q: "", limit: PAGE }, pick: { len: 0, cat: "", fin: true, drawn: null, limit: 20 }, stats: { sort: "lt", all: false },
};

// ------------------------------------------------------------------ data
function use(d) {
  S.d = d;
  if (d.theme === "grimoire") d.theme = "kaboum";      // replaced in V230
  const lu = d.books.reduce((s, b) => s + (b.lu || 0), 0), lt = d.books.reduce((s, b) => s + (b.lt || 0), 0);
  const stats = d.stats.map(s => ({ ...s }));
  if (stats.length) {
    const cur = C.deriveCurrentPeriod(stats, lu, lt);
    Object.assign(stats.at(-1), { lu: cur.lu, lu_total: cur.lu_total });
  }
  S.lu = lu; S.lt = lt; S.today = C.todayDn();
  S.rows = C.computePeriodRows(stats, S.today);
  S.sum = S.rows.length ? C.computeSummary(S.rows) : null;
  S.cur = S.rows.at(-1);
  S.done = S.rows.filter(r => !r.is_current);
  // one list: what was read, then the series of the collection that BDMan has not read
  const linked = new Set(), sequel = new Map((d.sequels || []).map(q => [q.b, q]));
  S.items = d.books.map((b, i) => {
    if (b.x != null) linked.add(b.x);
    return { id: "b" + i, b, s: d.series[b.x], q: sequel.get(i), t: b.t, c: b.c || "" };
  });
  d.series.forEach((s, i) => { if (!linked.has(i)) S.items.push({ id: "s" + i, s, t: s.t, c: "" }); });
  for (const p of d.picks || []) { const it = S.items.find(x => x.id === "s" + p.x); if (it && p.c) it.c = p.c; }
  for (const it of S.items) it.key = norm(`${it.t} ${it.c} ${it.b?.note || ""} ${it.s && it.s.t !== it.t ? it.s.t : ""}`);
  const order = new Intl.Collator("fr", { sensitivity: "base", numeric: true });
  S.items.sort((a, b) => order.compare(a.t, b.t));
  S.byId = new Map(S.items.map(i => [i.id, i]));
  S.pick.drawn = null;
}
const isRead = i => !!i.b;
const STATES = {
  all: ["Tout", () => true], read: ["Lues", isRead], todo: ["À lire", i => !i.b && !i.s?.read],
  keep: ["Gardées", i => i.b?.k], now: ["En cours", i => ["ONGO", "FROZEN"].includes(i.b?.s)],
  redo: ["À reprendre", i => i.b && (i.b.s === "REPRISE" || /reprise possible/i.test(i.b.note || ""))],
};
const missing = () => S.items.filter(i => !i.b && i.s && !i.s.read && i.s.miss && !i.s.t1);
const bdtUrl = s => s?.b ? `https://www.bedetheque.com/${s.p && /^serie-[\w.-]+\.html$/i.test(s.p) ? s.p : `serie-${+s.b}-BD-.html`}` : "";

// ------------------------------------------------------------------ pieces
function digits(value, cls = "") {
  const txt = String(Math.max(0, Math.round(value))).padStart(5, " ");
  return `<div class="digits ${cls}" role="img" aria-label="${n0(value)}">${[...txt].map(c =>
    `<i style="--d:${c === " " ? 10 : c}"></i>`).join("")}</div>`;
}
const tube = (part, cls = "") => `<div class="tube ${cls}" style="--p:${Math.max(0, Math.min(1, part || 0)).toFixed(4)}"><i></i></div>`;
const card = (title, body, cls = "") => `<section class="card ${cls}">${title ? `<h2>${title}</h2>` : ""}${body}</section>`;
const seg = (name, list, cur) => `<div class="seg" role="group">${list.map(([k, l]) =>
  `<button type="button" data-${name}="${esc(k)}" aria-pressed="${String(k) === String(cur)}">${esc(l)}</button>`).join("")}</div>`;
const kv = list => `<dl class="kv">${list.filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
const more = (n, step) => n > 0 ? `<button class="btn wide" type="button" data-more>${n > step ? `${step} de plus, sur ${n0(n)}` : `Voir les ${n0(n)} dernières`}</button>` : "";

function gauge(value, average, record) {
  const top = Math.max(4, Math.ceil(Math.max(value, record) + 1)), th = document.documentElement.dataset.theme;
  const at = (r, v) => { const a = (225 - 270 * Math.min(1, v / top)) * Math.PI / 180; return [86 + Math.cos(a) * r, 86 - Math.sin(a) * r].map(x => x.toFixed(1)); };
  const arc = (r, a, b, c) => { const p = at(r, a), q = at(r, b); return `<path class="${c}" d="M${p} A${r} ${r} 0 ${(b - a) / top * 270 > 180 ? 1 : 0} 1 ${q}"/>`; };
  let g = "";
  if (th === "neotokyo") {
    for (let i = 0; i < 45; i++) { const v = (i + .5) / 45 * top; g += `<path class="led ${v <= value ? "on" : v < average ? "low" : v < record ? "mid" : "high"}" d="M${at(60, v)} L${at(73, v)}"/>`; }
  } else {
    g = arc(65, 0, average, "z low") + arc(65, average, record, "z mid") + arc(65, record, top, "z high");
    for (let k = 0; k <= top * 2; k++) g += `<path class="tick" d="M${at(60, k / 2)} L${at(k % 2 ? 55 : 51, k / 2)}"/>`;
  }
  for (let k = 0; k <= top; k++) { const [x, y] = at(th === "neotokyo" ? 47 : 41, k); g += `<text x="${x}" y="${y}" dy=".36em">${k}</text>`; }
  const turn = -135 + 270 * Math.min(1, value / top);
  return `<svg class="gauge" viewBox="0 0 172 172" role="img" aria-label="${n1(value)} par jour, moyenne ${n1(average)}, record ${n1(record)}">${g}
    <text class="unit" x="86" y="121">par jour</text><text class="val" x="86" y="${th === "neotokyo" ? 98 : 141}">${n1(value)}</text>
    ${th === "neotokyo" ? "" : `<g class="needle" style="--a:${turn.toFixed(1)}deg">${th === "kaboum"
      ? `<path class="spring" d="M86 82l5-4-10-4 10-4-10-4 10-4-10-4 5-3"/><rect class="cuff" x="80" y="46" width="12" height="7" rx="1.5"/><path class="glove" d="M77 47V34a9 9 0 0 1 18 0v2a4 4 0 0 1 4 4v3a4 4 0 0 1-4 4z"/><circle class="hub" cx="86" cy="86" r="7"/>`
      : `<path class="hand" d="M86 100V28"/><circle class="hub" cx="86" cy="86" r="8"/>`}</g>`}</svg>`;
}

function row(i) {
  const b = i.b, s = i.s, tags = [];
  if (!b) tags.push(s.read ? ["lue", "done"] : ["à lire", "todo"]);
  else if (b.s !== "DONE") tags.push([b.s.toLowerCase(), b.s.toLowerCase()]);
  if (i.q) tags.push([i.q.t, "new"]);
  else if (!b && s.miss) tags.push([/^\d/.test(s.miss) ? `manque ${s.miss}` : `manque ${s.miss}`, "miss"]);
  const num = b ? `${n0(b.lu)}<small>${s?.off && s.off !== b.lu ? `sur ${s.off}` : b.lu > 1 ? "lus" : "lu"}</small>`
    : s.own != null ? `${n0(s.own)}<small>${s.off && s.off !== s.own ? `sur ${s.off}` : s.own > 1 ? "tomes" : "tome"}</small>` : "";
  const sub = [i.c, b ? b.f.toLowerCase() : s.st?.toLowerCase(), !b && s.n ? `${n2(s.n)} / 5` : ""].filter(Boolean).join(", ");
  return `<li><button type="button" data-item="${i.id}" class="${b?.k ? "keep" : ""}"><span class="t">${esc(i.t)}</span>
    <span class="m">${esc(sub)}${tags.map(([l, c]) => ` <em class="tag ${c}">${esc(l)}</em>`).join("")}</span><span class="n">${num}</span></button></li>`;
}
const list = arr => `<ul class="list">${arr.map(row).join("")}</ul>`;

// ------------------------------------------------------------------ QG
function pageQG() {
  const lane = (name, v, key, cls) => {
    const l = C.lane(name, v, C.pacePerDay(S.rows, key), S.today);
    return `<div class="counter ${cls}"><h2>${name}</h2>${digits(v)}${tube(l.progress)}
      <p><b>Encore ${n0(l.remaining)} avant ${n0(l.goal)}</b>${l.eta != null ? `<br><small>vers le ${C.frDate(l.eta)} à ce rythme</small>` : ""}</p></div>`;
  };
  let h = `<section class="card main">${lane("Lu total", S.lt, "lu_total", "big")}${lane("Nombre lu", S.lu, "lu", "small")}</section>`;
  const c = S.cur;
  if (c) {
    const best = S.done.reduce((a, r) => !a || r.lu_total > a.lu_total ? r : a, null);
    const proj = c.length && c.days_elapsed ? Math.round(c.moy_jour * c.length) : null;
    h += card(`Période ${esc(c.period)}`, `<div class="period"><div><strong class="huge">${n0(c.lu_total)}</strong>
      <p>${c.lu_total > 1 ? "lus" : "lu"}, dont ${many(c.lu, "nouveau", "nouveaux")}</p>
      <p><small>Jour ${c.days_elapsed || 0} sur ${c.length || "?"}, ${n0(c.moy_mois)} par mois</small></p></div>
      ${gauge(c.moy_jour, S.sum.avg_moy_jour, Math.max(0, ...S.done.map(r => r.moy_jour)))}</div>
      ${kv([proj != null && ["Projection", n0(proj)], S.done.length && ["Moyenne", n0(S.sum.avg_lu_total)], best && [`Record ${esc(best.period.replace(/20(\d\d)/g, "$1"))}`, n0(best.lu_total)]])}
      ${c.status === "overdue" ? `<p class="note">Période terminée : la nouvelle année se crée sur le PC.</p>` : ""}`);
    h += card("Années de lecture", years());
  }
  const now = S.items.filter(STATES.now[1]).sort((a, b) => a.b.s < b.b.s ? 1 : a.b.s > b.b.s ? -1 : 0);
  if (now.length) h += card("En cours et en pause", list(now));
  return h;
}
function years() {
  const max = Math.max(1, ...S.rows.map(r => r.lu_total)), best = Math.max(0, ...S.done.map(r => r.lu_total));
  const sel = S.cur;
  return `<div class="years">${S.rows.map(r => `<button type="button" data-year="${esc(r.period)}" aria-pressed="${r === sel}"
      class="${r.is_current ? "cur" : r.lu_total === best ? "best" : ""}" aria-label="${esc(r.period)} : ${n0(r.lu_total)} lus">
      <span class="v" style="--p:${(r.lu_total / max).toFixed(3)}"><i></i><b>${n0(r.lu_total)}</b></span><span>${esc(r.period.replace(/20(\d\d)/g, "$1"))}</span></button>`).join("")}</div>
    ${yearLine(sel)}`;
}
const yearLine = r => `<div class="yearline"><b>${esc(r.period)}</b> ${n0(r.lu_total)} lus, dont ${n0(r.lu)} nouveaux (${n1(r.pct)} %). ${n1(r.moy_jour)} par jour, ${n0(r.moy_mois)} par mois.</div>`;

// ------------------------------------------------------------------ Mes BD
function pageBD() {
  const f = S.bd, cats = [...new Set(S.items.map(i => i.c).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  const opt = (v, l, cur) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(l)}</option>`;
  return `<div class="bar"><input id="q" type="search" placeholder="Je l'ai déjà ? Titre, catégorie, note…" value="${esc(f.q)}" autocomplete="off" enterkeyhint="search" aria-label="Chercher"></div>
    ${seg("state", Object.entries(STATES).map(([k, v]) => [k, v[0]]), f.state)}
    <div class="selects"><select id="cat" aria-label="Catégorie">${opt("", "Catégories", f.cat)}${cats.map(c => opt(c, c, f.cat)).join("")}</select>
    <select id="type" aria-label="Format">${opt("", "Formats", f.type)}${["ONE-SHOT", "DYPTIQUE", "SÉRIE", "ABANDONNÉ"].map(t => opt(t, t, f.type)).join("")}</select>
    <select id="sort" aria-label="Tri">${opt("name", "A à Z", f.sort)}${opt("lu", "Nb de tomes", f.sort)}${opt("note", "Mieux notées", f.sort)}</select></div><div id="out"></div>`;
}
function outBD() {
  const f = S.bd, words = norm(f.q).split(" ").filter(Boolean);
  let arr = S.items.filter(i => STATES[f.state][1](i) && (!f.cat || i.c === f.cat) && (!f.type || i.b?.f === f.type) && words.every(w => i.key.includes(w)));
  if (f.sort === "lu") arr = arr.toSorted((a, b) => (b.b?.lu ?? b.s?.own ?? 0) - (a.b?.lu ?? a.s?.own ?? 0));
  if (f.sort === "note") arr = arr.toSorted((a, b) => (b.s?.n || 0) - (a.s?.n || 0));
  if (words.length && f.sort === "name") { const w = words.join(" "); arr = arr.toSorted((a, b) => norm(b.t).startsWith(w) - norm(a.t).startsWith(w)); }
  const lt = arr.reduce((s, i) => s + (i.b?.lt || 0), 0);
  $("#out").innerHTML = arr.length ? `<p class="count">${many(arr.length, "titre")}${lt ? `, ${n0(lt)} lus au total` : ""}</p><section class="card flush">${list(arr.slice(0, f.limit))}</section>${more(arr.length - f.limit, PAGE)}`
    : card("", `<p class="empty">${f.q ? `Rien pour « ${esc(f.q)} » : ni lue, ni dans ta collection.` : "Aucune BD avec ces filtres."}</p>`);
}

// ------------------------------------------------------------------ À trouver
const sequels = () => (S.d.sequels || []).map(q => ({ ...q, item: S.items.find(i => i.q === q || i.id === "b" + q.b) })).filter(q => q.item);
function pageFind() {
  const qs = sequels(), n = qs.reduce((s, q) => s + q.n, 0), y = new Date().getFullYear();
  let h = `<div class="title"><h1>${n ? `${many(n, "tome")} à trouver` : "Tu es à jour"}</h1>${n || missing().length ? `<button class="btn go" type="button" data-share>Partager</button>` : ""}</div>
    <p class="lead">${qs.length ? "Séries gardées dont un tome est sorti après ta dernière lecture." : "Aucune suite sortie pour les séries que tu gardes."}</p>`;
  if (qs.length) h += `<div class="tickets">${qs.map((q, i) => `<button type="button" class="ticket t${i % 6}" data-item="${q.item.id}"><b>${esc(q.item.t)}</b>
      <span><strong>${esc(q.t)}</strong><small>${q.y ? esc(q.y) + (q.y > y ? ", annoncé" : "") : ""}</small></span></button>`).join("")}</div>`;
  if (missing().length) h += `<h1>Séries incomplètes</h1><p class="lead">Dans ta collection, pas encore lues, avec des tomes manquants.</p>
    <div class="bar"><input id="q2" type="search" placeholder="Chercher une série" value="${esc(S.find.q)}" autocomplete="off" aria-label="Chercher une série incomplète"></div><div id="out"></div>`;
  return h;
}
function outFind() {
  if (!$("#out")) return;
  const w = norm(S.find.q).split(" ").filter(Boolean), arr = missing().filter(i => w.every(x => i.key.includes(x)));
  $("#out").innerHTML = arr.length ? `<section class="card flush"><ul class="list">${arr.slice(0, S.find.limit).map(i => `<li><button type="button" data-item="${i.id}"><span class="t">${esc(i.t)}</span>
    <span class="m">${esc([i.s.st, i.s.y].filter(Boolean).join(", "))}</span><span class="n miss">${esc(i.s.miss)}<small>${i.s.own ?? 0} sur ${i.s.off}</small></span></button></li>`).join("")}</ul></section>${more(arr.length - S.find.limit, PAGE)}`
    : card("", `<p class="empty">Aucune série incomplète à ce nom.</p>`);
}
async function share() {
  const a = sequels().map(q => `${q.item.t} : ${q.t}`), b = missing().map(i => `${i.t} : ${i.s.miss}`);
  const text = [a.length && `Suites à trouver\n${a.join("\n")}`, b.length && `Séries incomplètes\n${b.join("\n")}`].filter(Boolean).join("\n\n");
  try {
    if (navigator.share) await navigator.share({ title: "BD à trouver", text });
    else { await navigator.clipboard.writeText(text); toast("Liste copiée."); }
  } catch (e) { if (e.name !== "AbortError") toast("Le partage n'a pas marché."); }
}

// ------------------------------------------------------------------ Quoi lire
const LENGTHS = [["Toutes", 1, 9999], ["1 à 3", 1, 3], ["4 à 8", 4, 8], ["9 et +", 9, 9999]];
function pool() {
  const [, lo, hi] = LENGTHS[S.pick.len];
  return (S.d.picks || []).filter(p => { const s = S.d.series[p.x]; return s && (!S.pick.fin || p.fin) && s.off >= lo && s.off <= hi && (!S.pick.cat || p.c === S.pick.cat); });
}
function draw(from, n = 3) {
  const left = [...from], out = [];
  while (left.length && out.length < n) {            // same odds as the PC: the top of the list comes out more often
    let r = Math.random() * left.reduce((s, _, i) => s + Math.exp(-i / 60), 0), i = 0;
    while (i < left.length - 1 && (r -= Math.exp(-i / 60)) > 0) i++;
    out.push(...left.splice(i, 1));
  }
  return out;
}
const reel = p => { const s = S.d.series[p.x]; return `<button type="button" class="reel" data-item="s${p.x}"><small>${esc(p.c || s.g || "Genre inconnu")}</small><b>${esc(s.t)}</b>
  <span>${many(s.off, "tome")}${s.y ? `, ${esc(s.y)}` : ""}</span><span class="star">${n2(s.n)} / 5 <small>${many(s.v, "vote")}</small></span></button>`; };
function pagePick() {
  const f = S.pick, all = pool(), cats = [...new Set((S.d.picks || []).map(p => p.c).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  if (!f.drawn || f.drawn.some(p => !all.includes(p))) f.drawn = all.slice(0, 3);
  return `<section class="card main machine"><div class="bulbs">${"<i></i>".repeat(9)}</div><h1>La machine à BD</h1>
    ${seg("len", LENGTHS.map((l, i) => [i, l[0]]), f.len)}
    <div class="selects"><select id="pcat" aria-label="Genre"><option value="">Tous les genres</option>${cats.map(c => `<option${c === f.cat ? " selected" : ""}>${esc(c)}</option>`).join("")}</select>
    <label class="check"><input id="fin" type="checkbox"${f.fin ? " checked" : ""}> Séries terminées</label></div>
    <div class="reels" id="reels">${f.drawn.map(reel).join("") || `<p class="empty">Aucune série complète et notée avec ces filtres.</p>`}</div>
    <button class="btn go lever" type="button" data-spin${all.length ? "" : " disabled"}>${THEMES[document.documentElement.dataset.theme][1]}</button>
    <p class="count">${many(all.length, "série complète", "séries complètes")}, pas encore ${all.length > 1 ? "lues" : "lue"}</p></section>
    ${all.length ? card("Le classement", `<ol class="rank">${all.slice(0, f.limit).map(p => { const s = S.d.series[p.x]; return `<li><button type="button" data-item="s${p.x}"><span class="t">${esc(s.t)}</span>
      <span class="m">${esc([p.c, many(s.off, "tome")].filter(Boolean).join(", "))}</span><span class="n">${n2(s.n)}<small>${many(s.v, "vote")}</small></span></button></li>`; }).join("")}</ol>${more(all.length - f.limit, 40)}`) : ""}`;
}
let spinning = null;
function spin() {
  if (spinning) return;
  const all = pool(), end = draw(all), box = $("#reels");
  const stop = () => { clearInterval(spinning); spinning = null; S.pick.drawn = end; if (box.isConnected) { box.classList.remove("spin"); box.innerHTML = end.map(reel).join(""); } };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return stop();
  let n = 0;
  box.classList.add("spin");
  spinning = setInterval(() => {
    n++;
    if (n > 24 || !box.isConnected) return stop();
    box.innerHTML = end.map((p, i) => reel(n > 9 + i * 7 ? p : all[Math.random() * all.length | 0])).join("");
  }, 75);
}

// ------------------------------------------------------------------ Stats
function pageStats() {
  const cats = new Map(), f = S.stats;
  for (const b of S.d.books) {
    const c = cats.get(b.c || "Sans catégorie") || { name: b.c || "Sans catégorie", n: 0, lu: 0, lt: 0, k: 0 };
    c.n++; c.lu += b.lu || 0; c.lt += b.lt || 0; c.k += b.k ? 1 : 0;
    cats.set(c.name, c);
  }
  const val = c => f.sort === "k" ? c.k / c.n : c[f.sort];
  const all = [...cats.values()].filter(c => f.sort !== "k" || c.n >= 20).sort((a, b) => val(b) - val(a)), max = val(all[0] || { n: 1, k: 1, lt: 1, lu: 1 }) || 1;
  let h = card("Catégories", `${seg("csort", [["lt", "Lu total"], ["lu", "Nouveaux"], ["k", "% gardé"]], f.sort)}
    <ul class="cats">${(f.all ? all : all.slice(0, 12)).map(c => `<li><button type="button" data-cat="${esc(c.name)}"><span>${esc(c.name)}</span>
      <b>${f.sort === "k" ? `${n0(c.k / c.n * 100)} %` : n0(val(c))}</b>${tube(val(c) / max, "thin")}<small>${f.sort === "k" ? `${n0(c.k)} sur ${n0(c.n)} titres` : `${n1(val(c) / (f.sort === "lt" ? S.lt : S.lu) * 100)} %, ${many(c.n, "titre")}`}</small></button></li>`).join("")}</ul>
    ${f.sort === "k" ? `<p><small>Catégories d'au moins 20 titres.</small></p>` : ""}
    ${!f.all && all.length > 12 ? `<button class="btn wide" type="button" data-allcats>Voir les ${all.length} catégories</button>` : ""}`);
  h += card("Année par année", `<div class="scroll"><table><thead><tr><th>Période</th><th>Lu</th><th>Total</th><th>% new</th><th>/mois</th><th>/jour</th></tr></thead><tbody>
    ${S.rows.toReversed().map(r => `<tr class="${r.is_current ? "cur" : ""}"><td>${esc(r.period)}</td><td>${n0(r.lu)}</td><td>${n0(r.lu_total)}</td><td>${n0(r.pct)}</td><td>${n0(r.moy_mois)}</td><td>${n1(r.moy_jour)}</td></tr>`).join("")}
    </tbody>${S.sum ? `<tfoot><tr><td>Moyenne</td><td>${n0(S.sum.avg_lu)}</td><td>${n0(S.sum.avg_lu_total)}</td><td>${n0(S.sum.avg_pct)}</td><td>${n0(S.sum.avg_moy_mois)}</td><td>${n1(S.sum.avg_moy_jour)}</td></tr></tfoot>` : ""}</table></div>
    <p><small>Moyenne des périodes terminées.</small></p>`);
  if (S.d.adv?.length) h += card("La pile à lire", pile());
  const kinds = [["SÉRIE", "Séries"], ["ONE-SHOT", "One-shots"], ["DYPTIQUE", "Diptyques"]].map(([t, l]) => { const b = S.d.books.filter(x => x.f === t); return [l, b.filter(x => x.k).length, b.length]; });
  const k = kinds.reduce((s, x) => s + x[1], 0), t = kinds.reduce((s, x) => s + x[2], 0);
  h += card("Ce que tu gardes", `<p><strong class="huge">${n0(t ? k / t * 100 : 0)} %</strong> ${n0(k)} titres sur ${n0(t)}</p>
    <ul class="cats">${kinds.filter(x => x[2]).map(([l, a, b]) => `<li><div><span>${l}</span><b>${n0(a / b * 100)} %</b>${tube(a / b, "thin alt")}<small>${n0(a)} sur ${n0(b)}</small></div></li>`).join("")}</ul>`);
  return h;
}
function pile() {
  const a = S.d.adv, W = 340, H = 150, pad = 8, hi = Math.max(...a.map(e => e[2])) * 1.05, lo = Math.min(...a.map(e => e[2])) * .95;
  const x = i => pad + i / Math.max(1, a.length - 1) * (W - 2 * pad), y = v => H - 22 - (v - lo) / Math.max(1, hi - lo) * (H - 40);
  const line = a.map((e, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(e[2]).toFixed(1)}`).join(""), top = a.reduce((m, e, i) => e[2] > a[m][2] ? i : m, 0);
  const marks = a.map((e, i) => [e, i]).filter(([e, i]) => e[0].endsWith("-01") && i > 3 && i < a.length - 3), last = a.at(-1), p = S.d.pile;
  const sc = p?.scenarios?.filter(s => s.years != null).slice(0, 3) || [];
  return `<div class="period"><div><strong class="huge">${n0(last[2])}</strong><p>BD à lire</p></div><div><strong class="huge alt">${n0(last[1])}</strong><p>lues et gardées</p></div></div>
    <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Pile à lire de ${esc(a[0][0])} à ${esc(last[0])} : de ${n0(a[0][2])} à ${n0(last[2])}, maximum ${n0(a[top][2])}">
    ${marks.map(([e, i]) => `<path class="grid" d="M${x(i).toFixed(1)} 14V${H - 20}"/><text x="${x(i).toFixed(1)}" y="${H - 6}">${esc(e[0].slice(0, 4))}</text>`).join("")}
    <path class="area" d="${line}L${x(a.length - 1)} ${H - 20}L${x(0)} ${H - 20}Z"/><path class="line" d="${line}"/>
    <circle cx="${x(top)}" cy="${y(a[top][2])}" r="3.5"/><text class="peak" x="${Math.min(W - 30, Math.max(30, x(top)))}" y="${y(a[top][2]) - 8}">${n0(a[top][2])}</text><circle cx="${x(a.length - 1)}" cy="${y(last[2])}" r="4"/></svg>
    ${sc.length ? `<h3>Pile vide dans…</h3><ul class="cats">${sc.map(s => `<li><div><span>${esc(s.label)}</span><b>${n1(s.years)} ans</b></div></li>`).join("")}</ul>` : ""}
    ${p?.read ? `<p><small>Tu lis environ ${n0(p.read)} nouveautés par an${p.in ? `, il en entre ${n0(p.in)}` : ""}.</small></p>` : ""}`;
}

// ------------------------------------------------------------------ sheets
function openSheet(title, html) {
  $("#sheetTitle").textContent = title;
  $("#sheetBody").innerHTML = html;
  $(".box", sheet).scrollTop = 0;
  if (sheet.hidden) { sheet.hidden = false; document.body.classList.add("locked"); history.pushState({ sheet: 1 }, ""); S.focus = document.activeElement; $(".x", sheet).focus({ preventScroll: true }); }
}
function hideSheet() { if (!sheet.hidden) { sheet.hidden = true; document.body.classList.remove("locked"); S.focus?.isConnected && S.focus.focus({ preventScroll: true }); } }
const closeSheet = () => { if (!sheet.hidden) history.back(); };          // the phone's Back button does the same
window.addEventListener("popstate", () => { hideSheet(); const t = location.hash.slice(1); if (TABS.includes(t) && t !== S.tab) go(t); });
document.addEventListener("keydown", e => {
  if (sheet.hidden) return;
  if (e.key === "Escape") closeSheet();
  if (e.key === "Tab") {
    const f = [...sheet.querySelectorAll("button:not([data-close].back), a[href], input")].filter(x => x.offsetParent), end = e.shiftKey ? f[0] : f.at(-1);
    if (document.activeElement === end) { e.preventDefault(); (e.shiftKey ? f.at(-1) : f[0]).focus(); }
  }
});

function openItem(i) {
  const { b, s, q } = i, url = bdtUrl(s);
  const big = [b && ["Lus", n0(b.lu)], b && b.lt !== b.lu && ["Lu total", n0(b.lt)], s?.own != null && ["Sur disque", n0(s.own)], s?.off && ["Parus", n0(s.off)]].filter(Boolean);
  const badge = b ? [b.k && ["Gardée", "done"], [b.s, b.s.toLowerCase()], b.x2 && ["Lue 2 fois", "todo"]].filter(Boolean) : [s.read ? ["Lue", "done"] : ["À lire", "todo"], s.t1 && ["T1 seulement", "miss"]].filter(Boolean);
  const facts = [i.c && ["Catégorie", esc(i.c)], b && ["Format", esc(b.f)], s?.g && ["Genre Bedetheque", esc(s.g)], s?.st && ["Parution", esc(s.st) + (s.y ? `, dernier tome en ${esc(s.y)}` : "")],
    s?.n && ["Note des lecteurs", `${n2(s.n)} / 5 (${many(s.v, "vote")})`], b?.note && ["Ta note", esc(b.note)]].filter(Boolean);
  openSheet(i.t, `<p class="badges">${badge.map(([l, c]) => `<em class="tag ${esc(c)}">${esc(l)}</em>`).join(" ")}</p>
    ${q ? `<p class="note new">À trouver : <b>${esc(q.t)}</b></p>` : s?.miss && !b ? `<p class="note">Il manque : <b>${esc(s.miss)}</b></p>` : ""}
    <div class="tiles">${big.map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join("")}</div>
    <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
    ${url ? `<a class="btn go wide" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Page Bedetheque</a>` : ""}`);
}

const day = (d, year) => d.toLocaleDateString("fr-FR", { day: "numeric", month: year ? "long" : "short", ...(year && { year: "numeric" }) });
// "21/12/2026 09:57:12" (BDMan) or ISO -> Date, null when unknown
function parseWhen(t) {
  const m = /^(\d\d)\/(\d\d)\/(\d{4})/.exec(t || ""), d = m ? new Date(+m[3], m[2] - 1, +m[1]) : t ? new Date(t) : null;
  return d && !isNaN(d) ? d : null;
}
const baseDay = () => parseWhen(S.d?.updated) || parseWhen(S.d?.made);
const GUIDE = `<ol class="steps"><li>Sur le PC, ferme BDMan, pour que le fichier soit complet.</li>
  <li>Envoie <b>BDData/books.db</b> sur le téléphone : Google Drive, câble ou mail.</li>
  <li>Ici, touche <b>Ouvrir books.db</b> et choisis-le.</li></ol>`;
function openSettings() {
  const cur = S.theme, auto = THEMES[S.d?.theme] ? S.d.theme : "steampunk";
  openSheet("Données et thème", `${S.d ? `<p>${S.demo ? "Données de démonstration, rien n'est réel." : [baseDay() && `Dernière BD modifiée le <b>${esc(day(baseDay(), true))}</b>.`, parseWhen(S.d.bdt) && `Bedetheque mis à jour le <b>${esc(day(parseWhen(S.d.bdt), true))}</b>.`, parseWhen(S.opened) && `Base ouverte ici le <b>${esc(day(parseWhen(S.opened), true))}</b>.`].filter(Boolean).join("<br>")}</p>` : ""}
    <button class="btn go wide" type="button" data-open>Ouvrir books.db</button>
    <h3>Thème</h3><div class="themes">${[["auto", `Comme le PC (${THEMES[auto][0]})`, auto], ...Object.entries(THEMES).map(([k, v]) => [k, v[0], k])].map(([k, l, t]) =>
      `<button type="button" data-theme-pick="${k}" aria-pressed="${k === cur}" style="background-image:url(themes/${t}/bg.jpg)"><span>${esc(l)}</span></button>`).join("")}</div>
    ${S.old ? `<h3>Ancienne version</h3>${rescue()}` : ""}
    <h3>Comment mettre à jour</h3>${GUIDE}
    ${S.install ? `<button class="btn wide" type="button" data-install>Installer l'appli</button>` : ""}
    <p><small>Consultation seule : les ajouts et corrections se font dans BDMan, sur le PC. Tes données restent sur ce téléphone.</small></p>
    ${S.d ? `<button class="btn wide" type="button" data-wipe>Effacer les données du téléphone</button>` : ""}`);
}
const rescue = () => `<div class="note"><p>L'ancienne appli contenait ${many(S.old.pending, "modification")} jamais envoyée${S.old.pending > 1 ? "s" : ""} au PC. Recopie-les dans BDMan si besoin.</p>
  <ul class="old">${S.old.changes.map(c => `<li><b>${esc(c.nom)}</b> ${esc(c.action)}${c.detail ? `, ${esc(c.detail)}` : ""}</li>`).join("")}</ul>
  <button class="btn" type="button" data-old-save>Enregistrer cette ancienne base</button> <button class="btn" type="button" data-old-drop>C'est fait, oublier</button></div>`;

// ------------------------------------------------------------------ moving around
const PAGES = { qg: [pageQG], bd: [pageBD, outBD], find: [pageFind, outFind], pick: [pagePick], stats: [pageStats] };
function render() {
  $(".tabs").hidden = !S.d;
  const fresh = $("#fresh");
  if (!S.d) {
    fresh.textContent = "Réglages";
    view.innerHTML = `<section class="card main welcome"><span class="logo" aria-hidden="true"></span><h1>BDMan dans ta poche</h1><p>Tes stats, tes BD et les tomes à trouver, à consulter partout, même sans Internet.</p>
      <button class="btn go wide" type="button" data-open>Ouvrir books.db</button><button class="btn wide" type="button" data-demo>Essayer avec une démo</button></section>
      ${S.old ? card("Ancienne version", rescue()) : ""}${card("Où est ce fichier ?", GUIDE)}`;
    return;
  }
  fresh.textContent = S.demo ? "Démo" : baseDay() ? day(baseDay()) : "Données";
  fresh.classList.toggle("stale", !S.demo && parseWhen(S.opened) && Date.now() - parseWhen(S.opened) > 30 * 864e5);
  const badge = $("#badge"), n = (S.d.sequels || []).length;
  badge.hidden = !n; badge.textContent = n;
  document.querySelectorAll(".tabs button").forEach(b => b.setAttribute("aria-current", b.dataset.tab === S.tab ? "page" : "false"));
  const [page, out] = PAGES[S.tab];
  view.innerHTML = page();
  out?.();
}
function go(tab) {
  S.tab = TABS.includes(tab) ? tab : "qg";
  history.replaceState(null, "", "#" + S.tab);
  render();
  scrollTo(0, 0);
}
function setTheme() {
  const t = THEMES[S.theme] ? S.theme : THEMES[S.d?.theme] ? S.d.theme : "steampunk";
  document.documentElement.dataset.theme = t;
  $("meta[name=theme-color]").content = THEMES[t][2];
}
let timer;
function toast(text) { const t = $("#toast"); t.textContent = text; t.hidden = false; clearTimeout(timer); timer = setTimeout(() => { t.hidden = true; }, 4500); }

async function receive(d, demo = false) {
  use(d);                                             // throws before anything is stored if the content is unusable
  Object.assign(S, { demo, opened: new Date().toISOString() });
  setTheme();
  try { await Store.set("file", { text: JSON.stringify(d), demo, opened: S.opened }); }
  catch { toast("Pas de place sur le téléphone : la base sera à rouvrir la prochaine fois."); return false; }
  return true;
}
async function openFile(f) {
  if (!f) return;
  const { d: before, demo, opened } = S;
  toast("Lecture de la base…");
  try {
    const stored = await receive(await readDatabase(f));
    closeSheet();
    render();
    scrollTo(0, 0);
    if (stored) toast(`${many(S.d.books.length, "BD", "BD")}${S.d.series.length ? ` et ${many(S.d.series.length, "série")} de la collection` : ""} : c'est chargé.`);
  } catch (e) {
    if (before) { use(before); Object.assign(S, { demo, opened }); }
    toast(e.message || "Fichier illisible.");
  }
}
$("#file").addEventListener("change", e => { openFile(e.target.files[0]); e.target.value = ""; });
$("#fresh").addEventListener("click", openSettings);
$(".tabs").addEventListener("click", e => { const b = e.target.closest("[data-tab]"); if (b) go(b.dataset.tab); });

document.addEventListener("click", async e => {
  if (e.target.closest("[data-close]")) return closeSheet();
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset, has = k => k in d;
  if (has("item")) openItem(S.byId.get(d.item) || S.items.find(i => i.s === S.d.series[+d.item.slice(1)]));
  else if (has("year")) { press(b); $(".yearline").outerHTML = yearLine(S.rows.find(r => r.period === d.year)); }
  else if (has("state")) { S.bd.state = d.state; S.bd.limit = PAGE; press(b); outBD(); }
  else if (has("more")) { ({ bd: () => { S.bd.limit += PAGE; outBD(); }, find: () => { S.find.limit += PAGE; outFind(); }, pick: () => { S.pick.limit += 40; render(); } })[S.tab](); }
  else if (has("share")) share();
  else if (has("len")) { S.pick.len = +d.len; S.pick.limit = 20; render(); }
  else if (has("spin")) spin();
  else if (has("csort")) { S.stats.sort = d.csort; render(); }
  else if (has("allcats")) { S.stats.all = true; render(); }
  else if (has("cat")) { Object.assign(S.bd, { q: "", state: "read", type: "", cat: d.cat === "Sans catégorie" ? "" : d.cat, limit: PAGE }); go("bd"); }
  else if (has("open")) $("#file").click();
  else if (has("demo")) { try { await receive(await (await fetch("demo.json")).json(), true); render(); } catch { toast("La démo n'a pas pu être chargée."); } }
  else if (has("themePick")) { S.theme = d.themePick; setTheme(); render(); b.parentElement.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b)); Store.set("theme", S.theme).catch(() => {}); }
  else if (has("install")) { S.install.prompt(); S.install = null; b.hidden = true; }
  else if (has("wipe")) { if (!has("sure")) { d.sure = 1; b.textContent = "Touche encore pour effacer"; return; } await Store.del("file"); S.d = null; closeSheet(); render(); }
  else if (has("oldSave")) saveOld();
  else if (has("oldDrop")) { if (!has("sure")) { d.sure = 1; b.textContent = "Touche encore pour oublier"; return; } await dropOld(); closeSheet(); render(); }
});
const press = b => b.parentElement.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b));
view.addEventListener("input", e => {
  if (e.target.id === "q") { S.bd.q = e.target.value; S.bd.limit = PAGE; outBD(); }
  if (e.target.id === "q2") { S.find.q = e.target.value; S.find.limit = PAGE; outFind(); }
});
view.addEventListener("change", e => {
  const { id, value } = e.target;
  if (["cat", "type", "sort"].includes(id)) { S.bd[id] = value; S.bd.limit = PAGE; outBD(); }
  if (id === "pcat") { S.pick.cat = value; S.pick.limit = 20; render(); }
  if (id === "fin") { S.pick.fin = e.target.checked; S.pick.limit = 20; render(); }
});

// ------------------------------------------------------------------ changes left in the old, editable app
async function checkOld() {
  const db = await Store.get("db"), meta = await Store.get("meta");
  if (!db) return;
  if (meta?.pending > 0 && !meta.demo) S.old = { pending: meta.pending, changes: (meta.changes || []).slice(0, meta.pending) };
  else await dropOld();
}
async function dropOld() { S.old = null; for (const k of ["db", "meta", "db_prev", "meta_prev"]) await Store.del(k); }
async function saveOld() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([await Store.get("db")], { type: "application/x-sqlite3" }));
  a.download = "ancien_telephone_books.db";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// ------------------------------------------------------------------ start
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); S.install = e; });
(async () => {
  S.tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "qg";
  try {
    await checkOld();
    S.theme = await Store.get("theme") || "auto";
    if (S.theme === "grimoire") S.theme = "kaboum";
    const f = await Store.get("file");
    if (f) { use(JSON.parse(f.text)); Object.assign(S, { demo: f.demo, opened: f.opened }); }
  } catch (e) { toast(e.message || "Données du téléphone illisibles, rouvre books.db."); }
  setTheme();
  render();
  if (new URLSearchParams(location.search).has("recu")) {        // file sent from Drive, Gmail... with "Share"
    history.replaceState(null, "", "./#qg");
    const c = await caches.open("inbox"), r = await c.match("file");
    if (r) { await c.delete("file"); openFile(await r.blob()); }
  }
  navigator.storage?.persist?.();
  if ("serviceWorker" in navigator) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (had && sheet.hidden) location.reload(); });
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
})();
