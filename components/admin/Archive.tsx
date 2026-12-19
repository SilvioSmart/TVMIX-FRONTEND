"use client";
import { useEffect, useState, useRef } from "react";
import Hls from "hls.js";
import { ChevronRight, Folder, FileVideo, RefreshCw } from "lucide-react";
import {
  adminRequest,
  formatDate,
  uploadFileToR2,
  type MediaUploadSession,
} from "./admin-api";

type Item = {
  id: string;
  key: string;
  canonical: string | null;
  folder: string;
  name: string;
  directory: boolean;
  trash: boolean;
  bytes: number;
  modified: string | null;
  etag: string | null;
  refs: string[];
  missing: boolean;
  locked: boolean;
  original: boolean;
  media?: {
    available: boolean;
    status: string;
    thumbnail: string | null;
    qualities: string[];
  } | null;
  url: string;
};
type Data = {
  rows: Item[];
  uploads: {
    id: string;
    fileName: string;
    count: number;
    total: number;
    active: boolean | null;
    objectKey: string;
    status: string;
    updatedAt: string;
    size: number;
  }[];
  absent: [string, string[]][];
};
const size = (n: number) =>
  n >= 1073741824
    ? (n / 1073741824).toFixed(2) + " GB"
    : (n / 1048576).toFixed(2) + " MB";
const join = (p: string, s: string) => (p ? p + "/" + s : s);
const image = (e: Item) => /\.(jpe?g|png|webp|gif|avif)$/i.test(e.key);
const button =
  "rounded-lg border border-slate-600 px-3 py-2 hover:border-sky-400 disabled:opacity-40";
const tabs = [
  "Esplora",
  "Non in libreria",
  "Possibili duplicati",
  "Upload aperti",
  "Integrità",
  "Cestino",
];
export function Archive() {
  const player = useRef<HTMLVideoElement>(null);
  const [data, set] = useState<Data>({ rows: [], absent: [], uploads: [] });
  const [folder, go] = useState(""),
    [dest, target] = useState(""),
    [query, search] = useState("");
  const [tab, view] = useState(0),
    [ids, select] = useState<string[]>([]),
    [preview, show] = useState<Item>();
  const [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [page, paginate] = useState(0);
  const running = useRef(false);
  const [message, report] = useState("");
  function manage(u: Data["uploads"][number], file?: File) {
    if (file && (file.name !== u.fileName || file.size !== u.size)) {
      warn(
        "Seleziona il file originale " + u.fileName + " di " + u.size + " byte",
      );
      return;
    }
    if (
      !file &&
      !confirm(
        u.active
          ? "Eliminare definitivamente le parti incomplete di " +
              u.fileName +
              "? Il file finale non viene eliminato."
          : "Chiudere la sessione scaduta di " +
              u.fileName +
              "? Non ci sono parti su R2.",
      )
    )
      return;
    report("");
    void run(async () => {
      const op = file
        ? u.active
          ? "resume"
          : "restart"
        : u.active
          ? "abort"
          : "close";
      const result = await adminRequest<{
        scope: "video" | "tg9_video";
        session: MediaUploadSession;
      }>("archive/session", {
        method: "POST",
        body: JSON.stringify({ id: u.id, updatedAt: u.updatedAt, op }),
      });
      if (file) {
        try {
          await uploadFileToR2(
            file,
            (n) => report(file.name + " · " + n + "%"),
            undefined,
            {
              resumeSession: result.session,
              scope: result.scope,
              keepSessionOnFailure: true,
            },
          );
          report(file.name + " · caricamento completato");
        } catch (e) {
          report("");
          throw e;
        }
      } else report(u.active ? "Parti eliminate" : "Sessione chiusa");
    });
  }
  useEffect(() => {
    const el = player.current;
    if (!el || !preview) return;
    if (preview.locked && Hls.isSupported()) {
      const hls = new Hls();
      hls.loadSource(preview.url);
      hls.attachMedia(el);
      return () => hls.destroy();
    }
    el.src = preview.url;
    return () => {
      el.pause();
      el.removeAttribute("src");
      el.load();
    };
  }, [preview]);
  async function run(task?: () => Promise<unknown>) {
    if (running.current) return;
    running.current = true;
    wait(true);
    warn("");
    try {
      if (task) {
        await task();
        select([]);
        show(undefined);
      }
      set(await adminRequest<Data>("archive", { cache: "no-store" }));
    } catch (e) {
      warn(e instanceof Error ? e.message : "Errore archivio");
    } finally {
      running.current = false;
      wait(false);
    }
  }
  useEffect(() => {
    void run();
    const timer = setInterval(() => {
      if (!document.hidden) void run();
    }, 90000);
    return () => clearInterval(timer);
  }, []);
  function navigate(i: number, path = "") {
    go(path);
    view(i);
    select([]);
    search("");
    paginate(0);
  }
  function act(op: string, to = dest, list = ids) {
    const name = ["mkdir", "rename"].includes(op)
      ? prompt(
          "Nome",
          op === "rename" ? data.rows.find((e) => e.id === list[0])?.name : "",
        )?.trim()
      : undefined;
    if (["mkdir", "rename"].includes(op) && !name) return;
    if (
      op === "trash" &&
      !confirm("Spostare " + list.length + " elementi nel cestino virtuale?")
    )
      return;
    void run(() =>
      adminRequest("archive", {
        method: "POST",
        body: JSON.stringify({ op, ids: list, folder: to, name }),
      }),
    );
  }
  function register(e: Item) {
    if (!confirm("Registrare questo originale in Libreria senza pubblicarlo?"))
      return;
    const contentType = e.key.endsWith(".mov")
      ? "video/quicktime"
      : e.key.endsWith(".mkv")
        ? "video/x-matroska"
        : "video/mp4";
    void run(() =>
      adminRequest("uploads/register-original", {
        method: "POST",
        body: JSON.stringify({
          objectKey: e.key,
          fileName: e.key.split("/").pop(),
          size: e.bytes,
          contentType,
        }),
      }),
    );
  }
  const folders = new Map<string, number>([["", 0]]);
  const hashes = new Map<string, number>();
  const [technical, setTechnical] = useState(false);
  const isTechnical = (path: string) =>
    /(^|\/)hls(\/|$)|\.m3u8(\/|$)/i.test(path);
  const rows = data.rows.filter(
    (e) =>
      technical ||
      (!e.locked &&
        !isTechnical(e.key) &&
        !isTechnical(join(e.folder, e.name))),
  );
  const absent = data.absent.filter(([k]) => technical || !isTechnical(k));
  const files = rows.filter((e) => !e.directory);
  for (const e of rows) {
    const path = e.directory ? join(e.folder, e.name) : e.folder;
    const parts = path.split("/");
    for (let i = 0; i <= (path ? parts.length : 0); i++) {
      const p = parts.slice(0, i).join("/");
      folders.set(
        p,
        (folders.get(p) || 0) +
          (e.canonical && !e.trash && !e.missing ? e.bytes : 0),
      );
    }
    if (e.etag && e.canonical && !e.missing && !e.trash)
      hashes.set(e.etag, (hashes.get(e.etag) || 0) + 1);
  }
  const paths = [...folders.keys()].sort();
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const parentOf = (p: string) => p.substring(0, p.lastIndexOf("/"));
  const branches = new Set(paths.filter(Boolean).map(parentOf));
  const visiblePaths = paths.filter((p) => {
    while (p) {
      p = parentOf(p);
      if (collapsed.has(p)) return false;
    }
    return true;
  });
  const results = files
    .filter(
      (e) =>
        (tab === 5 ? e.trash : !e.trash) &&
        (tab === 0
          ? query || e.folder === folder
          : tab === 1
            ? e.original && !e.refs.length
            : tab === 2
              ? e.canonical && (hashes.get(e.etag || "") || 0) > 1
              : tab === 4
                ? e.missing
                : tab === 5) &&
        [
          e.name,
          e.key,
          ...e.refs,
          size(e.bytes),
          e.modified && formatDate(e.modified),
        ]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort((a, b) => a.name.localeCompare(b.name));
  const start =
    Math.min(page, Math.max(0, Math.ceil(results.length / 50) - 1)) * 50;
  const visible = results.slice(start, start + 50);
  const eligible = visible.filter((e) => !e.locked).map((e) => e.id);
  return (
    <section className="space-y-4 rounded-xl border border-slate-700 bg-[#071321] p-4 text-sm text-slate-200">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">ARCHIVIO R2</h2>
        <button
          className={button}
          aria-pressed={technical}
          onClick={() => {
            if (technical && isTechnical(folder)) go("");
            if (technical && isTechnical(dest)) target("");
            select([]);
            paginate(0);
            setTechnical(!technical);
          }}
        >
          {technical ? "Nascondi file tecnici" : "Mostra file tecnici"}
        </button>
        <button className={button} disabled={busy} onClick={() => void run()}>
          <RefreshCw className="inline" size={16} />{" "}
          {busy ? "Sincronizzazione…" : "Aggiorna"}
        </button>
      </header>
      <p className="text-slate-400">
        Cartelle, nomi, copie e cestino sono virtuali. Gli URL non cambiano.
        Dimensioni degli oggetti indicizzati, esclusi i segmenti HLS.
      </p>
      <nav className="flex flex-wrap gap-2">
        {tabs.map((t, i) => (
          <button
            key={t}
            className={button + (tab === i ? " bg-sky-900 text-white" : "")}
            onClick={() => navigate(i)}
          >
            {t}
          </button>
        ))}
      </nav>
      {error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}
      {tab === 3 ? (
        <div>
          <p>
            Seleziona lo stesso file originale. Non avviare la ripresa se il
            trasferimento è ancora attivo in un’altra finestra.
          </p>
          <p role="status" className="text-sky-300">
            {message}
          </p>
          {data.uploads.map((u) => (
            <fieldset
              disabled={busy || u.active === null}
              key={u.id}
              className="border-b border-slate-700 py-3 break-all"
            >
              {u.objectKey} · {u.status} · {size(u.size)} ·{" "}
              {formatDate(u.updatedAt)}
              <p className="my-2">
                {u.active === null
                  ? "R2 non verificabile"
                  : (u.active ? "Sessione presente" : "Sessione scaduta") +
                    " · " +
                    u.count +
                    " / " +
                    u.total +
                    " parti recuperabili"}
              </p>
              {u.active !== null && (
                <div className="flex flex-wrap gap-3">
                  <label className={button + " cursor-pointer text-sky-300"}>
                    {u.active ? "Riprendi" : "Ricarica da zero"}
                    <input
                      type="file"
                      className="sr-only"
                      onChange={(ev) => {
                        const f = ev.target.files?.[0];
                        ev.target.value = "";
                        if (f) manage(u, f);
                      }}
                    />
                  </label>
                  <button
                    className={button + " text-red-300"}
                    onClick={() => manage(u)}
                  >
                    {u.active ? "Elimina tronconi" : "Chiudi sessione"}
                  </button>
                </div>
              )}
            </fieldset>
          ))}
          {!data.uploads.length && !busy && "Nessuna sessione aperta"}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="max-h-64 overflow-auto lg:max-h-[65vh]">
            <div className="sticky top-0 z-10 flex gap-2 bg-[#071321] py-2 text-xs">
              <button className={button} onClick={() => setCollapsed(branches)}>
                Comprimi tutto
              </button>
              <button
                className={button}
                onClick={() => setCollapsed(new Set())}
              >
                Espandi tutto
              </button>
            </div>
            {visiblePaths.map((p) => (
              <div
                key={p}
                className="flex items-center"
                style={{
                  paddingLeft: p ? Math.min(48, p.split("/").length * 12) : 0,
                }}
              >
                {branches.has(p) ? (
                  <button
                    aria-expanded={!collapsed.has(p)}
                    aria-label={
                      (collapsed.has(p) ? "Espandi " : "Comprimi ") +
                      (p || "ARCHIVIO R2")
                    }
                    className="shrink-0 rounded p-1 text-sky-300 hover:bg-sky-900"
                    onClick={() =>
                      setCollapsed((prev) => {
                        const next = new Set(prev);
                        if (next.has(p)) next.delete(p);
                        else next.add(p);
                        return next;
                      })
                    }
                  >
                    <ChevronRight
                      size={16}
                      className={collapsed.has(p) ? "" : "rotate-90"}
                    />
                  </button>
                ) : (
                  <span className="w-6 shrink-0" />
                )}
                <button
                  className={
                    "flex min-w-0 flex-1 items-center gap-2 rounded p-2 text-left hover:bg-sky-900 " +
                    (folder === p && tab === 0 ? "bg-sky-950" : "")
                  }
                  onClick={() => navigate(0, p)}
                  title={p}
                  onDragOver={(ev) => ev.preventDefault()}
                  onDrop={(ev) => {
                    ev.preventDefault();
                    const id = ev.dataTransfer.getData("application/x-tvmix");
                    if (id) act("move", p, ids.includes(id) ? ids : [id]);
                  }}
                >
                  <Folder size={16} className="shrink-0 text-sky-400" />
                  <span className="truncate">
                    {p.split("/").pop() || "ARCHIVIO R2"}
                  </span>
                  <small className="ml-auto whitespace-nowrap">
                    {size(folders.get(p)!)}
                  </small>
                </button>
              </div>
            ))}
          </aside>
          <div className="min-w-0 space-y-3">
            {tab === 4 && (
              <div className="break-all text-amber-300">
                Riferimenti non trovati: {absent.length}
                {absent.map(([k, r]) => (
                  <p key={k}>
                    {k} · {r.join(", ")}
                  </p>
                ))}
              </div>
            )}
            <p className="break-all">
              {tab === 0 && !query ? "/" + folder : tabs[tab]} ·{" "}
              {results.length} file · {ids.length} selezionati
            </p>
            <input
              className="w-full rounded border border-slate-600 bg-slate-900 p-2"
              placeholder="Cerca in tutto l’archivio: nome, formato, data, dimensione…"
              value={query}
              onChange={(ev) => {
                search(ev.target.value);
                select([]);
                paginate(0);
              }}
            />
            <fieldset disabled={busy} className="flex flex-wrap gap-2">
              {tab === 5 ? (
                <button
                  className={button}
                  disabled={!ids.length}
                  onClick={() => act("restore")}
                >
                  Ripristina
                </button>
              ) : (
                <>
                  {tab === 0 && (
                    <button
                      className={button}
                      onClick={() => act("mkdir", folder, [])}
                    >
                      + Cartella
                    </button>
                  )}
                  <select
                    aria-label="Destinazione"
                    className="max-w-full rounded bg-slate-800 p-2"
                    value={dest}
                    onChange={(ev) => target(ev.target.value)}
                  >
                    {paths.map((p) => (
                      <option key={p} value={p}>
                        In: /{p}
                      </option>
                    ))}
                  </select>
                  {Object.entries({
                    move: "Sposta",
                    copy: "Copia virtuale",
                    rename: "Rinomina",
                    trash: "Cestina",
                  }).map(([op, label]) => (
                    <button
                      className={button}
                      key={op}
                      disabled={
                        !ids.length || (op === "rename" && ids.length !== 1)
                      }
                      onClick={() => act(op)}
                    >
                      {label}
                    </button>
                  ))}
                </>
              )}
            </fieldset>
            <div className="overflow-auto">
              <table className="w-full text-left">
                <thead>
                  <tr>
                    <th>
                      <input
                        type="checkbox"
                        aria-label="Seleziona pagina"
                        checked={
                          !!eligible.length &&
                          eligible.every((id) => ids.includes(id))
                        }
                        onChange={(ev) =>
                          select(ev.target.checked ? eligible : [])
                        }
                      />
                    </th>
                    <th>File</th>
                    <th>Originale</th>
                    <th>HLS</th>
                    <th>Qualità HLS</th>
                    <th>Dimensione / modifica</th>
                    <th>Utilizzo</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((e) => (
                    <tr
                      key={e.id}
                      draggable={!e.locked && !e.trash}
                      onDragStart={(ev) =>
                        ev.dataTransfer.setData("application/x-tvmix", e.id)
                      }
                      className="border-t border-slate-700 hover:bg-slate-800"
                    >
                      <td>
                        <input
                          aria-label={e.name}
                          type="checkbox"
                          disabled={e.locked}
                          checked={ids.includes(e.id)}
                          onChange={(ev) =>
                            select(
                              ev.target.checked
                                ? [...ids, e.id]
                                : ids.filter((id) => id !== e.id),
                            )
                          }
                        />
                      </td>
                      <td className="p-2">
                        <button
                          className="flex items-center gap-2 text-left text-sky-300"
                          onClick={() => show(e)}
                        >
                          {e.media?.thumbnail || (image(e) && !e.missing) ? (
                            <img
                              loading="lazy"
                              src={e.media?.thumbnail || e.url}
                              alt=""
                              className="h-10 w-16 object-cover"
                            />
                          ) : (
                            <FileVideo size={20} />
                          )}
                          <span className="max-w-xs break-all">
                            {e.name}
                            {!e.canonical ? " ↗" : ""}
                          </span>
                        </button>
                        <small className="break-all text-slate-400">
                          {e.key}
                        </small>
                      </td>
                      <td className="p-2">
                        {e.original ? (
                          <span
                            className={
                              e.missing ? "text-red-300" : "text-emerald-300"
                            }
                          >
                            {e.missing ? "Mancante" : "Presente"}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="p-2">
                        {!e.original ? (
                          "—"
                        ) : e.media?.status === "PROCESSING" ||
                          e.media?.status === "QUEUED" ? (
                          <span className="text-amber-300">
                            {e.media.status === "QUEUED"
                              ? "In coda"
                              : "In conversione"}
                          </span>
                        ) : e.media?.available ? (
                          <span className="text-emerald-300">Presente</span>
                        ) : (
                          <span className="text-red-300">
                            {e.media?.status === "FAILED"
                              ? "Errore"
                              : "Assente"}
                          </span>
                        )}
                      </td>
                      <td className="p-2">
                        {e.media?.qualities.join(" / ") || "—"}
                      </td>
                      <td className="p-2">
                        {size(e.bytes)}
                        <br />
                        {e.modified && formatDate(e.modified)}
                      </td>
                      <td className="p-2">
                        {e.missing && (
                          <strong className="text-red-300">Mancante </strong>
                        )}
                        {e.locked && "HLS protetto "}
                        {e.refs.join(", ")}
                        {e.original &&
                          !e.refs.length &&
                          !e.trash &&
                          !e.missing && (
                            <button
                              className={button}
                              onClick={() => register(e)}
                            >
                              Registra in Libreria
                            </button>
                          )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              className={button}
              disabled={!start}
              onClick={() => paginate(start / 50 - 1)}
            >
              Precedente
            </button>{" "}
            {start / 50 + 1}{" "}
            <button
              className={button}
              disabled={start + 50 >= results.length}
              onClick={() => paginate(start / 50 + 1)}
            >
              Successiva
            </button>
          </div>
        </div>
      )}
      {preview && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onClose={() => show(undefined)}
          className="m-auto w-[min(90vw,800px)] rounded-xl bg-slate-900 p-4 text-white backdrop:bg-black/70"
        >
          <button className={button} onClick={() => show(undefined)}>
            Chiudi
          </button>
          <p className="my-3 break-all">{preview.key}</p>
          {!preview.missing &&
            (image(preview) ? (
              <img
                src={preview.url}
                alt={preview.name}
                className="max-h-[65vh]"
              />
            ) : /\.(mp4|mov|mkv|m3u8|webm)$/i.test(preview.key) ? (
              <video
                controls
                playsInline
                ref={player}
                className="max-h-[65vh] w-full"
              />
            ) : (
              "Anteprima non disponibile"
            ))}
        </dialog>
      )}
    </section>
  );
}
