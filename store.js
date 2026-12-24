// Company: Keyes Belgium
// Phone storage: what was read in the last books.db, and the display choices. Nothing leaves the phone.
"use strict";
window.Store = {
  db: null,
  open() {
    this.db ??= new Promise((ok, ko) => {
      const r = indexedDB.open("bdman-mobile", 1);      // same database as the old app, to rescue its changes
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    });
    return this.db;
  },
  async run(mode, fn) {
    const db = await this.open();
    return new Promise((ok, ko) => {
      const tx = db.transaction("kv", mode), r = fn(tx.objectStore("kv"));
      tx.oncomplete = () => ok(r.result);
      tx.onerror = tx.onabort = () => ko(tx.error);
    });
  },
  get(k) { return this.run("readonly", s => s.get(k)); },
  set(k, v) { return this.run("readwrite", s => s.put(v, k)); },
  del(k) { return this.run("readwrite", s => s.delete(k)); },
};

// books.db (File or Blob) -> data for the screens. The SQLite engine is only loaded for this.
window.readDatabase = async function (file) {
  const wrong = "Ce n'est pas la base de BDMan. Choisis books.db, dans le dossier BDData.";
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder("latin1").decode(bytes.subarray(0, 15)) !== "SQLite format 3") throw new Error(wrong);
  if (!window.initSqlJs) await new Promise((ok, ko) => {
    const s = document.createElement("script");
    s.src = "sql/sql-wasm.js";
    s.onload = ok;
    s.onerror = () => { s.remove(); ko(new Error("Le lecteur de base n'a pas pu être chargé. Réessaie avec Internet.")); };
    document.head.append(s);
  });
  const SQL = await window.initSqlJs({ locateFile: f => `sql/${f}` });
  const db = new SQL.Database(bytes);
  try {
    const q = sql => { const st = db.prepare(sql), out = []; try { while (st.step()) out.push(st.getAsObject()); } finally { st.free(); } return out; };
    let ok = false;
    try { ok = Object.values(q("PRAGMA quick_check")[0])[0] === "ok"; } catch { /* damaged */ }
    if (!ok) throw new Error("Fichier incomplet ou abîmé. Ferme BDMan sur le PC, puis renvoie books.db.");
    return window.Library.build(q);
  } finally { db.close(); }
};
