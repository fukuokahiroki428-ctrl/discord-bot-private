// /음악 — 시루봇(SiruBOT, MIT)의 음악 명령어들(skip · stop · pause · queue · repeat · volume · seek ·
// nowplaying · previous · remove · move · shuffle · history · related · filter)을 옮겨 왔다.
//   https://github.com/mochilabs/SiruBOT  (저작권 표시: assets/siru/LICENSE)
// 디스코드 명령어 수 한도(100개) 때문에 하나하나 따로 두지 않고 /음악 아래에 모았다.
const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const { QueueRepeatMode } = require('discord-player');
const music = require('../features/music');
const library = require('../features/library');
const keeper = require('../features/voice-keeper');
const views = require('../features/music-views');
const ui = require('../features/music-ui');
const store = require('../features/music-store');
const musicPlay = require('../features/music-play');

const REPEAT_MODE = { off: QueueRepeatMode.OFF, track: QueueRepeatMode.TRACK, queue: QueueRepeatMode.QUEUE };

/** "1:23" · "01:02:03" · "83" → 밀리초 */
function parseTime(text) {
  const parts = String(text).trim().split(':').map(Number);
  if (!parts.length || parts.some((n) => Number.isNaN(n) || n < 0)) return null;
  return parts.reduce((a, n) => a * 60 + n, 0) * 1000;
}

const NEEDS = {
  // 시루봇 preconditions 와 같게: voice(같은 음성 채널), playing(재생 중), dj(DJ 역할 또는 혼자)
  건너뛰기: ['voice', 'playing'],
  정지: ['playing', 'dj'],
  일시정지: ['playing', 'dj'],
  다시재생: ['playing', 'dj'],
  대기열: ['playing'],
  반복: ['playing', 'dj'],
  볼륨: ['voice', 'playing', 'dj'],
  탐색: ['voice', 'playing', 'dj'],
  현재곡: ['playing'],
  이전곡: ['voice', 'dj'],
  삭제: ['voice', 'playing', 'dj'],
  이동: ['voice', 'playing', 'dj'],
  섞기: ['voice', 'playing', 'dj'],
  추천곡: ['playing', 'dj'],
  필터: ['voice', 'playing', 'dj'],
  컨트롤러: ['playing'],
  기록: [],
  보관함: [],
};

module.exports = {
  data: new SlashCommandBuilder()
    .setName('음악')
    .setDescription('재생 중인 음악을 조작해요.')
    .addSubcommand((s) =>
      s
        .setName('건너뛰기')
        .setDescription('노래를 건너뛰어요. 다른 사람이 신청한 곡은 투표로 건너뛰어요.')
        .addIntegerOption((o) => o.setName('번호').setDescription('이 번호의 곡으로 바로 건너뛰어요 (DJ)').setMinValue(1).setAutocomplete(true))
        .addBooleanOption((o) => o.setName('강제').setDescription('투표 없이 바로 건너뛰어요 (DJ)')),
    )
    .addSubcommand((s) => s.setName('정지').setDescription('대기열을 비우고 재생을 멈춰요.'))
    .addSubcommand((s) => s.setName('일시정지').setDescription('재생을 일시정지해요.'))
    .addSubcommand((s) => s.setName('다시재생').setDescription('일시정지한 재생을 다시 시작해요.'))
    .addSubcommand((s) =>
      s
        .setName('대기열')
        .setDescription('대기열 목록을 보여줘요.')
        .addIntegerOption((o) => o.setName('페이지').setDescription('볼 페이지').setMinValue(1)),
    )
    .addSubcommand((s) =>
      s
        .setName('반복')
        .setDescription('반복 모드를 설정해요. 비우면 지금 모드를 보여줘요.')
        .addStringOption((o) =>
          o
            .setName('모드')
            .setDescription('반복 모드')
            .addChoices({ name: '끄기', value: 'off' }, { name: '한 곡', value: 'track' }, { name: '전체 곡', value: 'queue' }),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('볼륨')
        .setDescription('볼륨을 설정해요. 비우면 지금 볼륨을 보여줘요. (100 = 원본 음질)')
        .addIntegerOption((o) => o.setName('크기').setDescription('0 ~ 150').setMinValue(0).setMaxValue(150)),
    )
    .addSubcommand((s) =>
      s
        .setName('탐색')
        .setDescription('현재 곡의 특정 시간으로 이동해요.')
        .addStringOption((o) => o.setName('시간').setDescription('예: 1:23, 83 (초)').setRequired(true).setMaxLength(10)),
    )
    .addSubcommand((s) => s.setName('현재곡').setDescription('지금 재생 중인 곡을 보여줘요.'))
    .addSubcommand((s) => s.setName('이전곡').setDescription('이전에 재생한 곡을 다시 재생해요.'))
    .addSubcommand((s) =>
      s
        .setName('삭제')
        .setDescription('대기열에서 특정 곡을 삭제해요.')
        .addIntegerOption((o) => o.setName('위치').setDescription('삭제할 곡의 대기열 번호').setRequired(true).setMinValue(1).setAutocomplete(true)),
    )
    .addSubcommand((s) =>
      s
        .setName('이동')
        .setDescription('대기열에서 곡의 위치를 변경해요.')
        .addIntegerOption((o) => o.setName('현재위치').setDescription('이동할 곡의 현재 번호').setRequired(true).setMinValue(1).setAutocomplete(true))
        .addIntegerOption((o) => o.setName('목표위치').setDescription('곡을 이동할 목표 번호').setRequired(true).setMinValue(1)),
    )
    .addSubcommand((s) => s.setName('섞기').setDescription('대기열을 셔플해요.'))
    .addSubcommand((s) => s.setName('기록').setDescription('이 서버에서 최근 재생된 음악 기록을 보여줘요.'))
    .addSubcommand((s) =>
      s
        .setName('추천곡')
        .setDescription('추천곡 자동재생을 켜거나 꺼요. 대기열이 끝나면 비슷한 곡을 이어서 틀어요.')
        .addBooleanOption((o) => o.setName('사용').setDescription('켜기 / 끄기 (비우면 지금 상태)')),
    )
    .addSubcommand((s) =>
      s
        .setName('필터')
        .setDescription('오디오 필터를 적용하거나 해제해요. 비우면 고르는 화면을 보여줘요.')
        .addStringOption((o) =>
          o
            .setName('프리셋')
            .setDescription('켜고 끌 필터')
            .addChoices(...views.FILTER_PRESETS.map((p) => ({ name: `${p.emoji} ${p.label}`, value: p.name })), { name: '🔄 초기화', value: 'reset' }),
        ),
    )
    .addSubcommand((s) => s.setName('컨트롤러').setDescription('재생 컨트롤러를 채팅 맨 아래로 다시 불러와요.'))
    .addSubcommand((s) => s.setName('보관함').setDescription('music 폴더에 들어있는 음원 목록을 봐요.')),

  /** 건너뛰기 번호 · 삭제 위치 · 이동 현재위치 — 대기열 곡을 보여준다 (시루봇 skip autocomplete) */
  async autocomplete(interaction) {
    const queue = music.getQueue(interaction.guild.id);
    if (!queue) return interaction.respond([]);
    const focused = interaction.options.getFocused(true);
    const from = Math.max(1, parseInt(focused.value, 10) || 1);
    const tracks = queue.tracks.toArray().slice(from - 1, from - 1 + 25);
    return interaction.respond(tracks.map((t, i) => ({ name: `#${from + i} ${t.title}`.slice(0, 100), value: from + i })));
  },

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guild = interaction.guild;
    const hidden = { ephemeral: true };
    const reply = (container, opts = {}) => interaction.reply(views.V2(container, opts));
    const fail = (msg) => reply(views.errorView(msg), hidden);

    // 보관함은 예전 그대로 (music 폴더)
    if (sub === '보관함') return library_(interaction);

    const blocked = musicPlay.textChannelAllowed(guild, interaction.channelId);
    if (blocked) return fail(blocked);

    if (sub === '기록') return reply(views.historyView(store.history(guild.id, 15)), hidden);

    const queue = music.getQueue(guild.id);
    const need = NEEDS[sub] ?? [];
    if (need.includes('voice')) {
      const vc = interaction.member.voice?.channel;
      if (!vc) return fail('❌ 먼저 음성 채널에 접속해주세요.');
      if (queue?.channel && queue.channel.id !== vc.id) return fail(`🔇 봇과 같은 음성 채널(${queue.channel})에 있어야 해요.`);
    }
    if (need.includes('playing') && !queue?.currentTrack) return fail('🔇 현재 재생 중인 곡이 없어요.');
    if (need.includes('dj') && !store.isDJOrAlone(interaction.member)) {
      return fail('🔇 이 명령어는 DJ 역할을 가지고 있거나, 채널에 혼자 있을 때만 사용 가능해요.');
    }

    switch (sub) {
      case '건너뛰기': {
        const to = interaction.options.getInteger('번호');
        const force = interaction.options.getBoolean('강제') ?? false;
        const current = queue.currentTrack;
        if (to || force) {
          if (!store.isDJOrAlone(interaction.member)) return fail('🔇 이 명령어는 DJ 역할을 가지고 있거나, 채널에 혼자 있을 때만 사용 가능해요.');
          if (to) {
            if (to > queue.tracks.size) return fail('🎵 건너뛸 곡이 대기열에 존재하지 않아요.');
            const target = queue.tracks.at(to - 1);
            queue.node.skipTo(to - 1);
            return reply(views.trackSkippedTo(target, to));
          }
        }
        if (queue.tracks.size === 0 && queue.repeatMode !== QueueRepeatMode.AUTOPLAY) return fail('🎵 대기열에 다음 곡이 없어요.');
        const mine = current.requestedBy?.id === interaction.user.id;
        const related = current.raw?.related;
        const listeners = queue.channel.members.filter((m) => !m.user.bot);
        if (force || mine || related || listeners.size <= 1) {
          queue.node.skip();
          return reply(related ? views.trackRelatedSkipped(current) : views.trackSkipped(current));
        }
        return ui.startVoteSkip(interaction, queue);
      }

      case '정지': {
        const stay = keeper.get(guild.id);
        queue.delete();
        if (stay) keeper.connect(interaction.client, guild.id, stay.channel_id).catch(() => {});
        return reply(views.stopView());
      }

      case '일시정지':
        if (queue.node.isPaused()) return fail('⏸ 이미 일시정지 상태에요.');
        queue.node.pause();
        return reply(views.paused());

      case '다시재생':
        if (!queue.node.isPaused()) return fail('▶️ 이미 재생 중이에요.');
        queue.node.resume();
        return reply(views.resumed());

      case '대기열':
        if (queue.tracks.size === 0) return reply(views.queueEmpty());
        return reply(views.queueList(queue, interaction.options.getInteger('페이지') ?? 1, interaction.user.id));

      case '반복': {
        const mode = interaction.options.getString('모드');
        if (!mode) return reply(views.repeatCurrent(views.REPEAT_KEY[queue.repeatMode] ?? 'off'));
        queue.setRepeatMode(REPEAT_MODE[mode]);
        ui.update(guild.id);
        return reply(views.repeatUpdated(mode));
      }

      case '볼륨': {
        const value = interaction.options.getInteger('크기');
        if (value === null) return reply(views.volumeCurrent(music.volumeOf(guild.id)));
        let v;
        try {
          v = await music.changeVolume(guild.id, value);
        } catch (e) {
          return fail(`❌ ${e.message}`);
        }
        ui.update(guild.id);
        return reply(views.volumeUpdated({ volume: v, isPlaying: Boolean(queue?.currentTrack) }));
      }

      case '탐색': {
        const ms = parseTime(interaction.options.getString('시간'));
        if (ms === null) return fail('❌ 시간 형식이 올바르지 않아요. 예: 1:23');
        if (!queue.currentTrack.durationMS || ms > queue.currentTrack.durationMS) return fail('❌ 곡 길이보다 긴 시간으로는 이동할 수 없어요.');
        await interaction.deferReply();
        await queue.node.seek(ms);
        return interaction.editReply(views.V2(views.seekSuccess(ms)));
      }

      case '현재곡':
        return reply(views.nowplaying(queue, interaction.client));

      case '컨트롤러':
        await interaction.reply(views.V2(views.text('🎛️ 컨트롤러를 다시 불러왔어요.'), hidden));
        return ui.resend(queue, interaction.channel);

      case '이전곡': {
        const prev = queue?.history.previousTrack;
        if (!prev) return fail('❌ 이전에 재생한 곡이 없어요.');
        await queue.history.back();
        return reply(views.previousPlayed(prev));
      }

      case '삭제': {
        const pos = interaction.options.getInteger('위치');
        if (pos > queue.tracks.size) return fail('❌ 대기열에 그 번호의 곡이 없어요.');
        const track = queue.tracks.at(pos - 1);
        queue.removeTrack(pos - 1);
        return reply(views.queueRemoved(track, pos));
      }

      case '이동': {
        const from = interaction.options.getInteger('현재위치');
        const to = Math.min(interaction.options.getInteger('목표위치'), queue.tracks.size);
        if (from > queue.tracks.size) return fail('❌ 대기열에 그 번호의 곡이 없어요.');
        const track = queue.tracks.at(from - 1);
        queue.moveTrack(from - 1, to - 1);
        ui.update(guild.id);
        return reply(views.queueMoved(track, from, to));
      }

      case '섞기': {
        if (queue.tracks.size < 2) return fail('❌ 섞을 곡이 부족해요.');
        queue.tracks.shuffle();
        ui.update(guild.id);
        return reply(views.queueShuffled(queue.tracks.size));
      }

      case '추천곡': {
        const on = interaction.options.getBoolean('사용');
        if (on === null) return reply(views.relatedCurrent(store.settings(guild.id).related));
        store.saveSettings(guild.id, { related: on });
        if (on) queue.setRepeatMode(QueueRepeatMode.AUTOPLAY);
        else if (queue.repeatMode === QueueRepeatMode.AUTOPLAY) queue.setRepeatMode(QueueRepeatMode.OFF);
        ui.update(guild.id);
        return reply(views.relatedUpdated(on));
      }

      case '필터': {
        const preset = interaction.options.getString('프리셋');
        if (!preset) return reply(views.filterView(queue.filters.ffmpeg.filters));
        await interaction.deferReply();
        const next = preset === 'reset' ? [] : queue.filters.ffmpeg.filters.includes(preset) ? queue.filters.ffmpeg.filters.filter((n) => n !== preset) : [...queue.filters.ffmpeg.filters, preset];
        await queue.filters.ffmpeg.setFilters(next);
        ui.update(guild.id);
        return interaction.editReply(views.V2(views.filterApplied(next)));
      }

      default:
        return fail('알 수 없는 명령어예요.');
    }
  },
};

/** music 폴더 목록 (이 봇에만 있는 것 — 예전 그대로) */
function library_(interaction) {
  const tracks = library.scan(true);
  const totalMB = tracks.reduce((sum, t) => sum + t.size, 0) / 1024 / 1024;
  const embed = new EmbedBuilder()
    .setColor(0xffdaff)
    .setTitle('음원 보관함')
    .setDescription(
      tracks.length === 0
        ? ['보관함이 비어 있어요.', '', '아래 폴더에 mp3·flac·m4a 같은 음원 파일을 넣으면 자동으로 인식해요.', `\`${library.MUSIC_DIR}\``].join('\n')
        : tracks
            .slice(0, 20)
            .map((t, i) => `${i + 1}. ${t.folder ? `\`${t.folder}/\` ` : ''}${t.title}`)
            .join('\n'),
    )
    .setFooter({ text: tracks.length === 0 ? '폴더 경로는 위를 참고하세요' : `총 ${tracks.length}곡 · ${totalMB.toFixed(1)} MB${tracks.length > 20 ? ' (20곡까지 표시)' : ''}` });
  return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
}
