const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const puppet = require('../features/puppet');

// 봇 계정을 사람 계정처럼 쓴다. 우클릭 메뉴로도 된다:
//   메시지 우클릭 → 앱 → 봇으로       (답장·반응·수정·삭제·고정·스레드·전달)
//   사람 우클릭   → 앱 → 봇으로 DM
// 봇 관리자만 쓸 수 있다 (features/puppet.js 참고).

const linkOption = (o) =>
  o.setName('메시지').setDescription('메시지 링크 (메시지 우클릭 → 메시지 링크 복사) 또는 ID').setRequired(true);

module.exports = {
  buttonPrefix: puppet.PREFIX,
  handleButton: puppet.handleButton,
  handleSelect: puppet.handleSelect,
  handleModal: puppet.handleModal,

  data: new SlashCommandBuilder()
    .setName('봇으로')
    .setDescription('봇 계정으로 직접 말하고 행동합니다. (봇 관리자)')
    // 일반 멤버의 명령어 목록에는 아예 안 보이게 한다. 실제 허용은 봇 관리자 목록으로 한다.
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand((s) =>
      s
        .setName('보내기')
        .setDescription('봇 이름으로 메시지를 보냅니다.')
        .addStringOption((o) => o.setName('내용').setDescription('보낼 내용 (\\n 은 줄바꿈)').setMaxLength(2000))
        .addChannelOption((o) =>
          o.setName('채널').setDescription('비우면 지금 채널').addChannelTypes(...puppet.SENDABLE),
        )
        .addAttachmentOption((o) => o.setName('파일').setDescription('함께 올릴 파일'))
        .addStringOption((o) => o.setName('답장할메시지').setDescription('이 메시지에 답장으로 보냅니다 (링크)'))
        .addBooleanOption((o) =>
          o.setName('전체멘션허용').setDescription('@everyone·역할 멘션을 울릴지 (기본: 사람 멘션만)'),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('답장')
        .setDescription('메시지에 봇 이름으로 답장합니다.')
        .addStringOption(linkOption)
        .addStringOption((o) => o.setName('내용').setDescription('답장 내용').setRequired(true).setMaxLength(2000)),
    )
    .addSubcommand((s) =>
      s
        .setName('dm')
        .setDescription('봇 이름으로 DM 을 보냅니다.')
        .addUserOption((o) => o.setName('사용자').setDescription('받을 사람').setRequired(true))
        .addStringOption((o) => o.setName('내용').setDescription('보낼 내용').setMaxLength(2000))
        .addAttachmentOption((o) => o.setName('파일').setDescription('함께 보낼 파일')),
    )
    .addSubcommand((s) =>
      s
        .setName('반응')
        .setDescription('메시지에 봇으로 반응을 달거나 뺍니다.')
        .addStringOption(linkOption)
        .addStringOption((o) =>
          o.setName('이모지').setDescription('😀 또는 :서버이모지이름:').setRequired(true).setMaxLength(100),
        )
        .addBooleanOption((o) => o.setName('취소').setDescription('달아둔 반응을 뺍니다')),
    )
    .addSubcommand((s) =>
      s
        .setName('수정')
        .setDescription('봇이 쓴 메시지를 고칩니다.')
        .addStringOption(linkOption)
        .addStringOption((o) => o.setName('내용').setDescription('새 내용').setRequired(true).setMaxLength(2000)),
    )
    .addSubcommand((s) => s.setName('삭제').setDescription('메시지를 지웁니다.').addStringOption(linkOption))
    .addSubcommand((s) =>
      s.setName('고정').setDescription('메시지를 고정하거나 고정을 풉니다.').addStringOption(linkOption),
    )
    .addSubcommand((s) =>
      s
        .setName('전달')
        .setDescription('메시지를 다른 채널로 전달합니다.')
        .addStringOption(linkOption)
        .addChannelOption((o) =>
          o.setName('채널').setDescription('전달할 채널').setRequired(true).addChannelTypes(...puppet.SENDABLE),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('스레드')
        .setDescription('메시지에서 스레드를 엽니다.')
        .addStringOption(linkOption)
        .addStringOption((o) => o.setName('이름').setDescription('스레드 이름 (비우면 메시지 앞부분)').setMaxLength(100)),
    )
    .addSubcommand((s) =>
      s
        .setName('입력중')
        .setDescription('봇이 "입력 중..." 으로 보이게 합니다 (약 10초).')
        .addChannelOption((o) =>
          o.setName('채널').setDescription('비우면 지금 채널').addChannelTypes(...puppet.SENDABLE),
        ),
    )
    .addSubcommand((s) =>
      s
        .setName('별명')
        .setDescription('이 서버에서 봇의 별명을 바꿉니다.')
        .addStringOption((o) => o.setName('별명').setDescription('비우면 원래 이름으로').setMaxLength(32)),
    ),

  async execute(interaction) {
    if (await puppet.deny(interaction)) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const sub = interaction.options.getSubcommand();
    const opt = interaction.options;
    const text = (name) => opt.getString(name)?.replaceAll('\\n', '\n') ?? '';
    const files = (name) => {
      const file = opt.getAttachment(name);
      return file ? [{ attachment: file.url, name: file.name }] : undefined;
    };
    const target = () => puppet.fetchMessage(interaction.client, opt.getString('메시지'), interaction.channel);

    let result;
    switch (sub) {
      case '보내기': {
        const channel = opt.getChannel('채널') ?? interaction.channel;
        const replyRef = opt.getString('답장할메시지');
        const replyTo = replyRef ? await puppet.fetchMessage(interaction.client, replyRef, channel) : null;
        // 답장은 그 메시지가 있는 채널로 가야 한다
        result = await puppet.send(interaction, replyTo ? replyTo.channel : channel, {
          content: text('내용'),
          files: files('파일'),
          replyTo,
          allowAll: opt.getBoolean('전체멘션허용') ?? false,
        });
        break;
      }
      case '답장':
        result = await puppet.reply(interaction, await target(), text('내용'), false);
        break;
      case 'dm':
        result = await puppet.dm(interaction, opt.getUser('사용자'), text('내용'), files('파일'));
        break;
      case '반응':
        result = await puppet.react(interaction, await target(), opt.getString('이모지'), opt.getBoolean('취소') ?? false);
        break;
      case '수정':
        result = await puppet.edit(interaction, await target(), text('내용'));
        break;
      case '삭제':
        result = await puppet.remove(interaction, await target());
        break;
      case '고정':
        result = await puppet.togglePin(interaction, await target());
        break;
      case '전달':
        result = await puppet.forward(interaction, await target(), opt.getChannel('채널'));
        break;
      case '스레드':
        result = await puppet.thread(interaction, await target(), opt.getString('이름'));
        break;
      case '입력중': {
        const channel = opt.getChannel('채널') ?? interaction.channel;
        await channel.sendTyping();
        result = `${channel} 에서 "입력 중..." 으로 보입니다 (약 10초).`;
        break;
      }
      case '별명': {
        if (!interaction.guild) throw new Error('서버 안에서만 쓸 수 있습니다.');
        const nick = opt.getString('별명') || null;
        await interaction.guild.members.me.setNickname(nick);
        result = nick ? `이 서버에서 봇 별명을 **${nick}** 로 바꿨습니다.` : '봇 별명을 원래대로 돌렸습니다.';
        break;
      }
      default:
        result = '알 수 없는 동작입니다.';
    }
    return interaction.editReply(result);
  },
};
