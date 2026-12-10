/**
 * A pergunta de boas-vindas: onde você mora?
 *
 * Aparece uma vez, e dá para pular. Serve aos feriados — com o estado, entram de
 * 1 a 5 feriados por ano que ninguém lembra de cadastrar à mão (9 de julho em SP,
 * 2 de julho na Bahia, 20 de setembro no RS).
 *
 * Três decisões:
 *
 * 1. **O "já perguntei" fica no SERVIDOR**, dentro das opções da integração, e
 *    não no aparelho. No `localStorage` a pergunta voltaria no celular, no
 *    computador e em cada navegador novo — uma pergunta de boas-vindas que
 *    reaparece deixa de ser boas-vindas e vira incômodo.
 *
 * 2. **Pular também liga os feriados**, só que nos nacionais. Quem pulou não
 *    disse "não quero feriado": disse "não agora". Os 12 nacionais valem para
 *    todo mundo, e a tela de Integrações continua lá para ajustar ou desligar.
 *
 * 3. **Não bloqueia.** Se a chamada falhar, a folha fecha do mesmo jeito. Ficar
 *    preso numa pergunta opcional por causa de rede ruim seria o pior começo
 *    possível.
 */
import { useState } from 'react';
import { MapPin } from 'lucide-react';
import { Sheet } from '../../components/Sheet';
import { Button } from '../../components/ui';
import { useIntegrations, useSetIntegration } from '../../lib/hooks';
import { PlacePicker, type Place } from './PlacePicker';

export function CityOnboarding() {
  const { data } = useIntegrations();
  const set = useSetIntegration();
  const [place, setPlace] = useState<Place>({});
  const [fechado, setFechado] = useState(false);

  const feriados = data?.find((d) => d.kind === 'holidays');
  const opts = (feriados?.options ?? {}) as { asked?: boolean };

  // Só pergunta depois que as integrações chegaram, e só uma vez por conta.
  if (fechado || !feriados || opts.asked) return null;

  function responder(p: Place) {
    setFechado(true);
    set.mutate({
      kind: 'holidays',
      enabled: true,
      options: { asked: true, uf: p.uf ?? null, city: p.city ?? null },
    });
  }

  return (
    <Sheet open onClose={() => responder({})} title="Onde você mora?">
      <p className="muted">
        Para o Weekly já trazer os feriados certos. Cada estado tem os seus, e eles
        caem no meio da semana sem avisar.
      </p>

      <div className="onboard-city">
        <p className="onboard-city__icon"><MapPin size={22} aria-hidden /></p>
        <PlacePicker value={place} onChange={setPlace} autoFocus />
      </div>

      <div className="onboard-city__actions">
        <Button variant="ghost" onClick={() => responder({})}>
          Pular
        </Button>
        <Button
          variant="primary"
          disabled={!place.uf || set.isPending}
          onClick={() => responder(place)}
        >
          Usar este lugar
        </Button>
      </div>

      <p className="muted onboard-city__foot">
        Dá para mudar quando quiser em Perfil · Integrações. Pulando, entram só os
        feriados nacionais.
      </p>
    </Sheet>
  );
}
