import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIMITS } from '../core/config/limits.js';

function resolveAnswerKeyPath(specified) {
  if (specified) {
    return path.resolve(specified);
  }
  return fileURLToPath(new URL('../data/answers.csv', import.meta.url));
}

export const config = {
  port: Number(process.env.PORT) || 3000,
  // 判定用の端末が使う「合言葉」。JUDGE_KEY で固定できる(指定しなければ、起動のたびに作る)
  judgeKey: process.env.JUDGE_KEY || randomBytes(8).toString('hex'),
  // 別の端末からホスト画面を操作したいときの「合言葉」(省略すると、サーバーのPC自身だけが操作できる)
  hostKey: process.env.HOST_KEY || '',
  // チーム名を登録するときに必要な「参加コード」(省略すると、コードは要らない)
  joinCode: process.env.JOIN_CODE || '',
  // 正解リスト(CSV)の場所。ANSWER_CSV で別のファイルを指定できる
  answerKeyPath: resolveAnswerKeyPath(process.env.ANSWER_CSV),
  limits: LIMITS,
};
