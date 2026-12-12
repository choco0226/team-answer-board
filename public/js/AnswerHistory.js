/**
 * 「いままでに出した回答」の一覧を表示する(新しい回答が上)。
 * 自分のチームが、いまの問題で送った回答だけを出す。回答の文字は textContent で入れる。
 */
export class AnswerHistory {
  #list;
  #empty;
  #count;
  #answers = [];

  /** @param elements list(ol), empty(まだ無いときの文), count(個数の表示) */
  constructor({ list, empty, count }) {
    this.#list = list;
    this.#empty = empty;
    this.#count = count;
    this.#render(null);
  }

  /** サーバーにある一覧で、表示を置き換える */
  show(answers) {
    this.#answers = [...answers];
    this.#render(null);
  }

  /** 送れた回答を1つ、一番上に足す */
  add(answer) {
    this.#answers.push(answer);
    this.#render(this.#answers.length - 1);
  }

  /** 次の問題が始まったとき、一覧を空にする */
  clear() {
    this.#answers = [];
    this.#render(null);
  }

  // newIndex: いま足した回答の位置(目立たせる)。無ければ null
  #render(newIndex) {
    const items = [];
    for (let index = this.#answers.length - 1; index >= 0; index -= 1) {
      const item = document.createElement('li');
      item.className = 'history-item';
      if (index === newIndex) {
        item.classList.add('is-new');
      }

      const number = document.createElement('span');
      number.className = 'history-no';
      number.textContent = String(index + 1);
      const text = document.createElement('span');
      text.className = 'history-text';
      text.textContent = this.#answers[index];

      item.append(number, text);
      items.push(item);
    }
    this.#list.replaceChildren(...items);
    this.#empty.hidden = this.#answers.length > 0;
    this.#count.textContent = `${this.#answers.length}個`;
  }
}
