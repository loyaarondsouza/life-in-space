import { supabase } from './supabase';
import { openLifeSpaceDB } from './database';

type World = 'past' | 'future' | 'void' | 'kitchen';
type RecordType = 'journal-entry' | 'folder' | 'file' | 'inventory-item' | 'recipe' | 'grocery-item';
const STORE_MAP: { world: World; store: string; type: RecordType }[] = [
  { world: 'past', store: 'journal-entries', type: 'journal-entry' },
  { world: 'future', store: 'future-folders', type: 'folder' },
  { world: 'future', store: 'future-files', type: 'file' },
  { world: 'void', store: 'void-folders', type: 'folder' },
  { world: 'void', store: 'void-files', type: 'file' },
  { world: 'kitchen', store: 'kitchen-inventory', type: 'inventory-item' },
  { world: 'kitchen', store: 'kitchen-recipes', type: 'recipe' },
  { world: 'kitchen', store: 'kitchen-grocery', type: 'grocery-item' },
];

function openDB(): Promise<IDBDatabase> {
  return openLifeSpaceDB();
}
function getAll(db: IDBDatabase, store: string): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, 'readonly').objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function put(db: IDBDatabase, store: string, value: any): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function encodeMedia(userId: string, world: World, recordId: string, list: any[]) {
  const result = [];
  for (const item of list ?? []) {
    if (!item.blob) { result.push(item); continue; }
    const path = `${userId}/${world}/${recordId}/${item.id}-${item.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const { error } = await supabase.storage.from('life-media').upload(path, item.blob, { upsert: true, contentType: item.type || 'application/octet-stream' });
    if (error) throw error;
    const { blob: _blob, ...rest } = item;
    result.push({ ...rest, storagePath: path });
  }
  return result;
}
async function decodeMedia(list: any[]) {
  const result = [];
  for (const item of list ?? []) {
    if (!item.storagePath) { result.push(item); continue; }
    const { data, error } = await supabase.storage.from('life-media').download(item.storagePath);
    if (error || !data) throw error ?? new Error('Could not download media');
    const { storagePath, ...rest } = item;
    result.push({ ...rest, blob: data });
  }
  return result;
}

export async function syncExistingData(): Promise<{ uploaded: number; downloaded: number }> {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) throw userError ?? new Error('Please sign in again.');
  const db = await openDB();
  let uploaded = 0;
  let downloaded = 0;

  for (const config of STORE_MAP) {
    const localRecords = await getAll(db, config.store);
    const { data: remote, error } = await supabase.from('life_records').select('id,payload').eq('world', config.world).eq('record_type', config.type);
    if (error) throw error;
    const remoteById = new Map((remote ?? []).map((row: any) => [row.id, row.payload]));
    const localIds = new Set(localRecords.map((record) => record.id));

    // Existing local data is uploaded only when a matching cloud record does not exist.
    for (const record of localRecords) {
      const cloudId = `${config.world}:${config.type}:${record.id}`;
      if (remoteById.has(cloudId)) continue;
      const payload = { ...record };
      if (config.type === 'journal-entry') payload.media = await encodeMedia(user.id, config.world, record.id, record.media);
      if (config.type === 'file') payload.attachments = await encodeMedia(user.id, config.world, record.id, record.attachments);
      const { error: insertError } = await supabase.from('life_records').insert({ id: cloudId, user_id: user.id, world: config.world, record_type: config.type, payload });
      if (insertError) throw insertError;
      uploaded++;
    }

    // Cloud-only records are restored locally on this device.
    for (const row of remote ?? []) {
      const payload = row.payload as any;
      if (!payload?.id || localIds.has(payload.id)) continue;
      const restored = { ...payload };
      if (config.type === 'journal-entry') restored.media = await decodeMedia(payload.media);
      if (config.type === 'file') restored.attachments = await decodeMedia(payload.attachments);
      await put(db, config.store, restored);
      downloaded++;
    }
  }

  // Planet positions are synchronized as one small user-owned record.
  const positionKey = 'life-in-space-planet-positions';
  const localPositions = localStorage.getItem(positionKey);
  const { data: remotePosition, error: positionError } = await supabase.from('life_records').select('id,payload').eq('id', `${user.id}:universe:planet-position`).maybeSingle();
  if (positionError) throw positionError;
  if (localPositions && !remotePosition) {
    const { error } = await supabase.from('life_records').insert({ id: `${user.id}:universe:planet-position`, user_id: user.id, world: 'future', record_type: 'planet-position', payload: { positions: JSON.parse(localPositions) } });
    if (error) throw error;
    uploaded++;
  } else if (!localPositions && remotePosition?.payload?.positions) {
    localStorage.setItem(positionKey, JSON.stringify(remotePosition.payload.positions));
    downloaded++;
  }
  db.close();
  return { uploaded, downloaded };
}

/** Incremental two-way sync. Local records carry updatedAt; remote rows carry updated_at. */
export async function syncLiveData(): Promise<void> {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) throw userError ?? new Error('Please sign in again.');
  const db = await openDB();
  const baselineKey = `life-in-space-sync-baseline:${user.id}`;
  let baseline: Record<string, string[]> = {};
  try { baseline = JSON.parse(localStorage.getItem(baselineKey) || "{}"); } catch { baseline = {}; }
  try {
    for (const config of STORE_MAP) {
      const localRecords = await getAll(db, config.store);
      const { data: remoteRows, error } = await supabase
        .from('life_records').select('id,payload,updated_at')
        .eq('world', config.world).eq('record_type', config.type);
      if (error) throw error;
      const remoteById = new Map((remoteRows ?? []).map((row: any) => [row.id, row]));
      const localById = new Map(localRecords.map((record: any) => [record.id, record]));
      const seenBefore = new Set(baseline[config.store] ?? []);
      const remotePayloadIds = new Set((remoteRows ?? []).map((row: any) => row.payload?.id).filter(Boolean));

      // Apply cloud deletions on devices that previously knew about the record.
      for (const local of localRecords as any[]) {
        if (seenBefore.has(local.id) && !remotePayloadIds.has(local.id)) {
          const tx = db.transaction(config.store, 'readwrite');
          tx.objectStore(config.store).delete(local.id);
          await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
          localById.delete(local.id);
        }
      }

      // A record that existed in the previous sync baseline but is now absent locally
      // represents a deletion. New devices have an empty baseline and therefore pull safely.
      for (const row of remoteRows ?? []) {
        const payloadId = row.payload?.id;
        if (payloadId && seenBefore.has(payloadId) && !localById.has(payloadId)) {
          const { error: deleteError } = await supabase.from('life_records').delete().eq('id', row.id);
          if (deleteError) throw deleteError;
          remotePayloadIds.delete(payloadId);
        }
      }

      // Pull newer cloud versions first. New remote records are restored on this device.
      for (const row of remoteRows ?? []) {
        const payload = row.payload as any;
        if (!payload?.id) continue;
        const local: any = localById.get(payload.id);
        if (seenBefore.has(payload.id) && !remotePayloadIds.has(payload.id)) {
          if (local) {
            const tx = db.transaction(config.store, 'readwrite');
            tx.objectStore(config.store).delete(payload.id);
            await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
            localById.delete(payload.id);
          }
          continue;
        }
        const remoteTime = Number(payload.updatedAt ?? payload.createdAt ?? new Date(row.updated_at).getTime() ?? 0);
        const localTime = Number(local?.updatedAt ?? local?.createdAt ?? 0);
        if (!local || remoteTime > localTime) {
          const restored = { ...payload };
          if (config.type === 'journal-entry') restored.media = await decodeMedia(payload.media);
          if (config.type === 'file') restored.attachments = await decodeMedia(payload.attachments);
          await put(db, config.store, restored);
          localById.set(payload.id, restored);
        }
      }

      // Push local records newer than their cloud copy.
      for (const record of localById.values() as Iterable<any>) {
        const cloudId = `${config.world}:${config.type}:${record.id}`;
        const remote: any = remoteById.get(cloudId);
        const localTime = Number(record.updatedAt ?? record.createdAt ?? 0);
        const remoteTime = remote ? Number(remote.payload?.updatedAt ?? remote.payload?.createdAt ?? new Date(remote.updated_at).getTime() ?? 0) : 0;
        if (remote && remoteTime >= localTime) continue;
        const payload = { ...record };
        if (config.type === 'journal-entry') payload.media = await encodeMedia(user.id, config.world, record.id, record.media);
        if (config.type === 'file') payload.attachments = await encodeMedia(user.id, config.world, record.id, record.attachments);
        const { error: writeError } = await supabase.from('life_records').upsert({
          id: cloudId, user_id: user.id, world: config.world, record_type: config.type,
          payload, updated_at: new Date().toISOString(),
        });
        if (writeError) throw writeError;
        remotePayloadIds.add(record.id);
      }
      baseline[config.store] = Array.from(new Set([...remotePayloadIds, ...localById.keys()]));
    }
    localStorage.setItem(baselineKey, JSON.stringify(baseline));
  } finally {
    db.close();
  }
}
