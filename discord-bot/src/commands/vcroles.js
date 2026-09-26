const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags, ChannelType } = require('discord.js');
const vc = require('../features/vcroles');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('음성역할')
    .setDescription('음성 채널에 있는 동안만 역할을 줍니다.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addSubcommand((s) =>
      s
        .setName('연결')
        .setDescription('역할을 음성 채널에 잇습니다.')
        .addRoleOption((o) => o.setName('역할').setDescription('줄 역할').setRequired(true))
        .addChannelOption((o) =>
          o.setName('채널').setDescription('비우면 아무 음성 채널이나').addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('해제')
        .setDescription('역할 연결을 풉니다.')
        .addRoleOption((o) => o.setName('역할').setDescription('풀 역할').setRequired(true)),
    )
    .addSubcommand((s) => s.setName('목록').setDescription('연결된 역할을 봅니다.')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guild = interaction.guild;
    if (sub === '연결') {
      const role = interaction.options.getRole('역할');
      const channel = interaction.options.getChannel('채널');
      const me = guild.members.me;
      if (role.managed || me.roles.highest.comparePositionTo(role) <= 0) {
        return interaction.reply({
          content: `봇이 ${role} 을(를) 줄 수 없습니다. 서버 설정 → 역할에서 봇 역할을 ${role} 보다 위로 올려 주세요.`,
          flags: MessageFlags.Ephemeral,
        });
      }
      vc.link(guild.id, role.id, channel?.id ?? null);
      return interaction.reply({
        content: `${channel ?? '아무 음성 채널'} 에 들어가 있는 동안 ${role} 을(를) 줍니다.`,
        allowedMentions: { parse: [] },
      });
    }
    if (sub === '해제') {
      const role = interaction.options.getRole('역할');
      const n = vc.unlink(guild.id, role.id);
      return interaction.reply({ content: n ? `${role} 연결을 풀었습니다.` : '연결된 적 없는 역할입니다.', flags: MessageFlags.Ephemeral });
    }
    const { links } = vc.get(guild.id);
    return interaction.reply({
      content: links.length ? links.map((l) => `- <@&${l.roleId}> ← ${l.channelId ? `<#${l.channelId}>` : '아무 음성 채널'}`).join('\n') : '연결된 역할이 없습니다.',
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    });
  },
};
