// /재생 — 시루봇(SiruBOT, MIT)의 play 명령을 옮겨 왔다.
//   https://github.com/mochilabs/SiruBOT  (저작권 표시: assets/siru/LICENSE)
//   - 치는 동안 유튜브 검색창 추천어를 자동완성으로 보여준다
//   - 플랫폼: 유튜브(기본) / 사운드클라우드
//   - 넣은 결과는 "노래를 곧 재생할게요!" / "대기열 N번에 추가했어요" 화면으로
// 이 봇에만 있는 것: music 폴더 곡(📁)도 자동완성에 함께 뜬다.
const { SlashCommandBuilder } = require('discord.js');
const library = require('../features/library');
const musicPlay = require('../features/music-play');
const suggest = require('../features/youtube-suggest');
const views = require('../features/music-views');
const ui = require('../features/music-ui');

// 아직 거의 안 쳤을 때 보여줄 것 (시루봇과 같다)
const DEFAULT_SUGGESTIONS = ['인기 음악', '최신 K-POP', '팝송 모음', '힙합 음악', '발라드 명곡', '일본 음악', '클래식 음악', '재즈 음악'];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('재생')
    .setDescription('노래를 재생해요. 제목·유튜브 링크·재생목록 링크 모두 돼요.')
    .addStringOption((o) =>
      o.setName('검색어').setDescription('노래 제목이나 링크 (치는 동안 유튜브 추천어가 떠요)').setRequired(true).setMaxLength(500).setAutocomplete(true),
    )
    .addStringOption((o) =>
      o
        .setName('플랫폼')
        .setDescription('어디서 찾을지 (기본: 유튜브)')
        .addChoices({ name: '유튜브', value: 'ytsearch' }, { name: '사운드클라우드', value: 'scsearch' }),
    ),

  async autocomplete(interaction) {
    const query = interaction.options.getFocused().trim();
    const choice = (name, value = name) => ({ name: name.slice(0, 100), value: value.slice(0, 100) });

    if (query.length < 2) return interaction.respond(DEFAULT_SUGGESTIONS.map((s) => choice(s)));
    // 링크는 추천어가 필요 없다. 100자가 넘는 링크는 고르면 잘리므로 아무것도 안 보여준다 (친 그대로 Enter)
    if (musicPlay.isUrl(query)) return interaction.respond(query.length <= 100 ? [choice(`🔗 ${query}`, query)] : []);

    const local = library.search(query, 5).map((t) => choice(`📁 ${t.folder ? `${t.folder}/` : ''}${t.title}`, t.id));
    let words;
    try {
      words = await suggest.getSimpleYouTubeSuggestions(query, 25 - local.length);
    } catch {
      words = [];
    }
    // 추천어를 못 받았으면 친 글로 몇 가지를 만들어 준다 (시루봇과 같다)
    if (!words.length) words = [query, `${query} 음악`, `${query} 노래`, `${query} 가사`, `${query} 플레이리스트`];
    return interaction.respond([...words.map((w) => choice(w)), ...local].slice(0, 25)).catch(() => {});
  },

  async execute(interaction) {
    const query = interaction.options.getString('검색어');
    const platform = interaction.options.getString('플랫폼') ?? 'ytsearch';
    const fail = (msg) => interaction.reply(views.V2(views.errorView(msg), { ephemeral: true }));

    const blocked = musicPlay.textChannelAllowed(interaction.guild, interaction.channelId);
    if (blocked) return fail(blocked);
    try {
      musicPlay.voiceChannelFor(interaction.guild, interaction.member);
    } catch (err) {
      return fail(`❌ ${err.message}`);
    }

    // 찾기·연결에 시간이 걸리므로 먼저 응답을 미뤄둔다 (3초 제한 회피)
    await interaction.deferReply();
    try {
      const r = await musicPlay.request({
        guild: interaction.guild,
        member: interaction.member,
        textChannel: interaction.channel,
        user: interaction.user,
        query,
        platform,
        onStatus: (t) => interaction.editReply(views.V2(views.text(`⏳ ${t}`))).catch(() => {}),
      });
      return interaction.editReply(ui.addedView(r));
    } catch (err) {
      if (!err.user) console.error(`[음악] /재생 실패 (${query})`, err);
      return interaction.editReply(views.V2(views.errorView(`❌ ${err.user ? err.message : `재생에 실패했어요: ${String(err.message).slice(0, 300)}`}`)));
    }
  },
};
