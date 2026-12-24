import type { ReactNode } from 'react';
import { Pencil } from 'lucide-react';
import { Contract } from '@/types/contract';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/Chip';
import { Panel } from '@/components/Panel';

const linkClass = 'break-words text-primary underline-offset-2 hover:underline';

const External = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className={linkClass}>
    {children}
  </a>
);

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid gap-x-4 gap-y-0.5 py-2 sm:grid-cols-[10rem_minmax(0,1fr)]">
    <dt className="text-sm text-muted-foreground">{label}</dt>
    <dd className="whitespace-pre-wrap break-words text-sm">{children}</dd>
  </div>
);

interface DetailsPanelProps {
  contract: Contract;
  onEdit: () => void;
  onTag: (tag: string) => void;
}

/** Everything that is filled in but not a key fact. */
export const DetailsPanel = ({ contract, onEdit, onTag }: DetailsPanelProps) => {
  const contact = contract.contactInfo ?? {};
  const website = contact.website && (/^https?:\/\//.test(contact.website) ? contact.website : `https://${contact.website}`);
  const customFields = Object.entries(contract.customFields ?? {});
  const empty =
    !contract.description && !contract.documentLink && !contract.tags?.length && customFields.length === 0 && !Object.values(contact).some(Boolean);

  return (
    <Panel
      title="Details"
      action={
        <Button variant="ghost" size="icon" aria-label="Edit details" onClick={onEdit}>
          <Pencil />
        </Button>
      }
    >
      {empty ? (
        <p className="text-sm text-muted-foreground">No description, contact or tags yet.</p>
      ) : (
        <dl className="-my-2 divide-y">
          {contract.description && <Row label="Description">{contract.description}</Row>}
          {contact.contactPerson && <Row label="Contact person">{contact.contactPerson}</Row>}
          {contact.email && (
            <Row label="Email">
              <a href={`mailto:${contact.email}`} className={linkClass}>
                {contact.email}
              </a>
            </Row>
          )}
          {contact.phone && (
            <Row label="Phone">
              <a href={`tel:${contact.phone}`} className={linkClass}>
                {contact.phone}
              </a>
            </Row>
          )}
          {website && (
            <Row label="Website">
              <External href={website}>{contact.website}</External>
            </Row>
          )}
          {contact.address && (
            <Row label="Address">
              <External href={`https://maps.google.com/?q=${encodeURIComponent(contact.address)}`}>{contact.address}</External>
            </Row>
          )}
          {contract.documentLink && (
            <Row label="Document link">
              <External href={contract.documentLink}>{contract.documentLink}</External>
            </Row>
          )}
          {customFields.map(([name, value]) => (
            <Row key={name} label={name}>
              {/^https?:\/\//.test(value) ? <External href={value}>{value}</External> : value}
            </Row>
          ))}
          {!!contract.tags?.length && (
            <Row label="Tags">
              <span className="flex flex-wrap gap-1.5">
                {contract.tags.map((tag) => (
                  <Chip key={tag} onClick={() => onTag(tag)} title="Show contracts with this tag">
                    #{tag}
                  </Chip>
                ))}
              </span>
            </Row>
          )}
        </dl>
      )}
    </Panel>
  );
};
