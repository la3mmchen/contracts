import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';

interface QuestionProps {
  text: string;
  children?: ReactNode;
  yes: string;
  no: string;
  busy?: boolean;
  onYes: () => void;
  onNo: () => void;
}

/** One question, two answers. */
export const Question = ({ text, children, yes, no, busy, onYes, onNo }: QuestionProps) => (
  <section className="space-y-3 rounded-lg border border-info/25 bg-info/10 p-4 text-sm">
    <p className="break-words font-medium">{text}</p>
    {children}
    <div className="flex flex-wrap gap-2">
      <Button size="sm" className="max-md:h-10" disabled={busy} onClick={onYes}>
        {yes}
      </Button>
      <Button size="sm" variant="outline" className="max-md:h-10" disabled={busy} onClick={onNo}>
        {no}
      </Button>
    </div>
  </section>
);
