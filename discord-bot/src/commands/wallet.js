const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const eco = require('../features/economy');

function waitText(ms) {
  const m = Math.ceil(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('지갑')
    .setDescription('서버 화폐를 확인하고 주고받습니다.')
    .addSubcommand((s) =>
      s
        .setName('확인')
        .setDescription('내 잔액을 봅니다.')
        .addUserOption((o) => o.setName('대상').setDescription('비우면 나 자신')),
    )
    .addSubcommand((s) => s.setName('출석').setDescription('하루 한 번 받는 돈입니다.'))
    .addSubcommand((s) => s.setName('일하기').setDescription('한 시간에 한 번 일해서 법니다.'))
    .addSubcommand((s) =>
      s
        .setName('송금')
        .setDescription('다른 사람에게 보냅니다.')
        .addUserOption((o) => o.setName('대상').setDescription('받을 사람').setRequired(true))
        .addIntegerOption((o) =>
          o.setName('금액').setDescription('보낼 금액').setRequired(true).setMinValue(1),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('순위')
        .setDescription('이 서버의 부자 순위를 봅니다.')
        .addIntegerOption((o) =>
          o.setName('인원').setDescription('기본 10명').setMinValue(1).setMaxValue(25),
        ),
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const unit = eco.getConfig(guildId).unit;

    if (sub === '확인') {
      const user = interaction.options.getUser('대상') ?? interaction.user;
      if (user.bot) {
        return interaction.reply({
          content: '봇은 지갑이 없습니다.',
          flags: MessageFlags.Ephemeral,
        });
      }
      const w = eco.wallet(guildId, user.id);
      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setAuthor({ name: user.username, iconURL: user.displayAvatarURL({ size: 64 }) })
        .addFields(
          { name: '잔액', value: eco.money(w.balance, unit), inline: true },
          { name: '순위', value: `${eco.rank(guildId, user.id)}위`, inline: true },
        );

      if (w.bet_total > 0) {
        const profit = w.win_total - w.bet_total;
        embed.addFields({
          name: '도박 성적',
          value:
            `건 돈 ${eco.money(w.bet_total, unit)} · 돌려받은 돈 ${eco.money(w.win_total, unit)}\n` +
            `${profit >= 0 ? '이득' : '손해'} ${eco.money(Math.abs(profit), unit)}`,
        });
      }
      return interaction.reply({ embeds: [embed] });
    }

    if (sub === '출석') {
      const got = eco.claimDaily(guildId, interaction.user.id);
      if (!got) {
        return interaction.reply({
          content: '오늘은 이미 받았습니다. 한국 시간으로 자정이 지나면 다시 받을 수 있습니다.',
          flags: MessageFlags.Ephemeral,
        });
      }
      return interaction.reply(
        `${eco.money(got.amount, unit)} 을 받았습니다. 잔액 ${eco.money(got.balance, unit)}`,
      );
    }

    if (sub === '일하기') {
      const got = eco.work(guildId, interaction.user.id);
      if (got.wait) {
        return interaction.reply({
          content: `아직 쉬는 중입니다. ${waitText(got.wait)} 뒤에 다시 오세요.`,
          flags: MessageFlags.Ephemeral,
        });
      }
      return interaction.reply(
        `일해서 ${eco.money(got.amount, unit)} 을 벌었습니다. 잔액 ${eco.money(got.balance, unit)}`,
      );
    }

    if (sub === '송금') {
      const target = interaction.options.getUser('대상');
      const amount = interaction.options.getInteger('금액');

      if (target.bot) {
        return interaction.reply({
          content: '봇에게는 보낼 수 없습니다.',
          flags: MessageFlags.Ephemeral,
        });
      }
      try {
        const left = eco.transfer(guildId, interaction.user.id, target.id, amount);
        return interaction.reply(
          `${target} 님에게 ${eco.money(amount, unit)} 을 보냈습니다. 남은 돈 ${eco.money(left, unit)}`,
        );
      } catch (err) {
        return interaction.reply({ content: err.message, flags: MessageFlags.Ephemeral });
      }
    }

    // 순위
    const limit = interaction.options.getInteger('인원') ?? 10;
    const rows = eco.top(guildId, limit);
    if (!rows.length) {
      return interaction.reply({
        content: '아직 아무도 지갑이 없습니다.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(`부자 순위 (${unit})`)
      .setDescription(
        rows
          .map((r, i) => `**${i + 1}위** <@${r.user_id}> — ${eco.money(r.balance, unit)}`)
          .join('\n'),
      );
    return interaction.reply({ embeds: [embed] });
  },
};
