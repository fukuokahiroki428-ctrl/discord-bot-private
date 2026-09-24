const { SlashCommandBuilder } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ping')
    .setDescription('봇의 응답 속도를 확인합니다.'),

  async execute(interaction) {
    const sent = await interaction.reply({ content: '측정 중...', fetchReply: true });
    const latency = sent.createdTimestamp - interaction.createdTimestamp;
    await interaction.editReply(
      `퐁! 응답 ${latency}ms / API ${Math.round(interaction.client.ws.ping)}ms`,
    );
  },
};
