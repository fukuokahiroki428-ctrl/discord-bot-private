// 디스코드가 구분자(#1234)를 없앤 뒤로, 요즘 계정은 user.tag 가 "이름#0" 을 돌려준다.
// 화면에 그대로 쓰면 이상하게 보이므로 여기서 한 번 걸러 쓴다.
function nameOf(user) {
  if (!user) return '알 수 없음';
  return user.discriminator && user.discriminator !== '0' ? user.tag : user.username;
}

module.exports = { nameOf };
