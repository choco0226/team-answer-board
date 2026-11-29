import { AnswerKey } from './AnswerKey.js';

const COLUMN = {
  number: '問題番号',
  title: '問題文',
  answer: '正解',
  variants: '別の書き方',
};

// 「別の書き方」の区切り文字
const VARIANT_SEPARATOR = /[/／|｜;；]/;

/**
 * 正解リストのCSVを読み込んで AnswerKey にする。
 *
 *   問題番号,問題文,正解,別の書き方
 *   1,動物の名前を答えよ,ねこ,猫/ネコ
 *   1,,いぬ,犬
 *
 * 1行目は見出し。問題文は、その問題の最初の行に書けばよい。
 * 内容に誤りがあれば、行番号つきのメッセージで Error を投げる。
 * ファイルの読み込みは、このクラスの外(ローダー)が担当する。
 */
export class AnswerKeyCsvReader {
  #parser;

  constructor({ parser }) {
    this.#parser = parser;
  }

  parse(text) {
    const rows = this.#parser.parse(text);
    if (rows.length === 0) {
      throw new Error('CSVが空です(1行目に見出しが必要です)');
    }

    const columns = this.#findColumns(rows[0].cells);
    const key = new AnswerKey();

    for (const row of rows.slice(1)) {
      this.#readRow(key, row, columns);
    }

    if (key.answerTotal === 0) {
      throw new Error('正解が1つも書かれていません');
    }
    return key;
  }

  #findColumns(headerCells) {
    const names = headerCells.map((cell) => cell.trim());
    const indexOf = (name) => names.indexOf(name);
    const columns = {
      number: indexOf(COLUMN.number),
      title: indexOf(COLUMN.title),
      answer: indexOf(COLUMN.answer),
      variants: indexOf(COLUMN.variants),
    };

    if (columns.number < 0 || columns.answer < 0) {
      throw new Error(
        `1行目の見出しに「${COLUMN.number}」と「${COLUMN.answer}」の列が必要です` +
          `(「${COLUMN.title}」「${COLUMN.variants}」は省略できます)`,
      );
    }
    return columns;
  }

  #readRow(key, row, columns) {
    const cell = (index) => {
      if (index < 0 || index >= row.cells.length) {
        return '';
      }
      return row.cells[index].trim();
    };

    const number = this.#parseNumber(cell(columns.number), row.line);
    const question = key.getOrCreateQuestion(number);
    question.setTitleIfEmpty(cell(columns.title));

    const answer = cell(columns.answer);
    if (answer === '') {
      return; // 問題文だけを書いた行
    }
    question.addAnswer(answer, this.#splitVariants(cell(columns.variants)));
  }

  #parseNumber(text, line) {
    const normalized = text.normalize('NFKC');
    if (!/^\d+$/.test(normalized) || Number(normalized) < 1) {
      throw new Error(
        `${line}行目: 「${COLUMN.number}」は1以上の整数で入力してください(現在: 「${text}」)`,
      );
    }
    return Number(normalized);
  }

  #splitVariants(text) {
    return text
      .split(VARIANT_SEPARATOR)
      .map((variant) => variant.trim())
      .filter((variant) => variant !== '');
  }
}
