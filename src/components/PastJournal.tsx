import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CalendarDays, Check, ImagePlus, Pencil, Trash2, X } from "lucide-react";

type MediaItem = {
  id: string;
  name: string;
  type: string;
  blob: Blob;
};

type JournalEntry = {
  id: string;
  date: string;
  description: string;
  media: MediaItem[];
  updatedAt?: number;
};

const DB_NAME = "life-in-space";
const STORE_NAME = "journal-entries";

function openJournalDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 3);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("future-folders")) {
        db.createObjectStore("future-folders", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("future-files")) {
        const store = db.createObjectStore("future-files", { keyPath: "id" });
        store.createIndex("folderId", "folderId", { unique: false });
      }
      if (!db.objectStoreNames.contains("void-folders")) {
        db.createObjectStore("void-folders", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("void-files")) {
        const store = db.createObjectStore("void-files", { keyPath: "id" });
        store.createIndex("folderId", "folderId", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getEntries(): Promise<JournalEntry[]> {
  const db = await openJournalDB();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve((request.result as JournalEntry[]).sort((a, b) => b.date.localeCompare(a.date)));
    request.onerror = () => reject(request.error);
  });
}

async function putEntry(entry: JournalEntry): Promise<void> {
  const db = await openJournalDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function removeEntry(id: string): Promise<void> {
  const db = await openJournalDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function todayISO() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function shiftDate(date: string, days: number) {
  const value = new Date(`${date}T12:00:00`);
  value.setDate(value.getDate() + days);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

function displayDate(date: string) {
  if (!date) return "dd/mm/yyyy";
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}

export default function PastJournal() {
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const [description, setDescription] = useState("");
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getEntries()
      .then(setEntries)
      .catch(() => setError("Your browser could not open journal storage. Please try a recent version of Chrome, Edge, Firefox or Safari."))
      .finally(() => setLoading(false));
  }, []);

  const currentEntry = useMemo(
    () => entries.find((entry) => entry.date === selectedDate),
    [entries, selectedDate],
  );

  useEffect(() => {
    setDescription(currentEntry?.description ?? "");
    setMedia(currentEntry?.media ?? []);
    setEditing(false);
  }, [currentEntry, selectedDate]);

  const mediaUrls = useMemo(
    () => media.map((item) => ({ ...item, url: URL.createObjectURL(item.blob) })),
    [media],
  );

  useEffect(() => () => mediaUrls.forEach((item) => URL.revokeObjectURL(item.url)), [mediaUrls]);

  const beginEdit = () => {
    setDescription(currentEntry?.description ?? "");
    setMedia(currentEntry?.media ?? []);
    setEditing(true);
  };

  const canGoForward = selectedDate < todayISO();

  const goToNextDay = () => {
    if (canGoForward) setSelectedDate((date) => shiftDate(date, 1));
  };

  const save = async () => {
    const entry: JournalEntry = {
      id: currentEntry?.id ?? crypto.randomUUID(),
      date: selectedDate,
      description: description.trim(),
      media,
      updatedAt: Date.now(),
    };
    try {
      await putEntry(entry);
      const updated = await getEntries();
      setEntries(updated);
      setEditing(false);
      setError("");
    } catch {
      setError("Could not save this entry. Your browser may be low on available storage.");
    }
  };

  const discard = () => {
    setDescription(currentEntry?.description ?? "");
    setMedia(currentEntry?.media ?? []);
    setEditing(false);
  };

  const deleteEntry = async () => {
    if (!currentEntry) return;
    if (!window.confirm("Delete this journal entry and its attached media? This cannot be undone.")) return;
    try {
      await removeEntry(currentEntry.id);
      setEntries(await getEntries());
      setDescription("");
      setMedia([]);
      setEditing(false);
    } catch {
      setError("Could not delete this entry.");
    }
  };

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const allowed = Array.from(files).filter((file) => file.type.startsWith("image/") || file.type.startsWith("video/"));
    const rejected = Array.from(files).length - allowed.length;
    if (rejected) setError("Only image and video files can be attached.");
    const newItems = allowed.map((file) => ({
      id: crypto.randomUUID(),
      name: file.name,
      type: file.type,
      blob: file as Blob,
    }));
    setMedia((existing) => [...existing, ...newItems]);
  };

  const removeMedia = (id: string) => setMedia((items) => items.filter((item) => item.id !== id));

  return (
    <div className="journal">
      <div className="journal-toolbar">
        <div className="journal-date-block">
          <span className="journal-date-label">MEMORY DATE</span>
          <div className="journal-date-line">
            <h2>{displayDate(selectedDate)}</h2>
            <label className="calendar-button" title="Choose a date">
              <CalendarDays size={19} />
              <input
                aria-label="Choose journal date"
                type="date"
                value={selectedDate}
                max={todayISO()}
                onChange={(event) => {
                  if (event.target.value && event.target.value <= todayISO()) {
                    setSelectedDate(event.target.value);
                  }
                }}
              />
            </label>
          </div>
        </div>
        <div className="journal-actions">
          {!editing ? (
            <button className="journal-icon-button" onClick={beginEdit} title={currentEntry ? "Edit entry" : "Write this day"}><Pencil size={17} /></button>
          ) : (
            <>
              <button className="journal-icon-button save-action" onClick={save} title="Save"><Check size={19} /></button>
              <button className="journal-icon-button" onClick={discard} title="Discard"><X size={19} /></button>
              {currentEntry && <button className="journal-icon-button delete-action" onClick={deleteEntry} title="Delete"><Trash2 size={17} /></button>}
            </>
          )}
        </div>
      </div>

      <div className="journal-navigation" aria-label="Journal date navigation">
        <button className="journal-arrow journal-arrow-left" onClick={() => setSelectedDate((date) => shiftDate(date, -1))} aria-label="Previous day"><ArrowLeft size={19} /></button>
        <button className="journal-arrow journal-arrow-right" onClick={goToNextDay} disabled={!canGoForward} aria-label="Next day"><ArrowRight size={19} /></button>
      </div>

      {loading ? (
        <p className="journal-empty-copy">Opening your memories…</p>
      ) : editing ? (
        <div className="journal-editor">
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What happened? What did it mean to you? Write freely…"
            aria-label="Journal entry"
          />
          <div className="journal-media-heading">
            <span>ATTACHMENTS</span>
            <button className="journal-attach-button" onClick={() => fileInput.current?.click()}><ImagePlus size={15} /> ADD IMAGE / VIDEO</button>
            <input
              ref={fileInput}
              type="file"
              accept="image/*,video/*"
              multiple
              hidden
              onChange={(event) => {
                addFiles(event.target.files);
                event.currentTarget.value = "";
              }}
            />
          </div>
          <MediaGrid items={mediaUrls} editing onRemove={removeMedia} />
        </div>
      ) : currentEntry && (currentEntry.description.trim() || currentEntry.media.length > 0) ? (
        <div className="journal-view">
          {currentEntry.description.trim() && <p className="journal-description">{currentEntry.description}</p>}
          <MediaGrid items={mediaUrls} />
        </div>
      ) : (
        <div className="journal-empty">
          <div className="journal-empty-symbol">✳</div>
          <h3>A PAGE WAITING TO BE WRITTEN</h3>
          <p>This day is yours to remember. Select the edit icon to add a note, photograph or video.</p>
        </div>
      )}

      {error && <p className="journal-error" role="alert">{error}</p>}
      <div className="journal-bottom-note">
        <span>{entries.length} {entries.length === 1 ? "MEMORY" : "MEMORIES"} SAVED</span>
        <span>YOUR STORY, YOURS TO KEEP</span>
      </div>
    </div>
  );
}

type MediaDisplay = MediaItem & { url: string };
function MediaGrid({ items, editing = false, onRemove }: { items: MediaDisplay[]; editing?: boolean; onRemove?: (id: string) => void }) {
  if (!items.length) return <p className="journal-no-media">{editing ? "No attachments yet." : ""}</p>;
  return (
    <div className="journal-media-grid">
      {items.map((item) => (
        <div className="journal-media-item" key={item.id}>
          {item.type.startsWith("video/") ? (
            <video src={item.url} controls preload="metadata" />
          ) : (
            <img src={item.url} alt={item.name} />
          )}
          {editing && <button className="media-remove" onClick={() => onRemove?.(item.id)} aria-label={`Remove ${item.name}`}><X size={16} /></button>}
          <span className="media-filename">{item.name}</span>
        </div>
      ))}
    </div>
  );
}
