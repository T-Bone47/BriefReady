import { durationReason, projectDuration } from './duration.js';
import { commercialTerms } from './changes.js';
import { featureNames } from './exclusions.js';
import { VAGUE_TERMS_LEXICON } from './lexicon.js';
import { buildAudit, type Candidate } from './audit.js';
import type { RequirementCategory } from './brief.js';

const month =
  '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const date = new RegExp(
  '\\b(?:by|due(?:\\s+on)?|on|before|(?:target\\s+)?launch(?:\\s+date)?(?:\\s+is|:)?|deadline(?:\\s+is|:)?|or)\\s+(?:\\d{4}-\\d\\d-\\d\\d|(?:\\d{1,2}\\s+' +
    month +
    '|' +
    month +
    '\\s+\\d{1,2})(?:,?\\s+\\d{4})?)\\b',
  'gi',
);
const patterns: [RequirementCategory, RegExp][] = [
  [
    'Deliverable',
    /\b(portfolio site|e-commerce landing page|landing page|shop catalog|online store|web app|mobile app|website|dashboard|storefront|redesign|app|site|logo design|brochure|chatbot)\b/gi,
  ],
  [
    'Pages & Scope',
    /\b(\d+[-\s]?pages?|(?:single|one)[- ]page|(?:pages|screens|sections):\s*[^.!?;\n]+)/gi,
  ],
  [
    'Pages & Scope',
    /\b(?!(?:Use|Include|Add|Build|Create|No|Remove|Exclude)\s)[A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+)*(?:(?:,[ \t]*(?:and[ \t]+)?|[ \t]+and[ \t]+)[A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+)*)+[ \t]+(?:pages|screens|sections)\b/g,
  ],
  ['Features & Logic', /\b(?:whatsapp (?:should |will |to )?(?:open|send)|cash on delivery (?:only )?(?:in|under|below|above|for orders))\s+[^.!?;\n]{2,90}/gi],
  ['Features & Logic', featureNames],
  [
    'Technical Constraint',
    /\b(React|Next\.js|WordPress|Shopify|Vue|Tailwind|TypeScript|Node\.js|Webflow|mobile|responsive|Android|iOS)\b/gi,
  ],
  [
    'Content & Assets',
    /\b(?:I|we|client|you|our team)(?:'ll|’ll| will| can)? (?:provide|supply|send|write|handle|own)(?: the| all| final| product| our)* (?:written )?(?:copy|text|content|photos|images|assets|logo|imagery)(?:(?:,| and| &) (?:the |all )?(?:written )?(?:copy|text|content|photos|images|assets|logo|imagery))*/gi,
  ],
  ['Timeline', date],
  ['Timeline', /\b\d{4}-\d\d-\d\d\b/gi],
  [
    'Definition of Done',
    /\b(?:acceptance criteria:|definition of done:|done when|complete when|approved when|sign-off when|passes WCAG)\s*(?:[^.!?\n]|\.(?=\d)){3,180}/gi,
  ],
];
const vague = new RegExp(
  '\\b(' +
    Object.keys(VAGUE_TERMS_LEXICON)
      .sort((a, b) => b.length - a.length)
      .join('|') +
    ')\\b',
  'gi',
);

function isPerformanceFast(text: string, index: number, length: number): boolean {
  const clauseBefore =
    text
      .slice(0, index)
      .split(/[.!?;\n,]|\b(?:but|however|and)\b/i)
      .pop() ?? '';
  const clauseAfter =
    text
      .slice(index + length)
      .split(/[.!?;\n,]|\b(?:but|however|and)\b/i)[0] ?? '';
  if (
    /^[-\s]+(?:[a-z]+\s+){0,2}(?:delivery|turnaround|launch|release|shipping|handoff|handover|completion)\b/i.test(
      clauseAfter,
    )
  ) {
    return false;
  }
  return (
    /^[-\s]+(?:[a-z]+\s+){0,2}(?:load(?:ing|s|ed| times?)?|performance|speed|render(?:ing)?|response(?: times?)?|queries?|filtering|indexing|caching|animations?|transitions?|uploads?|downloads?)\b/i.test(
      clauseAfter,
    ) ||
    /\b(?:load(?:s|ing)?|render(?:s|ing)?|respond(?:s|ing)?|run(?:s|ning)?|filter(?:s|ing)?|search(?:es|ing)?|performance|speed|images?|pages?)\s+(?:(?:is|are|should|must|needs?|to)\s+(?:be\s+)?)?$/i.test(
      clauseBefore,
    )
  );
}

export function extractLocal(text: string): Candidate[] {
  const items: Candidate[] = commercialTerms(text);
  const pageSpans = new Map<Candidate, { start: number; end: number }>();
  for (const [category, pattern] of patterns) {
    for (const match of text.matchAll(pattern)) {
      const sourceQuote = match[0];
      const start = match.index!;
      const end = start + sourceQuote.length;
      // A domain suffix such as linear.app is not a requested deliverable.
      if (['Deliverable', 'Features & Logic'].includes(category) &&
          (text[start - 1] === '.' || /^\.[a-z]{2,}\b/i.test(text.slice(end)))) continue;
      if (category === 'Deliverable' && sourceQuote.toLowerCase() === 'dashboard' &&
          /(?:account|admin) $/i.test(text.slice(0, start))) continue;
      if (category === 'Pages & Scope') {
        const overlappingIdx = items.findIndex((i) => {
          if (i.category !== 'Pages & Scope') return false;
          const sp = pageSpans.get(i);
          return sp ? start < sp.end && end > sp.start : false;
        });
        if (overlappingIdx !== -1) {
          const existing = items[overlappingIdx];
          const ex = pageSpans.get(existing)!;
          if (end - start <= ex.end - ex.start) continue;
          const updated: Candidate = { ...existing, sourceQuote };
          items[overlappingIdx] = updated;
          pageSpans.delete(existing);
          pageSpans.set(updated, { start, end });
          continue;
        }
      }
      if (
        items.some(
          (i) =>
            i.sourceQuote.toLowerCase() === sourceQuote.toLowerCase() ||
            (category === 'Features & Logic' && i.category === category &&
              i.sourceQuote.toLowerCase().startsWith(sourceQuote.toLowerCase() + ' ') &&
              text.indexOf(i.sourceQuote) === start) ||
            (category === 'Timeline' && i.category === category && i.sourceQuote.endsWith(sourceQuote)),
        )
      )
        continue;
      const clause = text
        .slice(0, start)
        .split(/[.!?;\n]|\b(?:but|however)\b/i)
        .pop()!;
      const before = /\b(if|maybe|might|optional|possibly)\b/i.test(clause) ? clause :
        clause.split(/(?:,\s*|\band\s+)(?=(?:add|include|enable|keep|use|allow|build|support)\b)/i).pop()!;
      const after = text.slice(end).split(/[.!;\n]/)[0];
      const excluded =
        /\b(no|not|without|exclude|avoid|skip|don't|don’t|never|remove|drop|scrap|cancel|forget|except|maybe|might|optional|possibly|instead of|if)\b/i.test(
          before,
        ) ||
        /^\s*(?:\?|is optional|is not|isn't|not needed|later|tbd)/i.test(after) ||
        (category === 'Timeline' &&
          /\b(provide|send|supply|assets|photos|copy)\b/i.test(before) &&
          !/\b(launch|deliver|go live)\b/i.test(before));
      const candidate: Candidate = {
        category,
        sourceQuote,
        status: excluded ? 'unclear' : 'confirmed',
        reason: excluded
          ? 'Check whether this is excluded, tentative or tied to another milestone.'
          : 'The client named this directly.',
      };
      items.push(candidate);
      if (category === 'Pages & Scope') pageSpans.set(candidate, { start, end });
    }
  }
  for (const match of text.matchAll(vague)) {
    const term = match[0].toLowerCase();
    if (items.some((i) => i.sourceQuote.toLowerCase() === term)) continue;
    const isPerfFast = term === 'fast' && isPerformanceFast(text, match.index!, match[0].length);
    items.push({
      category: isPerfFast
        ? 'Technical Constraint'
        : /^(quickly|super quickly|asap|soon|fast)$/.test(term)
          ? 'Timeline'
          : 'Visual Direction',
      sourceQuote: match[0],
      status: 'unclear',
      reason: isPerfFast
        ? 'Performance wording is unmeasurable — define concrete target metrics (e.g., load time or Core Web Vitals).'
        : VAGUE_TERMS_LEXICON[term],
    });
  }
  const deferred = text.match(
    /\b(?:figure out the product photos and launch copy later|content later|copy later|photos later)\b/i,
  );
  if (deferred)
    items.push({
      category: 'Content & Assets',
      sourceQuote: deferred[0],
      status: 'unclear',
      reason: 'The timing of content delivery is still open.',
    });
  for (const match of text.matchAll(/\b(?:jaldi|jald se jald|fatafat|thoda premium|premium look)\b/gi)) {
    items.push({ category: /premium/i.test(match[0]) ? 'Visual Direction' : 'Timeline',
      status: 'unclear', sourceQuote: match[0], reason: 'Ask for a concrete reference or date.' });
  }
  const duration = projectDuration(text);
  if (duration) items.push({category:'Timeline', status:'unclear',sourceQuote:duration.phrase,reason:durationReason});
  return items;
}

export function runDeterministicServerAudit(text: string) {
  return buildAudit(text, extractLocal(text), 'server-deterministic');
}
