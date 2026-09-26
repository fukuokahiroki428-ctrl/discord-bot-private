const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const en = require('../features/enhance');
const economy = require('../features/economy');

const RESULT = {
  success: ['✨ 강화 성공!', 0x23a55a],
  fail: ['💨 강화 실패... (단계 유지)', 0x949ba4],
  drop: ['📉 강화 실패! 단계가 떨어졌습니다', 0xf0b232],
  broken: ['💥 무기가 부서졌습니다! +0 으로 돌아갑니다', 0xf23f43],
};

module.exports = {
  data: new SlashCommandBuilder()
    .setName('강화')
    .setDescription('코인으로 무기를 강화합니다.')
    .addSubcommand((s) => s.setName('하기').setDescription('한 단계 강화를 시도합니다.'))
    .addSubcommand((s) =>
      s.setName('정보').setDescription('내 무기와 다음 강화 확률을 봅니다.').addUserOption((o) => o.setName('대상').setDescription('다른 사람')),
    )
    .addSubcommand((s) =>
      s
        .setName('이름')
        .setDescription('무기 이름을 짓습니다.')
        .addStringOption((o) => o.setName('이름').setDescription('새 이름').setRequired(true).setMaxLength(20)),
    )
    .addSubcommand((s) => s.setName('순위').setDescription('서버 강화 순위')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const { guild, user } = interaction;
    const unit = economy.getConfig(guild.id).unit;

    if (sub === '하기') {
      let r;
      try {
        r = en.tryEnhance(guild.id, user.id);
      } catch (err) {
        return interaction.reply({ content: err.message, flags: MessageFlags.Ephemeral });
      }
      const [title, color] = RESULT[r.result];
      const next = en.odds(r.to);
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(color)
            .setTitle(title)
            .setDescription(`**${r.name}** +${r.from} → **+${r.to}**\n(성공 확률 ${r.chance}% · 비용 ${economy.money(r.cost, unit)})`)
            .setFooter({
              text: r.to >= en.MAX ? '최고 단계입니다!' : `다음: 성공 ${next.success}% · ${economy.money(next.cost, unit)}${next.drop ? ' · 실패 시 하락' : ''}${next.breakChance ? ` · 파괴 ${next.breakChance}%` : ''}`,
            }),
        ],
      });
    }

    if (sub === '이름') {
      const name = interaction.options.getString('이름');
      en.rename(guild.id, user.id, name);
      return interaction.reply({ content: `무기 이름을 **${name}** 로 지었습니다.`, flags: MessageFlags.Ephemeral });
    }

    if (sub === '정보') {
      const who = interaction.options.getUser('대상') ?? user;
      const it = en.item(guild.id, who.id);
      const o = en.odds(it.level);
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x5865f2)
            .setTitle(`⚔️ ${it.name} +${it.level}`)
            .setDescription(
              [
                `주인: ${who}`,
                `최고 기록 +${it.best} · 시도 ${it.tries}번 · 부서짐 ${it.broken}번`,
                it.level >= en.MAX ? '최고 단계입니다.' : `다음 강화: 성공 **${o.success}%** · 비용 **${economy.money(o.cost, unit)}**${o.drop ? ' · 실패 시 한 단계 하락' : ''}${o.breakChance ? ` · 파괴 **${o.breakChance}%**` : ''}`,
              ].join('\n'),
            ),
        ],
        allowedMentions: { parse: [] },
      });
    }

    const rows = en.top(guild.id);
    return interaction.reply({
      content: rows.length ? `**⚔️ 강화 순위**\n${rows.map((r, i) => `${i + 1}. <@${r.user_id}> — ${r.name} **+${r.level}** (최고 +${r.best})`).join('\n')}` : '아직 아무도 강화하지 않았습니다.',
      allowedMentions: { parse: [] },
    });
  },
};
