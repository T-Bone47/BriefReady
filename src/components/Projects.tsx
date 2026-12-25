import { useRef, useState } from 'react';
import { FolderOpen, Trash2, X } from 'lucide-react';
import type { AnalysisResult, ScopeComparisonResult } from '../types/brief';

export interface Snapshot {
  id: string;
  updated: number;
  initial: AnalysisResult;
  result: AnalysisResult;
  draftReply: string;
  revisedDraft: string;
  selectedVersion?: string;
  revisions: ScopeComparisonResult[];
  tab: string;
}

const prefix = 'briefready:project:v1:';
export function saveProject(snapshot: Snapshot) {
  localStorage.setItem(prefix + snapshot.id, JSON.stringify(snapshot));
}

function projects() {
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

export function Projects({ open, disabled }: { open: (item: Snapshot) => void; disabled: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<Snapshot[]>([]);
  const [error, setError] = useState('');
  function refresh() {
    try { setItems(projects()); setError(''); }
    catch { setError('Browser storage is unavailable. Check your privacy settings.'); }
  }
  return <>
    <button disabled={disabled} className="project-link" aria-label="Projects" onClick={() => {
      refresh();
      dialog.current?.showModal();
    }}><FolderOpen size={17} /><span>Projects</span></button>
    <dialog ref={dialog} aria-labelledby="projects-title" className="projects">
      <div className="dialog-content">
        <div className="row"><h2 id="projects-title">Saved projects</h2>
          <button className="icon" aria-label="Close projects" onClick={() => dialog.current?.close()}><X /></button>
        </div>
        <p>Saved on this browser only. Enable autosave inside a review to resume it here.</p>
        {error && <p role="alert">{error}</p>}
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
            try { localStorage.removeItem(prefix + item.id); refresh(); }
            catch { setError('Could not delete this project.'); }
          }}><Trash2 size={16} /></button>
        </div>)}
      </div>
    </dialog>
  </>;
}
