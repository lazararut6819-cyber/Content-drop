-- ContentDrop database schema for Supabase (Postgres)
-- Copy and run this in the Supabase SQL Editor

-- User profiles (extends built-in auth.users)
create table public.profiles (
  id uuid references auth.users(id) primary key,
  email text unique not null,
  created_at timestamptz default now(),
  plan text default 'free' check (plan in ('free', 'pro')),
  stripe_customer_id text,
  stripe_subscription_id text,
  subscription_status text default 'inactive',
  free_ideas_used_today int default 0,
  free_ideas_reset_at date default current_date
);

-- History of generated ideas
create table public.ideas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) not null,
  niche text not null,
  idea_text text not null,
  created_at timestamptz default now(),
  exported boolean default false
);

-- Indexes for fast analytics queries
create index idx_ideas_user_id on public.ideas(user_id);
create index idx_ideas_created_at on public.ideas(created_at);
create index idx_profiles_plan on public.profiles(plan);

-- Row Level Security (required for production)
alter table public.profiles enable row level security;
alter table public.ideas enable row level security;

create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id);

create policy "Users can view own ideas"
  on public.ideas for select
  using (auth.uid() = user_id);

create policy "Users can insert own ideas"
  on public.ideas for insert
  with check (auth.uid() = user_id);

-- Auto-create profile on signup
create function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email);
  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
