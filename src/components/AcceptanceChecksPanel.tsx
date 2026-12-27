import { inspectReview } from '../../server/src/intelligence.js';
import { useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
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
  print, statusFilter, setStatusFilter,
  checks,
  onChangeChecks,
  copy,
  notify,
}: Props) {
  const [newDeliverable, setNewDeliverable] = useState('');
  const [newExpected, setNewExpected] = useState('');

  const stats = acceptanceSummary(checks);
  const visible = checks.filter((c) => statusFilter === 'all' || c.status === statusFilter);

  function updateCheck(id: string, patch: Partial<AcceptanceCheck>) {
    onChangeChecks(
      checks.map((c) => (c.id === id ? {
        ...c, ...patch, editedByUser: true,
        status: patch.deliverable !== undefined || patch.expectedResult !== undefined ? 'pending' : patch.status ?? c.status,
      } : c)),
    );
  }

  function addCustomCheck(e: FormEvent) {
    e.preventDefault();
    const title = newDeliverable.trim();
    if (!title) return;
    const expected =
      newExpected.trim() || 'Reviewed and signed off by both developer and client.';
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
    <div className="r3-panel">
      <div className="row section-heading">
        <div>
          <h2>Acceptance &amp; sign-off checks</h2>
          <p className="r3-subtitle">
            Confirmed deliverables become editable sign-off checks with expected results. Mark each
            check passed, failed, or pending. Handover exports include your notes. For PDF select Save as PDF in the print dialog.
          </p>
        </div>
        <div className="buttons">
          <button type="button" className="primary" disabled={!checks.length} onClick={print}>
            Handover PDF
          </button>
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
          <button
            type="button"
            className="secondary"
            disabled={!checks.length}
            onClick={() => copy(formatHandoverReport(result, checks))}
          >
            <Copy size={15} />
            Copy handover
          </button>
          <button
            type="button"
            className="primary"
            disabled={!checks.length}
            onClick={downloadHandover}
          >
            <Download size={15} />
            Handover .md
          </button>
        </div>
      </div>

      {/* Progress & Status Summary */}
      <div className="r3-acceptance-summary">
        <div className="row">
          <strong>
            {stats.passed} of {stats.total} passed ({stats.percent}%)
          </strong>
          <span className="r3-diff-stats">
            <span className="badge confirmed">{stats.passed} Passed</span>
            <span className="badge missing">{stats.failed} Failed</span>
            <span className="badge unclear">{stats.pending} Pending</span>
          </span>
        </div>
        {stats.total > 0 && (
          <progress
            className="review-progress"
            aria-label="Acceptance check progress"
            max={stats.total}
            value={stats.passed}
          />
        )}
        <p className="r3-hint">
          {stats.total === 0
            ? 'No confirmed deliverables yet. Confirm requirements via Client reply or add a custom sign-off check below.'
            : stats.readyForSignOff && !inspectReview(result).blocked
              ? 'All sign-off checks have passed. Ready to export the final handover report.'
              : stats.readyForSignOff ? 'Resolve the outstanding review checks before sign-off.'
              : `${stats.failed} failed and ${stats.pending} pending checks remain before final sign-off.`}
        </p>
      </div>

      {checks.length > 0 && (
        <div className="filters">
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

      <div className="r3-stack">
        {visible.map((check) => (
          <article key={check.id} id={'test-' + check.id} tabIndex={-1} className={'r3-check-card status-' + check.status}>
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
                <span>Check</span>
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
                    ? 'Outstanding issue details (included in handover report)'
                    : 'Verification notes (optional)'}
                </span>
                <input
                  type="text"
                  value={check.notes}
                  placeholder={
                    check.status === 'failed'
                      ? 'Describe what failed and what must be fixed before sign-off…'
                      : 'Add test browser, screenshot link, or sign-off note…'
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
          placeholder="Add custom deliverable check (e.g., Mobile navigation menu)…"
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
