import { PHASE } from './phases.js';
import { RevealPlayer } from './RevealPlayer.js';
import { ScoreRanking } from './ScoreRanking.js';
import { StandingsView } from './StandingsView.js';
import { TowerBoard } from './TowerBoard.js';

const HEADLINES = {
  [PHASE.COLLECTING]: '回答受付中',
  [PHASE.REVEALED]: '回答発表',
  [PHASE.STANDINGS]: 'ここまでの得点',
};
const FINISHED_HEADLINE = '結果発表';

const EMPTY_MESSAGES = {
  [PHASE.COLLECTING]: 'チームの登録を待っています…',
  [PHASE.REVEALED]: '参加しているチームがありません',
  [PHASE.STANDINGS]: '参加しているチームがありません',
};

const ANSWER_KEY_MISSING = 'missing';

/**
 * 大画面の表示を担当する。
 *  - 受付中: 登録されたチームの名前を並べる(回答済みのチームは目立たせる。回答の中身も数も出さない)
 *  - 表示中: 全チームを横並びにして、回答を下から積み上げて発表する(RevealPlayer が進行する)
 *  - 問題の合間: ここまでの得点を、多い順に表示する
 */
export class BoardView {
  #elements;
  #player;
  #tower;
  #standings;
  #ranking = new ScoreRanking();
  #entries = [];
  #phase = null;
  #towersShown = false;
  #finished = false;
  #playingListener = () => {};

  /**
   * @param elements body, roundLabel, questionTitle, keyNote, headline, teamCount, empty, chips,
   *                 towersView, towerScroll, towers, towerNames, standingsView, standingsList, connection
   * @param options  pace(段数 → 積む間隔ms。省略可。テスト用)
   */
  constructor(elements, { pace } = {}) {
    this.#elements = elements;
    this.#tower = new TowerBoard({
      scroll: elements.towerScroll,
      towers: elements.towers,
      names: elements.towerNames,
    });
    this.#standings = new StandingsView({ list: elements.standingsList });
    this.#player = new RevealPlayer({
      tower: this.#tower,
      pace,
      onFinish: () => this.#showResults(),
      onPlayingChange: (isPlaying) => this.#playingListener(isPlaying),
    });
  }

  /** 積み上げの再生中かどうかが変わったときに呼ばれる関数を登録する */
  onPlayingChange(listener) {
    this.#playingListener = listener;
  }

  /** 積み上げの途中から、最後まで一気に表示する */
  skipAnimation() {
    this.#player.skip();
  }

  render(snapshot) {
    const isCollecting = snapshot.phase === PHASE.COLLECTING;
    const isRevealed = snapshot.phase === PHASE.REVEALED;
    const isStandings = snapshot.phase === PHASE.STANDINGS;
    const hasTeams = snapshot.teamCount > 0;
    const showTowers = isRevealed && hasTeams;
    const showStandings = isStandings && hasTeams;
    // ページを開いた時点で既に表示中だった場合は、演出を出さない
    const justRevealed = isRevealed && this.#phase === PHASE.COLLECTING;
    const { body, empty, chips, towersView, standingsView } = this.#elements;

    body.dataset.phase = snapshot.phase;
    this.#renderHeader(snapshot);

    empty.hidden = hasTeams;
    empty.textContent = EMPTY_MESSAGES[snapshot.phase];

    chips.hidden = !isCollecting;
    chips.replaceChildren(...this.#createChips(snapshot.entries, isCollecting));

    // 高さを測れるよう、先に表示状態にしてから塔を作る
    towersView.hidden = !showTowers;
    this.#syncTowers(snapshot, showTowers, justRevealed);

    standingsView.hidden = !showStandings;
    this.#syncStandings(snapshot, showStandings);

    this.#phase = snapshot.phase;
  }

  showConnection(isConnected) {
    this.#elements.connection.hidden = isConnected;
    this.#elements.connection.textContent = '再接続しています…';
  }

  /** ホスト用の合言葉が合っていないとき、理由と対処を案内する */
  showDenied() {
    const { connection, empty } = this.#elements;
    connection.hidden = false;
    connection.textContent = '認証できません';
    empty.hidden = false;
    empty.textContent =
      'この画面は、ホスト用のURL(…/board/#key=…)で開く必要があります。URLを確かめて、開き直してください。';
  }

  #renderHeader(snapshot) {
    const { roundLabel, questionTitle, keyNote, teamCount } = this.#elements;
    const isStandings = snapshot.phase === PHASE.STANDINGS;

    if (isStandings) {
      roundLabel.textContent = `第${snapshot.throughRound}問 終了時点`;
    } else {
      roundLabel.textContent = `第${snapshot.round}問`;
    }
    this.#updateHeadline(snapshot.phase);
    teamCount.textContent = this.#formatSummary(snapshot);

    const title = this.#questionTitleOf(snapshot);
    questionTitle.textContent = title;
    questionTitle.hidden = title === '';

    keyNote.hidden = snapshot.answerKey !== ANSWER_KEY_MISSING || isStandings;
    keyNote.textContent = `第${snapshot.round}問の正解がCSVにありません(送られた回答をすべて正解として数えます)`;
  }

  #updateHeadline(phase) {
    if (phase === PHASE.REVEALED && this.#finished) {
      this.#elements.headline.textContent = FINISHED_HEADLINE;
      return;
    }
    this.#elements.headline.textContent = HEADLINES[phase];
  }

  #questionTitleOf(snapshot) {
    if (snapshot.phase === PHASE.STANDINGS || snapshot.question === null) {
      return '';
    }
    return snapshot.question.title;
  }

  // 塔の表示を、いまの状態に合わせる
  #syncTowers(snapshot, showTowers, justRevealed) {
    if (!showTowers) {
      this.#player.cancel();
      this.#tower.clear();
      this.#towersShown = false;
      this.#finished = false;
      return;
    }

    this.#entries = snapshot.entries;
    if (justRevealed) {
      this.#finished = false;
      this.#towersShown = true;
      this.#player.start(snapshot.entries);
      return;
    }
    if (!this.#towersShown) {
      this.#towersShown = true;
      this.#player.showFinal(snapshot.entries);
    }
    // それ以外(表示中の再通知)では、積み上げの進行を邪魔しない
  }

  #syncStandings(snapshot, showStandings) {
    if (!showStandings) {
      this.#standings.clear();
      return;
    }
    this.#standings.render(snapshot.standings);
  }

  #showResults() {
    this.#finished = true;
    const scores = this.#entries.map((entry) => ({ id: entry.id, score: entry.answers.length }));
    this.#tower.showResults(this.#ranking.rank(scores));
    this.#updateHeadline(PHASE.REVEALED);
  }

  // 受付中は、登録されたチームの名前だけを並べる(回答済みのチームは目立たせる)
  #createChips(entries, isCollecting) {
    if (!isCollecting) {
      return [];
    }
    return entries.map((entry) => {
      const chip = document.createElement('li');
      chip.className = 'team-chip';
      if (entry.answered) {
        chip.classList.add('is-answered');
      }
      chip.textContent = entry.teamName;
      return chip;
    });
  }

  #formatSummary(snapshot) {
    if (snapshot.teamCount === 0) {
      return '';
    }
    if (snapshot.phase === PHASE.COLLECTING) {
      return `${snapshot.teamCount}チーム参加・${snapshot.answerCount}個の回答`;
    }
    return `${snapshot.teamCount}チーム`;
  }
}
