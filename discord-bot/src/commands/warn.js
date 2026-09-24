const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  MessageFlags,
} = require('discord.js');
const mod = require('../features/modutil');
const warnings = require('../features/warnings');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('경고')
    .setDescription('멤버에게 경고를 줍니다. 쌓이면 설정한 대로 자동 제재됩니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName('대상').setDescription('경고할 멤버').setRequired(true))
    .addStringOption((o) => o.setName('사유').setDescription('경고 사유').setMaxLength(500)),

  async execute(interaction) {
    const user = interaction.options.getUser('대상');
    const reason = interaction.options.getString('사유') ?? '';
    const target = await interaction.guild.members.fetch(user.id).catch(() => null);

    const problem = mod.checkTarget(interaction, target, '경고');
    if (problem) return interaction.reply({ content: problem, flags: MessageFlags.Ephemeral });

    await interaction.deferReply();

    const id = warnings.add(interaction.guild.id, user.id, interaction.user.id, reason);
    const total = warnings.count(interaction.guild.id, user.id);
    const rule = warnings.ruleFor(interaction.guild.id, total);

    const lines = [
      `[주의] **${user.tag}** 님에게 경고를 줬습니다. (누적 **${total}회**, 경고 #${id})`,
      reason ? `사유: ${reason}` : null,
    ];

    // 누적 규칙에 걸리면 자동 제재
    let punished = null;
    if (rule && rule.action !== 'none') {
      punished = await applyPunishment(interaction, target, rule, total, reason);
      lines.push('', punished.message);
    }

    await mod.notify(
      target,
      interaction.guild.name,
      `경고 (누적 ${total}회)`,
      reason,
      punished?.notice ?? null,
    );

    await mod.log(interaction, {
      action: `경고 (누적 ${total}회)`,
      target: user,
      reason,
      extra: punished ? punished.message : null,
      color: 0xfee75c,
    });

    return interaction.editReply(lines.filter(Boolean).join('\n'));
  },
};

async function applyPunishment(interaction, target, rule, total, reason) {
  const auditReason = `경고 ${total}회 누적 자동 제재 (${interaction.user.tag})`;

  try {
    if (rule.action === 'timeout') {
      const minutes = rule.minutes ?? 60;
      if (!target.moderatable) {
        return { message: `[주의] 자동 뮤트 실패 — 봇이 이 멤버를 제재할 수 없습니다 (역할 순서 확인).` };
      }
      await target.timeout(minutes * 60_000, auditReason);
      return {
        message: `경고 ${total}회 누적으로 **${mod.formatMinutes(minutes)} 뮤트**되었습니다.`,
        notice: `경고 ${total}회 누적으로 ${mod.formatMinutes(minutes)} 뮤트되었습니다.`,
      };
    }

    if (rule.action === 'kick') {
      if (!target.kickable) {
        return { message: '[주의] 자동 추방 실패 — 봇이 이 멤버를 추방할 수 없습니다 (역할 순서 확인).' };
      }
      await mod.notify(target, interaction.guild.name, '추방', reason, `경고 ${total}회 누적`);
      await target.kick(auditReason);
      return { message: `경고 ${total}회 누적으로 **추방**되었습니다.` };
    }

    if (rule.action === 'ban') {
      if (!target.bannable) {
        return { message: '[주의] 자동 차단 실패 — 봇이 이 멤버를 차단할 수 없습니다 (역할 순서 확인).' };
      }
      await mod.notify(target, interaction.guild.name, '영구 차단', reason, `경고 ${total}회 누적`);
      await target.ban({ reason: auditReason });
      return { message: `경고 ${total}회 누적으로 **차단**되었습니다.` };
    }
  } catch (err) {
    return { message: `[주의] 자동 제재에 실패했습니다: ${err.message}` };
  }

  return { message: '' };
}
