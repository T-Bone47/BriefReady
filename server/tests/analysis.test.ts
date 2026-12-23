import { readiness } from '../src/audit.js';
import { samples } from '../../src/data/specimens.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../src/app.js';
import { runDeterministicServerAudit as audit } from '../src/deterministicFallback.js';
import { auditWithGemini, parseExtraction } from '../src/gemini.js';
import { formatExport } from '../../src/engine/export.js';

const text = 'Build a modern website quickly.';
const item = {
  category: 'Deliverable',
  status: 'confirmed',
  sourceQuote: 'website',
  reason: 'The client asked for a website.',
};
const fixture = JSON.stringify({
  requirements: [item, { ...item, category: 'Features & Logic', sourceQuote: 'Stripe' }],
  briefFields: [{ label: 'Features', value: 'Stripe' }],
});

test('Invalid model quotes and extra model artifacts cannot enter the brief, checklist or export', () => {
  const result = parseExtraction(text, fixture);
  assert.equal(result.rejectedQuoteCount, 1);
  assert.equal(result.briefFields[0].value, 'website');
  assert.equal(result.briefFields[2].value, 'To be confirmed');
  assert(!JSON.stringify(result.checklist).includes('Stripe'));
  assert(!formatExport(result).packet.includes('Stripe'));
  assert.equal(result.requirements.filter((r) => r.status === 'missing').length, 5);
  assert.equal(result.quoteGuardLog[1].claimedQuote, 'Stripe');
});

test('Exact match includes case and handles empty or malformed model responses', () => {
  assert.equal(
    parseExtraction(text, JSON.stringify({ requirements: [{ ...item, sourceQuote: 'Website' }] }))
      .rejectedQuoteCount,
    1,
  );
  for (const data of [
    '',
    'null',
    '{"requirements":[]}',
    JSON.stringify({ requirements: [{ ...item, status: 'likely' }] }),
  ]) {
    assert.throws(() => parseExtraction(text, data));
  }
});

test('Partial ownership, excluded features and conflicting dates stay open', () => {
  const result = audit(
    'Create a website without login by 12 June or by 17 June. I will provide images.',
  );
  for (const index of [2, 4, 5]) assert(result.briefFields[index].isUnresolved);
  assert.equal(result.briefFields[5].value, 'To be confirmed');
  assert.equal(result.briefFields[2].value, 'To be confirmed');
  assert.equal(result.briefFields[4].value, 'I will provide images');
  const negated = parseExtraction(
    'Build a website without login.',
    JSON.stringify({ requirements: [{ ...item, category: 'Features & Logic', sourceQuote: 'login' }] }),
  );
  assert.equal(negated.briefFields[2].value, 'To be confirmed');
});

test('Multiple features survive and ambiguity phrases are not counted twice', () => {
  const result = audit('Make a web app with login and checkout super quickly.');
  assert.equal(result.briefFields[2].value, 'login · checkout');
  assert.equal(result.requirements.filter((r) => r.status === 'unclear').length, 1);
});

test('Report respects edits, unchecked questions and checklist state', () => {
  const result = audit(text);
  for (const q of result.questions) q.selected = false;
  result.briefFields[0].value = 'Custom project';
  result.checklist[0].checked = true;
  const { packet, questions } = formatExport(result);
  assert(!questions);
  assert(!packet.includes('Questions for the client'));
  assert(packet.includes('Custom project'));
  assert(packet.includes('[x]'));
});

test('The SDK sends the model a JSON schema and parses its reply without calling Google', async (t) => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url: RequestInfo | URL, options?: RequestInit) => {
    const req = new Request(url, options);
    const body = await req.json();
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    const list = body.generationConfig.responseJsonSchema.properties.requirements;
    assert(list);
    assert.equal(list.maxItems, undefined);
    assert.equal(list.items.properties.sourceQuote.maxLength, undefined);
    assert(list.items.properties.status.enum.includes('confirmed'));
    assert.equal(JSON.parse(body.contents[0].parts[0].text).clientMessage, text);
    calls++;
    return Response.json({
      candidates: [{ content: { role: 'model', parts: [{ text: fixture }] }, finishReason: 'STOP' }],
    });
  });
  const result = await auditWithGemini(text, 'test-placeholder');
  assert.equal(calls, 1);
  assert.equal(result.engineMode, 'live-gemini-api');
  assert.equal(result.rejectedQuoteCount, 1);
});

test('API health, validation, origin filtering and deterministic mode', async (t) => {
  const server = createApp('').listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const addr = server.address();
  assert(addr && typeof addr !== 'string');
  const base = 'http://127.0.0.1:' + addr.port + '/api/';
  const health = await (await fetch(base + 'health')).json();
  assert.equal(health.geminiConfigured, false);
  const post = (requestText: string, origin?: string) =>
    fetch(base + 'analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(origin ? { origin } : {}) },
      body: JSON.stringify({ requestText }),
    });
  assert.equal((await post('hi')).status, 400);
  assert.equal((await post(text, 'https://example.invalid')).status, 403);
  const response = await post(text);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const data = await response.json();
  assert.equal(data.engineMode, 'server-deterministic');
  assert.equal(data.quoteGuardLog.length, 3);
});

test('Personal Gemini audits report quota errors without leaking SDK details', async (t) => {
  const server = createApp('').listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const addr = server.address();
  assert(addr && typeof addr !== 'string');
  const send = globalThis.fetch;
  const upstream = t.mock.method(globalThis, 'fetch', async () =>
    Response.json(
      { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'private details' } },
      { status: 429 },
    ),
  );
  const response = await send('http://127.0.0.1:' + addr.port + '/api/personal', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Provider': 'gemini',
      'X-Provider-Key': 'fake-personal-key',
      'X-Model': 'gemini-3.5-flash-lite',
    },
    body: JSON.stringify({ requestText: text }),
  });
  assert.equal(response.status, 429);
  const body = await response.json();
  assert.equal(body.kind, 'quota');
  assert.doesNotMatch(JSON.stringify(body), /private details|fake-personal-key/);
  assert.equal(upstream.mock.callCount(), 1);
});

test('Model failures return a sanitized error', async (t) => {
  const server = createApp('placeholder', async () => {
    throw Error('private key and request');
  }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const addr = server.address();
  assert(addr && typeof addr !== 'string');
  const response = await fetch('http://127.0.0.1:' + addr.port + '/api/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestText: text }),
  });
  assert.equal(response.status, 502);
  assert(!(await response.text()).includes('private key'));
});

test('The server still enforces length limits omitted from the Gemini grammar', () => {
  for (const requirements of [
    Array(41).fill(item),
    [{ ...item, reason: 'x'.repeat(501) }],
    [{ ...item, sourceQuote: 'x'.repeat(3001) }],
  ]) {
    assert.throws(() => parseExtraction(text, JSON.stringify({ requirements })));
  }
});

test('Transient Gemini failures are retried, quota limits are not', async (t) => {
  const statuses = [503, 200, 429];
  t.mock.method(globalThis, 'fetch', async () => {
    const status = statuses.shift();
    assert(status);
    if (status === 200)
      return Response.json({
        candidates: [{ content: { role: 'model', parts: [{ text: fixture }] }, finishReason: 'STOP' }],
      });
    return Response.json(
      {
        error: {
          code: status,
          message: 'Unavailable',
          status: status === 429 ? 'RESOURCE_EXHAUSTED' : 'UNAVAILABLE',
        },
      },
      { status },
    );
  });
  const result = await auditWithGemini(text, 'test-placeholder');
  assert.equal(result.engineMode, 'live-gemini-api');
  assert.deepEqual(statuses, [429]);
  await assert.rejects(auditWithGemini(text, 'test-placeholder'), { status: 429 });
  assert.equal(statuses.length, 0);
});

test('Missing optional categories do not create unrequested scope decisions', () => {
  const result = parseExtraction(
    text,
    JSON.stringify({
      requirements: [
        item,
        { ...item, category: 'Technical Constraint', status: 'missing', sourceQuote: '' },
      ],
    }),
  );
  assert(!result.questions.some((q) => q.linkedGap === 'Technology'));
});

test('The same feature included and then excluded stays out of confirmed scope', () => {
  const request = 'Build a website with login. No login or checkout.';
  for (const result of [
    audit(request),
    parseExtraction(
      request,
      JSON.stringify({
        requirements: [{ ...item, category: 'Features & Logic', sourceQuote: 'login' }],
      }),
    ),
  ]) {
    assert.equal(result.briefFields[2].value, 'To be confirmed');
    assert.equal(result.quoteGuardLog.find((q) => q.claimedQuote === 'login')?.finalStatus, 'unclear');
  }
});

test('explicitly removing a previously included login does not leave it confirmed', () => {
  const request =
    'Build a portfolio website. Include a login system. Actually, remove the login system completely.';

  for (const result of [
    audit(request),
    parseExtraction(
      request,
      JSON.stringify({
        requirements: [
          {
            ...item,
            category: 'Features & Logic',
            sourceQuote: 'login',
          },
        ],
      }),
    ),
  ]) {
    assert.equal(result.briefFields[2].value, 'To be confirmed');
    assert.ok(
      result.requirements.some(
        (r) =>
          r.category === 'Features & Logic' &&
          r.status === 'excluded' &&
          /login/i.test(r.sourceQuote ?? ''),
      ),
    );
    assert.ok(
      !result.requirements.some(
        (r) =>
          r.category === 'Features & Logic' &&
          (r.status === 'confirmed' || r.status === 'unclear') &&
          /login/i.test(r.sourceQuote ?? ''),
      ),
    );
  }

  const withPages = audit(samples[6].text);
  assert.equal(withPages.briefFields[0].value, 'website');
  assert.equal(withPages.briefFields[1].value, 'Home, About and Contact pages');
  assert.ok(
    withPages.requirements.some(
      (r) =>
        r.category === 'Features & Logic' &&
        r.status === 'excluded' &&
        /login/i.test(r.sourceQuote ?? ''),
    ),
  );
});

test('Alternatives, tentative ownership and exclusions are not commitments', () => {
  const result = audit('Build a website with checkout or login. I can provide photos.');
  assert.equal(result.briefFields[0].value, 'website');
  assert.equal(result.briefFields[2].value, 'To be confirmed');
  assert.equal(result.briefFields[4].value, 'To be confirmed');
  assert.equal(audit('Build a website. Checkout is excluded.').briefFields[2].value, 'To be confirmed');
  const live = parseExtraction(
    'Build a site. No checkout.',
    JSON.stringify({
      requirements: [{ ...item, category: 'Features & Logic', sourceQuote: 'No checkout' }],
    }),
  );
  assert.equal(live.briefFields[2].value, 'To be confirmed');
});

test('A proposed deadline needs a valid date and no competing alternative', () => {
  for (const deadline of [
    'by June 2 or June 7',
    'by 31 February 2027',
    'by 2026-02-29',
    'by April 31',
    'by 2026-13-01',
  ]) {
    assert.equal(
      audit('Launch a website ' + deadline + '.').briefFields[5].value,
      'To be confirmed',
      deadline,
    );
  }
  assert.equal(audit('Launch a website by 2028-02-29.').briefFields[5].value, 'by 2028-02-29');
});

test('A count alone leaves page names open, acceptance stops at sentence boundaries', () => {
  const result = audit('Build a 5-page website. Done when login works. No checkout.');
  assert.equal(result.briefFields[1].value, '5-page');
  assert(result.briefFields[1].isUnresolved);
  assert.equal(result.briefFields[7].value, 'Done when login works');
  assert(result.questions.some((q) => q.linkedGap === 'Pages'));
});

test('Copied checklists retain scope and distinguish reviewer changes from source evidence', () => {
  const result = audit('Create a website with checkout and login.');
  assert.match(formatExport(result).checklist, /checkout · login/);
  result.briefFields[2].value = 'Member login only';
  result.briefFields[2].editedByUser = true;
  const { checklist, packet } = formatExport(result);
  assert.match(checklist, /Member login only \(edited\)/);
  assert.doesNotMatch(checklist, /checkout/);
  assert.match(packet, /“checkout”/);
});

test('Every demo checks five decisions and only exact confirmed facts earn readiness', () => {
  const expected = [0, 20, 20, 40, 60, 100, 20, 0, 0, 40];
  assert.equal(samples.length, expected.length);
  samples.forEach(({ text }, i) => {
    const result = audit(text);
    const score = readiness(result);
    assert.equal(score.rows.length, 5);
    assert.equal(score.percent, expected[i], text);
    for (const r of result.requirements.filter((r) => r.status !== 'missing')) {
      assert(r.guardVerified && r.span);
      assert.equal(text.slice(r.span.start, r.span.end), r.sourceQuote);
    }
    result.briefFields[1].value = 'My revision';
    result.checklist.forEach((c) => (c.checked = true));
    assert.deepEqual(readiness(result), score);
  });
  assert.equal(audit(samples[5].text).questions.length, 0);
  assert.equal(readiness(audit(samples[1].text)).rows[2].state, 'Partial');
});

test('An explicit boundary keeps the negation and never becomes a task or a missing feature', () => {
  const result = audit(samples[4].text);
  assert.equal(
    result.requirements.find((r) => r.status === 'excluded')?.sourceQuote,
    'No checkout or online payments',
  );
  assert.equal(result.briefFields[2].value, 'contact form');
  assert(!result.questions.some((q) => q.linkedGap === 'Features'));
  assert.match(formatExport(result).brief, /Excluded from scope[\s\S]*No checkout/);
  assert.doesNotMatch(formatExport(result).checklist, /checkout|payments/);
  assert.match(formatExport(result).packet, /60%/);
});

test('Both a bare model quote and a full quote keep an explicit exclusion out of scope', () => {
  for (const quote of ['checkout', 'No checkout']) {
    const result = parseExtraction(
      'Build a website. No checkout.',
      JSON.stringify({
        requirements: [item, { ...item, category: 'Features & Logic', sourceQuote: quote }],
      }),
    );
    assert.equal(result.requirements.find((r) => r.status === 'excluded')?.sourceQuote, 'No checkout');
    assert.equal(result.briefFields[2].value, 'To be confirmed');
    assert.equal(readiness(result).rows[1].state, 'Missing');
  }
});

test('A tentative exclusion or unsupported model boundary cannot become a fact', () => {
  const maybe = audit('Build a website. Maybe skip checkout?');
  assert(!maybe.requirements.some((r) => r.status === 'excluded'));
  for (const quote of ['No Stripe', 'checkout']) {
    const result = parseExtraction(
      'Build a website with checkout.',
      JSON.stringify({
        requirements: [
          item,
          { ...item, category: 'Features & Logic', status: 'excluded', sourceQuote: quote },
        ],
      }),
    );
    assert(!result.requirements.some((r) => r.status === 'excluded'));
    assert(!formatExport(result).packet.includes('No Stripe'));
  }
});

test('Feature choices and date corrections are specific in both extraction modes', () => {
  const text = 'Build a website with checkout or login. Launch by 31 February 2027.';
  for (const r of [
    audit(text),
    parseExtraction(
      text,
      JSON.stringify({
        requirements: [
          item,
          {
            ...item,
            category: 'Features & Logic',
            sourceQuote: 'checkout or login',
            status: 'unclear',
          },
          { ...item, category: 'Timeline', sourceQuote: '31 February 2027', status: 'unclear' },
        ],
      }),
    ),
  ]) {
    const q = formatExport(r).questions;
    assert.match(q, /checkout.*login.*or both/);
    assert.match(q, /31 February 2027.*valid calendar date/);
  }
  assert.match(formatExport(audit(samples[3].text)).questions, /12 June 2027.*19 June 2027/);
});

test('Positive requests after a contrast are independent of earlier exclusions', () => {
  const r = audit('Build a website. No checkout but include login.');
  assert.equal(r.briefFields[2].value, 'login');
  assert.equal(r.requirements.find((x) => x.status === 'excluded')?.sourceQuote, 'No checkout');
});
test('personal providers use the selected host and pass output through Quote Guard', async (t) => {
  const { personalAudit } = await import('../src/aiProviders.js');
  const hosts: string[] = [];
  const content = JSON.stringify({
    requirements: [
      { category: 'Deliverable', status: 'confirmed', sourceQuote: 'website', reason: 'Requested' },
      { category: 'Features & Logic', status: 'confirmed', sourceQuote: 'Stripe', reason: 'Unverified' },
    ],
  });
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    hosts.push(new URL(url).hostname);
    assert.equal(init.redirect, 'error');
    assert(!String(init.body).includes('fake-key'));
    return Response.json({ content: [{ text: content }], choices: [{ message: { content } }] });
  });
  for (const provider of ['groq', 'anthropic', 'openai'] as const) {
    const report = await personalAudit(provider, 'fake-key', 'test-model', text);
    assert('engineMode' in report);
    assert.equal(report.engineMode, 'live-' + provider + '-api');
    assert.equal(report.rejectedQuoteCount, 1);
  }
  assert.deepEqual(hosts, ['api.groq.com', 'api.anthropic.com', 'api.openai.com']);
});

test('Launch date phrasing is extracted as a confirmed deadline in deterministic and model modes', () => {
  const request = 'Budget is ₹30,000. Launch date is 15 April 2027.';
  for (const result of [
    audit(request),
    parseExtraction(
      request,
      JSON.stringify({
        requirements: [
          {
            ...item,
            category: 'Timeline',
            sourceQuote: 'Launch date is 15 April 2027',
          },
        ],
      }),
    ),
  ]) {
    assert.equal(result.briefFields[5].value, 'Launch date is 15 April 2027');
    assert.equal(result.briefFields[5].isUnresolved, false);
    assert.ok(
      result.requirements.some(
        (r) =>
          r.category === 'Timeline' &&
          r.status === 'confirmed' &&
          r.sourceQuote === 'Launch date is 15 April 2027',
      ),
    );
  }

  for (const phrase of [
    'Launch date is 15 April 2027',
    'Deadline is 15 April 2027',
    'Target launch 15 April 2027',
    'Due on 15 April 2027',
    'Launch: 15 April 2027',
    'By 15 April 2027',
  ]) {
    const res = audit('Build a website. ' + phrase + '.');
    assert.equal(res.briefFields[5].value, phrase);
    assert.equal(res.briefFields[5].isUnresolved, false);
    assert.ok(
      res.requirements.some(
        (r) => r.category === 'Timeline' && r.status === 'confirmed' && r.sourceQuote === phrase,
      ),
    );
  }
});

test('Multi-sentence reversals exclude only the reversed feature while false-positive reversal words stay unclear', () => {
  for (const reversalText of [
    'Build a portfolio website. Include a login system and contact form. Actually, we changed our mind. No login system.',
    "Build a portfolio website. Include a login system and contact form. Actually, we don't need login.",
  ]) {
    const multiSentence = audit(reversalText);
    assert.equal(multiSentence.briefFields[0].value, 'website');
    assert.equal(multiSentence.briefFields[2].value, 'contact form');
    assert.ok(
      multiSentence.requirements.some(
        (r) =>
          r.category === 'Features & Logic' &&
          r.status === 'excluded' &&
          /login/i.test(r.sourceQuote ?? ''),
      ),
      reversalText,
    );
    assert.ok(
      !multiSentence.requirements.some(
        (r) =>
          r.category === 'Features & Logic' &&
          (r.status === 'confirmed' || r.status === 'unclear') &&
          /login/i.test(r.sourceQuote ?? ''),
      ),
      reversalText,
    );
  }

  for (const falsePositive of [
    'Build a website with login. Cancel the kickoff call; no login.',
    'Build a website with login. Instead of WordPress, no login.',
    'Build a website with login. Actually, remove the login. Include login.',
  ]) {
    const res = audit(falsePositive);
    assert.equal(res.briefFields[2].value, 'To be confirmed');
    assert.ok(
      res.requirements.some(
        (r) =>
          r.category === 'Features & Logic' &&
          r.status === 'unclear' &&
          /login/i.test(r.sourceQuote ?? ''),
      ),
      falsePositive,
    );
    assert.ok(!res.requirements.some((r) => r.status === 'excluded'), falsePositive);
  }
});

test('Negated removals and user actions do not exclude features', () => {
  for (const request of [
    'Include login. Do not remove login.',
    "Don't forget checkout.",
    'Let users cancel subscriptions.',
  ]) {
    const quote = request.split('. ').pop()!.replace(/\.$/, '');
    for (const result of [
      audit(request),
      parseExtraction(
        request,
        JSON.stringify({
          requirements: [
            { ...item, category: 'Features & Logic', status: 'excluded', sourceQuote: quote },
          ],
        }),
      ),
    ]) {
      assert(!result.requirements.some((r) => r.status === 'excluded'), request);
    }
  }
});

test('A later request to restore a feature keeps the decision open regardless of case', () => {
  const result = audit('Include login. Remove login. Include Login.');
  assert(!result.requirements.some((r) => r.status === 'excluded'));
  assert(result.requirements.some((r) => r.status === 'unclear' && r.sourceQuote === 'login'));
});

test('Page lists preserve the names and Oxford comma without including the instruction', () => {
  assert.equal(
    audit('Use Home, About, and Contact pages.').briefFields[1].value,
    'Home, About, and Contact pages',
  );
});
