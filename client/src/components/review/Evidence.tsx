import { AlertTriangle } from 'lucide-react';
import { Chip } from '@/components/Chip';
import { getEvidence } from '@/lib/matching';
import type { Suggestion } from '@/services/reviewService';

export const Evidence = ({ suggestion }: { suggestion: Pick<Suggestion, 'source' | 'check'> }) => {
  const { label, hint, tone } = getEvidence(suggestion);
  return (
    <Chip tone={tone} title={hint} className="shrink-0">
      {suggestion.check && <AlertTriangle />}
      {label}
    </Chip>
  );
};
