/** Edit distance between two strings (insertions, deletions and substitutions all cost 1). */
export function levenshtein(first: string, second: string): number {
  let previous = Array.from({ length: second.length + 1 }, (_, i) => i);

  for (let i = 1; i <= first.length; i++) {
    const current = [i];
    for (let j = 1; j <= second.length; j++) {
      const cost = first[i - 1] === second[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    previous = current;
  }

  return previous[second.length];
}
