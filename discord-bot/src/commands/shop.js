const { SlashCommandBuilder, MessageFlags, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { db } = require('../db');
const economy = require('../features/economy');

// 상점 (Mimu 처럼): 서버 코인으로 역할을 산다.
db.exec(`
  CREATE TABLE IF NOT EXISTS shop_items (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id  TEXT NOT NULL,
    role_id   TEXT NOT NULL,
    price     INTEGER NOT NULL,
    note      TEXT,
    sold      INTEGER NOT NULL DEFAULT 0
  );
`);

const items = (guildId) => db.prepare('SELECT * FROM shop_items WHERE guild_id = ? ORDER BY price').all(guildId);

module.exports = {
  data: new SlashCommandBuilder()
    .setName('상점')
    .setDescription('서버 코인으로 역할을 삽니다.')
    .addSubcommand((s) => s.setName('목록').setDescription('파는 것을 봅니다.'))
    .addSubcommand((s) =>
      s.setName('사기').setDescription('역할을 삽니다.').addIntegerOption((o) => o.setName('번호').setDescription('목록의 번호').setRequired(true).setMinValue(1)),
    )
    .addSubcommand((s) =>
      s
        .setName('등록')
        .setDescription('역할을 상점에 올립니다. (역할 관리)')
        .addRoleOption((o) => o.setName('역할').setDescription('팔 역할').setRequired(true))
        .addIntegerOption((o) => o.setName('가격').setDescription('코인').setRequired(true).setMinValue(1))
        .addStringOption((o) => o.setName('설명').setDescription('한 줄 설명').setMaxLength(100)),
    )
    .addSubcommand((s) =>
      s.setName('내리기').setDescription('상점에서 뺍니다. (역할 관리)').addIntegerOption((o) => o.setName('번호').setDescription('목록의 번호').setRequired(true).setMinValue(1)),
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guild = interaction.guild;
    const unit = economy.getConfig(guild.id).unit;
    const list = items(guild.id);
    const manager = interaction.memberPermissions?.has(PermissionFlagsBits.ManageRoles);

    if (sub === '목록') {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0xf0b232)
            .setTitle(`🛒 ${guild.name} 상점`)
            .setDescription(
              list.length
                ? list.map((it, i) => `**${i + 1}.** <@&${it.role_id}> — **${economy.money(it.price, unit)}**${it.note ? `\n　${it.note}` : ''}`).join('\n')
                : '아직 파는 것이 없습니다. 관리자가 `/상점 등록` 으로 올릴 수 있습니다.',
            )
            .setFooter({ text: `내 지갑: ${economy.money(economy.balance(guild.id, interaction.user.id), unit)} · /상점 사기 번호` }),
        ],
      });
    }

    if (sub === '사기') {
      const it = list[interaction.options.getInteger('번호') - 1];
      if (!it) return interaction.reply({ content: '그 번호는 없습니다. `/상점 목록` 을 보세요.', flags: MessageFlags.Ephemeral });
      const role = guild.roles.cache.get(it.role_id);
      if (!role) return interaction.reply({ content: '그 역할이 사라졌습니다. 관리자에게 알려 주세요.', flags: MessageFlags.Ephemeral });
      if (interaction.member.roles.cache.has(role.id)) return interaction.reply({ content: `이미 ${role} 을(를) 가지고 있습니다.`, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
      const me = guild.members.me;
      if (role.managed || me.roles.highest.comparePositionTo(role) <= 0 || !me.permissions.has(PermissionFlagsBits.ManageRoles)) {
        return interaction.reply({ content: '봇이 이 역할을 줄 수 없습니다 (봇 역할이 더 아래에 있음). 관리자에게 알려 주세요.', flags: MessageFlags.Ephemeral });
      }
      if (economy.balance(guild.id, interaction.user.id) < it.price) {
        return interaction.reply({ content: `코인이 모자랍니다. (${economy.money(it.price, unit)} 필요)`, flags: MessageFlags.Ephemeral });
      }
      economy.add(guild.id, interaction.user.id, -it.price);
      try {
        await interaction.member.roles.add(role, `상점에서 구매 (${it.price})`);
      } catch (err) {
        economy.add(guild.id, interaction.user.id, it.price);
        return interaction.reply({ content: `역할을 주지 못해 돈을 돌려드렸습니다: ${err.message}`, flags: MessageFlags.Ephemeral });
      }
      db.prepare('UPDATE shop_items SET sold = sold + 1 WHERE id = ?').run(it.id);
      return interaction.reply({ content: `🛍️ ${interaction.user} 님이 ${role} 을(를) 샀습니다! (-${economy.money(it.price, unit)})`, allowedMentions: { parse: [] } });
    }

    if (!manager) return interaction.reply({ content: '역할 관리 권한이 있어야 합니다.', flags: MessageFlags.Ephemeral });

    if (sub === '등록') {
      const role = interaction.options.getRole('역할');
      if (role.managed || role.id === guild.id) return interaction.reply({ content: '이 역할은 팔 수 없습니다.', flags: MessageFlags.Ephemeral });
      if (role.permissions.has(PermissionFlagsBits.Administrator) || role.permissions.has(PermissionFlagsBits.ManageGuild) || role.permissions.has(PermissionFlagsBits.BanMembers)) {
        return interaction.reply({ content: '관리 권한이 있는 역할은 팔 수 없습니다 (보안).', flags: MessageFlags.Ephemeral });
      }
      if (list.length >= 25) return interaction.reply({ content: '상품은 25개까지입니다.', flags: MessageFlags.Ephemeral });
      db.prepare('INSERT INTO shop_items (guild_id, role_id, price, note) VALUES (?, ?, ?, ?)').run(
        guild.id, role.id, interaction.options.getInteger('가격'), interaction.options.getString('설명'),
      );
      return interaction.reply({ content: `${role} 을(를) ${economy.money(interaction.options.getInteger('가격'), unit)} 에 올렸습니다.`, allowedMentions: { parse: [] } });
    }

    const it = list[interaction.options.getInteger('번호') - 1];
    if (!it) return interaction.reply({ content: '그 번호는 없습니다.', flags: MessageFlags.Ephemeral });
    db.prepare('DELETE FROM shop_items WHERE id = ?').run(it.id);
    return interaction.reply({ content: `<@&${it.role_id}> 을(를) 상점에서 내렸습니다.`, flags: MessageFlags.Ephemeral });
  },
};
