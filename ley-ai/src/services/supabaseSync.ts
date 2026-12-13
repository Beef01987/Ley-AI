import type { ChatMessage, ChatSession, NovaConfig } from '../types/nova'
import { supabase } from './supabaseClient'

export async function fetchUserConfig(
  userId: string,
  fallback: NovaConfig
): Promise<NovaConfig> {
  if (!supabase) return fallback

  const { data, error } = await supabase
    .from('nova_configs')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle()

  if (error || !data) return fallback

  return {
    assistantName: data.assistant_name ?? fallback.assistantName,
    personalityPrompt: data.personality_prompt ?? fallback.personalityPrompt,
    memoryEnabled: data.memory_enabled ?? fallback.memoryEnabled,
    customMemoryNotes: data.custom_memory_notes ?? fallback.customMemoryNotes,
    temperature:
      typeof data.temperature === 'number'
        ? data.temperature
        : fallback.temperature,
  }
}

export async function upsertUserConfig(
  userId: string,
  config: NovaConfig
): Promise<void> {
  if (!supabase) return

  await supabase.from('nova_configs').upsert({
    user_id: userId,
    assistant_name: config.assistantName,
    personality_prompt: config.personalityPrompt,
    memory_enabled: config.memoryEnabled,
    custom_memory_notes: config.customMemoryNotes,
    temperature: config.temperature,
    updated_at: new Date().toISOString(),
  })
}

export async function fetchUserSessions(userId: string): Promise<ChatSession[]> {
  if (!supabase) return []

  const { data: sessionRows, error: sessionErr } = await supabase
    .from('chat_sessions')
    .select('id, title, updated_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })

  if (sessionErr || !sessionRows || sessionRows.length === 0) return []

  const sessionIds = sessionRows.map((s) => s.id)
  const { data: messageRows } = await supabase
    .from('chat_messages')
    .select('id, session_id, role, content, model_used, created_at')
    .in('session_id', sessionIds)
    .order('created_at', { ascending: true })

  const messagesBySession = new Map<string, ChatMessage[]>()
  for (const row of messageRows ?? []) {
    const list = messagesBySession.get(row.session_id) ?? []
    list.push({
      id: row.id,
      role: row.role,
      content: row.content,
      timestamp: row.created_at,
      modelUsed: row.model_used ?? undefined,
    })
    messagesBySession.set(row.session_id, list)
  }

  return sessionRows.map((s) => ({
    id: s.id,
    title: s.title,
    updatedAt: s.updated_at,
    messages: messagesBySession.get(s.id) ?? [],
  }))
}

export async function createCloudSession(params: {
  id: string
  userId: string
  title: string
  updatedAt: string
}): Promise<void> {
  if (!supabase) return

  await supabase.from('chat_sessions').insert({
    id: params.id,
    user_id: params.userId,
    title: params.title,
    updated_at: params.updatedAt,
  })
}

export async function insertCloudMessage(params: {
  id: string
  sessionId: string
  userId: string
  message: ChatMessage
}): Promise<void> {
  if (!supabase) return

  await supabase.from('chat_messages').insert({
    id: params.id,
    session_id: params.sessionId,
    user_id: params.userId,
    role: params.message.role,
    content: params.message.content,
    model_used: params.message.modelUsed ?? null,
    created_at: params.message.timestamp,
  })

  await supabase
    .from('chat_sessions')
    .update({ updated_at: params.message.timestamp })
    .eq('id', params.sessionId)
}

export async function deleteCloudSession(sessionId: string): Promise<void> {
  if (!supabase) return

  await supabase.from('chat_sessions').delete().eq('id', sessionId)
}