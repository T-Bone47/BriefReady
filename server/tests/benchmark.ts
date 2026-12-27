import { readArchive, writeArchive } from '../src/archive.js';
import assert from 'node:assert/strict';
import * as cases from './cases.js';
import { categories, labels } from '../src/audit.js';
import { runDeterministicServerAudit as audit } from '../src/deterministicFallback.js';
import { parseExtraction } from '../src/gemini.js';
import { inspectReview } from '../src/intelligence.js';
import { applyReplyEvidence, matchClientReply } from '../src/replyReview.js';
import { compareScopes } from '../src/scopeCompare.js';
import type { AnalysisResult } from '../src/brief.js';

const sizes = { clear:15, ambiguous:15, missing:15, conflicts:15, revisions:15, informal:10, dependencies:10, fabricated:5,
  replacements:8, shifts:9, unmatched:6, references:6, commercial:10, risks:6, archives:5, approvals:20, conditions:18, commitments:12 };
const seen = new Set<string>();
let failed = 0, matched = 0, expected = 0, predicted = 0, quoted = 0, verified = 0;
let elapsed = 0;
const same = (a: readonly string[], b: readonly string[]) =>
  JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

for (const group of Object.keys(sizes) as (keyof typeof sizes)[]) {
  const rows = cases[group];
  assert.equal(rows.length, sizes[group]);
  let passed = 0;
  for (const [index, row] of rows.entries()) {
    assert(!seen.has(JSON.stringify(row)));
    seen.add(JSON.stringify(row));
    const [text, target, label] = row;
    const start = performance.now();
    let result: AnalysisResult = group === 'fabricated'
      ? parseExtraction(text, JSON.stringify({ requirements: [
          {category:target, status:'confirmed', sourceQuote:label, reason:'Simulated unsupported provider response.'},
        ] }))
      : audit(text);
    let actual: unknown;
    let ok = false;
    if (group === 'approvals' || group === 'conditions' || group === 'commitments') {
      const base = audit('Build a website.');
      const reply = matchClientReply(base, text, 'context');
      const hits = result.requirements.filter(item => item.sourceQuote === target);
      const proposals = reply.proposals.filter(item => item.proposedQuote === target);
      const states = [...hits.map(item => item.status), ...proposals.map(item => item.proposedStatus)];
      for (const proposal of reply.proposals) proposal.decision = 'accepted';
      const applied = applyReplyEvidence(base, [reply]);
      actual = { states, fields: applied.briefFields.filter(f => f.value.includes(target!)).map(f => f.label) };
      ok = !!hits.length && !!proposals.length && states.every(state => state === label) &&
        [result, applied].every(r => r.briefFields.some(f => f.value.includes(target!)) === (label === 'confirmed')) &&
        proposals.every(p => text.slice(p.span.start, p.span.end) === target);
    } else if (group === 'clear') {
      const gold = row.slice(1);
      const facts = result.requirements.filter(r => r.status === 'confirmed')
        .map(r => labels[categories.indexOf(r.category)] + ':' + r.sourceQuote);
      matched += gold.filter(value => facts.some(f => f === value)).length;
      expected += gold.length;
      predicted += facts.length;
      actual = facts;
      ok = same(facts, gold as string[]);
    } else if (group === 'ambiguous' || group === 'informal') {
      const status = label ?? 'unclear';
      const hits = result.requirements.filter(r => r.sourceQuote === target);
      actual = hits.map(r => r.status);
      ok = hits.length > 0 && hits.every(r => r.status === status) &&
        (status === 'confirmed' || !result.requirements.some(r => r.status === 'confirmed' &&
          r.sourceQuote && (r.sourceQuote.includes(target!) || target!.includes(r.sourceQuote))));
    } else if (group === 'missing') {
      ok = result.briefFields.some(f => f.label === target && f.isUnresolved);
    } else if (group === 'conflicts') {
      const record = matchClientReply(result, target!, 'fixture');
      for (const p of record.proposals) p.decision = 'accepted';
      result = applyReplyEvidence(result, [record]);
      const found = (result.conflicts ?? []).filter(c => !c.selected).map(c => c.options[0].category);
      actual = found;
      ok = record.proposals.length > 0 && same(found, label ? [label] : []);
    } else if (group === 'revisions') {
      const diff = compareScopes(result, target!);
      actual = diff.items.map(i => [i.category,i.kind]);
      ok = diff.items.some(i => i.category === label && i.kind === row[3]) &&
        (row[3] !== 'unchanged' || diff.items.every(i => i.kind === 'unchanged'));
    } else if (group === 'dependencies') {
      const children = (result.dependencies ?? []).map(e => e.child);
      actual = children;
      ok = same(children, row.slice(1) as string[]);
    } else if (group === 'commercial') {
      actual = result.briefFields.find(f => f.label === target)?.value;
      ok = actual === label;
    } else if (group !== 'fabricated') {
      const initial = result;
      const record = matchClientReply(result, target!, 'turn');
      const change = record.proposals.find(p => p.change)?.change;
      for (const p of record.proposals) p.decision = 'accepted';
      const applied = () => applyReplyEvidence(initial, [record]);
      result = applied();
      actual = record.unmatched ?? record.impact ?? result.briefFields.map(f => f.sourceHint).filter(Boolean);
      if (group === 'unmatched') {
        ok = !!record.unmatched?.length && inspectReview(result).issues.some(i => i.message.includes('unmatched') && i.critical);
      } else if (group === 'risks') {
        ok = label === 'none' ? !record.impact?.length : !!record.impact?.some(line => line.includes(label!));
        if (label === 'Earlier deadline') ok = ok && result.briefFields[2].value.includes('admin dashboard') &&
          result.briefFields[2].value.includes('Stripe') && !result.briefFields[2].value.includes('Razorpay') &&
          result.briefFields[5].value.includes('2027-01-10') && result.briefFields[8].value === '₹50,000' &&
          !!record.impact?.some(line => line.includes('Budget unchanged')) && result.conflicts?.length === 1;
      } else if (group === 'references') {
        const old = initial.requirements.find(r => r.sourceQuote === label)!;
        if (change?.kind === 'reference' && result.staleChanges?.length && result.briefFields[2].value === initial.briefFields[2].value) {
          change.targetId = old.id;
          change.previous = old.sourceQuote;
          result = applied();
          ok = !!result.retired?.some(r => r.id === old.id) &&
            !result.briefFields[2].value.includes(label!) &&
            applyReplyEvidence(result, []).briefFields[2].value === initial.briefFields[2].value;
        }
      } else if (group === 'archives') {
        const json = writeArchive({id:'local',updated:0,initial,result,draftReply:'draft',revisedDraft:'',
          tab:'Client reply',revisions:[]});
        if (label === 'round trip') {
          const copy = readArchive(json);
          assert.deepEqual(JSON.parse(writeArchive(copy)), JSON.parse(json));
          ok = copy.id !== 'local' && copy.draftReply === 'draft';
        } else {
          const data = JSON.parse(json);
          if (label === 'invalid version') data.version++;
          if (label === 'unexpected key') data.project.apiKey = 'forbidden';
          if (label === 'bad span') data.project.result.replyEvidence[0].proposals[0].span.start++;
          try { readArchive(JSON.stringify(data)); } catch { ok = true; }
        }
      } else if (label === 'review') {
        ok = !change && !!record.unmatched?.length && result.briefFields[5].value === initial.briefFields[5].value &&
          result.briefFields[2].value === initial.briefFields[2].value;
      } else if (group === 'replacements') {
        ok = change?.kind === 'replace' && result.briefFields[2].value === label &&
          applyReplyEvidence(result, []).briefFields[2].value === initial.briefFields[2].value;
      } else if (group === 'shifts') {
        ok = change?.calculatedDate === label && result.briefFields[5].value.startsWith(label!) &&
          result.requirements.some(r => r.calculatedDate === label && r.sourceQuote === change?.instruction);
      }
    } else {
      ok = result.rejectedQuoteCount === 1 && !result.briefFields.some(f => f.value.includes(label!));
    }
    elapsed += performance.now() - start;
    const review = inspectReview(result);
    quoted += review.quoted;
    verified += review.verified;
    if (ok && review.quoted === review.verified) passed++;
    else console.error(group, index + 1, row, 'found', actual);
  }
  console.log(group, passed + '/' + rows.length);
  failed += rows.length - passed;
}
assert.equal(seen.size, 200);
const rate = (n:number, d:number) => n + '/' + d + ' (' + (100*n/d).toFixed(1) + '%)';
console.log('Clear field + quote precision',rate(matched,predicted),'recall',rate(matched,expected));
console.log('Exact active source spans',rate(verified,quoted));
console.log('Scenarios',rate(seen.size-failed,seen.size),'mean local ms/case', (elapsed/seen.size).toFixed(2));
if (failed) process.exitCode = 1;
