const { ContextMenuCommandBuilder, ApplicationCommandType, PermissionFlagsBits } = require('discord.js');
const puppet = require('../features/puppet');

// 사람 우클릭 -> 앱 -> 봇으로 DM (봇 관리자)
// 입력창 처리는 commands/puppet.js 가 맡는다.
module.exports = {
  data: new ContextMenuCommandBuilder()
    .setName('봇으로 DM')
    .setType(ApplicationCommandType.User)
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    if (await puppet.deny(interaction)) return;
    return interaction.showModal(puppet.dmModal(interaction.targetUser));
  },
};
