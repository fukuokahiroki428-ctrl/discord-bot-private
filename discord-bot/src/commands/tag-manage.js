const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { db } = require('../db');

// 원래 /태그 안에 있었다. 디스코드는 하위 명령마다 권한을 못 줘서,
// /태그 가 모두에게 보이는 이상 만들기·고치기·지우기까지 목록에 떴다.
const find = (guildId, name) =>
  db.prepare('SELECT * FROM tags WHERE guild_id = ? AND name = ?').get(guildId, name) ?? null;

module.exports = {
  data: new SlashCommandBuilder()
    .setName('태그관리')
    .setDescription('자주 쓰는 안내문을 만들고 고칩니다. (메시지 관리 권한)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addSubcommand((s) =>
      s
        .setName('추가')
        .setDescription('새 안내문을 저장합니다.')
        .addStringOption((o) =>
          o.setName('이름').setDescription('꺼낼 때 쓸 이름 (공백 없이)').setRequired(true).setMaxLength(50),
        )
        .addStringOption((o) =>
          o
            .setName('내용')
            .setDescription('줄바꿈은 \\n 으로 넣으세요')
            .setRequired(true)
            .setMaxLength(1900),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('수정')
        .setDescription('저장된 안내문을 고칩니다.')
        .addStringOption((o) =>
          o.setName('이름').setDescription('고칠 태그').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((o) =>
          o.setName('내용').setDescription('새 내용').setRequired(true).setMaxLength(1900),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('삭제')
        .setDescription('저장된 안내문을 지웁니다.')
        .addStringOption((o) =>
          o.setName('이름').setDescription('지울 태그').setRequired(true).setAutocomplete(true),
        ),
    ),

  async autocomplete(interaction) {
    const typed = interaction.options.getFocused().toLowerCase();
    const rows = db
      .prepare('SELECT name FROM tags WHERE guild_id = ? ORDER BY uses DESC LIMIT 100')
      .all(interaction.guild.id)
      .filter((r) => r.name.toLowerCase().includes(typed))
      .slice(0, 25);
    await interaction.respond(rows.map((r) => ({ name: r.name, value: r.name })));
  },

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const hidden = { flags: MessageFlags.Ephemeral };
    const name = interaction.options.getString('이름').trim().toLowerCase();

    if (sub === '추가') {
      if (/\s/.test(name)) {
        return interaction.reply({ content: '태그 이름에는 공백을 넣을 수 없습니다.', ...hidden });
      }
      if (find(guildId, name)) {
        return interaction.reply({
          content: `\`${name}\` 은 이미 있습니다. \`/태그관리 수정\` 을 쓰거나 다른 이름을 골라주세요.`,
          ...hidden,
        });
      }
      const content = interaction.options.getString('내용').replaceAll('\\n', '\n');
      db.prepare(
        'INSERT INTO tags (guild_id, name, content, author_id, created_at) VALUES (?, ?, ?, ?, ?)',
      ).run(guildId, name, content, interaction.user.id, Date.now());
      return interaction.reply({
        content: `\`${name}\` 태그를 만들었습니다. \`/태그 보기 이름:${name}\` 으로 꺼내 쓰세요.`,
        ...hidden,
      });
    }

    if (sub === '수정') {
      if (!find(guildId, name)) {
        return interaction.reply({ content: `\`${name}\` 태그가 없습니다.`, ...hidden });
      }
      const content = interaction.options.getString('내용').replaceAll('\\n', '\n');
      db.prepare('UPDATE tags SET content = ? WHERE guild_id = ? AND name = ?').run(
        content,
        guildId,
        name,
      );
      return interaction.reply({ content: `\`${name}\` 태그를 고쳤습니다.`, ...hidden });
    }

    const info = db.prepare('DELETE FROM tags WHERE guild_id = ? AND name = ?').run(guildId, name);
    return interaction.reply({
      content: info.changes ? `\`${name}\` 태그를 지웠습니다.` : `\`${name}\` 태그가 없습니다.`,
      ...hidden,
    });
  },
};
