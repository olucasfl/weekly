/**
 * O link de convite (spec §2.5): `/convite/<código>`.
 *
 * Sem conta: mostra para onde a pessoa vai, guarda o código e leva ao cadastro. O
 * código sobrevive ao cadastro + e-mail de confirmação + login (ver `lib/invite.ts`),
 * e quando ela entra, cai direto na agenda — sem ninguém colar link de novo.
 * Com conta: um toque para entrar (e entra sozinho se acabou de vir do login/cadastro).
 */
import { useAgendaFilter } from '../../store/agendaFilter';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { WeekRingLockup } from '../../components/WeekRing';
import { Button } from '../../components/ui';
import { api } from '../../lib/api';
import { pendingInvite } from '../../lib/invite';
import { qk } from '../../lib/queryKeys';
import type { InvitePreview } from '../../lib/types';
import { useAuthStore } from '../../store/auth';

export function InviteScreen() {
  const { codigo = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const [erro, setErro] = useState('');
  const [entrando, setEntrando] = useState(false);
  const jaTentou = useRef(false);

  // Veio do cadastro/login? Então a pessoa já decidiu: entra sem pedir de novo.
  const veioDoLogin = pendingInvite.get() === codigo;

  const preview = useQuery<InvitePreview>({
    queryKey: qk.agendas.preview(codigo),
    queryFn: () => api(`/convites/${codigo}`),
    retry: false,
  });

  async function entrar() {
    setErro('');
    setEntrando(true);
    try {
      const r = await api<{ agendaId: string }>(`/convites/${codigo}/aceitar`, { method: 'POST' });
      pendingInvite.clear();
      await qc.invalidateQueries({ queryKey: qk.agendas.all });
      // Chegou por convite: abre já filtrando por esta agenda (a única vez que o filtro não começa em Todas).
      useAgendaFilter.getState().set(r.agendaId);
      navigate('/', { replace: true });
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não deu para entrar na agenda.');
      setEntrando(false);
    }
  }

  // Convite que não vale mais não deve ficar guardado empurrando a pessoa para cá no próximo login.
  useEffect(() => { if (preview.isError) pendingInvite.clear(); }, [preview.isError]);

  useEffect(() => {
    if (user && veioDoLogin && preview.isSuccess && !jaTentou.current) {
      jaTentou.current = true;
      void entrar();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, veioDoLogin, preview.isSuccess]);

  function irPara(mode: 'login' | 'register') {
    pendingInvite.set(codigo);
    navigate('/auth', { state: { from: `/convite/${codigo}`, mode } });
  }

  return (
    <div className="auth-root">
      <div className="auth-blob auth-blob-1" />
      <div className="auth-blob auth-blob-2" />
      <div className="auth-content">
        <div className="auth-brand"><WeekRingLockup size={36} /></div>

        <div className="auth-card invite-card">
          {preview.isLoading && <div className="skeleton" style={{ height: 120, borderRadius: 'var(--r-lg)' }} />}

          {preview.isError && (
            <>
              <h1 className="invite-card__title">Convite inválido</h1>
              <p className="meta dim">Este link foi desligado ou trocado por outro. Peça um novo a quem te convidou.</p>
              <Button variant="primary" block onClick={() => navigate(user ? '/' : '/auth')}>
                {user ? 'Ir para o Weekly' : 'Ir para o login'}
              </Button>
            </>
          )}

          {preview.data && (
            <>
              <span className="invite-card__icon" style={{ background: preview.data.color }} aria-hidden>
                <Users size={26} strokeWidth={2} />
              </span>
              <p className="meta dim" style={{ margin: 0 }}>
                {preview.data.invitedBy ? `${preview.data.invitedBy} convidou você para` : 'Você foi convidado para'}
              </p>
              <h1 className="invite-card__title">{preview.data.name}</h1>
              <p className="meta dim">
                Você entra só para ver os compromissos. Quem administra a agenda pode liberar mais.
              </p>

              {erro && <p className="field-error" role="alert">{erro}</p>}

              {user ? (
                <Button variant="primary" block loading={entrando} loadingText="Entrando…" onClick={entrar}>
                  Entrar na agenda
                </Button>
              ) : (
                <div className="stack">
                  <Button variant="primary" block onClick={() => irPara('register')}>Criar conta e entrar</Button>
                  <Button variant="ghost" block onClick={() => irPara('login')}>Já tenho conta</Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
