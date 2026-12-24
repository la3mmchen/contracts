import { Link, useLocation } from 'react-router-dom';
import { X } from 'lucide-react';
import { t } from '@/i18n';
import { Contract } from '@/types/contract';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Panel } from '@/components/Panel';

interface ConnectionsPanelProps {
  contract: Contract;
  contracts: Contract[];
  onUpdate: (id: string, updates: Partial<Contract>) => void;
}

export const ConnectionsPanel = ({ contract, contracts, onUpdate }: ConnectionsPanelProps) => {
  const { search } = useLocation();
  const ids = contract.connections ?? [];
  const options = contracts
    .filter((c) => c.contractId && c.id !== contract.id && !ids.includes(c.contractId))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <Panel title={t.detail.connections}>
      <div className="space-y-3">
        {ids.length > 0 && (
          <ul className="space-y-1">
            {ids.map((cid) => {
              const other = contracts.find((c) => c.contractId === cid);
              const oneWay = other && !other.connections?.includes(contract.contractId);
              return (
                <li key={cid} className="flex items-center gap-2 text-sm">
                  <div className="min-w-0 flex-1">
                    {other ? (
                      <Link to={{ pathname: `/contract/${other.id}`, search }} className="block truncate font-medium hover:underline">
                        {other.name}
                      </Link>
                    ) : (
                      <span className="block truncate text-muted-foreground">{t.detail.connectionNotFound}</span>
                    )}
                    <span className="block truncate text-xs text-muted-foreground">{cid}</span>
                  </div>
                  {oneWay && (
                    <Button
                      variant="outline"
                      size="sm"
                      title={t.detail.linkBackHint(other.name)}
                      onClick={() => onUpdate(other.id, { connections: [...(other.connections ?? []), contract.contractId] })}
                    >
                      {t.detail.linkBack}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t.form.removeConnection(other?.name ?? cid)}
                    onClick={() => onUpdate(contract.id, { connections: ids.filter((x) => x !== cid) })}
                  >
                    <X />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        <Select value="" onValueChange={(cid) => cid && onUpdate(contract.id, { connections: [...ids, cid] })}>
          <SelectTrigger aria-label={t.detail.connect} disabled={options.length === 0}>
            <SelectValue placeholder={t.detail.connect} />
          </SelectTrigger>
          <SelectContent>
            {options.map((c) => (
              <SelectItem key={c.id} value={c.contractId}>
                {c.name} ({c.contractId})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </Panel>
  );
};
