import { PHASE } from './phases.js';
import { RevealPlayer } from './RevealPlayer.js';
import { ScoreRanking } from './ScoreRanking.js';
import { StandingsView } from './StandingsView.js';
import { PileBoard } from './PileBoard.js';

const HEADLINES = {
  [PHASE.COLLECTING]: '回答受付中',
  [PHASE.GRADING]: '回答受付終了',
  [PHASE.REVEALED]: '回答発表',
  [PHASE.STANDINGS]: 'ここまでの得点',
};
const FINISHED_HEADLINE = '結果発表';

const WAITING_FOR_TEAMS = 'チームの登録を待っています…';

const EMPTY_MESSAGES = {
  [PHASE.COLLECTING]: '',
  [PHASE.GRADING]: '',
  [PHASE.REVEALED]: '参加しているチームがありません',
  [PHASE.STANDINGS]: '参加しているチームがありません',
};

const ANSWER_KEY_MISSING = 'missing';

/**
 * 大画面の表示を担当する。
 *  - 受付中: 回答発表と同じ盤面に、登録されたチームの札を並べ、回答の枠には「？？？」を出す
 *            (回答済みのチームの札は濃く、まだのチームの札は薄く。回答の中身は出さない)。
 *            問題・参加方法(QR)は、山が空いている真ん中の列に出す
 *  - 採点中: 真ん中に大きく「問題採点中」を出す。判定待ちが無くなったら「採点完了!」に変わる
 *  - 表示中: 左右に並べたチームの札から、回答が真ん中の山へ飛んで積み上がる形で発表する(RevealPlayer が進行する)
 *  - 問題の合間: ここまでの得点を、多い順に表示する
 */
export class BoardView {
  static POPUP_MS = 1300; // 画面が現れる演出の長さ(CSSの board-pop / card-pop に合わせる)

  #elements;
  #player;
  #stage;
  #standings;
  #ranking = new ScoreRanking();
  #entries = [];
  #phase = null;
  #revealShown = false;
  #finished = false;
  #popupTimer = null;
  #gradingDone = null; // 採点中の画面で、採点が完了しているか(採点中でなければ null)
  #playingListener = () => {};
  #topHoldListener = () => {};

  /**
   * @param elements body, roundLabel, questionTitle, keyNote, headline, teamCount, empty,
   *                 gradingView, gradingTitle, gradingNote, revealView, board, leftPanel, rightPanel, pileViewport, pile,
   *                 standingsView, standingsList, connection
   * @param options  pace(段数 → 積む間隔ms。省略可。テスト用)
   */
  constructor(elements, { pace } = {}) {
    this.#elements = elements;
    this.#stage = new PileBoard({
      board: elements.board,
      leftPanel: elements.leftPanel,
      rightPanel: elements.rightPanel,
      pileViewport: elements.pileViewport,
      pile: elements.pile,
    });
    this.#standings = new StandingsView(
      { list: elements.standingsList, scroller: elements.standingsView },
      { onHoldChange: (state) => this.#topHoldListener(state) },
    );
    this.#player = new RevealPlayer({
      board: this.#stage,
      pace,
      onFinish: () => this.#showResults(),
      onPlayingChange: (isPlaying) => this.#playingListener(isPlaying),
    });
  }

  /** 積み上げの再生中かどうかが変わったときに呼ばれる関数を登録する */
  onPlayingChange(listener) {
    this.#playingListener = listener;
  }

  /** 最終問の上位の発表の状態が変わったときに呼ばれる関数を登録する */
  onTopHoldChange(listener) {
    this.#topHoldListener = listener;
  }

  /** 最終問で伏せていた上位を発表する */
  revealTopStandings() {
    this.#standings.revealTop();
  }

  /** 積み上げの途中から、最後まで一気に表示する */
  skipAnimation() {
    this.#player.skip();
  }

  render(snapshot) {
    const isCollecting = snapshot.phase === PHASE.COLLECTING;
    const isGrading = snapshot.phase === PHASE.GRADING;
    const isRevealed = snapshot.phase === PHASE.REVEALED;
    const isStandings = snapshot.phase === PHASE.STANDINGS;
    const hasTeams = snapshot.teamCount > 0;
    const showReveal = isRevealed && hasTeams;
    const showWaiting = isCollecting; // チームがまだ無くても、盤面と参加方法を出す
    const showStandings = isStandings && hasTeams;
    // ページを開いた時点で既に表示中だった場合は、演出を出さない
    const justRevealed =
      isRevealed && (this.#phase === PHASE.COLLECTING || this.#phase === PHASE.GRADING);
    const justOpened = isCollecting && this.#phase !== null && this.#phase !== PHASE.COLLECTING;
    const { body, empty, gradingView, revealView, standingsView } = this.#elements;

    body.dataset.phase = snapshot.phase;
    this.#renderHeader(snapshot);

    empty.hidden = hasTeams || isGrading || isCollecting;
    empty.textContent = EMPTY_MESSAGES[snapshot.phase];

    // 盤面の大きさを正しく測れるよう、使わない画面は、先にすべて隠しておく
    gradingView.hidden = !isGrading;
    standingsView.hidden = !showStandings;
    this.#syncGrading(snapshot, isGrading);

    // 高さを測れるよう、先に表示状態にしてから札と山を作る
    revealView.hidden = !(showReveal || showWaiting);
    this.#syncReveal(snapshot, { showReveal, showWaiting, justRevealed, justOpened });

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

  // 盤面の表示を、いまの状態に合わせる(受付中は「？？？」の札、発表中は回答が積み上がる)
  #syncReveal(snapshot, { showReveal, showWaiting, justRevealed, justOpened }) {
    if (showWaiting) {
      this.#player.cancel();
      this.#revealShown = false;
      this.#finished = false;
      this.#entries = [];
      if (justOpened) {
        this.#playPopup();
      }
      this.#stage.showWaiting(snapshot.entries);
      return;
    }

    if (!showReveal) {
      this.#player.cancel();
      this.#stage.clear();
      this.#endPopup();
      this.#revealShown = false;
      this.#finished = false;
      return;
    }

    this.#entries = snapshot.entries;
    if (justRevealed) {
      this.#finished = false;
      this.#revealShown = true;
      this.#playPopup();
      this.#player.start(snapshot.entries);
      return;
    }
    if (!this.#revealShown) {
      this.#revealShown = true;
      this.#player.showFinal(snapshot.entries);
    }
    // それ以外(表示中の再通知)では、積み上げの進行を邪魔しない
  }

  // 採点中の表示: 判定待ちがあるあいだは「問題採点中」、無くなったら「採点完了!」
  #syncGrading(snapshot, isGrading) {
    if (!isGrading) {
      this.#gradingDone = null;
      return;
    }

    const { gradingView, gradingTitle, gradingNote } = this.#elements;
    const isDone = snapshot.pendingCount === 0;
    const changed = this.#gradingDone !== isDone;
    const wasWorking = this.#gradingDone === false;

    gradingView.dataset.state = isDone ? 'done' : 'working';
    gradingTitle.textContent = isDone ? '採点完了!' : '問題採点中';
    gradingNote.textContent = isDone ? '' : `判定待ち ${snapshot.pendingCount}件`;
    gradingNote.hidden = isDone;

    if (changed) {
      this.#popUp(gradingTitle);
      // this.#phase は、まだ直前の状態(受付中から来たときは、締め切った瞬間)
      if (isDone && (wasWorking || this.#phase === PHASE.COLLECTING)) {
        this.#play('./Audio/pinpon.mp3'); // 採点が終わった瞬間だけ(ページを開き直したときは鳴らさない)
      }
    }
    this.#gradingDone = isDone;
  }

  // 文字が、ポンと現れる動き(付け直して、最初からやり直す)
  #popUp(element) {
    element.classList.remove('is-pop');
    void element.offsetWidth;
    element.classList.add('is-pop');
  }

  #play(src) {
    const audio = new Audio(src);
    const result = audio.play();
    if (result && typeof result.catch === 'function') {
      result.catch(() => {}); // 自動再生が許可されていないときは、音なしで進める
    }
  }

  // 回答を表示した瞬間に、画面がいきなり切り替わらないよう、ポップアップするように出す
  #playPopup() {
    const { revealView } = this.#elements;
    clearTimeout(this.#popupTimer);
    revealView.classList.remove('is-popup');
    void revealView.offsetWidth; // 付け直して、演出を最初からやり直す
    revealView.classList.add('is-popup');
    this.#popupTimer = setTimeout(() => this.#endPopup(), BoardView.POPUP_MS);
  }

  #endPopup() {
    clearTimeout(this.#popupTimer);
    this.#popupTimer = null;
    this.#elements.revealView.classList.remove('is-popup');
  }

  #syncStandings(snapshot, showStandings) {
    if (!showStandings) {
      this.#standings.clear();
      return;
    }
    this.#standings.render(snapshot.standings, { holdTop: snapshot.isFinal });
  }

  #showResults() {
    this.#finished = true;
    const scores = this.#entries.map((entry) => ({ id: entry.id, score: entry.answers.length }));
    this.#stage.showResults(this.#ranking.rank(scores));
    this.#updateHeadline(PHASE.REVEALED);
  }

  #formatSummary(snapshot) {
    if (snapshot.teamCount === 0) {
      return snapshot.phase === PHASE.COLLECTING ? WAITING_FOR_TEAMS : '';
    }
    if (snapshot.phase === PHASE.COLLECTING) {
      return `${snapshot.teamCount}チーム参加・${snapshot.answerCount}個の回答`;
    }
    return `${snapshot.teamCount}チーム`;
  }
}
