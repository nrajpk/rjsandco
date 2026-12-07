import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import mark from '../assets/logo-header.webp';
import { PHOTO_BUCKET } from '../data/cards.js';
import { EMPTY_FORM, formFromRow, rowFromForm, slugFromName, squareJpeg } from '../data/cardForm.js';
import { officeCities, siteConfig } from '../data/siteConfig.js';
import { supabase } from '../data/supabaseClient.js';
import '../styles/card-admin.css';

// Internal tool: people sign in here to edit the digital business cards
// (/connect/<slug>) and the printed cards (/rjs/card/<slug>).
//   admins       (table public.admins) edit every card, create and delete cards
//   card owners  anyone whose email is on a card edits that card only
// The database enforces the same rules; this page only reflects them.
// /rjs/admin           the list
// /rjs/admin/new       a new card
// /rjs/admin/<slug>    edit one card

const NEW = 'new';
const site = siteConfig.domain.replace('://', '://www.');

function useNoIndex(title) {
  useEffect(() => {
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex, nofollow';
    document.head.appendChild(robots);
    document.title = title;
    return () => robots.remove();
  }, [title]);
}

// { status: 'loading' | 'signed-out' | 'not-editor' | 'editor', email, isAdmin }
function useEditor() {
  const [state, setState] = useState({ status: 'loading', email: null, isAdmin: false });

  useEffect(() => {
    let live = true;
    const check = async (session) => {
      if (!session) return live && setState({ status: 'signed-out', email: null, isAdmin: false });
      const email = String(session.user.email || '').toLowerCase();
      const [admin, owned] = await Promise.all([
        supabase.from('admins').select('email').limit(1),
        supabase.from('cards').select('slug').eq('email', email).limit(1)
      ]);
      if (!live) return;
      const isAdmin = !admin.error && admin.data?.length > 0;
      const isOwner = !owned.error && owned.data?.length > 0;
      setState({ status: isAdmin || isOwner ? 'editor' : 'not-editor', email, isAdmin });
    };
    supabase.auth.getSession().then(({ data }) => check(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      // Supabase advises not to await its own calls inside this callback.
      setTimeout(() => check(session), 0);
    });
    return () => {
      live = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  return state;
}

export default function CardAdmin() {
  useNoIndex('Business cards | RJS & Co.');
  const { status, email, isAdmin } = useEditor();

  if (status === 'loading') {
    return (
      <Frame>
        <p className="ca-quiet" role="status">
          Loading…
        </p>
      </Frame>
    );
  }
  if (status === 'signed-out') return <SignIn />;
  if (status === 'not-editor') {
    return (
      <Frame>
        <section className="ca-panel ca-narrow">
          <h1>No card for this email</h1>
          <p>
            You are signed in as <strong>{email}</strong>, but no business card uses this address. Ask an admin to put it
            on your card.
          </p>
          <button type="button" className="ca-button" onClick={() => supabase.auth.signOut()}>
            Sign out
          </button>
        </section>
      </Frame>
    );
  }
  return <Editor email={email} isAdmin={isAdmin} />;
}

function Frame({ email, children }) {
  return (
    <div className="ca-app">
      <header className="ca-bar">
        <Link to="/rjs/admin" className="ca-brand">
          <img src={mark} alt="" />
          <span>
            <strong>Business cards</strong>
            <em>{siteConfig.firmName}</em>
          </span>
        </Link>
        {email && (
          <span className="ca-user">
            <span className="ca-user__email">{email}</span>
            <button type="button" className="ca-text-button" onClick={() => supabase.auth.signOut()}>
              Sign out
            </button>
          </span>
        )}
      </header>
      <main className="ca-main">{children}</main>
    </div>
  );
}

function SignIn() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState({ status: 'idle', message: '' });

  const submit = async (event) => {
    event.preventDefault();
    const address = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) {
      setState({ status: 'error', message: 'Enter your work email address.' });
      return;
    }
    setState({ status: 'sending', message: '' });
    const { error } = await supabase.auth.signInWithOtp({
      email: address,
      options: { emailRedirectTo: `${window.location.origin}/rjs/admin` }
    });
    if (!error) {
      setState({ status: 'sent', message: address });
      return;
    }
    // The database refuses to create a login for an email that is on no card and no admin list.
    const message = /database error|not_an_editor/i.test(error.message)
      ? 'No business card uses this email. Use the email on your card, or ask an admin to add it.'
      : /rate limit|too many/i.test(error.message)
        ? 'Too many sign-in emails were sent just now. Wait a few minutes and try again.'
        : `The sign-in email could not be sent: ${error.message}`;
    setState({ status: 'error', message });
  };

  return (
    <Frame>
      <section className="ca-panel ca-narrow">
        <h1>Sign in</h1>
        {state.status === 'sent' ? (
          <>
            <p>
              We sent a sign-in link to <strong>{state.message}</strong>. Open it on this device to continue.
            </p>
            <button type="button" className="ca-text-button" onClick={() => setState({ status: 'idle', message: '' })}>
              Use another email
            </button>
          </>
        ) : (
          <form onSubmit={submit} noValidate>
            <p>Enter the email on your business card and we’ll send you a link to sign in.</p>
            <label className="ca-field">
              <span>Email</span>
              <input
                type="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-invalid={state.status === 'error'}
                aria-describedby="signin-error"
                required
              />
            </label>
            {state.status === 'error' && (
              <p id="signin-error" className="ca-error" role="alert">
                {state.message}
              </p>
            )}
            <button type="submit" className="ca-button ca-button--primary" disabled={state.status === 'sending'}>
              {state.status === 'sending' ? 'Sending…' : 'Send sign-in link'}
            </button>
          </form>
        )}
      </section>
    </Frame>
  );
}

// Every card, published or hidden, for the signed-in editor.
function useAllCards() {
  const [state, setState] = useState({ status: 'loading', cards: [] });
  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('cards')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });
    setState(error ? { status: 'error', cards: [] } : { status: 'ready', cards: data });
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  return { ...state, reload: load };
}

function Editor({ email, isAdmin }) {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { status, cards: readable, reload } = useAllCards();
  // Owners can read every published card, but only list (and edit) their own.
  const cards = isAdmin ? readable : readable.filter((card) => card.email === email);
  const selected = slug && slug !== NEW ? cards.find((card) => card.slug === slug) : null;

  // An owner with one card goes straight to it.
  useEffect(() => {
    if (!isAdmin && !slug && status === 'ready' && cards.length === 1) {
      navigate(`/rjs/admin/${cards[0].slug}`, { replace: true });
    }
  }, [isAdmin, slug, status, cards, navigate]);

  return (
    <Frame email={email}>
      <div className="ca-layout">
        <nav className="ca-list" aria-label="Cards">
          {isAdmin && (
            <Link to="/rjs/admin/new" className="ca-button ca-button--primary ca-new">
              New card
            </Link>
          )}
          {status === 'loading' && <p className="ca-quiet">Loading cards…</p>}
          {status === 'error' && (
            <p className="ca-error" role="alert">
              The cards could not be loaded.{' '}
              <button type="button" className="ca-text-button" onClick={reload}>
                Try again
              </button>
            </p>
          )}
          <ul>
            {cards.map((card) => (
              <li key={card.id}>
                <Link
                  to={`/rjs/admin/${card.slug}`}
                  className={`ca-item${card.slug === slug ? ' is-active' : ''}`}
                  aria-current={card.slug === slug ? 'page' : undefined}
                >
                  <Avatar url={card.photo_url} name={card.name} />
                  <span className="ca-item__text">
                    <strong>{card.name}</strong>
                    <span>{card.published ? card.role || 'No role' : 'Hidden'}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <section className="ca-detail">
          {slug === NEW && !isAdmin ? (
            <div className="ca-panel">
              <h1>Only admins create cards</h1>
              <p>Ask an admin to create a new card. You can edit your own card from the list.</p>
            </div>
          ) : slug === NEW ? (
            <CardForm
              isAdmin
              key="new"
              takenSlugs={cards.map((card) => card.slug)}
              onSaved={async (saved) => {
                await reload();
                navigate(`/rjs/admin/${saved.slug}`, { replace: true });
              }}
            />
          ) : selected ? (
            <CardForm
              key={selected.id}
              card={selected}
              isAdmin={isAdmin}
              onSaved={reload}
              onDeleted={async () => {
                await reload();
                navigate('/rjs/admin', { replace: true });
              }}
            />
          ) : slug && status === 'ready' ? (
            <div className="ca-panel">
              <h1>Card not found</h1>
              <p>There is no card with the link “{slug}”. Pick one from the list.</p>
            </div>
          ) : (
            status === 'ready' && (
              <div className="ca-panel ca-empty">
                <h1>Business cards</h1>
                <p>
                  {isAdmin
                    ? 'Pick a card to edit it, or start a new one. Changes show on the live card straight away.'
                    : 'Pick your card to edit it. Changes show on the live card straight away.'}
                </p>
              </div>
            )
          )}
        </section>
      </div>
    </Frame>
  );
}

function initialsOf(name) {
  const words = String(name || '')
    .replace(/^CA\s+/i, '')
    .replace(/[^A-Za-z\s]/g, '')
    .split(/\s+/)
    .filter(Boolean);
  return (words[0]?.[0] || '') + (words.length > 1 ? words[words.length - 1][0] : '');
}

function Avatar({ url, name, large = false }) {
  return (
    <span className={`ca-avatar${large ? ' ca-avatar--large' : ''}`} aria-hidden="true">
      {url ? <img src={url} alt="" /> : initialsOf(name)}
    </span>
  );
}

// Path of a portrait in our storage bucket, or null for photos kept elsewhere.
function storagePath(url) {
  const marker = `/storage/v1/object/public/${PHOTO_BUCKET}/`;
  const at = String(url || '').indexOf(marker);
  return at === -1 ? null : decodeURIComponent(url.slice(at + marker.length).split('?')[0]);
}

function CardForm({ card, isAdmin = false, takenSlugs = [], onSaved, onDeleted }) {
  const isNew = !card;
  const initial = useMemo(() => (card ? formFromRow(card) : EMPTY_FORM), [card]);
  const [form, setForm] = useState(initial);
  const [slugTouched, setSlugTouched] = useState(false);
  const [errors, setErrors] = useState({});
  const [state, setState] = useState({ status: 'idle', message: '' });
  const [photoBusy, setPhotoBusy] = useState(false);
  const uploaded = useRef([]); // portraits uploaded in this form, removed again if never saved
  const fileInput = useRef(null);

  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const set = (field) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setForm((current) => {
      const next = { ...current, [field]: value };
      if (isNew && field === 'name' && !slugTouched) next.slug = slugFromName(value);
      return next;
    });
    if (field === 'slug') setSlugTouched(true);
    setErrors((current) => ({ ...current, [field]: undefined }));
    setState({ status: 'idle', message: '' });
  };

  const pickPhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const slug = isNew ? form.slug : card.slug;
    if (!slug) {
      setErrors((current) => ({ ...current, photo: 'Enter the name first, so the photo can be filed under it.' }));
      return;
    }
    setPhotoBusy(true);
    setErrors((current) => ({ ...current, photo: undefined }));
    try {
      const jpeg = await squareJpeg(file);
      const path = `${slug}-${Date.now()}.jpg`;
      const { error } = await supabase.storage
        .from(PHOTO_BUCKET)
        .upload(path, jpeg, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
      if (error) throw error;
      uploaded.current.push(path);
      const { data } = supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path);
      setForm((current) => ({ ...current, photo_url: data.publicUrl }));
      setState({ status: 'idle', message: '' });
    } catch (error) {
      setErrors((current) => ({
        ...current,
        photo: `This photo could not be used: ${error.message || 'unknown error'}. Try a JPEG or PNG.`
      }));
    } finally {
      setPhotoBusy(false);
    }
  };

  const save = async (event) => {
    event.preventDefault();
    const { row, errors: found } = rowFromForm(form, { isNew });
    // Who owns and who sees the card is for admins to change (the database checks this too).
    if (!isAdmin) {
      delete row.email;
      delete row.published;
      delete found.email;
    }
    if (isNew && takenSlugs.includes(row.slug)) found.slug = 'Another card already uses this link. Change it slightly.';
    setErrors(found);
    if (Object.keys(found).length) {
      setState({ status: 'error', message: 'Fix the highlighted fields, then save again.' });
      return;
    }
    setState({ status: 'saving', message: '' });
    const request = isNew
      ? supabase.from('cards').insert(row).select().single()
      : supabase.from('cards').update(row).eq('id', card.id).select().single();
    const { data, error } = await request;
    if (error) {
      const message = /duplicate key|cards_slug_key/i.test(error.message)
        ? 'Another card already uses this link. Change it slightly.'
        : /permission denied|row-level security|jwt/i.test(error.message)
          ? 'Your sign-in has expired or this email can’t edit cards. Sign out and sign in again.'
          : `The card could not be saved: ${error.message}`;
      setState({ status: 'error', message });
      return;
    }
    // Tidy up: remove portraits that were replaced or uploaded and then swapped out.
    const keep = storagePath(data.photo_url);
    const stale = [...uploaded.current, storagePath(card?.photo_url)].filter((path) => path && path !== keep);
    uploaded.current = [];
    if (stale.length) await supabase.storage.from(PHOTO_BUCKET).remove(stale);
    setForm(formFromRow(data));
    setState({ status: 'saved', message: isNew ? 'Card created.' : 'Saved. The live card shows it now.' });
    onSaved?.(data);
  };

  const remove = async () => {
    const sure = window.confirm(
      `Delete the card for ${card.name}?\n\nIts link (/connect/${card.slug}) will stop working, including any QR codes already printed. To take it offline for now, untick “Show this card” instead.`
    );
    if (!sure) return;
    setState({ status: 'saving', message: '' });
    const { error } = await supabase.from('cards').delete().eq('id', card.id);
    if (error) {
      setState({ status: 'error', message: `The card could not be deleted: ${error.message}` });
      return;
    }
    const photo = storagePath(card.photo_url);
    if (photo) await supabase.storage.from(PHOTO_BUCKET).remove([photo]);
    onDeleted?.();
  };

  const field = (name, label, props = {}, hint = null) => (
    <label className="ca-field">
      <span>{label}</span>
      <input
        value={form[name]}
        onChange={set(name)}
        aria-invalid={Boolean(errors[name])}
        aria-describedby={errors[name] || hint ? `${name}-note` : undefined}
        {...props}
      />
      {(errors[name] || hint) && (
        <small id={`${name}-note`} className={errors[name] ? 'ca-error' : 'ca-hint'}>
          {errors[name] || hint}
        </small>
      )}
    </label>
  );

  const liveUrl = `${site}/connect/${isNew ? form.slug || '…' : card.slug}`;

  return (
    <form className="ca-panel ca-form" onSubmit={save} noValidate>
      <div className="ca-form__head">
        <div>
          <h1>{isNew ? 'New card' : card.name}</h1>
          <p className="ca-url">{liveUrl}</p>
        </div>
        {!isNew && (
          <div className="ca-actions">
            <a className="ca-button" href={`/connect/${card.slug}`} target="_blank" rel="noreferrer">
              Open card
            </a>
            <a className="ca-button" href={`/rjs/card/${card.slug}`} target="_blank" rel="noreferrer">
              Print card
            </a>
          </div>
        )}
      </div>

      <fieldset className="ca-photo">
        <legend>Photo</legend>
        <Avatar url={form.photo_url} name={form.name} large />
        <div>
          <p className="ca-hint">A head-and-shoulders portrait. It is cropped to a square.</p>
          <div className="ca-actions">
            <button type="button" className="ca-button" onClick={() => fileInput.current?.click()} disabled={photoBusy}>
              {photoBusy ? 'Uploading…' : form.photo_url ? 'Change photo' : 'Add photo'}
            </button>
            {form.photo_url && (
              <button
                type="button"
                className="ca-text-button"
                onClick={() => setForm((current) => ({ ...current, photo_url: '' }))}
              >
                Remove photo
              </button>
            )}
          </div>
          <input ref={fileInput} type="file" accept="image/*" hidden onChange={pickPhoto} />
          {errors.photo && (
            <p className="ca-error" role="alert">
              {errors.photo}
            </p>
          )}
        </div>
      </fieldset>

      <div className="ca-grid">
        {field('name', 'Name', { autoComplete: 'off', required: true }, 'As printed, e.g. CA Joseph P.A.')}
        {isNew
          ? field(
              'slug',
              'Card link',
              { autoComplete: 'off', spellCheck: false, autoCapitalize: 'none' },
              'Goes in the QR code. It can’t be changed after the card is created.'
            )
          : (
            <div className="ca-field">
              <span>Card link</span>
              <p className="ca-fixed">/connect/{card.slug}</p>
              <small className="ca-hint">Fixed, because it may already be printed in a QR code.</small>
            </div>
          )}
        {field('role', 'Role', { autoComplete: 'off' }, 'e.g. Partner, Manager')}
        {field('qualifications', 'Qualifications', { autoComplete: 'off' }, 'Optional, e.g. FCA, DISA')}
        {field('phone', 'Phone', { type: 'tel', inputMode: 'tel', autoComplete: 'off' }, 'With country code. Leave empty to hide.')}
        <div className="ca-field">
          {form.whatsappSameAsPhone ? (
            <>
              <span>WhatsApp</span>
              <p className="ca-fixed">{form.phone || 'Same as phone'}</p>
            </>
          ) : (
            <label className="ca-field ca-field--bare">
              <span>WhatsApp</span>
              <input
                type="tel"
                inputMode="tel"
                autoComplete="off"
                value={form.whatsapp}
                onChange={set('whatsapp')}
                aria-invalid={Boolean(errors.whatsapp)}
                aria-describedby="whatsapp-note"
              />
            </label>
          )}
          <label className="ca-check">
            <input type="checkbox" checked={form.whatsappSameAsPhone} onChange={set('whatsappSameAsPhone')} />
            Same as phone
          </label>
          {(errors.whatsapp || !form.whatsappSameAsPhone) && (
            <small id="whatsapp-note" className={errors.whatsapp ? 'ca-error' : 'ca-hint'}>
              {errors.whatsapp || 'Leave empty to send WhatsApp messages to the firm’s Support Desk.'}
            </small>
          )}
        </div>
        {isAdmin ? (
          field(
            'email',
            'Email',
            { type: 'email', inputMode: 'email', autoComplete: 'off', spellCheck: false },
            `This person signs in with it to edit their card. Leave empty to show ${siteConfig.email}.`
          )
        ) : (
          <div className="ca-field">
            <span>Email</span>
            <p className="ca-fixed">{form.email}</p>
            <small className="ca-hint">You sign in with this email, so only an admin can change it.</small>
          </div>
        )}
        {field(
          'linkedin',
          'LinkedIn',
          { type: 'url', inputMode: 'url', autoComplete: 'off', spellCheck: false },
          'Full profile link. Leave empty to hide.'
        )}
        <label className="ca-field">
          <span>Office</span>
          <select value={form.office} onChange={set('office')}>
            {officeCities.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
        </label>
        {isAdmin && (
          <div className="ca-field">
            <span>Visibility</span>
            <label className="ca-check">
              <input type="checkbox" checked={form.published} onChange={set('published')} />
              Show this card
            </label>
            <small className="ca-hint">Untick to take the card offline without deleting it.</small>
          </div>
        )}
      </div>

      <div className="ca-form__foot">
        <div className="ca-actions">
          <button type="submit" className="ca-button ca-button--primary" disabled={state.status === 'saving' || photoBusy}>
            {state.status === 'saving' ? 'Saving…' : isNew ? 'Create card' : 'Save changes'}
          </button>
          {!isNew && isAdmin && (
            <button type="button" className="ca-text-button ca-danger" onClick={remove} disabled={state.status === 'saving'}>
              Delete card
            </button>
          )}
        </div>
        <p
          className={state.status === 'error' ? 'ca-error' : 'ca-status'}
          role={state.status === 'error' ? 'alert' : 'status'}
        >
          {state.message || (dirty ? 'Unsaved changes' : '')}
        </p>
      </div>
    </form>
  );
}
