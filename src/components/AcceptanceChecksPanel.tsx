import { inspectReview } from '../../server/src/intelligence.js';
import { useDisclosure } from './useDisclosure';
import { useState, type ReactNode, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  ChevronDown,
  Printer,
  Copy,
  Download,
  Plus,
  RefreshCw,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { AcceptanceCheck, AcceptanceStatus, AnalysisResult } from '../types/brief';
import { acceptanceSummary, syncAcceptanceChecks } from '../../server/src/acceptance';
import { formatHandoverReport } from '../engine/export';

interface Props {
  trail: ReactNode;
  onInspect: (id: string) => void;
  print: () => void;
  statusFilter: 'all' | AcceptanceStatus;
  setStatusFilter: (filter: 'all' | AcceptanceStatus) => void;
  result: AnalysisResult;
  checks: AcceptanceCheck[];
  onChangeChecks: (next: AcceptanceCheck[]) => void;
  copy: (value: string) => void;
  notify: (msg: string) => void;
}

export function AcceptanceChecksPanel({
  result,
  print,
  trail,
  onInspect,
  statusFilter,
  setStatusFilter,
  checks,
  onChangeChecks,
  copy,
  notify,
}: Props) {
  const [newDeliverable, setNewDeliverable] = useState('');
  const [newExpected, setNewExpected] = useState('');

  const handover = useDisclosure();
  const stats = acceptanceSummary(checks);
  const visible = checks.filter((c) => statusFilter === 'all' || c.status === statusFilter);

  const hidesPending = statusFilter === 'passed' || statusFilter === 'failed';

  function updateCheck(id: string, patch: Partial<AcceptanceCheck>) {
    const needsRetest = patch.deliverable !== undefined || patch.expectedResult !== undefined;
    // Keep the keyed input mounted when the first keystroke invalidates a previous result.
    if (needsRetest && hidesPending) {
      const field = document.activeElement;
      setStatusFilter('all');
      notify('Moved to Pending for retesting. Showing all checks.');
      requestAnimationFrame(() => {
        if (field === document.activeElement) field?.scrollIntoView({ block: 'nearest' });
      });
    }
    onChangeChecks(
      checks.map((c) =>
        c.id === id
          ? {
              ...c,
              ...patch,
              editedByUser: true,
              status: needsRetest ? 'pending' : (patch.status ?? c.status),
            }
          : c,
      ),
    );
  }

  function addCustomCheck(e: FormEvent) {
    e.preventDefault();
    const title = newDeliverable.trim();
    if (!title) return;
    if (hidesPending) setStatusFilter('all');
    const expected = newExpected.trim() || 'Reviewed and signed off by both developer and client.';
    onChangeChecks([
      ...checks,
      {
        id: 'acc-custom-' + crypto.randomUUID(),
        category: 'Definition of Done',
        deliverable: title,
        expectedResult: expected,
        status: 'pending',
        notes: '',
        editedByUser: true,
      },
    ]);
    setNewDeliverable('');
    setNewExpected('');
    notify('Acceptance check added');
  }

  function downloadHandover() {
    const md = formatHandoverReport(result, checks);
    const anchor = document.createElement('a');
    anchor.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown;charset=utf-8' }));
    anchor.download = `BriefReady-Handover-${result.requestId}.md`;
    anchor.click();
    notify('Handover report download requested');
    setTimeout(() => URL.revokeObjectURL(anchor.href), 2000);
  }

  return (
    <div className="r3-panel signoff">
      <div className="signoff-heading">
        <h2>Sign-off checks</h2>
        <div className="signoff-tools">
          <button
            type="button"
            className="secondary"
            title="Pull any newly confirmed deliverables from the brief or client reply"
            onClick={() => {
              const synced = syncAcceptanceChecks(checks, result);
              onChangeChecks(synced);
              notify('Acceptance checks synced with confirmed deliverables');
            }}
          >
            <RefreshCw size={15} />
            Sync
          </button>
          <details ref={handover.ref} className="review-tools handover-tools">
            <summary>
              Export handover <ChevronDown size={15} />
            </summary>
            <div
              className="review-links"
              onClick={(e) => {
                if ((e.target as HTMLElement).closest('button')) handover.close();
              }}
            >
              <p>Includes your verification notes. For a PDF, choose Save as PDF when printing.</p>
              <button type="button" disabled={!checks.length} onClick={print}>
                <Printer size={16} /> Handover PDF
              </button>
              <button type="button" disabled={!checks.length} onClick={downloadHandover}>
                <Download size={16} /> Handover .md
              </button>
              <button
                type="button"
                disabled={!checks.length}
                onClick={() => copy(formatHandoverReport(result, checks))}
              >
                <Copy size={16} /> Copy handover
              </button>
            </div>
          </details>
        </div>
      </div>
      <div className="signoff-progress" role="status">
        {stats.total > 0 ? (
          <>
            <strong>
              {stats.passed} of {stats.total} passed
            </strong>
            <progress
              className="review-progress"
              aria-label="Acceptance check progress"
              max={stats.total}
              value={stats.passed}
            />
            <span>{stats.percent}%</span>
          </>
        ) : (
          <p>Confirm a deliverable in Client reply or add a custom check below.</p>
        )}
        {stats.readyForSignOff && stats.total > 0 && (
          <p>
            {inspectReview(result).blocked
              ? 'Resolve the outstanding review checks before sign-off.'
              : 'All checks passed. The handover report is ready.'}
          </p>
        )}
      </div>
      {trail}
      {checks.length > 0 && (
        <div className="finding-filters" role="group" aria-label="Filter sign-off checks">
          {(
            [
              { key: 'all', label: `All (${stats.total})` },
              { key: 'passed', label: `Passed (${stats.passed})` },
              { key: 'failed', label: `Failed (${stats.failed})` },
              { key: 'pending', label: `Pending (${stats.pending})` },
            ] as Array<{ key: 'all' | AcceptanceStatus; label: string }>
          ).map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-pressed={statusFilter === key}
              onClick={() => setStatusFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {checks.length > 0 && !visible.length && (
        <p role="status">
          No {statusFilter} checks.{' '}
          <button className="back" onClick={() => setStatusFilter('all')}>
            Show all checks
          </button>
        </p>
      )}
      <div className="r3-stack">
        {visible.map((check) => (
          <article
            key={check.id}
            onFocus={() => onInspect(check.id)}
            onPointerDown={() => onInspect(check.id)}
            id={'test-' + check.id}
            tabIndex={-1}
            className={'r3-check-card status-' + check.status}
          >
            <div className="row r3-check-head">
              <div className="r3-check-meta">
                <span className="r3-cat-label">{check.category}</span>
                {check.sourceQuote && (
                  <code className="r3-source-pill">
                    {check.sourceOrigin === 'reply' ? 'Reply: ' : 'Quote: '}“{check.sourceQuote}”
                  </code>
                )}
              </div>
              <div className="r3-status-group" role="group" aria-label="Sign-off status">
                <button
                  type="button"
                  aria-pressed={check.status === 'passed'}
                  className="r3-status-btn passed"
                  disabled={!check.deliverable.trim() || !check.expectedResult.trim()}
                  onClick={() => updateCheck(check.id, { status: 'passed' })}
                >
                  <CheckCircle2 size={14} />
                  Passed
                </button>
                <button
                  type="button"
                  aria-pressed={check.status === 'failed'}
                  className="r3-status-btn failed"
                  onClick={() => updateCheck(check.id, { status: 'failed' })}
                >
                  <XCircle size={14} />
                  Failed
                </button>
                <button
                  type="button"
                  aria-pressed={check.status === 'pending'}
                  className="r3-status-btn pending"
                  onClick={() => updateCheck(check.id, { status: 'pending' })}
                >
                  <Clock size={14} />
                  Pending
                </button>
                <button
                  type="button"
                  className="icon"
                  aria-label="Remove check"
                  onClick={() => onChangeChecks(checks.filter((c) => c.id !== check.id))}
                >
                  <Trash2 />
                </button>
              </div>
            </div>

            <div className="r3-check-fields">
              <label className="field">
                <span>What to verify</span>
                <input
                  type="text"
                  value={check.deliverable}
                  onChange={(e) => updateCheck(check.id, { deliverable: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Expected result</span>
                <textarea
                  rows={2}
                  value={check.expectedResult}
                  onChange={(e) => updateCheck(check.id, { expectedResult: e.target.value })}
                />
              </label>
              <label className="field">
                <span>
                  {check.status === 'failed'
                    ? 'What failed? Include notes for handover.'
                    : 'Verification notes (optional)'}
                </span>
                <input
                  type="text"
                  value={check.notes}
                  placeholder={
                    check.status === 'failed'
                      ? 'What needs to change?'
                      : 'Browser, screenshot link or note'
                  }
                  onChange={(e) => updateCheck(check.id, { notes: e.target.value })}
                />
              </label>
            </div>
          </article>
        ))}
      </div>

      <form className="r3-add-check-form" onSubmit={addCustomCheck}>
        <input
          type="text"
          aria-label="New sign-off check"
          placeholder="New check, e.g. mobile navigation"
          value={newDeliverable}
          onChange={(e) => setNewDeliverable(e.target.value)}
        />
        <input
          type="text"
          aria-label="Expected result"
          placeholder="Expected result for sign-off…"
          value={newExpected}
          onChange={(e) => setNewExpected(e.target.value)}
        />
        <button type="submit" className="primary" disabled={!newDeliverable.trim()}>
          <Plus size={16} />
          Add check
        </button>
      </form>
    </div>
  );
}
