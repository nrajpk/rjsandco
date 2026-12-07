// Node only: builds a person's .vcf from their card in Supabase, with the
// portrait embedded. Used by api/vcf.js on Vercel and by the dev server.
import { SLUG_PATTERN, fetchCard } from './cards.js';
import { siteConfig } from './siteConfig.js';
import { FIRM_VCF_SLUG, buildVCard } from './vcard.js';

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

// Relative photo URLs (/people/x.jpg) are files on the website itself.
function absolute(url) {
  return /^https?:\/\//.test(url) ? url : `${siteConfig.domain.replace('://', '://www.')}${url}`;
}

// The portrait as base64 JPEG, or null if it is missing, too big or not a JPEG.
// A contact without a photo is better than no contact, so this never throws.
async function photoBase64(url) {
  if (!url) return null;
  try {
    const response = await fetch(absolute(url));
    const type = response.headers.get('content-type') || '';
    if (!response.ok || !/image\/jpe?g/i.test(type)) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    return bytes.length > MAX_PHOTO_BYTES ? null : bytes.toString('base64');
  } catch {
    return null;
  }
}

// The .vcf text for /vcf/<slug>.vcf, or null when there is no such card.
export async function renderCardVCard(slug) {
  const key = String(slug || '').toLowerCase();
  if (key === FIRM_VCF_SLUG) return buildVCard(null);
  if (!SLUG_PATTERN.test(key)) return null;
  const person = await fetchCard(key);
  if (!person) return null;
  return buildVCard(person, await photoBase64(person.photo));
}
