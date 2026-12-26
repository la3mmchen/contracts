import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, ExternalLink, Loader2, X } from 'lucide-react';
import { t } from '@/i18n';
import { errorText } from '@/i18n/errors';
import { useContracts } from '@/contexts/ContractsContext';
import { useCandidateActions } from '@/hooks/useFinder';
import { useFocusTasks } from '@/hooks/useFocusTasks';
import { useOverviewActions } from '@/hooks/useOverview';
import { useSuggestionActions } from '@/hooks/useReview';
import { toast } from '@/hooks/use-toast';
import { formatDate } from '@/lib/dates';
import { askAbout, ROUND_SIZE, saveLater, type Task } from '@/lib/focus';
import { loadAcceptedDoubles, saveAcceptedDoubles } from '@/lib/folder';
import { smartApi } from '@/services/smartApi';
import { FoundDialog } from '@/components/folder/FolderDialogs';
import { Button } from '@/components/ui/button';

interface CardProps {
  about?: string;
  question: string;
  children?: ReactNode;
  yes: string;
  no: string;
  busy: boolean;
  onYes: () => void;
  onNo: () => void;
  /** Left out if "no" already means that. */
  onLater?: () => void;
}

const Card = ({ about, question, children, yes, no, busy, onYes, onNo, onLater }: CardProps) => (
  <section aria-live="polite" className="rounded-xl border bg-card p-6 md:p-10">
    {about && <p className="break-words text-sm text-muted-foreground">{about}</p>}
    <h1 className="mt-2 break-words text-xl font-semibold leading-snug md:text-2xl">{question}</h1>
    {children && <div className="mt-3 text-sm text-muted-foreground">{children}</div>}
    <div className="mt-8 grid gap-3 sm:grid-cols-2">
      <Button size="lg" className="h-auto min-h-12 whitespace-normal py-2" disabled={busy} onClick={onYes}>
        {busy && <Loader2 className="animate-spin" />}
        {yes}
      </Button>
      <Button size="lg" variant="outline" className="h-auto min-h-12 whitespace-normal py-2" disabled={busy} onClick={onNo}>
        {no}
      </Button>
    </div>
    {onLater && (
      <Button variant="ghost" className="mt-3 w-full text-muted-foreground" disabled={busy} onClick={onLater}>
        {t.focus.later}
      </Button>
    )}
  </section>
);

const Source = ({ href, children }: { href?: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
    {children}
    <ExternalLink className="ml-1 inline h-3 w-3" aria-label={t.common.opensInPaperless} />
  </a>
);

const TaskCard = ({ task, onNext }: { task: Task; onNext: () => void }) => {
  const { contracts, updateContract } = useContracts();
  const { accept, reject, dismiss } = useOverviewActions();
  const { acceptMany } = useSuggestionActions();
  const { setStatus } = useCandidateActions();
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);

  const busy = accept.isPending || reject.isPending || dismiss.isPending || acceptMany.isPending || setStatus.isPending || saving;
  const onError = (error: Error) => toast({ title: t.overview.nothingChanged, description: errorText(error), variant: 'destructive' });
  const answered = { onSuccess: onNext, onError };
  const onLater = () => {
    saveLater(task.key);
    onNext();
  };
  const save = async (updates: Parameters<typeof updateContract>[1]) => {
    setSaving(true);
    try {
      await updateContract(task.kind === 'ended' ? task.line.contract.id : '', updates);
      onNext();
    } catch {
      // The context shows the error itself.
    } finally {
      setSaving(false);
    }
  };

  if (task.kind === 'links') {
    return (
      <Card
        question={t.focus.links(task.ids.length)}
        yes={t.focus.linksYes}
        no={t.focus.linksNo}
        busy={busy}
        onYes={() =>
          acceptMany.mutate(task.ids, {
            onSuccess: ({ accepted }) => {
              toast({ title: t.focus.linked(accepted.length) });
              onNext();
            },
          })
        }
        onNo={onLater}
      >
        {t.focus.linksText(task.contracts)}{' '}
        <Link to="/review" className="text-primary hover:underline">
          {t.focus.linksLook}
        </Link>
      </Card>
    );
  }

  if (task.kind === 'found') {
    const { candidate } = task.line;
    return (
      <>
        <Card
          question={t.folder.foundTitle(candidate.provider)}
          about={candidate.subjects.join(', ')}
          yes={t.folder.yesAdd}
          no={t.folder.noDismiss}
          busy={busy}
          onYes={() => setAdding(true)}
          onNo={() => setStatus.mutate({ id: candidate.id, status: 'dismissed' }, { onSuccess: onNext })}
          onLater={onLater}
        >
          {t.folder.foundIn(candidate.documents.length)}
        </Card>
        {adding && <FoundDialog line={task.line} contracts={contracts} onClose={() => setAdding(false)} onDone={onNext} />}
      </>
    );
  }

  const { contract } = task.line;
  const about = [contract.name, contract.company, task.line.persons].filter(Boolean).join(' · ');

  if (task.kind === 'ended') {
    return (
      <Card
        about={about}
        question={task.line.ended === 'end-date' ? t.folder.questions.endDatePassed(formatDate(contract.endDate)) : t.folder.questions.silent}
        yes={t.folder.questions.stillRunning}
        no={t.folder.questions.isOver}
        busy={busy}
        onYes={() => {
          if (task.line.ended === 'end-date') void save({ endDate: '' });
          else if (task.line.silentId) dismiss.mutate({ id: task.line.silentId, dismissed: true }, { onSuccess: onNext });
        }}
        onNo={() => void save({ status: 'terminated' })}
        onLater={onLater}
      />
    );
  }

  if (task.kind === 'double') {
    const { double } = task;
    const others = double.contractIds.filter((id) => id !== contract.id).map((id) => contracts.find((c) => c.id === id)?.name ?? t.common.contract);
    return (
      <Card
        about={about}
        question={t.folder.questions.double(double.need.label, double.persons.join(', '), others.join(', '))}
        yes={t.folder.questions.keepBoth}
        no={t.focus.decideLater}
        busy={busy}
        onYes={() => {
          // The demo starts afresh every time.
          void smartApi.isDemoMode().then((isDemo) => !isDemo && saveAcceptedDoubles([...loadAcceptedDoubles(), double.key]));
          onNext();
        }}
        onNo={onLater}
      />
    );
  }

  const { proposal } = task;
  return (
    <Card
      about={about}
      question={askAbout(proposal)}
      yes={t.folder.questions.yesChange}
      no={t.folder.questions.noChange}
      busy={busy}
      onYes={() => accept.mutate({ proposal }, answered)}
      onNo={() => reject.mutate(proposal.id, answered)}
      onLater={onLater}
    >
      {t.folder.questions.source}{' '}
      <Source href={proposal.paperlessUrl}>
        {proposal.documentTitle}, {formatDate(proposal.documentDate)}
      </Source>
    </Card>
  );
};

const Round = ({ tasks, onAgain }: { tasks: Task[]; onAgain: () => void }) => {
  // Fixed for the whole round: answers reload the data, but the next question must not jump.
  const [round] = useState(() => tasks.slice(0, ROUND_SIZE));
  const [step, setStep] = useState(0);
  const task = round[step];
  if (!task) {
    return (
      <section className="rounded-xl border bg-card p-6 text-center md:p-10">
        <Check className="mx-auto h-8 w-8 text-success" aria-hidden />
        <h1 className="mt-4 text-xl font-semibold">{t.focus.done}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t.focus.doneText}</p>
        <Button size="lg" className="mt-8" asChild>
          <Link to="/">{t.focus.back}</Link>
        </Button>
        {tasks.length > 0 && round.length > 0 && (
          <Button variant="ghost" className="mt-3 w-full text-muted-foreground" onClick={onAgain}>
            {t.focus.again}
          </Button>
        )}
      </section>
    );
  }
  return (
    <>
      <div className="mb-4 flex items-center gap-1.5" role="img" aria-label={t.focus.step(step + 1, round.length)}>
        {round.map((entry, index) => (
          <span key={entry.key} className={`h-1.5 flex-1 rounded-full ${index <= step ? 'bg-primary' : 'bg-border'}`} />
        ))}
      </div>
      <TaskCard key={task.key} task={task} onNext={() => setStep((n) => n + 1)} />
    </>
  );
};

/** A short round of questions, one at a time, without the menu and the lists around it. */
const Focus = () => {
  const { tasks, isWaiting, error } = useFocusTasks();
  const [round, setRound] = useState(0);
  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-4 flex justify-end">
        <Button variant="ghost" size="sm" className="text-muted-foreground max-md:h-10" asChild>
          <Link to="/">
            <X />
            {t.focus.stop}
          </Link>
        </Button>
      </div>
      {tasks ? (
        <Round key={round} tasks={tasks} onAgain={() => setRound((n) => n + 1)} />
      ) : isWaiting ? (
        <Loader2 className="mx-auto my-24 h-6 w-6 animate-spin text-muted-foreground" aria-label={t.common.loading} />
      ) : (
        <p role="alert" className="rounded-lg border bg-card px-4 py-3 text-sm">{error ? errorText(error) : t.focus.doneText}</p>
      )}
    </div>
  );
};

export default Focus;
