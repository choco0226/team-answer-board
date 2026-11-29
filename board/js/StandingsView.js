/**
 * 問題の合間に出す「ここまでの得点」の表示を担当する。
 * 得点の多い順に並べ、棒の長さで累計を、黄色い部分で直前の問題で取った得点を見せる。
 * 内容はすべて textContent で入れるので、入力された文字がHTMLとして解釈されることはない。
 */
export class StandingsView {
  #list;
  #lastRendered = '';

  /** @param elements list(行を入れる ol) */
  constructor({ list }) {
    this.#list = list;
  }

  /**
   * @param standings { id, teamName, total, gained, rank }[] 得点の多い順
   */
  render(standings) {
    // 同じ内容の再通知で、棒のアニメーションをやり直さない
    const signature = JSON.stringify(standings);
    if (signature === this.#lastRendered) {
      return;
    }
    this.#lastRendered = signature;

    const maxTotal = standings.reduce((max, row) => Math.max(max, row.total), 0);
    this.#list.replaceChildren(
      ...standings.map((row, index) => this.#createRow(row, index, maxTotal)),
    );
  }

  clear() {
    this.#lastRendered = '';
    this.#list.replaceChildren();
  }

  #createRow(row, index, maxTotal) {
    const item = document.createElement('li');
    item.className = 'standing-row';
    item.style.setProperty('--i', String(index));
    if (row.rank === 1 && row.total > 0) {
      item.classList.add('is-leader');
    }

    const rank = document.createElement('span');
    rank.className = 'standing-rank';
    rank.textContent = String(row.rank);

    const name = document.createElement('span');
    name.className = 'standing-name';
    name.textContent = row.teamName;

    item.append(rank, name, this.#createBar(row, maxTotal), this.#createTotal(row), this.#createGain(row));
    return item;
  }

  // 棒: 白い部分が前の問題までの得点、黄色い部分が直前の問題で取った得点
  #createBar(row, maxTotal) {
    const bar = document.createElement('span');
    bar.className = 'standing-bar';

    const base = document.createElement('span');
    base.className = 'standing-bar-base';
    base.style.setProperty('--w', String(this.#percent(row.total - row.gained, maxTotal)));

    const gain = document.createElement('span');
    gain.className = 'standing-bar-gain';
    gain.style.setProperty('--w', String(this.#percent(row.gained, maxTotal)));

    bar.append(base, gain);
    return bar;
  }

  #createTotal(row) {
    const total = document.createElement('span');
    total.className = 'standing-total';

    const value = document.createElement('span');
    value.className = 'standing-total-value';
    value.textContent = String(row.total);

    const unit = document.createElement('span');
    unit.className = 'standing-total-unit';
    unit.textContent = '点';

    total.append(value, unit);
    return total;
  }

  #createGain(row) {
    const gain = document.createElement('span');
    gain.className = 'standing-gain';
    if (row.gained > 0) {
      gain.textContent = `+${row.gained}`;
    }
    return gain;
  }

  #percent(value, maxTotal) {
    if (maxTotal === 0) {
      return 0;
    }
    return Math.round((value / maxTotal) * 1000) / 10;
  }
}
