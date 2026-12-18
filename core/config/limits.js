// 文字数や個数の上限(ローカル版と、Cloudflare版で共通)
export const LIMITS = Object.freeze({
  teamNameMax: 30, // チーム名の文字数
  answerMax: 100, // 回答1つあたりの文字数
  answersPerTeamMax: 150, // 1チームが送れる回答の数
  teamsMax: 30, // 参加できるチームの数
  devicesMax: 300, // 登録できる端末の数
});
