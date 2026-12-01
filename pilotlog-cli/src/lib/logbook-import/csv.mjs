/**
 * Small RFC 4180 CSV reader for logbook imports.
 *
 * Handles a UTF-8 BOM, CRLF / LF / CR line ends, quoted fields with commas, doubled quotes and embedded newlines,
 * and comma / tab / semicolon delimiters (sniffed). It never throws on bad input: an unterminated quote is reported
 * on the record that swallowed the rest of the file so the caller can show it as a skipped row.
 */

/** Pick the delimiter used by the first lines of the file (comma wins ties). Quoted text is ignored while counting. */
export function sniffDelimiter(text, maxLines = 25) {
  const counts = { ',': 0, '\t': 0, ';': 0 };
  let inQ = false, lines = 0;
  for (let i = 0; i < text.length && lines < maxLines; i++) {
    const ch = text[i];
    if (ch === '"') inQ = !inQ;
    else if (!inQ && ch in counts) counts[ch]++;
    else if (!inQ && ch === '\n') lines++;
  }
  let best = ',';
  for (const d of ['\t', ';']) if (counts[d] > counts[best]) best = d;
  return best;
}

/**
 * @returns {{ delimiter: string, records: { cells: string[], line: number, unterminated?: boolean }[] }}
 *   `line` is the 1-based physical line the record starts on.
 */
export function parseCsv(input, { delimiter } = {}) {
  let text = String(input ?? '');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const delim = delimiter || sniffDelimiter(text);
  const records = [];
  let cells = [], cell = '', inQ = false, quotedField = false, line = 1, startLine = 1, any = false;

  const endCell = () => { cells.push(cell); cell = ''; quotedField = false; };
  const endRecord = () => {
    endCell();
    records.push({ cells, line: startLine });
    cells = []; any = false;
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else inQ = false;
      } else {
        if (ch === '\n') line++;
        cell += ch;
      }
      continue;
    }
    if (!any) { startLine = line; any = true; }
    if (ch === '"' && cell === '' && !quotedField) { inQ = true; quotedField = true; }
    else if (ch === delim) endCell();
    else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRecord();
      line++;
    } else cell += ch;
  }
  if (inQ) {
    endCell();
    records.push({ cells, line: startLine, unterminated: true });
  } else if (any || cell !== '' || cells.length) {
    endRecord();
  }
  return { delimiter: delim, records };
}

export const isBlankRecord = (r) => r.cells.every((c) => String(c).trim() === '');
