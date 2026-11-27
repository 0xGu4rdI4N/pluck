import TurndownService from 'turndown';

// HTML → Markdown for captured selections. Turndown handles most formatting;
// tables need a custom rule because Turndown has none and would flatten them
// into one cell per line.

export function createConverter(): TurndownService {
  const td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' });

  td.addRule('table', {
    filter: 'table',
    replacement: (_content, node) => '\n\n' + tableToMarkdown(node as HTMLTableElement, td) + '\n\n',
  });

  return td;
}

function tableToMarkdown(table: HTMLTableElement, td: TurndownService): string {
  const rows = Array.from(table.querySelectorAll('tr')).filter((tr) => tr.closest('table') === table);
  const grid = rows
    .map((tr) =>
      Array.from(tr.children)
        .filter((c) => c.tagName === 'TD' || c.tagName === 'TH')
        .map((c) => cellText(c as HTMLElement, td)),
    )
    .filter((r) => r.length > 0);
  if (grid.length === 0) return '';

  const cols = Math.max(...grid.map((r) => r.length));
  const pad = (r: string[]) => [...r, ...Array(cols - r.length).fill('')];
  const line = (r: string[]) => `| ${pad(r).join(' | ')} |`;

  // Markdown tables need a header row. Use the first row (usually <th> cells);
  // if the selection started mid-table, that's simply the first selected row.
  const [head, ...body] = grid;
  return [line(head), line(Array(cols).fill('---')), ...body.map(line)].join('\n');
}

function cellText(cell: HTMLElement, td: TurndownService): string {
  let md = '';
  try {
    md = td.turndown(cell.innerHTML);
  } catch {
    md = cell.textContent ?? '';
  }
  return md.replace(/\s*\n+\s*/g, ' ').replace(/\|/g, '\\|').trim();
}

/**
 * Clone a selection range so that partial table selections keep their structure.
 * Selecting a few rows clones bare <tr>s; selecting cells in one row clones bare <td>s.
 * Both get re-wrapped in a <table> so the table rule above still applies.
 */
export function cloneRange(range: Range): DocumentFragment | HTMLElement {
  const anc = range.commonAncestorContainer;
  const el = (anc.nodeType === Node.ELEMENT_NODE ? anc : anc.parentElement) as HTMLElement | null;
  if (!el || el.closest('td, th')) return range.cloneContents(); // inside a single cell: plain text is right

  const tag = el.tagName;
  const inTable = tag === 'TR' || tag === 'TBODY' || tag === 'THEAD' || tag === 'TFOOT' || tag === 'TABLE';
  if (!inTable) return range.cloneContents();

  // A drag across cells usually starts/ends mid-word; snap to whole cells.
  const r = range.cloneRange();
  const startCell = cellOf(r.startContainer);
  const endCell = cellOf(r.endContainer);
  if (startCell) r.setStart(startCell, 0);
  if (endCell) r.setEnd(endCell, endCell.childNodes.length);
  const frag = r.cloneContents();

  const table = document.createElement('table');
  // Keep the table's real header row when the selection skipped it.
  const sourceTable = el.closest('table');
  const headerRow = sourceTable?.querySelector('tr');
  const startRow = startCell?.closest('tr');
  if (headerRow?.querySelector('th') && startRow && startRow !== headerRow) {
    table.appendChild(headerRow.cloneNode(true));
  }
  if (tag === 'TR') {
    const tr = document.createElement('tr');
    tr.appendChild(frag);
    table.appendChild(tr);
  } else {
    table.appendChild(frag);
  }
  return table;
}

function cellOf(node: Node): HTMLElement | null {
  const el = (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement) as HTMLElement | null;
  return el?.closest('td, th') ?? null;
}
