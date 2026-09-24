const { Events } = require('discord.js');
const log = require('../features/serverlog');

// /청소 처럼 한 번에 여러 개를 지우면 디스코드는 messageDelete 를 건건이 보내지 않고
// 이 이벤트 하나만 보낸다. 이걸 안 받으면 대량 삭제가 기록에서 통째로 빠진다.
//
// 주의: messages 에는 봇이 캐시하고 있던 것만 들어온다. 실제로 몇 개가 지워졌는지는
// 감사 로그의 count 를 봐야 정확하다.
module.exports = {
  name: Events.MessageBulkDelete,

  async execute(messages, channel) {
    const guild = channel?.guild;
    if (!log.enabled(guild, '메시지삭제', channel.id)) return;

    // 대량 삭제는 감사 로그의 target 이 사람이 아니라 채널이다
    const entry = await log.findEntry(guild, log.AuditLogEvent.MessageBulkDelete, channel.id);
    const total = entry?.extra?.count ?? null;

    const known = [...messages.values()].filter((m) => m.content);
    const preview = known
      .slice(0, 10)
      .map((m) => `${log.nameOf(m.author)}: ${m.content.replace(/\n/g, ' ').slice(0, 100)}`);

    await log.write(guild, '메시지삭제', {
      title: total ? `메시지 ${total}개 한꺼번에 삭제됨` : '메시지 여러 개가 한꺼번에 삭제됨',
      channelId: channel.id,
      lines: [
        `채널: <#${channel.id}>`,
        entry?.executor ? `지운 사람: ${log.nameOf(entry.executor)}` : null,
        preview.length
          ? `내용을 알 수 있는 ${known.length}개 중 일부:\n>>> ${preview.join('\n')}`
          : '내용이 남아 있는 메시지가 없습니다 (봇이 켜지기 전 메시지)',
      ],
    });
  },
};
