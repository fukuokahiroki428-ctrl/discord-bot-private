const { Events } = require('discord.js');
const vcroles = require('../features/vcroles');

// 음성 역할 — 음성 채널에 있는 동안만 역할을 준다 (features/vcroles.js)
module.exports = {
  name: Events.VoiceStateUpdate,
  async execute(before, after) {
    await vcroles.onVoice(before, after);
  },
};
