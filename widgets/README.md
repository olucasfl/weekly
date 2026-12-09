# Widgets na tela de início

**O limite:** um PWA não dá widget nativo de tela de início, nem no iOS nem no
Android. (Existe um membro `widgets` no web app manifest, mas ele é exclusivo do
Widgets Board do Windows 11 via Edge — não tem nada a ver com a home do celular.)
No iOS, widget é WidgetKit, que exige app nativo; no Android é `AppWidgetProvider`,
que exige APK.

O que funciona **sem app nativo e sem conta de desenvolvedor**: a API expõe um
endereço que devolve o seu dia em JSON, e um app de widget programável no celular
lê esse endereço e desenha. Visual inteiramente seu.

Nada aqui entra no build do projeto. São dois arquivos de referência para você
colar no celular, uma vez por aparelho.

## Antes

No Weekly: **Perfil → Integrações → Widget na tela de início**, ligue e copie o
endereço. Ele tem esta cara:

```
https://sua-api.onrender.com/widget?token=xxxxxxxx
```

⚠️ **O link é a senha.** Quem tiver o endereço vê o seu dia, sem entrar na conta.
Não publique em grupo nem em print. Se escapar, gere outro na mesma tela — o
anterior para de funcionar na hora.

## O que o endereço devolve

```json
{
  "generatedAt": "2026-12-09T13:00:00.000Z",
  "date": "2026-12-09",
  "percent": 60,
  "done": 3,
  "total": 5,
  "streak": 12,
  "next": { "title": "Academia", "time": "18:30", "category": "Saúde" },
  "items": [{ "title": "Ler", "time": "07:00", "done": true, "category": null }],
  "countdowns": [{ "title": "Prova", "date": "2026-12-20", "daysLeft": 11 }]
}
```

Estes nomes de campo são estáveis: é por isso que o widget pode ficar anos sem
precisar de manutenção.

## iPhone — Scriptable

1. Instale o [Scriptable](https://scriptable.app) (grátis).
2. Novo script, cole o conteúdo de [`weekly-scriptable.js`](weekly-scriptable.js).
3. Troque o valor de `URL` na primeira linha pelo seu endereço.
4. Na home: toque e segure → widget → Scriptable → escolha o script, e em
   **When Interacting** deixe *Run Script*.

Tocar no widget abre o dia certo no PWA.

**Sobre a frequência:** quem decide quando atualizar é o iOS, não o script. Na
prática são alguns minutos a algumas dezenas de minutos, e o iOS atualiza menos
quando a bateria está baixa. O widget mostra a hora da última busca justamente por
isso — para você não olhar um número velho pensando que é o de agora.

## Android — KWGT

1. Instale o [KWGT](https://play.google.com/store/apps/details?id=org.kustom.widget)
   (a versão paga, KWGT Pro, é necessária para fórmulas e para buscar na internet).
2. Siga [`weekly-kwgt.md`](weekly-kwgt.md): é um passo a passo de Kustom Flows mais
   as fórmulas de cada campo.

No Android a personalização é ainda maior que no iOS, e o intervalo de atualização
é configurável de verdade.

## Marcar feito do widget?

Não dá por aqui — isso exigiria app nativo (WidgetKit com App Intents, ou um
`AppWidgetProvider` com botão). Estes widgets são de leitura. Tocar abre o dia no
app, onde marcar é um toque.
