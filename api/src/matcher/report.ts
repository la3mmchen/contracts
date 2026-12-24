import { Contract } from '../types/contract';
import { EvaluatedDocument, isCorrect } from './evaluate';

/** Self-contained page to check the results by hand. Contains personal data. */
export function renderReport(items: EvaluatedDocument[], contracts: Contract[], runId: string): string {
  const names = new Map(contracts.map((c) => [c.id, `${c.name} (${c.company})`]));
  const rows = items.map((item) => ({
    id: item.doc.id,
    title: item.doc.title,
    info: [item.doc.created, item.doc.correspondent].filter(Boolean).join(' · '),
    url: item.url,
    result: item.error
      ? `Failed: ${item.error}`
      : item.result!.kind === 'link'
        ? `${names.get(item.result!.contractId!)} as ${item.result!.role}`
        : item.result!.kind,
    reason: item.result?.reason ?? '',
    source: item.result ? `${item.result.source === 'rule' ? 'number' : 'AI'}${item.result.check ? `, ${item.result.check}` : ''}` : '',
    expected: item.expected.map((id) => names.get(id)).join(', '),
    // Tagged documents are pre-marked; the mark can be changed.
    mark: item.error || item.expected.length === 0 ? '' : isCorrect(item) ? 'right' : 'wrong',
  }));
  const data = JSON.stringify({ runId, rows }).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>Matcher dry run</title>
<style>
:root { color-scheme: light dark; }
body { font: 16px/1.5 system-ui, sans-serif; max-width: 760px; margin: 0 auto; padding: 0 16px 48px; }
header { position: sticky; top: 0; background: Canvas; padding: 12px 0; border-bottom: 1px solid GrayText; }
article { padding: 16px 0; border-bottom: 1px solid GrayText; overflow-wrap: anywhere; }
p { margin: 4px 0; } .result { font-weight: 600; } .small { font-size: 14px; opacity: .75; }
button { font: inherit; min-height: 40px; padding: 4px 16px; margin: 8px 8px 0 0; }
button[aria-pressed=true] { outline: 3px solid Highlight; font-weight: 700; }
</style></head><body>
<header><strong id="count" aria-live="polite"></strong>
<label><input type="checkbox" id="open"> Only unchecked</label></header>
<main></main>
<script type="application/json" id="data">${data}</script>
<script>
const { runId, rows } = JSON.parse(document.getElementById('data').textContent);
const key = 'matcher-' + runId;
let marks = {};
try { marks = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
const markOf = (row) => marks[row.id] ?? row.mark;
const add = (parent, tag, text, cls) => {
  const el = document.createElement(tag);
  el.textContent = text;
  if (cls) el.className = cls;
  parent.append(el);
  return el;
};
const cards = rows.map((row) => {
  const card = document.createElement('article');
  const link = add(add(card, 'p', ''), 'a', row.title || 'Document ' + row.id);
  link.href = row.url; link.target = '_blank'; link.rel = 'noreferrer';
  add(card, 'p', row.info, 'small');
  add(card, 'p', '\\u2192 ' + row.result, 'result');
  add(card, 'p', [row.source, row.reason].filter(Boolean).join(' \\u00b7 '), 'small');
  if (row.expected) add(card, 'p', 'Tagged in Paperless: ' + row.expected, 'small');
  const buttons = ['right', 'wrong'].map((mark) => {
    const button = add(card, 'button', mark === 'right' ? 'Right' : 'Wrong');
    button.onclick = () => {
      marks[row.id] = markOf(row) === mark ? '' : mark;
      try { localStorage.setItem(key, JSON.stringify(marks)); } catch {}
      update();
    };
    return [mark, button];
  });
  document.querySelector('main').append(card);
  return { row, card, buttons };
});
const open = document.getElementById('open');
function update() {
  const n = { right: 0, wrong: 0, '': 0 };
  for (const { row, card, buttons } of cards) {
    const current = markOf(row);
    n[current]++;
    card.hidden = open.checked && current !== '';
    for (const [mark, button] of buttons) button.setAttribute('aria-pressed', String(mark === current));
  }
  document.getElementById('count').textContent =
    n.right + ' right, ' + n.wrong + ' wrong, ' + n[''] + ' unchecked ';
}
open.onchange = update;
update();
</script></body></html>`;
}
