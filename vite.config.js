import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { buildVCard, vcfPath } from './src/data/vcard.js';
import { renderCardVCard } from './src/data/vcardServer.js';

// Warns on every build while the firm's credentials are still placeholders.
function placeholderFactsWarning() {
  return {
    name: 'placeholder-facts-warning',
    buildStart() {
      const source = readFileSync(new URL('./src/data/firmFacts.js', import.meta.url), 'utf8');
      if (/FACTS_ARE_PLACEHOLDERS\s*=\s*true/.test(source)) {
        this.warn(
          'src/data/firmFacts.js still holds placeholder credentials (FRN, year established, team size, peer review). ' +
            'Replace them before promotions go live, then set FACTS_ARE_PLACEHOLDERS = false.'
        );
      }
    }
  };
}

// Save Contact files at /vcf/<slug>.vcf. The firm's is written into the build;
// a person's is built on request from Supabase by api/vcf.js on Vercel, and by
// the same code here in dev.
function contactFiles() {
  return {
    name: 'contact-files',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const match = (req.url || '').split('?')[0].match(/^\/vcf\/([^/]+)\.vcf$/);
        if (!match) return next();
        try {
          const vcard = await renderCardVCard(match[1]);
          if (!vcard) {
            res.statusCode = 404;
            res.end('This card is not on file.');
            return;
          }
          res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
          res.end(vcard);
        } catch (error) {
          next(error);
        }
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: vcfPath(null).slice(1), source: buildVCard(null) });
    }
  };
}

export default defineConfig({
  plugins: [react(), placeholderFactsWarning(), contactFiles()],
  server: {
    host: true,
    port: 5173
  }
});
