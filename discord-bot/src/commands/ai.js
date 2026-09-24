const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const ai = require('../features/ai');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('대화')
    .setDescription('로컬 AI와 대화합니다. (봇을 멘션해서 말을 걸어도 됩니다)')
    .addStringOption((o) =>
      o.setName('내용').setDescription('물어볼 내용').setRequired(true).setMaxLength(2000),
    ),

  async execute(interaction) {
    const text = interaction.options.getString('내용');

    // 로컬 모델은 몇 초 걸리므로 먼저 응답을 미뤄둔다
    await interaction.deferReply();

    try {
      const { answer, provider } = await ai.chat(
        interaction.guild.id,
        interaction.user.id,
        text,
      );
      const chunks = ai.splitMessage(answer);

      // 어느 AI가 답했는지 마지막 조각에만 작게 붙인다
      chunks[chunks.length - 1] += `\n-# ${provider}`;

      await interaction.editReply(chunks[0]);
      for (const chunk of chunks.slice(1)) {
        await interaction.followUp(chunk);
      }
    } catch (err) {
      await interaction.editReply(`[주의] ${String(err.message).slice(0, 1800)}`);
    }
  },
};
