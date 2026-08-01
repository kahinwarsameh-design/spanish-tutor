-- Flashcards: words the learner is curious about / trying to learn.
-- Fully separate from vocab_entries (the tutor's approved vocabulary).
-- A card only crosses over when the learner explicitly promotes it.

create table public.flashcards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  english text not null,
  spanish text not null,
  part_of_speech text,
  usage_note text,
  example_sentence text,
  -- word → english gloss map for tap-to-translate in the example
  example_glosses jsonb not null default '{}',
  -- example words the learner doesn't know yet (tappable "+ add" targets)
  example_unknown jsonb not null default '[]',
  -- Leitner box 1-5; higher box = longer review interval
  box int not null default 1 check (box between 1 and 5),
  due_at timestamptz not null default now(),
  times_reviewed int not null default 0,
  times_correct int not null default 0,
  last_reviewed_at timestamptz,
  status text not null default 'learning' check (status in ('learning', 'promoted')),
  created_at timestamptz not null default now(),
  unique (user_id, spanish, english)
);

create index flashcards_user_due_idx on public.flashcards (user_id, status, due_at);

alter table public.flashcards enable row level security;

create policy "own flashcards" on public.flashcards
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
