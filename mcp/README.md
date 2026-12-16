# Weekly MCP

Servidor MCP local que deixa o Claude no desktop criar, consultar e marcar itens no
Weekly **conversando**. Os dados vão para o mesmo banco que o app usa, então
aparecem no celular no próximo refresh.

## O que dá e o que não dá

| Dá | Não dá |
|---|---|
| Cadastrar, editar, consultar e marcar itens em conversa | Usar pelo **celular** — o app móvel do Claude não roda servidor MCP local |
| Cadastro em massa ("importa essas 30 rotinas") | Funcionar **sozinho**: não é automação, nem agente que vigia a agenda |
| Depurar o motor ("por que a quinzenal não caiu nesta semana?") | O que as tools não expõem — o resto continua só no app |
| Rodar contra a API publicada **ou** local | Dispensar o app: o dia a dia continua sendo o PWA |

## Sem instalar nada: o servidor remoto

A própria API já é um servidor MCP, em `POST <endereço da API>/mcp`. Qualquer IA que aceite
servidor MCP remoto com cabeçalho fixo se conecta com **o endereço** e **o cabeçalho
`Authorization: Bearer <token>`** — ambos aparecem em **Perfil → Integrações → Conectar uma IA
(MCP)**. Funciona no celular, e é o caminho para quem não quer rodar nada local. As tools
são as mesmas deste pacote. O que o token alcança está em [`api/CLAUDE.md`](../api/CLAUDE.md) §6.2.

## Instalar (servidor local, stdio)

```bash
cd mcp
npm install
npm run build
```

## Ligar

1. No Weekly, **Perfil → Integrações → Conectar uma IA (MCP)**, ligue e escolha o
   escopo (**só ler** ou **ler e escrever**).
2. Copie o token **na hora** — ele não é mostrado de novo.
3. No `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "weekly": {
      "command": "node",
      "args": ["CAMINHO/ABSOLUTO/weekly/mcp/dist/index.js"],
      "env": {
        "WEEKLY_API_URL": "https://sua-api.onrender.com",
        "WEEKLY_TOKEN": "o-token-que-voce-copiou"
      }
    }
  }
}
```

4. Reinicie o Claude desktop.

Sem `WEEKLY_API_URL`, o servidor fala com `http://localhost:3333` — útil para testar
contra a API rodando na sua máquina.

## As tools

| Tool | Para |
|---|---|
| `weekly_get_week` | As ocorrências de uma semana ou faixa, com feito/pulado/etapas |
| `weekly_list_agendas` | As agendas da pessoa (Pessoal + compartilhadas) e o papel dela em cada uma. **Chame antes de criar item** |
| `weekly_list_items` | Os itens cadastrados, com a regra de recorrência de cada um |
| `weekly_create_item` | Criar rotina ou evento. **`agendaIds` é obrigatório** (`"personal"` = Pessoal): sem ele nada é criado e a IA é mandada perguntar |
| `weekly_update_item` | Editar um item |
| `weekly_mark` | Marcar feito / não feito / pulado |
| `weekly_list_categories` | As categorias, com id e cor |
| `weekly_delete_item` | Apagar (soft delete, "deste dia em diante" ou só um dia, que some da Semana). Nunca apaga de vez |
| `weekly_create_category` / `weekly_update_category` | Criar categoria (nome + cor) e renomear/trocar a cor |
| `weekly_delete_category` | **Só no MCP remoto.** Apaga categoria que não está em uso; em uso, é recusado e lista o que usa |
| `weekly_list_goals` / `weekly_create_goal` / `weekly_update_goal` | Metas semanais |
| `weekly_set_goal_progress` | Define a contagem da semana (o número final) |
| `weekly_get_note` / `weekly_set_note` | Anotação do dia (a gravação substitui o texto do dia) |
| `weekly_mark_step` | Marca uma etapa do checklist |
| `weekly_add_extra_day` | Faz uma rotina cair também num dia avulso |

**Fora de propósito:** apagar meta, apagar categoria em uso, apagar de vez, conta, integrações,
senha e cronômetro. O token abre a agenda, nunca a conta — e só a agenda **de quem o gerou**.

`weekly_get_week` devolve **ocorrências** (os dias em que a regra cai);
`weekly_list_items` devolve **itens** (a regra em si). A diferença é o que resolve
"por que esta rotina não apareceu?" — compare os dois.

## Escopo e revogação

Com escopo **só ler**, a API devolve `403` em qualquer método que não seja `GET`,
com a mensagem dizendo onde mudar. Revogar é desligar a integração na tela: o token
é apagado e para de valer na hora.

## Segurança

O token é de vida longa e dá acesso aos seus dados. Ele mora no
`claude_desktop_config.json`, em texto, na sua máquina — trate o arquivo como você
trataria uma senha. Se escapar, gere outro na tela: o anterior morre.
