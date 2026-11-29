// 回答の判定結果
export const VERDICT = Object.freeze({
  CORRECT: 'correct', // 正解
  INCORRECT: 'incorrect', // 不正解
  PENDING: 'pending', // 判定待ち(正解リストに無かったので、判定担当の判断を待っている)
});

// 誰(何)が判定したか
export const JUDGED_BY = Object.freeze({
  CSV: 'csv', // 正解リストと一致したので、自動で正解にした
  HUMAN: 'human', // 判定担当が判定した
  NO_KEY: 'no-key', // 正解リストが無いので、すべて正解として数える
});
