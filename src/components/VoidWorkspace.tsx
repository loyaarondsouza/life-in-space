import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, FileImage, FileText, Folder, FolderPlus,
  Plus, Save, Trash2, Upload, Video, X,
} from "lucide-react";

type FolderRecord = { id: string; name: string; createdAt: number };
type Attachment = { id: string; name: string; type: string; blob: Blob };
type FileRecord = {
  id: string;
  folderId: string;
  title: string;
  kind: "text" | "media";
  content: string;
  attachments: Attachment[];
  order: number;
  updatedAt: number;
};

const DB_NAME = "life-in-space";
const FOLDERS = "void-folders";
const FILES = "void-files";

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 3);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("journal-entries")) {
        db.createObjectStore("journal-entries", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(FOLDERS)) {
        db.createObjectStore(FOLDERS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(FILES)) {
        const store = db.createObjectStore(FILES, { keyPath: "id" });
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

async function getAll<T>(storeName: string): Promise<T[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const request = db.transaction(storeName, "readonly").objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result as T[]);
    request.onerror = () => reject(request.error);
  });
}

async function putRecord(storeName: string, value: FolderRecord | FileRecord): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteRecord(storeName: string, id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function MediaPreview({ item }: { item: Attachment }) {
  const url = useMemo(() => URL.createObjectURL(item.blob), [item]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return item.type.startsWith("video/")
    ? <video src={url} controls preload="metadata" />
    : <img src={url} alt={item.name} />;
}

export default function VoidWorkspace() {
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [files, setFiles] = useState<FileRecord[]>([]);
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [creatingFile, setCreatingFile] = useState(false);
  const [fileName, setFileName] = useState("");
  const [fileKind, setFileKind] = useState<"text" | "media">("text");
  const [editingFile, setEditingFile] = useState<FileRecord | null>(null);
  const [error, setError] = useState("");
  const uploadRef = useRef<HTMLInputElement>(null);

  const refresh = async () => {
    const [nextFolders, nextFiles] = await Promise.all([
      getAll<FolderRecord>(FOLDERS),
      getAll<FileRecord>(FILES),
    ]);
    setFolders(nextFolders.sort((a, b) => a.createdAt - b.createdAt));
    setFiles(nextFiles.sort((a, b) => a.order - b.order));
  };

  useEffect(() => {
    refresh().catch(() => setError("Could not open local workspace storage."));
  }, []);

  const currentFolder = folders.find((folder) => folder.id === activeFolder);
  const currentFiles = files.filter((file) => file.folderId === activeFolder);

  const createFolder = async () => {
    const name = folderName.trim();
    if (!name) return;
    try {
      await putRecord(FOLDERS, { id: crypto.randomUUID(), name, createdAt: Date.now() });
      setFolderName("");
      setCreatingFolder(false);
      await refresh();
    } catch {
      setError("Could not create this folder.");
    }
  };

  const removeFolder = async (folder: FolderRecord) => {
    if (!window.confirm(`Delete "${folder.name}" and all its files? This cannot be undone.`)) return;
    try {
      const children = files.filter((file) => file.folderId === folder.id);
      const db = await openDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([FOLDERS, FILES], "readwrite");
        tx.objectStore(FOLDERS).delete(folder.id);
        children.forEach((file) => tx.objectStore(FILES).delete(file.id));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      if (activeFolder === folder.id) setActiveFolder(null);
      await refresh();
    } catch {
      setError("Could not delete this folder.");
    }
  };

  const createFile = async () => {
    if (!activeFolder || !fileName.trim()) return;
    const record: FileRecord = {
      id: crypto.randomUUID(),
      folderId: activeFolder,
      title: fileName.trim(),
      kind: fileKind,
      content: "",
      attachments: [],
      order: currentFiles.length,
      updatedAt: Date.now(),
    };
    try {
      await putRecord(FILES, record);
      setFileName("");
      setCreatingFile(false);
      await refresh();
      if (fileKind === "text") setEditingFile(record);
      else uploadRef.current?.click();
    } catch {
      setError("Could not create this file.");
    }
  };

  const saveFile = async () => {
    if (!editingFile) return;
    try {
      const updated = { ...editingFile, updatedAt: Date.now() };
      await putRecord(FILES, updated);
      setEditingFile(null);
      await refresh();
    } catch {
      setError("Could not save this file.");
    }
  };

  const deleteFile = async (file: FileRecord) => {
    if (!window.confirm(`Delete "${file.title}"?`)) return;
    await deleteRecord(FILES, file.id);
    if (editingFile?.id === file.id) setEditingFile(null);
    await refresh();
  };

  const addMedia = async (selected: FileList | null) => {
    if (!selected || !activeFolder) return;
    const file = files.find((item) => item.folderId === activeFolder && item.kind === "media" && item.attachments.length === 0);
    const valid = Array.from(selected).filter((item) => item.type.startsWith("image/") || item.type.startsWith("video/"));
    if (!valid.length) {
      setError("Choose image or video files.");
      return;
    }
    const attachments = valid.map((item) => ({
      id: crypto.randomUUID(), name: item.name, type: item.type, blob: item as Blob,
    }));
    if (file) {
      await putRecord(FILES, { ...file, attachments: [...file.attachments, ...attachments], updatedAt: Date.now() });
    } else {
      await putRecord(FILES, {
        id: crypto.randomUUID(), folderId: activeFolder, title: valid.length === 1 ? valid[0].name : "Media",
        kind: "media", content: "", attachments, order: currentFiles.length, updatedAt: Date.now(),
      });
    }
    await refresh();
    setError("");
  };

  const moveFile = async (draggedId: string, targetId: string) => {
    if (draggedId === targetId) return;
    const ordered = [...currentFiles];
    const from = ordered.findIndex((item) => item.id === draggedId);
    const to = ordered.findIndex((item) => item.id === targetId);
    if (from < 0 || to < 0) return;
    const [moved] = ordered.splice(from, 1);
    ordered.splice(to, 0, moved);
    await Promise.all(ordered.map((item, index) => putRecord(FILES, { ...item, order: index })));
    await refresh();
  };

  if (editingFile) {
    return (
      <section className="future-workspace">
        <div className="future-editor-top">
          <button className="future-back" onClick={() => setEditingFile(null)}><ArrowLeft size={15} /> BACK TO {currentFolder?.name ?? "SPACE"}</button>
          <div className="future-editor-actions">
            <button className="future-action" onClick={saveFile}><Save size={15} /> SAVE</button>
            <button className="future-action" onClick={() => setEditingFile(null)}><X size={15} /> DISCARD</button>
          </div>
        </div>
        <input className="future-title-input" value={editingFile.title} onChange={(e) => setEditingFile({ ...editingFile, title: e.target.value })} aria-label="File title" />
        <textarea className="future-text-editor" value={editingFile.content} onChange={(e) => setEditingFile({ ...editingFile, content: e.target.value })} placeholder="Write the thought you want to leave here…" />
      </section>
    );
  }

  return (
    <section className="future-workspace">
      {activeFolder ? (
        <>
          <div className="future-toolbar">
            <button className="future-back" onClick={() => setActiveFolder(null)}><ArrowLeft size={15} /> ALL FOLDERS</button>
            <div className="future-toolbar-actions">
              <button className="future-action" onClick={() => { setFileKind("text"); setCreatingFile(true); }}><Plus size={15} /> ADD THOUGHT</button>
              <button className="future-action" onClick={() => uploadRef.current?.click()}><Upload size={15} /> ADD IMAGE / VIDEO</button>
              <input ref={uploadRef} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { addMedia(e.target.files); e.currentTarget.value = ""; }} />
            </div>
          </div>
          <div className="future-folder-heading">
            <Folder size={16} />
            <h2>{currentFolder?.name ?? "FOLDER"}</h2>
            <span>{currentFiles.length} ITEMS</span>
          </div>
          {creatingFile && (
            <div className="future-create-row">
              <input autoFocus value={fileName} onChange={(e) => setFileName(e.target.value)} placeholder="Thought title" onKeyDown={(e) => e.key === "Enter" && createFile()} />
              <button className="future-action" onClick={createFile}>CREATE</button>
              <button className="future-icon" onClick={() => setCreatingFile(false)} aria-label="Cancel"><X size={16} /></button>
            </div>
          )}
          <div className="future-card-grid">
            {currentFiles.map((file) => (
              <article
                className="future-file-card"
                key={file.id}
                draggable
                onDragStart={(e) => e.dataTransfer.setData("text/plain", file.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); void moveFile(e.dataTransfer.getData("text/plain"), file.id); }}
                onClick={() => file.kind === "text" && setEditingFile(file)}
              >
                <button className="future-card-delete" onClick={(e) => { e.stopPropagation(); void deleteFile(file); }} aria-label={`Delete ${file.title}`}><X size={16} /></button>
                {file.kind === "text" ? <FileText size={18} /> : <FileImage size={18} />}
                <strong>{file.title}</strong>
                {file.kind === "text" ? (
                  <p>{file.content || "Empty text file"}</p>
                ) : (
                  <div className="future-card-media">
                    {file.attachments.slice(0, 2).map((item) => <div key={item.id}><MediaPreview item={item} /></div>)}
                    {!file.attachments.length && <Video size={22} />}
                  </div>
                )}
                <small>{file.kind === "text" ? "TEXT" : "MEDIA"}</small>
              </article>
            ))}
            <button className="future-add-card" onClick={() => { setFileKind("text"); setCreatingFile(true); }}><Plus size={20} /><span>ADD THOUGHT</span></button>
          </div>
          {!currentFiles.length && <p className="future-empty">This space is quiet. Add a thought, image or video when you are ready.</p>}
        </>
      ) : (
        <>
          <div className="future-toolbar">
            <span className="future-section-label">YOUR PRIVATE SPACES</span>
            <button className="future-action" onClick={() => setCreatingFolder(true)}><FolderPlus size={16} /> ADD FOLDER</button>
          </div>
          {creatingFolder && (
            <div className="future-create-row">
              <input autoFocus value={folderName} onChange={(e) => setFolderName(e.target.value)} placeholder="Space name" onKeyDown={(e) => e.key === "Enter" && createFolder()} />
              <button className="future-action" onClick={createFolder}>CREATE</button>
              <button className="future-icon" onClick={() => setCreatingFolder(false)} aria-label="Cancel"><X size={16} /></button>
            </div>
          )}
          <div className="future-folder-grid">
            {folders.map((folder) => (
              <article className="future-folder-card" key={folder.id}>
                <button className="future-card-delete" onClick={() => void removeFolder(folder)} aria-label={`Delete ${folder.name}`}><X size={16} /></button>
                <button className="future-folder-open" onClick={() => setActiveFolder(folder.id)}>
                  <Folder size={21} />
                  <strong>{folder.name}</strong>
                  <small>{files.filter((file) => file.folderId === folder.id).length} ITEMS</small>
                </button>
              </article>
            ))}
          </div>
          {!folders.length && !creatingFolder && <p className="future-empty">Your private space is waiting. Create a space for a thought, reflection or question.</p>}
        </>
      )}
      {error && <p className="future-error" role="alert">{error}</p>}
    </section>
  );
}
