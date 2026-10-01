// /즐겨찾기 — 좋아하는 곡을 모아 두고 한 번에 틀기. 사람마다 따로, 모든 서버에서 같이 쓴다.
// 화면은 시루봇(SiruBOT, MIT) 모양을 따른다 (music-views.js).
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const music = require('../features/music');
const store = require('../features/music-store');
const views = require('../features/music-views');
const ui = require('../features/music-ui');
const musicPlay = require('../features/music-play');

const MAX = 500;

module.exports = {
  data: new SlashCommandBuilder()
    .setName('즐겨찾기')
    .setDescription('좋아하는 곡을 모아 두고 한 번에 틀어요.')
    .addSubcommand((s) =>
      s
        .setName('추가')
        .setDescription('곡을 즐겨찾기에 넣어요. 비우면 지금 나오는 곡을 넣어요.')
        .addStringOption((o) => o.setName('검색어').setDescription('노래 제목이나 유튜브 링크').setMaxLength(500)),
    )
    .addSubcommand((s) =>
      s
        .setName('삭제')
        .setDescription('즐겨찾기에서 곡을 빼요.')
        .addIntegerOption((o) => o.setName('번호').setDescription('뺄 곡의 번호').setRequired(true).setMinValue(1).setAutocomplete(true)),
    )
    .addSubcommand((s) =>
      s
        .setName('목록')
        .setDescription('내 즐겨찾기를 봐요.')
        .addIntegerOption((o) => o.setName('페이지').setDescription('볼 페이지').setMinValue(1)),
    )
    .addSubcommand((s) =>
      s
        .setName('재생')
        .setDescription('즐겨찾기를 틀어요. 번호를 비우면 전부 대기열에 넣어요.')
        .addIntegerOption((o) => o.setName('번호').setDescription('이 곡만 틀기').setMinValue(1).setAutocomplete(true))
        .addBooleanOption((o) => o.setName('섞기').setDescription('순서를 섞어서 넣기')),
    ),

  async autocomplete(interaction) {
    const typed = String(interaction.options.getFocused()).trim().toLowerCase();
    const rows = store.favorites(interaction.user.id);
    const hits = rows
      .map((r, i) => ({ r, n: i + 1 }))
      .filter(({ r, n }) => !typed || String(n).startsWith(typed) || r.title.toLowerCase().includes(typed))
      .slice(0, 25)
      .map(({ r, n }) => ({ name: `#${n} ${r.title}`.slice(0, 100), value: n }));
    return interaction.respond(hits).catch(() => {});
  },

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const userId = interaction.user.id;
    const hidden = { ephemeral: true };
    const fail = (msg) => interaction.reply(views.V2(views.errorView(msg), hidden));

    if (sub === '목록') {
      return interaction.reply(
        views.V2(
          views.savedList({
            title: `### ⭐ <@${userId}> 님의 즐겨찾기`,
            rows: store.favorites(userId),
            page: interaction.options.getInteger('페이지') ?? 1,
            emptyText: '아직 담은 곡이 없어요.\n-# 노래가 나올 때 `/즐겨찾기 추가` 를 쓰면 그 곡이 들어가요.',
          }),
          hidden,
        ),
      );
    }

    if (sub === '삭제') {
      const n = interaction.options.getInteger('번호');
      const row = store.favorites(userId)[n - 1];
      if (!row) return fail('❌ 그 번호의 곡이 즐겨찾기에 없어요.');
      store.removeFavorite(userId, row.url);
      return interaction.reply(views.V2(views.savedTrack(row, `🗑️ 즐겨찾기 \`#${n}\` 을(를) 뺐어요.`), hidden));
    }

    if (sub === '추가') {
      if (store.favorites(userId).length >= MAX) return fail(`❌ 즐겨찾기는 ${MAX}곡까지 담을 수 있어요.`);
      const query = interaction.options.getString('검색어');
      let row;
      if (!query) {
        const track = music.getQueue(interaction.guild.id)?.currentTrack;
        if (!track) return fail('🔇 지금 나오는 곡이 없어요. `검색어` 를 넣어주세요.');
        row = store.plain(track);
        if (!/^https?:\/\//.test(row.url)) return fail('❌ music 폴더 곡은 즐겨찾기에 넣을 수 없어요.');
      } else {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        try {
          row = await musicPlay.findOne(query);
        } catch (e) {
          return interaction.editReply(views.V2(views.errorView(`❌ ${e.message}`)));
        }
      }
      const added = store.addFavorite(userId, row);
      const view = views.V2(views.savedTrack(row, added ? '⭐ 즐겨찾기에 넣었어요.' : '⭐ 이미 즐겨찾기에 있는 곡이에요.'), hidden);
      return interaction.deferred ? interaction.editReply(view) : interaction.reply(view);
    }

    // 재생
    const blocked = musicPlay.textChannelAllowed(interaction.guild, interaction.channelId);
    if (blocked) return fail(blocked);
    let rows = store.favorites(userId);
    if (!rows.length) return fail('⭐ 즐겨찾기가 비어 있어요.');
    const n = interaction.options.getInteger('번호');
    if (n) {
      if (!rows[n - 1]) return fail('❌ 그 번호의 곡이 즐겨찾기에 없어요.');
      rows = [rows[n - 1]];
    } else if (interaction.options.getBoolean('섞기')) {
      rows = shuffle(rows);
    }
    try {
      musicPlay.voiceChannelFor(interaction.guild, interaction.member);
    } catch (e) {
      return fail(`❌ ${e.message}`);
    }
    await interaction.deferReply();
    return ui.playRows(interaction, `${interaction.user.displayName} 님의 즐겨찾기`, rows);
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
