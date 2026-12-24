import { useMemo, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Contract } from '@/types/contract';
import { useContracts } from '@/contexts/ContractsContext';
import { DEFAULT_COVERAGE_CATEGORIES, loadCoverageConfig, CoverageBaseline, CoverageCategory } from '@/config/baselineCoverage';
import { Chip } from '@/components/Chip';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CheckCircle2, CircleDashed, Loader2 } from 'lucide-react';

const ALL_PERSONS = 'all';

// Match a contract against a baseline's keywords (case-insensitive substring
// match across category, tags, name, company and description).
const contractMatchesBaseline = (contract: Contract, baseline: CoverageBaseline): boolean => {
  const haystack = [
    contract.category,
    contract.name,
    contract.company,
    contract.description,
    ...(contract.tags || []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return baseline.keywords.some(keyword => haystack.includes(keyword.toLowerCase()));
};

const isActive = (contract: Contract): boolean =>
  contract.status === 'active' && !contract.draft;

// Normalize a familyMember value for case-insensitive, trimmed comparison.
const normalizePerson = (value?: string): string => (value ?? '').trim().toLowerCase();

// Normalize a category's familyMember scope (string | string[] | undefined)
// into a de-duplicated list of normalized members. Empty when unscoped.
const normalizeCategoryMembers = (value?: string | string[]): string[] => {
  const list = Array.isArray(value) ? value : value !== undefined ? [value] : [];
  const seen = new Set<string>();
  for (const member of list) {
    const normalized = normalizePerson(member);
    if (normalized) seen.add(normalized);
  }
  return Array.from(seen);
};

const CoverageMatrix = () => {
  const { contracts, loading } = useContracts();

  // Coverage config is loaded at runtime from public/coverage.json, seeded with
  // the built-in defaults so the first render is never empty.
  const [coverageCategories, setCoverageCategories] = useState<CoverageCategory[]>(
    DEFAULT_COVERAGE_CATEGORIES,
  );

  useEffect(() => {
    let active = true;
    loadCoverageConfig().then((config) => {
      if (active) setCoverageCategories(config);
    });
    return () => {
      active = false;
    };
  }, []);

  // Person (familyMember) filter. Options are derived from the contracts
  // themselves - there is no fixed config list of persons.
  const [selectedPerson, setSelectedPerson] = useState<string>(ALL_PERSONS);

  const persons = useMemo(() => {
    const set = new Set<string>();
    contracts.forEach((contract) => {
      const member = contract.familyMember?.trim();
      if (member) set.add(member);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [contracts]);

  // For each category/baseline, find the matching active contracts, optionally
  // scoped to one or more persons.
  //
  // A category can declare its own `familyMember` scope (one member or several,
  // e.g. an "adults only" insurance category). The header Person dropdown
  // narrows further on top of that (intersection):
  //   - Categories whose members do NOT include the selected person are hidden.
  //   - The contract pool for a category is restricted to contracts whose
  //     familyMember is one of the category's members (OR), and to the selected
  //     person (if any).
  const matrix = useMemo(() => {
    const selected = selectedPerson === ALL_PERSONS ? undefined : normalizePerson(selectedPerson);

    return coverageCategories
      .filter((category) => {
        const members = normalizeCategoryMembers(category.familyMember);
        // Hide a person-scoped category when the selected person isn't listed.
        if (selected && members.length > 0 && !members.includes(selected)) return false;
        return true;
      })
      .map((category) => {
        const members = normalizeCategoryMembers(category.familyMember);

        const activeContracts = contracts.filter((c) => {
          if (!isActive(c)) return false;
          const contractPerson = normalizePerson(c.familyMember);
          // Category-declared scope: contract must belong to one of the members.
          if (members.length > 0 && !members.includes(contractPerson)) return false;
          // Dropdown scope (narrows further).
          if (selected && contractPerson !== selected) return false;
          return true;
        });

        const baselines = category.baselines.map((baseline) => {
          const matches = activeContracts.filter((c) => contractMatchesBaseline(c, baseline));
          return { baseline, matches };
        });

        const covered = baselines.filter((b) => b.matches.length > 0).length;

        return {
          category,
          // Gaps first.
          baselines: [...baselines].sort((a, b) => Number(a.matches.length > 0) - Number(b.matches.length > 0)),
          covered,
          total: category.baselines.length,
        };
      })
      .sort((a, b) => b.total - b.covered - (a.total - a.covered));
  }, [contracts, coverageCategories, selectedPerson]);

  const total = matrix.reduce((sum, m) => sum + m.total, 0);
  const covered = matrix.reduce((sum, m) => sum + m.covered, 0);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Coverage</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {loading ? 'Compares your active contracts with a recommended baseline.' : `${covered} of ${total} recommended items have an active contract.`}
          </p>
        </div>
        {persons.length > 0 && (
          <Select value={selectedPerson} onValueChange={setSelectedPerson}>
            <SelectTrigger id="coverage-person-filter" className="w-44 bg-card" aria-label="Filter coverage by person">
              <SelectValue placeholder="All persons" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_PERSONS}>All persons</SelectItem>
              {persons.map((person) => (
                <SelectItem key={person} value={person}>
                  {person}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </header>

      {loading ? (
        <div className="flex items-center justify-center gap-3 py-24 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          Loading contracts…
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {matrix.map(({ category, baselines, covered, total }) => (
            <section key={category.id} className="rounded-lg border bg-card">
              <div className="border-b px-4 py-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                    {category.label}
                    {[category.familyMember ?? []].flat().map((member) => (
                      <Chip key={member}>{member}</Chip>
                    ))}
                  </h2>
                  <span className="text-sm tabular-nums text-muted-foreground">
                    {covered}/{total}
                  </span>
                </div>
                <Progress value={total ? (covered / total) * 100 : 0} className="mt-2 h-1.5" aria-label={`${category.label} covered`} />
              </div>
              <ul className="space-y-2.5 p-4">
                {baselines.map(({ baseline, matches }) => (
                  <li key={baseline.id} className="flex items-start gap-2 text-sm">
                    {matches.length > 0 ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-label="Covered" />
                    ) : (
                      <CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-label="Gap" />
                    )}
                    <div className="min-w-0">
                      <div className={matches.length > 0 ? 'text-muted-foreground' : 'font-medium'}>{baseline.label}</div>
                      {matches.length > 0 && (
                        <div className="flex flex-wrap gap-x-2 text-xs">
                          {matches.map((c) => (
                            <Link key={c.id} to={`/contract/${c.id}`} className="text-primary hover:underline max-md:py-1">
                              {c.name}
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};

export default CoverageMatrix;
