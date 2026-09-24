const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const ai = require('../features/ai');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('대화초기화')
    .setDescription('AI가 기억하고 있는 나와의 대화 내용을 지웁니다.'),

  async execute(interaction) {
    const deleted = ai.resetHistory(interaction.guild.id, interaction.user.id);
    const status = await ai.health();

    const lines = [`대화 기록 ${deleted}건을 지웠습니다. 이제 처음부터 다시 대화합니다.`];

    if (!status.ok) {
      lines.push(
        '',
        '[주의] 지금 쓸 수 있는 AI가 없습니다.',
        '봇 관리자가 `/진단 상태` 로 어디가 막혔는지 볼 수 있습니다.',
      );
    }

    return interaction.reply({ content: lines.join('\n'), flags: MessageFlags.Ephemeral });
  },
};
