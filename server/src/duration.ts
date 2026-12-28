// Calendar durations are planning hints only. They never manufacture source quotes.
export const quantityWords = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
  'twenty',
];
const duration = new RegExp(
  String.raw`\b(\d{1,3}|` +
    quantityWords.join('|') +
    String.raw`)\s+(?:calendar\s+)?(days?|weeks?)\b`,
  'gi',
);

export function hasDuration(text: string) {
  return (
    !!text.match(duration) ||
    /\b(?:fortnight|(?:business|working)\s+(?:days?|weeks?))\b/i.test(text)
  );
}

export function calendarDuration(text: string) {
  const matches = [...text.matchAll(duration)];
  if (matches.length !== 1) return;
  const [match] = matches;
  const before = text.slice(0, match.index).trim();
  const after = text.slice(match.index! + match[0].length).trim();
  // A stated anchor still requires the reviewer to verify the agreed start.
  const anchor =
    /^(?:from|after)\s+(?:\d{4}-\d\d-\d\d|\d{1,2}\s+[a-z]+\s+\d{4}|[a-z]+\s+\d{1,2},?\s+\d{4})[.!]?$/i.test(
      after,
    );
  if (
    before &&
    !/\b(?:in|within|after|takes?|timeline|deadline|duration|due|allow|need|is|of)\s*:?$/i.test(
      before,
    )
  )
    return;
  if (
    after &&
    !anchor &&
    !/^(?:(?:from|after)\s+(?:the\s+)?(?:agreed\s+)?(?:start(?:\s+date)?|kick[ -]?off))?[.!]?$/i.test(
      after,
    )
  )
    return;
  if (
    /\b(?:if|unless|not|or|maybe|around|roughly|approximately|about|between|without|could|might|business|working|delay|move|postpone|extend|no)\b/i.test(
      before,
    )
  )
    return;
  const amount = Number(match[1]) || quantityWords.indexOf(match[1].toLowerCase());
  if (amount <= 0) return;
  return { phrase: match[0], days: amount * (/^week/i.test(match[2]) ? 7 : 1) };
}

// A working week is Monday through Friday. No holiday calendar is assumed.
export function planningDuration(text: string) {
  const converted = text
    .replace(/\b(?:(?:a|one)\s+)?fortnight\b/gi, '14 days')
    .replace(/\b(?:working|business)\s+(days?|weeks?)\b/gi, '$1');
  const value = calendarDuration(converted);
  if (!value) return;
  const working = /\b(?:working|business)\s+(?:days?|weeks?)\b/i.test(text);
  const weeks = /weeks?$/i.test(value.phrase);
  const count = weeks ? value.days / 7 : value.days;
  const phrase =
    text.match(/\b(?:(?:a|one)\s+)?fortnight\b/i)?.[0] ??
    text.match(/\b\w+\s+(?:working|business)\s+(?:days?|weeks?)\b/i)?.[0] ??
    value.phrase;
  return { phrase, days: working && weeks ? count * 5 : value.days, working, weeks, count };
}

export function deadlineFrom(start: string, days: number, working = false) {
  if (!/^[1-9]\d{3}-\d\d-\d\d$/.test(start) || !Number.isInteger(days) || days < 1 || days > 6993)
    return;
  const date = new Date(start + 'T00:00:00Z');
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== start) return;
  if (working) {
    for (let remaining = days; remaining > 0;) {
      date.setUTCDate(date.getUTCDate() + 1);
      if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) remaining--;
    }
  } else date.setUTCDate(date.getUTCDate() + days);
  if (date.getUTCFullYear() > 9999) return;
  return date.toISOString().slice(0, 10);
}

export const durationReason =
  'A duration needs an agreed start and an exact launch date. Calculate a proposal and ask the client to confirm it.';

// Do not interpret a delivery of assets, a price term or a shift of an existing
// deadline as a proposed project duration.
export function projectDuration(text: string) {
  for (const clause of text.split(/[!;\n]|\.(?!\d)/)) {
    const candidate = clause.trim();
    if (
      !candidate ||
      /\b(?:assets?|photos?|copy|images?|content|deposit|payment|invoice|support|warranty|trial|refund|maintenance|earlier|later)\b/i.test(
        candidate,
      )
    )
      continue;
    const parsed = planningDuration(candidate);
    if (!parsed) continue;
    if (
      /\b(?:project|website|app|launch|deadline|deliver|ready|complete[d]?|finish|build|go live|due|timeline)\b/i.test(
        candidate,
      ) ||
      /^(?:in\s+|within\s+)?$/i.test(candidate.slice(0, candidate.indexOf(parsed.phrase)))
    )
      return parsed;
  }
}
