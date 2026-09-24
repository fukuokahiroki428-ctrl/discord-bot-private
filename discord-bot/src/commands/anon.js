const {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
} = require('discord.js');
const anon = require('../features/anon');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('익명')
    .setDescription('이름을 감추고 글을 올립니다.')
    .addSubcommand((s) =>
      s
        .setName('올리기')
        .setDescription('이 채널에 익명으로 올립니다.')
        .addStringOption((o) =>
          o.setName('내용').setDescription('올릴 말').setRequired(true).setMaxLength(1800),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('켜기')
        .setDescription('이 채널에서 익명 글을 허용합니다. (서버 관리 권한)')
        .addChannelOption((o) =>
          o
            .setName('채널')
            .setDescription('비우면 지금 채널')
            .addChannelTypes(ChannelType.GuildText),
        )
        .addIntegerOption((o) =>
          o
            .setName('간격')
            .setDescription('한 사람이 몇 초마다 올릴 수 있는지 (기본 30초)')
            .setMinValue(5)
            .setMaxValue(3600),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('끄기')
        .setDescription('이 채널에서 익명 글을 막습니다. (서버 관리 권한)')
        .addChannelOption((o) =>
          o
            .setName('채널')
            .setDescription('비우면 지금 채널')
            .addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((s) => s.setName('확인').setDescription('어느 채널에서 되는지 봅니다.'))
    .addSubcommand((s) =>
      s
        .setName('추적')
        .setDescription('익명 글을 누가 썼는지 봅니다. (서버 관리 권한)')
        .addStringOption((o) =>
          o.setName('메시지id').setDescription('그 글의 메시지 ID'),
        )
        .addStringOption((o) => o.setName('별명').setDescription('그 별명으로 올린 글 전부')),
    )
    .addSubcommand((s) =>
      s
        .setName('차단')
        .setDescription('이 사람이 익명을 못 쓰게 합니다. (서버 관리 권한)')
        .addUserOption((o) => o.setName('대상').setDescription('막을 사람').setRequired(true))
        .addStringOption((o) => o.setName('사유').setDescription('왜 막는지').setMaxLength(200)),
    )
    .addSubcommand((s) =>
      s
        .setName('차단해제')
        .setDescription('다시 쓸 수 있게 합니다. (서버 관리 권한)')
        .addUserOption((o) => o.setName('대상').setDescription('풀어줄 사람').setRequired(true)),
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const hidden = { flags: MessageFlags.Ephemeral };
    const isAdmin = interaction.member.permissions.has(PermissionFlagsBits.ManageGuild);

    // ── 올리기 ──────────────────────────────────────────────
    if (sub === '올리기') {
      await interaction.deferReply(hidden);
      try {
        const { nickname } = await anon.post(
          interaction.channel,
          interaction.user,
          interaction.options.getString('내용'),
        );
        return interaction.editReply(
          [
            `올렸습니다. 이 채널에서 회원님은 **${nickname}** 으로 보입니다.`,
            '',
            '-# 서버 관리자는 필요하면 누가 썼는지 확인할 수 있습니다.',
          ].join('\n'),
        );
      } catch (err) {
        return interaction.editReply(err.message);
      }
    }

    // ── 확인 (누구나) ───────────────────────────────────────
    if (sub === '확인') {
      const rows = anon.channels(guildId);
      const mine = anon.nickname(guildId, interaction.user.id);
      const banned = anon.isBanned(guildId, interaction.user.id);

      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(rows.length ? 0x57f287 : 0x99aab5)
            .setTitle('익명 글')
            .addFields(
              {
                name: '쓸 수 있는 채널',
                value: rows.length
                  ? rows.map((r) => `<#${r.channel_id}> (${r.cooldown}초 간격)`).join('\n')
                  : '없음',
              },
              {
                name: '내 별명',
                value: banned ? `막혀 있습니다${banned.reason ? ` — ${banned.reason}` : ''}` : mine,
              },
            )
            .setFooter({
              text: '별명은 사람마다 정해져 있어 늘 같습니다. 관리자는 누가 썼는지 확인할 수 있습니다',
            }),
        ],
        ...hidden,
      });
    }

    // ── 여기서부터 관리자 ───────────────────────────────────
    if (!isAdmin) {
      return interaction.reply({ content: '**서버 관리** 권한이 필요합니다.', ...hidden });
    }

    if (sub === '켜기') {
      const channel = interaction.options.getChannel('채널') ?? interaction.channel;
      const cooldown = interaction.options.getInteger('간격') ?? 30;

      const me = interaction.guild.members.me;
      if (!channel.permissionsFor(me)?.has(PermissionFlagsBits.ManageWebhooks)) {
        return interaction.reply({
          content: `${channel} 에서 봇에게 **웹후크 관리** 권한이 없습니다. 익명 글은 웹후크로 올립니다.`,
          ...hidden,
        });
      }

      anon.enable(guildId, channel.id, cooldown);
      return interaction.reply({
        content: [
          `${channel} 에서 \`/익명 올리기\` 를 쓸 수 있습니다. (${cooldown}초 간격)`,
          '',
          '**사람들에게 알려주세요:**',
          '· 별명은 사람마다 정해져 있어 늘 같습니다',
          '· 익명 글은 아무도 멘션하지 못합니다',
          '· **서버 관리자는 누가 썼는지 확인할 수 있습니다** (`/익명 추적`)',
          '',
          '숨기지 않는 편이 낫습니다. 완전한 익명인 줄 알고 함부로 쓰는 것을 막아줍니다.',
        ].join('\n'),
        ...hidden,
      });
    }

    if (sub === '끄기') {
      const channel = interaction.options.getChannel('채널') ?? interaction.channel;
      const was = anon.disable(guildId, channel.id);
      return interaction.reply({
        content: was ? `${channel} 에서 익명 글을 막았습니다.` : '켜져 있지 않았습니다.',
        ...hidden,
      });
    }

    if (sub === '추적') {
      const messageId = interaction.options.getString('메시지id');
      const nick = interaction.options.getString('별명');
      const rows = anon.lookup(guildId, { messageId, nickname: nick });

      if (!rows.length) {
        return interaction.reply({
          content: messageId || nick ? '맞는 기록이 없습니다.' : '익명 글 기록이 없습니다.',
          ...hidden,
        });
      }

      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0xed4245)
            .setTitle(messageId || nick ? '대조 결과' : '최근 익명 글')
            .setDescription(
              rows
                .map(
                  (r) =>
                    `<t:${Math.floor(r.created_at / 1000)}:f> · <#${r.channel_id}>\n` +
                    `**${r.nickname}** = <@${r.user_id}>\n` +
                    `> ${r.content.replace(/\n/g, ' ').slice(0, 150)}`,
                )
                .join('\n\n')
                .slice(0, 3800),
            )
            .setFooter({ text: '이 결과는 회원님에게만 보입니다. 기록은 90일 뒤 사라집니다' }),
        ],
        ...hidden,
      });
    }

    if (sub === '차단') {
      const target = interaction.options.getUser('대상');
      anon.ban(guildId, target.id, interaction.options.getString('사유'));
      return interaction.reply({
        content: `${target} 님이 익명 글을 쓸 수 없게 했습니다.`,
        ...hidden,
      });
    }

    const target = interaction.options.getUser('대상');
    const was = anon.unban(guildId, target.id);
    return interaction.reply({
      content: was ? `${target} 님의 익명 차단을 풀었습니다.` : '막혀 있지 않았습니다.',
      ...hidden,
    });
  },
};
