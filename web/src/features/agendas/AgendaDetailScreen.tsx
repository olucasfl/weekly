/**
 * Gerenciar uma agenda compartilhada: Geral · Pessoas · Convite · Atividade.
 *
 * Convite e Atividade só existem para o admin — para os outros as abas nem aparecem.
 * Quem não é membro (ou a agenda não existe) cai no mesmo "não encontrada".
 */
import { apiText } from '../../lib/api';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Bot, Check, Copy, Download, Link2, Pencil, Share2, Trash2, Undo2, X } from 'lucide-react';
import { AppNav } from '../../components/AppNav';
import { Sheet } from '../../components/Sheet';
import {
  Badge, Button, Chip, Empty, IconButton, ListSkeleton, Segmented, Select, SwitchRow,
} from '../../components/ui';
import { useToast } from '../../components/Toast';
import {
  useAgenda, useAgendaInvite, useAgendaLog, useAgendaMembers, useDeleteAgenda, useDisableInvite,
  useLeaveAgenda, useRemoveMember, useRotateInvite, useSetMemberRole, useSetMyNotify, useUpdateAgenda,
  useRestoreItem,
} from '../../lib/hooks';
import type { AgendaLogEntry, AgendaRole } from '../../lib/types';
import { AgendaFormSheet } from './AgendaFormSheet';
import { TrazerSheet } from './TrazerSheet';
import { ROLE_HINT, ROLE_LABEL, ROLE_ORDER, initials, inviteUrl } from './agendaMeta';

type Aba = 'geral' | 'pessoas' | 'convite' | 'atividade';

export function AgendaDetailScreen() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { data: agenda, isLoading, isError } = useAgenda(id);

  const isAdmin = agenda?.role === 'ADMIN';
  const abas: { value: Aba; label: string }[] = [
    { value: 'geral', label: 'Geral' },
    { value: 'pessoas', label: 'Pessoas' },
    ...(isAdmin ? [{ value: 'convite' as Aba, label: 'Convite' }, { value: 'atividade' as Aba, label: 'Atividade' }] : []),
  ];
  const pedida = params.get('aba') as Aba | null;
  const aba: Aba = abas.some((a) => a.value === pedida) ? (pedida as Aba) : 'geral';

  return (
    <>
      <AppNav />
      <main className="shell__main">
        <header className="screen-head">
          <div className="screen-head__text">
            <div className="screen-head__eyebrow">Agenda</div>
            <h1 className="screen-head__title agenda-title">
              {agenda && <span className="agenda-title__dot" style={{ background: agenda.color }} aria-hidden />}
              {agenda?.name ?? ' '}
            </h1>
          </div>
          <div className="screen-head__actions">
            <IconButton label="Voltar às agendas" onClick={() => navigate('/agendas')}>
              <ArrowLeft size={20} />
            </IconButton>
          </div>
        </header>

        {isLoading && <ListSkeleton rows={3} />}

        {isError && (
          <Empty
            title="Agenda não encontrada"
            text="Ela pode ter sido apagada, ou você não faz mais parte dela."
            action={<Button variant="primary" onClick={() => navigate('/agendas')}>Ver minhas agendas</Button>}
          />
        )}

        {agenda && (
          <div className="stack-lg">
            <Segmented
              ariaLabel="Seções da agenda"
              value={aba}
              onChange={(v) => setParams(v === 'geral' ? {} : { aba: v }, { replace: true })}
              items={abas}
            />
            {aba === 'geral' && <GeralTab id={id} />}
            {aba === 'pessoas' && <PessoasTab id={id} isAdmin={isAdmin} color={agenda.color} />}
            {aba === 'convite' && isAdmin && <ConviteTab id={id} />}
            {aba === 'atividade' && isAdmin && <AtividadeTab id={id} />}
          </div>
        )}
      </main>
    </>
  );
}

/* ─── Geral ───────────────────────────────────────────────────────────────── */

function GeralTab({ id }: { id: string }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { data: agenda } = useAgenda(id);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<'sair' | 'apagar' | null>(null);
  const [trazer, setTrazer] = useState(false);

  const update = useUpdateAgenda(id, (m) => toast.error(m));
  const notify = useSetMyNotify(id, (m) => toast.error(m));
  const leave = useLeaveAgenda(id, (m) => { toast.error(m); setConfirm(null); });
  const del = useDeleteAgenda(id, (m) => { toast.error(m); setConfirm(null); });

  if (!agenda) return null;
  const isAdmin = agenda.role === 'ADMIN';

  return (
    <>
      <section className="card stack">
        <div className="row-between">
          <div className="col">
            <span className="form-label">Sobre</span>
            <span className="meta dim">{agenda.memberCount} {agenda.memberCount === 1 ? 'pessoa' : 'pessoas'} · você é {ROLE_LABEL[agenda.role]}</span>
          </div>
          {isAdmin && (
            <IconButton label="Editar agenda" onClick={() => setEditing(true)}><Pencil size={17} /></IconButton>
          )}
        </div>
        <p style={{ margin: 0 }}>{agenda.description || <span className="dim">Sem descrição.</span>}</p>
      </section>

      {agenda.role !== 'VIEW' && (
        <section className="card stack">
          <div className="col">
            <span className="form-label">Trazer itens de outra agenda</span>
            <span className="meta dim">Escolha a Pessoal ou outra agenda sua e traga itens para esta. Continua sendo um item só.</span>
          </div>
          <Button variant="ghost" icon={<Download size={16} />} onClick={() => setTrazer(true)}>Escolher itens</Button>
        </section>
      )}
      {trazer && <TrazerSheet agendaId={id} onClose={() => setTrazer(false)} />}

      <section className="card">
        <SwitchRow
          label="Avisar dos compromissos desta agenda"
          hint="Lembretes no celular dos itens compartilhados. Só vale para você."
          on={agenda.notify}
          onChange={(v) => notify.mutate(v)}
        />
      </section>

      <section className="card stack">
        {isAdmin ? (
          <>
            <Button variant="danger" icon={<Trash2 size={16} />} onClick={() => setConfirm('apagar')}>Apagar agenda</Button>
            <p className="meta dim" style={{ margin: 0 }}>
              Os compromissos que estão só nesta agenda somem. Os que também estão na Pessoal de alguém continuam lá.
            </p>
          </>
        ) : (
          <Button variant="secondary" onClick={() => setConfirm('sair')}>Sair da agenda</Button>
        )}
        {isAdmin && (
          <Button variant="ghost" onClick={() => setConfirm('sair')}>Sair da agenda</Button>
        )}
      </section>

      {editing && (
        <AgendaFormSheet
          title="Editar agenda"
          submitLabel="Salvar"
          initial={{ name: agenda.name, color: agenda.color, description: agenda.description }}
          busy={update.isPending}
          onClose={() => setEditing(false)}
          onSubmit={(d) => update.mutate(d, { onSuccess: () => { setEditing(false); toast.show('Agenda salva.'); } })}
        />
      )}

      {confirm === 'sair' && (
        <Sheet
          open
          onClose={() => setConfirm(null)}
          title={`Sair de “${agenda.name}”?`}
          footer={(
            <>
              <Button variant="ghost" onClick={() => setConfirm(null)}>Cancelar</Button>
              <Button variant="danger" className="grow" loading={leave.isPending} loadingText="Saindo…"
                      onClick={() => leave.mutate(undefined as never, {
                        onSuccess: () => { toast.show('Você saiu da agenda.'); navigate('/agendas', { replace: true }); },
                      })}>
                Sair
              </Button>
            </>
          )}
        >
          <p className="field-hint">
            Você deixa de ver os compromissos dela. O que você criou continua lá, e você pode voltar se alguém te convidar de novo.
          </p>
        </Sheet>
      )}

      {confirm === 'apagar' && (
        <Sheet
          open
          onClose={() => setConfirm(null)}
          title={`Apagar “${agenda.name}”?`}
          footer={(
            <>
              <Button variant="ghost" onClick={() => setConfirm(null)}>Cancelar</Button>
              <Button variant="danger" className="grow" loading={del.isPending} loadingText="Apagando…"
                      onClick={() => del.mutate(undefined as never, {
                        onSuccess: () => { toast.show('Agenda apagada.'); navigate('/agendas', { replace: true }); },
                      })}>
                Apagar
              </Button>
            </>
          )}
        >
          <p className="field-hint">
            Todas as {agenda.memberCount} pessoas perdem o acesso. Os compromissos e metas que estão só nesta agenda
            são apagados. Não dá para desfazer.
          </p>
        </Sheet>
      )}
    </>
  );
}

/* ─── Pessoas ─────────────────────────────────────────────────────────────── */

function PessoasTab({ id, isAdmin, color }: { id: string; isAdmin: boolean; color: string }) {
  const toast = useToast();
  const { data: members = [], isLoading } = useAgendaMembers(id);
  const setRole = useSetMemberRole(id, (m) => toast.error(m));
  const remove = useRemoveMember(id, (m) => toast.error(m));
  const [removing, setRemoving] = useState<{ userId: string; name: string } | null>(null);

  return (
    <>
      <section className="card members">
        {isLoading && <ListSkeleton rows={3} />}
        {members.map((m) => (
          <div key={m.userId} className="member-row">
            <span className="avatar" style={{ background: color }} aria-hidden>{initials(m.name)}</span>
            <span className="member-row__main">
              <span className="member-row__name">{m.name}{m.isMe && <span className="dim"> · você</span>}</span>
              {m.email && <span className="member-row__meta">{m.email}</span>}
            </span>

            {isAdmin ? (
              <Select
                aria-label={`Permissão de ${m.name}`}
                className="member-row__role"
                value={m.role}
                disabled={setRole.isPending}
                onChange={(e) => setRole.mutate({ userId: m.userId, role: e.target.value as AgendaRole }, {
                  onSuccess: () => toast.show('Permissão mudada.'),
                })}
              >
                {ROLE_ORDER.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </Select>
            ) : (
              <Badge tone={m.role === 'ADMIN' ? 'info' : 'neutral'}>{ROLE_LABEL[m.role]}</Badge>
            )}

            {isAdmin && !m.isMe && (
              <IconButton label={`Remover ${m.name}`} danger onClick={() => setRemoving({ userId: m.userId, name: m.name })}>
                <X size={17} />
              </IconButton>
            )}
          </div>
        ))}
      </section>

      <section className="card stack">
        <span className="form-label">O que cada permissão faz</span>
        {ROLE_ORDER.map((r) => (
          <div key={r} className="role-legend">
            <Badge tone={r === 'ADMIN' ? 'info' : 'neutral'}>{ROLE_LABEL[r]}</Badge>
            <span className="meta dim">{ROLE_HINT[r]}</span>
          </div>
        ))}
        {isAdmin && (
          <p className="meta dim" style={{ margin: 0 }}>
            Quem entra pelo link começa só vendo. Você libera mais aqui.
          </p>
        )}
      </section>

      {removing && (
        <Sheet
          open
          onClose={() => setRemoving(null)}
          title={`Remover ${removing.name}?`}
          footer={(
            <>
              <Button variant="ghost" onClick={() => setRemoving(null)}>Cancelar</Button>
              <Button variant="danger" className="grow" loading={remove.isPending} loadingText="Removendo…"
                      onClick={() => remove.mutate(removing.userId, {
                        onSuccess: () => { toast.show('Pessoa removida.'); setRemoving(null); },
                      })}>
                Remover
              </Button>
            </>
          )}
        >
          <p className="field-hint">
            Ela deixa de ver esta agenda. O que ela criou aqui continua. Se o link de convite ainda estiver ligado, ela pode voltar por ele.
          </p>
        </Sheet>
      )}
    </>
  );
}

/* ─── Convite ─────────────────────────────────────────────────────────────── */

function ConviteTab({ id }: { id: string }) {
  const toast = useToast();
  const { data: invite, isLoading } = useAgendaInvite(id, true);
  const rotate = useRotateInvite(id, (m) => toast.error(m));
  const disable = useDisableInvite(id, (m) => toast.error(m));
  const [copied, setCopied] = useState(false);

  const link = invite?.enabled && invite.code ? inviteUrl(invite.code) : null;

  async function copiar() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Não deu para copiar. Segure o link para copiar à mão.');
    }
  }

  async function compartilhar() {
    if (!link) return;
    try { await navigator.share({ title: 'Convite do Weekly', url: link }); } catch { /* cancelou */ }
  }

  return (
    <>
      <section className="card stack">
        <span className="form-label">Link de convite</span>

        {isLoading && <ListSkeleton rows={1} />}

        {!isLoading && link && (
          <>
            <div className="invite-box">
              <Link2 size={16} className="dim" aria-hidden />
              <input className="invite-box__input" readOnly value={link} aria-label="Link de convite"
                     onFocus={(e) => e.currentTarget.select()} />
            </div>
            <div className="row" style={{ gap: 'var(--sp-3)' }}>
              <Button variant="primary" className="grow" icon={copied ? <Check size={16} /> : <Copy size={16} />} onClick={copiar}>
                {copied ? 'Copiado' : 'Copiar link'}
              </Button>
              {typeof navigator !== 'undefined' && 'share' in navigator && (
                <Button variant="secondary" icon={<Share2 size={16} />} onClick={compartilhar}>Enviar</Button>
              )}
            </div>
          </>
        )}

        {!isLoading && !link && (
          <p className="meta dim" style={{ margin: 0 }}>
            O link está desligado. Ninguém consegue entrar por ele.
          </p>
        )}

        <p className="meta dim" style={{ margin: 0 }}>
          Quem abrir o link entra <strong>só vendo</strong>. Se a pessoa não tiver conta, cria uma e já cai nesta agenda.
          Você libera mais permissão na aba Pessoas.
        </p>
      </section>

      <section className="card stack">
        <Button variant="secondary" loading={rotate.isPending} loadingText="Gerando…"
                onClick={() => rotate.mutate(undefined as never, {
                  onSuccess: () => toast.show(link ? 'Novo link gerado. O anterior parou de funcionar.' : 'Link ligado.'),
                })}>
          {link ? 'Gerar outro link' : 'Ligar o link de convite'}
        </Button>
        {link && (
          <Button variant="ghost" loading={disable.isPending} loadingText="Desligando…"
                  onClick={() => disable.mutate(undefined as never, { onSuccess: () => toast.show('Link desligado.') })}>
            Desligar o link
          </Button>
        )}
        <p className="meta dim" style={{ margin: 0 }}>
          Gerar outro link invalida o antigo na hora. Quem já entrou continua na agenda.
        </p>
      </section>
    </>
  );
}

/* ─── Atividade ───────────────────────────────────────────────────────────── */

const TIPOS: { value: string; label: string }[] = [
  { value: '', label: 'Tudo' },
  { value: 'item', label: 'Itens' },
  { value: 'marcacao', label: 'Marcações' },
  { value: 'meta', label: 'Metas' },
  { value: 'pessoa', label: 'Pessoas' },
  { value: 'agenda', label: 'Agenda' },
];

function dia(iso: string) {
  const d = new Date(iso);
  const hoje = new Date();
  const ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
  const mesmo = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (mesmo(d, hoje)) return 'Hoje';
  if (mesmo(d, ontem)) return 'Ontem';
  const s = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function hora(iso: string) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function mudancas(c: AgendaLogEntry['changes']) {
  if (!c) return null;
  const txt = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));
  return Object.entries(c).map(([campo, v]) => `${campo}: ${txt(v.de)} → ${txt(v.para)}`).join(' · ');
}

function AtividadeTab({ id }: { id: string }) {
  const [tipo, setTipo] = useState('');
  const q = useAgendaLog(id, tipo, true);
  const toast = useToast();
  const restaurar = useRestoreItem(id, (m) => toast.error(m));

  async function baixar() {
    try {
      const csv = await apiText(`/agendas/${id}/atividade.csv`);
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url; a.download = 'atividade.csv'; a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não deu para exportar.');
    }
  }
  const linhas = (q.data?.pages ?? []).flat();

  const grupos: { dia: string; itens: AgendaLogEntry[] }[] = [];
  for (const l of linhas) {
    const d = dia(l.createdAt);
    const g = grupos[grupos.length - 1];
    if (g && g.dia === d) g.itens.push(l); else grupos.push({ dia: d, itens: [l] });
  }

  return (
    <>
      <div className="filter-row" role="group" aria-label="Filtrar atividade">
        {TIPOS.map((t) => (
          <Chip key={t.value || 'tudo'} on={tipo === t.value} onClick={() => setTipo(t.value)}>{t.label}</Chip>
        ))}
      </div>

      <div>
        <Button size="sm" variant="ghost" icon={<Download size={14} />} onClick={baixar}>Exportar CSV</Button>
      </div>

      {q.isLoading && <ListSkeleton rows={4} />}

      {!q.isLoading && linhas.length === 0 && (
        <Empty title="Nada por aqui ainda" text="Tudo o que as pessoas fizerem nesta agenda aparece aqui, só para você." />
      )}

      {grupos.map((g) => (
        <section key={g.dia} className="log-day">
          <h2 className="log-day__title">{g.dia}</h2>
          <div className="card log-list">
            {g.itens.map((l) => (
              <div key={l.id} className="log-row">
                <span className="log-row__time tnum">{hora(l.createdAt)}</span>
                <span className="log-row__main">
                  <span className="log-row__summary">
                    {l.summary}
                    {l.via === 'mcp' && <Badge tone="info"><Bot size={11} aria-hidden /> via IA</Badge>}
                  </span>
                  {mudancas(l.changes) && <span className="log-row__changes">{mudancas(l.changes)}</span>}
                </span>
                {l.restauravel && l.taskId && (
                  <Button size="sm" variant="ghost" icon={<Undo2 size={14} />}
                          loading={restaurar.isPending && restaurar.variables === l.taskId}
                          onClick={() => restaurar.mutate(l.taskId!)}>
                    Restaurar
                  </Button>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}

      {q.hasNextPage && (
        <Button variant="ghost" loading={q.isFetchingNextPage} loadingText="Carregando…" onClick={() => q.fetchNextPage()}>
          Ver mais antigas
        </Button>
      )}
    </>
  );
}
