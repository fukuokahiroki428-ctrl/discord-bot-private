const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const eco = require('../features/economy');
const casino = require('../features/casino');

// 같은 사람이 연달아 눌러 지갑이 꼬이는 것을 막는다 (한 판이 끝나야 다음 판)
const busy = new Set();

const GREEN = 0x57f287;
const RED = 0xed4245;
const GREY = 0x99aab5;

function resultColor(profit) {
  return profit > 0 ? GREEN : profit < 0 ? RED : GREY;
}

/** 판 하나를 처리하고 결과 embed 를 만든다. */
function play(interaction, bet, run) {
  const guildId = interaction.guild.id;
  const cfg = eco.getConfig(guildId);
  const unit = cfg.unit;

  const have = eco.balance(guildId, interaction.user.id);
  if (bet > have) throw new Error(`가진 것보다 많이 걸 수 없습니다. 지금 ${eco.money(have, unit)}`);
  if (bet > cfg.max_bet) throw new Error(`한 판에 ${eco.money(cfg.max_bet, unit)} 까지만 걸 수 있습니다.`);

  const game = run();
  // 소수 배당(1.95 배 등)이 있으므로 내림해서 정수로 맞춘다
  const payout = Math.floor(bet * game.multiplier);
  const { after, profit } = eco.settle(guildId, interaction.user.id, bet, payout);

  return { game, payout, after, profit, unit };
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('도박')
    .setDescription('서버 화폐로 하는 놀이입니다. 진짜 돈과는 아무 관계가 없습니다.')
    .addSubcommand((s) =>
      s
        .setName('슬롯')
        .setDescription('릴 세 개를 돌립니다.')
        .addIntegerOption((o) =>
          o.setName('금액').setDescription('걸 금액').setRequired(true).setMinValue(1),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('홀짝')
        .setDescription('주사위 두 개의 합이 홀수인지 짝수인지 맞힙니다.')
        .addStringOption((o) =>
          o
            .setName('선택')
            .setDescription('홀 또는 짝')
            .setRequired(true)
            .addChoices({ name: '홀', value: '홀' }, { name: '짝', value: '짝' }),
        )
        .addIntegerOption((o) =>
          o.setName('금액').setDescription('걸 금액').setRequired(true).setMinValue(1),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('바카라')
        .setDescription('플레이어와 뱅커 중 9에 가까운 쪽을 맞힙니다.')
        .addStringOption((o) =>
          o
            .setName('선택')
            .setDescription('어디에 걸지')
            .setRequired(true)
            .addChoices(
              { name: '플레이어 (2배)', value: '플레이어' },
              { name: '뱅커 (1.95배)', value: '뱅커' },
              { name: '타이 (9배, 잘 안 나옴)', value: '타이' },
            ),
        )
        .addIntegerOption((o) =>
          o.setName('금액').setDescription('걸 금액').setRequired(true).setMinValue(1),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('주사위')
        .setDescription('봇과 주사위를 굴려 큰 쪽이 이깁니다.')
        .addIntegerOption((o) =>
          o.setName('금액').setDescription('걸 금액').setRequired(true).setMinValue(1),
        ),
    )
    .addSubcommand((s) => s.setName('확률').setDescription('각 게임의 배당과 확률을 봅니다.')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const unit = eco.getConfig(guildId).unit;

    if (sub === '확률') {
      const rtp = (casino.slotRTP() * 100).toFixed(1);
      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle('배당과 확률')
        .setDescription(
          '숨기지 않고 그대로 적습니다. **어느 게임이든 오래 하면 잃습니다.**\n' +
            '서버 안에서만 쓰는 가짜 돈이고, 현실의 돈으로 바꿀 수 없습니다.',
        )
        .addFields(
          {
            name: `슬롯 (돌려주는 비율 ${rtp}%)`,
            value: casino.SLOT_SYMBOLS.map(
              (s) =>
                `${s.name} — 세 개 ${s.three}배${s.two ? ` · 두 개 ${s.two}배` : ''}` +
                ` (릴에 ${s.weight}칸)`,
            ).join('\n'),
          },
          {
            name: '홀짝 (97.5%)',
            value: `맞히면 ${casino.ODD_EVEN_PAYOUT}배. 홀과 짝은 정확히 반반입니다.`,
          },
          {
            name: '바카라 (플레이어 98.8% · 뱅커 98.9% · 타이 86%)',
            value: [
              '플레이어 2배 · 뱅커 1.95배 · 타이 9배',
              '실제 규칙 그대로라 뱅커가 조금 자주 이깁니다 (45.9% 대 44.6%).',
              '타이는 9.6% 만 나오므로 배당이 커도 가장 불리합니다.',
              '타이가 나오면 플레이어·뱅커에 건 돈은 돌려받습니다.',
            ].join('\n'),
          },
          {
            name: '주사위 (100%)',
            value: '이기면 2배, 비기면 돌려받습니다. 봇과 조건이 같습니다.',
          },
        );
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    const key = `${guildId}:${interaction.user.id}`;
    if (busy.has(key)) {
      return interaction.reply({
        content: '앞 판이 아직 안 끝났습니다.',
        flags: MessageFlags.Ephemeral,
      });
    }
    busy.add(key);

    try {
      const bet = interaction.options.getInteger('금액');
      const choice = interaction.options.getString('선택');
      let out;

      if (sub === '슬롯') {
        out = play(interaction, bet, () => casino.slot());
        const { game, payout, after, profit } = out;
        return interaction.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(resultColor(profit))
              .setTitle('슬롯')
              .setDescription(
                `**[ ${game.reels.map((r) => r.name).join(' | ')} ]**\n\n` +
                  `${game.label}\n` +
                  (profit > 0
                    ? `**${eco.money(payout, unit)}** 을 받았습니다 (+${eco.money(profit, unit)})`
                    : `${eco.money(bet, unit)} 을 잃었습니다`),
              )
              .setFooter({ text: `잔액 ${eco.money(after, unit)}` }),
          ],
        });
      }

      if (sub === '홀짝') {
        out = play(interaction, bet, () => casino.oddEven(choice));
        const { game, payout, after, profit } = out;
        return interaction.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(resultColor(profit))
              .setTitle('홀짝')
              .setDescription(
                `주사위 ${game.dice[0]} + ${game.dice[1]} = **${game.sum}** (${game.result})\n` +
                  `건 곳: ${choice}\n\n` +
                  (profit > 0
                    ? `맞혔습니다. **${eco.money(payout, unit)}** (+${eco.money(profit, unit)})`
                    : `틀렸습니다. ${eco.money(bet, unit)} 을 잃었습니다`),
              )
              .setFooter({ text: `잔액 ${eco.money(after, unit)}` }),
          ],
        });
      }

      if (sub === '바카라') {
        out = play(interaction, bet, () => casino.baccarat(choice));
        const { game, payout, after, profit } = out;
        const cards = (list) => list.map((c) => c.rank).join(' ');
        return interaction.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(resultColor(profit))
              .setTitle('바카라')
              .setDescription(
                `플레이어  ${cards(game.player)}  =  **${game.playerPoint}**\n` +
                  `뱅커      ${cards(game.banker)}  =  **${game.bankerPoint}**\n\n` +
                  `이긴 쪽: **${game.winner}**${game.natural ? ' (내추럴)' : ''}\n` +
                  `건 곳: ${choice}\n\n` +
                  (profit > 0
                    ? `**${eco.money(payout, unit)}** (+${eco.money(profit, unit)})`
                    : profit === 0
                      ? '타이가 나와 건 돈을 돌려받았습니다'
                      : `${eco.money(bet, unit)} 을 잃었습니다`),
              )
              .setFooter({ text: `잔액 ${eco.money(after, unit)}` }),
          ],
        });
      }

      // 주사위
      out = play(interaction, bet, () => casino.diceDuel());
      const { game, payout, after, profit } = out;
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(resultColor(profit))
            .setTitle('주사위 대결')
            .setDescription(
              `나  **${game.mine}**  vs  봇  **${game.bot}**\n\n` +
                (game.result === '승'
                  ? `이겼습니다. **${eco.money(payout, unit)}** (+${eco.money(profit, unit)})`
                  : game.result === '무'
                    ? '비겨서 건 돈을 돌려받았습니다'
                    : `졌습니다. ${eco.money(bet, unit)} 을 잃었습니다`),
            )
            .setFooter({ text: `잔액 ${eco.money(after, unit)}` }),
        ],
      });
    } catch (err) {
      return interaction.reply({ content: err.message, flags: MessageFlags.Ephemeral });
    } finally {
      busy.delete(key);
    }
  },
};
