// Digital business cards live in Supabase (table public.cards), not in the code.
// Staff add and edit them at /rjs/admin; this file reads them for /connect,
// /rjs/card and the Save Contact files. It runs in the browser and in Node
// (vite.config.js, api/vcf.js), so it uses plain fetch, not the Supabase client.
//
// The URL and publishable key are public by design: the database only lets
// the public read published cards (row level security), and only addresses on
// the editors list can change anything.
export const SUPABASE_URL = 'https://cwxkovmsrhdzlrmadnxn.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_kR1I977Bd0p2XDDC07Utuw_Zil_5DFG';

export const PHOTO_BUCKET = 'people';

// The slug is the last part of /connect/<slug>, the URL in the printed QR code.
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const COLUMNS = 'slug,name,role,qualifications,phone,whatsapp,email,linkedin,photo_url,office';

// A database row in the shape the card pages use:
//   phone     full number with country code, e.g. '+91 98470 12345'
//   whatsapp  digits only with country code, e.g. '919847012345' (null: the firm's Support Desk)
//   email     null: the firm's email
//   photo     square JPEG URL (null: the person's initials)
//   office    'Ernakulam' | 'Kottayam' | 'Pathanamthitta'
export function toPerson(row) {
  return {
    slug: row.slug,
    name: row.name,
    role: row.role || null,
    qualifications: row.qualifications || null,
    phone: row.phone || null,
    whatsapp: row.whatsapp || null,
    email: row.email || null,
    linkedin: row.linkedin || null,
    photo: row.photo_url || null,
    office: row.office || null
  };
}

async function query(params) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/cards?${params}`, {
    headers: { apikey: SUPABASE_KEY, Accept: 'application/json' }
  });
  if (!response.ok) throw new Error(`Cards request failed (${response.status})`);
  return response.json();
}

// One published card, or null when there is none with that slug.
export async function fetchCard(slug) {
  const key = String(slug || '').toLowerCase();
  if (!SLUG_PATTERN.test(key)) return null;
  const rows = await query(`select=${COLUMNS}&published=is.true&slug=eq.${key}&limit=1`);
  return rows.length ? toPerson(rows[0]) : null;
}

// Every published card, in the order the firm lists them.
export async function fetchCards() {
  const rows = await query(`select=${COLUMNS}&published=is.true&order=sort_order.asc,name.asc`);
  return rows.map(toPerson);
}
