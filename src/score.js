// Marking answers, following the public SQuAD 2.0 rules. Copyright (c) 2026 Mohammed Aflah. MIT Licence.

export const plain = (text) =>
  text
    .toLowerCase()
    .replace(/[!-/:-@[-`{-~]/g, '')
    .replace(/\b(a|an|the)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const exact = (given, accepted) => Number(accepted.some((a) => plain(a) === plain(given)));

/** Shared words between the answer and the closest accepted answer, from 0 to 1. */
export function overlap(given, accepted) {
  const one = (want) => {
    const a = plain(given).split(' ').filter(Boolean);
    const b = plain(want).split(' ').filter(Boolean);
    if (!a.length || !b.length) return Number(a.length === b.length);
    const left = [...b];
    const shared = a.filter((w) => left.includes(w) && left.splice(left.indexOf(w), 1)).length;
    return shared ? (2 * shared) / (a.length + b.length) : 0;
  };
  return Math.max(0, ...accepted.map(one));
}

/** 95% range for a share, by the Wilson method. */
export function range(hits, total) {
  if (!total) return [0, 0];
  const z = 1.96;
  const p = hits / total;
  const middle = p + (z * z) / (2 * total);
  const spread = z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total));
  const scale = 1 + (z * z) / total;
  return [(middle - spread) / scale, (middle + spread) / scale];
}

/** rows: { answerable, margin, exact, overlap }. Everything the report shows for one threshold. */
export function summarise(rows, threshold) {
  const share = (list, test) => {
    const hits = list.filter(test).length;
    return { hits, total: list.length, share: list.length ? hits / list.length : 0, range: range(hits, list.length) };
  };
  const answered = (r) => r.margin >= threshold;
  const has = rows.filter((r) => r.answerable);
  const none = rows.filter((r) => !r.answerable);
  const given = rows.filter(answered);
  return {
    threshold,
    answeredWhenPossible: share(has, answered),
    refusedWhenImpossible: share(none, (r) => !answered(r)),
    rightOfAnswerable: share(has, (r) => answered(r) && r.overlap >= 0.5),
    rightWhenAnswering: share(given, (r) => r.answerable && r.overlap >= 0.5),
    exactOfAnswerable: share(has, (r) => answered(r) && r.exact === 1),
  };
}
