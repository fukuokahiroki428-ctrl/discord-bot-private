const { Events } = require('discord.js');
const { getConfig } = require('../db');
const { render } = require('../commands/welcome');
const log = require('../features/serverlog');
const stats = require('../features/stats');
const invites = require('../features/invites');
const security = require('../features/security');

module.exports = {
  name: Events.GuildMemberAdd,

  async execute(member) {
    stats.countMember(member.guild, 'join');

    // 어느 초대로 들어왔는지. 다른 일보다 먼저 봐야 한다 —
    // 조금만 늦어도 다른 사람이 들어와 숫자가 또 바뀔 수 있다.
    const from = await invites.whoInvited(member).catch(() => null);
    if (from) invites.record(member.guild.id, member.id, from.inviter?.id ?? null, from.code);

    // 환영 인사가 꺼져 있어도 기록은 남겨야 하므로 이걸 먼저 한다
    const made = Math.floor(member.user.createdTimestamp / 1000);
    const daysOld = Math.floor((Date.now() - member.user.createdTimestamp) / 86_400_000);
    await log.write(member.guild, '입장', {
      title: '멤버 들어옴',
      user: member.user,
      lines: [
        `계정 만든 날: <t:${made}:D> (<t:${made}:R>)`,
        // 만든 지 얼마 안 된 계정은 부계정일 때가 많아 따로 짚어준다
        daysOld < 7 ? `[주의] 만든 지 ${daysOld}일밖에 안 된 계정입니다` : null,
        `지금 인원: ${member.guild.memberCount}명`,
      ],
    });

    // 보안 — 레이드 중이거나 새 계정이라 내보냈으면 환영하지 않는다
    const stopped = await security.onJoin(member).catch((err) => {
      console.error(`[보안] ${err.message}`);
      return false;
    });
    if (stopped) return;

    const config = getConfig(member.guild.id);
    if (!config.welcome_channel) return;

    const channel = member.guild.channels.cache.get(config.welcome_channel);
    if (channel?.isTextBased()) {
      const text = render(
        config.welcome_message ?? '{유저} 님, **{서버}** 에 오신 것을 환영합니다!',
        member,
      );
      await channel.send(text).catch((err) => {
        console.error(`[환영] 메시지 전송 실패: ${err.message}`);
      });
    }

    if (config.welcome_role) {
      const role = member.guild.roles.cache.get(config.welcome_role);
      if (role) {
        await member.roles.add(role).catch((err) => {
          console.error(`[환영] 역할 지급 실패: ${err.message}`);
        });
      }
    }
  },
};
