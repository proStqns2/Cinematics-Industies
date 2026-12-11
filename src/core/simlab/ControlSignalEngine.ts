export interface ComplexValue { re: number; im: number }
const c = (re: number, im = 0): ComplexValue => ({ re, im });
const add = (a: ComplexValue, b: ComplexValue) => c(a.re + b.re, a.im + b.im);
const mul = (a: ComplexValue, b: ComplexValue) => c(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const div = (a: ComplexValue, b: ComplexValue) => { const d = b.re * b.re + b.im * b.im || Number.MIN_VALUE; return c((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d); };
const abs = (a: ComplexValue) => Math.hypot(a.re, a.im);

export interface BodeResult { omega: Float64Array; gainDb: Float64Array; phaseDeg: Float64Array; }

export function frequencyResponse(numeratorAscending: number[], denominatorAscending: number[], samples = 401): BodeResult {
  const omega = new Float64Array(samples); const gainDb = new Float64Array(samples); const phaseDeg = new Float64Array(samples);
  let previousPhase = 0;
  for (let i = 0; i < samples; i++) {
    const w = 10 ** (-3 + 8 * i / Math.max(1, samples - 1)); omega[i] = w;
    const s = c(0, w);
    const poly = (coefficients: number[]) => coefficients.reduce((result, coefficient, index) => add(result, mul(c(coefficient), complexPow(s, index))), c(0));
    const h = div(poly(numeratorAscending), poly(denominatorAscending));
    gainDb[i] = 20 * Math.log10(Math.max(abs(h), 1e-15));
    let phase = Math.atan2(h.im, h.re) * 180 / Math.PI;
    while (phase - previousPhase > 180) phase -= 360;
    while (phase - previousPhase < -180) phase += 360;
    phaseDeg[i] = phase; previousPhase = phase;
  }
  return { omega, gainDb, phaseDeg };
}
function complexPow(value: ComplexValue, exponent: number): ComplexValue {
  let result = c(1); for (let i = 0; i < exponent; i++) result = mul(result, value); return result;
}

export function fftReal(input: Float64Array, window: 'rectangular' | 'hann' | 'hamming' | 'blackman' = 'hann') {
  const n = Math.min(1 << 16, Math.max(2, 2 ** Math.floor(Math.log2(input.length))));
  const re = new Float64Array(n); const im = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = input[i] ?? 0; const phase = n <= 1 ? 0 : 2 * Math.PI * i / (n - 1);
    const weight = window === 'hann' ? 0.5 - 0.5 * Math.cos(phase) : window === 'hamming' ? 0.54 - 0.46 * Math.cos(phase) : window === 'blackman' ? 0.42 - 0.5 * Math.cos(phase) + 0.08 * Math.cos(2 * phase) : 1;
    re[i] = a * weight;
  }
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let length = 2; length <= n; length <<= 1) {
    const angle = -2 * Math.PI / length; const wr0 = Math.cos(angle), wi0 = Math.sin(angle);
    for (let start = 0; start < n; start += length) {
      let wr = 1, wi = 0;
      for (let j = 0; j < length / 2; j++) {
        const even = start + j, odd = even + length / 2;
        const tr = wr * re[odd] - wi * im[odd], ti = wr * im[odd] + wi * re[odd];
        re[odd] = re[even] - tr; im[odd] = im[even] - ti; re[even] += tr; im[even] += ti;
        const next = wr * wr0 - wi * wi0; wi = wr * wi0 + wi * wr0; wr = next;
      }
    }
  }
  const size = n >> 1; const frequency = new Float64Array(size); const magnitude = new Float64Array(size);
  for (let i = 0; i < size; i++) { frequency[i] = i / n; magnitude[i] = 2 * Math.hypot(re[i], im[i]) / n; }
  return { frequency, magnitude };
}

export function stepResponseMetrics(time: Float64Array, values: Float64Array, target?: number) {
  if (time.length < 2 || values.length !== time.length) return [];
  const finalValue = target ?? values[values.length - 1];
  const absTarget = Math.abs(finalValue) || 1;
  const high = Math.max(...Array.from(values.slice(Math.floor(values.length * 0.8))));
  const overshootPct = Math.max(0, (high - finalValue) / absTarget * 100);
  const band = absTarget * 0.05;
  let settling = time[time.length - 1];
  for (let i = 0; i < values.length; i++) {
    let allInside = true; for (let j = i; j < values.length; j++) if (Math.abs(values[j] - finalValue) > band) { allInside = false; break; }
    if (allInside) { settling = time[i]; break; }
  }
  const low10 = finalValue * 0.1, high90 = finalValue * 0.9;
  const crossing = (threshold: number) => { for (let i = 1; i < values.length; i++) if ((values[i - 1] - threshold) * (values[i] - threshold) <= 0 && values[i] !== values[i - 1]) return time[i - 1] + (threshold - values[i - 1]) * (time[i] - time[i - 1]) / (values[i] - values[i - 1]); return null; };
  const t10 = crossing(low10), t90 = crossing(high90);
  let peakIndex = 1; for (let i = 2; i < values.length - 1; i++) if (values[i] > values[peakIndex]) peakIndex = i;
  return [
    { label: 'Valeur finale', value: finalValue, unit: '' },
    { label: 'Dépassement D%', value: overshootPct, unit: '%' },
    { label: 'Temps établissement 5%', value: settling, unit: 's' },
    ...(t10 !== null && t90 !== null ? [{ label: 'Temps de montée 10–90%', value: t90 - t10, unit: 's' }] : []),
    ...(peakIndex > 1 && values[peakIndex] > finalValue * 1.001 ? [{ label: 'Pseudo-période (premier pic)', value: time[peakIndex], unit: 's' }] : []),
    { label: 'Erreur statique', value: Math.abs(finalValue - values[values.length - 1]), unit: '' },
  ];
}

/** Routh-Hurwitz first-column sign test for denominator coefficients in descending powers. */
export function routhHurwitz(coefficients: number[]) {
  const cfs = coefficients.filter((value) => Number.isFinite(value));
  if (cfs.length < 2 || Math.abs(cfs[0]) < 1e-14) return { stable: false, signChanges: 0, firstColumn: [] as number[] };
  const rows = cfs.length; const cols = Math.ceil(rows / 2); const table = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let j = 0; j < cols; j++) { table[0][j] = cfs[2 * j] ?? 0; table[1][j] = cfs[2 * j + 1] ?? 0; }
  for (let i = 2; i < rows; i++) {
    const pivot = Math.abs(table[i - 1][0]) < 1e-12 ? 1e-12 : table[i - 1][0];
    for (let j = 0; j < cols - 1; j++) table[i][j] = (pivot * table[i - 2][j + 1] - table[i - 2][0] * table[i - 1][j + 1]) / pivot;
    if (table[i].every((v) => Math.abs(v) < 1e-12)) { const power = rows - i - 1; for (let j = 0; j < cols; j++) table[i][j] = (power - 2 * j) * table[i - 1][j]; }
  }
  const firstColumn = table.map((row) => row[0]); let signChanges = 0;
  for (let i = 1; i < firstColumn.length; i++) if (firstColumn[i] * firstColumn[i - 1] < 0) signChanges++;
  return { stable: signChanges === 0 && firstColumn[0] > 0, signChanges, firstColumn };
}

export function complexMagnitudePhase(real: number, imag: number) { return { magnitude: Math.hypot(real, imag), phaseRadians: Math.atan2(imag, real), phaseDegrees: Math.atan2(imag, real) * 180 / Math.PI }; }
