import { attachWebChatAdapter } from '../src/transport/adapters/contentBridge';

export default defineContentScript({
  matches: ['https://chat.deepseek.com/*'],
  main() {
    attachWebChatAdapter('deepseek');
  },
});
