import { parseTSV, serializeTSV } from './tsv-codec';
export abstract class ClipboardCodec {
  protected abstract includeHeaders: boolean;
  /**
   * Convert data to TSV format
   */
  protected toTSV(data: any[][]): string {
    return serializeTSV(data);
  }

  /**
   * Convert data to HTML table format
   */
  protected toHTML(data: any[][]): string {
    let html = '<table>';

    for (let i = 0; i < data.length; i++) {
      const row = data[i];
      const tag = i === 0 && this.includeHeaders ? 'th' : 'td';

      html += '<tr>';
      for (const cell of row) {
        html += `<${tag}>${this.escapeHTML(String(cell ?? ''))}</${tag}>`;
      }
      html += '</tr>';
    }

    html += '</table>';
    return html;
  }

  /**
   * Escape HTML special characters
   */
  protected escapeHTML(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  /**
   * Parse TSV text to 2D array
   */
  protected parseTSV(text: string): any[][] {
    return parseTSV(text);
  }

  /**
   * Parse HTML table to 2D array
   */
  protected parseHTML(html: string): any[][] {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const table = doc.querySelector('table');

    if (!table) {
      // No table found, treat as plain text
      return this.parseTSV(doc.body.textContent || '');
    }

    const data: any[][] = [];
    const rows = Array.from(table.querySelectorAll('tr'));

    for (const row of rows) {
      const cells = Array.from(row.querySelectorAll('td, th'));
      const rowData: any[] = [];

      for (const cell of cells) {
        rowData.push(cell.textContent || '');
      }

      if (rowData.length > 0) {
        data.push(rowData);
      }
    }

    return data;
  }
}
