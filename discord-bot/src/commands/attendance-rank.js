const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { db, todayKST } = require('../db');


module.exports = {
  data: new SlashCommandBuilder()
    .setName('출석랭킹')
    .setDescription('출석 순위를 봅니다.')
    .addStringOption((o) =>
      o
        .setName('기준')
        .setDescription('무엇으로 줄 세울지 (기본: 누적)')
        .addChoices(
          { name: '누적 출석일', value: 'total' },
          { name: '연속 출석일', value: 'streak' },
          { name: '최고 연속 기록', value: 'best_streak' },
        ),
    ),

  async execute(interaction) {
    const column = interaction.options.getString('기준') ?? 'total';
    const labels = { total: '누적 출석일', streak: '연속 출석일', best_streak: '최고 연속 기록' };

    const rows = db
      .prepare(
        `SELECT user_id, streak, best_streak, total FROM attendance
         WHERE guild_id = ? AND ${column} > 0
         ORDER BY ${column} DESC, total DESC LIMIT 10`,
      )
      .all(interaction.guild.id);

    if (rows.length === 0) {
      return interaction.reply('아직 출석 기록이 없습니다. `/출석`으로 시작해보세요!');
    }

    const lines = rows.map((row, i) => {
      const medal = `**${i + 1}위**`;
      return `${medal} <@${row.user_id}> — **${row[column]}일** (누적 ${row.total} · 연속 ${row.streak})`;
    });

    // 명령어를 쓴 사람의 순위도 같이 보여준다
    const me = db
      .prepare('SELECT streak, best_streak, total FROM attendance WHERE guild_id = ? AND user_id = ?')
      .get(interaction.guild.id, interaction.user.id);

    let footer = '아직 출석 기록이 없습니다';
    if (me) {
      const myRank = db
        .prepare(
          `SELECT COUNT(*) AS c FROM attendance WHERE guild_id = ? AND ${column} > ?`,
        )
        .get(interaction.guild.id, me[column]).c + 1;
      footer = `내 순위: ${myRank}위 (${me[column]}일)`;
    }

    const todayCount = db
      .prepare('SELECT COUNT(*) AS c FROM attendance WHERE guild_id = ? AND last_date = ?')
      .get(interaction.guild.id, todayKST()).c;

    const embed = new EmbedBuilder()
      .setColor(0xfee75c)
      .setTitle(`출석 랭킹 — ${labels[column]}`)
      .setDescription(lines.join('\n'))
      .setFooter({ text: `${footer} · 오늘 출석 ${todayCount}명` });

    return interaction.reply({ embeds: [embed] });
  },
};
