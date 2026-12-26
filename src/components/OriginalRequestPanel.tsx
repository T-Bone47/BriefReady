import { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  ShieldCheck,
  CheckCircle2,
  Circle,
  ChevronDown,
  ArrowUpRight,
} from 'lucide-react';
import { replySegments, sourceSegments } from '../engine/segments';
import type { AnalysisResult } from '../types/brief';
import { readiness } from '../../server/src/audit';

interface Props {
  result: AnalysisResult;
  trace: string;
  active: string;
  select: (id: string) => void;
  copy: (s: string) => void;
}

export function OriginalRequestPanel({ result, active, trace, select, copy }: Props) {
  const [plain, setPlain] = useState(false);
  const [expanded, setExpanded] = useState(() => window.matchMedia('(min-width: 901px)').matches);
  const source = useRef<HTMLDivElement>(null);
  const [fullText, setFullText] = useState(false);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const el = source.current;
    if (!el || fullText) return;
    const observer = new ResizeObserver(() => setOverflows(el.scrollHeight > el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [fullText, plain, result, active]);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 901px)');
    const resize = () => setExpanded(query.matches);
    query.addEventListener('change', resize);
    return () => query.removeEventListener('change', resize);
  }, []);
  useEffect(() => {
    if (!active) return;
    setPlain(false);
    setFullText(false);
    const frame = requestAnimationFrame(() => {
      const container = source.current;
      const button = container?.querySelector<HTMLButtonElement>('[aria-pressed=true]');
      if (container && button)
        container.scrollTop = button.offsetTop - (container.clientHeight - button.offsetHeight) / 2;
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);
  const { originalRequest, quoteGuardLog, rejectedQuoteCount } = result;
  const inspected = result.requirements.find((r) => r.id === active);
  const segments = sourceSegments(result, trace || active);
  useEffect(() => {
    const el = source.current;
    const target = el?.querySelector<HTMLElement>('[data-trace=true]');
    if (!el || !target || fullText) return;
    const previous = el.scrollTop;
    el.scrollTop = target.offsetTop - (el.clientHeight - target.offsetHeight) / 2;
    return () => {
      el.scrollTop = previous;
    };
  }, [trace, fullText]);
  const { rows: tracked, settled, percent, recommendation } = readiness(result);
  return (
    <aside className="sheet source">
      <div className="row">
        <h2>Original client request</h2>
        <div className="buttons">
          <button
            className="icon"
            aria-label="Toggle highlights"
            aria-pressed={!plain}
            onClick={() => setPlain(!plain)}
          >
            {plain ? <EyeOff /> : <Eye />}
          </button>
          <button className="icon" aria-label="Copy request" onClick={() => copy(originalRequest)}>
            <Copy />
          </button>
        </div>
      </div>
      <div ref={source} id="source-text" className={fullText ? 'source-text full' : 'source-text'}>
        {plain
          ? originalRequest
          : segments.map((s, i) =>
              typeof s === 'string' ? (
                s
              ) : (
                <button
                  key={i}
                  data-trace={trace === s.id}
                  aria-pressed={active === s.id}
                  className={s.status}
                  onClick={() => select(s.id)}
                >
                  {s.sourceQuote}
                </button>
              ),
            )}
      </div>
      {(overflows || fullText) && (
        <button
          className="expand-source"
          aria-controls="source-text"
          aria-expanded={fullText}
          onClick={() => {
            if (fullText) source.current?.scrollIntoView({ block: 'start' });
            setFullText(!fullText);
          }}
        >
          {fullText ? 'Show less' : 'Show full request'}
          <ChevronDown size={16} />
        </button>
      )}
      {(result.replyEvidence ?? []).some((rec) =>
        rec.proposals.some((p) => p.decision === 'accepted'),
      ) && (
        <div className="reply-evidence-box">
          <h3>Follow-up evidence</h3>
          {(result.replyEvidence ?? [])
            .filter((rec) => rec.proposals.some((p) => p.decision === 'accepted'))
            .map((rec) => (
              <div key={rec.id} className="reply-evidence-text">
                <small>{rec.revision ? 'Revision' : 'Reply'} · Active quotes highlighted</small>
                <p>
                  {replySegments({ ...rec, proposals: rec.proposals.filter(p =>
                    result.requirements.some(r => r.id === 'reply-req-' + p.id)) }, true).map((seg, i) =>
                    typeof seg === 'string' ? (
                      seg
                    ) : (
                      <button
                        key={seg.id + '-' + i}
                        type="button"
                        className={seg.proposedStatus}
                        onClick={() => select('reply-req-' + seg.id)}
                        title={`Accepted from client reply · ${seg.linkedGap}`}
                      >
                        {seg.proposedQuote}
                      </button>
                    ),
                  )}
                </p>
              </div>
            ))}
        </div>
      )}
      <div className={inspected ? 'inspector' : 'inspector empty'}>
        <h3>Evidence span inspector</h3>
        {inspected ? (
          <div>
            <div className="row">
              <b className={'badge ' + inspected.status}>
                {inspected.guardVerified === false ? 'Blocked' : inspected.status} · {inspected.category}
              </b>
              {inspected.span && (
                <span>
                  {inspected.sourceOrigin === 'reply' ? 'Reply chars ' : 'Chars '}
                  {inspected.span.start + 1}–{inspected.span.end}
                </span>
              )}
            </div>
            {inspected.sourceQuote && <blockquote>“{inspected.sourceQuote}”</blockquote>}
            <p>{inspected.reason}</p>
          </div>
        ) : (
          <p>Choose a highlight or an evidence card to inspect the wording.</p>
        )}
      </div>
      <details open={rejectedQuoteCount > 0} className="guard">
        <summary>
          <ShieldCheck size={18} />
          {quoteGuardLog.length
            ? quoteGuardLog.length -
              rejectedQuoteCount +
              ' of ' +
              quoteGuardLog.length +
              ' quotes matched'
            : 'No quotes to verify'}
        </summary>
        <p>Quote Guard checks exact wording. Review each interpretation before sharing.</p>
        {quoteGuardLog.map((l) => (
          <button
            key={l.itemId}
            className={'log-entry ' + (l.passed ? '' : 'error')}
            onClick={() => select(l.itemId)}
          >
            <span>
              <b>{l.passed ? 'Matched' : 'Blocked'}</b> “{l.claimedQuote}”{' '}
              {l.span && '· characters ' + (l.span.start + 1) + '–' + l.span.end}
            </span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </button>
        ))}
      </details>
      <div className="decisions">
        <button
          className="decision-heading"
          aria-expanded={expanded}
          aria-controls="decision-list"
          onClick={() => setExpanded(!expanded)}
        >
          <b>Project readiness</b>
          <span>
            <strong>{percent}%</strong>
          </span>
          <ChevronDown size={16} />
        </button>
        <div className="decision-meter" aria-hidden="true">
          {tracked.map((d, i) => (
            <i key={d.name} className={i < settled ? 'filled' : ''} />
          ))}
        </div>
        <p className="readiness-summary">
          {settled} of {tracked.length} decisions confirmed. {recommendation}
        </p>
        <div id="decision-list" hidden={!expanded}>
          {tracked.map((d) => (
            <button
              className="decision-row"
              key={d.name}
              disabled={!d.id}
              onClick={() => d.id && select(d.id)}
              title={'View evidence for ' + d.name}
            >
              {d.state === 'Confirmed' ? (
                <CheckCircle2 size={16} aria-label="Specified" />
              ) : (
                <Circle size={15} aria-label="Open" />
              )}
              {d.name}
              <span className={'decision-status ' + d.state.toLowerCase()}>{d.state}</span>
              <ArrowUpRight size={15} aria-hidden="true" />
            </button>
          ))}
          <small>
            Each confirmed decision verified in the original request or an accepted client reply counts for 20%. Manual edits and checklist ticks do not inflate this score.
          </small>
        </div>
      </div>
    </aside>
  );
}
