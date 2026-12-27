import type { ReactNode } from 'react';
import type { AnalysisResult } from '../types/brief';
import { exclusions, reportName } from '../engine/export';

type Project = { result: AnalysisResult };

export function reportDate(value: string | Date = new Date()) {
  return new Date(value).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function ReportHeader({ result, kind }: Project & { kind: string }) {
  return (
    <div className="pdf-header">
      <div className="print-head">
        <b>
          <span className="pdf-logo">B</span>BriefReady
        </b>
        <span>
          {result.requestId} · {reportDate()}
        </span>
      </div>
      <div className="pdf-kind">{kind}</div>
      <h1>{reportName(result)}</h1>
    </div>
  );
}

export function Summary({
  metric,
  label,
  title,
  children,
  attention = false,
}: {
  metric: string | number;
  label: string;
  title: string;
  children: ReactNode;
  attention?: boolean;
}) {
  return (
    <div className="pdf-summary" data-attention={attention}>
      <div className="pdf-metric">
        <strong>{metric}</strong>
        <small>{label}</small>
      </div>
      <div>
        <b>{title}</b>
        {children}
      </div>
    </div>
  );
}

export function ScopeFields({ result }: Project) {
  const fields = result.briefFields.filter((f) => f.sourceHint || f.editedByUser);
  return (
    <>
      <h2>Scope for review</h2>
      {!fields.length && <p>No confirmed scope yet.</p>}
      {fields.map((f) => (
        <div className="pdf-row" key={f.id}>
          <b>{f.label}</b>
          <div className="pdf-text">
            {f.value.trim() || 'To be confirmed'}
            {f.editedByUser && <small>Edited wording · confirm with the client</small>}
            {f.isUnresolved && <small>Partial · clarification needed</small>}
          </div>
        </div>
      ))}
    </>
  );
}

export function ExcludedScope({ result, showEmpty = false }: Project & { showEmpty?: boolean }) {
  const items = exclusions(result).filter((item) => !item.resolvedByReplyId);
  if (!items.length && !showEmpty) return null;
  return (
    <>
      <h2>Outside this scope</h2>
      {items.length ? (
        items.map((item) => (
          <p className="pdf-quote" key={item.id}>
            “{item.sourceQuote}”
          </p>
        ))
      ) : (
        <p>No explicit exclusions recorded.</p>
      )}
    </>
  );
}

export function ResponseLines({ comment, signature }: { comment: string; signature: string }) {
  return (
    <>
      <div className="sign-line">{comment}</div>
      <div className="sign-grid">
        <div className="sign-line">Client name</div>
        <div className="sign-line">{signature}</div>
      </div>
    </>
  );
}
