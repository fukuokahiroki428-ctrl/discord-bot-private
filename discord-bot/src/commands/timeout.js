const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const mod = require('../features/modutil');

const MAX_MINUTES = 28 * 24 * 60; // 디스코드 제한: 28일

module.exports = {
  data: new SlashCommandBuilder()
    .setName('뮤트')
    .setDescription('멤버가 일정 시간 채팅·음성을 못 쓰게 합니다. (타임아웃)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName('대상').setDescription('뮤트할 멤버').setRequired(true))
    .addIntegerOption((o) =>
      o
        .setName('시간')
        .setDescription('얼마 동안')
        .setRequired(true)
        .addChoices(
          { name: '1분', value: 1 },
          { name: '5분', value: 5 },
          { name: '10분', value: 10 },
          { name: '30분', value: 30 },
          { name: '1시간', value: 60 },
          { name: '3시간', value: 180 },
          { name: '12시간', value: 720 },
          { name: '1일', value: 1440 },
          { name: '3일', value: 4320 },
          { name: '7일', value: 10080 },
          { name: '28일 (최대)', value: MAX_MINUTES },
        ),
    )
    .addStringOption((o) => o.setName('사유').setDescription('뮤트 사유').setMaxLength(500)),

  async execute(interaction) {
    const missing = mod.botMissing(
      interaction,
      PermissionFlagsBits.ModerateMembers,
      '멤버 타임아웃',
    );
    if (missing) {
      return interaction.reply({ content: missing, flags: MessageFlags.Ephemeral });
    }

    const user = interaction.options.getUser('대상');
    const minutes = interaction.options.getInteger('시간');
    const reason = interaction.options.getString('사유') ?? '';
    const target = await interaction.guild.members.fetch(user.id).catch(() => null);

    const problem = mod.checkTarget(interaction, target, '뮤트');
    if (problem) return interaction.reply({ content: problem, flags: MessageFlags.Ephemeral });

    if (!target.moderatable) {
      return interaction.reply({
        content: '봇이 이 멤버를 뮤트할 수 없습니다. 역할 순서를 확인해주세요.',
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply();

    const until = Date.now() + minutes * 60_000;

    try {
      await target.timeout(minutes * 60_000, `${interaction.user.tag}: ${reason}`);
    } catch (err) {
      return interaction.editReply(`뮤트에 실패했습니다: ${err.message}`);
    }

    const notified = await mod.notify(
      target,
      interaction.guild.name,
      `${mod.formatMinutes(minutes)} 뮤트`,
      reason,
      `<t:${Math.floor(until / 1000)}:F> 에 자동으로 풀립니다.`,
    );

    await mod.log(interaction, {
      action: `뮤트 (${mod.formatMinutes(minutes)})`,
      target: user,
      reason,
      extra: `<t:${Math.floor(until / 1000)}:R> 해제`,
      color: 0xfee75c,
    });

    return interaction.editReply(
      [
        `**${user.tag}** 님을 ${mod.formatMinutes(minutes)} 뮤트했습니다.`,
        `해제: <t:${Math.floor(until / 1000)}:R>`,
        reason ? `사유: ${reason}` : null,
        notified ? null : '(대상이 DM을 막아둬 알림은 전달되지 않았습니다)',
      ]
        .filter(Boolean)
        .join('\n'),
    );
  },
};
