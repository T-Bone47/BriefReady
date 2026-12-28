import { useRef, useState } from 'react';
import { FolderOpen, Trash2, X } from 'lucide-react';
import type { Snapshot as Project } from '../../server/src/archive';

export type Snapshot = Project & { imported?: boolean };

const prefix = 'briefready:project:v1:';
// Browser storage events reach other tabs only. The deleting tab uses onDelete.
export function watchProjectDeletes(forget: (id: string | null) => void) {
  function handleStorage(event: StorageEvent) {
    if (event.newValue !== null || event.storageArea !== localStorage) return;
    if (event.key === null) forget(null);
    else if (event.key.startsWith(prefix)) forget(event.key.slice(prefix.length));
  }
  window.addEventListener('storage', handleStorage);
  return () => window.removeEventListener('storage', handleStorage);
}

export function saveProject(snapshot: Snapshot) {
  localStorage.setItem(prefix + snapshot.id, JSON.stringify(snapshot));
}

export function listProjects(): Snapshot[] {
  const list: Snapshot[] = [];
  for (const key of Object.keys(localStorage).filter(k => k.startsWith(prefix))) {
    try {
      const item: Snapshot = JSON.parse(localStorage.getItem(key) || 'null');
      if (item && prefix + item.id === key && item.result?.requestId && item.initial?.originalRequest &&
          Array.isArray(item.revisions)) list.push(item);
    } catch { /* A damaged entry should not hide other projects. */ }
  }
  return list.sort((a, b) => b.updated - a.updated);
}

export function findSavedProject(idOrRequestId: string): Snapshot | undefined {
  try {
    const all = listProjects();
    return all.find(item => item.id === idOrRequestId || item.result.requestId === idOrRequestId);
  } catch {
    return undefined;
  }
}

export function Projects({ open, disabled, onDelete }: {
  open: (item: Snapshot) => void;
  disabled: boolean;
  onDelete: (id: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Snapshot[]>([]);
  const [error, setError] = useState('');
  function refresh() {
    try { setItems(listProjects()); setError(''); }
    catch { setError('Browser storage is unavailable. Check your privacy settings.'); }
  }
  return <>
    <button disabled={disabled} className="project-link" aria-label="Projects" onClick={() => {
      refresh();
      dialog.current?.showModal();
    }}><FolderOpen size={17} /><span>Projects</span></button>
    <dialog
      ref={dialog}
      aria-labelledby="projects-title"
      className="projects"
      onClick={(e) => {
        if (e.target === dialog.current) dialog.current.close();
      }}
    >
      <div className="dialog-content">
        <div className="row projects-header">
          <h2 id="projects-title">Saved projects</h2>
          <button className="icon" aria-label="Close projects" onClick={() => dialog.current?.close()}><X /></button>
        </div>
        <div className="projects-controls">
          <p>Saved on this browser only. Enable autosave inside a review to resume it here.</p>
          <button className="secondary" disabled={disabled} onClick={() => file.current?.click()}>Import project</button>
          <input type="file" hidden ref={file} accept=".json,application/json" aria-label="Choose project file"
            onChange={async e => {
              const upload = e.target.files?.[0];
              e.target.value = '';
              if (!upload) return;
              try {
                const { readArchive, maxArchiveBytes } = await import('../../server/src/archive');
                if (upload.size > maxArchiveBytes) throw Error('The project exceeds 5 MB.');
                const snapshot = readArchive(await upload.text());
                if (!dialog.current?.open) return;
                dialog.current.close();
                open({...snapshot, imported:true});
              } catch (err) { setError(err instanceof Error ? err.message : 'Unable to read this file.'); }
            }}/>
          <p>Import a BriefReady JSON file up to 5 MB as a new review. Enable autosave to keep the copy.</p>
          {error && <p role="alert">{error}</p>}
        </div>
        <div className="projects-list" role="region" aria-label="Saved project list">
          {!error && !items.length && <p>No saved projects yet.</p>}
          {items.map(item => <div className="saved-row" key={item.id}>
            <button onClick={() => {
              if (disabled) return;
              dialog.current?.close();
              open(item);
            }}>
              <strong>{item.result.projectTitle || item.result.originalRequest.slice(0, 80)}</strong>
              <small>{item.result.requestId} · {new Date(item.updated).toLocaleString()}</small>
            </button>
            <button className="icon" aria-label={'Delete ' + item.result.requestId} onClick={() => {
              if (!confirm('Delete this saved project and its revision history from this browser?')) return;
              try {
                localStorage.removeItem(prefix + item.id);
                onDelete(item.id);
                refresh();
              }
              catch { setError('Could not delete this project.'); }
            }}><Trash2 size={16} /></button>
          </div>)}
        </div>
      </div>
    </dialog>
  </>;
}
