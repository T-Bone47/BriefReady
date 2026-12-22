import type { AnalysisResult, RequirementItem } from '../types/brief';

// Prefer the selected quote if it overlaps a wider span in the same message.
export function sourceSegments({ originalRequest, requirements }: AnalysisResult, active?: string) {
  const spans = requirements.filter((r) => r.span && r.guardVerified);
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
