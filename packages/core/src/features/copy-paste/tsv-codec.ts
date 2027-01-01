/**
 * Lossless TSV codec compatible with Excel and Google Sheets.
 * Fields containing tabs, newlines, carriage returns, or double quotes
 * are quoted per RFC-4180 rules (internal `"` doubled as `""`).
 */
export function formatCellForTSV(value: unknown): string {
  if (value == null) return '';
  const str = String(value);
  if (str.includes('\t') || str.includes('\n') || str.includes('\r') || str.includes('"')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeTSV(data: ReadonlyArray<ReadonlyArray<unknown>>): string {
  return data.map((row) => row.map(formatCellForTSV).join('\t')).join('\n');
}

export function parseTSV(text: string): string[][] {
  if (text.length === 0) return [];
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === '\t') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  // Push trailing field/row unless the input ended cleanly on a line break
  // after at least one completed row (Excel/Sheets often append trailing \r\n).
  const endedWithNewline =
    text.length > 0 && (text[text.length - 1] === '\n' || text[text.length - 1] === '\r');
  if (!endedWithNewline || field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}
