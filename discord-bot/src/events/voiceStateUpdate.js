const { Events } = require('discord.js');
const tempvoice = require('../features/tempvoice');
const log = require('../features/serverlog');
const stats = require('../features/stats');

// 누가 언제 음성 채널에 들어왔는지. 나갈 때 머문 시간을 재려고 들고 있는다.
// 봇이 꺼지면 사라지는데, 그때는 그 판을 못 세는 것뿐이라 문제되지 않는다.
const joinedAt = new Map();

module.exports = {
  name: Events.VoiceStateUpdate,

  async execute(before, after) {
    const guild = after.guild ?? before.guild;
    const member = after.member ?? before.member;
    if (!guild || !member || member.user?.bot) return;

    // 이 이벤트는 채널을 옮길 때만 오는 게 아니라 마이크·헤드셋을 껐다 켜거나
    // 화면을 공유할 때도 온다. 채널이 실제로 바뀐 경우만 따로 구분해둔다.
    const moved = before.channelId !== after.channelId;

    // ── 임시 음성채널 ────────────────────────────────────────
    const config = tempvoice.getConfig(guild.id);
    if (config) {
      // 허브에 들어왔으면 방을 만들어 옮긴다.
      // moved 검사가 없으면, 옮기기에 실패해 입구에 남은 사람이 마이크를
      // 껐다 켤 때마다 빈 방이 계속 생긴다.
      if (moved && after.channelId === config.hub_id) {
        await tempvoice.createRoom(member, config).catch((err) =>
          console.error(`[임시음성] 방 생성 실패: ${err.message}`),
        );
      }
      // 임시방에서 나갔고 비었으면 치운다
      if (moved && before.channelId) {
        const left = guild.channels.cache.get(before.channelId);
        await tempvoice.cleanupRoom(left).catch(() => {});
      }
    }

    // ── 음성 체류 시간 ─────────────────────────
    const who = `${guild.id}:${member.id}`;
    if (moved) {
      if (before.channelId) {
        const start = joinedAt.get(who);
        if (start) stats.addVoiceSeconds(guild.id, member.id, (Date.now() - start) / 1000);
        joinedAt.delete(who);
      }
      if (after.channelId) joinedAt.set(who, Date.now());
    }

    // ── 로그 ────────────────────────────────────────────────
    if (!moved) return; // 마이크만 껐다 켠 것은 기록하지 않는다

    if (!before.channelId) {
      await log.write(guild, '음성이동', {
        title: '음성 채널 들어옴',
        user: member.user,
        channelId: after.channelId,
        lines: [`채널: <#${after.channelId}>`],
      });
    } else if (!after.channelId) {
      await log.write(guild, '음성이동', {
        title: '음성 채널 나감',
        user: member.user,
        channelId: before.channelId,
        lines: [`채널: <#${before.channelId}>`],
      });
    } else {
      await log.write(guild, '음성이동', {
        title: '음성 채널 옮김',
        user: member.user,
        channelId: after.channelId,
        lines: [`이전: <#${before.channelId}>`, `이후: <#${after.channelId}>`],
      });
    }
  },
};
