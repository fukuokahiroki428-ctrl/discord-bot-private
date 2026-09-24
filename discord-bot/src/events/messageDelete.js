const { Events } = require('discord.js');
const log = require('../features/serverlog');

module.exports = {
  name: Events.MessageDelete,

  async execute(message) {
    if (!message.guild) return;
    // 기록하지 않을 상황이면 여기서 끝낸다.
    // 아래 findActor 는 디스코드 REST 호출이라, 이 검사가 없으면
    // 로그를 꺼둔 서버에서도 메시지가 지워질 때마다 API를 두드리게 된다.
    if (!log.enabled(message.guild, '메시지삭제', message.channelId)) return;

    // 캐시에 없던 오래된 메시지는 내용을 알 수 없다. 그래도 삭제 사실은 남긴다.
    if (message.partial) {
      return log.write(message.guild, '메시지삭제', {
        title: '메시지 삭제됨',
        channelId: message.channelId,
        lines: [
          `채널: <#${message.channelId}>`,
          '내용: (봇이 켜지기 전 메시지라 내용을 알 수 없습니다)',
        ],
      });
    }

    if (message.author?.bot) return;

    const attachments = [...message.attachments.values()];
    const actor = await log.findActor(
      message.guild,
      log.AuditLogEvent.MessageDelete,
      message.author?.id,
    );

    return log.write(message.guild, '메시지삭제', {
      title: '메시지 삭제됨',
      user: message.author,
      channelId: message.channelId,
      lines: [
        `채널: <#${message.channelId}>`,
        actor && actor.id !== message.author?.id ? `지운 사람: ${log.nameOf(actor)}` : null,
        message.content ? `내용:\n>>> ${message.content.slice(0, 1500)}` : '내용: (없음)',
        attachments.length ? `첨부 ${attachments.length}개: ${attachments.map((a) => a.name).join(', ')}` : null,
      ],
    });
  },
};
