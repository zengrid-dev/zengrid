/**
 * Manber-Myers O(n log n) suffix array construction with radix (counting) sort
 * and Kasai's O(n) LCP array construction using Int32Array (zero substring allocations).
 */
export function buildSuffixArrayManberMyers(text: string): Int32Array {
  const n = text.length;
  if (n === 0) return new Int32Array(0);
  if (n === 1) return new Int32Array([0]);

  const sa = new Int32Array(n);
  const tmpSa = new Int32Array(n);
  let rank = new Int32Array(n);
  let nextRank = new Int32Array(n);

  // Coordinate-compress initial UTF-16 code units into dense ranks [1..alphaSize].
  // Rank 0 is reserved as the sentinel (end-of-string is strictly smallest).
  const codes = new Int32Array(n);
  let maxCode = 0;
  for (let i = 0; i < n; i++) {
    const c = text.charCodeAt(i);
    codes[i] = c;
    if (c > maxCode) maxCode = c;
  }

  // Initial counting sort over distinct UTF-16 code units (use Map if alphabet sparse).
  let maxRank: number;
  if (maxCode <= 255) {
    const count = new Int32Array(maxCode + 2);
    for (let i = 0; i < n; i++) count[codes[i] + 1]++;
    for (let i = 1; i < count.length; i++) count[i] += count[i - 1];
    for (let i = n - 1; i >= 0; i--) sa[--count[codes[i] + 1]] = i;
  } else {
    for (let i = 0; i < n; i++) sa[i] = i;
    sa.sort((a, b) => codes[a] - codes[b]);
  }

  rank[sa[0]] = 1;
  maxRank = 1;
  for (let i = 1; i < n; i++) {
    if (codes[sa[i]] !== codes[sa[i - 1]]) maxRank++;
    rank[sa[i]] = maxRank;
  }

  const count = new Int32Array(Math.max(n + 2, maxRank + 2));

  for (let k = 1; k < n && maxRank < n; k <<= 1) {
    // Pass 1: order by second key (rank[i + k], 0 when i + k >= n)
    let p = 0;
    for (let i = n - k; i < n; i++) tmpSa[p++] = i;
    for (let i = 0; i < n; i++) {
      if (sa[i] >= k) tmpSa[p++] = sa[i] - k;
    }

    // Pass 2: stable counting sort by first key (rank[tmpSa[i]])
    count.fill(0, 0, maxRank + 1);
    for (let i = 0; i < n; i++) count[rank[tmpSa[i]]]++;
    for (let i = 1; i <= maxRank; i++) count[i] += count[i - 1];
    for (let i = n - 1; i >= 0; i--) {
      const idx = tmpSa[i];
      sa[--count[rank[idx]]] = idx;
    }

    // Re-rank pairs (rank[i], rank[i + k])
    nextRank[sa[0]] = 1;
    let newMaxRank = 1;
    for (let i = 1; i < n; i++) {
      const prev = sa[i - 1];
      const cur = sa[i];
      const r1Prev = rank[prev];
      const r1Cur = rank[cur];
      const r2Prev = prev + k < n ? rank[prev + k] : 0;
      const r2Cur = cur + k < n ? rank[cur + k] : 0;
      if (r1Prev !== r1Cur || r2Prev !== r2Cur) newMaxRank++;
      nextRank[cur] = newMaxRank;
    }

    const swap = rank;
    rank = nextRank;
    nextRank = swap;
    maxRank = newMaxRank;
  }

  return sa;
}

/** Kasai's O(n) LCP array construction using Int32Array. */
export function buildLcpArrayKasai(text: string, sa: Int32Array): Int32Array {
  const n = text.length;
  const lcp = new Int32Array(n);
  if (n === 0) return lcp;

  const inv = new Int32Array(n);
  for (let i = 0; i < n; i++) inv[sa[i]] = i;

  let h = 0;
  for (let i = 0; i < n; i++) {
    const r = inv[i];
    if (r > 0) {
      const j = sa[r - 1];
      while (i + h < n && j + h < n && text.charCodeAt(i + h) === text.charCodeAt(j + h)) {
        h++;
      }
      lcp[r] = h;
      if (h > 0) h--;
    }
  }
  return lcp;
}
