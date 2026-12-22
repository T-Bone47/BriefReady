export type RequirementStatus = 'confirmed' | 'unclear' | 'missing' | 'excluded';

export type RequirementCategory =
  | 'Deliverable'
  | 'Pages & Scope'
  | 'Features & Logic'
  | 'Visual Direction'
  | 'Content & Assets'
  | 'Timeline'
  | 'Technical Constraint'
  | 'Definition of Done';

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
  priority: 'high' | 'normal';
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

export type EngineMode =
  | 'live-gemini-api'
  | 'live-openai-api'
  | 'live-anthropic-api'
  | 'live-groq-api'
  | 'server-deterministic'
  | 'local-deterministic';

export interface AnalysisResult {
  projectTitle?: string;
  requestId: string;
  originalRequest: string;
  analyzedAt: string;
  engineMode: EngineMode;
  fallback?: string;
  summaryLine: string;
  requirements: RequirementItem[];
  briefFields: BriefField[];
  questions: ClientQuestion[];
  checklist: ChecklistItem[];
  quoteGuardLog: QuoteGuardEntry[];
  quotePassRate: number;
  rejectedQuoteCount: number;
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
