import { defineConfig } from 'wxt';
import preact from '@preact/preset-vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  manifest: {
    name: 'Answer Agent',
    description:
      'Memindai soal di halaman web, belajar struktur situs, dan menjawab otomatis lewat LLM.',
    version: '0.1.0',
    permissions: [
      'storage',
      'tabs',
      'scripting',
      'activeTab',
      'webNavigation',
    ],
    host_permissions: ['<all_urls>'],
  },
  vite: () => ({
    plugins: [preact(), tailwindcss()],
    resolve: {
      alias: {
        react: 'preact/compat',
        'react-dom/test-utils': 'preact/test-utils',
        'react-dom': 'preact/compat',
        'react/jsx-runtime': 'preact/jsx-runtime',
      },
    },
  }),
});
