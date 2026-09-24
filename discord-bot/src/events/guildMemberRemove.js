const { Events } = require('discord.js');
const log = require('../features/serverlog');
const stats = require('../features/stats');

module.exports = {
  name: Events.GuildMemberRemove,

  async execute(member) {
    stats.countMember(member.guild, 'leave');

    // 아래에서 감사 로그를 두 번 조회하므로, 기록 안 할 상황이면 먼저 끝낸다
    if (!log.enabled(member.guild, '퇴장')) return;

    const roles = [...member.roles.cache.values()]
      .filter((r) => r.id !== member.guild.id)
      .map((r) => r.name);

    // 추방·차단으로 나간 것인지 스스로 나간 것인지 구분해준다
    const kicked = await log.findActor(member.guild, log.AuditLogEvent.MemberKick, member.id);
    const banned = await log.findActor(member.guild, log.AuditLogEvent.MemberBanAdd, member.id);

    let how = '스스로 나감';
    if (banned) how = `차단됨 (처리: ${log.nameOf(banned)})`;
    else if (kicked) how = `추방됨 (처리: ${log.nameOf(kicked)})`;

    return log.write(member.guild, '퇴장', {
      title: '멤버 나감',
      user: member.user,
      lines: [
        `사유: ${how}`,
        member.joinedTimestamp
          ? `있던 기간: <t:${Math.floor(member.joinedTimestamp / 1000)}:R> 부터`
          : null,
        `남은 인원: ${member.guild.memberCount}명`,
        roles.length ? `가지고 있던 역할: ${roles.join(', ')}` : null,
      ],
    });
  },
};
