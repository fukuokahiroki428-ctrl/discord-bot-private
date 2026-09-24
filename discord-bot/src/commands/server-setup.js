const {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
} = require('discord.js');
const bd = require('../features/birthday');
const schedule = require('../features/schedule');
const invites = require('../features/invites');
const inactive = require('../features/inactive');

// 관리자만 쓰는 서버 단위 설정을 한곳에 모았다.
// 디스코드는 하위 명령마다 권한을 따로 줄 수 없어서, 이렇게 묶어두면
// 일반 멤버 목록에는 아예 안 뜨고 명령어 개수도 안 늘어난다.
const DAY_CHOICES = [
  { name: '매일', value: 127 },
  { name: '평일 (월~금)', value: 62 },
  { name: '주말 (토·일)', value: 65 },
  { name: '월요일', value: 2 },
  { name: '화요일', value: 4 },
  { name: '수요일', value: 8 },
  { name: '목요일', value: 16 },
  { name: '금요일', value: 32 },
  { name: '토요일', value: 64 },
  { name: '일요일', value: 1 },
];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('서버설정')
    .setDescription('서버 단위 설정을 모아둔 곳입니다. (서버 관리 권한)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)

    // ── 생일 ──────────────────────────────────────────────
    .addSubcommandGroup((g) =>
      g
        .setName('생일')
        .setDescription('생일 축하 설정')
        .addSubcommand((s) =>
          s
            .setName('채널')
            .setDescription('축하 메시지를 보낼 채널을 정합니다.')
            .addChannelOption((o) =>
              o
                .setName('채널')
                .setDescription('비우면 생일 축하를 끕니다')
                .addChannelTypes(ChannelType.GuildText),
            )
            .addRoleOption((o) =>
              o.setName('역할').setDescription('생일 당일에만 붙여줄 역할 (없어도 됩니다)'),
            ),
        )
        .addSubcommand((s) => s.setName('확인').setDescription('생일 설정을 봅니다.')),
    )

    // ── 예약 ──────────────────────────────────────────────
    .addSubcommandGroup((g) =>
      g
        .setName('예약')
        .setDescription('정해둔 시각에 알아서 하는 것들')
        .addSubcommand((s) =>
          s
            .setName('추가')
            .setDescription('예약을 하나 만듭니다.')
            .addStringOption((o) =>
              o
                .setName('할일')
                .setDescription('무엇을 할지')
                .setRequired(true)
                .addChoices(
                  { name: '공지 올리기', value: 'announce' },
                  { name: '채널 잠그기', value: 'lock' },
                  { name: '채널 열기', value: 'unlock' },
                ),
            )
            .addChannelOption((o) =>
              o
                .setName('채널')
                .setDescription('어느 채널에')
                .setRequired(true)
                .addChannelTypes(ChannelType.GuildText),
            )
            .addIntegerOption((o) =>
              o
                .setName('요일')
                .setDescription('언제')
                .setRequired(true)
                .addChoices(...DAY_CHOICES),
            )
            .addIntegerOption((o) =>
              o
                .setName('시')
                .setDescription('0 ~ 23 (한국 시간)')
                .setRequired(true)
                .setMinValue(0)
                .setMaxValue(23),
            )
            .addIntegerOption((o) =>
              o.setName('분').setDescription('0 ~ 59 (기본 0)').setMinValue(0).setMaxValue(59),
            )
            .addStringOption((o) =>
              o
                .setName('내용')
                .setDescription('공지 내용. 잠금·열기에도 붙이면 같이 알립니다')
                .setMaxLength(1500),
            ),
        )
        .addSubcommand((s) => s.setName('목록').setDescription('예약을 봅니다.'))
        .addSubcommand((s) =>
          s
            .setName('삭제')
            .setDescription('예약을 지웁니다.')
            .addStringOption((o) =>
              o.setName('번호').setDescription('목록에 나온 번호').setRequired(true),
            ),
        )
        .addSubcommand((s) =>
          s
            .setName('켜기끄기')
            .setDescription('예약을 잠시 멈추거나 다시 켭니다.')
            .addStringOption((o) =>
              o.setName('번호').setDescription('목록에 나온 번호').setRequired(true),
            ),
        ),
    )

    // ── 초대 ──────────────────────────────────────────────
    .addSubcommandGroup((g) =>
      g
        .setName('초대')
        .setDescription('누가 누구를 데려왔는지')
        .addSubcommand((s) => s.setName('순위').setDescription('많이 데려온 사람을 봅니다.'))
        .addSubcommand((s) =>
          s
            .setName('확인')
            .setDescription('이 사람을 누가 데려왔는지 봅니다.')
            .addUserOption((o) => o.setName('대상').setDescription('알아볼 사람').setRequired(true)),
        ),
    )

    // ── 정리 ──────────────────────────────────────────────
    .addSubcommandGroup((g) =>
      g
        .setName('정리')
        .setDescription('오래 조용한 사람 찾기')
        .addSubcommand((s) =>
          s
            .setName('조용한사람')
            .setDescription('일정 기간 아무 말 없는 사람을 찾습니다. (내보내지는 않습니다)')
            .addIntegerOption((o) =>
              o
                .setName('기간')
                .setDescription('며칠 동안 조용하면 찾을지 (기본 30일)')
                .setMinValue(7)
                .setMaxValue(365),
            )
            .addRoleOption((o) =>
              o.setName('제외역할').setDescription('이 역할을 가진 사람은 빼고 찾습니다'),
            ),
        ),
    ),

  async execute(interaction) {
    const group = interaction.options.getSubcommandGroup();
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const hidden = { flags: MessageFlags.Ephemeral };

    // ── 생일 ──────────────────────────────────────────────
    if (group === '생일') {
      if (sub === '채널') {
        const channel = interaction.options.getChannel('채널');
        const role = interaction.options.getRole('역할');

        if (!channel) {
          bd.setChannel(guildId, null, null);
          return interaction.reply({ content: '생일 축하를 껐습니다.', ...hidden });
        }

        const me = interaction.guild.members.me;
        if (!channel.permissionsFor(me).has(PermissionFlagsBits.SendMessages)) {
          return interaction.reply({ content: `${channel} 에 글을 쓸 수 없습니다.`, ...hidden });
        }
        if (role && me.roles.highest.comparePositionTo(role) <= 0) {
          return interaction.reply({
            content: `${role} 이 봇 역할보다 위에 있어 붙여줄 수 없습니다. 봇 역할을 더 위로 올려주세요.`,
            ...hidden,
          });
        }

        bd.setChannel(guildId, channel.id, role?.id ?? null);
        return interaction.reply({
          content: [
            `생일이면 ${channel} 에서 축하합니다.`,
            role ? `그날 하루만 ${role} 을 붙여줍니다.` : null,
            '한 시간에 한 번 확인하므로, 봇이 잠깐 꺼져 있어도 그날 안에 알립니다.',
          ]
            .filter(Boolean)
            .join('\n'),
          ...hidden,
        });
      }

      const cfg = bd.getConfig(guildId);
      return interaction.reply({
        content: [
          cfg.channel_id ? `축하 채널: <#${cfg.channel_id}>` : '축하 채널: 꺼짐',
          cfg.role_id ? `생일 역할: <@&${cfg.role_id}>` : '생일 역할: 없음',
          `등록된 생일: ${bd.upcoming(guildId, 999).length}명`,
        ].join('\n'),
        ...hidden,
      });
    }

    // ── 예약 ──────────────────────────────────────────────
    if (group === '예약') {
      if (sub === '추가') {
        const kind = interaction.options.getString('할일');
        const channel = interaction.options.getChannel('채널');
        const days = interaction.options.getInteger('요일');
        const hour = interaction.options.getInteger('시');
        const minute = interaction.options.getInteger('분') ?? 0;
        const content = interaction.options.getString('내용');

        if (kind === 'announce' && !content) {
          return interaction.reply({ content: '공지는 내용이 있어야 합니다.', ...hidden });
        }

        const me = interaction.guild.members.me;
        const perms = channel.permissionsFor(me);
        const need =
          kind === 'announce'
            ? [[PermissionFlagsBits.SendMessages, '메시지 보내기']]
            : [[PermissionFlagsBits.ManageChannels, '채널 관리']];
        const missing = need.filter(([b]) => !perms?.has(b)).map(([, n]) => n);
        if (missing.length) {
          return interaction.reply({
            content: `${channel} 에서 할 수 없습니다. 봇에게 없는 권한: **${missing.join('**, **')}**`,
            ...hidden,
          });
        }

        const id = schedule.add({
          guildId,
          kind,
          channelId: channel.id,
          content,
          days,
          hour,
          minute,
          userId: interaction.user.id,
        });
        const task = schedule.list(guildId).find((t) => t.id === id);

        return interaction.reply({
          content: [
            `예약했습니다 — ${schedule.describe(task)}`,
            '',
            '시각은 한국 시간 기준입니다. 봇이 켜져 있어야 동작합니다.',
          ].join('\n'),
          ...hidden,
        });
      }

      const rows = schedule.list(guildId);

      if (sub === '목록') {
        if (!rows.length) {
          return interaction.reply({ content: '예약이 없습니다.', ...hidden });
        }
        return interaction.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(0x5865f2)
              .setTitle(`예약 ${rows.length}개`)
              .setDescription(
                rows
                  .map((t, i) => {
                    const body = t.content
                      ? `\n　${t.content.replace(/\n/g, ' ').slice(0, 60)}`
                      : '';
                    return `**${i + 1}.** ${schedule.describe(t)}${body}`;
                  })
                  .join('\n'),
              )
              .setFooter({ text: '지우거나 끄려면 앞의 번호를 쓰세요' }),
          ],
          ...hidden,
        });
      }

      const n = Number(interaction.options.getString('번호'));
      const task = rows[n - 1];
      if (!task) {
        return interaction.reply({
          content: `${n}번 예약이 없습니다. \`/서버설정 예약 목록\` 으로 확인해주세요.`,
          ...hidden,
        });
      }

      if (sub === '삭제') {
        schedule.remove(guildId, task.id);
        return interaction.reply({ content: `지웠습니다 — ${schedule.describe(task)}`, ...hidden });
      }

      const nowOn = schedule.toggle(guildId, task.id);
      return interaction.reply({
        content: `${nowOn ? '다시 켰습니다' : '멈췄습니다'} — ${schedule.describe(task)}`,
        ...hidden,
      });
    }

    // ── 초대 ──────────────────────────────────────────────
    if (group === '초대') {
      if (!interaction.guild.members.me.permissions.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({
          content: '봇에게 **서버 관리** 권한이 없어 초대를 볼 수 없습니다.',
          ...hidden,
        });
      }

      if (sub === '순위') {
        const rows = invites.top(guildId);
        if (!rows.length) {
          return interaction.reply({
            content: [
              '아직 기록이 없습니다.',
              '봇이 켜진 뒤에 들어온 사람부터 셉니다. 그 전에 들어온 사람은 알 수 없습니다.',
            ].join('\n'),
            ...hidden,
          });
        }
        return interaction.reply({
          embeds: [
            new EmbedBuilder()
              .setColor(0x5865f2)
              .setTitle('많이 데려온 사람')
              .setDescription(
                rows.map((r, i) => `**${i + 1}위** <@${r.inviter_id}> — ${r.n}명`).join('\n'),
              )
              .setFooter({ text: `전체 ${invites.count(guildId)}명 기록됨` }),
          ],
          ...hidden,
        });
      }

      const target = interaction.options.getUser('대상');
      const row = invites.inviterOf(guildId, target.id);
      const brought = invites.broughtBy(guildId, target.id);

      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x5865f2)
            .setTitle(target.username)
            .addFields(
              {
                name: '누가 데려왔나',
                value: row?.inviter_id
                  ? `<@${row.inviter_id}> (초대 코드 \`${row.code}\`)`
                  : '알 수 없음 (봇이 켜지기 전에 들어왔거나, 초대 없이 들어옴)',
              },
              {
                name: '이 사람이 데려온 사람',
                value: brought.length
                  ? brought.map((b) => `<@${b.user_id}>`).join(' ').slice(0, 1000)
                  : '없음',
              },
            ),
        ],
        ...hidden,
      });
    }

    // ── 정리 ──────────────────────────────────────────────
    const days = interaction.options.getInteger('기간') ?? 30;
    const skip = interaction.options.getRole('제외역할');

    await interaction.deferReply(hidden);
    // 캐시에 없는 멤버는 못 보므로 먼저 다 받아온다
    await interaction.guild.members.fetch().catch(() => {});

    const { total, rows } = inactive.find(interaction.guild, {
      days,
      ignoreRoles: skip ? [skip.id] : [],
    });

    if (!total) {
      return interaction.editReply(`최근 ${days}일 동안 조용한 사람이 없습니다.`);
    }

    return interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xfee75c)
          .setTitle(`${days}일 동안 조용한 사람 — ${total}명`)
          .setDescription(
            rows
              .slice(0, 30)
              .map((r) => `<@${r.member.id}> — 들어온 지 ${r.joinedDays ?? '?'}일`)
              .join('\n'),
          )
          .setFooter({
            text:
              (total > 30 ? `30명까지만 표시 · ` : '') +
              '찾기만 합니다. 내보내려면 /추방 을 직접 쓰세요',
          }),
      ],
    });
  },
};
