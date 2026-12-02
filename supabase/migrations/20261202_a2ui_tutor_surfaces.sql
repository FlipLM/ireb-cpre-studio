alter table public.user_ai_explanations
  add column if not exists a2ui_messages jsonb;
