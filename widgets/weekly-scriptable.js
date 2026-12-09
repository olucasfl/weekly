// Weekly — widget para iPhone, via Scriptable (https://scriptable.app)
//
// Cole num script novo e troque a URL abaixo pelo endereço que a tela
// Perfil → Integrações → Widget gerou. Nada mais precisa mudar.
//
// Este arquivo NÃO faz parte do build do Weekly: ele roda no Scriptable, que tem
// as próprias APIs globais (ListWidget, Font, Color…). É por isso que ele não
// parece com o resto do código do projeto.

const URL_WEEKLY = 'https://sua-api.onrender.com/widget?token=COLE_O_SEU_AQUI';

// Onde tocar leva. `/dia/<data>` é rota do PWA desde a Etapa 2.
const APP_URL = 'https://seu-weekly.vercel.app';

const ACCENT = new Color('#6D4AFF');
const INK = Color.dynamic(new Color('#1A1A1F'), new Color('#F2F2F7'));
const INK_2 = Color.dynamic(new Color('#5C5C66'), new Color('#A8A8B3'));

/**
 * Busca o dia, com cache em disco.
 *
 * O cache não é otimização: é o que faz o widget mostrar algo quando o celular
 * está sem rede. Sem ele, qualquer falha de rede deixa um retângulo vazio na home.
 */
async function load() {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.cacheDirectory(), 'weekly-widget.json');

  try {
    const data = await new Request(URL_WEEKLY).loadJSON();
    fm.writeString(cache, JSON.stringify(data));
    return { data, stale: false };
  } catch (e) {
    if (fm.fileExists(cache)) {
      return { data: JSON.parse(fm.readString(cache)), stale: true };
    }
    return { data: null, stale: false };
  }
}

function hhmm(iso) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const { data, stale } = await load();
const w = new ListWidget();
w.backgroundColor = Color.dynamic(new Color('#FFFFFF'), new Color('#16161B'));
w.setPadding(14, 14, 14, 14);

if (!data) {
  const t = w.addText('Weekly');
  t.font = Font.semiboldSystemFont(15);
  t.textColor = INK;
  const e = w.addText('sem conexão');
  e.font = Font.systemFont(12);
  e.textColor = INK_2;
} else {
  w.url = `${APP_URL}/dia/${data.date}`;

  // Linha de cima: o percentual, grande, e a sequência à direita.
  const top = w.addStack();
  top.centerAlignContent();

  const pct = top.addText(`${data.percent}%`);
  pct.font = Font.boldSystemFont(30);
  pct.textColor = data.percent === 100 ? ACCENT : INK;

  top.addSpacer();

  if (data.streak > 0) {
    const streak = top.addText(`${data.streak}d`);
    streak.font = Font.semiboldSystemFont(14);
    streak.textColor = ACCENT;
  }

  const sub = w.addText(`${data.done} de ${data.total} hoje`);
  sub.font = Font.systemFont(11);
  sub.textColor = INK_2;

  w.addSpacer(8);

  // O próximo item, que é a pergunta que o widget existe para responder.
  if (data.next) {
    const next = w.addStack();
    next.centerAlignContent();

    const time = next.addText(data.next.time);
    time.font = Font.semiboldRoundedSystemFont(13);
    time.textColor = ACCENT;

    next.addSpacer(7);

    const title = next.addText(data.next.title);
    title.font = Font.systemFont(13);
    title.textColor = INK;
    title.lineLimit = 1;
  } else if (data.total > 0) {
    const done = w.addText('tudo feito');
    done.font = Font.semiboldSystemFont(13);
    done.textColor = ACCENT;
  } else {
    const free = w.addText('nada hoje');
    free.font = Font.systemFont(13);
    free.textColor = INK_2;
  }

  // A contagem regressiva mais próxima, se houver.
  if (data.countdowns && data.countdowns.length > 0) {
    const c = data.countdowns[0];
    w.addSpacer(4);
    const cd = w.addText(`${c.title} · ${c.daysLeft}d`);
    cd.font = Font.systemFont(11);
    cd.textColor = INK_2;
    cd.lineLimit = 1;
  }

  w.addSpacer();

  // A hora da última busca, sempre. Quem decide quando atualizar é o iOS, e sem
  // isto você olha um número de 40 minutos atrás pensando que é o de agora.
  const foot = w.addText(stale ? `offline · ${hhmm(data.generatedAt)}` : hhmm(data.generatedAt));
  foot.font = Font.systemFont(9);
  foot.textColor = INK_2;
}

if (config.runsInWidget) Script.setWidget(w);
else w.presentSmall();
Script.complete();
