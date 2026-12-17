import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://jichangpaihang2027.blog',
  trailingSlash: 'always',
  output: 'static',
  integrations: [
    sitemap({
      filter: (page) =>
        !page.endsWith('/search/') &&
        !page.endsWith('/404/') &&
        !page.endsWith('/404.html'),
    }),
  ],
  build: {
    format: 'directory',
  },
});
