const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
} = require('discord.js');
const mod = require('../features/modutil');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('음성')
    .setDescription('음성 채널에서의 멤버를 관리합니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.MuteMembers)
    .addSubcommand((s) =>
      s
        .setName('마이크차단')
        .setDescription('음성 채널에서 말을 못 하게 합니다.')
        .addUserOption((o) => o.setName('대상').setDescription('대상 멤버').setRequired(true))
        .addStringOption((o) => o.setName('사유').setDescription('사유')),
    )
    .addSubcommand((s) =>
      s
        .setName('마이크허용')
        .setDescription('마이크 차단을 풉니다.')
        .addUserOption((o) => o.setName('대상').setDescription('대상 멤버').setRequired(true)),
    )
    .addSubcommand((s) =>
      s
        .setName('소리차단')
        .setDescription('다른 사람 소리를 못 듣게 합니다. (헤드셋 차단)')
        .addUserOption((o) => o.setName('대상').setDescription('대상 멤버').setRequired(true))
        .addStringOption((o) => o.setName('사유').setDescription('사유')),
    )
    .addSubcommand((s) =>
      s
        .setName('소리허용')
        .setDescription('헤드셋 차단을 풉니다.')
        .addUserOption((o) => o.setName('대상').setDescription('대상 멤버').setRequired(true)),
    )
    .addSubcommand((s) =>
      s
        .setName('내보내기')
        .setDescription('음성 채널에서 내보냅니다. (서버에서 쫓아내는 게 아닙니다)')
        .addUserOption((o) => o.setName('대상').setDescription('대상 멤버').setRequired(true))
        .addStringOption((o) => o.setName('사유').setDescription('사유')),
    )
    .addSubcommand((s) =>
      s
        .setName('이동')
        .setDescription('다른 음성 채널로 옮깁니다.')
        .addUserOption((o) => o.setName('대상').setDescription('대상 멤버').setRequired(true))
        .addChannelOption((o) =>
          o
            .setName('채널')
            .setDescription('옮길 음성 채널')
            .addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
            .setRequired(true),
        ),
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const user = interaction.options.getUser('대상');
    const reason = interaction.options.getString('사유') ?? '';
    const target = await interaction.guild.members.fetch(user.id).catch(() => null);

    const needed =
      sub === '내보내기' || sub === '이동'
        ? { flag: PermissionFlagsBits.MoveMembers, label: '멤버 이동' }
        : sub.startsWith('소리')
          ? { flag: PermissionFlagsBits.DeafenMembers, label: '멤버 소리 차단' }
          : { flag: PermissionFlagsBits.MuteMembers, label: '멤버 마이크 차단' };

    const missing = mod.botMissing(interaction, needed.flag, needed.label);
    if (missing) return interaction.reply({ content: missing, flags: MessageFlags.Ephemeral });

    const problem = mod.checkTarget(interaction, target, '이 조치를');
    if (problem) return interaction.reply({ content: problem, flags: MessageFlags.Ephemeral });

    if (!target.voice?.channel) {
      return interaction.reply({
        content: `${user.tag} 님은 지금 음성 채널에 없습니다.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply();
    const auditReason = `${interaction.user.tag}: ${reason}`;

    try {
      switch (sub) {
        case '마이크차단':
          if (target.voice.serverMute) return interaction.editReply('이미 마이크가 차단되어 있습니다.');
          await target.voice.setMute(true, auditReason);
          await mod.log(interaction, { action: '음성 마이크 차단', target: user, reason, color: 0xfee75c });
          return interaction.editReply(`[실패] **${user.tag}** 님의 마이크를 차단했습니다.`);

        case '마이크허용':
          if (!target.voice.serverMute) return interaction.editReply('마이크가 차단되어 있지 않습니다.');
          await target.voice.setMute(false, auditReason);
          await mod.log(interaction, { action: '음성 마이크 허용', target: user, reason, color: 0x57f287 });
          return interaction.editReply(`**${user.tag}** 님의 마이크 차단을 풀었습니다.`);

        case '소리차단':
          if (target.voice.serverDeaf) return interaction.editReply('이미 소리가 차단되어 있습니다.');
          await target.voice.setDeaf(true, auditReason);
          await mod.log(interaction, { action: '음성 소리 차단', target: user, reason, color: 0xfee75c });
          return interaction.editReply(`[실패] **${user.tag}** 님의 소리를 차단했습니다.`);

        case '소리허용':
          if (!target.voice.serverDeaf) return interaction.editReply('소리가 차단되어 있지 않습니다.');
          await target.voice.setDeaf(false, auditReason);
          await mod.log(interaction, { action: '음성 소리 허용', target: user, reason, color: 0x57f287 });
          return interaction.editReply(`**${user.tag}** 님의 소리 차단을 풀었습니다.`);

        case '내보내기': {
          const from = target.voice.channel;
          await target.voice.disconnect(auditReason);
          await mod.log(interaction, {
            action: '음성 채널에서 내보냄',
            target: user,
            reason,
            extra: `${from}`,
            color: 0xfee75c,
          });
          return interaction.editReply(`**${user.tag}** 님을 ${from} 에서 내보냈습니다.`);
        }

        case '이동': {
          const channel = interaction.options.getChannel('채널');
          const from = target.voice.channel;
          if (from.id === channel.id) return interaction.editReply('이미 그 채널에 있습니다.');
          await target.voice.setChannel(channel, auditReason);
          await mod.log(interaction, {
            action: '음성 채널 이동',
            target: user,
            reason,
            extra: `${from} → ${channel}`,
            color: 0x5865f2,
          });
          return interaction.editReply(`**${user.tag}** 님을 ${from} → ${channel} 로 옮겼습니다.`);
        }

        default:
          return interaction.editReply('알 수 없는 하위 명령입니다.');
      }
    } catch (err) {
      return interaction.editReply(`처리에 실패했습니다: ${err.message}`);
    }
  },
};
