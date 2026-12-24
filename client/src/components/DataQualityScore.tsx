import { calculateDataQualityScore } from '@/lib/dataQualityCalculator';
import { Contract } from '@/types/contract';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Panel } from '@/components/Panel';

interface DataQualityScoreProps {
  contract: Contract;
  onEdit: () => void;
  paperlessDocumentCount?: number;
  paperlessConfigured?: boolean;
}

export const DataQualityScore = ({ contract, onEdit, paperlessDocumentCount, paperlessConfigured }: DataQualityScoreProps) => {
  const quality = calculateDataQualityScore(contract, { paperlessDocumentCount, paperlessConfigured });
  const bonus = quality.score - quality.maxScore;
  const missing = quality.missingFields.length;

  return (
    <Panel title="Data quality" action={<span className="text-sm font-semibold tabular-nums">{quality.percentage}%</span>}>
      <Progress value={Math.min(quality.percentage, 100)} className="h-1.5" aria-label="Data quality" />
      <p className="mt-2 text-xs text-muted-foreground">
        {quality.score} of {quality.maxScore} points
        {bonus > 0 && ` (${bonus} bonus)`}
      </p>
      {missing === 0 && quality.suggestions.length === 0 ? (
        <p className="mt-2 text-sm">Everything important is filled in.</p>
      ) : (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
            {missing > 0 ? `${missing} ${missing === 1 ? 'field' : 'fields'} missing` : 'Suggestions'}
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {quality.missingFields.map((field) => (
              <li key={field}>{field}</li>
            ))}
          </ul>
          {quality.suggestions.slice(0, 2).map((suggestion) => (
            <p key={suggestion} className="mt-2 text-muted-foreground">
              {suggestion}
            </p>
          ))}
          <Button variant="outline" size="sm" className="mt-3" onClick={onEdit}>
            Fill in
          </Button>
        </details>
      )}
    </Panel>
  );
};
