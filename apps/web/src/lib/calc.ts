export type CalcResult = {
  P_shared: number;
  P_single: number;
  totalPacketsToOrder: number;
  adequacy: 'too_low' | 'good' | 'too_high';
  suggestion: string;
  actualR: number;
  delta: number;
};

export function computeCalc(B: number, S: number, I: number, R: number = 1.45): CalcResult {
  const P_shared = Math.ceil(S / 2);
  const P_single = I;
  const people = S + B;
  const packets = B + P_shared;
  const actualR = people / Math.max(1, packets);
  const P_shared_reco = Math.max(0, Math.ceil(people / R) - B);
  const delta = P_shared_reco - P_shared;
  let adequacy: CalcResult['adequacy'] = 'good';
  if (actualR > 1.6) adequacy = 'too_low';
  else if (actualR < 1.3) adequacy = 'too_high';
  const suggestion = delta > 0 ? `Order +${delta} more shared packet(s)` : (delta < 0 ? `Reduce ${Math.abs(delta)} shared packet(s)` : 'Looks good');
  return { P_shared, P_single, totalPacketsToOrder: P_shared + P_single, adequacy, suggestion, actualR: +actualR.toFixed(2), delta };
}
