import { attachWebChatAdapter } from '../src/transport/adapters/contentBridge';

export default defineContentScript({
  matches: ['https://gemini.google.com/*'],
  main() {
    attachWebChatAdapter('gemini');
  },
});
