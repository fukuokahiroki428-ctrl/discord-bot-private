const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags, ChannelType } = require('discord.js');
const ui = require('../features/music-ui');

// 국내 음악봇처럼 "노래 신청 채널" 을 만든다. 패널은 여기 있고, 채널에 제목만 치면 튼다.
// 버튼(재생 패널)·/검색 고르기도 이 파일이 받는다 (customId 앞머리 mui).
module.exports = {
  buttonPrefix: ui.PREFIX,
  handleButton: ui.handleButton,
  handleSelect: ui.handleSelect,
  data: new SlashCommandBuilder()
    .setName('음악채널')
    .setDescription('제목만 치면 노래를 틀어주는 음악 채널을 만듭니다. (채널 관리)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addSubcommand((s) =>
      s
        .setName('설정')
        .setDescription('음악 채널을 정합니다. 비우면 새로 만듭니다.')
        .addChannelOption((o) => o.setName('채널').setDescription('쓸 글 채널 (비우면 🎵｜노래-신청 을 만듦)').addChannelTypes(ChannelType.GuildText)),
    )
    .addSubcommand((s) => s.setName('해제').setDescription('음악 채널을 끕니다. (채널은 지우지 않습니다)')),

  async execute(interaction) {
    if (interaction.options.getSubcommand() === '해제') {
      const was = ui.removeChannel(interaction.guild);
      return interaction.reply({ content: was ? `<#${was}> 을(를) 음악 채널에서 풀었습니다. 채널은 그대로 두었습니다.` : '음악 채널이 없습니다.', flags: MessageFlags.Ephemeral });
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const channel = await ui.setupChannel(interaction.guild, interaction.options.getChannel('채널'));
      return interaction.editReply(
        `🎵 ${channel} 을(를) 음악 채널로 정했습니다.\n이제 그 채널에 노래 제목이나 링크를 치면 바로 틉니다. 친 글은 봇이 지워서 채널이 깔끔하게 유지됩니다.`,
      );
    } catch (err) {
      return interaction.editReply(`만들지 못했습니다: ${err.message}`);
    }
  },
};
