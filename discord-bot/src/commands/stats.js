const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const stats = require('../features/stats');

/** 숫자 목록을 글자 막대로. 디스코드에는 그림을 그릴 수단이 없다. */
function bars(rows, label, width = 12) {
  const max = Math.max(...rows.map((r) => r.count), 1);
  return rows
    .map((r) => {
      const filled = Math.round((r.count / max) * width);
      const bar = '█'.repeat(filled) + '·'.repeat(width - filled);
      return `\`${label(r).padStart(5)} ${bar}\` ${r.count.toLocaleString('ko-KR')}`;
    })
    .join('\n');
}

const DAYS = [
  { name: '최근 7일', value: 7 },
  { name: '최근 14일', value: 14 },
  { name: '최근 30일', value: 30 },
];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('통계')
    .setDescription('서버가 얼마나 활발한지 봅니다.')
    .addSubcommand((s) =>
      s
        .setName('요약')
        .setDescription('한눈에 보는 요약')
        .addIntegerOption((o) => o.setName('기간').setDescription('기본 7일').addChoices(...DAYS)),
    )
    .addSubcommand((s) =>
      s
        .setName('추이')
        .setDescription('날짜별 메시지 수와 멤버 증감')
        .addIntegerOption((o) => o.setName('기간').setDescription('기본 14일').addChoices(...DAYS)),
    )
    .addSubcommand((s) =>
      s
        .setName('시간대')
        .setDescription('하루 중 언제 붐비는지')
        .addIntegerOption((o) => o.setName('기간').setDescription('기본 7일').addChoices(...DAYS)),
    )
    .addSubcommand((s) =>
      s
        .setName('순위')
        .setDescription('채널·사람·음성 순위')
        .addStringOption((o) =>
          o
            .setName('종류')
            .setDescription('무엇을 볼지')
            .addChoices(
              { name: '채널', value: 'channel' },
              { name: '사람', value: 'user' },
              { name: '음성 채널 체류', value: 'voice' },
            ),
        )
        .addIntegerOption((o) => o.setName('기간').setDescription('기본 7일').addChoices(...DAYS)),
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const days = interaction.options.getInteger('기간') ?? (sub === '추이' ? 14 : 7);

    if (sub === '요약') {
      const s = stats.summary(guildId, days);

      if (s.messages === 0) {
        return interaction.reply({
          content: [
            '아직 쌓인 기록이 없습니다.',
            s.firstDay
              ? `${s.firstDay} 부터 세고 있는데, 최근 ${days}일 동안 오간 말이 없습니다.`
              : '봇이 통계를 세기 시작한 뒤로 오간 말이 아직 없습니다. 조금 지나서 다시 보세요.',
          ].join('\n'),
          flags: MessageFlags.Ephemeral,
        });
      }

      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle(`${interaction.guild.name} — 최근 ${days}일`)
        .addFields(
          { name: '메시지', value: `${s.messages.toLocaleString('ko-KR')}개`, inline: true },
          { name: '하루 평균', value: `${s.perDay.toLocaleString('ko-KR')}개`, inline: true },
          { name: '말한 사람', value: `${s.people}명`, inline: true },
          { name: '들어옴', value: `${s.joins}명`, inline: true },
          { name: '나감', value: `${s.leaves}명`, inline: true },
          {
            name: '증감',
            value: `${s.joins - s.leaves >= 0 ? '+' : ''}${s.joins - s.leaves}명`,
            inline: true,
          },
        );

      if (s.busiestHour !== null) {
        embed.addFields({ name: '가장 붐비는 때', value: `${s.busiestHour}시 무렵` });
      }
      embed.setFooter({ text: `${s.firstDay} 부터 기록 중` });
      return interaction.reply({ embeds: [embed] });
    }

    if (sub === '추이') {
      const rows = stats.daily(guildId, days);
      const m = stats.members(guildId, days);

      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle(`날짜별 흐름 — 최근 ${days}일`)
        .setDescription(
          bars(
            rows,
            (r) => r.day.slice(5), // 05-21
          ) || '기록이 없습니다.',
        );

      const joins = m.reduce((a, r) => a + r.joins, 0);
      const leaves = m.reduce((a, r) => a + r.leaves, 0);
      if (joins || leaves) {
        embed.addFields({
          name: '멤버 증감',
          value: m
            .filter((r) => r.joins || r.leaves)
            .map((r) => `${r.day.slice(5)}  +${r.joins} / -${r.leaves}`)
            .join('\n')
            .slice(0, 1000),
        });
      }
      return interaction.reply({ embeds: [embed] });
    }

    if (sub === '시간대') {
      const rows = stats.byHour(guildId, days);
      const total = rows.reduce((a, r) => a + r.count, 0);

      if (total === 0) {
        return interaction.reply({
          content: '아직 쌓인 기록이 없습니다.',
          flags: MessageFlags.Ephemeral,
        });
      }

      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x5865f2)
            .setTitle(`시간대별 — 최근 ${days}일`)
            .setDescription(bars(rows, (r) => `${r.hour}시`))
            .setFooter({ text: '한국 시간 기준' }),
        ],
      });
    }

    // 순위
    const kind = interaction.options.getString('종류') ?? 'channel';

    if (kind === 'voice') {
      const rows = stats.topVoice(guildId, days);
      if (!rows.length) {
        return interaction.reply({
          content: '음성 채널 기록이 아직 없습니다.',
          flags: MessageFlags.Ephemeral,
        });
      }
      const hhmm = (sec) => {
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        return h ? `${h}시간 ${m}분` : `${m}분`;
      };
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x5865f2)
            .setTitle(`음성 채널 체류 — 최근 ${days}일`)
            .setDescription(
              rows.map((r, i) => `**${i + 1}위** <@${r.user_id}> — ${hhmm(r.s)}`).join('\n'),
            ),
        ],
      });
    }

    const rows =
      kind === 'user' ? stats.topUsers(guildId, days) : stats.topChannels(guildId, days);

    if (!rows.length) {
      return interaction.reply({
        content: '아직 쌓인 기록이 없습니다.',
        flags: MessageFlags.Ephemeral,
      });
    }

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x5865f2)
          .setTitle(`${kind === 'user' ? '사람' : '채널'} 순위 — 최근 ${days}일`)
          .setDescription(
            rows
              .map((r, i) => {
                const who = kind === 'user' ? `<@${r.user_id}>` : `<#${r.channel_id}>`;
                return `**${i + 1}위** ${who} — ${r.n.toLocaleString('ko-KR')}개`;
              })
              .join('\n'),
          ),
      ],
    });
  },
};
