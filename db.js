/* BDManager Mobile — accès aux données.
   La base est le MÊME fichier SQLite que l'appli PC (books.db), ouvert avec sql.js (SQLite en WebAssembly).
   Sa copie de travail est gardée dans IndexedDB, sur le téléphone. Écritures calquées sur core/data_manager.py :
   chaque changement de BD incrémente settings.data_revision et met à jour settings.last_update. */
(function (root) {
  "use strict";
  const SQLJS_CDN = "https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.11.0/";
  const L = root.BDLogic;

  // ---------- IndexedDB (clé -> valeur) ----------
  const Store = {
    _db: null,
    open() {
      if (this._db) return Promise.resolve(this._db);
      return new Promise((resolve, reject) => {
        let req;
        try { req = indexedDB.open("bdman-mobile", 1); } catch (e) { reject(e); return; }
        req.onupgradeneeded = () => req.result.createObjectStore("kv");
        req.onsuccess = () => { this._db = req.result; resolve(this._db); };
        req.onerror = () => reject(req.error);
      });
    },
    async get(key) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const r = db.transaction("kv").objectStore("kv").get(key);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
    },
    async set(key, value) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction("kv", "readwrite");
        tx.objectStore("kv").put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
    async del(key) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction("kv", "readwrite");
        tx.objectStore("kv").delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
  };

  function stampNow(d) {
    d = d || new Date();
    const p = n => String(n).padStart(2, "0");
    return {
      fr: `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`,
      file: `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`,
    };
  }

  const Data = {
    SQL: null, db: null, meta: null, persistent: true, undoBytes: null, undoMeta: null,

    async init() {
      if (typeof initSqlJs !== "function") throw new Error("Le moteur SQLite (sql.js) n'a pas pu être chargé. Ouvre l'appli une première fois avec Internet.");
      this.SQL = await initSqlJs({ locateFile: f => SQLJS_CDN + f });
      let bytes = null;
      try {
        bytes = await Store.get("db");
        this.meta = (await Store.get("meta")) || null;
      } catch (e) { this.persistent = false; }
      if (bytes) {
        try { this.db = new this.SQL.Database(new Uint8Array(bytes)); }
        catch (e) { this.db = null; }
      }
      if (!this.meta) this.meta = { changes: [], pending: 0 };
      return !!this.db;
    },

    validate(db) {
      const has = name => db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name=?", [name]).length > 0;
      const chk = db.exec("PRAGMA quick_check");
      if (!chk.length || chk[0].values[0][0] !== "ok") throw new Error("Fichier endommagé (contrôle d'intégrité SQLite).");
      for (const t of ["books", "stats", "categories", "settings"]) if (!has(t)) throw new Error(`Ce fichier n'est pas une base BDManager (table « ${t} » absente).`);
    },

    /* Charge un fichier books.db choisi par l'utilisateur. L'ancienne base du téléphone est gardée une fois. */
    async importBytes(u8, sourceName, isDemo) {
      const db = new this.SQL.Database(u8);
      try { this.validate(db); } catch (e) { db.close(); throw e; }
      if (this.db) {
        try { await Store.set("db_prev", this.db.export()); await Store.set("meta_prev", this.meta); } catch (e) { /* facultatif */ }
        this.db.close();
      }
      this.db = db;
      const st = stampNow();
      this.meta = { sourceName, importedAt: st.fr, demo: !!isDemo, changes: [], pending: 0,
                    baseRevision: this.setting("data_revision", 0), basePcUpdate: this.setting("last_update", "") };
      this.undoBytes = null;
      await this.persist();
    },

    async hasPrevious() { try { return !!(await Store.get("db_prev")); } catch (e) { return false; } },
    async restorePrevious() {
      const bytes = await Store.get("db_prev"), meta = await Store.get("meta_prev");
      if (!bytes) throw new Error("Aucune base précédente.");
      const cur = this.db ? this.db.export() : null, curMeta = this.meta;
      if (this.db) this.db.close();
      this.db = new this.SQL.Database(new Uint8Array(bytes));
      this.meta = meta || { changes: [], pending: 0 };
      if (cur) { await Store.set("db_prev", cur); await Store.set("meta_prev", curMeta); }
      this.undoBytes = null;
      await this.persist();
    },

    async wipe() {
      if (this.db) this.db.close();
      this.db = null; this.meta = { changes: [], pending: 0 }; this.undoBytes = null;
      try { await Store.del("db"); await Store.del("meta"); await Store.del("db_prev"); await Store.del("meta_prev"); } catch (e) { /* rien */ }
    },

    async persist() {
      if (!this.persistent) return;
      try { await Store.set("db", this.db.export()); await Store.set("meta", this.meta); }
      catch (e) { this.persistent = false; throw new Error("Impossible d'enregistrer sur le téléphone (stockage plein ou bloqué)."); }
    },

    // ---------- lecture ----------
    all(sql, params) {
      const st = this.db.prepare(sql);
      const out = [];
      try { if (params) st.bind(params); while (st.step()) out.push(st.getAsObject()); }
      finally { st.free(); }
      return out;
    },
    tableExists(name) { return this.all("SELECT 1 AS x FROM sqlite_master WHERE type='table' AND name=?", [name]).length > 0; },
    setting(key, def) {
      const r = this.all("SELECT value FROM settings WHERE key=?", [key]);
      if (!r.length) return def;
      try { return JSON.parse(r[0].value); } catch (e) { return def; }
    },
    books() {
      return this.all("SELECT id, list_type, keep, nom, lu, status, cat, lu2x, lu_total, note FROM books").map(b => ({
        ...b, keep: b.keep || "", nom: b.nom || "", lu: +b.lu || 0, lu_total: +b.lu_total || 0,
        status: b.status || "", cat: b.cat || "", lu2x: b.lu2x || "", note: b.note || "" }));
    },
    categories() { return this.all("SELECT name FROM categories").map(r => r.name).sort((a, b) => a.localeCompare(b, "fr", { sensitivity: "base" })); },
    stats() { return this.all("SELECT period, lu, lu_total, start_date FROM stats ORDER BY period"); },
    idees() { return this.tableExists("idees") ? this.all("SELECT id, type, description, is_done FROM idees ORDER BY id") : []; },
    statsAdv() { return this.tableExists("stats_adv") ? this.all("SELECT ym, done_keep, to_read, done_keep_series, to_read_series, measured_on, source FROM stats_adv ORDER BY ym") : []; },

    // ---------- écriture ----------
    _setSetting(key, value) { this.db.run("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", [key, JSON.stringify(value)]); },
    _snapshot() { this.undoBytes = this.db.export(); this.undoMeta = JSON.parse(JSON.stringify(this.meta)); },
    _log(action, nom, detail) {
      this.meta.changes.unshift({ t: stampNow().fr, action, nom, detail: detail || "" });
      this.meta.changes = this.meta.changes.slice(0, 300);
      this.meta.pending = (this.meta.pending || 0) + 1;
    },
    /* Une modification = une transaction : tout ou rien, puis copie sur le téléphone. */
    async mutate(fn, booksChanged, log) {
      this._snapshot();
      this.db.run("BEGIN");
      try {
        fn(this.db);
        if (booksChanged) {
          this._setSetting("last_update", stampNow().fr);
          this._setSetting("data_revision", (+this.setting("data_revision", 0) || 0) + 1);
        }
        this.db.run("COMMIT");
      } catch (e) {
        try { this.db.run("ROLLBACK"); } catch (_) { /* déjà annulé */ }
        this.undoBytes = null;
        throw e;
      }
      if (log) this._log(log.action, log.nom, log.detail);
      await this.persist();
    },
    async undo() {
      if (!this.undoBytes) return false;
      this.db.close();
      this.db = new this.SQL.Database(this.undoBytes);
      this.meta = this.undoMeta;
      this.undoBytes = null;
      await this.persist();
      return true;
    },

    async saveBook(listType, book) {
      const vals = [listType, book.keep, book.nom, book.lu, book.status, book.cat, book.lu2x, book.lu_total, book.note];
      await this.mutate(db => {
        if (book.id != null) db.run("UPDATE books SET list_type=?, keep=?, nom=?, lu=?, status=?, cat=?, lu2x=?, lu_total=?, note=? WHERE id=?", vals.concat([book.id]));
        else db.run("INSERT INTO books (list_type, keep, nom, lu, status, cat, lu2x, lu_total, note) VALUES (?,?,?,?,?,?,?,?,?)", vals);
      }, true, book._log);
    },
    async deleteBook(book) {
      await this.mutate(db => db.run("DELETE FROM books WHERE id=?", [book.id]), true,
        { action: "Supprimé", nom: book.nom, detail: `${book.list_type} · lu ${book.lu} / total ${book.lu_total}` });
    },
    async addCategory(name) {
      await this.mutate(db => db.run("INSERT INTO categories (name) VALUES (?)", [name]), false, { action: "Catégorie ajoutée", nom: name });
    },
    async renameCategory(oldName, newName) {
      await this.mutate(db => {
        db.run("UPDATE books SET cat=? WHERE cat=?", [newName, oldName]);
        db.run("UPDATE categories SET name=? WHERE name=?", [newName, oldName]);
      }, true, { action: "Catégorie renommée", nom: newName, detail: `ancien nom : ${oldName}` });
    },
    async deleteCategory(name) {
      await this.mutate(db => db.run("DELETE FROM categories WHERE name=?", [name]), false, { action: "Catégorie supprimée", nom: name });
    },
    async addIdee(type, text) {
      await this.mutate(db => db.run("INSERT INTO idees (type, description, is_done) VALUES (?, ?, 0)", [type, text]), false,
        { action: type === "BUG" ? "Bug noté" : "Idée notée", nom: text });
    },
    async setIdeeDone(idee, done) {
      await this.mutate(db => db.run("UPDATE idees SET is_done=? WHERE id=?", [done ? 1 : 0, idee.id]), false,
        { action: done ? "Idée faite" : "Idée rouverte", nom: idee.description });
    },
    async deleteIdee(idee) {
      await this.mutate(db => db.run("DELETE FROM idees WHERE id=?", [idee.id]), false, { action: "Idée supprimée", nom: idee.description });
    },

    /* Fichier à rapporter sur le PC. La période en cours est enregistrée dans la table stats, comme le fait
       l'appli PC à sa fermeture. Nom au format des backups du PC (books_AAAAMMJJ_HHMMSS_mobile.db) : déposé dans
       BDData/backup_data, il apparaît dans « ♻️ Restaurer », qui garde d'abord une copie de la base du PC. */
    async exportFile() {
      const st = stampNow();
      const stats = this.stats();
      if (stats.length) {
        const all = this.books();
        const cur = L.deriveCurrentPeriod(stats, all.reduce((s, b) => s + b.lu, 0), all.reduce((s, b) => s + b.lu_total, 0));
        this.db.run("UPDATE stats SET lu=?, lu_total=? WHERE period=?", [cur.lu, cur.lu_total, stats[stats.length - 1].period]);
      }
      this._setSetting("mobile_last_export", st.fr);
      const bytes = this.db.export();
      this.meta.lastExport = st.fr;
      this.meta.pending = 0;
      this.undoBytes = null;
      await this.persist();
      return { bytes, name: `books_${st.file}_mobile.db` };
    },
  };

  root.BDStore = Store;
  root.BDData = Data;
})(window);
