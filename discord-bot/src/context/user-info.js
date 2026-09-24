const { ContextMenuCommandBuilder, ApplicationCommandType } = require('discord.js');
const userinfo = require('../commands/userinfo');

// 사람을 우클릭 -> 앱 -> 정보 보기
module.exports = {
  data: new ContextMenuCommandBuilder().setName('정보 보기').setType(ApplicationCommandType.User),

  async execute(interaction) {
    const embed = await userinfo.buildEmbed(interaction.guild, interaction.targetUser);
    return interaction.reply({ embeds: [embed] });
  },
};
