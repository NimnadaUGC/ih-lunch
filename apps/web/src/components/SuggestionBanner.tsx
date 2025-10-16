import React from 'react';
import { CalcResult } from '../lib/calc';

export const SuggestionBanner: React.FC<{ calc: CalcResult }> = ({ calc }) => {
  if (calc.delta === 0) return null;
  const positive = calc.delta > 0;
  return (
    <div className={`mt-4 rounded-md px-4 py-2 text-sm ${positive? 'bg-red-50 text-red-700':'bg-amber-50 text-amber-700'}`}>
      {calc.suggestion}
    </div>
  );
};
