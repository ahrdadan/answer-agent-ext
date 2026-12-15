import { attachWebChatAdapter } from '../src/transport/adapters/contentBridge';

export default defineContentScript({
  matches: ['https://chatgpt.com/*'],
  main() {
    attachWebChatAdapter('chatgpt');
  },
});
