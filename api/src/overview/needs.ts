import { Contract } from '../types/contract';
import { Need, Person } from './types';

const need = (
  group: string, id: string, label: string, scope: Need['scope'], importance: Need['importance'], hint?: string
): Need => ({ group, id, label, scope, importance, ...(hint && { hint }) });

export const DEFAULT_NEEDS: Need[] = [
  need('Insurance', 'health', 'Health insurance', 'person', 'essential', 'Krankenversicherung; not supplementary insurance'),
  need('Insurance', 'liability', 'Personal liability', 'person', 'essential', 'Privathaftpflicht; not car or building liability'),
  need('Insurance', 'disability', 'Occupational disability', 'person', 'recommended', 'Berufsunfähigkeit, Erwerbsunfähigkeit'),
  need('Insurance', 'retirement', 'Retirement savings', 'person', 'recommended', 'Altersvorsorge, Rentenversicherung, Riester, bAV, ETF savings plan for old age'),
  need('Insurance', 'life', 'Life insurance', 'person', 'optional', 'Risikolebensversicherung, Lebensversicherung'),
  need('Insurance', 'accident', 'Accident insurance', 'person', 'optional', 'Unfallversicherung'),
  need('Insurance', 'supplementary-health', 'Supplementary health', 'person', 'optional', 'Zahnzusatz, Krankenzusatz, Pflegezusatz'),
  need('Insurance', 'contents', 'Home contents', 'household', 'recommended', 'Hausratversicherung'),
  need('Insurance', 'legal', 'Legal protection', 'household', 'optional', 'Rechtsschutzversicherung'),
  need('Home', 'housing', 'Rent or mortgage', 'household', 'recommended', 'Miete, Baufinanzierung, Immobilienkredit'),
  need('Home', 'building', 'Building insurance', 'household', 'optional', 'Wohngebäudeversicherung, Elementarschäden'),
  need('Home', 'electricity', 'Electricity', 'household', 'essential', 'Stromlieferung; not the sale of solar power'),
  need('Home', 'heating', 'Heating', 'household', 'optional', 'Gas, Fernwärme, Öl, Pellets'),
  need('Home', 'water', 'Water', 'household', 'optional', 'Wasser, Abwasser'),
  need('Home', 'broadcasting', 'Broadcasting fee', 'household', 'optional', 'Rundfunkbeitrag, GEZ'),
  need('Connectivity', 'internet', 'Internet', 'household', 'recommended', 'DSL, Kabel, Glasfaser'),
  need('Connectivity', 'mobile', 'Mobile phone', 'person', 'optional', 'Handyvertrag, SIM'),
  need('Mobility', 'car-insurance', 'Car insurance', 'household', 'optional', 'Kfz-Haftpflicht, Kasko'),
  need('Mobility', 'transit', 'Public transport', 'person', 'optional', 'Deutschlandticket, Abo, BahnCard'),
];

const SHARED = /^(gemeinsam|alle|familie|haushalt|shared|joint|family|household|everyone|all)$/i;

export const samePerson = (a?: string, b?: string) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

/** Marks survive a different spelling of the name. */
export const markKey = (needId: string, person: string | null) => `${needId}|${(person ?? '').trim().toLowerCase()}`;

/** The saved list plus everyone who only appears in contracts so far. */
export function listPeople(contracts: Contract[], saved: Person[] = []): Person[] {
  const people = [...saved];
  const names = contracts.map((contract) => contract.familyMember?.trim()).filter((name): name is string => Boolean(name));
  for (const name of [...new Set(names)].sort((a, b) => a.localeCompare(b))) {
    if (!people.some((person) => samePerson(person.name, name))) people.push({ name, shared: SHARED.test(name) });
  }
  return people;
}
