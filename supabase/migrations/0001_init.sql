-- Spanish Tutor MVP — initial schema
-- All user data is protected by row-level security: each row belongs to auth.uid().

-- ============================================================
-- Profiles & preferences
-- ============================================================

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);

create table public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  glue_level text not null default 'absolute_beginner'
    check (glue_level in ('absolute_beginner', 'a1', 'a2', 'b1')),
  default_strictness text not null default 'locked'
    check (default_strictness in ('locked', 'comfortable', 'growth', 'challenge')),
  spanish_variety text not null default 'castilian'
    check (spanish_variety in ('castilian', 'latin_american')),
  session_checkin_enabled boolean not null default true,
  show_translations boolean not null default true,
  tts_voice text not null default 'nova',
  tts_speed real not null default 1.0,
  hands_free_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Auto-create profile + preferences on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)));
  insert into public.user_preferences (user_id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- Topics
-- ============================================================

create table public.topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

-- ============================================================
-- Vocabulary
-- ============================================================

create table public.vocab_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  language text not null default 'es',
  spanish text not null,
  -- normalized_spanish is set by the app (lowercased, trimmed, punctuation stripped, accents kept)
  normalized_spanish text not null,
  english text not null default '',
  entry_type text not null default 'word'
    check (entry_type in ('word', 'phrase', 'sentence', 'verb', 'verb_form', 'grammar', 'expression', 'filler')),
  lemma text,
  example_sentence text,
  topic_id uuid references public.topics (id) on delete set null,
  grammar_tag text,
  comprehension_score int not null default 30 check (comprehension_score between 0 and 100),
  speaking_score int not null default 10 check (speaking_score between 0 and 100),
  status text not null default 'learning'
    check (status in ('active', 'passive', 'learning', 'mastered', 'paused')),
  allowed_in_tutor_speech boolean not null default true,
  -- If true, the validator may accept regular inflections of the lemma
  -- even when the exact form was not recorded. Default false: knowing an
  -- infinitive does NOT unlock its conjugations.
  allow_related_forms boolean not null default false,
  date_learned date,
  last_practiced_at timestamptz,
  times_heard int not null default 0,
  times_understood int not null default 0,
  times_used_correctly int not null default 0,
  times_used_incorrectly int not null default 0,
  times_explanation_requested int not null default 0,
  source text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, normalized_spanish, entry_type)
);

create index vocab_entries_user_idx on public.vocab_entries (user_id);
create index vocab_entries_topic_idx on public.vocab_entries (topic_id);
create index vocab_entries_norm_idx on public.vocab_entries (user_id, normalized_spanish);
create index vocab_entries_practice_idx on public.vocab_entries (user_id, last_practiced_at);

-- Exact known forms (conjugations, plurals, gender variants) per entry.
-- is_generated marks forms expanded by rule (plural/gender) rather than
-- explicitly entered by the learner.
create table public.vocab_forms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  entry_id uuid not null references public.vocab_entries (id) on delete cascade,
  form text not null,
  form_normalized text not null,
  tense text,
  confidence int not null default 50 check (confidence between 0 and 100),
  is_generated boolean not null default false,
  created_at timestamptz not null default now(),
  unique (entry_id, form_normalized)
);

create index vocab_forms_user_norm_idx on public.vocab_forms (user_id, form_normalized);

-- ============================================================
-- Grammar-glue (filler) vocabulary — editable per user, seeded from
-- code-defined defaults for the chosen level on first use.
-- ============================================================

create table public.filler_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  level text not null check (level in ('absolute_beginner', 'a1', 'a2', 'b1')),
  name text not null,
  created_at timestamptz not null default now(),
  unique (user_id, level)
);

create table public.filler_words (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  set_id uuid not null references public.filler_sets (id) on delete cascade,
  word text not null,
  word_normalized text not null,
  category text not null
    check (category in ('article', 'pronoun', 'conjunction', 'preposition', 'question_word', 'verb_form', 'adverb', 'filler', 'number', 'other')),
  lemma text,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  unique (set_id, word_normalized)
);

create index filler_words_user_idx on public.filler_words (user_id, word_normalized);

-- ============================================================
-- Conversations
-- ============================================================

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  mode text not null default 'controlled'
    check (mode in ('controlled', 'review', 'scenario')),
  scenario text,
  strictness text not null default 'locked'
    check (strictness in ('locked', 'comfortable', 'growth', 'challenge')),
  topic text,
  status text not null default 'active'
    check (status in ('active', 'completed', 'abandoned')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  duration_seconds int,
  -- Computed summary written at session end (words practiced, corrections, recommendations…)
  summary jsonb,
  created_at timestamptz not null default now()
);

create index sessions_user_idx on public.sessions (user_id, started_at desc);

create table public.turns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid not null references public.sessions (id) on delete cascade,
  turn_index int not null,
  role text not null check (role in ('user', 'tutor')),
  spanish_text text not null default '',
  english_text text,
  is_explanation boolean not null default false,
  -- Validation result for tutor turns: tokens, familiarity %, attempts used
  validation jsonb,
  created_at timestamptz not null default now(),
  unique (session_id, turn_index)
);

create index turns_session_idx on public.turns (session_id, turn_index);

-- One row per (word × event) occurrence during a session; drives scoring.
create table public.practice_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid references public.sessions (id) on delete cascade,
  entry_id uuid references public.vocab_entries (id) on delete cascade,
  form text,
  event_type text not null
    check (event_type in ('heard', 'understood', 'used_correctly', 'used_incorrectly', 'corrected', 'explanation_requested', 'introduced', 'unknown_attempted')),
  created_at timestamptz not null default now()
);

create index practice_events_user_idx on public.practice_events (user_id, created_at desc);
create index practice_events_entry_idx on public.practice_events (entry_id);
create index practice_events_session_idx on public.practice_events (session_id);

-- Debug log of tutor responses rejected by the validator.
create table public.generation_failures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid references public.sessions (id) on delete cascade,
  proposed_text text not null,
  unknown_tokens jsonb not null default '[]',
  reason text not null,
  attempt int not null default 1,
  created_at timestamptz not null default now()
);

create index generation_failures_user_idx on public.generation_failures (user_id, created_at desc);

-- ============================================================
-- Imports
-- ============================================================

create table public.imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  filename text not null,
  file_type text not null check (file_type in ('csv', 'xlsx')),
  total_rows int not null default 0,
  imported_rows int not null default 0,
  merged_rows int not null default 0,
  skipped_rows int not null default 0,
  error_rows int not null default 0,
  status text not null default 'completed'
    check (status in ('completed', 'failed')),
  created_at timestamptz not null default now()
);

create table public.import_rows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  import_id uuid not null references public.imports (id) on delete cascade,
  row_number int not null,
  raw jsonb not null,
  outcome text not null
    check (outcome in ('imported', 'merged', 'overwritten', 'skipped', 'error')),
  error text,
  created_at timestamptz not null default now()
);

create index import_rows_import_idx on public.import_rows (import_id);

-- ============================================================
-- Row-level security: every table only accessible to its owner.
-- ============================================================

alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.topics enable row level security;
alter table public.vocab_entries enable row level security;
alter table public.vocab_forms enable row level security;
alter table public.filler_sets enable row level security;
alter table public.filler_words enable row level security;
alter table public.sessions enable row level security;
alter table public.turns enable row level security;
alter table public.practice_events enable row level security;
alter table public.generation_failures enable row level security;
alter table public.imports enable row level security;
alter table public.import_rows enable row level security;

create policy "own profile" on public.profiles
  for all using (id = auth.uid()) with check (id = auth.uid());

create policy "own preferences" on public.user_preferences
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own topics" on public.topics
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own vocab" on public.vocab_entries
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own forms" on public.vocab_forms
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own filler sets" on public.filler_sets
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own filler words" on public.filler_words
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own sessions" on public.sessions
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own turns" on public.turns
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own practice events" on public.practice_events
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own generation failures" on public.generation_failures
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own imports" on public.imports
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own import rows" on public.import_rows
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- updated_at maintenance
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger vocab_entries_touch before update on public.vocab_entries
  for each row execute function public.touch_updated_at();

create trigger user_preferences_touch before update on public.user_preferences
  for each row execute function public.touch_updated_at();
