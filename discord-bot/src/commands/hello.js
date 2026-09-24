const { SlashCommandBuilder } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('안녕')
    .setDescription('봇이 인사를 합니다.')
    .addUserOption((option) =>
      option.setName('상대').setDescription('인사할 상대 (선택)').setRequired(false),
    ),

  async execute(interaction) {
    const target = interaction.options.getUser('상대');
    if (target) {
      await interaction.reply(`${target} 님, 안녕하세요!`);
    } else {
      await interaction.reply(`${interaction.user} 님, 안녕하세요!`);
    }
  },
};
