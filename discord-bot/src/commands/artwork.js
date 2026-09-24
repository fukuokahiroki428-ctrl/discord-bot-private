const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
} = require('discord.js');
const gallery = require('../features/gallery');

const PREFIX = 'art';

/** 추천 단추 한 줄 */
function likeRow(threadId, count) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${PREFIX}:like:${threadId}`)
      .setLabel(count > 0 ? `추천 ${count}` : '추천')
      .setStyle(ButtonStyle.Secondary),
  );
}

function line(a, i) {
  const when = `<t:${Math.floor(a.created_at / 1000)}:R>`;
  return `**${i + 1}.** [${a.title}](https://discord.com/channels/${a.guild_id}/${a.thread_id}) — <@${a.author_id}> · 추천 ${a.likes} · ${when}`;
}

module.exports = {
  buttonPrefix: PREFIX,

  data: new SlashCommandBuilder()
    .setName('작품')
    .setDescription('작품을 스레드로 올리고 모아 봅니다.')
    .addSubcommand((s) =>
      s
        .setName('올리기')
        .setDescription('작품을 올립니다. 스레드가 하나 생깁니다.')
        .addStringOption((o) =>
          o.setName('제목').setDescription('작품 제목').setRequired(true).setMaxLength(90),
        )
        .addAttachmentOption((o) => o.setName('그림').setDescription('올릴 그림 파일'))
        .addStringOption((o) => o.setName('주소').setDescription('그림 주소 (파일 대신)'))
        .addStringOption((o) =>
          o.setName('설명').setDescription('하고 싶은 말').setMaxLength(1500),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('목록')
        .setDescription('올라온 작품을 봅니다.')
        .addStringOption((o) =>
          o
            .setName('정렬')
            .setDescription('기본: 최근순')
            .addChoices(
              { name: '최근 올라온 순', value: 'new' },
              { name: '추천 많은 순', value: 'top' },
            ),
        )
        .addUserOption((o) => o.setName('올린이').setDescription('그 사람 것만 보기')),
    )
    .addSubcommand((s) => s.setName('순위').setDescription('많이 추천받은 사람을 봅니다.'))
    .addSubcommand((s) =>
      s
        .setName('채널')
        .setDescription('작품을 올릴 곳을 정합니다. (서버 관리 권한)')
        .addChannelOption((o) =>
          o
            .setName('채널')
            .setDescription('포럼 채널을 권합니다. 비우면 끕니다')
            .addChannelTypes(ChannelType.GuildForum, ChannelType.GuildText),
        ),
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;
    const hidden = { flags: MessageFlags.Ephemeral };

    // ── 채널 정하기 ─────────────────────────────────────────
    if (sub === '채널') {
      if (!interaction.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({ content: '**서버 관리** 권한이 필요합니다.', ...hidden });
      }

      const channel = interaction.options.getChannel('채널');
      if (!channel) {
        gallery.setChannel(guildId, null);
        return interaction.reply({ content: '작품 올리기를 껐습니다.', ...hidden });
      }

      const missing = gallery.missingPerms(channel, interaction.guild.members.me);
      if (missing.length) {
        return interaction.reply({
          content: [
            `${channel} 에 작품을 올릴 수 없습니다.`,
            `봇에게 없는 권한: **${missing.join('**, **')}**`,
          ].join('\n'),
          ...hidden,
        });
      }

      gallery.setChannel(guildId, channel.id);
      return interaction.reply({
        content: [
          `작품을 ${channel} 에 올립니다.`,
          channel.type === ChannelType.GuildForum
            ? '포럼 채널이라 작품마다 글이 하나씩 생깁니다.'
            : '글 채널이라 작품마다 스레드가 하나씩 생깁니다. 포럼 채널을 쓰면 더 보기 좋습니다.',
          '',
          '이제 아무나 `/작품 올리기` 로 올릴 수 있습니다.',
        ].join('\n'),
        ...hidden,
      });
    }

    // ── 목록 ────────────────────────────────────────────────
    if (sub === '목록') {
      const sort = interaction.options.getString('정렬') ?? 'new';
      const author = interaction.options.getUser('올린이');
      const rows = gallery.list(guildId, { sort, authorId: author?.id ?? null, limit: 15 });

      if (!rows.length) {
        return interaction.reply({
          content: author ? `${author.username} 님이 올린 작품이 없습니다.` : '올라온 작품이 없습니다.',
          ...hidden,
        });
      }

      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x5865f2)
            .setTitle(
              `${author ? `${author.username} 의 작품` : '작품'} — ${sort === 'top' ? '추천 많은 순' : '최근 올라온 순'}`,
            )
            .setDescription(rows.map(line).join('\n'))
            .setFooter({ text: `전체 ${gallery.count(guildId)}개` }),
        ],
      });
    }

    // ── 순위 ────────────────────────────────────────────────
    if (sub === '순위') {
      const rows = gallery.topAuthors(guildId);
      if (!rows.length) {
        return interaction.reply({ content: '아직 올라온 작품이 없습니다.', ...hidden });
      }
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x5865f2)
            .setTitle('작품 순위')
            .setDescription(
              rows
                .map(
                  (r, i) =>
                    `**${i + 1}위** <@${r.author_id}> — 작품 ${r.works}개 · 추천 ${r.likes}`,
                )
                .join('\n'),
            ),
        ],
      });
    }

    // ── 올리기 ──────────────────────────────────────────────
    const config = gallery.getConfig(guildId);
    if (!config) {
      return interaction.reply({
        content: '작품을 올릴 곳이 정해지지 않았습니다. 관리자가 `/작품 채널` 로 정해야 합니다.',
        ...hidden,
      });
    }

    const channel = interaction.guild.channels.cache.get(config.channel_id);
    if (!channel) {
      return interaction.reply({
        content: '작품 채널이 사라졌습니다. 관리자가 `/작품 채널` 로 다시 정해야 합니다.',
        ...hidden,
      });
    }

    const title = interaction.options.getString('제목').trim();
    const note = interaction.options.getString('설명');
    const file = interaction.options.getAttachment('그림');
    const url = interaction.options.getString('주소');

    if (file && !file.contentType?.startsWith('image/')) {
      return interaction.reply({ content: '그림 파일이 아닙니다.', ...hidden });
    }
    if (url && !gallery.isImageUrl(url)) {
      return interaction.reply({
        content: 'png·jpg·gif·webp 로 끝나는 주소여야 합니다.',
        ...hidden,
      });
    }
    if (!file && !url && !note) {
      return interaction.reply({
        content: '그림이나 설명 중 하나는 있어야 합니다.',
        ...hidden,
      });
    }

    const missing = gallery.missingPerms(channel, interaction.guild.members.me);
    if (missing.length) {
      return interaction.reply({
        content: `봇에게 없는 권한이 있어 올릴 수 없습니다: **${missing.join('**, **')}**`,
        ...hidden,
      });
    }

    await interaction.deferReply(hidden);

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(title)
      .setAuthor({
        name: interaction.member.displayName,
        iconURL: interaction.user.displayAvatarURL({ size: 64 }),
      })
      .setTimestamp();

    if (note) embed.setDescription(note);
    // 파일로 올린 것은 첨부로 보내고 embed 는 그것을 가리킨다
    if (file) embed.setImage(`attachment://${file.name}`);
    else if (url) embed.setImage(url);

    const payload = {
      embeds: [embed],
      ...(file ? { files: [{ attachment: file.url, name: file.name }] } : {}),
    };

    try {
      let thread;
      if (channel.type === ChannelType.GuildForum) {
        thread = await channel.threads.create({
          name: title.slice(0, 100),
          message: payload,
          reason: `작품 올리기 (${interaction.user.tag})`,
        });
      } else {
        // 글 채널이면 먼저 메시지를 올리고 거기에 스레드를 단다
        const posted = await channel.send(payload);
        thread = await posted.startThread({
          name: title.slice(0, 100),
          reason: `작품 올리기 (${interaction.user.tag})`,
        });
      }

      gallery.add(
        thread.id,
        guildId,
        interaction.user.id,
        title,
        note,
        file?.url ?? url ?? null,
      );

      // 추천 단추는 스레드 안에 따로 붙인다 (첫 글은 작품만 보이게)
      const starter =
        channel.type === ChannelType.GuildForum
          ? await thread.fetchStarterMessage().catch(() => null)
          : null;
      if (starter) await starter.edit({ components: [likeRow(thread.id, 0)] }).catch(() => {});
      else await thread.send({ components: [likeRow(thread.id, 0)] }).catch(() => {});

      return interaction.editReply(`올렸습니다: ${thread}`);
    } catch (err) {
      console.error(`[작품] 올리기 실패 — ${err.message}`);
      return interaction.editReply(`올리지 못했습니다: ${err.message.slice(0, 200)}`);
    }
  },

  async handleButton(interaction) {
    const [, action, threadId] = interaction.customId.split(':');
    if (action !== 'like') return;

    if (!gallery.get(threadId)) {
      return interaction.reply({
        content: '이 작품은 기록에서 사라졌습니다.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const { liked, count } = gallery.toggleLike(threadId, interaction.user.id);
    await interaction.update({ components: [likeRow(threadId, count)] });
    await interaction.followUp({
      content: liked ? '추천했습니다.' : '추천을 취소했습니다.',
      flags: MessageFlags.Ephemeral,
    });
  },
};
