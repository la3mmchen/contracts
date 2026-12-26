import type { Suggestion } from '@/services/reviewService';
import type { Proposal } from '@/services/overviewService';
import { t } from '@/i18n';
import { formatPayment } from '@/lib/cost';
import { formatDate } from '@/lib/dates';
import type { ContractLine, Double, Folder, FoundLine } from '@/lib/folder';
import { describeNotice } from '@/lib/overview';

/*
 * One question at a time. The whole pile is never shown or counted: a round is
 * short, and it starts with the answers that matter most.
 */

export const ROUND_SIZE = 5;

export type Task =
  | { kind: 'links'; key: string; ids: string[]; contracts: number }
  | { kind: 'ended'; key: string; line: ContractLine }
  | { kind: 'found'; key: string; line: FoundLine }
  | { kind: 'double'; key: string; line: ContractLine; double: Double }
  | { kind: 'proposal'; key: string; line: ContractLine; proposal: Proposal };

export const askAbout = ({ kind, current, proposed }: Proposal): string => {
  const { questions } = t.folder;
  if (kind === 'price') return questions.price(formatPayment(proposed), current.amount ? formatPayment(current) : null);
  if (kind === 'ended') {
    const date = proposed.endDate ?? current.endDate;
    return questions.ended(date ? formatDate(date) : null);
  }
  return questions.terms(describeNotice(proposed.terms), proposed.terms?.termEnd ? formatDate(proposed.terms.termEnd) : null);
};

const contractOf = (task: Task) => ('line' in task && task.line.kind === 'contract' ? task.line.contract.id : null);

/** Everything worth asking, most important first. Questions about the same contract stay together. */
export const buildTasks = (folder: Folder, suggestions: Suggestion[], later: string[]): Task[] => {
  const lines = folder.areas.flatMap((area) => area.lines);
  const tasks: Task[] = [];

  // Nothing speaks against these, so they are one question, not hundreds.
  const clear = suggestions.filter((s) => s.kind === 'link' && s.contractId && !s.check);
  if (clear.length > 0) {
    tasks.push({ kind: 'links', key: 'links', ids: clear.map((s) => s.id), contracts: new Set(clear.map((s) => s.contractId)).size });
  }

  const seen = new Set<string>();
  const contractLines = lines.filter((l): l is ContractLine => l.kind === 'contract').filter((l) => !seen.has(l.contract.id) && seen.add(l.contract.id));
  // If the quote is not in the document, the answer is a guess. It waits on the contract itself.
  const proposals = contractLines.flatMap((line) =>
    line.proposals.filter((p) => p.quoteFound).map((proposal): Task => ({ kind: 'proposal', key: proposal.id, line, proposal })),
  );
  const ofKind = (kind: Proposal['kind']) => proposals.filter((task) => task.kind === 'proposal' && task.proposal.kind === kind);
  const doubles = new Set<string>();

  tasks.push(
    ...ofKind('ended'),
    ...contractLines.filter((l) => l.ended).map((line): Task => ({ kind: 'ended', key: `ended|${line.contract.id}|${line.ended}`, line })),
    ...lines.filter((l): l is FoundLine => l.kind === 'found').map((line): Task => ({ kind: 'found', key: `found|${line.key}`, line })),
    ...lines.flatMap((line): Task[] => {
      if (line.kind !== 'contract' || !line.double || doubles.has(line.double.key)) return [];
      doubles.add(line.double.key);
      return [{ kind: 'double', key: `double|${line.double.key}`, line, double: line.double }];
    }),
    ...ofKind('price'),
    ...ofKind('terms'),
  );

  const open = tasks.filter((task) => !later.includes(task.key));
  const grouped = new Set<Task>();
  for (const task of open) {
    grouped.add(task);
    const id = contractOf(task);
    if (id) open.filter((other) => contractOf(other) === id).forEach((other) => grouped.add(other));
  }
  return [...grouped];
};

const STORAGE_KEY = 'focus-later';
const LATER_DAYS = 14;

const load = (): Record<string, number> => {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    if (!saved || typeof saved !== 'object') return {};
    return Object.fromEntries(Object.entries(saved).filter(([, until]) => typeof until === 'number' && until > Date.now()));
  } catch {
    return {};
  }
};

/** Questions put off in this browser. They come back after two weeks. */
export const loadLater = (): string[] => Object.keys(load());

export const saveLater = (key: string) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...load(), [key]: Date.now() + LATER_DAYS * 24 * 60 * 60 * 1000 }));
  } catch {
    // Without storage the question simply comes back sooner.
  }
};
