// 음성 연결 라이브러리는 이것 하나만 쓴다.
//
// 음악(discord-player)은 @discordjs/voice 를 고쳐 만든 discord-voip 를 쓴다. 이 둘은 이름과 쓰는 법이
// 같지만 "지금 붙어 있는 연결" 목록을 따로 들고 있어서, 대기 상주·읽어주기가 @discordjs/voice 를 쓰면
// 음악이 나오는 중에도 연결이 없다고 보고 다시 들어가 음악의 연결을 빼앗았다
// (음악이 끊기고 "The operation was aborted" 가 났다).
// discord-player 가 실제로 불러 쓰는 그 discord-voip 를 그대로 가리켜, 한 목록을 같이 보게 한다.
const path = require('node:path');

const fromPlayer = require.resolve('discord-voip', {
  paths: [path.dirname(require.resolve('discord-player'))],
});

module.exports = require(fromPlayer);
