import { useState } from 'react';
import { ExternalLink, Loader2, Plus } from 'lucide-react';
import { t } from '@/i18n';
import { errorText } from '@/i18n/errors';
import type { Contract } from '@/types/contract';
import type { CellMark, NeedRow } from '@/services/overviewService';
import { useCandidateActions } from '@/hooks/useFinder';
import { useOverviewActions } from '@/hooks/useOverview';
import { toast } from '@/hooks/use-toast';
import { formatDate } from '@/lib/dates';
import type { FoundLine, NeedLine } from '@/lib/folder';
import { isValidCategory } from '@/lib/utils';
import { LinkContractDialog } from '@/components/finder/FinderDialogs';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

interface NeedDialogProps {
  line: NeedLine;
  onMark: (need: NeedRow, person: string | null, mark: CellMark | null) => void;
  onAdd: (need: NeedRow, person: string | null) => void;
  onClose: () => void;
}

/** A gap, or something that is covered elsewhere: one row for each person. */
export const NeedDialog = ({ line, onMark, onAdd, onClose }: NeedDialogProps) => {
  const { need, kind } = line;
  const persons = need.scope === 'household' ? [null] : line.persons;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <div className="space-y-1.5 pr-6">
          <DialogTitle className="break-words leading-snug">{need.label}</DialogTitle>
          <DialogDescription>{kind === 'gap' ? t.folder.gapText : t.folder.elsewhereText}</DialogDescription>
        </div>
        <ul className="divide-y">
          {persons.map((person) => (
            <li key={person ?? ''} className="space-y-2 py-3 first:pt-0 last:pb-0">
              {person && <p className="text-sm font-medium">{person}</p>}
              <div className="flex flex-wrap gap-2">
                {kind === 'gap' ? (
                  <>
                    <Button size="sm" variant="outline" className="max-md:h-10" onClick={() => onMark(need, person, 'not-needed')}>
                      {t.folder.notNeeded}
                    </Button>
                    <Button size="sm" variant="outline" className="max-md:h-10" onClick={() => onMark(need, person, 'elsewhere')}>
                      {t.folder.haveElsewhere}
                    </Button>
                    <Button size="sm" variant="ghost" className="max-md:h-10" onClick={() => onAdd(need, person)}>
                      <Plus />
                      {t.common.addContract}
                    </Button>
                  </>
                ) : (
                  <Button size="sm" variant="outline" className="max-md:h-10" onClick={() => onMark(need, person, null)}>
                    {t.folder.noLongerElsewhere}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
};

interface FoundDialogProps {
  line: FoundLine;
  contracts: Contract[];
  onClose: () => void;
  /** Added or linked, not just closed. */
  onDone?: () => void;
}

/** Shows what was found. Every subject becomes a contract of its own. */
export const FoundDialog = ({ line, contracts, onClose, onDone }: FoundDialogProps) => {
  const { candidate, need } = line;
  const { create, link } = useCandidateActions();
  const { classify } = useOverviewActions();
  const [linking, setLinking] = useState(false);
  const several = candidate.subjects.length > 1;
  const [subjects, setSubjects] = useState(candidate.subjects);
  const busy = create.isPending || classify.isPending;

  const add = async () => {
    const chosen = several ? subjects : [null];
    const category = isValidCategory(candidate.category) ? candidate.category : undefined;
    try {
      const created: Contract[] = [];
      for (const subject of chosen) {
        const documents = subject ? candidate.documents.filter((d) => d.subject === subject) : candidate.documents;
        created.push(
          await create.mutateAsync({
            id: candidate.id,
            input: {
              documentIds: documents.map((d) => d.documentId),
              name: [candidate.provider, subject ?? candidate.subjects[0]].filter(Boolean).join(' '),
              company: candidate.provider,
              category,
            },
          }),
        );
      }
      // With several subjects nobody knows which one fits the need.
      if (need && !several) await classify.mutateAsync([{ contractId: created[0].id, needs: [need.id], coveredPersons: [] }]);
      toast({ title: t.folder.added(created.length), description: candidate.provider });
      onClose();
      onDone?.();
    } catch (error) {
      toast({ title: t.folder.notAdded, description: errorText(error as Error), variant: 'destructive' });
      onClose();
    }
  };

  if (linking) {
    const documentIds = candidate.documents.map((d) => d.documentId);
    return (
      <LinkContractDialog
        candidate={candidate}
        documentIds={documentIds}
        contracts={contracts}
        busy={link.isPending}
        error={link.error}
        onClose={() => setLinking(false)}
        onLink={(contractId) => link.mutate({ id: candidate.id, contractId, documentIds }, { onSuccess: () => { onClose(); onDone?.(); } })}
      />
    );
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <div className="space-y-1.5 pr-6">
          <DialogTitle className="break-words leading-snug">{t.folder.foundTitle(candidate.provider)}</DialogTitle>
          <DialogDescription>{several ? t.folder.foundSeveral : t.folder.foundText}</DialogDescription>
        </div>
        {several && (
          <ul>
            {candidate.subjects.map((subject) => (
              <li key={subject}>
                <label className="flex min-h-10 cursor-pointer items-center gap-3 text-sm font-medium">
                  <Checkbox
                    checked={subjects.includes(subject)}
                    onCheckedChange={(next) => setSubjects(next === true ? [...subjects, subject] : subjects.filter((s) => s !== subject))}
                  />
                  {subject}
                </label>
              </li>
            ))}
          </ul>
        )}
        <ul className="divide-y border-y text-sm">
          {candidate.documents.map((d) => (
            <li key={d.documentId} className="py-2">
              <a href={d.paperlessUrl} target="_blank" rel="noopener noreferrer" className="hover:text-primary hover:underline">
                {d.title}
                <ExternalLink className="ml-1.5 inline h-3 w-3 text-muted-foreground" aria-label={t.common.opensInPaperless} />
              </a>
              <span className="block text-xs text-muted-foreground">{formatDate(d.created)}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || (several && subjects.length === 0)} onClick={() => void add()}>
            {busy && <Loader2 className="animate-spin" />}
            {t.folder.yesAdd}
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => setLinking(true)}>
            {t.folder.belongsToOther}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
