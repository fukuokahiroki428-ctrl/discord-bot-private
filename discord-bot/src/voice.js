// 음성 연결 라이브러리는 이것 하나만 쓴다.
//
// 음악(discord-player)은 @discordjs/voice 를 고쳐 만든 discord-voip 를 쓴다. 이 둘은 이름과 쓰는 법이
// 같지만 "지금 붙어 있는 연결" 목록을 따로 들고 있어서, 대기 상주·읽어주기가 @discordjs/voice 를 쓰면
// 음악이 나오는 중에도 연결이 없다고 보고 다시 들어가 음악의 연결을 빼앗았다.
// discord-player 가 실제로 불러 쓰는 그 discord-voip 를 그대로 가리켜, 한 목록을 같이 보게 한다.
//
// 목록 안에서도 "그룹" 이 따로 있다. discord-player 는 봇 ID 를 그룹 이름으로 쓰는데,
// 대기 상주·읽어주기는 그룹을 안 적어 'default' 에 들어갔다. 그러면 같은 서버에 연결이 두 개 생겨
// 서로 음성 자리를 빼앗고, 대기 상주 중에 /재생 하면 음악 쪽 연결이 끝내 준비되지 못해
// "The operation was aborted" 가 났다. 여기서 그룹을 discord-player 와 똑같이 맞춘다.
const path = require('node:path');

const fromPlayer = require.resolve('discord-voip', {
  paths: [path.dirname(require.resolve('discord-player'))],
});
const lib = require(fromPlayer);

let group = null;

/** 봇이 로그인한 뒤 한 번 부른다 (discord-player 와 같은 그룹 = 봇 ID) */
function bind(client) {
  group = client.user?.id ?? group;
}

function currentGroup() {
  if (!group) throw new Error('voice.bind(client) 를 먼저 불러야 합니다 (봇이 로그인하기 전).');
  return group;
}

module.exports = {
  ...lib,
  bind,
  group: currentGroup,
  // 로그인 전(그룹을 모를 때) 찾아보는 것은 "없음" 으로 답한다. 그때는 붙어 있는 연결이 있을 수 없다.
  getVoiceConnection: (guildId, g) => (g ?? group ? lib.getVoiceConnection(guildId, g ?? group) : undefined),
  joinVoiceChannel: (config) => lib.joinVoiceChannel({ ...config, group: config.group ?? currentGroup() }),
};
