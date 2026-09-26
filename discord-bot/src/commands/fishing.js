const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const fishing = require('../features/fishing');
const economy = require('../features/economy');

const TIER_COLOR = { 쓰레기: 0x4e5058, 흔함: 0xdbdee1, 보통: 0x23a55a, 희귀: 0x00a8fc, 전설: 0xa855f7, 신화: 0xf0b232 };

module.exports = {
  data: new SlashCommandBuilder()
    .setName('낚시')
    .setDescription('낚시를 해서 물고기를 잡고 팔아 코인을 법니다.')
    .addSubcommand((s) => s.setName('하기').setDescription('찌를 던집니다.'))
    .addSubcommand((s) => s.setName('가방').setDescription('잡은 물고기를 봅니다.'))
    .addSubcommand((s) => s.setName('팔기').setDescription('가방의 물고기를 모두 팝니다.'))
    .addSubcommand((s) => s.setName('도감').setDescription('잡아 본 물고기 도감'))
    .addSubcommand((s) => s.setName('순위').setDescription('가장 큰 물고기를 잡은 사람들')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const { guild, user } = interaction;
    const unit = economy.getConfig(guild.id).unit;

    if (sub === '하기') {
      const r = fishing.cast(guild.id, user.id);
      if (r.wait) return interaction.reply({ content: `🎣 아직 줄을 감는 중입니다. ${r.wait}초 뒤에 다시 던지세요.`, flags: MessageFlags.Ephemeral });
      await interaction.reply('🎣 찌를 던졌습니다... 🌊');
      await new Promise((res) => setTimeout(res, 1500 + economy.pick(2500)));
      const f = r.fish;
      const embed = new EmbedBuilder()
        .setColor(TIER_COLOR[f.tier])
        .setTitle(`${f.icon} ${f.name}${f.tier === '쓰레기' ? '...' : '!'}`)
        .setDescription(
          [
            `등급 **${f.tier}** · 크기 **${f.size}cm** · 값 **${economy.money(f.price, unit)}**`,
            r.record && f.tier !== '쓰레기' ? '🏅 내 기록 갱신!' : null,
            '`/낚시 팔기` 로 팔 수 있습니다.',
          ].filter(Boolean).join('\n'),
        );
      return interaction.editReply({ content: `🎣 ${interaction.member?.displayName ?? user.username} 님이 낚았습니다`, embeds: [embed] });
    }

    if (sub === '가방') {
      const rows = fishing.bag(guild.id, user.id);
      if (!rows.length) return interaction.reply({ content: '가방이 비었습니다. `/낚시 하기` 로 잡아 보세요.', flags: MessageFlags.Ephemeral });
      const total = rows.reduce((a, r) => a + r.total, 0);
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x00a8fc)
            .setTitle('🎒 낚시 가방')
            .setDescription(rows.slice(0, 25).map((r) => `**${r.fish}** × ${r.n} (최대 ${r.best}cm) — ${economy.money(r.total, unit)}`).join('\n'))
            .setFooter({ text: `모두 팔면 ${economy.money(total, unit)}` }),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === '팔기') {
      const r = fishing.sellAll(guild.id, user.id);
      if (!r.n) return interaction.reply({ content: '팔 물고기가 없습니다.', flags: MessageFlags.Ephemeral });
      return interaction.reply(`💰 물고기 ${r.n}마리를 팔아 **${economy.money(r.total, unit)}** 을 벌었습니다. (지갑: ${economy.money(r.after, unit)})`);
    }

    if (sub === '도감') {
      const list = fishing.dex(guild.id, user.id);
      const got = list.filter((x) => x.caught).length;
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x23a55a)
            .setTitle(`📖 낚시 도감 ${got}/${list.length}`)
            .setDescription(list.map((x) => `${x.icon} ${x.caught ? `**${x.name}**` : '???'} · ${x.tier}`).join('\n')),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    const rows = fishing.ranking(guild.id);
    return interaction.reply({
      content: rows.length
        ? `**🏆 가장 큰 물고기**\n${rows.map((r, i) => `${i + 1}. <@${r.user_id}> — ${r.fish} ${r.size}cm`).join('\n')}`
        : '아직 아무도 낚시를 안 했습니다.',
      allowedMentions: { parse: [] },
    });
  },
};
