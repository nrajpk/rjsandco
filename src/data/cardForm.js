// Turns what an editor types on /rjs/admin into a database row, and back.
// The database checks the same rules (see the cards table), so these messages
// are the friendly version of what it would reject anyway.
import { SLUG_PATTERN } from './cards.js';
import { officeCities } from './siteConfig.js';

export const EMPTY_FORM = {
  slug: '',
  name: '',
  role: 'Partner',
  qualifications: '',
  phone: '',
  whatsapp: '',
  whatsappSameAsPhone: false,
  email: '',
  linkedin: '',
  photo_url: '',
  office: 'Kottayam',
  published: true
};

const digits = (value) => String(value || '').replace(/\D/g, '');

// 'CA Joseph P.A.' -> 'joseph-pa'
export function slugFromName(name) {
  return String(name || '')
    .replace(/^\s*CA\s+/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-')
    .slice(0, 60)
    .replace(/-+$/, '');
}

// '8547224272' -> '+91 85472 24272'; '+971 55 107 0078' stays as typed.
export function normalisePhone(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  const d = digits(text);
  if (!text.startsWith('+') && d.length === 10 && /^[6-9]/.test(d)) return `+91 ${d.slice(0, 5)} ${d.slice(5)}`;
  if (!text.startsWith('+') && d.length === 12 && d.startsWith('91')) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
  return `+${text.replace(/^\+/, '').replace(/[^\d ]/g, '').replace(/\s+/g, ' ').trim()}`;
}

// WhatsApp is stored as digits with the country code.
export function normaliseWhatsapp(value) {
  const d = digits(value);
  if (!d) return '';
  return d.length === 10 && /^[6-9]/.test(d) && !String(value).trim().startsWith('+') ? `91${d}` : d;
}

export function normaliseLinkedin(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  return /^https?:\/\//i.test(text) ? text.replace(/^http:/i, 'https:') : `https://${text.replace(/^\/+/, '')}`;
}

// Database row -> form fields.
export function formFromRow(row) {
  const phoneDigits = digits(row.phone);
  return {
    slug: row.slug,
    name: row.name || '',
    role: row.role || '',
    qualifications: row.qualifications || '',
    phone: row.phone || '',
    whatsapp: row.whatsapp ? `+${row.whatsapp}` : '',
    whatsappSameAsPhone: Boolean(row.whatsapp) && row.whatsapp === phoneDigits,
    email: row.email || '',
    linkedin: row.linkedin || '',
    photo_url: row.photo_url || '',
    office: row.office || 'Kottayam',
    published: row.published !== false
  };
}

// Form fields -> { row, errors }. errors maps a field name to a message.
export function rowFromForm(form, { isNew }) {
  const errors = {};
  const name = form.name.trim().replace(/\s+/g, ' ');
  const slug = form.slug.trim().toLowerCase();
  const phone = normalisePhone(form.phone);
  const whatsapp = form.whatsappSameAsPhone ? digits(phone) : normaliseWhatsapp(form.whatsapp);
  const email = form.email.trim().toLowerCase();
  const linkedin = normaliseLinkedin(form.linkedin);

  if (name.length < 2) errors.name = 'Enter the name as it should appear on the card.';
  if (name.length > 80) errors.name = 'Keep the name under 80 characters.';
  if (isNew && (!SLUG_PATTERN.test(slug) || slug.length < 2 || slug.length > 60)) {
    errors.slug = 'Use lowercase letters, numbers and single hyphens, e.g. joseph-pa.';
  }
  if (form.role.trim().length > 60) errors.role = 'Keep the role under 60 characters.';
  if (form.qualifications.trim().length > 80) errors.qualifications = 'Keep this under 80 characters.';
  if (phone && !/^\+[0-9][0-9 ]{6,20}$/.test(phone)) {
    errors.phone = 'Enter the number with its country code, e.g. +91 85472 24272.';
  }
  if (form.whatsappSameAsPhone && !phone) errors.whatsapp = 'Add a phone number first, or untick this.';
  else if (whatsapp && !/^[0-9]{8,15}$/.test(whatsapp)) {
    errors.whatsapp = 'Enter the WhatsApp number with its country code, e.g. +91 85472 24272.';
  }
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errors.email = 'This doesn’t look like an email address.';
  if (linkedin && !/^https:\/\/([a-z]+\.)?linkedin\.com\//i.test(linkedin)) {
    errors.linkedin = 'Paste the full profile link, e.g. https://www.linkedin.com/in/name.';
  }
  if (!officeCities.includes(form.office)) errors.office = 'Choose an office.';

  const row = {
    name,
    role: form.role.trim() || null,
    qualifications: form.qualifications.trim() || null,
    phone: phone || null,
    whatsapp: whatsapp || null,
    email: email || null,
    linkedin: linkedin || null,
    photo_url: form.photo_url || null,
    office: form.office,
    published: Boolean(form.published)
  };
  if (isNew) row.slug = slug;
  return { row, errors };
}

// Crops a picked photo to a centred square and saves it as a 480 px JPEG,
// the format phones accept inside a saved contact.
export async function squareJpeg(file, size = 480) {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, size, size);
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close?.();
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not read this photo.'))), 'image/jpeg', 0.86);
  });
}
