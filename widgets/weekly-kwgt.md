# Weekly no Android — KWGT

Passo a passo para o widget no Android. Precisa do **KWGT Pro**: buscar na internet
e usar fórmulas é recurso pago.

Diferente do iOS, aqui você controla o intervalo de atualização de verdade.

## 1. Buscar o JSON

KWGT guarda a resposta de uma URL numa variável global, e as fórmulas do widget
leem essa variável. Não há código — é configuração.

1. Abra o KWGT, escolha um widget vazio no tamanho que quiser.
2. **Globals** → `+` → **Text** → nome `weekly`.
3. Deixe o valor vazio por enquanto.
4. Volte, **Flows** (ícone de raio) → `+`:
   - **Trigger**: *Timer*, a cada **15 minutos** (menos que isso gasta bateria sem
     ganho: o dia não muda tanto).
   - **Action**: *Set Global* → `weekly` → valor:

     ```
     $wg("https://sua-api.onrender.com/widget?token=COLE_O_SEU_AQUI", "text")$
     ```

   O `wg()` é a função de web get do KWGT. Troque a URL pela que a tela
   Perfil → Integrações → Widget gerou.
5. Rode o flow uma vez à mão (botão de play) para a variável já ter conteúdo.

⚠️ **O link é a senha.** Ele fica guardado no KWGT, na sua configuração de widget.
Se escapar, gere outro no Weekly — o anterior para de funcionar na hora.

## 2. Ler os campos

Cada campo do JSON sai com `jp()` (JSON path) sobre a variável. Crie um item de
**Text** para cada linha e cole a fórmula:

| O que mostrar | Fórmula |
|---|---|
| Percentual do dia | `$jp(gv(weekly), "percent")$%` |
| Feitos de total | `$jp(gv(weekly), "done")$ de $jp(gv(weekly), "total")$` |
| Sequência (dias) | `$jp(gv(weekly), "streak")$d` |
| Hora do próximo | `$jp(gv(weekly), "next.time")$` |
| Título do próximo | `$jp(gv(weekly), "next.title")$` |
| Primeira contagem regressiva | `$jp(gv(weekly), "countdowns[0].title")$ · $jp(gv(weekly), "countdowns[0].daysLeft")$d` |
| Última atualização | `$df("HH:mm", jp(gv(weekly), "generatedAt"))$` |

### Quando não há próximo item

`next` vem `null` quando tudo do dia já foi feito, e aí a fórmula de cima mostra
vazio. Para mostrar uma frase no lugar:

```
$if(jp(gv(weekly), "next.title") = "", if(jp(gv(weekly), "total") > 0, "tudo feito", "nada hoje"), jp(gv(weekly), "next.title"))$
```

### Barra de progresso

Num item **Shape** → *Rectangle*, ponha a largura como fórmula:

```
$jp(gv(weekly), "percent") * 1.2$
```

(o `1.2` é a escala: 100% vira 120 unidades — ajuste ao tamanho do seu widget).

### Lista de itens do dia

Para as três primeiras linhas, três itens de Text:

```
$jp(gv(weekly), "items[0].time")$  $jp(gv(weekly), "items[0].title")$
$jp(gv(weekly), "items[1].time")$  $jp(gv(weekly), "items[1].title")$
$jp(gv(weekly), "items[2].time")$  $jp(gv(weekly), "items[2].title")$
```

Para riscar o que está feito, na cor do texto:

```
$if(jp(gv(weekly), "items[0].done") = "true", "#806C6C76", "#FF1A1A1F")$
```

## 3. Tocar para abrir o dia

No item raiz (ou num Shape que cubra o widget): **Touch** → *Launch URL*:

```
https://seu-weekly.vercel.app/dia/$jp(gv(weekly), "date")$
```

`/dia/<data>` é rota do PWA — abre direto no dia certo, já instalado na home.

## 4. Cores do Weekly

| Nome | Hex |
|---|---|
| Violeta (destaque) | `#6D4AFF` |
| Tinta (texto) | `#1A1A1F` claro · `#F2F2F7` escuro |
| Tinta fraca | `#5C5C66` claro · `#A8A8B3` escuro |
| Superfície | `#FFFFFF` claro · `#16161B` escuro |

No KWGT, hex leva alfa na frente: `#FF6D4AFF` é o violeta opaco.

## Se ficar vazio

- Rode o flow à mão e veja se a global `weekly` tem conteúdo. Vazia: a URL está
  errada, ou o token foi revogado (a API responde `404`, não `401` — de fora não dá
  para distinguir "token errado" de "não existe nada aqui", e isso é de propósito).
- Com conteúdo mas sem campos na tela: confira a grafia em `jp()`. É
  `next.title`, com ponto, não `next_title`.
