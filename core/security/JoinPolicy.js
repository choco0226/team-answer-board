import { toMatchKey } from '../utils/matchKey.js';
import { safeEqual } from './safeEqual.js';

/**
 * 参加コード(チーム名を登録するときに必要な、数字のコード)の決まり。
 * 大画面に映したコードを知っている人(=会場にいる人)だけが参加できるようにして、
 * URLを知っただけの会場外の人に、チームを登録されないようにする。
 *
 *  - code を渡すと、そのコードに固定される
 *  - code が無く generate を渡すと、コードを自動で作る(wipe するたびに作り直す)
 *  - どちらも無ければ、参加コードは要らない
 */
export class JoinPolicy {
  #fixedCode;
  #generate;
  #code;

  /** @param options code(固定コード・省略可), generate(コードを作る関数・省略可) */
  constructor({ code = '', generate = null } = {}) {
    this.#fixedCode = code;
    this.#generate = generate;
    this.#code = code;
    if (code === '' && generate !== null) {
      this.#code = generate();
    }
  }

  isRequired() {
    return this.#code !== '';
  }

  /** ホスト画面に出すコード。要らなければ null */
  current() {
    if (this.#code === '') {
      return null;
    }
    return this.#code;
  }

  /** 入力されたコードが合っているか(全角/半角・空白の違いは気にしない) */
  matches(input) {
    if (!this.isRequired()) {
      return true;
    }
    return safeEqual(toMatchKey(String(input)), toMatchKey(this.#code));
  }

  /** 自動で作っているコードだけ、作り直す。固定コードは変えない */
  regenerate() {
    if (this.#fixedCode === '' && this.#generate !== null) {
      this.#code = this.#generate();
    }
  }

  /** 保存用(自動で作ったコードだけ。固定コードは設定から決まるので保存しない) */
  exportState() {
    if (this.#fixedCode === '' && this.#generate !== null) {
      return { code: this.#code };
    }
    return null;
  }

  importState(state) {
    if (state && typeof state.code === 'string' && this.#fixedCode === '' && this.#generate !== null) {
      this.#code = state.code;
    }
  }
}
