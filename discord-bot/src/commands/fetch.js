const fs = require('node:fs');
const path = require('node:path');
const {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  MessageFlags,
} = require('discord.js');
const ytdlp = require('../features/ytdlp');
const ws = require('../features/workspace');

// 서버 등급마다 한 번에 올릴 수 있는 크기가 다르다.
const UPLOAD_LIMIT = { 0: 10, 1: 10, 2: 50, 3: 100 };

function limitBytes(guild) {
  return (UPLOAD_LIMIT[guild?.premiumTier ?? 0] ?? 10) * 1024 * 1024;
}

/**
 * 화질을 안 고르면 서버가 올릴 수 있는 크기에 맞춰 잡아준다.
 * 올리지도 못할 4K 를 받아놓고 "너무 큽니다" 하는 것보다 낫다.
 */
function autoHeight(guild) {
  const mbLimit = limitBytes(guild) / 1024 / 1024;
  if (mbLimit >= 100) return 1080;
  if (mbLimit >= 50) return 720;
  return 480;
}

function mb(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('받기')
    .setDescription('링크에서 영상이나 음원을 받아옵니다. 유튜브·니코동 등 1700곳 넘게 됩니다.')
    // 이 PC 의 디스크를 쓰고 시간도 오래 걸리므로 아무나 돌리게 두지 않는다
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption((o) =>
      o.setName('주소').setDescription('받을 링크').setRequired(true).setMaxLength(500),
    )
    .addStringOption((o) =>
      o
        .setName('형식')
        .setDescription('기본: 영상')
        .addChoices(
          { name: '영상 (mp4)', value: 'video' },
          { name: '소리만 (opus)', value: 'audio' },
          { name: '원본 그대로', value: 'best' },
        ),
    )
    .addIntegerOption((o) =>
      o
        .setName('화질')
        .setDescription('비우면 이 서버가 올릴 수 있는 크기에 맞춰 알아서 고릅니다')
        .addChoices(
          { name: '480p (가장 가벼움)', value: 480 },
          { name: '720p', value: 720 },
          { name: '1080p', value: 1080 },
          { name: '제한 없음 (4K 까지, 올리기엔 큽니다)', value: 0 },
        ),
    ),

  async execute(interaction) {
    const url = interaction.options.getString('주소').trim();
    const mode = interaction.options.getString('형식') ?? 'video';
    const height = interaction.options.getInteger('화질') ?? autoHeight(interaction.guild);

    if (!ytdlp.canTry(url)) {
      return interaction.reply({
        content: 'http(s) 로 시작하는 주소여야 합니다.',
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply();

    const dir = ws.DIRS.downloads;
    let result;
    try {
      result = await ytdlp.fetchMedia(url, dir, {
        mode,
        height,
        onStart: (meta) => {
          interaction
            .editReply(
              `${meta.site} 에서 받는 중입니다 — **${meta.title}** (${ytdlp.formatSeconds(meta.seconds)})`,
            )
            .catch(() => {});
        },
      });
    } catch (err) {
      return interaction.editReply(`받지 못했습니다: ${err.message}`);
    }

    const limit = limitBytes(interaction.guild);
    const files = [];
    const tooBig = [];

    for (const file of result.files) {
      const size = fs.statSync(file).size;
      if (size <= limit) files.push(file);
      else tooBig.push({ file, size });
    }

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(result.title)
      .addFields(
        { name: '어디서', value: result.site, inline: true },
        { name: '길이', value: ytdlp.formatSeconds(result.seconds), inline: true },
        { name: '올린이', value: result.uploader, inline: true },
      );

    if (tooBig.length) {
      // 올리지 못한 것은 어디에 뒀는지 알려준다. 지우지 않는다.
      embed.addFields({
        name: '디스코드에 올리기엔 큽니다',
        value: tooBig
          .map((t) => `${path.basename(t.file)} — ${mb(t.size)} (한도 ${mb(limit)})`)
          .join('\n'),
      });
      embed.addFields({ name: '파일 위치', value: `\`${dir}\`` });
    }

    await interaction.editReply({ content: '', embeds: [embed], files });
  },
};
