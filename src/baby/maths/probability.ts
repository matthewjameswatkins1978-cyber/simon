// Probability engines for Baby Maths. All streams start at the supplied seed.
import { DataBoundaryError } from "../../core/data.js";
import { sampleUniform, percentiles, summarize } from "./stats.js";

function requireRange(ok: boolean, message: string) {
  if (!ok) throw new DataBoundaryError("RANGE", message);
}
function count(n: number, label: string, max: number, min = 1) {
  requireRange(Number.isInteger(n) && n >= min && n <= max, label + " must be an integer in " + min + ".." + max);
}
function rate(p: number, label: string) {
  requireRange(p >= 0 && p <= 1, label + " must be in [0,1]");
}
function draws(seed: number, runs: number, width: number) {
  count(seed, "seed", 0xffffffff, 0);
  count(runs, "runs", 1024);
  requireRange(runs * width <= 4096, "Reduce runs: runs times steps, trials or sample size must be <= 4096");
  return sampleUniform(seed, runs * width).values;
}
function binomialInputs(trials: number, p: number, threshold: number) {
  count(trials, "trials", 128);
  count(threshold, "threshold", trials, 0);
  rate(p, "p");
}

// Start with the more probable endpoint (mass >= 2^-128). Accumulate
// the requested tail directly so rare events survive cancellation.
export function binomial(trials: number, p: number, threshold: number) {
  binomialInputs(trials,p,threshold);
  const reverse = p > 0.5;
  const q = reverse ? 1-p : p;
  let mass = (1-q) ** trials, atLeast = 0, exactly = 0;
  for (let i=0; i<=trials; i++) {
    const successes = reverse ? trials-i : i;
    if (successes === threshold) exactly = mass;
    if (successes >= threshold) atLeast += mass;
    mass *= (trials-i)/(i+1) * (q/(1-q));
  }
  return Object.freeze({trials,p,threshold,expected:trials*p,exactly,
    atLeast:threshold===0 ? 1 : Math.min(1,atLeast),method:"binomial recurrence"});
}

export function simulateBinomial(seed: number, runs: number, trials: number, p: number, threshold: number) {
  binomialInputs(trials,p,threshold);
  const random = draws(seed,runs,trials);
  let hits=0, total=0;
  for (let i=0; i<runs; i++) {
    let successes=0;
    for (let j=0; j<trials; j++) if (random[i*trials+j]! < p) successes++;
    if (successes >= threshold) hits++;
    total += successes;
  }
  // Wilson interval for the simulated hit rate, not uncertainty about p.
  const estimate=hits/runs, z=1.959963984540054, d=1+z*z/runs;
  const centre=(estimate+z*z/(2*runs))/d;
  const radius=z*Math.sqrt(estimate*(1-estimate)/runs+z*z/(4*runs*runs))/d;
  return Object.freeze({seed,runs,hits,estimate,meanSuccesses:total/runs,
    low95:hits===0?0:centre-radius, high95:hits===runs?1:centre+radius,method:"Monte Carlo / Wilson 95%"});
}

export function bootstrapMean(seed: number, runs: number, values: readonly number[]) {
  count(values.length,"sample size",128,2);
  const random=draws(seed,runs,values.length);
  const mean=summarize(values).mean;
  const means: number[]=[];
  let cursor=0;
  for (let i=0;i<runs;i++) {
    let sum=0, correction=0;
    for (let j=0;j<values.length;j++) {
      const x=values[Math.floor(random[cursor++]!*values.length)]!/values.length;
      const next=sum+x;
      correction+=Math.abs(sum)>=Math.abs(x)?(sum-next)+x:(x-next)+sum;
      sum=next;
    }
    means.push(sum+correction);
  }
  const limits=percentiles(means,[0.025,0.975]).values;
  return Object.freeze({seed,runs,mean,low95:limits[0]!,high95:limits[1]!,method:"IID bootstrap / percentile 95%"});
}

export function markov(seed: number, steps: number, initial: number, enter: number, stay: number) {
  count(steps,"steps",512);
  count(initial,"initial",1,0);
  rate(enter,"enter");
  rate(stay,"stay");
  const random=draws(seed,1,steps);
  const states: number[]=[];
  let current=initial, occupied=0, switches=0, probability=initial;
  for (const u of random) {
    const next=u < (current===1?stay:enter) ? 1 : 0;
    if (next!==current) switches++;
    occupied+=next;
    states.push(next);
    current=next;
    probability=probability*stay+(1-probability)*enter;
  }
  return Object.freeze({seed,steps,states:Object.freeze(states),occupied,switches,
    finalProbability:probability,method:"two-state Markov / post-transition samples"});
}
