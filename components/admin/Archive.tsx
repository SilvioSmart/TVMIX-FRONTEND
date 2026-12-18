"use client";
import { useEffect, useState, useRef } from "react";
import Hls from "hls.js";
import { Folder, FileVideo, RefreshCw } from "lucide-react";
import { adminRequest, formatDate } from "./admin-api";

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
  url: string;
};
type Data = {
  rows: Item[];
  uploads: {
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
  const files = data.rows.filter((e) => !e.directory);
  for (const e of data.rows) {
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
        <h2 className="text-xl font-semibold">Archivio R2</h2>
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
          <p>Sessioni in corso o fallite · riprendi da Loading</p>
          {data.uploads.map((u, i) => (
            <p key={i} className="border-b border-slate-700 py-3 break-all">
              {u.objectKey} · {u.status} · {size(u.size)} ·{" "}
              {formatDate(u.updatedAt)}
            </p>
          ))}
          {!data.uploads.length && !busy && "Nessuna sessione aperta"}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="max-h-64 overflow-auto lg:max-h-[65vh]">
            {paths.map((p) => (
              <button
                key={p}
                className={
                  "flex w-full items-center gap-2 rounded p-2 text-left hover:bg-sky-900 " +
                  (folder === p && tab === 0 ? "bg-sky-950" : "")
                }
                style={{
                  paddingLeft: p ? Math.min(48, p.split("/").length * 12) : 4,
                }}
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
                  {p.split("/").pop() || "Archivio"}
                </span>
                <small className="ml-auto whitespace-nowrap">
                  {size(folders.get(p)!)}
                </small>
              </button>
            ))}
          </aside>
          <div className="min-w-0 space-y-3">
            {tab === 4 && (
              <div className="break-all text-amber-300">
                Riferimenti non trovati: {data.absent.length}
                {data.absent.map(([k, r]) => (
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
                          {image(e) && !e.missing ? (
                            <img
                              loading="lazy"
                              src={e.url}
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
