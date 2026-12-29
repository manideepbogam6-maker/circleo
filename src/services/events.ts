import { requireSupabase } from '@/lib/supabase';
import type { Database } from '@/types/database';

export type RsvpStatus = Database['public']['Enums']['rsvp_status'];

export interface EventSummary {
  id: string;
  circle_id: string;
  circle_name: string;
  created_by: string;
  creator_display_name: string;
  title: string;
  description: string | null;
  location: string | null;
  starts_at: string;
  ends_at: string | null;
  going_count: number;
  maybe_count: number;
  not_going_count: number;
  my_rsvp: RsvpStatus | null;
  created_at: string;
}

export interface PollOptionResult {
  id: string;
  label: string;
  vote_count: number;
  voted_by_me: boolean;
}

export interface PollSummary {
  id: string;
  circle_id: string;
  circle_name: string;
  created_by: string;
  question: string;
  closes_at: string | null;
  allow_multiple: boolean;
  total_votes: number;
  options: PollOptionResult[];
  created_at: string;
}

export async function listEvents(circleId?: string | null): Promise<EventSummary[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('list_events_with_summary', {
    p_circle_id: circleId ?? undefined,
  });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    ...r,
    going_count: Number(r.going_count ?? 0),
    maybe_count: Number(r.maybe_count ?? 0),
    not_going_count: Number(r.not_going_count ?? 0),
  }));
}

export async function createEvent(params: {
  circleId: string;
  createdBy: string;
  title: string;
  description?: string;
  location?: string;
  startsAtIso: string;
  endsAtIso?: string;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('events').insert({
    circle_id: params.circleId,
    created_by: params.createdBy,
    title: params.title.trim(),
    description: params.description?.trim() || null,
    location: params.location?.trim() || null,
    starts_at: params.startsAtIso,
    ends_at: params.endsAtIso || null,
  });
  if (error) throw error;
}

export async function rsvpEvent(params: {
  eventId: string;
  userId: string;
  status: RsvpStatus;
}): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('event_rsvps').upsert(
    { event_id: params.eventId, user_id: params.userId, status: params.status },
    { onConflict: 'event_id,user_id' }
  );
  if (error) throw error;
}

export async function sendEventReminder(eventId: string): Promise<number> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('send_event_reminder', {
    p_event_id: eventId,
  });
  if (error) throw error;
  return Number(data ?? 0);
}

export async function listPolls(circleId?: string | null): Promise<PollSummary[]> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('list_polls_with_results', {
    p_circle_id: circleId ?? undefined,
  });
  if (error) throw error;
  return (data ?? []).map((r) => ({
    ...r,
    total_votes: Number(r.total_votes ?? 0),
    options: Array.isArray(r.options) ? (r.options as unknown as PollOptionResult[]) : [],
  }));
}

export async function createPoll(params: {
  circleId: string;
  createdBy: string;
  question: string;
  options: string[];
  allowMultiple?: boolean;
  closesAtIso?: string;
}): Promise<void> {
  const client = requireSupabase();
  const { data: poll, error } = await client
    .from('polls')
    .insert({
      circle_id: params.circleId,
      created_by: params.createdBy,
      question: params.question.trim(),
      allow_multiple: params.allowMultiple ?? false,
      closes_at: params.closesAtIso || null,
    })
    .select('id')
    .single();
  if (error) throw error;

  const cleanOptions = params.options.map((o) => o.trim()).filter(Boolean);
  const { error: optErr } = await client.from('poll_options').insert(
    cleanOptions.map((label, idx) => ({ poll_id: poll.id, label, sort_order: idx }))
  );
  if (optErr) throw optErr;
}

export async function castPollVote(pollId: string, optionId: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.rpc('cast_poll_vote', {
    p_poll_id: pollId,
    p_option_id: optionId,
  });
  if (error) throw error;
}
