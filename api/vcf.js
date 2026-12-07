// Vercel function behind /vcf/<slug>.vcf (see the rewrite in vercel.json):
// the Save Contact file for a card in Supabase, with the portrait embedded.
// The firm's own file, /vcf/rjs-and-co.vcf, is a static file from the build.
import { renderCardVCard } from '../src/data/vcardServer.js';

export default async function handler(req, res) {
  const file = String(req.query.file || '');
  const slug = file.replace(/\.vcf$/i, '');

  let vcard;
  try {
    vcard = await renderCardVCard(slug);
  } catch {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('The contact could not be loaded. Please try again.');
    return;
  }

  if (!vcard) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('This card is not on file.');
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/vcard; charset=utf-8');
  // Edits show within a minute; phones still get a file while it refreshes.
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=600');
  res.end(vcard);
}
