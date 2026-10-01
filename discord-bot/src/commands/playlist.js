// /플레이리스트 — 내 재생목록을 만들어 두고 언제든 틀기. 사람마다 따로, 모든 서버에서 같이 쓴다.
// 화면은 시루봇(SiruBOT, MIT) 모양을 따른다 (music-views.js).
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const music = require('../features/music');
const store = require('../features/music-store');
const views = require('../features/music-views');
const ui = require('../features/music-ui');
const musicPlay = require('../features/music-play');

const nameOption = (o) => o.setName('이름').setDescription('플레이리스트 이름').setRequired(true).setMaxLength(50).setAutocomplete(true);

module.exports = {
  data: new SlashCommandBuilder()
    .setName('플레이리스트')
    .setDescription('내 플레이리스트를 만들고 틀어요.')
    .addSubcommand((s) =>
      s
        .setName('생성')
        .setDescription('새 플레이리스트를 만들어요. (25개까지)')
        .addStringOption((o) => o.setName('이름').setDescription('플레이리스트 이름').setRequired(true).setMaxLength(50))
        .addStringOption((o) => o.setName('설명').setDescription('짧은 설명').setMaxLength(100)),
    )
    .addSubcommand((s) => s.setName('삭제').setDescription('플레이리스트를 지워요.').addStringOption(nameOption))
    .addSubcommand((s) => s.setName('목록').setDescription('내 플레이리스트들을 봐요.'))
    .addSubcommand((s) =>
      s
        .setName('조회')
        .setDescription('플레이리스트에 든 곡을 봐요.')
        .addStringOption(nameOption)
        .addIntegerOption((o) => o.setName('페이지').setDescription('볼 페이지').setMinValue(1)),
    )
    .addSubcommand((s) =>
      s
        .setName('추가')
        .setDescription('플레이리스트에 곡을 담아요. 검색어를 비우면 지금 나오는 곡을 담아요.')
        .addStringOption(nameOption)
        .addStringOption((o) => o.setName('검색어').setDescription('노래 제목이나 유튜브 링크').setMaxLength(500)),
    )
    .addSubcommand((s) =>
      s
        .setName('곡제거')
        .setDescription('플레이리스트에서 곡을 빼요.')
        .addStringOption(nameOption)
        .addIntegerOption((o) => o.setName('번호').setDescription('뺄 곡의 번호').setRequired(true).setMinValue(1).setAutocomplete(true)),
    )
    .addSubcommand((s) =>
      s
        .setName('재생')
        .setDescription('플레이리스트를 대기열에 넣어요.')
        .addStringOption(nameOption)
        .addBooleanOption((o) => o.setName('섞기').setDescription('순서를 섞어서 넣기')),
    ),

  async autocomplete(interaction) {
    const focused = interaction.options.getFocused(true);
    const typed = String(focused.value).trim().toLowerCase();
    const userId = interaction.user.id;

    if (focused.name === '번호') {
      const list = store.playlist(userId, interaction.options.getString('이름') ?? '');
      if (!list) return interaction.respond([]).catch(() => {});
      const hits = store
        .playlistTracks(list.id)
        .filter((t) => !typed || String(t.position).startsWith(typed) || t.title.toLowerCase().includes(typed))
        .slice(0, 25)
        .map((t) => ({ name: `#${t.position} ${t.title}`.slice(0, 100), value: t.position }));
      return interaction.respond(hits).catch(() => {});
    }

    const hits = store
      .playlists(userId)
      .filter((p) => !typed || p.name.toLowerCase().includes(typed))
      .slice(0, 25)
      .map((p) => ({ name: `${p.name} (${p.n}곡)`.slice(0, 100), value: p.name }));
    return interaction.respond(hits).catch(() => {});
  },

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const userId = interaction.user.id;
    const hidden = { ephemeral: true };
    const reply = (c, opts = hidden) => interaction.reply(views.V2(c, opts));
    const fail = (msg) => reply(views.errorView(msg));

    if (sub === '목록') return reply(views.playlistsView(store.playlists(userId), userId));

    const name = interaction.options.getString('이름').trim();
    if (sub === '생성') {
      if (!name) return fail('❌ 이름을 넣어주세요.');
      try {
        store.createPlaylist(userId, name, interaction.options.getString('설명'));
      } catch (e) {
        return fail(`❌ ${e.message}`);
      }
      return reply(views.text(`📂 플레이리스트 **${name}** 을(를) 만들었어요.\n-# \`/플레이리스트 추가\` 로 곡을 담아 보세요.`));
    }

    const list = store.playlist(userId, name);
    if (!list) return fail(`❌ **${name}** 이라는 플레이리스트가 없어요.\n-# \`/플레이리스트 목록\` 으로 확인해 보세요.`);

    switch (sub) {
      case '삭제':
        store.deletePlaylist(userId, name);
        return reply(views.text(`🗑️ 플레이리스트 **${name}** 을(를) 지웠어요.`));

      case '조회':
        return reply(
          views.savedList({
            title: `### 📂 ${name}${list.description ? `\n-# ${list.description}` : ''}`,
            rows: store.playlistTracks(list.id),
            page: interaction.options.getInteger('페이지') ?? 1,
            emptyText: '아직 담은 곡이 없어요.',
          }),
        );

      case '추가': {
        const query = interaction.options.getString('검색어');
        let row;
        if (!query) {
          const track = music.getQueue(interaction.guild.id)?.currentTrack;
          if (!track) return fail('🔇 지금 나오는 곡이 없어요. `검색어` 를 넣어주세요.');
          row = store.plain(track);
          if (!/^https?:\/\//.test(row.url)) return fail('❌ music 폴더 곡은 플레이리스트에 담을 수 없어요.');
        } else {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          try {
            row = await musicPlay.findOne(query);
          } catch (e) {
            return interaction.editReply(views.V2(views.errorView(`❌ ${e.message}`)));
          }
        }
        let view;
        try {
          const pos = store.addToPlaylist(list.id, row);
          view = views.V2(views.savedTrack(row, `📂 **${name}** 의 \`#${pos}\` 에 담았어요.`), hidden);
        } catch (e) {
          view = views.V2(views.errorView(`❌ ${e.message}`), hidden);
        }
        return interaction.deferred ? interaction.editReply(view) : interaction.reply(view);
      }

      case '곡제거': {
        const n = interaction.options.getInteger('번호');
        const row = store.playlistTracks(list.id).find((t) => t.position === n);
        if (!row || !store.removeFromPlaylist(list.id, n)) return fail('❌ 그 번호의 곡이 없어요.');
        return reply(views.savedTrack(row, `🗑️ **${name}** 에서 \`#${n}\` 을(를) 뺐어요.`));
      }

      case '재생': {
        const blocked = musicPlay.textChannelAllowed(interaction.guild, interaction.channelId);
        if (blocked) return fail(blocked);
        let rows = store.playlistTracks(list.id);
        if (!rows.length) return fail('📂 플레이리스트가 비어 있어요.');
        if (interaction.options.getBoolean('섞기')) rows = shuffle(rows);
        try {
          musicPlay.voiceChannelFor(interaction.guild, interaction.member);
        } catch (e) {
          return fail(`❌ ${e.message}`);
        }
        await interaction.deferReply();
        return ui.playRows(interaction, name, rows);
      }

      default:
        return fail('알 수 없는 명령어예요.');
    }
  },
};

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
