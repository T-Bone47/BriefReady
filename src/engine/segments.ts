import type { AnalysisResult, ClientReplyRecord, ReplyProposal, RequirementItem } from '../types/brief';

// Prefer the selected quote if it overlaps a wider span in the same message.
export function sourceSegments({ originalRequest, requirements }: AnalysisResult, active?: string) {
  const spans = requirements.filter(
    (r) => r.span && r.guardVerified && r.sourceOrigin !== 'reply',
  );
  const focus = spans.find((r) => r.id === active)?.span;
  const segments: (string | RequirementItem)[] = [];
  let end = 0;
  for (const item of spans.sort((a, b) => a.span!.start - b.span!.start)) {
    const span = item.span!;
    if (
      span.start < end ||
      (focus && active !== item.id && span.start < focus.end && span.end > focus.start)
    )
      continue;
    segments.push(originalRequest.slice(end, span.start), item);
    end = span.end;
  }
  segments.push(originalRequest.slice(end));
  return segments;
}

export function replySegments(record: ClientReplyRecord, acceptedOnly = false) {
  const candidates = record.proposals.filter(
    (p) => p.span && (!acceptedOnly || p.decision === 'accepted'),
  );
  const segments: (string | ReplyProposal)[] = [];
  let end = 0;
  for (const item of [...candidates].sort((a, b) => a.span.start - b.span.start)) {
    if (item.span.start < end) continue;
    segments.push(record.replyText.slice(end, item.span.start), item);
    end = item.span.end;
  }
  segments.push(record.replyText.slice(end));
  return segments;
}
