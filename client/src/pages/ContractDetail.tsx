import { useCallback, useEffect, useMemo } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, ChevronLeft, ChevronRight, Loader2, Pencil, Pin, User } from 'lucide-react';
import { t } from '@/i18n';
import { Contract, ContractFilters } from '@/types/contract';
import { useContracts } from '@/contexts/ContractsContext';
import { useContractDialogs } from '@/contexts/ContractDialogsContext';
import { usePaperlessDocuments } from '@/hooks/usePaperlessDocuments';
import { useDocumentLinks } from '@/hooks/useReview';
import { toast } from '@/hooks/use-toast';
import { getFrequencyDisplayName } from '@/config/frequencies';
import { amountToInput, parseAmount } from '@/lib/amount';
import { filterContracts, getActiveFilters, parseFilters, serializeFilters } from '@/lib/contractFilters';
import { isIncome } from '@/lib/cost';
import { daysUntil, formatDate } from '@/lib/dates';
import { folderLink } from '@/lib/folder';
import { LIST_PATH, INSIGHTS_PATH } from '@/lib/overview';
import { shouldIgnoreShortcut } from '@/lib/keyboard';
import { formatRelativeTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Chip, StatusChip } from '@/components/Chip';
import { DataQualityScore } from '@/components/DataQualityScore';
import { NotesSection } from '@/components/NotesSection';
import { PaperlessDocuments } from '@/components/PaperlessDocuments';
import { ContractActionsMenu } from '@/components/contracts/ContractActionsMenu';
import { ContractAmount } from '@/components/contracts/ContractAmount';
import { CategoryChip, ContractFlags } from '@/components/contracts/ContractChips';
import { EndDate } from '@/components/contracts/EndDate';
import { ConnectionsPanel } from '@/components/detail/ConnectionsPanel';
import { CoversPanel } from '@/components/detail/CoversPanel';
import { DetailsPanel } from '@/components/detail/DetailsPanel';
import { InlineEdit } from '@/components/detail/InlineEdit';
import { TermsPanel } from '@/components/detail/TermsPanel';

const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="min-w-0 bg-card px-4 py-3">
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="mt-0.5 break-words text-sm font-medium">{children}</dd>
  </div>
);

/** Connected contracts that have ended or end within 30 days. */
const isEnding = (contract: Contract) => {
  if (['cancelled', 'terminated', 'closed'].includes(contract.status)) return true;
  const days = daysUntil(contract.endDate);
  return days !== null && Math.abs(days) <= 30;
};

const ContractDetail = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { search, state } = useLocation();
  const from = (state as { from?: string } | null)?.from;
  const fromOverview = from === 'overview';
  const fromFolder = from === 'folder';
  const { contracts, loading, updateContract } = useContracts();
  const { openEdit } = useContractDialogs();
  const contract = contracts.find((c) => c.id === id);

  const { documents, isConfigured } = usePaperlessDocuments(contract?.id, contract?.paperlessTag, contract?.paperlessCorrespondent);
  const { links } = useDocumentLinks(id ?? '');
  const documentCount = new Set([...documents.map((d) => d.id), ...links.map((l) => l.documentId)]).size;

  // Previous and next follow the filters of the list this page was opened from.
  const filters = useMemo(() => parseFilters(new URLSearchParams(search)), [search]);
  const siblings = useMemo(() => filterContracts(contracts, filters), [contracts, filters]);
  const index = siblings.findIndex((c) => c.id === id);
  const goTo = useCallback((target?: Contract) => target && navigate({ pathname: `/contract/${target.id}`, search }, { state }), [navigate, search, state]);
  const goBack = useCallback(() => navigate(fromFolder ? folderLink(id ?? '') : fromOverview ? INSIGHTS_PATH : { pathname: LIST_PATH, search }), [navigate, search, id, fromFolder, fromOverview]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnoreShortcut(event)) return;
      if (event.key === 'Escape') return goBack();
      if (index < 0 || siblings.length < 2) return;
      const target = {
        ArrowLeft: siblings[index - 1],
        ArrowRight: siblings[index + 1],
        Home: siblings[0],
        End: siblings[siblings.length - 1],
      }[event.key];
      if (target && target.id !== id) {
        event.preventDefault();
        goTo(target);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [goBack, goTo, id, index, siblings]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-3 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" />
        {t.detail.loading}
      </div>
    );
  }

  if (!contract) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 text-center">
        <div>
          <h1 className="text-lg font-semibold">{t.detail.notFound}</h1>
          <p className="text-sm text-muted-foreground">{t.detail.notFoundText}</p>
        </div>
        <Button asChild>
          <Link to={LIST_PATH}>{t.detail.backToList}</Link>
        </Button>
      </div>
    );
  }

  // Failures already show a toast.
  const update = (contractId: string, patch: Partial<Contract>) => void updateContract(contractId, patch).catch(() => undefined);
  const saveAmount = (text: string) => {
    const amount = parseAmount(text);
    if (amount === null) return void toast({ title: t.money.amountNotChanged, description: t.money.invalidAmount, variant: 'destructive' });
    // Income entered as a negative amount stays income.
    update(contract.id, { amount, ...(isIncome(contract) && { direction: 'income' }) });
  };
  const showFiltered = (patch: Partial<ContractFilters>) =>
    navigate({ pathname: LIST_PATH, search: serializeFilters({ sortBy: 'updatedAt', sortOrder: 'desc', ...patch }).toString() });
  const showBy = <K extends keyof ContractFilters>(key: K, value: ContractFilters[K]) => showFiltered({ [key]: value });
  const activeFilters = search ? getActiveFilters(filters) : [];
  const ending = contracts.filter((c) => contract.connections?.includes(c.contractId) && isEnding(c));

  return (
    <div className="space-y-5" key={contract.id}>
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" size="sm" className="-ml-3 min-w-0 text-muted-foreground" onClick={goBack}>
          <ArrowLeft />
          <span className="truncate">
            {fromFolder ? t.folder.title : fromOverview ? t.overview.title : t.detail.listWithFilters(activeFilters.map((f) => f.label).join(', '))}
          </span>
        </Button>
        {index >= 0 && siblings.length > 1 && (
          <div className="flex shrink-0 items-center gap-1 text-sm text-muted-foreground">
            <span className="tabular-nums">{t.common.position(index + 1, siblings.length)}</span>
            <Button
              variant="ghost"
              size="icon"
              disabled={index === 0}
              onClick={() => goTo(siblings[index - 1])}
              aria-label={t.detail.previous}
              title={siblings[index - 1]?.name}
            >
              <ChevronLeft />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              disabled={index === siblings.length - 1}
              onClick={() => goTo(siblings[index + 1])}
              aria-label={t.detail.next}
              title={siblings[index + 1]?.name}
            >
              <ChevronRight />
            </Button>
          </div>
        )}
      </div>

      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold leading-tight tracking-tight">
            <InlineEdit label={t.fields.name} editLabel={t.detail.editName} value={contract.name} isValid={Boolean} onSave={(name) => update(contract.id, { name })}>
              {contract.pinned && <Pin className="mr-2 inline h-4 w-4 fill-current text-primary" aria-label={t.fields.pinned} />}
              {contract.name}
            </InlineEdit>
          </h1>
          <div className="mt-1 text-muted-foreground">
            <InlineEdit label={t.fields.company} editLabel={t.detail.editCompany} value={contract.company || ''} onSave={(company) => update(contract.id, { company })}>
              {contract.company || t.detail.addCompany}
            </InlineEdit>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {contract.status === 'active' && <StatusChip status="active" onClick={() => showBy('status', 'active')} />}
            <ContractFlags contract={contract} onFilter={showBy} />
            <CategoryChip contract={contract} onFilter={showBy} />
            {contract.familyMember && (
              <Chip onClick={() => showBy('familyMember', contract.familyMember!.trim())} title={t.detail.byPerson}>
                <User />
                {contract.familyMember}
              </Chip>
            )}
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" onClick={() => update(contract.id, {})} title={t.detail.checkedHint}>
            <CheckCircle2 />
            {t.detail.checked}
          </Button>
          <Button onClick={() => openEdit(contract)}>
            <Pencil />
            {t.detail.edit}
          </Button>
          <ContractActionsMenu contract={contract} detail onDeleted={() => navigate(fromFolder ? '/' : fromOverview ? INSIGHTS_PATH : { pathname: LIST_PATH, search }, { replace: true })} />
        </div>
      </header>

      {ending.length > 0 && (
        <div className="flex gap-3 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <p>
            {t.detail.endingBefore}{' '}
            {ending.map((c, i) => (
              <span key={c.id}>
                {i > 0 && ', '}
                <Link to={{ pathname: `/contract/${c.id}`, search }} className="font-medium underline">
                  {c.name}
                </Link>
              </span>
            ))}
            {t.detail.endingAfter}
          </p>
        </div>
      )}

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-3">
        <Fact label={isIncome(contract) ? t.detail.income : t.detail.cost}>
          <InlineEdit
            label={t.fields.amount}
            editLabel={t.detail.editAmount}
            inputMode="decimal"
            value={amountToInput(Math.abs(contract.amount ?? 0))}
            onSave={saveAmount}
          >
            <ContractAmount contract={contract} />{' '}
            <span className="font-normal text-muted-foreground">{getFrequencyDisplayName(contract.frequency).toLowerCase()}</span>
          </InlineEdit>
        </Fact>
        <Fact label={t.detail.term}>
          <EndDate contract={contract} />
          <span className="block font-normal text-muted-foreground">{t.detail.since(formatDate(contract.startDate))}</span>
        </Fact>
        <Fact label={t.fields.contractId}>{contract.contractId}</Fact>
        <Fact label={t.fields.reference}>{contract.reference || '–'}</Fact>
        <Fact label={t.detail.lastUpdated}>
          <span title={formatDate(contract.updatedAt)}>{formatRelativeTime(contract.updatedAt)}</span>
        </Fact>
        <Fact label={t.fields.created}>{formatDate(contract.createdAt)}</Fact>
      </dl>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <PaperlessDocuments contract={contract} />
          <DetailsPanel contract={contract} onEdit={() => openEdit(contract)} onTag={(tag) => showFiltered({ tags: [tag] })} />
        </div>
        <div className="min-w-0 space-y-5">
          <TermsPanel contract={contract} onUpdate={updateContract} />
          <CoversPanel contract={contract} />
          <NotesSection contract={contract} onUpdate={updateContract} />
          <ConnectionsPanel contract={contract} contracts={contracts} onUpdate={update} />
          <DataQualityScore
            contract={contract}
            onEdit={() => openEdit(contract)}
            paperlessDocumentCount={documentCount}
            paperlessConfigured={isConfigured}
          />
        </div>
      </div>
    </div>
  );
};

export default ContractDetail;
