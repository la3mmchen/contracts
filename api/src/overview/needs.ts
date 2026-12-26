import { Language } from '../language';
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

const GERMAN_GROUPS: Record<string, string> = {
  Insurance: 'Versicherungen', Home: 'Wohnen', Connectivity: 'Internet & Telefon', Mobility: 'Mobilität',
};

const GERMAN: Record<string, { label: string; hint?: string }> = {
  health: { label: 'Krankenversicherung', hint: 'Krankenversicherung; keine Zusatzversicherung' },
  liability: { label: 'Privathaftpflicht', hint: 'Privathaftpflicht; keine Kfz- oder Gebäudehaftpflicht' },
  disability: { label: 'Berufsunfähigkeit' },
  retirement: { label: 'Altersvorsorge', hint: 'Altersvorsorge, Rentenversicherung, Riester, bAV, ETF-Sparplan fürs Alter' },
  life: { label: 'Lebensversicherung' },
  accident: { label: 'Unfallversicherung' },
  'supplementary-health': { label: 'Krankenzusatzversicherung' },
  contents: { label: 'Hausratversicherung' },
  legal: { label: 'Rechtsschutzversicherung' },
  housing: { label: 'Miete oder Baukredit' },
  building: { label: 'Wohngebäudeversicherung' },
  electricity: { label: 'Strom', hint: 'Stromlieferung; nicht der Verkauf von Solarstrom' },
  heating: { label: 'Heizung' },
  water: { label: 'Wasser' },
  broadcasting: { label: 'Rundfunkbeitrag' },
  internet: { label: 'Internet' },
  mobile: { label: 'Mobilfunk' },
  'car-insurance': { label: 'Kfz-Versicherung' },
  transit: { label: 'Bus und Bahn' },
};

/** Translates the built-in wording, in both directions. Texts someone changed stay as they are. */
export function localizeNeeds(needs: Need[], language: Language): Need[] {
  const pick = <T extends string | undefined>(value: T, en: T, de: T): T =>
    value === en || value === de ? (language === 'de' ? de : en) : value;
  return needs.map((entry) => {
    const [enGroup, deGroup] = Object.entries(GERMAN_GROUPS).find((pair) => pair.includes(entry.group)) ?? [entry.group, entry.group];
    const group = pick(entry.group, enGroup, deGroup);
    const en = DEFAULT_NEEDS.find((known) => known.id === entry.id);
    const de = GERMAN[entry.id];
    if (!en || !de) return { ...entry, group };
    const hint = pick(entry.hint, en.hint, de.hint ?? en.hint);
    return { ...entry, group, label: pick(entry.label, en.label, de.label), ...(hint && { hint }) };
  });
}

const SHARED = /^(gemeinsam|alle|familie|haushalt|shared|joint|family|household|everyone|all)$/i;

export const samePerson = (a?: string, b?: string) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

const ADULTS_ONLY = ['disability', 'retirement'];

/** Nobody misses a pension for a child, or anything at all for a pet. */
export const canBeGap = (need: Need, person: Person | null) =>
  need.importance !== 'optional' && person?.type !== 'pet' && !(person?.type === 'child' && ADULTS_ONLY.includes(need.id));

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
