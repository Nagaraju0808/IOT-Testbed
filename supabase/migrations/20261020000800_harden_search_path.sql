-- =====================================================================
-- 0008 Hardening (Supabase security advisor 0011): pin search_path on
-- every remaining function so a caller cannot redirect unqualified
-- names to objects in another schema.
--
-- Advisor notices that are intentional and left as they are:
--   * code_counters has RLS but no policies: internal table, only the
--     SECURITY DEFINER next_code() touches it.
--   * is_team_member() and log_event() are SECURITY DEFINER and callable
--     by signed-in users: the first only reports the caller's own
--     membership, the second rejects non-members.
-- =====================================================================
alter function public.tg_settings_meta() set search_path = public;
alter function public.jsonb_diff(jsonb, jsonb) set search_path = public;
alter function public.tg_team_limit() set search_path = public;
alter function public.tg_clear_change_reason() set search_path = public;
alter function public.tg_audit_guard() set search_path = public;
alter function public.purge_audit_before(timestamptz) set search_path = public;
alter function public.tg_report_status() set search_path = public;
alter function public.tg_clock_status() set search_path = public;
alter function public.tg_backup_verify() set search_path = public;
alter function public.restore_mode() set search_path = public;
