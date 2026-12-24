import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { AlertCircle, ListChecks, Loader2 } from 'lucide-react';
import { t } from '@/i18n';
import { errorText } from '@/i18n/errors';
import type { AttentionItem, CellMark, CoverageCell, NeedRow, Proposal } from '@/services/overviewService';
import { useContractDialogs } from '@/contexts/ContractDialogsContext';
import { useContracts } from '@/contexts/ContractsContext';
import { useMatcherStatus } from '@/hooks/useMatcher';
import { useAnalysisRuns, useOverviewActions, useStartPage } from '@/hooks/useOverview';
import { toast } from '@/hooks/use-toast';
import { fromAssignment, type ClassifyEntry } from '@/lib/classify';
import { isIncome } from '@/lib/cost';
import { describeMatcherGap, LIST_PATH } from '@/lib/overview';
import { isValidCategory } from '@/lib/utils';
import { AnalyseDialog, AnalysisFooter, AnalysisPanel } from '@/components/overview/AnalysisPanel';
import { AttentionSection } from '@/components/overview/AttentionSection';
import { ClassifyDialog } from '@/components/overview/ClassifyDialog';
import { CoverageSection } from '@/components/overview/CoverageSection';
import { DeadlineSection } from '@/components/overview/DeadlineSection';
import { MoneySection } from '@/components/overview/MoneySection';
import { ProposalDialog } from '@/components/overview/ProposalDialog';
import { SettingsDialog } from '@/components/overview/SettingsDialog';
import { Button } from '@/components/ui/button';
import { ToastAction } from '@/components/ui/toast';
import Index from './Index';

const INSURANCE_NEEDS = ['health', 'liability', 'disability', 'retirement', 'life', 'accident', 'supplementary-health', 'contents', 'legal'];

const OverviewPage = () => {
  const { contracts, loading } = useContracts();
  const { openAdd, openEdit } = useContractDialogs();
  const { data, error, isLoading, isFetching, refetch, analysis, hasNew } = useStartPage();
  const matcher = useMatcherStatus();
  const runs = useAnalysisRuns();
  const { dismiss, mark } = useOverviewActions();
  const [queue, setQueue] = useState<Proposal[] | null>(null);
  const [toClassify, setToClassify] = useState<ClassifyEntry[] | null>(null);
  const [dialog, setDialog] = useState<'analyse' | 'settings' | null>(null);

  if (loading || isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-3 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" />
        {t.overview.loading}
      </div>
    );
  }
  // An older server without the overview: the list is the start page, as before.
  if (data === null) return <Navigate to={LIST_PATH} replace />;
  if (!data || !analysis) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight">{t.overview.title}</h1>
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm">
          <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
          <span className="min-w-0 flex-1 break-words">
            <span className="font-medium">{t.overview.loadFailed}</span> {errorText(error)}
          </span>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            {t.common.retry}
          </Button>
        </div>
        <Button variant="outline" asChild>
          <Link to={LIST_PATH}>{t.overview.openList}</Link>
        </Button>
      </div>
    );
  }
  if (contracts.length === 0) return <Index />;

  const { coverage, assignments } = data;
  const contractOf = (id: string) => contracts.find((c) => c.id === id);
  const isIncomeContract = (id: string) => {
    const contract = contractOf(id);
    if (contract?.direction) return contract.direction === 'income';
    return (!!contract && isIncome(contract)) || assignments.some((a) => a.contractId === id && a.direction === 'income');
  };
  const assumedIncome = data.money.contracts.filter((line) => {
    const contract = contractOf(line.contractId);
    return line.direction === 'income' && !!contract && !isIncome(contract);
  }).length;
  const unsorted = assignments.filter((a) => !a.analysed).map((a) => a.contractId);
  const suggested = assignments.length - unsorted.length;

  const confirmNeeds = (ids?: string[]) => {
    const chosen = assignments.filter((a) => !ids || ids.includes(a.contractId));
    if (chosen.length > 0) setToClassify(chosen.map((a) => fromAssignment(a, contractOf(a.contractId), coverage.people)));
  };
  const handleDismiss = (item: AttentionItem, dismissed: boolean) =>
    dismiss.mutate(
      { id: item.id, dismissed },
      {
        onSuccess: () =>
          toast({
            title: dismissed ? t.overview.hidden : t.overview.backOnList,
            description: item.contractName,
            action: dismissed ? (
              <ToastAction altText={t.common.undo} onClick={() => dismiss.mutate({ id: item.id, dismissed: false })}>
                {t.common.undo}
              </ToastAction>
            ) : undefined,
          }),
      },
    );
  const handleMark = (need: NeedRow, cell: CoverageCell, next: CellMark | null) => mark.mutate({ needId: need.id, person: cell.person, mark: next });
  const handleAdd = (need: NeedRow, cell: CoverageCell) => {
    // The server translates the groups, so the ids decide as well.
    const category = [need.group.toLowerCase(), INSURANCE_NEEDS.includes(need.id) && 'insurance'].find((c) => c && isValidCategory(c));
    openAdd({
      name: need.label,
      familyMember: cell.person ?? coverage.people.find((p) => p.shared)?.name,
      needs: [need.id],
      ...(category && { category }),
    });
  };

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">{t.overview.title}</h1>

      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm">
          <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
          <span className="min-w-0 flex-1 break-words">{t.overview.updateFailed(errorText(error))}</span>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            {t.common.retry}
          </Button>
        </div>
      )}
      <AnalysisPanel
        analysis={analysis}
        runs={runs}
        hasNew={hasNew}
        loading={isFetching}
        onLoad={() => void refetch()}
        onStart={() => setDialog('analyse')}
      />
      {suggested > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-info/25 bg-info/10 px-4 py-3 text-sm">
          <ListChecks className="h-4 w-4 shrink-0 text-info" />
          <p className="min-w-0 flex-1 basis-56">
            <span className="font-medium">{t.overview.confirmOnce(suggested)}</span> {t.overview.confirmOnceText}
          </p>
          <Button size="sm" className="max-md:h-10" onClick={() => confirmNeeds()}>
            {t.overview.confirm}
          </Button>
        </div>
      )}

      <AttentionSection
        items={data.attention}
        dismissed={data.dismissed}
        busy={dismiss.isPending}
        onReview={setQueue}
        onEdit={(id) => {
          const contract = contractOf(id);
          if (contract) openEdit(contract);
        }}
        onDismiss={handleDismiss}
      />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <MoneySection money={data.money} contracts={contracts} assumedIncome={assumedIncome} onConfirm={() => confirmNeeds()} />
        <div className="min-w-0 lg:order-3 lg:col-span-2">
          <CoverageSection
            coverage={coverage}
            contracts={contracts}
            unsorted={unsorted}
            onMark={handleMark}
            onAdd={handleAdd}
            onConfirm={confirmNeeds}
            onSettings={() => setDialog('settings')}
          />
        </div>
        <DeadlineSection deadlines={data.deadlines} contracts={contracts} />
      </div>
      <AnalysisFooter analysis={analysis} canStart={!analysis.running && !runs.start.isPending} onStart={() => setDialog('analyse')} />

      {queue && (
        <ProposalDialog
          queue={queue}
          nameOf={(id) => contractOf(id)?.name ?? t.common.contract}
          isIncomeContract={isIncomeContract}
          onClose={() => setQueue(null)}
        />
      )}
      {toClassify && <ClassifyDialog entries={toClassify} needs={coverage.needs} people={coverage.people} onClose={() => setToClassify(null)} />}
      {dialog === 'settings' && (
        <SettingsDialog needs={coverage.needs} people={coverage.people} contracts={contracts} onClose={() => setDialog(null)} />
      )}
      {dialog === 'analyse' && (
        <AnalyseDialog
          analysis={analysis}
          gap={describeMatcherGap(matcher.data)}
          automatic={!!matcher.data?.automatic}
          onClose={() => setDialog(null)}
          onStart={() => {
            setDialog(null);
            runs.start.mutate('new');
          }}
        />
      )}
    </div>
  );
};

/** Until now the list was here, so bookmarks with filters have to lead there. */
const StartPage = () => {
  const { search } = useLocation();
  return search ? <Navigate to={{ pathname: LIST_PATH, search }} replace /> : <OverviewPage />;
};

export default StartPage;
