const { Events } = require('discord.js');
const log = require('../features/serverlog');

module.exports = {
  name: Events.MessageUpdate,

  async execute(before, after) {
    if (!after.guild || after.partial) return;
    if (after.author?.bot) return;
    // 링크 미리보기가 붙어도 update 가 오므로, 내용이 그대로면 넘긴다
    if (before.content === after.content) return;

    return log.write(after.guild, '메시지수정', {
      title: '메시지 수정됨',
      user: after.author,
      channelId: after.channelId,
      lines: [
        `채널: <#${after.channelId}> · [바로가기](${after.url})`,
        `이전:\n>>> ${(before.content || '(알 수 없음)').slice(0, 700)}`,
        `이후:\n>>> ${(after.content || '(없음)').slice(0, 700)}`,
      ],
    });
  },
};
