// 관리 명령어들이 공통으로 쓰는 검사·기록 도구.
const { PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { getConfig } = require('../db');

/**
 * 이 대상에게 조치를 취해도 되는지 확인한다.
 * 문제가 있으면 사용자에게 보여줄 한국어 메시지를, 괜찮으면 null 을 돌려준다.
 */
function checkTarget(interaction, target, actionName) {
  if (!target) return '대상을 찾을 수 없습니다. 이미 서버를 나갔을 수 있습니다.';

  if (target.id === interaction.user.id) return `자기 자신에게는 ${actionName} 할 수 없습니다.`;
  if (target.id === interaction.client.user.id) return `봇 자신에게는 ${actionName} 할 수 없습니다.`;
  if (target.id === interaction.guild.ownerId) return `서버 소유자에게는 ${actionName} 할 수 없습니다.`;

  const me = interaction.guild.members.me;
  const executor = interaction.member;

  // 서버 소유자는 서열 검사를 건너뛴다
  if (executor.id !== interaction.guild.ownerId) {
    if (executor.roles.highest.comparePositionTo(target.roles.highest) <= 0) {
      return `${target} 님이 나와 같거나 더 높은 역할을 가지고 있어 ${actionName} 할 수 없습니다.`;
    }
  }

  if (me.roles.highest.comparePositionTo(target.roles.highest) <= 0) {
    return (
      `${target} 님의 역할이 봇 역할보다 위에 있어 ${actionName} 할 수 없습니다.\n` +
      '서버 설정 → 역할 에서 봇 역할을 더 위로 올려주세요.'
    );
  }

  return null;
}

/** 봇에게 해당 권한이 있는지 */
function botMissing(interaction, flag, label) {
  if (interaction.guild.members.me.permissions.has(flag)) return null;
  return `봇에게 **${label}** 권한이 없습니다. 서버 설정 → 역할 에서 켜주세요.`;
}

/** 제재 기록 채널에 남긴다. 설정 안 되어 있으면 조용히 넘어간다. */
async function log(interaction, { action, target, reason, extra, color = 0xed4245 }) {
  const config = getConfig(interaction.guild.id);
  if (!config.log_channel) return;

  const channel = interaction.guild.channels.cache.get(config.log_channel);
  if (!channel?.isTextBased()) return;

  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(`${action}`)
    .addFields(
      { name: '대상', value: target ? `${target} (\`${target.id ?? target}\`)` : '—', inline: true },
      { name: '집행자', value: `${interaction.user}`, inline: true },
      { name: '사유', value: reason || '(사유 없음)' },
    )
    .setTimestamp();

  if (extra) embed.addFields({ name: '비고', value: extra });

  await channel.send({ embeds: [embed] }).catch(() => {});
}

/** "10분", "1시간" 같은 표시용 문자열 */
function formatMinutes(minutes) {
  if (minutes < 60) return `${minutes}분`;
  if (minutes % 60 === 0) return `${minutes / 60}시간`;
  return `${Math.floor(minutes / 60)}시간 ${minutes % 60}분`;
}

/** 조치 전에 대상에게 DM 을 보내본다. 막혀 있으면 false. */
async function notify(target, guildName, action, reason, extra) {
  try {
    await target.send(
      [
        `**${guildName}** 서버에서 ${action} 조치를 받았습니다.`,
        `사유: ${reason || '(사유 없음)'}`,
        extra,
      ]
        .filter(Boolean)
        .join('\n'),
    );
    return true;
  } catch {
    return false; // DM 차단 상태 — 정상적인 경우다
  }
}

module.exports = { checkTarget, botMissing, log, formatMinutes, notify, PermissionFlagsBits };
