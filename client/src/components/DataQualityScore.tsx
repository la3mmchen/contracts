import { t } from '@/i18n';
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
    <Panel title={t.quality.title} action={<span className="text-sm font-semibold tabular-nums">{t.formats.percent(quality.percentage)}</span>}>
      <Progress value={Math.min(quality.percentage, 100)} className="h-1.5" aria-label={t.quality.title} />
      <p className="mt-2 text-xs text-muted-foreground">
        {t.quality.points(quality.score, quality.maxScore)}
        {bonus > 0 && ` ${t.quality.bonus(bonus)}`}
      </p>
      {missing === 0 && quality.suggestions.length === 0 ? (
        <p className="mt-2 text-sm">{t.quality.complete}</p>
      ) : (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
            {missing > 0 ? t.quality.missing(missing) : t.quality.suggestions}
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
            {t.quality.fillIn}
          </Button>
        </details>
      )}
    </Panel>
  );
};
