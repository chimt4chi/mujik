/**
 * The learning part of the recommendations: Bayesian logistic regression, small enough to train on a phone or a TV.
 *
 * Every song somebody was offered is an example: a handful of features (its artists, its genre, the time of day…) and how it went,
 * from 0 (skipped) to 1 (played to the end). Training finds a weight for each feature so that the weights of a song add up to how
 * likely it is to be played to the end. Each weight starts from a prior (`Prior`: what is assumed about anybody) and moves away
 * from it as examples come in, so with no examples the priors decide alone.
 * It also keeps how sure it is of each weight, which is what makes it possible to try things out where it is not sure.
 */
export type Features = readonly (readonly [name: string, x: number])[];
/** `y`: how it went, 0 to 1. `w`: how much this example counts. */
export type Example = { f: Features; y: number; w: number };
/** Where a weight starts, and how far from there it is likely to be (a standard deviation; 0 = it never moves). */
export type Prior = (name: string) => readonly [mean: number, spread: number];

export type Model = {
  /** How good a match is (0 = could go either way), and how unsure that is. */
  score: (f: Features) => { mean: number; spread: number };
  weight: (name: string) => number;
  /** What was learned about features starting with this, highest first. */
  top: (prefix: string) => [name: string, weight: number][];
  examples: number;
};

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

export function fit(examples: readonly Example[], prior: Prior, sweeps = 8): Model {
  // one entry per feature: the examples it occurs in
  const names = new Map<string, number>();
  const rows: number[][] = [], xs: number[][] = [], w: number[] = [], mean: number[] = [], need: number[] = [];
  const z = new Float64Array(examples.length); // the sum of the weights of each example, kept up to date
  examples.forEach((e, i) => {
    for (const [name, x] of e.f) {
      let k = names.get(name);
      if (k === undefined) {
        const [m, sd] = prior(name);
        k = names.size;
        names.set(name, k); rows.push([]); xs.push([]); w.push(m); mean.push(m); need.push(sd > 0 ? 1 / (sd * sd) : Infinity);
      }
      z[i] += w[k] * x;
      if (need[k] !== Infinity) { rows[k].push(i); xs[k].push(x); }
    }
  });
  const sure = need.slice(); // precision: 1 / variance
  for (let s = 0; s < sweeps; s++) {
    let moved = 0;
    // one weight at a time, the others held still (Newton steps; they settle in a few rounds)
    for (let k = 0; k < w.length; k++) {
      if (need[k] === Infinity) continue;
      let g = need[k] * (w[k] - mean[k]), h = need[k];
      const at = rows[k], x = xs[k];
      for (let j = 0; j < at.length; j++) {
        const e = examples[at[j]], p = sigmoid(z[at[j]]);
        g += e.w * x[j] * (p - e.y);
        h += e.w * x[j] * x[j] * p * (1 - p);
      }
      const step = Math.max(-1, Math.min(1, -g / h));
      w[k] += step; sure[k] = h;
      for (let j = 0; j < at.length; j++) z[at[j]] += step * x[j];
      moved = Math.max(moved, Math.abs(step));
    }
    if (moved < 0.01) break;
  }
  return {
    examples: examples.length,
    weight: (name) => { const k = names.get(name); return k === undefined ? prior(name)[0] : w[k]; },
    score: (f) => {
      let m = 0, v = 0;
      for (const [name, x] of f) {
        const k = names.get(name);
        if (k === undefined) { const [pm, sd] = prior(name); m += pm * x; v += sd * sd * x * x; }
        else { m += w[k] * x; v += x * x / sure[k]; }
      }
      return { mean: m, spread: Math.sqrt(v) };
    },
    top: (prefix) => [...names].filter(([n]) => n.startsWith(prefix)).map(([n, k]): [string, number] => [n.slice(prefix.length), w[k]]).sort((a, b) => b[1] - a[1]),
  };
}

/** A random number around 0 (bell curve), from a source of random numbers between 0 and 1. */
export const bell = (random: () => number) => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

/** The same "random" numbers for the same text: a day's picks stay the same all day. */
export function seeded(text: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6D2B79F5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
