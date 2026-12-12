// The rule language: what a secret rule (and a formal guess) can say about a koan.
// Runs on BOTH sides: the server judges with it, the client builds guesses and shows rules as English.
//
// A rule is a small JSON tree:
//   { k: 'count',  f, op: '>=' | '<=' | '=', n }      "has at least 2 filled circles"
//   { k: 'parity', f, odd: true | false }             "has an odd number of lines"
//   { k: 'cmp',    a, b, op: '>' | '<' | '=' }        "has more filled circles than hollow circles"
//   { k: 'prop',   p }                                "is mirror-symmetric left to right"
//   { k: 'not', x }   { k: 'and', x, y }   { k: 'or', x, y }
// Nesting is shallow on purpose: and/or only at the top, `not` only around a simple clause.

/** Countable features: [key, singular, plural] */
export const FEATURES = [
  ['circles', 'circle', 'circles'],
  ['filledCircles', 'filled circle', 'filled circles'],
  ['openCircles', 'hollow circle', 'hollow circles'],
  ['lines', 'line', 'lines'],
  ['hlines', 'horizontal line', 'horizontal lines'],
  ['vlines', 'vertical line', 'vertical lines'],
  ['dlines', 'diagonal line', 'diagonal lines'],
  ['vertices', 'vertex', 'vertices'],
  ['polygons', 'polygon', 'polygons'],
  ['filledPolygons', 'filled polygon', 'filled polygons'],
  ['openPolygons', 'unfilled polygon', 'unfilled polygons'],
  ['triangles', 'triangle', 'triangles'],
  ['quads', 'four-sided polygon', 'four-sided polygons'],
  ['shapes', 'shape (circle or polygon)', 'shapes (circles + polygons)'],
  ['innerCircles', 'circle inside a polygon', 'circles inside polygons'],
  ['outerCircles', 'circle outside every polygon', 'circles outside every polygon'],
  ['vacantPolygons', 'polygon with no circle inside', 'polygons with no circle inside'],
  ['circlesOnVertices', 'circle sitting on a vertex', 'circles sitting on vertices'],
  ['edgeVertices', 'vertex on the edge of the grid', 'vertices on the edge of the grid'],
  ['crossings', 'place where lines cross', 'places where lines cross'],
  ['groups', 'separate drawing', 'separate drawings'],
  ['topMarks', 'vertex or circle in the top half', 'vertices and circles in the top half'],
  ['bottomMarks', 'vertex or circle in the bottom half', 'vertices and circles in the bottom half'],
  ['leftMarks', 'vertex or circle in the left half', 'vertices and circles in the left half'],
  ['rightMarks', 'vertex or circle in the right half', 'vertices and circles in the right half'],
];
const FEATURE = new Map(FEATURES.map(([k, s, p]) => [k, { s, p }]));

/** Yes/no properties: [key, positive phrase, negative phrase] */
export const PROPS = [
  ['symLR', 'is mirror-symmetric left to right', 'is not mirror-symmetric left to right'],
  ['symTB', 'is mirror-symmetric top to bottom', 'is not mirror-symmetric top to bottom'],
  ['touchesEdge', 'touches the edge of the grid', 'does not touch the edge of the grid'],
  ['empty', 'is completely empty', 'is not empty'],
];
const PROP = new Map(PROPS.map(([k, y, n]) => [k, { y, n }]));

export const COUNT_OPS = [['>=', 'at least'], ['<=', 'at most'], ['=', 'exactly']];
export const CMP_OPS = [['>', 'more'], ['<', 'fewer'], ['=', 'as many']];
export const MAX_N = 12;

// ── validation (guesses arrive from untrusted clients) ────────────────────────────────────────────────

function sanitizeLeaf(r) {
  if (!r || typeof r !== 'object') return null;
  if (r.k === 'count' && FEATURE.has(r.f) && COUNT_OPS.some(([o]) => o === r.op) && Number.isInteger(r.n) && r.n >= 0 && r.n <= MAX_N)
    return { k: 'count', f: r.f, op: r.op, n: r.n };
  if (r.k === 'parity' && FEATURE.has(r.f)) return { k: 'parity', f: r.f, odd: r.odd === true };
  if (r.k === 'cmp' && FEATURE.has(r.a) && FEATURE.has(r.b) && r.a !== r.b && CMP_OPS.some(([o]) => o === r.op))
    return { k: 'cmp', a: r.a, b: r.b, op: r.op };
  if (r.k === 'prop' && PROP.has(r.p)) return { k: 'prop', p: r.p };
  return null;
}

function sanitizeClause(r) {
  if (r?.k === 'not') {
    const x = sanitizeLeaf(r.x);
    return x && { k: 'not', x };
  }
  return sanitizeLeaf(r);
}

/** @returns a clean rule, or null if the input is not a valid rule */
export function sanitizeRule(r) {
  if (r?.k === 'and' || r?.k === 'or') {
    const x = sanitizeClause(r.x), y = sanitizeClause(r.y);
    return x && y && { k: r.k, x, y };
  }
  return sanitizeClause(r);
}

// ── evaluation ────────────────────────────────────────────────────────────────────────────────────────

export function evalRule(r, facts) {
  switch (r.k) {
    case 'count': {
      const v = facts[r.f];
      return r.op === '>=' ? v >= r.n : r.op === '<=' ? v <= r.n : v === r.n;
    }
    case 'parity':
      return (facts[r.f] % 2 === 1) === r.odd;
    case 'cmp': {
      const a = facts[r.a], b = facts[r.b];
      return r.op === '>' ? a > b : r.op === '<' ? a < b : a === b;
    }
    case 'prop':
      return !!facts[r.p];
    case 'not':
      return !evalRule(r.x, facts);
    case 'and':
      return evalRule(r.x, facts) && evalRule(r.y, facts);
    case 'or':
      return evalRule(r.x, facts) || evalRule(r.y, facts);
  }
  return false;
}

export function usesSymmetry(r) {
  if (!r) return false;
  if (r.k === 'prop') return r.p === 'symLR' || r.p === 'symTB';
  return usesSymmetry(r.x) || usesSymmetry(r.y);
}

// ── English ───────────────────────────────────────────────────────────────────────────────────────────

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const num = (n) => WORDS[n] ?? String(n);
const noun = (f, n) => (n === 1 ? FEATURE.get(f).s : FEATURE.get(f).p);

function countPhrase({ f, op, n }) {
  if (op === '=' && n === 0) return `no ${noun(f, 2)}`;
  if (op === '>=' && n === 1) return `at least one ${noun(f, 1)}`;
  if (op === '<=' && n === 0) return `no ${noun(f, 2)}`;
  const word = COUNT_OPS.find(([o]) => o === op)[1];
  return `${word} ${num(n)} ${noun(f, n)}`;
}

function leafPhrase(r, neg) {
  switch (r.k) {
    case 'count':
      if (neg && r.op === '>=') return r.n === 0 ? 'is impossible (nothing can have fewer than zero)' : `has ${countPhrase({ ...r, op: '<=', n: r.n - 1 })}`;
      if (neg && r.op === '<=') return `has ${countPhrase({ ...r, op: '>=', n: r.n + 1 })}`;
      if (neg && r.n === 0) return `has ${countPhrase({ ...r, op: '>=', n: 1 })}`;
      return `${neg ? 'does not have' : 'has'} ${countPhrase(r)}`;
    case 'parity':
      return `${neg ? 'does not have' : 'has'} an ${r.odd ? 'odd' : 'even'} number of ${noun(r.f, 2)}`;
    case 'cmp': {
      const what = r.op === '=' ? `as many ${noun(r.a, 2)} as ${noun(r.b, 2)}` : `${r.op === '>' ? 'more' : 'fewer'} ${noun(r.a, 2)} than ${noun(r.b, 2)}`;
      return `${neg ? 'does not have' : 'has'} ${what}`;
    }
    case 'prop':
      return neg ? PROP.get(r.p).n : PROP.get(r.p).y;
  }
  return '?';
}

function clausePhrase(r) {
  return r.k === 'not' ? leafPhrase(r.x, true) : leafPhrase(r, false);
}

/** "has at least two filled circles and touches the edge of the grid" */
export function rulePhrase(r) {
  if (!r) return '…';
  if (r.k === 'and') return `${clausePhrase(r.x)} and ${clausePhrase(r.y)}`;
  if (r.k === 'or') return `${clausePhrase(r.x)}, or ${clausePhrase(r.y)}`;
  return clausePhrase(r);
}

export function ruleText(r) {
  return `A koan follows the rule if it ${rulePhrase(r)}.`;
}

// ── random rules for the machine master ───────────────────────────────────────────────────────────────

const ri = (rng, a, b) => a + Math.floor(rng() * (b - a + 1));
const pick = (rng, list) => list[Math.floor(rng() * list.length)];

const BASIC = ['circles', 'filledCircles', 'openCircles', 'lines', 'vertices', 'polygons', 'filledPolygons', 'hlines', 'vlines', 'dlines'];
const RELATIONAL = ['innerCircles', 'outerCircles', 'vacantPolygons', 'circlesOnVertices', 'edgeVertices', 'crossings', 'groups', 'triangles', 'quads', 'openPolygons', 'shapes'];
const PAIRS = [
  ['filledCircles', 'openCircles'], ['circles', 'polygons'], ['circles', 'lines'], ['hlines', 'vlines'],
  ['filledPolygons', 'openPolygons'], ['innerCircles', 'outerCircles'], ['circles', 'vertices'],
  ['dlines', 'hlines'], ['filledCircles', 'filledPolygons'], ['lines', 'vertices'],
];
const HALVES = [['topMarks', 'bottomMarks'], ['leftMarks', 'rightMarks']];

function easyLeaf(rng) {
  const f = pick(rng, BASIC);
  const r = rng();
  if (r < 0.35) return { k: 'count', f, op: '>=', n: ri(rng, 1, 2) };
  if (r < 0.55) return { k: 'count', f, op: '=', n: 0 };
  if (r < 0.75) return { k: 'count', f, op: '<=', n: 1 };
  return { k: 'parity', f, odd: rng() < 0.5 };
}

function mediumLeaf(rng) {
  const r = rng();
  if (r < 0.3) return { k: 'count', f: pick(rng, RELATIONAL), op: pick(rng, ['>=', '>=', '=', '<=']), n: ri(rng, 0, 2) };
  if (r < 0.55) {
    const [a, b] = pick(rng, PAIRS);
    return rng() < 0.5 ? { k: 'cmp', a, b, op: pick(rng, ['>', '=']) } : { k: 'cmp', a: b, b: a, op: '>' };
  }
  if (r < 0.7) return { k: 'count', f: pick(rng, BASIC), op: '=', n: ri(rng, 1, 3) };
  if (r < 0.8) return { k: 'parity', f: pick(rng, [...BASIC, ...RELATIONAL]), odd: rng() < 0.5 };
  if (r < 0.9) return { k: 'prop', p: 'touchesEdge' };
  return { k: 'count', f: pick(rng, RELATIONAL), op: '=', n: 0 };
}

function hardClause(rng) {
  const r = rng();
  if (r < 0.15) return { k: 'prop', p: pick(rng, ['symLR', 'symTB']) };
  if (r < 0.3) {
    const [a, b] = pick(rng, HALVES);
    return rng() < 0.5 ? { k: 'cmp', a, b, op: '>' } : { k: 'cmp', a, b, op: '=' };
  }
  const leaf = rng() < 0.5 ? easyLeaf(rng) : mediumLeaf(rng);
  return rng() < 0.2 ? { k: 'not', x: leaf } : leaf;
}

/** A candidate rule (the caller filters out boring ones). */
export function randomRule(rng, difficulty) {
  if (difficulty === 'easy') return easyLeaf(rng);
  if (difficulty === 'medium') return rng() < 0.3 ? easyLeaf(rng) : mediumLeaf(rng);
  if (rng() < 0.35) return hardClause(rng);
  return { k: rng() < 0.6 ? 'and' : 'or', x: hardClause(rng), y: hardClause(rng) };
}
