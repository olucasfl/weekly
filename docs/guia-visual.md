# Weekly — Guia de desenvolvimento do visual

Direção escolhida: **B — Editorial**, em 09/12/2026.
Pranchas de referência: <https://claude.ai/artifact/5AKW8Np5QdmFmiGhQ69pRn>

> **Como usar:** este arquivo é a fonte de verdade do visual. Token, cor, sombra, duração, raio e
> regra de tema saem daqui — nunca de um valor inventado na hora dentro de um componente. O plano de
> refatoração em etapas continua em [`refatoracao-2026.md`](refatoracao-2026.md); este guia é o
> "como", aquele é o "o quê e em que ordem".
>
> Regra que não muda: **nada aqui toca `shared/src/recurrence.ts` nem o job de push**. Visual é
> casca. O motor de recorrência e as notificações ficam exatamente como estão.

## Índice

1. [A direção](#1-a-direção)
2. [Temas: claro e escuro](#2-temas-claro-e-escuro)
3. [Marca, ícones e splash](#3-marca-ícones-e-splash)
4. [Tipografia](#4-tipografia)
5. [Espaço, raio e elevação](#5-espaço-raio-e-elevação)
6. [Componentes](#6-componentes)
7. [Motion](#7-motion)
8. [Celular e PWA](#8-celular-e-pwa)
9. [PC](#9-pc)
10. [Responsividade](#10-responsividade)
11. [Acessibilidade](#11-acessibilidade)
12. [Ferramentas](#12-ferramentas)
13. [Checklist de aceite](#13-checklist-de-aceite)
14. [Ordem de implementação](#14-ordem-de-implementação)

---

## 1. A direção

**Editorial.** Sério por intenção, não por ser cinza. O que define:

| Traço | Decisão |
|---|---|
| Base | Clara por padrão, escura completa (§2) |
| Acento | Violeta saturado — a cor carrega a identidade, não é detalhe |
| Tipo | `Space Grotesk` display + `Inter` corpo. Números e títulos grandes, tracking negativo |
| Forma | Raio generoso (13–23px), cartão sobre fundo, sem borda decorativa |
| Densidade | Respiro. O dia é um hero, não uma linha de tabela |
| PC | Uma coluna por dia, não grade de horas. Nav horizontal no topo |
| Motion | Expressivo: 220–380ms, spring onde há gesto, stagger em lista |
| Marca | Anel partido em sete arcos — os cumpridos ficam cheios, o de hoje é coral |

O que a direção **não** é: não é escura-por-padrão, não é densidade de terminal, não tem grade de
horas no desktop, não usa cinza para categoria.

---

## 2. Temas: claro e escuro

Os dois são de primeira classe. O escuro não é o claro invertido — ele muda **cinco coisas** além da
cor: elevação, saturação do acento, contraste do texto sobre o acento, amplitude das animações de
carregamento, e a cor do toast.

### 2.1 Tokens — claro (padrão)

```css
:root,
[data-theme='light'] {
  color-scheme: light;

  /* superfícies — sobem com sombra */
  --bg:            #F4F3F8;
  --surface:       #FFFFFF;
  --surface-2:     #ECEAF4;
  --surface-sunk:  #E7E5F0;

  /* linhas */
  --line:          #E7E5F0;
  --line-strong:   #DEDCEA;

  /* texto */
  --text:          #15161C;
  --text-dim:      #585C6B;
  --text-faint:    #767B8C;

  /* acento */
  --accent:        #5B46E5;
  --accent-hover:  #4A35C9;
  --accent-press:  #3E2BAD;
  --accent-soft:   #EDE9FE;
  --accent-ink:    #44349E;  /* texto sobre --accent-soft */
  --on-accent:     #FFFFFF;  /* texto sobre --accent */
  --coral:         #FF6B4A;

  /* semântica */
  --ok:        #0E9A86;  --ok-soft:   #DCF5F0;  --ok-ink:   #0A6F62;
  --warn:      #9A6A06;  --warn-soft: #FDF0D5;  --warn-ink: #7A5405;
  --err:       #C73F23;  --err-soft:  #FFEDE8;  --err-ink:  #A93317;
  --info:      #44349E;  --info-soft: #EDE9FE;  --info-ink: #2E2370;

  /* categorias */
  --cat-saude:    #0E9A86;  --cat-saude-soft:    #DCF5F0;
  --cat-trabalho: #5B46E5;  --cat-trabalho-soft: #EDE9FE;
  --cat-pessoal:  #C98A09;  --cat-pessoal-soft:  #FDF0D5;
  --cat-casa:     #C73F23;  --cat-casa-soft:     #FFEDE8;

  /* elevação por sombra */
  --shadow-1: 0 1px 2px rgba(21,22,28,.04), 0 6px 18px rgba(21,22,28,.05);
  --shadow-2: 0 2px 6px rgba(21,22,28,.06), 0 14px 32px rgba(21,22,28,.12);
  --shadow-3: 0 -16px 48px rgba(21,22,28,.22);  /* folha de baixo */

  /* marca */
  --ring-empty: #E3DFF9;
  --ring-full:  #5B46E5;
  --ring-today: #FF6B4A;
  --wordmark:   #15161C;

  /* esqueleto de carregamento */
  --skeleton:      #E4E1EF;
  --skeleton-min:  .45;  /* opacidade mínima do pulso */

  /* toast — sempre contrasta com a página */
  --toast-bg:   #15161C;
  --toast-text: #FFFFFF;
  --toast-link: #A396FF;

  --focus: #5B46E5;
}
```

### 2.2 Tokens — escuro

```css
[data-theme='dark'] {
  color-scheme: dark;

  /* superfícies — sobem ficando MAIS CLARAS, não com sombra */
  --bg:            #121119;
  --surface:       #1A1925;
  --surface-2:     #232231;
  --surface-sunk:  #0E0D14;

  --line:          #2A2939;
  --line-strong:   #3A3850;

  --text:          #E9E7F2;
  --text-dim:      #A6A3BA;
  --text-faint:    #8B88A2;

  /* acento CLAREIA e o texto sobre ele ESCURECE */
  --accent:        #8B79FF;
  --accent-hover:  #9D8DFF;
  --accent-press:  #7C68F0;
  --accent-soft:   #241F3D;
  --accent-ink:    #B9ADFF;
  --on-accent:     #1A1330;
  --coral:         #FF8468;

  --ok:        #3FD1B8;  --ok-soft:   #0F2E29;  --ok-ink:   #6FE0CC;
  --warn:      #E8B33F;  --warn-soft: #302612;  --warn-ink: #F2C96F;
  --err:       #FF8468;  --err-soft:  #351A14;  --err-ink:  #FFA592;
  --info:      #A396FF;  --info-soft: #241F3D;  --info-ink: #C3BAFF;

  --cat-saude:    #3FD1B8;  --cat-saude-soft:    #0F2E29;
  --cat-trabalho: #8B79FF;  --cat-trabalho-soft: #241F3D;
  --cat-pessoal:  #E8B33F;  --cat-pessoal-soft:  #302612;
  --cat-casa:     #FF8468;  --cat-casa-soft:     #351A14;

  /* sombra quase não existe no escuro: elevação é --surface-2 + --line */
  --shadow-1: none;
  --shadow-2: 0 8px 24px rgba(0,0,0,.45);
  --shadow-3: 0 -16px 48px rgba(0,0,0,.6);

  --ring-empty: #3A3752;
  --ring-full:  #8B79FF;
  --ring-today: #FF8468;
  --wordmark:   #FFFFFF;

  --skeleton:      #232231;
  --skeleton-min:  .62;  /* amplitude menor: no escuro o pulso incomoda mais */

  --toast-bg:   #2A2939;
  --toast-text: #F2F0FA;
  --toast-link: #B9ADFF;

  --focus: #8B79FF;
}
```

### 2.3 Por que o acento muda de valor

`#5B46E5` sobre `#121119` dá ~2,6:1 — reprova como texto. `#8B79FF` sobre o mesmo fundo dá ~5,6:1.
E branco sobre `#8B79FF` dá ~3,2:1, também reprova, por isso `--on-accent` vira tinta escura
(`#1A1330` sobre `#8B79FF` ≈ 5,3:1).

**Consequência prática:** no escuro o botão primário é violeta claro com texto escuro. Não é um erro
de tema, é a única forma de o botão passar em contraste. Mesma lógica vale para `--ok`, `--warn` e
`--err`, que clareiam todos.

> Os números acima são cálculo de projeto. **Verificar no build** com um checador (§11) antes de
> fechar a Etapa — um par que reprovar troca de tom, não de regra.
>
> **Verificado em 09/12/2026** por `web/scripts/check-contrast.mjs`, 68 pares nos dois temas.
> O escuro passou inteiro. O claro reprovou quatro pares e os tons foram trocados, exatamente
> como a regra manda:
>
> | Token | Era | Virou | Por quê |
> |---|---|---|---|
> | `--text-faint` | `#767B8C` | `#646878` | 3,82:1 sobre `--bg`. É o par que o próprio §11.1 aponta como o que mais reprova |
> | `--coral` | `#FF6B4A` | `#E35B3C` | 2,55:1 sobre `--bg`; o arco de hoje é ícone funcional e precisa de 3:1 |
> | `--ring-today` (claro) | `#FF6B4A` | `#E35B3C` | acompanha o coral |
> | `--cat-pessoal` | `#C98A09` | `#B07A07` | 2,61:1 sobre a `soft` dela |

### 2.4 O que muda por tema, além da cor

| Coisa | Claro | Escuro |
|---|---|---|
| Elevação do cartão | `--shadow-1` sobre `--surface` | `--surface-2` + 1px `--line`, sem sombra |
| Botão primário | violeta, texto branco | violeta claro, **texto escuro** |
| Toast | fundo escuro sobre página clara | fundo `--surface-2` sobre página escura |
| Pulso do esqueleto | opacidade 1 → .45 | opacidade 1 → .62 (amplitude menor) |
| Anel ao fechar o dia | gira, sem brilho | gira **+ `drop-shadow` do violeta por 300ms** |
| Arcos vazios da marca | `#E3DFF9` | `#3A3752` |
| Foco | `#5B46E5`, offset 2px | `#8B79FF`, offset 2px |
| `theme-color` da barra | `#F4F3F8` | `#121119` |

### 2.5 Mecânica da troca

Três estados: `light`, `dark`, `auto` (segue o sistema). Padrão: **`auto`**.

```html
<!-- index.html, ANTES de qualquer CSS: evita o flash de tema errado -->
<script>
  (function () {
    var t = localStorage.getItem('weekly:theme') || 'auto';
    var dark = t === 'dark' || (t === 'auto' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.dataset.themePref = t;
  })();
</script>
```

```html
<!-- as duas linhas: o navegador escolhe pela media query -->
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#F4F3F8">
<meta name="theme-color" media="(prefers-color-scheme: dark)"  content="#121119">
```

Regras:

- O atributo resolvido fica sempre em `data-theme` (`light` ou `dark`), **nunca** `auto`. A
  preferência crua vive em `data-theme-pref`, para o seletor de tema saber o que marcar.
- Em `auto`, um listener no `matchMedia` reescreve `data-theme` quando o sistema muda, sem recarregar.
- Ao trocar manualmente, atualizar também a `<meta name="theme-color">` sem media (para o
  standalone no iOS, que lê a primeira que casa no momento da instalação da view).
- `color-scheme` nos dois temas: faz scrollbar, `<input type=date>` e menu nativo seguirem o tema de
  graça.
- A troca é animada com View Transitions, 260ms, cross-fade na raiz (§7.2) — e desligada em
  `prefers-reduced-motion`.
- Todo componente lê token, nunca hex. Um hex literal em `.tsx` ou `.css` de componente é bug de
  revisão: quebra um dos dois temas por definição.

---

## 3. Marca, ícones e splash

### 3.1 O anel

Um círculo partido em sete arcos. Construção exata:

```
viewBox      0 0 48 48
raio         17            (centro 24,24)  → circunferência 106,81
traço        5.5           stroke-linecap: round
dasharray    6.35 106.81   (um arco por círculo, o resto some)
rotações     -90 + i * 51.4286   para i de 0 a 6
```

> **Correção de 09/12/2026, feita ao renderizar o ícone em 512px.** Este guia dizia
> `dasharray 11.8 95`. Está errado: com `stroke-linecap: round` cada ponta ganha meio
> traço, então o arco desenhado mede `dash + traço`. Com 11,8 + 5,5 = 17,3 contra um
> passo de 15,26, os sete arcos se tocam e o anel vira um círculo sólido de cores
> diferentes. Em 28px passa despercebido; em 512px é gritante.
>
> A fórmula, usada igual no componente e no gerador de ícones:
>
> ```
> dash = circunferência / arcos − traço × 1,62
> ```
>
> O `1,62` é o traço das duas pontas (1,0) mais a fresta entre arcos (0,62 do traço).
> Para 7 arcos de traço 5,5: 106,81/7 − 8,91 = **6,35**.

Semântica dos arcos, e isso é o ponto da direção: **o logo e o medidor de progresso são o mesmo
componente.** Arco cheio = dia cumprido, arco coral = hoje, arco vazio = ainda vem.

```tsx
<WeekRing done={4} today={5} size={28} />   // 7 arcos, estado real
<WeekRing variant="brand" size={28} />      // 4 cheios + coral, o lockup
```

Um só componente serve: logo do header, anel de % no hero do dia, estado vazio, splash animado e a
volta de 360° quando o dia fecha. Não existe um SVG de logo separado do anel de progresso.

### 3.2 Lockups e cor por tema

O SVG lê token, então **um arquivo serve os dois temas**:

```tsx
stroke="var(--ring-empty)"   // arcos pendentes
stroke="var(--ring-full)"    // arcos cumpridos
stroke="var(--ring-today)"   // o arco de hoje
fill="var(--wordmark)"       // a palavra "Weekly"
```

| Lockup | Quando |
|---|---|
| Horizontal (anel + "Weekly") | header do PC, tela de login, rodapé |
| Só o anel | header do celular, favicon, ícone |
| Monocromático (`currentColor`) | impressão, e-mail de notificação, exportação |

**Reduções:** 32px mostra os 7 arcos; 24px vira 4 arcos com traço 8; 16px vira 2 arcos com traço 11.
Mínimo absoluto 16px. A silhueta é um círculo, então ela sobrevive; o detalhe é que se perde.

**Área de respiro:** a altura de um arco (≈ 11% do lado) livre em volta do lockup.

### 3.3 Ícones do PWA — e por que não mudam com o tema

```json
"icons": [
  { "src": "/icon-192.png",     "sizes": "192x192", "type": "image/png",     "purpose": "any" },
  { "src": "/icon-512.png",     "sizes": "512x512", "type": "image/png",     "purpose": "any" },
  { "src": "/maskable-512.png", "sizes": "512x512", "type": "image/png",     "purpose": "maskable" },
  { "src": "/mono-512.svg",     "sizes": "any",     "type": "image/svg+xml", "purpose": "monochrome" }
]
```

```html
<link rel="apple-touch-icon" href="/icon-180.png">
```

**O ícone instalado é um só, e é assim por limitação de plataforma, não por preguiça:**

- O Web App Manifest **não tem campo de ícone por tema**. Não existe `icons_dark`.
- O ícone é gravado no instalador no momento em que a pessoa adiciona à tela de início. Trocar
  depois exige reinstalar.
- As variantes escura e tingida de ícone do iOS 18 são recurso de *asset catalog* do Xcode, para app
  nativo. PWA não alcança.

Por isso o desenho tem de funcionar numa tela de início clara **e** escura: **placa violeta cheia,
nunca fundo transparente**. Fundo transparente é o erro clássico — fica invisível em metade dos
aparelhos.

A única adaptação de tema que o ícone aceita é `purpose: "monochrome"`, que o Android 13+ usa quando
a pessoa liga "ícones temáticos" no sistema. Custa um SVG; vale mandar.

`maskable` recua o anel para dentro dos 80% centrais e mantém a placa cheia até a borda. Como o anel
já é redondo, a máscara do launcher não tem o que cortar.

Arquivos a gerar, todos de **um SVG master** (§12):

```
icon-180.png      apple-touch-icon
icon-192.png      any
icon-512.png      any
maskable-512.png  maskable, anel a 80%
mono-512.svg      monochrome
favicon.svg       com media query interna
favicon.ico       fallback 32px
```

### 3.4 Favicon

O `favicon.svg` carrega a media query dentro dele, e aí sim o tema funciona:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
  <style>
    .empty { stroke: #D5CFF5 }
    .full  { stroke: #5B46E5 }
    @media (prefers-color-scheme: dark) {
      .empty { stroke: #3A3752 }
      .full  { stroke: #8B79FF }
    }
  </style>
  <!-- arcos com class="empty" / class="full" -->
</svg>
```

```html
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon.ico" sizes="32x32">
```

Chrome e Firefox honram a media query interna. Safari é inconsistente nisso — o `.ico` cobre o caso.
Não vale brigar: é um favicon.

### 3.5 Splash

Três coisas diferentes, e só uma delas é tematizável de verdade.

**iOS — `apple-touch-startup-image`.** Imagem estática, uma por tamanho de tela. O atributo `media`
aceita `prefers-color-scheme` junto das métricas, então aqui **dá** para ter o par:

```html
<link rel="apple-touch-startup-image"
      media="(prefers-color-scheme: light) and (device-width: 390px) and (device-height: 844px)
             and (-webkit-device-pixel-ratio: 3)"
      href="/splash/390x844-light.png">
<link rel="apple-touch-startup-image"
      media="(prefers-color-scheme: dark) and (device-width: 390px) and (device-height: 844px)
             and (-webkit-device-pixel-ratio: 3)"
      href="/splash/390x844-dark.png">
```

| Tema | Fundo | Aura | Anel (a pista) |
|---|---|---|---|
| Claro | gradiente `#FFFFFF` → `#F7F5FE` → `#EDE8FD` | `#5B46E5` a 13% | sete arcos em `#BFB4EE` |
| Escuro | gradiente `#0A0813` → `#141026` → `#1D1733` | `#8B79FF` a 26% | sete arcos em `#3A3752` |

São desenhos **diferentes**, não o mesmo mais claro. O anel fica a 50% × 46% da
altura, raio 66px de CSS. **Sem palavra na imagem**: o gerador rasteriza com as
fontes do sistema e Space Grotesk não existe na máquina de build — o nome entra
depois, no DOM, onde a fonte existe.

**E o anel sai VAZIO de propósito**: os sete arcos no tom de "vazio", sem os
quatro cheios nem o coral de hoje. Esta imagem é a semana por preencher.

Até dez/2026 o claro era placa violeta cheia com "Weekly" escrito. Virou
gradiente quase branco com a marca solta pelo motivo abaixo: uma segunda tela
tinha de começar exatamente aqui, e placa chapada atrás de uma interface clara
é um flash violeta no meio da abertura.

**A imagem é o primeiro quadro da animação.** `web/src/components/Splash.tsx`
desenha a mesma pista em DOM — mesma fórmula, mesmas cores, mesmo centro — e
**acrescenta** dali: cinco arcos coloridos se desenham sobre a pista, um de
cada vez; depois o nome entra letra por letra, cada uma subindo e saindo de um
desfoque; depois o conjunto cresce e abre para o app. Medido: 1,3/255 de
diferença média entre a imagem e o DOM no claro, 1,9/255 no escuro.

**Só movimento aditivo** — nada do que está no quadro 0 pode sumir, e é por
isso que o PNG não traz a cor: um arco colorido na imagem teria de ser apagado
para poder se desenhar. O porquê, e o histórico das splashes brigando, está em
[`../web/CLAUDE.md`](../web/CLAUDE.md) §6.

> Mudar este desenho muda o hash do arquivo, e a `apple-touch-startup-image` só
> troca no aparelho quando a pessoa remove e adiciona de novo à tela inicial.

Custo honesto: **dobra a contagem de arquivos de splash** (~14 tamanhos × 2 ≈ 28 PNGs). O gerador
tem opção de variante escura (`darkResizeOptions`); conferir na versão instalada e, se não houver,
gerar o segundo conjunto do mesmo SVG trocando os tokens.

**Android / Chrome.** A splash é montada pelo navegador a partir de `background_color` + o ícone 512.
É **uma só**, não tematizável. Fica `"background_color": "#5B46E5"`. Aparece por ~400ms; não vale
distorcer a identidade por causa dela.

**A animação dentro do app** — essa sim é por tema, e é onde o movimento começa:

```
0ms    anel vazio, só o primeiro arco
→      os 7 arcos entram em sentido horário, spring, 60ms entre cada, o coral por último
560ms  anel completo
→      o anel encolhe e vai para o canto do header: é o mesmo elemento, não um corte
```

No escuro, o anel completo recebe um `drop-shadow` do violeta por 300ms e sai; no claro, não. Violeta
saturado sobre fundo escuro lê mais chapado, o brilho devolve o volume.

**Nunca** desenhar barra de status falsa na splash nem no app.

---

## 4. Tipografia

| Papel | Fonte / peso | Tamanho / altura / tracking | Onde |
|---|---|---|---|
| `display-xl` | Space Grotesk 600 | 50 / 1.0 / −0.045em | "Semana 50", "Agenda". No celular: 42 |
| `display-l` | Space Grotesk 600 | 25 / 1.15 / −0.035em | título de painel, nome do item selecionado |
| `display-m` | Space Grotesk 600 | 19 / 1.2 / −0.03em | título de folha, estado vazio |
| `title` | Space Grotesk 600 | 17 / 1.25 / −0.025em | **título de item** — o texto mais repetido do app |
| `body` | Inter 400 | 15 / 1.6 | descrição, nota do dia, qualquer frase para ler |
| `body-s` | Inter 400 | 13.5 / 1.5 | texto de apoio, linha de erro |
| `meta` | Inter 500 | 12.5 / 1.45 | hora, categoria, contagem |
| `label` | Inter 600 | 11 / 1.2 / 0.16em / caixa alta | rótulo de seção |
| `mono` | IBM Plex Mono 400–500 | 10.5–11.5 | token, atalho de teclado, código |

**Autohospedar, não CDN.** `@fontsource/space-grotesk`, `@fontsource/inter`,
`@fontsource/ibm-plex-mono`. Motivo: nada de requisição a terceiro (privacidade), LCP previsível e
sem FOUT dependendo de domínio alheio. Pesos exatos: Space Grotesk 500/600, Inter 400/500/600,
IBM Plex Mono 400/500 — nada além disso. Subset `latin` + `latin-ext` (pt-BR precisa de `ã õ ç`).
`font-display: swap`.

**Fluido só no display:**

```css
--fs-display-xl: clamp(34px, 3.4vw + 20px, 50px);
--fs-display-l:  clamp(21px, 1.0vw + 17px, 25px);
```

Corpo é fixo. Texto de leitura não escala com a janela — escala com a preferência do usuário, que o
`rem` já respeita.

**Exceção que não se discute:** todo `<input>`, `<select>` e `<textarea>` tem **no mínimo 16px**,
mesmo que o rótulo ao lado seja 13,5. Abaixo de 16 o Safari do iPhone dá zoom no foco e destrói o
layout (§8).

---

## 5. Espaço, raio e elevação

**Espaço** — base 4, passos permitidos. Fora da lista, não entra:

```css
--sp-1: 4px;   --sp-2: 7px;   --sp-3: 9px;   --sp-4: 11px;
--sp-5: 14px;  --sp-6: 18px;  --sp-7: 22px;  --sp-8: 26px;
--sp-9: 32px;  --sp-10: 40px; --sp-11: 56px;
```

**Raio:**

```css
--r-sm:   7px;    /* chip, etiqueta */
--r-md:   13px;   /* campo interno, cartão de coluna */
--r-lg:   18px;   /* cartão de item */
--r-xl:   22px;   /* painel, cartão de seção */
--r-2xl:  28px;   /* folha de baixo */
--r-pill: 999px;  /* botão, aba, pílula de dia */
```

**Elevação** — três níveis, e a regra de tema do §2.4:

| Nível | Claro | Escuro | Uso |
|---|---|---|---|
| 0 | `--surface` sem sombra | `--surface` + 1px `--line` | cartão em repouso dentro de painel |
| 1 | `--shadow-1` | `--surface-2`, sem sombra | cartão de item, painel |
| 2 | `--shadow-2` | `--surface-2` + `--shadow-2` | menu, popover, dia de hoje |
| 3 | `--shadow-3` | `--shadow-3` | folha de baixo, modal |

No escuro **nunca** subir elevação só com sombra: sombra preta sobre fundo escuro não aparece. Sobe
com superfície mais clara.

**Toque:** controle tem altura mínima **46px** e área de acerto mínima **44×44**. Ícone solitário
ganha caixa de 44 com o SVG de 17–21 centralizado — o desenho é pequeno, a área não.

---

## 6. Componentes

Quinze. Nenhum componente novo entra sem estar nesta lista, e nenhum lê hex.

### 6.1 Botão

Altura 46px, raio `--r-pill`, `font-weight: 600`, `font-size: 14px`, gap 8px para o ícone (18px).

| Variante | normal | hover | pressed | disabled | loading |
|---|---|---|---|---|---|
| **Primário** | `--accent` / `--on-accent` | `--accent-hover` | `--accent-press` + `scale(.97)` | `--line-strong` / `--text-faint` | `--accent-hover`, spinner + "Salvando…" |
| **Secundário** | `--surface` + inset 1.5px `--line-strong` | `--surface-2` | `--surface-2` + `scale(.97)` | `--text-faint`, inset `--line` | `--surface-2` + spinner |
| **Fantasma** | transparente / `--accent` | `--accent-soft` | `--accent-soft` + `scale(.97)` | `--text-faint` | `--accent-soft` + spinner |
| **Destrutivo** | `--err-soft` / `--err` | `--err-soft` escurecido | **inverte**: `--err` / branco + `scale(.97)` | superfície neutra / `--text-faint` | `--err-soft` + spinner |

Regras:

- `loading` **trava a largura** (`min-width` do estado normal) e troca só o texto. Zero reflow.
  `aria-busy="true"`, `disabled`, mas o foco permanece onde está.
- `hover` só atrás de `@media (hover: hover) and (pointer: fine)` (§9). No celular, hover é um estado
  que não existe e que fica colado depois do toque.
- `pressed` é `:active` e vem com `transition: transform 90ms`. Nunca `transform` em `hover`.
- Destrutivo invertendo no `pressed` é intencional: o único botão que fica mais agressivo conforme
  você se compromete.

### 6.2 Campo

`height: 54px` no celular, 46px no PC. Raio `--r-md`, **16px de fonte no mínimo**. Foco:
`outline: 2px solid var(--focus); outline-offset: 2px`. Erro: `inset 0 0 0 1.5px var(--err)` +
linha de mensagem em `--err-ink`, `body-s`, logo abaixo — nunca só a borda vermelha, que é
invisível para quem não distingue a cor.

O fundo depende de **onde o campo está**:

| Onde | Fundo | Borda |
|---|---|---|
| sobre `--bg` (tela comum) | `--surface` | `inset 0 0 0 1px var(--line)` |
| **dentro de uma folha** | `--surface-2` | `inset 0 0 0 1px var(--line-strong)` |

A folha já é `--surface`. Campo `--surface` dentro dela só se distinguia por uma linha de 1px, e
no escuro, num celular, essa linha some: o formulário virava uma lista de rótulos soltos no ar.
Dentro de folha o campo precisa de preenchimento próprio para ser um BLOCO.

`<textarea>` cresce até 5 linhas e aí rola. `resize: none`.

#### Data e hora: a caixa é NOSSA

`<input type="date">` e `type="time"` não se deixam vestir no iOS. Tentou-se, e cada conserto
revelava outro: o valor sai centralizado, **vazio a caixa colapsa** (o bloco interno tem altura
zero — é o buraco em que o campo "Termina em" se transformava), a largura intrínseca empurra a
coluna da grade para fora, `::-webkit-date-and-time-value` não obedece de forma confiável, e o
conserto conhecido do alinhamento vertical (`display: flex`) estraga o Chrome.

Então, **no iOS, o controle nativo sai de vista**: fica por cima, `opacity: 0`, ocupando a caixa
inteira, só como alvo de toque que abre o seletor do sistema. Quem desenha a caixa, o valor, a
altura e o ícone é a `.dt`. No Chrome o nativo funciona bem e continua à vista — lá só o estado
vazio é nosso.

| | iOS (`@supports (-webkit-touch-callout: none)`) | Chrome e o resto |
|---|---|---|
| caixa, altura, borda | `.dt` | `.dt` |
| valor | `.dt__texto` (`19/06/2026`) | o nativo |
| vazio | `.dt__texto` (`Sem hora`) | `.dt__texto`, com a máscara `dd/mm/aaaa` apagada |
| ícone | `.dt__icone`, só desenho | `::-webkit-calendar-picker-indicator`, que é o alvo que abre |
| alvo de toque | o input inteiro, invisível | o ícone |

`opacity: 0` e não `display: none`: o input continua sendo um input de verdade — abre o seletor,
responde ao `<label>` e existe para o leitor de tela. O foco é da caixa (`:focus-within`).

Campo opcional preenchido ganha um `×`. Sem ele não há como esvaziar uma data num celular: o
seletor do iOS não tem "apagar" e teclado não há.

### 6.3 Chip de filtro e pílula de repetição

Altura 38–46px, `--r-pill`. Desligado: `--surface` / `--text-dim`. Ligado: `--accent-soft` /
`--accent-ink`, ou `--text` / `--surface` invertido quando é seleção única forte (as pílulas de
repetição usam `#15161C` cheio no claro, `--surface-2` no escuro).

### 6.4 Pílula de dia (faixa da semana)

`flex: 1`, altura 62px, `--r-lg`, duas linhas: abreviação (`meta`) e número (`display` 16px).
Hoje/selecionado: fundo `--text` com texto `--bg` — o inverso total, que funciona nos dois temas sem
caso especial.

### 6.5 Interruptor

Trilho 50×30, botão 24, `--r-pill`. Desligado `--line-strong`, ligado `--accent`. Move com
`justify-content` + transição de 200ms. `role` nativo: é um `<button aria-pressed>` ou
`<input type=checkbox>` com rótulo — nunca uma `div`.

### 6.6 Cartão de item

`--surface`, `--r-lg`, padding 17/16, elevação 1. Quatro estados:

| Estado | Como |
|---|---|
| normal | elevação 1, título `title` em `--text` |
| feito | `opacity: .62`, elevação 0, título riscado em `--text-faint` |
| pulado | `opacity: .62`, título em `--text-faint` **sem** risco, chip "pulado" em `--warn-soft` |
| importante | chip "importante" em `--err-soft` / `--err-ink` |

Feito e pulado não se distinguem só pela opacidade (ambos a .62) — o risco e o chip fazem a
diferença. Opacidade igual, informação diferente.

### 6.7 `WeekRing`

O §3.1. Duas variantes (`brand`, `progress`), `size` livre, `done`/`today` em `progress`. Tamanhos em
uso: 16, 24, 26, 28, 40, 52, 66.

### 6.8 Folha de baixo

`--r-2xl` só no topo, `--shadow-3`, alça de 40×4 em `--line-strong`, altura 90% da tela no máximo,
conteúdo rola por dentro. Fundo da página escurece com `rgba(0,0,0,.35)` no claro e `rgba(0,0,0,.6)`
no escuro. Fecha por: botão X, toque no fundo, arraste para baixo além de 120px, `Esc`.
`padding-bottom: max(env(safe-area-inset-bottom), 12px)`.

### 6.9 Toast

`--toast-bg` / `--toast-text`, `--r-lg`, ícone de 24 em `--accent`, ação em `--toast-link`. Sobe de
baixo, sai em 4s, 1 por vez (o novo substitui o anterior). **Toda ação destrutiva nasce com
"Desfazer"** e o toast fica 8s nesse caso. `role="status"` para o leitor de tela; `role="alert"` só
em erro.

### 6.10 Esqueleto

Blocos em `--skeleton`, `--r-sm`, **na altura exata do conteúdo real** — se o cartão de item tem
17+7+11px de texto, o esqueleto tem isso. Pulso de opacidade 1 → `--skeleton-min`, 1600ms,
`ease-in-out`, infinito. Nada de brilho atravessando (shimmer): é a assinatura visual de app
genérico e, no escuro, pisca.

### 6.11 Estado vazio

`WeekRing` todo vazio em 54px, `display-m`, uma linha de `body-s` em `--text-dim`, um botão primário
com a ação óbvia. O texto diz o que **está** (`Terça está livre`), nunca o que falta.

### 6.12 Diálogo de apagar

Sempre as três opções, sempre nessa ordem, nunca um "Confirmar" genérico:

```
Só a terça, 9 de dezembro        superfície neutra
Deste dia em diante              superfície neutra
Tudo, inclusive o histórico      --err-soft / --err-ink
```

Para evento de data única, só a terceira linha, com o texto "Apagar o evento".

### 6.13 Abas e segmentos

Trilho `--surface` com padding 5, aba ativa `--text` / `--bg`, inativa `--text-dim`. Contador em
badge dentro da aba. Navegação por teclado: `←` `→` movem, `Home`/`End` vão aos extremos.

### 6.14 Navegação

**Celular:** barra flutuante, 62px, `--r-pill`, `--surface` + elevação 2, 22px das bordas, 30px do
fundo mais o safe area. A aba ativa mostra ícone **e** rótulo; as outras só ícone. O botão de criar é
um círculo `--accent` de 46px dentro da própria barra, não um FAB solto.

**PC:** header de 74px, `--surface`, borda inferior `--line`. Lockup, nav, busca e o botão primário
com o atalho `N` visível na própria tecla desenhada.

### 6.15 Faixa de sequência

Sete quadrados de 11px, `--r-sm`, gap 3. Cumprido `--accent`, pulado `--accent` a 45% de lightness
(`#C4BCEC` no claro, tom equivalente no escuro), vazio `--line-strong`. `aria-hidden` — o número ao
lado já diz o mesmo em texto.

---

## 7. Motion

Notação de spring: **`spring 420/30`** = rigidez 420, amortecimento 30.

### 7.1 A tabela

| O que | Como |
|---|---|
| Marcar feito | 220ms spring 420/30 no check + anel do hero recalcula |
| Arrastar a linha (swipe) | spring 480/34, segue o dedo, solta no limiar de 40% |
| Trocar de tela | 320ms view-transition cruzada |
| Folha de baixo subindo | 380ms spring 460/32 |
| Aviso (toast) entrando | 280ms spring 500/30 |
| Esqueleto carregando | 1600ms pulso de opacidade (amplitude por tema, §2.4) |
| Título encolhendo no scroll | `scroll-timeline`, escala 1 → 0.56, faixa de 0 a 120px |
| Anel de progresso | 560ms `ease-out`, o número conta junto |
| Dia fechado em 100% | o anel gira 360° em 700ms |
| Trocar de semana | 240ms + stagger de 40ms entre as colunas |
| **Trocar de tema** | 260ms cross-fade na raiz via View Transitions |

### 7.2 O que o motion muda por tema

| Movimento | Claro | Escuro |
|---|---|---|
| Pulso do esqueleto | 1 → .45 | 1 → .62 |
| Dia fechado | gira | gira **+ `drop-shadow(0 0 12px var(--accent))` por 300ms** |
| Elevação ao pressionar | sombra encolhe (via opacidade de pseudo-elemento) | superfície escurece de `--surface-2` para `--surface` |
| Toast | fundo escuro sobe | fundo claro sobe |
| Splash animada | sem brilho | com brilho ao completar |

Nunca animar `box-shadow` direto: anima a `opacity` de um `::after` que carrega a sombra.

### 7.3 As cinco regras

1. **`prefers-reduced-motion`**: duração a 1ms, e o **estado final é idêntico**. Nada de "sem
   animação, sem feedback".
2. **Só `transform` e `opacity`.** Nunca `height`, `top`, `width`, `font-size`. O título que encolhe
   usa `scale`, não `font-size` — é por isso que é `scale(.56)` e não `28px`.
3. **Nenhuma animação bloqueia o toque.** O gesto sempre interrompe o que está rodando.
4. **Scroll-driven só dentro de `@supports`.** Sem suporte, o elemento fica no estado inicial e nada
   quebra.
5. **Marcação otimista em menos de 100ms.** A UI responde já, o servidor confirma depois, e um erro
   reverte com toast de "não deu para salvar" (§6.9).

### 7.4 Com o que fazer

Três camadas, nessa ordem de preferência:

**1. CSS puro** — tudo que é mudança de estado: hover, press, seleção de chip, chevron girando,
esqueleto, foco. É a maioria. Zero JS, zero bundle.

**2. View Transitions API** — troca de tela e troca de tema. Mesmo documento é Baseline desde
out/2025; no iOS exige 18.2+. Sempre atrás de teste de suporte:

```ts
function withTransition(fn: () => void) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduced) return fn();
  document.startViewTransition(() => flushSync(fn));
}

// troca de tema
withTransition(() => { document.documentElement.dataset.theme = next; });
```

```css
::view-transition-old(root),
::view-transition-new(root) { animation-duration: 260ms; }
```

**3. Motion (motion.dev)** — só onde CSS não chega: spring interrompível que segue o dedo. Três
lugares, e só três: a linha que arrasta, a folha de baixo, o anel. Importar
`motion/react-mini` dentro de `LazyMotion` para o bundle não pagar o que não usa.

**Scroll-driven** para o header que encolhe:

```css
@supports (animation-timeline: scroll()) {
  @media (prefers-reduced-motion: no-preference) {
    .dayTitle {
      animation: shrink linear both;
      animation-timeline: scroll(root block);
      animation-range: 0 120px;
      transform-origin: left center;
    }
  }
}
@keyframes shrink { to { transform: scale(.56); } }
```

Suporte: Safari 26+, Firefox 159+, Chrome há tempos. Quem não tem, vê o título grande e pronto.

**O corte global do reduced-motion**, uma vez só, no CSS base:

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 1ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 1ms !important;
    scroll-behavior: auto !important;
  }
}
```

Com uma exceção deliberada: o esqueleto **para** de pulsar em vez de piscar uma vez — ele fica na
opacidade cheia.

---

## 8. Celular e PWA

O celular é o alvo principal — o PWA instalado é como o app é usado de verdade.

### 8.1 O `<meta viewport>`

```html
<meta name="viewport"
      content="width=device-width, initial-scale=1, viewport-fit=cover,
               interactive-widget=resizes-content">
```

- `viewport-fit=cover` é obrigatório para o `env(safe-area-inset-*)` existir. Sem ele o app fica com
  tarja branca em cima e embaixo no iPhone.
- `interactive-widget=resizes-content` faz o teclado **encolher o conteúdo** em vez de cobri-lo —
  sem isso o campo de criar item fica atrás do teclado.
- **Nunca** `maximum-scale=1` nem `user-scalable=no`. Isso bloqueia o zoom de quem precisa dele.

### 8.2 Safe areas

```css
.bottomNav {
  bottom: max(env(safe-area-inset-bottom), 30px);
  padding-left:  max(env(safe-area-inset-left),  0px);
  padding-right: max(env(safe-area-inset-right), 0px);
}
.appHeader { padding-top: max(env(safe-area-inset-top), 24px); }
.sheet     { padding-bottom: max(env(safe-area-inset-bottom), 12px); }
```

Sempre `max()` com um piso — em aparelho sem notch o `env()` é 0 e o elemento colaria na borda.
Landscape tem inset **lateral**, não só vertical: o `left`/`right` não é opcional.

### 8.3 Altura

```css
.appShell { height: 100dvh; }
@supports (-webkit-touch-callout: none) {
  .appShell { height: -webkit-fill-available; }
}
```

`100vh` no iOS inclui a barra de ferramentas que some ao rolar — a tela "pula". `dvh` resolve;
`-webkit-fill-available` cobre Safari antigo.

### 8.4 Toque

```css
button, a, [role='button'], label { touch-action: manipulation; }
.scroller { overscroll-behavior-y: contain; -webkit-overflow-scrolling: touch; }
button, .dayPill, .navTab { user-select: none; -webkit-tap-highlight-color: transparent; }
```

- `touch-action: manipulation` mata o atraso de 300ms do double-tap-to-zoom.
- `overscroll-behavior-y: contain` impede que rolar o fim da lista acione o pull-to-refresh e recarregue o app.
- `user-select: none` **só em controle**. Em texto de item, nunca: a pessoa tem direito de copiar o
  título.
- Áreas de toque: 46px de altura, 44×44 de acerto (§5). Ícone sozinho sempre em caixa de 44.

> **O app não rola de lado. Em lugar nenhum.** Nunca houve nada à direita para ver: quando acontece
> é sempre defeito — um campo com largura intrínseca grande empurrando a coluna da grade, uma fila
> de pílulas que não encolhe —, e o efeito num celular é o dedo arrastando a tela inteira e os
> botões errando o alvo.
>
> ```css
> html { overflow-x: clip; }
> ```
>
> `clip` e não `hidden`: `hidden` continua sendo um container ROLÁVEL, só que sem barra, e no iOS o
> dedo ainda arrasta. E, ao contrário de `hidden`, `clip` não transforma a página num scrollport,
> então `position: sticky` lá dentro continua igual.
>
> Isto é a REDE, não o conserto. Quem rola de lado **de propósito** (`.week-board` fora do PC,
> `.filter-row`) é um elemento por dentro, e `clip` na página não mexe nisso. Dentro de uma coluna
> de grade, a causa quase sempre é `min-width: auto`: use `minmax(0, 1fr)`.


### 8.5 Instalado vs no navegador

```ts
const standalone =
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as any).standalone === true;  // iOS antigo
```

Standalone muda: não mostrar banner de instalar, mostrar o botão de voltar próprio (não existe
botão do navegador), e tratar links externos com `target="_blank"` para não perder a sessão do app.

```html
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="Weekly">
```

`status-bar-style: default` com `viewport-fit=cover` deixa a barra de status do sistema por cima do
nosso fundo, que é o que queremos. **Não desenhar barra de status própria** em nenhuma hipótese.

### 8.6 Offline

| Ação | Offline |
|---|---|
| Ver a semana | funciona, do cache |
| Marcar feito / pulado | funciona, entra na fila e sobe depois |
| Criar / editar / apagar | espera a rede, com aviso claro (§6.9) |

O aviso de offline é a faixa `--warn-soft` do topo com a contagem da fila, nunca um modal que
bloqueia.

### 8.7 O que não se mexe

**Push e recorrência ficam como estão.** O service worker (`web/src/sw.ts`, estratégia
`injectManifest`), o VAPID, o `PushSubscription` com `timezone`, o job de notificação e o
`buildWeekOccurrences` não entram no escopo visual. Se uma mudança de UI exigir tocar neles, ela está
errada — refaz a UI.

A única coisa que o visual acrescenta perto disso: o toggle de "Lembrete" no formulário (§6.5)
continua escrevendo no mesmo campo que já escreve hoje.

### 8.8 Vibração

`navigator.vibrate(10)` ao marcar feito — **só Android**. O Safari do iOS não expõe API de haptics
para web. Então: tentar, e não construir nada que dependa disso. Nunca mais de 10ms, nunca em
scroll.

---

## 9. PC

### 9.1 Teclado primeiro

| Tecla | Faz |
|---|---|
| `N` | novo item |
| `/` | foca a busca |
| `←` `→` | semana anterior / seguinte |
| `T` | volta para hoje |
| `Espaço` | marca o item em foco |
| `E` | edita o item em foco |
| `Esc` | fecha folha, modal ou busca |
| `1`–`4` | Semana, Agenda, Metas, Progresso |

Os atalhos aparecem desenhados na interface (a tecla `N` dentro do botão, o `/` no placeholder da
busca, o painel de atalhos na tela da semana). Atalho que ninguém descobre não existe.

Nenhum deles dispara quando o foco está num campo de texto.

### 9.2 Foco

```css
:focus { outline: none; }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; border-radius: inherit; }
```

`:focus-visible`, nunca `:focus`. E nunca `outline: none` sem o par — tirar o anel de foco é tirar a
navegação por teclado do app.

### 9.3 Hover é condicional

```css
@media (hover: hover) and (pointer: fine) {
  .btn:hover { background: var(--accent-hover); }
}
```

Sem isso, no celular o estado de hover fica colado depois do toque e o item parece selecionado.

### 9.4 Medida

- Largura de conteúdo: máximo **1680px**, centralizado, padding lateral 40px (24 abaixo de 900).
- Texto de leitura (nota do dia, descrição): máximo **72ch**. Linha mais longa que isso cansa.
- A grade de 7 colunas nunca fica abaixo de 150px por coluna — abaixo disso ela quebra (§10).

---

## 10. Responsividade

### 10.1 Pontos de quebra

```css
--bp-sm:  600px;   /* celular grande, tablet em retrato */
--bp-md:  900px;   /* tablet em paisagem */
--bp-lg: 1200px;   /* desktop */
--bp-xl: 1600px;   /* tela larga */
```

| Faixa | Layout |
|---|---|
| < 600 | uma coluna, nav flutuante de baixo, criar em folha de baixo |
| 600–899 | uma coluna mais larga, nav de baixo ainda, folha ainda |
| 900–1199 | header no topo substitui a nav de baixo; os 7 dias rolam na horizontal; painel de detalhe vai para baixo |
| 1200–1599 | desktop cheio: 7 colunas visíveis, painel de detalhe ao lado |
| ≥ 1600 | igual, conteúdo travado em 1680 e o padding cresce |

A troca de nav de baixo para header é a única mudança **estrutural**. Todo o resto é a mesma árvore
de componentes em larguras diferentes.

### 10.2 Container queries, não media queries, nos componentes

O cartão de item aparece em três larguras muito diferentes: 346px no celular, 170px numa coluna do
PC, 274px no painel de detalhe. Media query olha a janela e erra nos dois últimos casos.

```css
.itemCard { container-type: inline-size; }

@container (max-width: 200px) {
  .itemCard__meta { display: none; }       /* na coluna estreita, só hora e título */
}
@container (min-width: 320px) {
  .itemCard__actions { display: flex; }    /* o botão de editar só aparece com espaço */
}
```

Regra: **media query decide o layout da página, container query decide o componente.**

### 10.3 Grade que quebra sozinha

```css
.weekBoard {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 14px;
}
@media (max-width: 1199px) {
  .weekBoard {
    grid-auto-flow: column;
    grid-auto-columns: minmax(190px, 1fr);
    grid-template-columns: none;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
  }
  .weekBoard > * { scroll-snap-align: start; }
}
```

`minmax(0, 1fr)` nos 7 — sem o `0`, um título longo estoura a coluna.

### 10.4 Matriz de teste

Nenhuma tela fecha sem passar nestes sete tamanhos:

| Tamanho | O que é | O que olhar |
|---|---|---|
| 360×800 | Android médio | o menor caso real; a faixa de dias não pode apertar |
| 390×844 | iPhone 15/16 | o alvo principal |
| 430×932 | iPhone Pro Max | sobra de espaço não vira vazio |
| 768×1024 | iPad retrato | ainda nav de baixo, e isso está certo |
| 1024×768 | iPad paisagem | a troca para header |
| 1440×900 | notebook | o alvo do desktop |
| 1920×1080 | monitor | o travamento em 1680 |

Mais: **200% de zoom** em 1440 (equivale a 720px de largura efetiva) e o teste de espaçamento de
texto (§11).

---

## 11. Acessibilidade

Não é uma etapa no fim. É condição de aceite de cada tela.

### 11.1 Contraste

| Caso | Mínimo |
|---|---|
| Texto normal | 4,5:1 |
| Texto ≥ 24px ou ≥ 19px bold | 3:1 |
| Borda de controle, ícone funcional | 3:1 |
| Rótulo de 11px em cinza | 4,5:1 — **sem exceção**, é o que mais reprova |

Os tokens de §2 foram escolhidos para passar. **Verificar no build**, nos dois temas, com um
checador — não confiar no olho nem nesta frase. Par que reprovar: muda o tom, não a regra.

### 11.2 Cor nunca sozinha

Cores que precisam ser distinguidas também diferem em **claridade**, não só em matiz. É por isso que
as categorias do escuro são `#3FD1B8`, `#8B79FF`, `#E8B33F`, `#FF8468` — quatro claridades
diferentes, não quatro matizes do mesmo tom.

E toda informação que a cor carrega tem um segundo canal: feito tem risco, pulado tem chip,
importante tem palavra, erro tem mensagem.

### 11.3 Elementos de verdade

- `<button>` para ação, `<a href>` para navegação, `<input>` + `<label>` para campo.
- **Nunca** `onClick` em `div` ou `span`. O Tab não para lá.
- `aria-label` em todo botão que é só ícone.
- SVG decorativo: `aria-hidden="true"`. SVG que informa: `role="img"` + `aria-label`.
- O `WeekRing` de progresso tem `role="img"` com `aria-label="3 de 5 feitas nesta terça"` — o número
  por extenso, não "gráfico".
- Folha de baixo e modal: foco vai para dentro ao abrir, fica preso, e volta ao elemento que abriu
  ao fechar. `Esc` fecha.
- Toast: `role="status"`; erro: `role="alert"`.

### 11.4 Preferências do sistema

- `prefers-reduced-motion` (§7.3).
- `prefers-color-scheme` (§2.5).
- `prefers-contrast: more` → engrossa bordas de `--line` para `--line-strong` e sobe `--text-dim`
  para `--text`.
- Tamanho de fonte do sistema: medidas de texto em `rem`, nunca `px` travado em container de texto.

### 11.5 Teste de espaçamento de texto

Aplicar e ver se nada corta nem se sobrepõe:

```css
* { line-height: 1.5 !important; letter-spacing: .12em !important;
    word-spacing: .16em !important; }
p { margin-bottom: 2em !important; }
```

É o teste que mais pega layout quebrado, e leva um minuto.

---

## 12. Ferramentas

### 12.1 O que entra

Tudo gratuito, tudo `npm`, nada que exija conta ou conexão externa.

| Pacote | Para que | Licença |
|---|---|---|
| `@vite-pwa/assets-generator` | gera os 7 ícones + as splashes de **um** SVG master | MIT |
| `vite-plugin-pwa` | já está no projeto; só ganha os ícones novos | MIT |
| `lucide-react` | o conjunto de ícones (traço 2px, o que as pranchas usam) | ISC |
| `@fontsource/space-grotesk`, `@fontsource/inter`, `@fontsource/ibm-plex-mono` | autohospedar as fontes (§4) | OFL |
| `motion` | spring interrompível, só nos 3 pontos de gesto (§7.4) | MIT |
| `wcag-contrast` | a checagem de contraste no CI (§12.3) | MIT |

Plataforma, sem pacote: View Transitions, scroll-driven animations, container queries,
`env(safe-area-inset-*)`, `color-scheme`, `prefers-*`.

### 12.2 O que fica de fora, e por quê

Das ferramentas de IA para design que você mandou:

| Ferramenta | Veredito |
|---|---|
| **Figma Make / Figma AI** | precisa de um arquivo Figma como entrada. E o MCP oficial do Figma publica ferramentas de **leitura** — ele lê um design, não escreve no nosso canvas. O design já existe e já é código. Não acrescenta |
| **Framer AI** | entrega um site Framer, com runtime e hospedagem próprios. Trocaria o stack inteiro |
| **Google Stitch** | gera telas em Figma ou HTML+Tailwind. Tailwind é mudança de stack num projeto de CSS puro, e as telas já estão feitas |
| **Subframe** | escreve código de verdade, mas React+Tailwind. Mesmo motivo |
| **Anima Playground** | Figma → código. Mesmo motivo, e sem o Figma na frente não tem entrada |
| **Rive / Unicorn Studio** | runtime para movimento decorativo e WebGL. O movimento daqui é movimento de interface: CSS + Motion cobre, com custo perto de zero. Carregar um runtime para isso é pagar caro por nada |
| **ExodeUI** | catálogo de componentes. São 15 componentes e estão todos especificados no §6 |

**Você não precisa conectar conta nenhuma.** Nada aqui depende de serviço externo, e qualquer uma
dessas ferramentas significaria trocar CSS puro por Tailwind ou por um runtime proprietário — custo
alto, ganho nenhum, porque a parte que elas fazem (gerar o visual) já está pronta nas pranchas.

As duas coisas gratuitas que **ajudam de verdade**: rodar a checagem de contraste no CI (abaixo), e
abrir cada tela no seu iPhone de verdade, instalada na tela de início. Emulador não mostra safe area
errada, teclado cobrindo campo nem `100vh` pulando.

### 12.3 A checagem de contraste

Um script que lê o arquivo de tokens e testa os pares que importam, nos dois temas. Roda no CI junto
do `tsc`:

```
texto sobre bg, surface, surface-2
text-dim sobre bg, surface
text-faint sobre surface          ← o par que mais reprova
on-accent sobre accent
accent-ink sobre accent-soft
cada categoria sobre sua soft
cada semântica sobre sua soft
focus sobre bg e sobre surface
```

Falha = build vermelho. É a única forma de os dois temas não degradarem com o tempo.

---

## 13. Checklist de aceite

Por **tela**, não por etapa. Nenhuma tela é considerada pronta sem isso:

```
Temas
[ ] funciona em claro e em escuro, as duas
[ ] zero hex literal no componente — só token
[ ] contraste verificado nos dois temas, inclusive os rótulos de 11px
[ ] elevação segue a regra do tema (sombra no claro, superfície no escuro)

Tamanhos
[ ] 360×800, 390×844, 430×932, 768×1024, 1024×768, 1440×900, 1920×1080
[ ] zoom de 200% em 1440
[ ] teste de espaçamento de texto (§11.5)

Celular
[ ] safe area em cima, embaixo e nas laterais, inclusive em paisagem
[ ] input com 16px no mínimo — sem zoom ao focar
[ ] teclado não cobre o campo em foco
[ ] pull-to-refresh não dispara ao rolar o fim da lista
[ ] toque ≥44×44, controle ≥46px de altura

Estados
[ ] carregando (esqueleto na altura do conteúdo real)
[ ] vazio (com a ação óbvia)
[ ] erro (diz o que foi e o que fazer)
[ ] offline (faixa, não modal)
[ ] sucesso com Desfazer quando a ação é destrutiva

Movimento
[ ] nada animando height, top, width ou font-size
[ ] reduced-motion: estado final idêntico ao animado
[ ] gesto interrompe a animação em curso
[ ] scroll-driven dentro de @supports

Teclado e leitor de tela
[ ] ordem de Tab correta, foco visível em tudo
[ ] aria-label em todo botão só-ícone
[ ] folha/modal: foco entra, fica preso, volta ao fechar
[ ] Esc fecha

O que não pode quebrar
[ ] npm --prefix api test — 5/5 verde
[ ] tsc sem erro no api e no web
[ ] push continua chegando no celular
[ ] recurrence.ts não foi tocado
```

---

## 14. Ordem de implementação

Isto é uma **etapa nova** no plano de [`refatoracao-2026.md`](refatoracao-2026.md), e ela entra
**antes** da Etapa 3 (as telas de celular e PC): não dá para montar tela sem a fundação pronta.

### Etapa 2.5 — Fundação visual (Direção B)

| # | Pacote | O que |
|---|---|---|
| 1 | W | **V1** `tokens.css` com os dois temas inteiros (§2.1, §2.2). Nenhum componente novo ainda |
| 2 | W | **V2** Troca de tema: script anti-flash no `index.html`, `data-theme`/`data-theme-pref`, seletor de 3 estados, listener do `matchMedia`, as duas `<meta name="theme-color">`, View Transition de 260ms (§2.5) |
| 3 | W | **V3** Fontes autohospedadas via Fontsource, pesos exatos, subset latin+latin-ext (§4) |
| 4 | W | **V4** `WeekRing` (§3.1) + o SVG master + `@vite-pwa/assets-generator` gerando os 7 ícones e as splashes clara e escura; manifest e `<head>` atualizados (§3.3–3.5) |
| 5 | W | **V5** Os 15 componentes do §6, cada um com todos os seus estados, nos dois temas |
| 6 | W | **V6** Camada de motion: o corte global de reduced-motion, as transições CSS, o `withTransition`, o `LazyMotion` com os 3 pontos de gesto, o header com scroll-timeline (§7) |
| 7 | W | **V7** Script de contraste no CI (§12.3) |

Estimativa: **5 dias** (V1–V3 ~1, V4 ~0,5, V5 ~2, V6 ~1, V7 ~0,5).

Dependência: nada. Pode começar em paralelo com a Etapa 0 e a Etapa 1, porque não toca em rota, em
dado nem em recorrência — é fundação de casca.

Depois dela, a Etapa 3 deixa de ser "desenhar as telas" e passa a ser "montar as telas com os
componentes que já existem", o que é bem mais rápido do que o estimado originalmente.
