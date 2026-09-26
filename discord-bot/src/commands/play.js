const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { QueryType } = require('discord-player');
const music = require('../features/music');
const { getPlayer } = music;
const library = require('../features/library');
const keeper = require('../features/voice-keeper');
const tts = require('../features/tts');
const ytdlp = require('../features/ytdlp');

function isUrl(query) {
  try {
    const { protocol } = new URL(query);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('재생')
    .setDescription('음악을 재생합니다. music 폴더의 음원 또는 사운드클라우드에서 찾습니다.')
    .addStringOption((o) =>
      o
        .setName('노래')
        .setDescription('제목 입력 (music 폴더 자동완성) 또는 사운드클라우드·음원 URL')
        .setRequired(true)
        .setAutocomplete(true),
    ),

  /** music 폴더의 파일을 자동완성으로 보여준다. */
  async autocomplete(interaction) {
    const typed = interaction.options.getFocused();
    const hits = library.search(typed, 25);
    await interaction.respond(
      hits.map((track) => ({
        name: `${track.folder ? `${track.folder}/` : ''}${track.title}`.slice(0, 100),
        value: track.id,
      })),
    );
  },

  async execute(interaction) {
    // 내가 음성 채널에 없어도, 봇이 대기 상주 중이면 그 채널에서 튼다
    const voiceChannel = interaction.member.voice?.channel ?? keeper.stayChannel(interaction.guild);
    if (!voiceChannel) {
      return interaction.reply({
        content: '먼저 음성 채널에 들어가주세요.',
        flags: MessageFlags.Ephemeral,
      });
    }

    if (require('../features/voice-call').active(interaction.guild.id)) {
      return interaction.reply({
        content: '지금 봇이 제어판에서 음성 통화 중입니다. 통화가 끝난 뒤 틀어주세요.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const me = interaction.guild.members.me;
    const perms = voiceChannel.permissionsFor(me);
    if (!perms.has(PermissionFlagsBits.Connect) || !perms.has(PermissionFlagsBits.Speak)) {
      return interaction.reply({
        content: `${voiceChannel} 에 들어가거나 말할 권한이 없습니다. 채널 권한을 확인해주세요.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    const query = interaction.options.getString('노래');

    // 검색·받기·연결에 시간이 걸리므로 먼저 응답을 미뤄둔다 (3초 제한 회피)
    await interaction.deferReply();

    // 링크는 yt-dlp 로 받아서 music 폴더에 넣고 로컬 파일로 재생한다.
    // 유튜브·니코니코동화·빌리빌리·밴드캠프 등 1700곳 넘게 다룬다.
    // 스트리밍보다 시작이 조금 느리지만, 한 번 받으면 끊기지 않고 다음부터는 곧바로 나온다.
    let downloaded = null;
    if (ytdlp.canTry(query)) {
      try {
        downloaded = await ytdlp.download(query, {
          onUpdate: () => {
            interaction
              .editReply('유튜브가 거부해서 받기 도구(yt-dlp)를 최신으로 갱신하는 중입니다. 30초쯤 걸립니다...')
              .catch(() => {});
          },
          onStart: (meta) => {
            interaction
              .editReply(
                `${meta.site} 에서 받는 중입니다 — **${meta.title}** (${ytdlp.formatSeconds(meta.seconds)})`,
              )
              .catch(() => {});
          },
        });
        library.scan(true); // 새로 받은 파일을 자동완성 목록에도 올린다
      } catch (err) {
        console.error(`[음악] 받기 실패 (${query}) — ${err.message}`);

        // 유튜브는 discord-player 에 추출기가 아예 없어서 넘겨봐야 언제나 0곡이다.
        // 그런데도 넘기면 "검색 결과가 없습니다" 라는 엉뚱한 말이 나가서
        // 진짜 원인(받기 실패)이 가려진다. 여기서 바로 알린다.
        if (ytdlp.isYoutube(query)) {
          return interaction.editReply(
            [
              `받지 못했습니다: ${err.message}`,
              '',
              ...(err.forbidden
                ? [
                    err.afterUpdate
                      ? '최신 yt-dlp 도 막혔으면 유튜브가 막 방식을 바꾼 것입니다. 보통 며칠 안에 yt-dlp 가 따라잡습니다.'
                      : '최근에 이미 yt-dlp 를 갱신했습니다. 유튜브가 막 방식을 바꾼 것일 수 있으니 조금 뒤 다시 해보세요.',
                    err.usedCookies
                      ? '쿠키를 쓰고 있는데도 막혔습니다. youtube_cookies.txt 를 새로 내보내 보세요.'
                      : '계속 이러면 부계정의 youtube_cookies.txt 를 봇데이터\\설정 에 넣어 보세요 (README "유튜브 쿠키").',
                  ]
                : err.botCheck
                  ? []
                  : ['세 번까지 다시 시도했는데도 안 됐습니다.', '잠시 뒤 다시 해보시거나, 다른 링크로 해보세요.']),
            ].join('\n'),
          );
        }
        // 그 밖의 주소는 discord-player 추출기가 아는 곳일 수 있으니 넘겨본다
        console.warn('[음악] 추출기로 넘겨봅니다');
        downloaded = null;
      }
    }

    // 1순위: 방금 받은 유튜브 음원
    // 2순위: music 폴더의 로컬 음원 (자동완성 id 또는 제목 일치)
    // 3순위: URL 이면 그대로, 아니면 사운드클라우드 검색
    const local = downloaded ? null : isUrl(query) ? null : library.resolve(query);
    const target = downloaded ? downloaded.path : local ? local.path : query;
    const searchEngine =
      downloaded || local ? QueryType.FILE : isUrl(query) ? QueryType.AUTO : QueryType.SOUNDCLOUD_SEARCH;

    try {
      // 대기 상주가 켜져 있으면 곡이 끝나거나 사람이 없어도 나가지 않는다
      const staying = Boolean(keeper.get(interaction.guild.id));

      // 읽어주기가 연결을 쓰고 있으면 비켜달라고 한다. 연결은 음악이 이어서 쓴다.
      tts.release(interaction.guild.id);

      const { track, searchResult } = await getPlayer().play(voiceChannel, target, {
        searchEngine,
        nodeOptions: {
          metadata: { channel: interaction.channel, requestedBy: interaction.user },
          leaveOnEmpty: !staying,
          leaveOnEmptyCooldown: 60_000,
          leaveOnEnd: !staying,
          leaveOnEndCooldown: 60_000,
          ...music.audioOptions(interaction.guild.id),
        },
        requestedBy: interaction.user,
      });

      if (searchResult?.playlist) {
        return interaction.editReply(
          `재생목록 **${searchResult.playlist.title}** 에서 ${searchResult.tracks.length}곡을 대기열에 넣었습니다.`,
        );
      }
      return interaction.editReply(`대기열에 넣었습니다: **${track.title}**`);
    } catch (err) {
      // 이 실패는 사용자에게만 보이고 로그에는 안 남았었다. 그래서 원인을 찾을 수 없었다.
      console.error(`[음악] 재생 실패 (${query}) — ${err.message}`);

      const message = String(err.message || err);
      if (/no results|not found/i.test(message)) {
        return interaction.editReply(
          isUrl(query)
            ? `이 주소에서는 음원을 찾지 못했습니다: \`${query}\`\n봇이 다룰 줄 모르는 곳이거나, 그 페이지에 소리가 없습니다.`
            : `검색 결과가 없습니다: \`${query}\``,
        );
      }
      return interaction.editReply(`재생에 실패했습니다: ${message.slice(0, 300)}`);
    }
  },
};
