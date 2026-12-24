import type { Contract } from '@/types/contract';
import type { Assignment, Direction, Person } from '@/services/overviewService';
import { isIncome } from '@/lib/cost';
import { otherPeople, samePerson } from '@/lib/overview';

/** One contract in the dialog that confirms what contracts cover. */
export interface ClassifyEntry {
  contractId: string;
  name: string;
  person: string | null;
  /** false: there is nothing to suggest, so nothing is preselected. */
  known: boolean;
  needs: string[];
  coveredPersons: string[];
  direction?: Direction;
}

export const fromAssignment = (a: Assignment, contract: Contract | undefined, people: Person[]): ClassifyEntry => {
  const saved = contract?.coveredPersons ?? [];
  const hinted = a.analysed && a.coversEveryone ? otherPeople(people, a.person) : [];
  return {
    contractId: a.contractId,
    name: a.contractName,
    person: a.person,
    known: a.analysed,
    needs: a.analysed ? a.needs : [],
    coveredPersons: [...saved, ...hinted.filter((name) => !saved.some((s) => samePerson(s, name)))],
    direction: contract && isIncome(contract) ? 'income' : a.analysed ? a.direction : contract?.direction,
  };
};

export const fromContract = (c: Contract): ClassifyEntry => ({
  contractId: c.id,
  name: c.name,
  person: c.familyMember ?? null,
  known: true,
  needs: c.needs ?? [],
  coveredPersons: c.coveredPersons ?? [],
  direction: isIncome(c) ? 'income' : (c.direction ?? 'expense'),
});
