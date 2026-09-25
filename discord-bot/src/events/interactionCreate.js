const { Events, MessageFlags } = require('discord.js');
const diagnose = require('../features/diagnose');
const access = require('../command-access');

// 버튼·선택메뉴·모달은 customId 의 앞부분(":" 앞)으로 어느 명령어가 처리할지 정한다.
// 명령어 파일이 buttonPrefix 와 handleButton / handleSelect / handleModal 을 내보내면
// index.js 가 client.componentHandlers 에 자동으로 등록해준다. 여기서 손댈 것은 없다.
function findHandler(interaction) {
  const prefix = interaction.customId.split(':')[0];
  return { prefix, handler: interaction.client.componentHandlers?.get(prefix) ?? null };
}

// 실시간 로그에 한 줄로 남길 표식.
// 잘 된 일도 남겨야 로그를 켜뒀을 때 봇이 살아서 뭘 하는지 보인다.
function label(interaction) {
  const where = interaction.guild?.name ?? 'DM';
  const who = interaction.user.username;
  if (!interaction.isChatInputCommand()) return `${where} / ${who}`;

  const sub = interaction.options.getSubcommand(false);
  return `${where} / ${who} — /${interaction.commandName}${sub ? ` ${sub}` : ''}`;
}

module.exports = {
  name: Events.InteractionCreate,

  async execute(interaction) {
    // 자동완성 — 3초 안에 답해야 하므로 오류가 나도 빈 목록으로 조용히 넘긴다
    if (interaction.isAutocomplete()) {
      const command = interaction.client.commands.get(interaction.commandName);
      if (!command?.autocomplete) return;
      try {
        await command.autocomplete(interaction);
      } catch (err) {
        console.error(`[자동완성 ${interaction.commandName}]`, err.message);
        await interaction.respond([]).catch(() => {});
      }
      return;
    }

    if (interaction.isChatInputCommand()) {
      const command = interaction.client.commands.get(interaction.commandName);
      if (!command) {
        console.warn(`알 수 없는 명령어: ${interaction.commandName}`);
        return;
      }
      // 제어판에서 끄거나 운영자만으로 바꾼 명령어 (목록에 남아 있거나 연동 설정으로 열린 경우)
      const blocked = await access.check(interaction);
      if (blocked) {
        return interaction.reply({ content: blocked, flags: MessageFlags.Ephemeral }).catch(() => {});
      }
      const started = Date.now();
      try {
        await command.execute(interaction);
        console.log(`${label(interaction)} — ${Date.now() - started}ms`);
      } catch (err) {
        console.error(`[명령어 ${interaction.commandName}]`, err);
        await replyError(interaction, err, `/${interaction.commandName} 명령어 실행 중`);
      }
      return;
    }

    // 사람·메시지 우클릭 -> 앱 메뉴
    if (interaction.isContextMenuCommand()) {
      const command = interaction.client.contextMenus?.get(interaction.commandName);
      if (!command) {
        console.warn(`알 수 없는 우클릭 명령: ${interaction.commandName}`);
        return;
      }
      const blocked = await access.check(interaction);
      if (blocked) {
        return interaction.reply({ content: blocked, flags: MessageFlags.Ephemeral }).catch(() => {});
      }
      try {
        await command.execute(interaction);
        console.log(`${label(interaction)} 우클릭 "${interaction.commandName}"`);
      } catch (err) {
        console.error(`[우클릭 ${interaction.commandName}]`, err);
        await replyError(interaction, err, `"${interaction.commandName}" 처리 중`);
      }
      return;
    }

    if (interaction.isButton()) {
      const { prefix, handler } = findHandler(interaction);
      if (!handler?.handleButton) return;
      try {
        await handler.handleButton(interaction);
        console.log(`${label(interaction)} 버튼 ${interaction.customId}`);
      } catch (err) {
        console.error(`[버튼 ${interaction.customId}]`, err);
        await replyError(interaction, err, `${prefix} 버튼 처리 중`);
      }
      return;
    }

    if (interaction.isAnySelectMenu()) {
      const { prefix, handler } = findHandler(interaction);
      if (!handler?.handleSelect) return;
      try {
        await handler.handleSelect(interaction);
        console.log(`${label(interaction)} 선택 ${interaction.customId}`);
      } catch (err) {
        console.error(`[선택메뉴 ${interaction.customId}]`, err);
        await replyError(interaction, err, `${prefix} 선택 처리 중`);
      }
      return;
    }

    if (interaction.isModalSubmit()) {
      const { prefix, handler } = findHandler(interaction);
      if (!handler?.handleModal) return;
      try {
        await handler.handleModal(interaction);
        console.log(`${label(interaction)} 입력 ${interaction.customId}`);
      } catch (err) {
        console.error(`[모달 ${interaction.customId}]`, err);
        await replyError(interaction, err, `${prefix} 입력 처리 중`);
      }
    }
  },
};

async function replyError(interaction, err, context) {
  let content = `[주의] 처리 중 오류가 발생했습니다.\n\`${String(err.message).slice(0, 300)}\``;

  // 로컬 AI 가 켜져 있으면 원인을 한국어로 덧붙인다. 실패해도 그냥 넘어간다.
  const hint = await diagnose.explain(err, context);
  if (hint) content += `\n\n${hint}`;

  const payload = { content, flags: MessageFlags.Ephemeral };
  try {
    if (interaction.deferred) {
      await interaction.editReply({ content });
    } else if (interaction.replied) {
      await interaction.followUp(payload);
    } else {
      await interaction.reply(payload);
    }
  } catch {
    // 이미 만료된 상호작용 — 더 할 수 있는 게 없다
  }
}
