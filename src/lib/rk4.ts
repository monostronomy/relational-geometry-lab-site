/** One classical fourth-order step for an autonomous model. Inputs are retained. */
export function rk4(state: readonly number[], step: number, derivative: (state: readonly number[]) => readonly number[]): number[] {
  if (!state.length || !state.every(Number.isFinite) || !Number.isFinite(step)) throw new Error('RK4 needs finite state and step');
  function slope(point: readonly number[]) {
    const result = derivative(point);
    if (result.length !== state.length || !result.every(Number.isFinite)) throw new Error('RK4 derivative has invalid dimension or value');
    return result;
  }
  const next = (k: readonly number[], dt: number) => state.map((value, i) => value + dt * k[i]!);
  const a = slope(state);
  const b = slope(next(a, step / 2));
  const c = slope(next(b, step / 2));
  const d = slope(next(c, step));
  const result = state.map((value, i) => value + step * (a[i]! + 2*b[i]! + 2*c[i]! + d[i]!) / 6);
  if (!result.every(Number.isFinite)) throw new Error('RK4 step exceeded the finite model range');
  return result;
}
