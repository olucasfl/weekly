/**
 * Os acessos a dados, num lugar só.
 *
 * Toda chave sai de `queryKeys.ts` (E1) e toda invalidação sai dos grupos de lá — era
 * exatamente a invalidação feita à mão em cada tela que produzia os bugs de cache da
 * §1.5 ("editar evento em /eventos não atualiza a Semana").
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { api } from './api';
import { invalidationGroups, qk } from './queryKeys';
import type { AgendaInvite, AgendaLogEntry, AgendaMember, AgendaRole, AgendaSummary, Category, Dashboard, Goal, HolidayCity, HolidayPlace, Integration, Item, Occurrence, Profile } from './types';
import { weekEndISO } from './date';
import { agendaParam, currentAgenda, useAgendaFilter } from '../store/agendaFilter';

/* ─── leitura ─────────────────────────────────────────────────────────────── */

export function useWeek(weekStart: string) {
  const agenda = useAgendaFilter((s) => s.agenda);
  return useQuery<Occurrence[]>({
    queryKey: qk.week.one(weekStart, agenda),
    queryFn: () => api(`/week?start=${weekStart}${agendaParam(agenda)}`),
  });
}

/** B1: o mês inteiro num request só, em vez de um por semana. */
export function useRange(from: string, to: string, enabled = true) {
  const agenda = useAgendaFilter((s) => s.agenda);
  return useQuery<Occurrence[]>({
    queryKey: qk.week.range(from, to, agenda),
    queryFn: () => api(`/week?from=${from}&to=${to}${agendaParam(agenda)}`),
    enabled,
  });
}

export function useItems(scope: 'all' | 'recurring' | 'scheduled' = 'all', enabled = true) {
  const agenda = useAgendaFilter((s) => s.agenda);
  return useQuery<Item[]>({
    queryKey: qk.tasks.list(scope, false, agenda),
    queryFn: () => api((scope === 'all' ? '/tasks' : `/tasks?type=${scope}`) + agendaParam(agenda, scope === 'all')),
    enabled,
  });
}

export function useCategories(enabled = true) {
  return useQuery<Category[]>({
    queryKey: qk.categories.list(),
    queryFn: () => api('/categories'),
    enabled,
  });
}

export function useGoals(weekStart: string) {
  const agenda = useAgendaFilter((s) => s.agenda);
  return useQuery<Goal[]>({
    queryKey: qk.goals.list(weekStart, agenda),
    queryFn: () => api(`/goals?weekStart=${weekStart}${agendaParam(agenda)}`),
  });
}

export function useDashboard(weekStart: string) {
  return useQuery<Dashboard>({
    queryKey: qk.dashboard.one(weekStart),
    queryFn: () => api(`/dashboard?start=${weekStart}`),
  });
}

export function useProfile() {
  return useQuery<Profile>({
    queryKey: qk.profile.me(),
    queryFn: () => api('/auth/me'),
    staleTime: 60_000,
  });
}

export function useNote(date: string, enabled = true) {
  return useQuery<{ date: string; content: string }>({
    queryKey: qk.notes.one(date),
    queryFn: () => api(`/notes?date=${date}`),
    enabled,
  });
}

/* ─── invalidação ─────────────────────────────────────────────────────────── */

export function useInvalidate() {
  const qc = useQueryClient();
  return (keys: readonly QueryKey[]) => {
    for (const key of keys) qc.invalidateQueries({ queryKey: key });
  };
}

/* ─── escrita ─────────────────────────────────────────────────────────────── */

/**
 * Marcar feito, com atualização otimista.
 *
 * Regra 5 do §7.3: a interface responde em menos de 100ms e o servidor confirma
 * depois. Se der erro, o estado volta e um toast conta — nunca um check que fica
 * "pensando".
 */
export function useToggleDone(weekStart: string, onError: (msg: string) => void) {
  const qc = useQueryClient();
  const key = qk.week.one(weekStart, currentAgenda());

  return useMutation({
    mutationFn: (v: { taskId: string; date: string; done: boolean }) =>
      api('/completions', { method: 'PUT', body: JSON.stringify(v) }),
    onMutate: async ({ taskId, date, done }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<Occurrence[]>(key);
      qc.setQueryData<Occurrence[]>(key, (old) =>
        old?.map((o) => (o.taskId === taskId && o.date === date
          ? { ...o, done, steps: o.steps?.map((s) => ({ ...s, done })) }
          : o)) ?? []);
      return { prev };
    },
    onError: (err, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      onError(err instanceof Error ? err.message : 'Não deu para salvar. O check voltou.');
    },
    onSettled: () => {
      for (const k of invalidationGroups.occurrenceChanged(weekStart)) {
        qc.invalidateQueries({ queryKey: k });
      }
    },
  });
}

export function useToggleStep(weekStart: string, onError: (msg: string) => void) {
  const qc = useQueryClient();
  const key = qk.week.one(weekStart, currentAgenda());

  return useMutation({
    mutationFn: (v: { taskId: string; stepId: string; date: string; done: boolean }) =>
      api(`/tasks/${v.taskId}/steps/${v.stepId}/completion`, {
        method: 'PUT',
        body: JSON.stringify({ date: v.date, done: v.done }),
      }),
    onMutate: async ({ taskId, stepId, date, done }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<Occurrence[]>(key);
      qc.setQueryData<Occurrence[]>(key, (old) => old?.map((o) => {
        if (o.taskId !== taskId || o.date !== date || !o.steps) return o;
        const steps = o.steps.map((s) => (s.id === stepId ? { ...s, done } : s));
        return { ...o, steps, done: steps.every((s) => s.done) };
      }) ?? []);
      return { prev };
    },
    onError: (err, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      onError(err instanceof Error ? err.message : 'Não deu para marcar a etapa.');
    },
    onSettled: () => {
      for (const k of invalidationGroups.occurrenceChanged(weekStart)) {
        qc.invalidateQueries({ queryKey: k });
      }
    },
  });
}

/**
 * Marcar ou desmarcar o dia inteiro.
 *
 * Item com checklist não passa por `PUT /completions` direto — o backend exige as
 * etapas concluídas antes. Então para marcar, marca cada etapa.
 */
export function useBulkDone(weekStart: string, onError: (msg: string) => void) {
  const qc = useQueryClient();
  const key = qk.week.one(weekStart, currentAgenda());

  return useMutation({
    mutationFn: ({ items, date, done }: { items: Occurrence[]; date: string; done: boolean }) =>
      Promise.all(items.map((item) => (
        done && item.steps && item.steps.length > 0
          ? Promise.all(item.steps.map((s) => api(
            `/tasks/${item.taskId}/steps/${s.id}/completion`,
            { method: 'PUT', body: JSON.stringify({ date, done: true }) },
          )))
          : api('/completions', {
            method: 'PUT',
            body: JSON.stringify({ taskId: item.taskId, date, done }),
          })
      ))),
    onMutate: async ({ items, date, done }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<Occurrence[]>(key);
      const ids = new Set(items.map((i) => i.taskId));
      qc.setQueryData<Occurrence[]>(key, (old) => old?.map((o) => (
        ids.has(o.taskId) && o.date === date
          ? { ...o, done, steps: o.steps?.map((s) => ({ ...s, done })) }
          : o
      )) ?? []);
      return { prev };
    },
    onError: (err, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      onError(err instanceof Error ? err.message : 'Não deu para salvar. Tudo voltou.');
    },
    onSettled: () => {
      for (const k of invalidationGroups.occurrenceChanged(weekStart)) {
        qc.invalidateQueries({ queryKey: k });
      }
    },
  });
}

/** Pular (ou despular) uma ocorrência. É também o "só este dia" do diálogo de escopo. */
export function useSkip(weekStart: string, onError: (msg: string) => void) {
  const qc = useQueryClient();
  const key = qk.week.one(weekStart, currentAgenda());

  return useMutation({
    mutationFn: (v: { taskId: string; date: string; skipped: boolean }) =>
      api('/completions', { method: 'PATCH', body: JSON.stringify(v) }),
    onMutate: async ({ taskId, date, skipped }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<Occurrence[]>(key);
      if (skipped) {
        qc.setQueryData<Occurrence[]>(key, (old) =>
          old?.filter((o) => !(o.taskId === taskId && o.date === date)) ?? []);
      }
      return { prev };
    },
    onError: (err, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      onError(err instanceof Error ? err.message : 'Não deu para remover.');
    },
    onSettled: () => {
      for (const k of invalidationGroups.occurrenceChanged(weekStart)) {
        qc.invalidateQueries({ queryKey: k });
      }
    },
  });
}

export function useSaveItem(onError: (msg: string) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: unknown }) => api(
      id ? `/tasks/${id}` : '/tasks',
      { method: id ? 'PATCH' : 'POST', body: JSON.stringify(body) },
    ),
    onError: (err) => onError(err instanceof Error ? err.message : 'Não deu para salvar.'),
    onSuccess: () => {
      for (const k of invalidationGroups.itemChanged()) qc.invalidateQueries({ queryKey: k });
    },
  });
}

/** F11: apagar com escopo. `date` é a ocorrência em que a pessoa clicou. */
export function useDeleteItem(onError: (msg: string) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, scope, date }: { id: string; scope: 'one' | 'forward' | 'all'; date?: string }) =>
      api(`/tasks/${id}?scope=${scope}${date ? `&date=${date}` : ''}`, { method: 'DELETE' }),
    onError: (err) => onError(err instanceof Error ? err.message : 'Não deu para apagar.'),
    onSuccess: () => {
      for (const k of invalidationGroups.itemChanged()) qc.invalidateQueries({ queryKey: k });
    },
  });
}

/** Põe uma rotina existente num dia avulso. */
export function useAddExtraDay(onError: (msg: string) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, date }: { id: string; date: string }) =>
      api(`/tasks/${id}/extra-days`, { method: 'POST', body: JSON.stringify({ date }) }),
    onError: (err) => onError(err instanceof Error ? err.message : 'Não deu para adicionar.'),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.week.all });
      qc.invalidateQueries({ queryKey: qk.dashboard.all });
    },
  });
}

export function useSaveNote(date: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (content: string) =>
      api('/notes', { method: 'PUT', body: JSON.stringify({ date, content }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.notes.one(date) }),
  });
}

/* ─── categorias ──────────────────────────────────────────────────────────── */

export function useSaveCategory(onError: (msg: string) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name, color }: { id?: string; name: string; color: string }) => api(
      id ? `/categories/${id}` : '/categories',
      { method: id ? 'PATCH' : 'POST', body: JSON.stringify({ name, color }) },
    ),
    onError: (err) => onError(err instanceof Error ? err.message : 'Não deu para salvar.'),
    onSuccess: () => {
      for (const k of invalidationGroups.categoryChanged()) qc.invalidateQueries({ queryKey: k });
    },
  });
}

export function useDeleteCategory(onError: (msg: string) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/categories/${id}`, { method: 'DELETE' }),
    onError: (err) => onError(err instanceof Error ? err.message : 'Não deu para apagar.'),
    onSuccess: () => {
      for (const k of invalidationGroups.categoryChanged()) qc.invalidateQueries({ queryKey: k });
    },
  });
}

/* ─── metas ───────────────────────────────────────────────────────────────── */

export function useSaveGoal(weekStart: string, onError: (msg: string) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: {
      id?: string; title: string; target: number;
      weekStart?: string | null; categoryId?: string | null; agendaId?: string | null;
    }) => api(id ? `/goals/${id}` : '/goals', {
      method: id ? 'PATCH' : 'POST',
      body: JSON.stringify(body),
    }),
    onError: (err) => onError(err instanceof Error ? err.message : 'Não deu para salvar a meta.'),
    onSuccess: () => {
      for (const k of invalidationGroups.goalChanged(weekStart)) qc.invalidateQueries({ queryKey: k });
    },
  });
}

export function useDeleteGoal(weekStart: string, onError: (msg: string) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/goals/${id}`, { method: 'DELETE' }),
    onError: (err) => onError(err instanceof Error ? err.message : 'Não deu para apagar a meta.'),
    onSuccess: () => {
      for (const k of invalidationGroups.goalChanged(weekStart)) qc.invalidateQueries({ queryKey: k });
    },
  });
}

export function useGoalProgress(weekStart: string, onError: (msg: string) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, count }: { id: string; count: number }) =>
      api(`/goals/${id}/progress`, { method: 'PUT', body: JSON.stringify({ weekStart, count }) }),
    onError: (err) => onError(err instanceof Error ? err.message : 'Não deu para contar.'),
    onSuccess: () => {
      for (const k of invalidationGroups.goalChanged(weekStart)) qc.invalidateQueries({ queryKey: k });
    },
  });
}

/** Fim da semana exibida, para quem precisa da faixa inteira. */
export { weekEndISO };

/* ─── integrações (Etapa 4) ───────────────────────────────────────────────── */

/**
 * A lista inteira num request: são quatro, e a tela mostra todas de uma vez.
 *
 * `staleTime` alto de propósito — ligar ou desligar é raro, e o que muda vem da
 * própria mutação abaixo, não de um refetch.
 */
export function useIntegrations() {
  return useQuery({
    queryKey: qk.integrations.all,
    queryFn: () => api<Integration[]>('/integrations'),
    staleTime: 5 * 60_000,
  });
}

/**
 * Os estados (e os poucos municípios) que a biblioteca de feriados conhece.
 *
 * `staleTime: Infinity` porque isto só muda quando a BIBLIOTECA muda — ou seja,
 * num deploy. Buscar de novo a cada foco da janela seria tráfego por nada.
 */
export function useHolidayPlaces() {
  return useQuery({
    queryKey: qk.integrations.places,
    queryFn: () => api<HolidayPlace[]>('/integrations/holidays/places'),
    staleTime: Infinity,
    gcTime: Infinity,
  });
}



/**
 * Os municípios de um estado. Só busca depois de o estado estar escolhido:
 * são 5.570 no país, e baixar todos para escolher um seria 260 KB de dado
 * móvel por nada. Cacheado para sempre, pela mesma razão dos estados.
 */
export function useHolidayCities(uf: string | null | undefined) {
  return useQuery({
    queryKey: qk.integrations.cities(uf ?? ''),
    queryFn: () => api<HolidayCity[]>(`/integrations/holidays/cities/${uf}`),
    enabled: Boolean(uf),
    staleTime: Infinity,
    gcTime: Infinity,
  });
}
export function useSetIntegration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, ...patch }: {
      kind: Integration['kind'];
      enabled?: boolean;
      rotate?: boolean;
      options?: Record<string, unknown>;
      dropCategories?: boolean;
    }) => api<Integration>(`/integrations/${kind}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
    onSuccess: () => {
      // Ligar os feriados cria Tasks: a semana e o progresso mudam junto.
      for (const k of invalidationGroups.integrationChanged()) qc.invalidateQueries({ queryKey: k });
    },
  });
}

/**
 * F7: streak e mapa do ano de uma rotina.
 *
 * `enabled` pelo id porque o hook vive numa folha que só abre sob demanda — sem
 * isto, cada render da lista dispararia uma expansão de um ano no servidor.
 */
export function useItemStats(taskId: string | null) {
  return useQuery({
    queryKey: qk.dashboard.item(taskId ?? ''),
    queryFn: () => api<{
      taskId: string; streak: number; best: number; total: number; done: number;
      days: { date: string; state: 'done' | 'skip' | 'miss' }[];
    }>(`/dashboard/item/${taskId}`),
    enabled: !!taskId,
    staleTime: 60_000,
  });
}


/* ─── agendas compartilhadas ──────────────────────────────────────────────── */

export function useAgendas() {
  return useQuery<AgendaSummary[]>({ queryKey: qk.agendas.list(), queryFn: () => api('/agendas') });
}

export function useAgenda(id: string) {
  return useQuery<AgendaSummary & { createdAt: string }>({
    queryKey: qk.agendas.one(id),
    queryFn: () => api(`/agendas/${id}`),
    retry: false,
  });
}

export function useAgendaMembers(id: string) {
  return useQuery<AgendaMember[]>({ queryKey: qk.agendas.members(id), queryFn: () => api(`/agendas/${id}/members`) });
}

export function useAgendaInvite(id: string, enabled: boolean) {
  return useQuery<AgendaInvite>({ queryKey: qk.agendas.invite(id), queryFn: () => api(`/agendas/${id}/invite`), enabled });
}

/** A Atividade, 50 por vez, da mais nova para a mais antiga. `tipo` é o prefixo da ação. */
export function useAgendaLog(id: string, tipo: string, enabled: boolean) {
  return useInfiniteQuery<AgendaLogEntry[]>({
    queryKey: qk.agendas.log(id, tipo),
    enabled,
    initialPageParam: '' as string,
    queryFn: ({ pageParam }) => {
      const qs = new URLSearchParams();
      if (tipo) qs.set('tipo', tipo);
      if (pageParam) qs.set('antes', pageParam as string);
      return api(`/agendas/${id}/atividade${qs.size ? `?${qs}` : ''}`);
    },
    getNextPageParam: (last) => (last.length >= 50 ? last[last.length - 1].createdAt : undefined),
  });
}

/** Uma mutação de agenda: avisa erro com a frase da API e atualiza o que depende dela. */
function useAgendaMutation<V, R = unknown>(
  fn: (v: V) => Promise<R>,
  onError: (msg: string) => void,
  fallback: string,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onError: (err) => onError(err instanceof Error ? err.message : fallback),
    onSuccess: () => { qc.invalidateQueries({ queryKey: qk.agendas.all }); },
  });
}

type AgendaInput = { name: string; color: string; description?: string };

export function useCreateAgenda(onError: (m: string) => void) {
  return useAgendaMutation(
    (v: AgendaInput) => api<AgendaSummary>('/agendas', { method: 'POST', body: JSON.stringify(v) }),
    onError, 'Não deu para criar a agenda.',
  );
}

export function useUpdateAgenda(id: string, onError: (m: string) => void) {
  return useAgendaMutation(
    (v: Partial<AgendaInput>) => api(`/agendas/${id}`, { method: 'PATCH', body: JSON.stringify(v) }),
    onError, 'Não deu para salvar a agenda.',
  );
}

export function useDeleteAgenda(id: string, onError: (m: string) => void) {
  return useAgendaMutation(() => api(`/agendas/${id}`, { method: 'DELETE' }), onError, 'Não deu para apagar a agenda.');
}

export function useLeaveAgenda(id: string, onError: (m: string) => void) {
  return useAgendaMutation(() => api(`/agendas/${id}/leave`, { method: 'POST' }), onError, 'Não deu para sair da agenda.');
}

export function useSetMyNotify(id: string, onError: (m: string) => void) {
  return useAgendaMutation(
    (notify: boolean) => api(`/agendas/${id}/me`, { method: 'PATCH', body: JSON.stringify({ notify }) }),
    onError, 'Não deu para mudar os avisos.',
  );
}

export function useSetMemberRole(id: string, onError: (m: string) => void) {
  return useAgendaMutation(
    (v: { userId: string; role: AgendaRole }) =>
      api(`/agendas/${id}/members/${v.userId}`, { method: 'PATCH', body: JSON.stringify({ role: v.role }) }),
    onError, 'Não deu para mudar a permissão.',
  );
}

export function useRemoveMember(id: string, onError: (m: string) => void) {
  return useAgendaMutation(
    (userId: string) => api(`/agendas/${id}/members/${userId}`, { method: 'DELETE' }),
    onError, 'Não deu para remover a pessoa.',
  );
}

export function useRotateInvite(id: string, onError: (m: string) => void) {
  return useAgendaMutation(() => api<AgendaInvite>(`/agendas/${id}/invite`, { method: 'POST' }), onError, 'Não deu para gerar o link.');
}

export function useDisableInvite(id: string, onError: (m: string) => void) {
  return useAgendaMutation(() => api(`/agendas/${id}/invite`, { method: 'DELETE' }), onError, 'Não deu para desligar o link.');
}


/** Admin: traz de volta um item apagado de uma agenda (botão da Atividade). */
export function useRestoreItem(agendaId: string, onError: (msg: string) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (taskId: string) => api(`/agendas/${agendaId}/itens/${taskId}/restaurar`, { method: 'POST' }),
    onError: (err) => onError(err instanceof Error ? err.message : 'Não deu para restaurar.'),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.agendas.all });
      for (const k of invalidationGroups.itemChanged()) qc.invalidateQueries({ queryKey: k });
    },
  });
}


/** Itens de uma origem ("personal" ou id de agenda), para "Trazer itens", independente do filtro do topo. */
export function useItemsFrom(origem: string) {
  return useQuery<Item[]>({
    queryKey: qk.tasks.list('all', false, origem),
    queryFn: () => api(`/tasks?agenda=${encodeURIComponent(origem)}`),
  });
}

/** Põe itens da Pessoal ou de outra agenda também nesta (continua sendo um item só). */
export function useBringFromPersonal(agendaId: string, onError: (msg: string) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { de: string; taskIds?: string[]; todos?: boolean }) =>
      api<{ count: number }>(`/agendas/${agendaId}/trazer`, { method: 'POST', body: JSON.stringify(body) }),
    onError: (err) => onError(err instanceof Error ? err.message : 'Não deu para trazer.'),
    onSuccess: () => {
      for (const k of invalidationGroups.itemChanged()) qc.invalidateQueries({ queryKey: k });
    },
  });
}
