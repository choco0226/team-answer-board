/**
 * CSVの文字列を、行と列に分ける(RFC 4180 相当)。
 *  - 「"」で囲んだ項目の中では、カンマ・改行・「""」(引用符)が使える
 *  - 改行は CRLF / LF / CR のどれでもよい
 *  - 空行は無視する
 */
export class CsvParser {
  /**
   * @param {string} text
   * @returns {{ line: number, cells: string[] }[]} line は、その行が始まる行番号(1始まり)
   */
  parse(text) {
    const rows = [];
    let cells = [];
    let field = '';
    let inQuotes = false;
    let line = 1;
    let rowStartLine = 1;

    const endField = () => {
      cells.push(field);
      field = '';
    };
    const endRow = () => {
      endField();
      if (cells.some((cell) => cell.trim() !== '')) {
        rows.push({ line: rowStartLine, cells });
      }
      cells = [];
    };

    for (let i = 0; i < text.length; i += 1) {
      const char = text[i];

      if (inQuotes) {
        if (char === '"' && text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else if (char === '"') {
          inQuotes = false;
        } else {
          if (char === '\n') {
            line += 1;
          }
          field += char;
        }
        continue;
      }

      if (char === '"') {
        inQuotes = true;
      } else if (char === ',') {
        endField();
      } else if (char === '\r' || char === '\n') {
        if (char === '\r' && text[i + 1] === '\n') {
          i += 1;
        }
        endRow();
        line += 1;
        rowStartLine = line;
      } else {
        field += char;
      }
    }

    if (inQuotes) {
      throw new Error(`${rowStartLine}行目の引用符(")が閉じられていません`);
    }
    endRow();
    return rows;
  }
}
