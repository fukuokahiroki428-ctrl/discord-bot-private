// 번들 도구 갱신·점검. "봇 관리.bat → 7번" 이 이걸 부른다.
//   실행: node update-tools.js
const tools = require('./src/tools');

tools.prependToPath();

console.log('\n=== 번들 도구 상태 ===\n');
for (const t of tools.probeAll()) {
  if (t.ok) console.log(`  · ${t.label.padEnd(8)} ${t.version}`);
  else console.log(`  ${t.required ? '[없음]' : '[주의]'} ${t.label.padEnd(8)} ${t.reason} — ${t.hint}`);
}

const age = tools.ytDlpAgeDays();
if (age !== null) {
  console.log(`\n  yt-dlp 릴리스로부터 ${age}일 지났습니다.`);
}

console.log('\n=== yt-dlp 갱신 ===\n');
const result = tools.updateYtDlp();

if (!result.ok) {
  console.log(`  ! 갱신 실패: ${result.reason}`);
  if (result.hint) console.log(`     ${result.hint}`);
} else if (result.changed) {
  console.log(`  · ${result.before} → ${result.after} 로 갱신했습니다.`);
} else {
  console.log(`  · 이미 최신입니다 (${result.after}).`);
}
if (result.message) {
  for (const line of result.message.split('\n')) console.log(`     ${line}`);
}

console.log('\n' + '─'.repeat(56));
console.log('참고: 유튜브의 "Sign in to confirm you\'re not a bot" 차단은');
console.log('yt-dlp 버전과 무관한 계정·IP 단위 검사라 갱신해도 풀리지 않습니다.');
console.log('봇으로 음악을 트시려면 music 폴더의 음원이나 사운드클라우드를,');
console.log('유튜브 영상을 함께 보시려면 /같이보기 를 쓰세요.');
console.log('─'.repeat(56) + '\n');
