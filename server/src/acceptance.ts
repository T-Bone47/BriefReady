import type {
  AcceptanceCheck,
  AnalysisResult,
  RequirementItem,
} from './brief.js';

function buildExpectedResult(item: RequirementItem): string {
  const quote = item.calculatedDate ? item.calculatedDate + ' (calculated from “' + item.sourceQuote + '”)' : item.sourceQuote ?? item.text;
  switch (item.category) {
    case 'Budget':
      return 'Confirm the agreed budget and currency against “' + quote + '”.';
    case 'Payment schedule':
      return 'Check the agreed payment milestone against “' + quote + '”.';
    case 'Deliverable':
      return `Delivered “${quote}” is deployed to the agreed staging/live URL and accessible without errors.`;
    case 'Pages & Scope':
      return `Every page named in “${quote}” loads cleanly on desktop and mobile with final navigation links.`;
    case 'Features & Logic':
      return `Confirmed feature “${quote}” completes its primary user flow end-to-end and handles invalid input cleanly.`;
    case 'Visual Direction':
      return `Visual styling aligns with the confirmed reference “${quote}” with consistent typography and spacing.`;
    case 'Content & Assets':
      return `Assets confirmed under “${quote}” are integrated in final quality with no placeholder text or broken media.`;
    case 'Timeline':
      return `Release candidate is handed over for client sign-off on or before “${quote}”.`;
    case 'Technical Constraint':
      return `Build satisfies the confirmed technical requirement “${quote}” on supported browsers/devices.`;
    case 'Definition of Done':
      return `Directly passes the client’s stated sign-off rule: “${quote}”.`;
  }
}

function buildDeliverableTitle(item: RequirementItem): string {
  const quote = item.calculatedDate ? item.calculatedDate + ' (calculated from “' + item.sourceQuote + '”)' : item.sourceQuote ?? item.text;
  switch (item.category) {
    case 'Budget':
    case 'Payment schedule':
      return 'Verify ' + item.category.toLowerCase() + ' · ' + quote;
    case 'Deliverable':
      return `Verify deliverable: ${quote}`;
    case 'Pages & Scope':
      return `Verify pages & scope: ${quote}`;
    case 'Features & Logic':
      return `Verify feature: ${quote}`;
    case 'Visual Direction':
      return `Verify visual direction: ${quote}`;
    case 'Content & Assets':
      return `Verify content handoff: ${quote}`;
    case 'Timeline':
      return `Verify milestone delivery: ${quote}`;
    case 'Technical Constraint':
      return `Verify technical requirement: ${quote}`;
    case 'Definition of Done':
      return `Verify stated sign-off rule`;
  }
}

/**
 * Generates editable acceptance sign-off checks strictly from confirmed,
 * Quote-Guard-verified deliverables (including accepted client replies).
 */
export function generateAcceptanceChecks(result: AnalysisResult): AcceptanceCheck[] {
  const confirmed = result.requirements.filter(
    (r) => r.status === 'confirmed' && r.guardVerified && r.span && r.sourceQuote,
  );

  const seen = new Set<string>();
  const checks: AcceptanceCheck[] = [];

  for (const item of confirmed) {
    const dedupeKey = item.category + '::' + item.sourceQuote!.trim().toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    checks.push({
      id: 'acc-' + item.id,
      category: item.category,
      deliverable: buildDeliverableTitle(item),
      sourceQuote: item.sourceQuote,
      sourceOrigin: item.sourceOrigin ?? 'request',
      expectedResult: buildExpectedResult(item),
      status: 'pending',
      notes: '',
    });
  }

  return checks;
}

/**
 * Syncs newly confirmed requirements (e.g., after accepting a client reply)
 * into the existing acceptance check list without overwriting reviewer statuses or edits.
 */
export function syncAcceptanceChecks(
  existing: AcceptanceCheck[],
  updatedResult: AnalysisResult,
): AcceptanceCheck[] {
  const fresh = generateAcceptanceChecks(updatedResult);
  const byQuote = new Map<string, AcceptanceCheck>();
  for (const check of existing) {
    if (check.sourceQuote) {
      byQuote.set(check.category + '::' + check.sourceQuote.trim().toLowerCase(), check);
    }
  }

  const merged: AcceptanceCheck[] = [];
  const usedIds = new Set<string>();

  for (const candidate of fresh) {
    const key = candidate.category + '::' + (candidate.sourceQuote ?? '').trim().toLowerCase();
    const prev = byQuote.get(key);
    if (prev && !(candidate.category === 'Timeline' && prev.id !== candidate.id && candidate.deliverable !== prev.deliverable)) {
      merged.push({ ...prev, id: candidate.id, sourceOrigin: candidate.sourceOrigin });
      usedIds.add(prev.id);
    } else {
      merged.push(candidate);
      usedIds.add(candidate.id);
    }
  }

  // Keep custom checks or user-edited checks that were added manually
  for (const check of existing) {
    if (!usedIds.has(check.id) && !check.sourceQuote) {
      merged.push(check);
    }
  }

  return merged;
}

export function acceptanceSummary(checks: AcceptanceCheck[]) {
  const total = checks.length;
  const passed = checks.filter((c) => c.status === 'passed').length;
  const failed = checks.filter((c) => c.status === 'failed').length;
  const pending = checks.filter((c) => c.status === 'pending').length;
  const percent = total === 0 ? 0 : Math.round((passed / total) * 100);
  const readyForSignOff = total > 0 && failed === 0 && pending === 0;
  return { total, passed, failed, pending, percent, readyForSignOff };
}
