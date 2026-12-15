import { attachWebChatAdapter } from '../src/transport/adapters/contentBridge';

export default defineContentScript({
  matches: ['https://claude.ai/*'],
  main() {
    attachWebChatAdapter('claude');
  },
});
