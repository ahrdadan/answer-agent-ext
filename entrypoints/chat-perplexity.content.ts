import { attachWebChatAdapter } from '../src/transport/adapters/contentBridge';

export default defineContentScript({
  matches: ['https://www.perplexity.ai/*'],
  main() {
    attachWebChatAdapter('perplexity');
  },
});
