const { ContextMenuCommandBuilder, ApplicationCommandType } = require('discord.js');
const avatar = require('../commands/avatar');

// 사람을 우클릭 -> 앱 -> 프로필 사진
module.exports = {
  data: new ContextMenuCommandBuilder()
    .setName('프로필 사진')
    .setType(ApplicationCommandType.User),

  async execute(interaction) {
    const embed = await avatar.buildEmbed(interaction.guild, interaction.targetUser);
    return interaction.reply({ embeds: [embed] });
  },
};
