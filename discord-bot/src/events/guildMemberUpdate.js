const { Events } = require('discord.js');
const log = require('../features/serverlog');

module.exports = {
  name: Events.GuildMemberUpdate,

  async execute(before, after) {
    // 이 이벤트는 별명·역할 말고도(타임아웃, 아바타 등) 자주 온다.
    // 감사 로그 조회는 REST 호출이라 기록할 때만 부른다.
    if (before.nickname !== after.nickname && log.enabled(after.guild, '별명변경')) {
      const actor = await log.findActor(after.guild, log.AuditLogEvent.MemberUpdate, after.id);
      await log.write(after.guild, '별명변경', {
        title: '별명 바뀜',
        user: after.user,
        lines: [
          `이전: ${before.nickname ?? '(없음)'}`,
          `이후: ${after.nickname ?? '(없음)'}`,
          actor && actor.id !== after.id ? `바꾼 사람: ${log.nameOf(actor)}` : null,
        ],
      });
    }

    if (!log.enabled(after.guild, '역할변경')) return;

    const added = [...after.roles.cache.values()].filter((r) => !before.roles.cache.has(r.id));
    const removed = [...before.roles.cache.values()].filter((r) => !after.roles.cache.has(r.id));

    if (added.length || removed.length) {
      const actor = await log.findActor(after.guild, log.AuditLogEvent.MemberRoleUpdate, after.id);
      await log.write(after.guild, '역할변경', {
        title: '역할 바뀜',
        user: after.user,
        lines: [
          added.length ? `받음: ${added.map((r) => r.name).join(', ')}` : null,
          removed.length ? `잃음: ${removed.map((r) => r.name).join(', ')}` : null,
          actor ? `처리: ${log.nameOf(actor)}` : null,
        ],
      });
    }
  },
};
