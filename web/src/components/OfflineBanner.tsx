/**
 * O aviso de rede, e o lugar onde a fila de marcações sobe (P4).
 *
 * Reescrito nos tokens do design (antes era estilo inline com hex cravado, que
 * não acompanhava o tema escuro) e com uma responsabilidade a mais: quando a rede
 * volta, esvaziar a fila de marcações feitas offline e dizer quantas subiram.
 *
 * O número importa. "Conexão restaurada" sozinho não diz se a academia que você
 * marcou no subsolo chegou — e essa é a única coisa que a pessoa quer saber.
 */
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Wifi, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { flushOutbox, pendingCount } from '../lib/api';
import { invalidationGroups } from '../lib/queryKeys';

export function OfflineBanner() {
  const online = useOnlineStatus();
  const qc = useQueryClient();
  const [reconnected, setReconnected] = useState(false);
  const [sent, setSent] = useState(0);
  const [queued, setQueued] = useState(() => pendingCount());
  const prev = useRef(online);

  // Enquanto offline, a fila cresce a cada marcação: o contador do aviso
  // acompanha, para a pessoa ver que nada se perdeu.
  useEffect(() => {
    if (online) return;
    const t = window.setInterval(() => setQueued(pendingCount()), 1500);
    return () => window.clearInterval(t);
  }, [online]);

  useEffect(() => {
    if (prev.current || !online) { prev.current = online; return; }
    prev.current = online;

    let alive = true;
    setReconnected(true);

    void flushOutbox().then((r) => {
      if (!alive) return;
      setSent(r.sent);
      setQueued(pendingCount());
      // As marcações que subiram mudaram a semana e o progresso no servidor.
      if (r.sent > 0) {
        for (const k of invalidationGroups.itemChanged()) {
          qc.invalidateQueries({ queryKey: k });
        }
      }
    });

    // Mais tempo quando houve fila: ler "3 marcações enviadas" leva mais que ler
    // "conexão restaurada".
    const t = window.setTimeout(() => { if (alive) { setReconnected(false); setSent(0); } }, 4500);
    return () => { alive = false; window.clearTimeout(t); };
  }, [online, qc]);

  if (online && !reconnected) return null;

  return (
    <div className={`net-banner${online ? ' is-online' : ''}`} role="status" aria-live="polite">
      {online ? (
        <><Wifi size={14} aria-hidden /> {sent > 0
          ? `Conexão restaurada · ${sent} ${sent === 1 ? 'marcação enviada' : 'marcações enviadas'}`
          : 'Conexão restaurada'}</>
      ) : (
        <><WifiOff size={14} aria-hidden /> Você está offline{queued > 0
          ? ` · ${queued} ${queued === 1 ? 'marcação na fila' : 'marcações na fila'}`
          : ' · mostrando o que está em cache'}</>
      )}
    </div>
  );
}
