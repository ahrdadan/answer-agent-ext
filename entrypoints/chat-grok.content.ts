import { attachWebChatAdapter } from '../src/transport/adapters/contentBridge';

export default defineContentScript({
  matches: ['https://grok.com/*'],
  main() {
    attachWebChatAdapter('grok');
  },
});
