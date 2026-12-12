import { useState, type FormEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { has } from '../centre';
import { BirdPhoto } from '../components/BirdPhoto';
import { nudgeDriveSync } from '../drive';
import { WeightInput } from '../components/WeightInput';
import { NumberBox } from '../components/NumberBox';
import { FoodPicker, QtyStepper } from '../components/FoodPicker';
import { defaultFeed } from '../status';
import { formatQty } from '../food';
import { aviaryLabel, compareAviaries, placeOnRoute } from '../aviary';
import { useStore } from '../store';
import { supabase } from '../supabase';
import { WEEKDAYS } from '../time';
import { TEAM_LABEL, roundNames, type Bird } from '../types';

const BLANK: Omit<Bird, 'id'> = {
  name: '',
  species: null,
  sex: null,
  photo_path: null,
  aviary_id: null,
  target_weight_min: null,
  target_weight_max: null,
  weight_unit: 'g',
  default_food: null,
  default_portion: null,
  feeds_per_day: 1,
  fast_days: [],
  care_notes: null,
  route_order: null,
  status: 'active',
  team: 'flying',
};

export function BirdEdit() {
  const { id } = useParams();
  const { birds } = useStore();
  const existing = birds.find((b) => b.id === id);
  if (id !== 'new' && !existing) return <p className="empty">Bird not found.</p>;
  // Keyed so the form resets if the bird's data arrives after the page opens
  return <BirdForm key={existing?.id ?? 'new'} existing={existing} />;
}

function BirdForm({ existing }: { existing: Bird | undefined }) {
  const navigate = useNavigate();
  const { aviaries, refresh, careSettings, birds } = useStore();
  const isNew = !existing;
  // A chick from the breeding page arrives with its aviary, species and hatch date filled in
  const [params] = useSearchParams();
  const fromHatch: Partial<Bird> = params.get('born')
    ? { species: params.get('species'), aviary_id: params.get('aviary'), came_on: params.get('born'), came_kind: 'born', team: 'aviary', name: params.get('name') ?? '' }
    : {};
  const [form, setForm] = useState<Omit<Bird, 'id'>>({ ...BLANK, ...fromHatch, ...existing });
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));
  // Kept as typed (spaces and all) while editing; tidied up on save
  const text = (v: string) => (v === '' ? null : v);
  const [badWeight, setBadWeight] = useState({ min: false, max: false });
  const usual = defaultFeed({ ...form, id: '' } as Bird);
  const minAboveMax = form.target_weight_min != null && form.target_weight_max != null && form.target_weight_min > form.target_weight_max;

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const birdId = existing?.id ?? crypto.randomUUID();
    let photo_path = form.photo_path;
    if (photo) {
      const blob = await resizeImage(photo, 800);
      photo_path = `${birdId}/${Date.now()}.jpg`;
      const up = await supabase.storage.from('bird-photos').upload(photo_path, blob, { contentType: 'image/jpeg' });
      if (up.error) {
        setBusy(false);
        return setError(`Photo upload failed: ${up.error.message}`);
      }
    }
    const left = form.left_kind && form.left_on ? { left_kind: form.left_kind, left_on: form.left_on, status: 'archived' as const } : { left_kind: null, left_on: null, left_note: null };
    const tidy = (v: string | null | undefined) => v?.trim() || null;
    const row = {
      ...form,
      ...left,
      name: form.name.trim(),
      species: tidy(form.species),
      default_food: tidy(form.default_food),
      care_notes: tidy(form.care_notes),
      scientific_name: tidy(form.scientific_name),
      ring_microchip: tidy(form.ring_microchip),
      zims_id: tidy(form.zims_id),
      local_id: tidy(form.local_id),
      microchip: tidy(form.microchip),
      rearing: tidy(form.rearing),
      birth_location: tidy(form.birth_location),
      house_number: tidy(form.house_number),
      dam: tidy(form.dam),
      sire: tidy(form.sire),
      came_from: tidy(form.came_from),
      ...(form.left_kind && form.left_on ? { left_note: tidy(form.left_note) } : {}),
      ...(has('driveSync') ? { drive_folder_url: tidy(form.drive_folder_url) } : {}),
      photo_path,
    };
    if (photo) nudgeDriveSync();
    const res = isNew ? await supabase.from('birds').insert({ id: birdId, ...row }) : await supabase.from('birds').update(row).eq('id', birdId);
    setBusy(false);
    if (res.error) return setError(res.error.code === '23505' ? 'There is already a bird with that name.' : res.error.message);
    // A new bird, or one moved to another aviary, goes next to its aviary on the round
    if (row.aviary_id && (isNew || existing?.aviary_id !== row.aviary_id)) {
      for (const c of placeOnRoute({ ...(existing ?? {}), ...row, id: birdId } as Bird, birds, aviaries))
        await supabase.from('birds').update({ route_order: c.route_order }).eq('id', c.id);
    }
    await refresh();
    // Chicks are added from the breeding page: go back there for the next one
    if (fromHatch.came_kind) navigate(-1);
    else navigate('/admin/birds');
  }

  return (
    <form onSubmit={save}>
      <h1 className="page-title">{isNew ? 'Add bird' : `Edit ${existing!.name}`}</h1>

      {existing && <BirdPhoto bird={existing} size={120} />}
      <label className="field">
        <span>Photo</span>
        <input type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
      </label>

      <label className="field">
        <span>Name</span>
        <input value={form.name} onChange={(e) => set('name', e.target.value)} required />
      </label>
      <label className="field">
        <span>Species</span>
        <input value={form.species ?? ''} onChange={(e) => set('species', text(e.target.value))} />
      </label>
      <label className="field">
        <span>Sex</span>
        <select value={form.sex ?? ''} onChange={(e) => set('sex', (e.target.value || null) as Bird['sex'])}>
          <option value="">—</option>
          <option value="M">Male</option>
          <option value="F">Female</option>
          <option value="U">Unknown</option>
        </select>
      </label>
      <label className="field">
        <span>Aviary</span>
        <select value={form.aviary_id ?? ''} onChange={(e) => set('aviary_id', e.target.value || null)}>
          <option value="">None</option>
          {[...aviaries]
            .sort(compareAviaries)
            .filter((a) => !a.archived || a.id === form.aviary_id)
            .map((a) => (
              <option key={a.id} value={a.id}>
                {aviaryLabel(a)}
              </option>
            ))}
        </select>
      </label>

      <fieldset className="panel">
        <legend>Feeding</legend>
        <FoodPicker label="Usual food" value={form.default_food ?? usual.food} onChange={(f) => set('default_food', f)} />
        <QtyStepper label="Usual amount" value={usual.qty} onChange={(n) => set('default_portion', formatQty(n))} />
        <label className="field">
          <span>Feeds per day</span>
          <NumberBox min={1} max={6} value={form.feeds_per_day} onChange={(n) => set('feeds_per_day', n)} />
        </label>
        <div className="field">
          <span>Fast days</span>
          <div className="day-picker">
            {WEEKDAYS.map((d, i) => {
              const n = i + 1;
              const on = form.fast_days.includes(n);
              return (
                <button
                  type="button"
                  key={d}
                  className={on ? 'on' : ''}
                  aria-pressed={on}
                  onClick={() => set('fast_days', on ? form.fast_days.filter((x) => x !== n) : [...form.fast_days, n].sort())}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </div>
        {roundNames(careSettings).length > 1 && (
          <div className="field">
            <span>Feeding round</span>
            <div className="segmented" role="radiogroup" aria-label="Feeding round">
              {roundNames(careSettings).map((n, i) => (
                <button type="button" key={n} role="radio" aria-checked={(form.feed_round ?? 1) === i + 1} className={(form.feed_round ?? 1) === i + 1 ? 'on' : ''} onClick={() => set('feed_round', i + 1)}>
                  {n}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="field">
          <span>Team</span>
          <div className="segmented" role="radiogroup" aria-label="Team">
            {(['flying', 'resting', 'aviary'] as const).map((value) => (
              <button type="button" key={value} role="radio" aria-checked={(form.team ?? 'flying') === value} className={(form.team ?? 'flying') === value ? 'on' : ''} onClick={() => set('team', value)}>
                {TEAM_LABEL[value]}
              </button>
            ))}
          </div>
          <small className="muted">Only the flying team is on the Weigh tab. Resting birds and aviary birds aren't weighed.</small>
        </div>
        <div className="field">
          <span>Weighed in</span>
          <div className="segmented" role="radiogroup" aria-label="Weighed in">
            {(
              [
                ['g', 'Grams'],
                ['lb_oz', 'lb / oz'],
              ] as const
            ).map(([value, label]) => (
              <button type="button" key={value} role="radio" aria-checked={form.weight_unit === value} className={form.weight_unit === value ? 'on' : ''} onClick={() => set('weight_unit', value)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {/* Keyed on the unit so the boxes redraw in the new unit; the stored grams don't change */}
        <WeightInput
          key={`min-${form.weight_unit}`}
          label="Target min"
          unit={form.weight_unit}
          grams={form.target_weight_min}
          onChange={(g, invalid) => {
            set('target_weight_min', g);
            setBadWeight((b) => ({ ...b, min: invalid }));
          }}
        />
        <WeightInput
          key={`max-${form.weight_unit}`}
          label="Target max"
          unit={form.weight_unit}
          grams={form.target_weight_max}
          onChange={(g, invalid) => {
            set('target_weight_max', g);
            setBadWeight((b) => ({ ...b, max: invalid }));
          }}
        />
        {(badWeight.min || badWeight.max) && <p className="warn">Check the target weights.</p>}
        {minAboveMax && <p className="warn">Target min is bigger than target max.</p>}
      </fieldset>

      <label className="field">
        <span>Standing care notes</span>
        <textarea rows={3} value={form.care_notes ?? ''} onChange={(e) => set('care_notes', text(e.target.value))} />
      </label>
      {has('driveSync') && (
        <label className="field">
          <span>Google Drive folder link (optional)</span>
          <input type="url" value={form.drive_folder_url ?? ''} onChange={(e) => set('drive_folder_url', text(e.target.value))} placeholder="https://drive.google.com/drive/folders/…" />
        </label>
      )}

      <fieldset className="bird-records">
        <legend>Records (ZIMS and the stock list)</legend>
        <label className="field">
          <span>Scientific name</span>
          <input value={form.scientific_name ?? ''} onChange={(e) => set('scientific_name', text(e.target.value))} placeholder="e.g. Polemaetus bellicosus" />
        </label>
        <div className="field-row">
          <label className="field">
            <span>Ring</span>
            <input value={form.ring_microchip ?? ''} onChange={(e) => set('ring_microchip', text(e.target.value))} />
          </label>
          <label className="field">
            <span>Microchip</span>
            <input value={form.microchip ?? ''} onChange={(e) => set('microchip', text(e.target.value))} inputMode="numeric" />
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span>ZIMS GAN</span>
            <input value={form.zims_id ?? ''} onChange={(e) => set('zims_id', text(e.target.value))} placeholder="e.g. DRS16-00037" />
          </label>
          <label className="field">
            <span>Local ID</span>
            <input value={form.local_id ?? ''} onChange={(e) => set('local_id', text(e.target.value))} />
          </label>
        </div>
        <label className="field">
          <span>House number (regional / national ID)</span>
          <input value={form.house_number ?? ''} onChange={(e) => set('house_number', text(e.target.value))} placeholder="e.g. 547204/01" />
        </label>
        <div className="field">
          <span>Bred</span>
          <div className="segmented" role="radiogroup" aria-label="Captive or wild bred">
            {(
              [
                ['captive', 'Captive bred'],
                ['wild', 'Wild'],
              ] as const
            ).map(([value, label]) => (
              <button type="button" key={value} role="radio" aria-checked={form.birth_type === value} className={form.birth_type === value ? 'on' : ''} onClick={() => set('birth_type', form.birth_type === value ? null : value)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="field-row">
          <label className="field">
            <span>Rearing</span>
            <input value={form.rearing ?? ''} onChange={(e) => set('rearing', text(e.target.value))} placeholder="Parent, hand…" />
          </label>
          <label className="field">
            <span>Hatched at</span>
            <input value={form.birth_location ?? ''} onChange={(e) => set('birth_location', text(e.target.value))} />
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span>Dam (mother)</span>
            <input value={form.dam ?? ''} onChange={(e) => set('dam', text(e.target.value))} />
          </label>
          <label className="field">
            <span>Sire (father)</span>
            <input value={form.sire ?? ''} onChange={(e) => set('sire', text(e.target.value))} />
          </label>
        </div>

        <div className="field">
          <span>Came into the collection</span>
          <div className="segmented" role="radiogroup" aria-label="How it came in">
            {(
              [
                ['arrived', 'Arrived'],
                ['born', 'Hatched here'],
              ] as const
            ).map(([value, label]) => (
              <button type="button" key={value} role="radio" aria-checked={form.came_kind === value} className={form.came_kind === value ? 'on' : ''} onClick={() => set('came_kind', form.came_kind === value ? null : value)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="field-row">
          <label className="field">
            <span>Date</span>
            <input type="date" value={form.came_on ?? ''} onChange={(e) => set('came_on', e.target.value || null)} />
          </label>
          {form.came_kind !== 'born' && (
            <label className="field">
              <span>From</span>
              <input value={form.came_from ?? ''} onChange={(e) => set('came_from', text(e.target.value))} placeholder="Where it came from" />
            </label>
          )}
        </div>
        <small className="muted">Leave the date empty if it's been here a long time: it then counts as here all year on the stock list.</small>

        <div className="field">
          <span>Left the collection</span>
          <div className="segmented" role="radiogroup" aria-label="How it left">
            {(
              [
                ['died', 'Died'],
                ['departed', 'Departed'],
              ] as const
            ).map(([value, label]) => (
              <button type="button" key={value} role="radio" aria-checked={form.left_kind === value} className={form.left_kind === value ? 'on' : ''} onClick={() => set('left_kind', form.left_kind === value ? null : value)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {form.left_kind && (
          <div className="field-row">
            <label className="field">
              <span>Date</span>
              <input type="date" value={form.left_on ?? ''} onChange={(e) => set('left_on', e.target.value || null)} required />
            </label>
            <label className="field">
              <span>{form.left_kind === 'died' ? 'Cause' : 'Where to'}</span>
              <input value={form.left_note ?? ''} onChange={(e) => set('left_note', text(e.target.value))} />
            </label>
          </div>
        )}
        {form.left_kind && <small className="muted">Saving takes the bird off the rounds; its records are kept and it stays on this year's stock list.</small>}
      </fieldset>

      <label className="check">
        <input type="checkbox" checked={form.status === 'archived'} onChange={(e) => set('status', e.target.checked ? 'archived' : 'active')} />
        <span>Archived (hidden from feeding round, history kept)</span>
      </label>

      {error && <p className="warn">{error}</p>}
      <button className="btn btn-primary btn-xl" disabled={busy || badWeight.min || badWeight.max || minAboveMax}>
        {busy ? 'Saving…' : 'Save'}
      </button>
    </form>
  );
}

async function resizeImage(file: File, max: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('resize failed'))), 'image/jpeg', 0.85));
}
