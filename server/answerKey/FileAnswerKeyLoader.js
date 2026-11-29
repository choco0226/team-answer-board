import fs from 'node:fs';

/**
 * 正解リストのCSVを、ファイルから読む。ファイルが無ければ null を返す。
 */
export class FileAnswerKeyLoader {
  #filePath;
  #decoder;

  /** @param options filePath, decoder(バイト列を文字列にする TextFileDecoder) */
  constructor({ filePath, decoder }) {
    this.#filePath = filePath;
    this.#decoder = decoder;
  }

  load() {
    if (!fs.existsSync(this.#filePath)) {
      return null;
    }
    return this.#decoder.decode(fs.readFileSync(this.#filePath));
  }
}
