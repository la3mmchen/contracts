import { Button } from '@/components/ui/button';

interface ShowMoreProps {
  /** How many entries are not shown yet. */
  hidden: number;
  step: number;
  onClick: () => void;
}

export const ShowMore = ({ hidden, step, onClick }: ShowMoreProps) =>
  hidden > 0 ? (
    <Button variant="outline" size="sm" className="w-full max-md:h-10" onClick={onClick}>
      Show {Math.min(step, hidden)} more of {hidden.toLocaleString('en')}
    </Button>
  ) : null;
