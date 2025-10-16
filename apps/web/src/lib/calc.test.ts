import { describe, it, expect } from 'vitest';
import { computeCalc } from './calc';

describe('computeCalc', () => {
  it('case 1 B=1 S=12 I=0', () => {
    const r = computeCalc(1,12,0,1.45);
    expect(r.P_shared).toBe(6);
    expect(r.delta).toBe(2); // +2 suggestion
  });
  it('case 2 B=8 S=4 I=0', () => {
    const r = computeCalc(8,4,0,1.45);
    expect(r.P_shared).toBe(2);
    expect(r.delta).toBe(-1); // reduce 1
  });
});
