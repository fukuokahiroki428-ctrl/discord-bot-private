const { ContextMenuCommandBuilder, ApplicationCommandType, PermissionFlagsBits } = require('discord.js');
const puppet = require('../features/puppet');

// 메시지 우클릭 -> 앱 -> 봇으로
// 답장·반응·수정·삭제·고정·스레드·전달 버튼을 나에게만 보여준다. (봇 관리자)
// 버튼과 입력창 처리는 commands/puppet.js 가 맡는다.
module.exports = {
  data: new ContextMenuCommandBuilder()
    .setName('봇으로')
    .setType(ApplicationCommandType.Message)
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    if (await puppet.deny(interaction)) return;
    return interaction.reply(puppet.messageMenu(interaction, interaction.targetMessage));
  },
};
