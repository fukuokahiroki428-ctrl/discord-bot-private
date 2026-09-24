const { ContextMenuCommandBuilder, ApplicationCommandType, MessageFlags } = require('discord.js');
const ai = require('../features/ai');

// 메시지를 우클릭 -> 앱 -> 번역
// 번역기 API를 따로 붙이지 않고, 이미 있는 AI(로컬 Ollama 또는 온라인)를 쓴다.
const PROMPT =
  '너는 번역기다. 아래 글이 한국어면 자연스러운 영어로, 한국어가 아니면 자연스러운 한국어로 옮겨라. ' +
  '설명이나 인사말은 붙이지 말고 옮긴 글만 내놓아라.';

module.exports = {
  data: new ContextMenuCommandBuilder().setName('번역').setType(ApplicationCommandType.Message),

  async execute(interaction) {
    const text = interaction.targetMessage.content?.trim();
    if (!text) {
      return interaction.reply({
        content: '옮길 글이 없습니다. (사진이나 임베드만 있는 메시지입니다)',
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      const { answer, provider } = await ai.ask(`${PROMPT}\n\n---\n${text.slice(0, 1500)}`);
      const chunks = ai.splitMessage(answer.trim());
      return interaction.editReply(`${chunks[0]}\n-# ${provider}`);
    } catch (err) {
      return interaction.editReply(`번역하지 못했습니다 — ${err.message}`);
    }
  },
};
