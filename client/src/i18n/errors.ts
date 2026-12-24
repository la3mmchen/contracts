import { language } from './index';

/*
 * Errors of the server, and of the services in this app, are English and stay
 * that way: code compares them. This table translates them for the screen only.
 * Texts that are missing here are shown as they are.
 */
const GERMAN: Record<string, string> = {
  // The browser, when the server can't be reached
  'Failed to fetch': 'Der Server ist nicht erreichbar',
  'Load failed': 'Der Server ist nicht erreichbar',
  'NetworkError when attempting to fetch resource.': 'Der Server ist nicht erreichbar',
  'fetch failed': 'Die Verbindung ist fehlgeschlagen',
  'The operation was aborted due to timeout': 'Zeitüberschreitung bei der Verbindung',

  // Access
  'Authentication required': 'Bitte melde dich neu an',
  'Origin not allowed': 'Der Zugriff von dieser Adresse ist nicht erlaubt',
  'Invalid password': 'Falsches Passwort',
  'Too many failed logins': 'Zu viele Fehlversuche',
  'Too many failed attempts. Try again later.': 'Zu viele Fehlversuche. Versuche es später noch einmal.',
  'Login failed': 'Anmeldung fehlgeschlagen',

  // Runs
  'A run is already active': 'Es läuft schon ein Durchlauf',
  'Matcher is not configured': 'Die Zuordnung ist nicht eingerichtet',
  'Matcher request failed': 'Die Anfrage ist fehlgeschlagen',
  'Matcher data folder is not usable': 'Der Datenordner der Zuordnung ist nicht nutzbar',
  'Matcher file state.json is not readable': 'Die Datei state.json der Zuordnung ist nicht lesbar',
  'Finder is not configured': 'Die Vertragssuche ist nicht eingerichtet',
  'Finder data folder is not usable': 'Der Datenordner der Vertragssuche ist nicht nutzbar',
  'Overview analysis is not configured': 'Die Analyse ist nicht eingerichtet',
  'Overview data folder is not usable': 'Der Datenordner der Übersicht ist nicht nutzbar',
  'No contracts found': 'Keine Verträge gefunden',
  'No contracts left to match': 'Es sind keine Verträge zum Zuordnen übrig',
  'The tag in MATCHER_REQUIRED_TAG does not exist in Paperless': 'Den Tag aus MATCHER_REQUIRED_TAG gibt es in Paperless nicht',
  'Mistral returned no text': 'Mistral hat keinen Text geliefert',
  'Mistral named a contract that is not in the list': 'Mistral hat einen Vertrag genannt, der nicht in der Liste steht',

  // Suggestions and entries
  'This document has not been processed': 'Dieses Dokument wurde noch nicht verarbeitet',
  'Suggestion not found': 'Den Vorschlag gibt es nicht mehr',
  'Suggestion not found, it may have been replaced by a newer one': 'Den Vorschlag gibt es nicht mehr, vielleicht wurde er durch einen neueren ersetzt',
  'Suggestion is open': 'Der Vorschlag ist noch offen',
  'Suggestion is accepted': 'Der Vorschlag ist schon angenommen',
  'Suggestion is rejected': 'Der Vorschlag ist schon abgelehnt',
  'Suggestion is unrelated': 'Das Dokument hat keinen Vertragsbezug',
  'This suggestion no longer exists': 'Diesen Vorschlag gibt es nicht mehr',
  'This entry no longer exists': 'Diesen Eintrag gibt es nicht mehr',
  'The documents of this entry have changed': 'Die Dokumente dieses Eintrags haben sich geändert',
  'Needs to be checked individually': 'Muss einzeln geprüft werden',
  'Only links can be accepted together': 'Nur Verknüpfungen lassen sich zusammen annehmen',
  'Unknown need': 'Diesen Bedarf gibt es nicht',
  'Person does not fit this need': 'Die Person passt nicht zu diesem Bedarf',

  // Contracts and documents
  'Contract not found': 'Vertrag nicht gefunden',
  'The contract no longer exists': 'Den Vertrag gibt es nicht mehr',
  'A contract with this name or id already exists': 'Es gibt schon einen Vertrag mit diesem Namen oder dieser ID',
  'A contract with this name and company already exists. Link the documents to it, or use another name.':
    'Es gibt schon einen Vertrag mit diesem Namen und Anbieter. Verknüpfe die Dokumente damit oder nimm einen anderen Namen.',
  'Name and contract ID are required': 'Name und Vertrags-ID sind Pflicht',
  'Failed to fetch contracts': 'Die Verträge konnten nicht geladen werden',
  'Failed to fetch contract': 'Der Vertrag konnte nicht geladen werden',
  'Failed to create contract': 'Der Vertrag konnte nicht angelegt werden',
  'Failed to update contract': 'Der Vertrag konnte nicht gespeichert werden',
  'Failed to delete contract': 'Der Vertrag konnte nicht gelöscht werden',
  'Failed to export contract': 'Der Vertrag konnte nicht exportiert werden',
  'Failed to export contract to markdown': 'Der Vertrag konnte nicht exportiert werden',
  'Paperless integration not configured': 'Paperless ist nicht eingerichtet',
  'Paperless is not configured': 'Paperless ist nicht eingerichtet',
  'Paperless is not available': 'Paperless ist nicht erreichbar',
  'Document not found in Paperless': 'Das Dokument gibt es in Paperless nicht',
  'Link not found': 'Diese Verknüpfung gibt es nicht',
  'Failed to fetch document links': 'Die verknüpften Dokumente konnten nicht geladen werden',
  'Failed to link document': 'Das Dokument konnte nicht verknüpft werden',
  'Failed to remove document link': 'Die Verknüpfung konnte nicht entfernt werden',
  'Failed to fetch documents': 'Die Dokumente konnten nicht geladen werden',
  'Failed to discover documents': 'Die Suche nach Dokumenten ist fehlgeschlagen',
};

const REQUIRED_FIELDS: Record<string, string> = {
  Company: 'Anbieter', 'Start date': 'Beginn', Currency: 'Währung', Frequency: 'Zahlweise', Status: 'Status', Category: 'Kategorie', 'Contact info': 'Kontakt',
};

const PATTERNS: [RegExp, (...parts: string[]) => string][] = [
  [/^Too many failed attempts\. Try again in (\d+) min\.$/, (minutes) => `Zu viele Fehlversuche. Versuche es in ${minutes} Min. noch einmal.`],
  [/^Stopped after (\d+) failures in a row: (.+)$/s, (total, cause) => `Nach ${total} Fehlern hintereinander angehalten: ${translate(cause)}`],
  [/^Mistral API error: (\d+), check MISTRAL_API_KEY$/, (status) => `Mistral meldet Fehler ${status}, prüfe MISTRAL_API_KEY`],
  [/^Mistral API error: 429$/, () => 'Mistral ist gerade überlastet oder das Limit ist erreicht (Fehler 429)'],
  [/^Mistral API error: (\d+)$/, (status) => `Mistral meldet Fehler ${status}`],
  [/^Paperless API error: (\d+)/, (status) => `Paperless meldet Fehler ${status}`],
  [/^The server answered with status (\d+)$/, (status) => `Der Server meldet Fehler ${status}`],
  [/^Failed to update contract: (\d+)/, (status) => `Der Vertrag konnte nicht gespeichert werden (Fehler ${status})`],
  [/^Matcher file (\S+) is not readable$/, (file) => `Die Datei ${file} der Zuordnung ist nicht lesbar`],
  [/^Not a proposed field: (.+)$/, (fields) => `Nicht Teil des Vorschlags: ${fields}`],
  [/^Not part of this suggestion: (.+)$/, (fields) => `Nicht Teil dieses Vorschlags: ${fields}`],
  [/^(Company|Start date|Currency|Frequency|Status|Category|Contact info) is required for non-draft contracts$/, (field) => `${REQUIRED_FIELDS[field]} fehlt, nur Entwürfe dürfen unvollständig sein`],
  [/^Unknown need: (.+)$/, (needs) => `Diesen Bedarf gibt es nicht: ${needs}`],
];

const translate = (message: string): string => {
  if (Object.prototype.hasOwnProperty.call(GERMAN, message)) return GERMAN[message];
  for (const [pattern, build] of PATTERNS) {
    const match = pattern.exec(message);
    if (match) return build(...match.slice(1));
  }
  return message;
};

/** The text of an error for the screen, in the language of the app. */
export const errorText = (error?: Error | string | null): string => {
  const message = typeof error === 'string' ? error : (error?.message ?? '');
  return language === 'de' ? translate(message) : message;
};
