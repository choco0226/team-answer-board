// サーバーの AnswerRound と同じ値
export const PHASE = Object.freeze({
  COLLECTING: 'collecting', // 回答受付中
  GRADING: 'grading', // 採点中(受付終了)
  REVEALED: 'revealed', // 回答表示中(受付終了)
  STANDINGS: 'standings', // 問題の合間(ここまでの得点の表示中)
});
