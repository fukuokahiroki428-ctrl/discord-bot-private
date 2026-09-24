const {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  MessageFlags,
} = require('discord.js');

// <:이름:숫자> / <a:이름:숫자> 형태의 서버 이모지에서 정보를 뽑는다.
// 유니코드 이모지(웃는 얼굴 같은 것)는 이미지가 없어서 다룰 수 없다.
const CUSTOM = /<(a?):([A-Za-z0-9_]{2,32}):(\d{15,25})>/;

function parse(text) {
  const m = CUSTOM.exec(text.trim());
  if (!m) return null;
  const [, animated, name, id] = m;
  return {
    name,
    id,
    animated: animated === 'a',
    url: `https://cdn.discordapp.com/emojis/${id}.${animated === 'a' ? 'gif' : 'png'}?size=256`,
  };
}

module.exports = {
  parse,
  data: new SlashCommandBuilder()
    .setName('이모지')
    .setDescription('이모지를 크게 보거나 이 서버로 가져옵니다.')
    .addSubcommand((s) =>
      s
        .setName('보기')
        .setDescription('이모지를 크게 보고 원본 링크를 얻습니다.')
        .addStringOption((o) =>
          o.setName('이모지').setDescription('이모지를 그대로 붙여넣으세요').setRequired(true),
        ),
    )
    .addSubcommand((s) => s.setName('목록').setDescription('이 서버의 이모지를 셉니다.')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    if (sub === '목록') {
      const all = [...interaction.guild.emojis.cache.values()];
      const still = all.filter((e) => !e.animated);
      const moving = all.filter((e) => e.animated);

      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle(`이모지 ${all.length}개`)
        .addFields(
          {
            name: `일반 ${still.length}개`,
            value: still.length ? still.slice(0, 60).join(' ').slice(0, 1000) : '없음',
          },
          {
            name: `움직이는 것 ${moving.length}개`,
            value: moving.length ? moving.slice(0, 60).join(' ').slice(0, 1000) : '없음',
          },
        );
      return interaction.reply({ embeds: [embed] });
    }

    const parsed = parse(interaction.options.getString('이모지'));
    if (!parsed) {
      return interaction.reply({
        content: [
          '서버 이모지를 찾지 못했습니다.',
          '이모지를 **그대로 붙여넣어** 주세요. 기본 이모지(웃는 얼굴 등)는 원본 그림이 없어 다룰 수 없습니다.',
        ].join('\n'),
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === '보기') {
      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle(`:${parsed.name}:`)
        .setImage(parsed.url)
        .setDescription(`[원본 링크](${parsed.url})`)
        .setFooter({ text: parsed.animated ? '움직이는 이모지' : '일반 이모지' });
      return interaction.reply({ embeds: [embed] });
    }

  },
};
