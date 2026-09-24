const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  MessageFlags,
} = require('discord.js');
const { db } = require('../db');

// 자주 쓰는 안내문을 이름 붙여 저장해두고 꺼내 쓴다 (Carl-bot 의 tag 기능).
db.exec(`
  CREATE TABLE IF NOT EXISTS tags (
    guild_id   TEXT NOT NULL,
    name       TEXT NOT NULL,
    content    TEXT NOT NULL,
    author_id  TEXT NOT NULL,
    uses       INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (guild_id, name)
  );
`);

function find(guildId, name) {
  return db.prepare('SELECT * FROM tags WHERE guild_id = ? AND name = ?').get(guildId, name) ?? null;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('태그')
    .setDescription('자주 쓰는 안내문을 저장해두고 꺼내 씁니다.')
    .addSubcommand((s) =>
      s
        .setName('보기')
        .setDescription('저장된 안내문을 채널에 띄웁니다.')
        .addStringOption((o) =>
          o.setName('이름').setDescription('태그 이름').setRequired(true).setAutocomplete(true),
        ),
    )
    .addSubcommand((s) => s.setName('목록').setDescription('저장된 안내문을 전부 봅니다.')),

  async autocomplete(interaction) {
    const typed = interaction.options.getFocused().toLowerCase();
    const rows = db
      .prepare('SELECT name, uses FROM tags WHERE guild_id = ? ORDER BY uses DESC LIMIT 100')
      .all(interaction.guild.id)
      .filter((r) => r.name.toLowerCase().includes(typed))
      .slice(0, 25);
    await interaction.respond(rows.map((r) => ({ name: r.name, value: r.name })));
  },

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const hidden = { flags: MessageFlags.Ephemeral };

    if (sub === '보기') {
      const name = interaction.options.getString('이름').trim().toLowerCase();
      const tag = find(guildId, name);
      if (!tag) {
        return interaction.reply({
          content: `\`${name}\`태그가 없습니다. \`/태그 목록\`으로 확인해보세요.`,
          ...hidden,
        });
      }
      db.prepare('UPDATE tags SET uses = uses + 1 WHERE guild_id = ? AND name = ?').run(guildId, name);
      // 태그 안의 멘션이 실제로 사람을 부르지 않게 막는다
      return interaction.reply({ content: tag.content, allowedMentions: { parse: [] } });
    }

    if (sub === '목록') {
      const rows = db
        .prepare('SELECT name, uses FROM tags WHERE guild_id = ? ORDER BY uses DESC')
        .all(guildId);
      if (rows.length === 0) {
        return interaction.reply({
          content: '저장된 태그가 없습니다. `/태그 추가`로 만들어보세요.',
          ...hidden,
        });
      }
      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle(`태그 ${rows.length}개`)
        .setDescription(
          rows
            .slice(0, 40)
            .map((r) => `\`${r.name}\`${r.uses ? ` (${r.uses}회)` : ''}`)
            .join(' · '),
        )
        .setFooter({ text: '/태그 보기 이름:<이름> 으로 꺼내 쓸 수 있습니다' });
      return interaction.reply({ embeds: [embed], ...hidden });
    }

    return interaction.reply({
      content: '만들기·고치기·지우기는 `/태그관리` 를 쓰세요.',
      ...hidden,
    });
  },
};
