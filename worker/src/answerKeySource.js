import answersCsv from '../../data/answers.csv';

/**
 * 正解リスト(CSV)の中身を返す。CSVはデプロイするときに、プログラムに同梱される。
 * (Cloudflare Workers にはファイルが無いため。CSVを直したら、デプロイし直す)
 */
export class BundledAnswerKeyLoader {
  load() {
    return answersCsv;
  }
}
