/** Groups seats by a score, best first; equal scores share a group: { 0: 5, 1: 9, 2: 5 } -> [[1], [0, 2]]. */
export function groupBy(scores, lowIsBest = false) {
  const values = [...new Set(Object.values(scores))].sort((a, b) => (lowIsBest ? a - b : b - a));
  return values.map((v) => Object.keys(scores).filter((s) => scores[s] === v).map(Number));
}
