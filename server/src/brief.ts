export type RequirementStatus = 'confirmed' | 'unclear' | 'missing' | 'excluded';

export type RequirementCategory =
  | 'Deliverable'
  | 'Pages & Scope'
  | 'Features & Logic'
  | 'Visual Direction'
  | 'Content & Assets'
  | 'Timeline'
  | 'Technical Constraint'
  | 'Definition of Done'
  | 'Budget'
  | 'Payment schedule';

export type EvidenceOrigin = 'request' | 'reply';

export interface QuoteSpan {
  start: number;
  end: number;
}

export interface RequirementItem {
  id: string;
  text: string;
  status: RequirementStatus;
  category: RequirementCategory;
  sourceQuote?: string;
  span?: QuoteSpan;
  reason: string;
  priority?: 'high' | 'normal';
  guardVerified?: boolean;
  editedByUser?: boolean;
  sourceOrigin?: EvidenceOrigin;
  sourceReplyId?: string;
  resolvedByReplyId?: string;
  calculatedDate?: string;
}

export interface BriefField {
  id: string;
  label: string;
  value: string;
  isUnresolved: boolean;
  sourceHint?: string;
  editedByUser?: boolean;
}

export interface ClientQuestion {
  id: string;
  priority: 'high' | 'normal' | 'optional';
  question: string;
  linkedGap: string;
  selected: boolean;
  editedByUser?: boolean;
}

export interface ChecklistItem {
  id: string;
  label: string;
  status: 'ready' | 'blocked';
  checked: boolean;
  note?: string;
  fieldId?: string;
}

export interface QuoteGuardEntry {
  itemId: string;
  claimedQuote: string;
  originalStatus: RequirementStatus;
  finalStatus: RequirementStatus;
  passed: boolean;
  span?: QuoteSpan;
  message: string;
}

// Round 3 — Improvement 1: Client reply review
export type ReplyProposalDecision = 'pending' | 'accepted' | 'rejected';

export interface ReplyProposal {
  id: string;
  questionId: string;
  questionText: string;
  linkedGap: string;
  category: RequirementCategory;
  proposedQuote: string;
  span: QuoteSpan;
  proposedStatus: 'confirmed' | 'unclear' | 'excluded';
  reason: string;
  decision: ReplyProposalDecision;
  change?: {
    kind: 'replace' | 'shift' | 'reference';
    targetId?: string;
    previous?: string;
    calculatedDate?: string;
    instruction: string;
  };
}

export interface ClientReplyRecord {
  id: string;
  replyText: string;
  reviewedAt: string;
  method?: 'hybrid' | 'local';
  context?: string;
  unmatched?: string[];
  reviewedUnmatched?: boolean;
  impact?: string[];
  impactIds?: string[];
  reviewedImpact?: boolean;
  revision?: { removedIds: string[]; decisions: ScopeDiffItem[] };
  proposals: ReplyProposal[];
}

// Round 3 — Improvement 2: Scope comparison
export type ScopeChangeKind = 'added' | 'removed' | 'changed' | 'unchanged';

export interface ScopeQuoteRef {
  quote: string;
  status: RequirementStatus;
  span?: QuoteSpan;
}

export interface ScopeDiffItem {
  id: string;
  category: RequirementCategory;
  label: string;
  kind: ScopeChangeKind;
  decision?: 'approved' | 'rejected';
  isDeadlineChange?: boolean;
  beforeQuotes: ScopeQuoteRef[];
  afterQuotes: ScopeQuoteRef[];
  beforeExcerpt?: string;
  afterExcerpt?: string;
  summary: string;
}

export interface ScopeComparisonResult {
  comparedAt: string;
  baseline?: 'approved' | 'original';
  baselineKey?: string;
  appliedAt?: string;
  originalText: string;
  revisedText: string;
  originalReadiness: number;
  revisedReadiness: number;
  deadlineChanged: boolean;
  addedCount: number;
  removedCount: number;
  changedCount: number;
  unchangedCount: number;
  items: ScopeDiffItem[];
}

// Round 3 — Improvement 3: Acceptance checks
export type AcceptanceStatus = 'pending' | 'passed' | 'failed';

export interface AcceptanceCheck {
  id: string;
  category: RequirementCategory;
  deliverable: string;
  sourceQuote?: string;
  sourceOrigin?: EvidenceOrigin;
  expectedResult: string;
  status: AcceptanceStatus;
  notes: string;
  editedByUser?: boolean;
}

export type EngineMode =
  | 'live-gemini-api'
  | 'live-openai-api'
  | 'live-anthropic-api'
  | 'live-groq-api'
  | 'server-deterministic'
  | 'local-deterministic';

// Private planning data. Never pass these values to extraction or Quote Guard.
export interface ReviewerNote {
  text: string;
  startDate?: string;
  category?: RequirementCategory;
  mode?: 'working' | 'calendar';
  stage?: 'awaiting' | 'rejected';
  since?: string;
}

export interface ProposalEvent {
  key: string;
  category: RequirementCategory;
  at: string;
  action: string;
  detail: string;
  previous?: ReviewerNote;
}

export interface AnalysisResult {
  reviewerNotes?: Record<string, ReviewerNote>;
  proposalEvents?: ProposalEvent[];
  projectTitle?: string;
  dependencies?: { key: string; parent: string; child: string; id: string; decision?: 'keep' | 'drop' }[];
  dependencyChoices?: Record<string, 'keep' | 'drop'>;
  staleChanges?: string[];
  hybrid?: { added: number; reviewed: number };
  requestId: string;
  originalRequest: string;
  analyzedAt: string;
  engineMode: EngineMode;
  fallback?: string;
  summaryLine: string;
  requirements: RequirementItem[];
  briefFields: BriefField[];
  questions: ClientQuestion[];
  answeredQuestions?: ClientQuestion[];
  checklist: ChecklistItem[];
  quoteGuardLog: QuoteGuardEntry[];
  quotePassRate: number;
  rejectedQuoteCount: number;
  replyEvidence?: ClientReplyRecord[];
  originalEvidence?: RequirementItem[];
  choices?: Record<string, string>;
  conflicts?: { key: string; options: RequirementItem[]; selected?: string }[];
  retired?: RequirementItem[];
  acceptanceChecks?: AcceptanceCheck[];
}

export interface BackendHealth {
  reachable: boolean;
  geminiConfigured: boolean;
  modeLabel: string;
  endpoint: string | null;
  checkedAt: string;
}

export interface QaSimulationFlags {
  simulateFailure: boolean;
  simulateHallucinatedQuote: boolean;
}
