const { SlashCommandBuilder } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('주사위')
    .setDescription('주사위를 굴립니다.')
    .addIntegerOption((o) =>
      o.setName('면').setDescription('몇 면짜리 (기본 6)').setMinValue(2).setMaxValue(1000),
    )
    .addIntegerOption((o) =>
      o.setName('개수').setDescription('몇 개 굴릴지 (기본 1개)').setMinValue(1).setMaxValue(20),
    ),

  async execute(interaction) {
    const sides = interaction.options.getInteger('면') ?? 6;
    const count = interaction.options.getInteger('개수') ?? 1;

    const rolls = Array.from(
      { length: count },
      () => Math.floor(Math.random() * sides) + 1,
    );
    const sum = rolls.reduce((a, b) => a + b, 0);

    if (count === 1) {
      return interaction.reply(`**${rolls[0]}** (${sides}면 주사위)`);
    }

    return interaction.reply(
      `${sides}면 주사위 ${count}개\n` +
        `${rolls.join(', ')}\n` +
        `**합계 ${sum}** · 평균 ${(sum / count).toFixed(1)}`,
    );
  },
};
