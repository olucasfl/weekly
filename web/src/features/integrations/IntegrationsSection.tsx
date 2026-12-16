/**
 * Integrações (§5.6).
 *
 * A regra que governa esta tela inteira: **nada liga sozinho**. Cada bloco nasce
 * desligado, e enquanto estiver desligado não existe token nem endereço público —
 * a rota responde 404. Ligar é sempre um gesto da pessoa, aqui, com o que vai
 * acontecer escrito antes do interruptor, não depois.
 *
 * O aviso do `.ics` e do widget não é rodapé: **a URL é a credencial**. Quem tem o
 * link lê a agenda, sem senha. Isso vai em destaque dentro do bloco, não só na doc,
 * porque quem cola o link num grupo não vai ler a doc.
 */
import { useState, type ReactNode } from 'react';
import {
  AlertTriangle, CalendarDays, Check, ChevronDown, Copy, Flag, LayoutGrid, RefreshCw, Terminal,
} from 'lucide-react';
import { useAgendas, useIntegrations, useSetIntegration, useHolidayCities, useHolidayPlaces } from '../../lib/hooks';
import { PlacePicker, placeLabel } from './PlacePicker';
import { Badge, ListSkeleton, LoadFailed, Segmented, SwitchRow } from '../../components/ui';
import { useToast } from '../../components/Toast';
import type { Integration } from '../../lib/types';

/**
 * Uma integração fechada: ícone, nome, uma frase e o estado.
 *
 * O conteúdo só existe no DOM quando está aberta. Não é `display: none` — o
 * bloco do `.ics` tem oito controles, e deixar os quatro blocos montados e
 * escondidos é pagar por uma tela inteira que ninguém pediu para ver.
 *
 * `summary` é a frase curta da linha fechada; a explicação longa fica dentro,
 * em `children`. Uma não repete a outra.
 */
function Opener({
  icon, title, summary, enabled, children,
}: {
  icon: ReactNode;
  title: string;
  summary: string;
  enabled: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <section className={`card integration${open ? ' is-open' : ''}`}>
      <button
        type="button"
        className="integration__opener"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="integration__icon" aria-hidden>{icon}</span>
        <span className="integration__ident">
          <span className="integration__name">{title}</span>
          <span className="integration__summary">{summary}</span>
        </span>
        {enabled && <Badge tone="info">ligado</Badge>}
        <ChevronDown size={16} className="integration__chevron" aria-hidden />
      </button>

      {open && <div className="integration__drawer">{children}</div>}
    </section>
  );
}

/**
 * Um rótulo com dica em cima do controle.
 *
 * O `Field` do design system usa render-prop porque ele cria o `id` e o amarra ao
 * `<label htmlFor>`. Aqui os controles são `Segmented` (um grupo de botões, cada um
 * com seu rótulo) e um input já rotulado, então não há um id único para amarrar —
 * um `<label>` apontando para nada seria pior que nenhum.
 */
function Labelled({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
}

const ANO_ATUAL = new Date().getFullYear();
const ANO_QUE_VEM = ANO_ATUAL + 1;

const API_BASE = (import.meta.env.VITE_API_URL ?? 'http://localhost:3333').replace(/\/+$/, '');

function icsUrl(token: string) { return `${API_BASE}/calendar/${token}.ics`; }
function widgetUrl(token: string) { return `${API_BASE}/widget?token=${token}`; }

function CopyField({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const toast = useToast();

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Sem permissão de clipboard (Safari fora de gesto, http): o input fica
      // selecionável, que é o que sobra para copiar à mão.
      toast.error('Não consegui copiar — selecione e copie o texto');
    }
  }

  return (
    <Labelled label={label}>
      <div className="copy-field">
        <input readOnly value={value} onFocus={(e) => e.currentTarget.select()} spellCheck={false} />
        <button type="button" className="btn btn--ghost" onClick={copy}>
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? 'Copiado' : 'Copiar'}
        </button>
      </div>
    </Labelled>
  );
}

/** "nunca" ou "há 2 dias" — quando o calendário do celular buscou por último. */
function lastSeen(iso: string | null): string {
  if (!iso) return 'ainda não buscaram esta URL';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days === 0) return 'buscada hoje';
  if (days === 1) return 'buscada ontem';
  return `buscada há ${days} dias`;
}

type BlockProps = {
  integration: Integration;
  /*
   * `aoResponder` existe por causa do token do MCP, que o servidor devolve UMA
   * vez — na resposta de ligar ou de trocar. Sem um caminho de volta até o bloco,
   * essa resposta era descartada e o token não aparecia nunca.
   */
  onChange: (
    patch: { enabled?: boolean; rotate?: boolean; options?: Record<string, unknown>; dropCategories?: boolean },
    aoResponder?: (res: Integration) => void,
  ) => void;
  busy: boolean;
};

/* ─── calendário do celular ───────────────────────────────────────────────── */

function IcsBlock({ integration, onChange, busy }: BlockProps) {
  const o = integration.options as {
    scope: string; weeksAhead: number; weeksBehind: number;
    privacy: string; untimedAsAllDay: boolean; includePaused: boolean;
    includeHolidays: boolean; alarm: boolean; sharedAgendas?: string[];
  };
  const { data: agendas = [] } = useAgendas();
  const incluidas = o.sharedAgendas ?? [];

  return (
    <Opener
      icon={<CalendarDays size={18} />}
      title="Calendário do celular"
      summary="Ver o Weekly no calendário do iPhone ou do Android"
      enabled={integration.enabled}
    >
      <p className="integration__text">
        Suas rotinas e eventos aparecem lá junto com o resto — inclusive no widget de
        calendário que o celular já tem. É <strong>só leitura</strong>: editar no
        calendário não muda nada aqui.
      </p>

      <SwitchRow
        label="Ligar a assinatura"
        hint={integration.enabled ? lastSeen(integration.lastUsedAt) : 'Gera um endereço só seu'}
        on={integration.enabled}
        onChange={(next) => onChange({ enabled: next })}
      >
        <div className="integration__body">
          {integration.token && (
            <>
              <CopyField label="Endereço da assinatura" value={icsUrl(integration.token)} />
              <p className="integration__warn">
                <AlertTriangle size={15} aria-hidden />
                <span>
                  <strong>Este link é a senha.</strong> Quem tiver o endereço vê sua agenda,
                  sem precisar entrar na conta. Não publique em grupo nem em print. Se
                  escapar, gere um novo — o antigo para de funcionar na hora.
                </span>
              </p>
              <button
                type="button" className="btn btn--ghost" disabled={busy}
                onClick={() => onChange({ rotate: true })}
              >
                <RefreshCw size={15} /> Gerar novo endereço
              </button>
            </>
          )}

          <Labelled label="O que exportar">
            <Segmented
              ariaLabel="O que exportar"
              value={o.scope as 'all' | 'recurring' | 'scheduled'}
              onChange={(scope) => onChange({ options: { scope } })}
              items={[
                { value: 'all', label: 'Tudo' },
                { value: 'recurring', label: 'Rotinas' },
                { value: 'scheduled', label: 'Eventos' },
              ]}
            />
          </Labelled>

          <Labelled label="Quanto tempo à frente" hint="Quanto maior, maior o arquivo">
            <Segmented
              ariaLabel="Janela"
              value={String(o.weeksAhead) as '4' | '12' | '26'}
              onChange={(v) => onChange({ options: { weeksAhead: Number(v) } })}
              items={[
                { value: '4', label: '4 sem.' },
                { value: '12', label: '12 sem.' },
                { value: '26', label: '26 sem.' },
              ]}
            />
          </Labelled>

          <Labelled
            label="O que aparece no título"
            hint="A URL é a credencial: se ela vazar, quem tiver o link lê os títulos"
          >
            <Segmented
              ariaLabel="Privacidade"
              value={o.privacy as 'title' | 'category' | 'fixed'}
              onChange={(privacy) => onChange({ options: { privacy } })}
              items={[
                { value: 'title', label: 'O título' },
                { value: 'category', label: 'A categoria' },
                { value: 'fixed', label: '"Weekly"' },
              ]}
            />
          </Labelled>

          {agendas.length > 0 && (
            <Labelled label="Agendas compartilhadas" hint="Os itens delas entram no calendário. Sair da agenda tira do calendário sozinho.">
              <div className="agenda-tags">
                {agendas.map((a) => {
                  const on = incluidas.includes(a.id);
                  return (
                    <button key={a.id} type="button" className="chip" aria-pressed={on}
                            onClick={() => onChange({ options: { sharedAgendas: on ? incluidas.filter((x) => x !== a.id) : [...incluidas, a.id] } })}>
                      <span className="agenda-dot" style={{ background: a.color }} aria-hidden /> {a.name}
                    </button>
                  );
                })}
              </div>
            </Labelled>
          )}

          <SwitchRow
            label="Item sem hora como dia inteiro"
            hint="Desligado, ele vira um evento à meia-noite"
            on={o.untimedAsAllDay}
            onChange={(v) => onChange({ options: { untimedAsAllDay: v } })}
          />
          <SwitchRow
            label="Incluir itens pausados"
            on={o.includePaused}
            onChange={(v) => onChange({ options: { includePaused: v } })}
          />
          <SwitchRow
            label="Incluir feriados"
            hint="O celular já mostra os feriados dele"
            on={o.includeHolidays}
            onChange={(v) => onChange({ options: { includeHolidays: v } })}
          />
          <SwitchRow
            label="Alarme no calendário"
            hint="Ligado, o lembrete toca duas vezes: aqui e no calendário"
            on={o.alarm}
            onChange={(v) => onChange({ options: { alarm: v } })}
          />
        </div>
      </SwitchRow>
    </Opener>
  );
}

/* ─── feriados ────────────────────────────────────────────────────────────── */

function HolidaysBlock({ integration, onChange, busy }: BlockProps) {
  const o = integration.options as {
    scope: string; years: string; uf?: string | null; ibge?: number | null;
  };
  const { data: places } = useHolidayPlaces();
  const { data: cidades } = useHolidayCities(o.uf);
  const lugar = placeLabel(places, cidades, { uf: o.uf, ibge: o.ibge });

  return (
    <Opener
      icon={<Flag size={18} />}
      title="Feriados"
      summary="Os feriados nacionais na sua agenda"
      enabled={integration.enabled}
    >
      <p className="integration__text">
        Entram com categoria e cor próprias. Feriado não manda notificação e não entra
        no progresso do dia — ele só aparece, para você saber que o dia é diferente.
      </p>

      <SwitchRow
        label="Mostrar feriados"
        on={integration.enabled}
        onChange={(next) => onChange({ enabled: next })}
      >
        <div className="integration__body">
          {/*
            O lugar vem primeiro: é ele que decide QUANTOS feriados existem. As
            outras duas opções só filtram o que o lugar já definiu.
          */}
          <Labelled
            label="Onde você mora"
            hint={lugar
              ? `Entram os nacionais e os de ${lugar}.`
              : 'Sem o estado, entram só os 12 feriados nacionais.'}
          >
            <PlacePicker
              value={{ uf: o.uf, ibge: o.ibge }}
              onChange={(p) => onChange({ options: { uf: p.uf, ibge: p.ibge } })}
            />
          </Labelled>
          <Labelled
            label="Quais feriados entram"
            hint="Nacionais são os 12 que valem no país inteiro. Os facultativos (carnaval, Corpus Christi, véspera de Natal) não são feriado por lei — muita gente trabalha neles."
          >
            <Segmented
              ariaLabel="Quais feriados"
              value={o.scope as 'national' | 'national+optional'}
              onChange={(scope) => onChange({ options: { scope } })}
              items={[
                { value: 'national', label: 'Só os nacionais' },
                { value: 'national+optional', label: 'Nacionais e facultativos' },
              ]}
            />
          </Labelled>
          <Labelled
            label="De quais anos"
            /*
             * Os rótulos trazem o ANO, não "este" e "o próximo".
             *
             * Com o rótulo abstrato, em dezembro a tela dizia "Este ano" e o dia
             * 1º de janeiro aparecia vazio sem explicação — o ano virou e o
             * feriado era do ano seguinte. Escrito "Só 2026", a causa fica à
             * vista antes de virar dúvida.
             */
            hint={
              o.years === 'current'
                ? `Em ${ANO_QUE_VEM} nada vai aparecer até você voltar aqui. Perto da virada do ano, prefira incluir ${ANO_QUE_VEM}.`
                : `Cobre a virada do ano — 1º de janeiro de ${ANO_QUE_VEM} já entra.`
            }
          >
            <Segmented
              ariaLabel="Anos"
              value={o.years as 'current' | 'current+next'}
              onChange={(years) => onChange({ options: { years } })}
              items={[
                { value: 'current', label: `Só ${ANO_ATUAL}` },
                { value: 'current+next', label: `${ANO_ATUAL} e ${ANO_QUE_VEM}` },
              ]}
            />
          </Labelled>
        </div>
      </SwitchRow>
    </Opener>
  );
}

/* ─── widget ──────────────────────────────────────────────────────────────── */

function WidgetBlock({ integration, onChange, busy }: BlockProps) {
  const { data: agendas = [] } = useAgendas();
  const incluidas = (integration.options as { sharedAgendas?: string[] }).sharedAgendas ?? [];
  return (
    <Opener
      icon={<LayoutGrid size={18} />}
      title="Widget na tela de início"
      summary="O seu dia na tela inicial do celular"
      enabled={integration.enabled}
    >
      <p className="integration__text">
        Um endereço que devolve o seu dia em JSON — hoje, o próximo item, o percentual
        e a sequência. O Scriptable (iPhone) ou o KWGT (Android) leem esse endereço e
        desenham o widget do jeito que você quiser. Os scripts de exemplo estão na
        pasta <code>widgets/</code> do projeto.
      </p>

      <SwitchRow
        label="Ligar o endereço do widget"
        hint={integration.enabled ? lastSeen(integration.lastUsedAt) : 'Só leitura, como o calendário'}
        on={integration.enabled}
        onChange={(next) => onChange({ enabled: next })}
      >
        <div className="integration__body">
          {integration.token && (
            <>
              <CopyField label="Endereço do widget" value={widgetUrl(integration.token)} />
              <p className="integration__warn">
                <AlertTriangle size={15} aria-hidden />
                <span><strong>Este link também é a senha.</strong> Vale o mesmo cuidado do calendário.</span>
              </p>
              {agendas.length > 0 && (
                <Labelled label="Agendas compartilhadas" hint="Os itens delas entram no widget, junto com os seus. Sair da agenda tira do widget sozinho.">
                  <div className="agenda-tags">
                    {agendas.map((a) => {
                      const on = incluidas.includes(a.id);
                      return (
                        <button key={a.id} type="button" className="chip" aria-pressed={on}
                                onClick={() => onChange({ options: { sharedAgendas: on ? incluidas.filter((x) => x !== a.id) : [...incluidas, a.id] } })}>
                          <span className="agenda-dot" style={{ background: a.color }} aria-hidden /> {a.name}
                        </button>
                      );
                    })}
                  </div>
                </Labelled>
              )}
              <button
                type="button" className="btn btn--ghost" disabled={busy}
                onClick={() => onChange({ rotate: true })}
              >
                <RefreshCw size={15} /> Gerar novo endereço
              </button>
            </>
          )}
        </div>
      </SwitchRow>
    </Opener>
  );
}

/* ─── MCP ─────────────────────────────────────────────────────────────────── */

function McpBlock({ integration, onChange }: BlockProps) {
  const o = integration.options as { access: string };
  // O token do MCP aparece UMA vez, no instante em que a resposta de ligar chega.
  // Depois disso o servidor não o devolve mais — é isso que o torna um segredo.
  const [shown, setShown] = useState<string | null>(null);
  const token = shown ?? integration.token;
  // O endereço do servidor MCP é o da própria API: `/mcp` na mesma origem.
  const serverUrl = `${(import.meta.env.VITE_API_URL ?? 'http://localhost:3333').replace(/\/+$/, '')}/mcp`;

  return (
    <Opener
      icon={<Terminal size={18} />}
      title="Conectar uma IA (MCP)"
      summary="Cadastrar e consultar conversando, na IA que você preferir"
      enabled={integration.enabled}
    >
      <p className="integration__text">
        MCP é o jeito de ligar o Weekly a uma IA — Claude, Muse e outras que aceitem
        servidor MCP remoto. Serve principalmente para <strong>cadastrar vários de uma
        vez</strong>: você cola a grade inteira e ela cria item por item, perguntando o que
        faltar. Também responde "o que tenho hoje?".
      </p>
      <p className="integration__text">
        Cada pessoa gera o <strong>seu próprio</strong> acesso, e ele só alcança a sua
        agenda. A IA não faz nada sozinha: só age enquanto você conversa com ela.
      </p>

      <SwitchRow
        label="Ligar o acesso por MCP"
        on={integration.enabled}
        onChange={(next) => {
          setShown(null);
          onChange({ enabled: next }, (res) => setShown(res.token));
        }}
      >
        <div className="integration__body">
          <Labelled label="O que a IA pode fazer">
            <Segmented
              ariaLabel="Escopo"
              value={o.access as 'read' | 'readwrite'}
              onChange={(access) => onChange({ options: { access } })}
              items={[
                { value: 'read', label: 'Só ler' },
                { value: 'readwrite', label: 'Ler e escrever' },
              ]}
            />
          </Labelled>
          <p className="integration__text">
            {o.access === 'readwrite'
              ? 'Ela pode criar, editar, marcar como feito e apagar itens. O apagar é sempre "deste dia em diante" ou um dia só — nunca de vez.'
              : 'Ela só consulta. É o mais seguro: comece por aqui e mude se precisar cadastrar.'}
          </p>

          <CopyField label="Endereço do servidor MCP" value={serverUrl} />

          {token ? (
            <>
              <CopyField label="Cabeçalho Authorization" value={`Bearer ${token}`} />
              <p className="integration__warn">
                <AlertTriangle size={15} aria-hidden />
                <span>
                  <strong>Copie agora.</strong> Este acesso não é mostrado de novo. Se
                  perder, gere outro — o anterior para de funcionar.
                </span>
              </p>
            </>
          ) : (
            <p className="integration__text">
              O acesso já foi criado e não é mostrado de novo. Perdeu?{' '}
              <button
                type="button"
                className="link-btn"
                onClick={() => onChange({ rotate: true }, (res) => setShown(res.token))}
              >
                Gerar um novo
              </button>.
            </p>
          )}

          <p className="integration__text">
            <strong>Como conectar:</strong> na IA, adicione um servidor MCP remoto com o
            endereço acima e um cabeçalho <code>Authorization</code> com o valor mostrado
            (<code>Bearer</code> e o código). Cada IA chama isso de um jeito
            — procure por "conector" ou "servidor MCP".
          </p>

          <p className="integration__warn">
            <AlertTriangle size={15} aria-hidden />
            <span>
              <strong>Esse código é uma senha da sua agenda.</strong> Quem o tiver lê (e,
              em "Ler e escrever", altera) tudo que está nela, e a IA em que você o
              colar passa a ver o que você pedir a ela. Use só em IA em que você
              confia. Se vazar, gere um novo ou desligue: o antigo morre na hora.
            </span>
          </p>
        </div>
      </SwitchRow>
    </Opener>
  );
}

/* ─── a seção ─────────────────────────────────────────────────────────────── */

export function IntegrationsSection() {
  const { data, isLoading, isError, error, refetch } = useIntegrations();
  const set = useSetIntegration();
  const toast = useToast();

  if (isLoading) return <ListSkeleton rows={4} />;
  /* Sem isto a tela de Integrações ficava com o título e MAIS NADA quando a
     chamada falhava — foi exatamente o que apareceu quando a API subiu sem as
     rotas novas. */
  if (isError || !data) {
    return <LoadFailed what="suas integrações" error={error} onRetry={() => void refetch()} />;
  }

  const by = (kind: Integration['kind']) => data.find((d) => d.kind === kind)!;

  const handler = (kind: Integration['kind']) =>
    (patch: Parameters<BlockProps['onChange']>[0], aoResponder?: (res: Integration) => void) => {
      set.mutate({ kind, ...patch }, {
        onSuccess: (res) => {
          aoResponder?.(res);
          if (patch.enabled === false) toast.show('Desligado');
          else if (patch.rotate) toast.show('Novo endereço gerado — o antigo parou de valer');
          else if (patch.enabled) toast.show(res.kind === 'holidays' ? 'Feriados adicionados' : 'Ligado');
        },
        onError: (e) => toast.error(e instanceof Error ? e.message : 'Não deu'),
      });
    };

  return (
    <div className="integrations">
      {/*
        Esta frase fica, e fica aberta. É a única da tela que vale para as quatro
        e diz o que NÃO está acontecendo — esconder atrás de um clique seria
        esconder justamente a garantia.
      */}
      <p className="integration__text">
        Tudo começa desligado. Enquanto estiver desligado, não existe endereço público
        nenhum — nem para quem souber procurar.
      </p>
      <IcsBlock integration={by('ics')} onChange={handler('ics')} busy={set.isPending} />
      <HolidaysBlock integration={by('holidays')} onChange={handler('holidays')} busy={set.isPending} />
      <WidgetBlock integration={by('widget')} onChange={handler('widget')} busy={set.isPending} />
      <McpBlock integration={by('mcp')} onChange={handler('mcp')} busy={set.isPending} />
    </div>
  );
}
