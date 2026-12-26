# Plano do modo online

Tudo o que é preciso para construir a **Partida online**, sem depender da conversa em que foi decidida (2026-12-26). O estado atual está em [Andamento](#andamento).

- Termos: [`GLOSSARY.md`](../GLOSSARY.md). Use esses nomes no código e na tela.
- Por que a dúvida define a vez: [ADR 0001](adr/0001-turn-from-challenge.md).
- Por que Vercel, Redis e SSE: [ADR 0002](adr/0002-online-rooms-on-vercel-with-redis.md).

O que não tem marca foi **decidido pelo usuário** ou está no design que ele pediu. O que tem **(proposta)** é sugestão técnica ou caso que ele ainda não avaliou: pode mudar, e o que afeta quem joga deve ser mostrado a ele na etapa em que aparece.

## Como trabalhar

- Só comece quando o usuário mandar. Faça **uma etapa por vez**, e ele confere cada uma antes da próxima.
- Não faça commit nem envie nada ao GitHub sem ele pedir. Não existe versão de teste: o que ele publicar já é a oficial, e a Vercel pode criar uma prévia sozinha para uma branch enviada.
- Nunca leia arquivos `.env*`, com exceção de `.env.example`. Os valores ficam só com o usuário.
- Leia o guia em `node_modules/next/dist/docs/` antes de escrever código do Next.js e consulte o Context7 para bibliotecas (node-redis).
- Código, arquivos e commits em inglês; textos da tela em português.
- **A partida offline continua como é hoje**, com as mesmas regras, o mesmo save e o mesmo funcionamento sem internet. Só mudam duas coisas: a tela inicial antes dela e o botão "Voltar ao início" na folha "?".

## O design

Artifact "Perudo: telas", página **Online**: <https://claude.ai/artifact/6MwJZ5Hqx9Rny1rhCsdEEU#page-online> (id `2b6a08ac-fd2f-44c9-9902-4a6f7097b701`, privado do usuário).

- Leia com as ferramentas do servidor `claude-artifacts`: `list_files`, depois `read_file`.
- `project/Online.dc.html` tem **todas** as telas, com medidas, cores dos três estilos, textos e uma simulação jogável. A propriedade `tela` escolhe a tela.
- `project/canvas.json` tem as notas `n14` (regras) e `n15` (casos especiais).
- O design é a referência do visual e dos textos. **Se ele e este plano discordarem numa regra, pergunte.** O usuário comenta direto no design, então releia antes de cada etapa de telas.

| Grupo | Valores de `tela` |
| --- | --- |
| Entrar | `inicio`, `semInternet`, `entrar`, `codigoErrado`, `jaComecou`, `criar`, `salaDono`, `salaJogador`, `estilo` |
| Rodada | `chacoalhar`, `maoDono`, `maoEspera`, `mao`, `tampado` |
| Dúvida | `duvidaDono`, `duvidaJogador`, `revelarMinha`, `revelarOutros`, `resultadoDono`, `resultadoPerdeu` |
| Especiais | `palifico`, `jogadores`, `corrigir`, `ausente`, `novoDono`, `fora`, `vencedorDono`, `vencedorJogador`, `regras` |

Ajustes pedidos depois do primeiro desenho, já no design: "Tampar" é o botão **largo e na cor de destaque**; "Duvidar" é o **estreito (128 px) e discreto**, porque não deve ser fácil de apertar.

## Regras

As pessoas estão na mesma mesa ou em chamada de voz. As apostas são **faladas**; o app não controla de quem é a vez.

### Entrar

- O início oferece "Jogar online" e "Jogar offline". Sem internet, o online fica desativado, com o aviso "Sem internet. O jogo offline funciona normalmente."
- Com partida offline salva, o app abre direto nela, como hoje.
- Criar: nome da sala (até 24 letras) e nome do jogador (até 12). Entrar: código e nome.
- O código tem 4 letras ou números, sem os que confundem: `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (proposta: sem I, L, O, 0 e 1).
- "Compartilhar" envia um link que abre com o código preenchido, e a pessoa só digita o nome. Onde não houver menu de compartilhar, copia o link e mostra "Link copiado".
- Nomes não se repetem na sala. O nome fica lembrado no celular. Não há login.
- Não há limite de tentativas de código.
- Ninguém entra com a partida em andamento: "A partida já começou. Espere a próxima."

### Sala de espera

- Quem cria é o **dono da sala** e joga normalmente.
- O dono arruma a **ordem da mesa** arrastando, pode remover pessoas e começa a partida.
- Mínimo de 2 jogadores, sem máximo.
- Cada pessoa escolhe o estilo só do próprio celular.

### Rodada

1. Todos começam com 5 dados. Cada um chacoalha no próprio celular, quando quiser.
2. **Só o dono** vê o nome de quem falta. Os outros leem apenas "Espere todos chacoalharem.", sem nomes nem quantidade.
3. Todos veem "Duvidar", que só libera quando todos chacoalharam. É preciso segurar 1,2 s; um toque curto mostra "Segure para duvidar".
4. Quem duvida é considerado o jogador da vez. A aposta duvidada é a do **jogador anterior** na ordem da mesa, pulando quem está sem dados ou fora da rodada.
5. O dono anota a aposta (só quantidade e número) ou cancela a dúvida, se foi engano. A quantidade vai de 1 até 5 × jogadores, para não revelar o total em jogo.
6. A revelação é um de cada vez, na ordem da mesa, **começando por quem duvidou**; quem apostou fica por último. Um toque mostra todos os dados da pessoa. Todos acompanham ao vivo.
7. O sistema conta. Aposta alcançada (total ≥ quantidade): perde quem duvidou. Não alcançada: perde quem apostou.
8. O dado sai sozinho, e todos veem quem perdeu. Cada um toca em "Chacoalhar N dados" para a rodada seguinte.
9. O dono pode **corrigir a aposta** até alguém chacoalhar de novo; o resultado é refeito.

"Tampar" e "Ver dados" continuam existindo, só no próprio celular. **Não existem** no online: cravar, "Terminar rodada", "Corrigir dados" e um toque de "já apostei".

### Coringa e palifico

- O 1 conta como qualquer número. Numa aposta no próprio 1, só os 1 contam.
- Palifico é a rodada logo depois de alguém cair para 1 dado: nela o 1 não é coringa. Todos leem "Palifico: nesta rodada o 1 não é coringa.", **sem dizer quem é**.
- Ficar com 1 dado nas rodadas seguintes não repete o palifico.

### O que é segredo

O servidor sorteia, conta e decide. O celular recebe só o que a pessoa pode saber, porque qualquer um pode olhar a rede do navegador.

| Informação | Quem recebe |
| --- | --- |
| Dados de alguém | Só a própria pessoa, até ela revelar |
| **Quantidade** de dados dos outros | Ninguém, até a revelação (faz parte da estratégia) |
| Quem falta chacoalhar, quem está sem conexão | Só o dono |
| Todos já chacoalharam (sim ou não) | Todos |

### Sem conexão

- Até **1 minuto** sem sinal, nada acontece.
- Depois disso a pessoa fica **fora da rodada**: guarda os dados, mas eles não contam, e a ordem pula o lugar dela. Ela volta na rodada seguinte.
- O dono pode remover a pessoa. Remover não espera o minuto.
- Se ela sumir na vez de revelar, a mesa espera até 1 minuto ou o dono a remove.

### Dono

- Se o dono sai, o próximo da ordem assume na hora. Se fica 1 minuto sem conexão, também, e ele volta como jogador comum.
- O dono sem dados continua sendo o dono.

### Fim

- Quem fica sem dados assiste às revelações.
- Sobra um com dados: tela do vencedor. "Nova partida" (só o dono) volta à sala de espera com as mesmas pessoas e a mesma ordem, e gente nova pode entrar.
- A sala é apagada após **2 horas sem nenhum toque de ninguém**, mesmo que alguém a tenha deixado aberta. O sinal automático de "estou aqui" não conta como toque.
- Não há histórico nem ranking.

### Casos que faltava decidir (propostas)

- **Menos de 2 pessoas na rodada** por falta de conexão: a rodada espera ("Esperando os outros voltarem."). Ninguém vence por queda; se o dono remover os ausentes e sobrar um, ele vence.
- **Queda depois da dúvida**: quem duvidou e quem apostou não mudam e ainda podem perder o dado. Quem não revelou é pulado e não conta; quem já revelou conta.
- **Todos caíram juntos** (o Wi-Fi da casa, por exemplo): quem volta primeiro não tira os outros; o minuto deles recomeça.
- **Assumir como dono**: o próximo da ordem que esteja conectado, com ou sem dados.
- **Resultado visto por quem demora**: quem ainda não chacoalhou continua vendo o resultado anterior, mesmo que outros já estejam na rodada nova.
- **Correção na última rodada**: vale até "Nova partida". Se a correção desfizer o fim, todos voltam ao resultado.
- **Entrar em outra sala** com o mesmo celular: a pessoa sai da anterior.

Textos sem tela no design (propostas), no lugar onde aparece o erro do código ou como aviso no início:

- Nome repetido: "Já tem alguém com esse nome nesta sala."
- Removido: "Você saiu da sala."
- Sala apagada ou de formato antigo: "A sala foi encerrada."
- Sem sinal durante a partida: "Sem conexão. Tentando de novo…"
- Dono caiu: "Ana ficou sem conexão. Agora você é o dono da sala."

### Voltar ao início a partir do offline

Com partida offline salva, o app abre direto nela. Para chegar ao online, a folha "?" do offline ganha o botão **"Voltar ao início"**:

- É de **segurar**, igual a "Recomeçar partida" (`HoldButton`, 2 s), com a dica "Segure para voltar" (proposta).
- **Apaga a partida offline** e abre o início. O estilo escolhido continua lembrado, então não use `clearSavedGame`, que apaga os dois.
- "Trocar estilo" e "Recomeçar partida" continuam como estão. O botão novo fica numa linha própria, abaixo deles (proposta: ainda não está no design).

## Arquitetura

```text
celular ── POST /api/rooms/…  (toques) ──▶ Next.js na Vercel ──▶ Redis (sala)
   ▲                                             │                  │
   └──── SSE: a situação que ESTA pessoa vê ◀────┴── aviso (pub/sub) ┘
```

- Tudo no mesmo projeto Next.js, nos planos grátis da Vercel e do Upstash. O jogo é casual, com poucas conexões.
- **Redis**: Docker no desenvolvimento e nos testes, Upstash no site oficial. O mesmo código usa os dois, com o cliente `redis` (node-redis) por `REDIS_URL`. Não use o cliente REST do Upstash: ele não fala com o Redis do Docker nem serve para `SUBSCRIBE`.
- **SSE** do servidor para o celular, com o `EventSource` do navegador. **POST** do celular para o servidor. Sem WebSocket e sem servidor personalizado.
- Nada de memória do servidor como fonte da verdade: na Vercel, dois jogadores da mesma sala podem cair em instâncias diferentes.

Os detalhes abaixo são **propostas**, salvo o que repete uma regra.

### Arquivos

| Caminho | O que faz |
| --- | --- |
| `lib/online/room.ts` | Estado da sala e redutor puro com todas as regras. Sem relógio, sorteio nem rede: recebe tudo na ação |
| `lib/online/view.ts` | O que cada jogador pode ver. Único lugar que monta o que sai do servidor |
| `lib/online/protocol.ts` | Tipos das mensagens e códigos de erro, usados pelos dois lados |
| `lib/online/roomText.ts` | Títulos e avisos da tela, como `lib/gameText.ts` |
| `lib/online/server/` | Redis: ler, gravar, avisar, presença e a chave do jogador |
| `app/api/rooms/…/route.ts` | As rotas |
| `hooks/useRoom.ts` | Conexão, reconexão, sinal de presença e envio dos toques |
| `app/(online)/online/`, `app/(online)/sala/` | Entrar ou criar; e a sala inteira, da espera ao vencedor |
| `components/online/` | As telas |
| `compose.yaml`, `.env.example`, `vercel.json` | Redis local, nomes das variáveis e configuração da Vercel |

Em `lib/`, os imports são relativos e terminam em `.ts`, porque o Node roda os testes direto.

### Estado da sala

```ts
interface Room {
  format: 1;            // muda quando o formato salvo muda; formato desconhecido = sala encerrada
  version: number;      // +1 a cada mudança
  code: string;
  name: string;
  hostId: string;
  phase: "lobby" | "round" | "bid" | "reveal" | "result";
  players: Player[];    // na ordem da mesa
  round: number;
  palifico: boolean;
  participants: string[]; // quem está nesta rodada
  challenge: Challenge | null; // fica até a próxima dúvida, para quem ainda vê o resultado
}
interface Player {
  id: string; name: string; keyHash: string;
  diceCount: number; roll: DiceRoll | null; shookRound: number; away: boolean;
}
interface Challenge {
  round: number; palifico: boolean;
  by: string; against: string;        // quem duvidou, quem apostou
  bid: { count: number; face: number } | null;
  hands: { playerId: string; faces: number[]; revealed: boolean }[]; // ordem da revelação, congelada na dúvida
}
```

- O resultado é **calculado** da aposta e das mãos, nunca salvo. Assim corrigir a aposta é só trocar `bid`.
- O primeiro `shake` depois do resultado tira o dado de quem perdeu, soma 1 na rodada, define o palifico e refaz `participants` (com dados e com conexão).
- Reaproveite `DiceRoll`, `MAX_DICE`, `randomRoll` e `isPalifico` de `lib/game.ts`. No servidor, passe a `randomRoll` um sorteio de `node:crypto`.

### Rotas

| Rota | Uso |
| --- | --- |
| `POST /api/rooms` | Criar: `{ roomName, playerName }` |
| `POST /api/rooms/[code]/join` | Entrar: `{ playerName }` |
| `GET /api/rooms/[code]/events` | SSE |
| `POST /api/rooms/[code]/actions` | Um toque |
| `POST /api/rooms/[code]/ping` | "Estou aqui" |
| `GET /api/keep-alive` | Tarefa diária que impede o Upstash de apagar o banco |

Ações: `reorder`, `remove`, `start`, `shake`, `challenge`, `cancelChallenge`, `setBid` (serve para anotar e corrigir), `reveal`, `newGame`, `leave`.

- Toda ação de rodada leva o número da rodada. Um toque atrasado ou repetido não pode valer para outra.
- O servidor confere quem pode: só o dono em `reorder`, `remove`, `start`, `cancelChallenge`, `setBid` e `newGame`; só a pessoa da vez em `reveal`.
- A resposta do POST já traz a situação nova, sem esperar o SSE. O celular **ignora situação com versão igual ou menor** à que tem, para não repetir animação.

### Quem é quem

- Ao criar ou entrar, o servidor sorteia uma chave secreta e a grava num cookie `HttpOnly`, `SameSite=Lax`, com `Secure` quando for https. O Redis guarda só o hash.
- Cookie porque o `EventSource` não envia cabeçalhos, e **a chave nunca pode ir no endereço**.
- O `localStorage` guarda o nome da pessoa e o código da sala em que ela está, para o app reabrir nela.
- Quem limpa o navegador ou troca de celular perde o lugar e só entra na próxima partida.

### Gravar sem perder toques simultâneos

1. Ler a sala e calcular a nova com o redutor em TypeScript.
2. Gravar com um script Lua que só aceita se a versão ainda for a lida; ele também renova o prazo de 2 h e publica o aviso.
3. Se outra pessoa gravou antes, reler e tentar de novo, poucas vezes.

Duas dúvidas ao mesmo tempo: vale a primeira, e a outra pessoa recebe a tela já com a dúvida. Ao criar, só grave se o código estiver livre; senão, sorteie outro.

Chaves com prefixo: `perudo:room:{code}` e `perudo:seen:{code}`. O prefixo vem de variável, para os testes não se misturarem com o desenvolvimento.

### Conexão ao vivo

- Ao abrir: **primeiro assine o aviso, depois leia a sala**, e mande a situação completa. Na ordem inversa, uma mudança no meio se perde.
- A cada aviso, releia a sala e mande a situação que aquela pessoa vê. Uma assinatura por sala em cada instância, dividida entre as conexões. A assinatura usa uma conexão Redis só dela (`client.duplicate()`).
- O servidor manda um evento `alive` a cada 15 s. Se o celular passar 40 s sem receber nada, abre outra conexão.
- A Vercel grátis encerra tudo em 5 minutos (`export const maxDuration = 300`). Perto de 4min30 o celular abre a conexão nova e só fecha a antiga quando a nova trouxer a primeira situação.
- O tempo da troca vem do servidor, no primeiro evento, para os testes usarem poucos segundos.
- Ao voltar do segundo plano (`visibilitychange`), mande o "estou aqui" e abra uma conexão nova na hora.
- Limpe a assinatura quando a conexão cair (`request.signal` e `cancel` do stream). **Na Vercel, isso só funciona com `supportsCancellation: true`** no `vercel.json`; sem ele, a função segue gastando o plano até os 5 minutos.

### Presença

- O celular manda o "estou aqui" a cada 15 s. O servidor grava a hora em `perudo:seen:{code}`, **sem renovar o prazo da sala** e só se ela ainda existir.
- Não há processo sempre ligado, então quem percebe a ausência é o sinal dos outros: ao receber um, veja quem passou de 1 minuto, marque como `away` pelo redutor e tire do hash. Assim o sinal comum não precisa ler a sala.
- Um sinal de quem não está no hash é uma volta. Se quem mandou o sinal também estava há mais de 1 minuto fora, recomece o minuto dos outros em vez de marcá-los.

### Telas

- A mesa 3D é a mesma: `GameTable` recebe um `GameState` e avisa `rollFinished`. Um redutor pequeno na tela converte a situação da sala em `GameState` e guarda o que é só do celular: animação, tampado e folhas abertas.
- "Chacoalhar" só anima depois da resposta, porque a animação leva os dados até as faces já sorteadas.
- Reabrir com os dados já sorteados mostra a mesa parada e **tampada**, como no offline.
- Reaproveite `HoldButton` (1200 ms), `Sheet`, `AppShell`, `gameVariables`, `useWakeLock` e `lib/pips.ts`. As regras do online têm textos próprios: na `RulesSheet` do offline só entra o botão "Voltar ao início".
- `/` passa a ser o início. "Jogar offline" leva a `/estilo`, que já serve para começar (`playing` falso) e para trocar; com partida em andamento (quem chegou ao início pelo "voltar" do navegador), leva a `/jogar`.
- `/` continua no grupo `(local)`, porque depende do `RESUME_SCRIPT`.
- Reabrir o app no meio de uma partida online leva a `/sala`, antes da partida offline salva. Se a sala não existir mais, volta ao fluxo normal com o aviso.
- O estilo escolhido é o mesmo nos dois modos e hoje fica no save do offline (`lib/savedGame.ts`). Trocar o estilo no online não pode apagar nem sobrescrever a partida offline. `loadSavedGame` lê uma vez só e o Next.js mantém páginas escondidas: teste a ida e a volta entre os modos.
- O link compartilhado é `/online?codigo=K7P4`. Ler o endereço exige `Suspense` (`useSearchParams`) ou um efeito.

### Service worker (`public/sw.js`)

- **`/api/` precisa ficar fora dele.** Hoje ele guarda toda resposta GET do próprio site e tentaria guardar a conexão SSE, que não termina.
- Inclua `/online` e `/sala` em `PAGES` e troque o nome de `CACHE`. Sem rede, elas abrem com o aviso de sem conexão, e não com o erro do navegador.
- A tela que puder aparecer primeiro com algo salvo precisa chamar `finishResuming`.

### Configuração

- `vercel.json`: `regions: ["gru1"]` (o padrão é Washington), `supportsCancellation` na rota do SSE e o cron diário de `/api/keep-alive`. O plano grátis só aceita cron uma vez por dia.
- `/api/keep-alive` faz uma escrita simples: o Upstash apaga o banco grátis após cerca de 30 dias sem uso, e `PING` nem conta como comando.
- `.gitignore` ignora `.env*`: acrescente `!.env.example`.
- Fora de produção, `REDIS_URL` vale `redis://localhost:6379` quando não definida, então o desenvolvimento não precisa de `.env`.
- Variáveis em `.env.example`, só nomes e explicação: `REDIS_URL`, prefixo das chaves e os três tempos (troca da conexão, ausência e prazo da sala), que os testes encurtam.

### Limites grátis

Estimativas para 5 pessoas, **não medidas**:

| Serviço | Limite por mês | Uso estimado | Se estourar |
| --- | --- | --- | --- |
| Upstash | 500 mil comandos, 1 banco | 5 mil por hora, cerca de 100 h | O online para; o offline segue |
| Vercel | 360 GB-hora de memória | 36 a 180 h de jogo | O site pode ser pausado |

No Upstash, um script Lua custa 1 comando mais 1 por chamada interna. Não use `KEYS`, consultas repetidas nem laços de espera.

## Etapas

Cada uma termina com `npm run lint`, `npm test` e `npm run test:e2e` passando, o offline intacto e a conferência do usuário.

### 1. Prova da conexão

A única etapa que pode derrubar a arquitetura, por isso vem primeiro. As telas são provisórias; o código do servidor fica.

- [ ] `compose.yaml` com Redis 8 alpine, sem guardar dados em disco, e um comando no `package.json` para subir.
- [ ] Acesso ao Redis, gravação por versão, aviso, SSE, presença e cookie, com uma ação de teste (um contador).
- [ ] `useRoom`: troca de conexão, reconexão e volta do segundo plano.
- [ ] `/api/` fora do service worker.
- [ ] Testes com **dois servidores Next.js no mesmo Redis**, simulando as instâncias da Vercel. `e2e/helpers.ts` já tem um proxy; faça-o alternar entre os dois.

**Pronto quando:** dois navegadores em servidores diferentes se atualizam; com a conexão trocada a cada poucos segundos, nenhum toque se perde nem se repete; dois toques ao mesmo tempo não se apagam; quem some é marcado como ausente e volta; e o usuário abriu em dois celulares pelo Wi-Fi, bloqueou a tela, trocou de app e voltou.

Nos celulares, use `npm run build && npm start` e o endereço do computador na rede. Em `npm run dev`, o Next.js bloqueia outros endereços, salvo os de `allowedDevOrigins`. Sem https não há service worker nem tela sempre acesa.

### 2. Regras do online

- [ ] `room.ts` e `view.ts`, sem telas nem rede.
- [ ] Testes: contagem com e sem coringa, aposta no 1, aposta exata, palifico, ordem da revelação, jogador anterior pulando ausentes e eliminados, 2 jogadores, correção (inclusive a que muda quem perde e a que desfaz o fim), cancelar dúvida, quedas em cada fase, troca de dono, remoção, vencedor e nova partida.
- [ ] Testes de segredo: a situação de um jogador comum, em cada fase, não contém dados, quantidade de dados nem nomes de quem falta.
- [ ] Teste que joga muitas partidas sorteadas até o fim, sem estado impossível.

**Pronto quando:** as regras deste plano têm teste. Mostre ao usuário os casos marcados como propostas.

### 3. Sala

- [ ] Início, entrar, criar, erros, sala de espera do dono e do jogador, compartilhar e trocar estilo.
- [ ] "Voltar ao início" na folha "?" do offline, com teste: apaga a partida, mantém o estilo, e reabrir o app mostra o início.
- [ ] Ordem da mesa com o dedo, o mouse e as setas do teclado.
- [ ] Reabrir o app volta à sala.
- [ ] Os testes e2e atuais entram pela tela de estilo em `/`: atualize `play` em `e2e/helpers.ts` para passar pelo início.

**Pronto quando:** duas ou mais pessoas entram pelo código e pelo link, veem a ordem mudar ao vivo e recebem o começo da partida.

### 4. Rodada completa

- [ ] Chacoalhar, mão, tampar, duvidar, anotar, cancelar, revelar, resultado, corrigir, palifico e vencedor.
- [ ] Teste e2e que joga uma partida inteira com três navegadores e confere que todos veem o mesmo resultado.
- [ ] Teste e2e que lê o que chega pela rede e confere que não há segredo dos outros.

**Pronto quando:** o usuário joga uma partida até o fim em celulares de verdade.

### 5. Casos especiais

- [ ] Fora da rodada e volta, novo dono (saída e queda), remover jogador, sem dados assistindo, sair da sala, sala encerrada e menos de 2 na rodada.
- [ ] e2e para cada um, com os tempos encurtados.

**Pronto quando:** derrubar qualquer pessoa, em qualquer fase, não trava a partida.

### 6. Acabamento e publicação

- [ ] Três estilos, computador (1440 × 900), tela pequena, teclado e leitor de tela.
- [ ] `README.md` (o que é, decisões e onde está cada coisa), `CLAUDE.md` (arquitetura e comandos) e os prints, com os scripts que já existem.
- [ ] `lib/appInfo.ts`, se a descrição do app não servir mais.
- [ ] Passo a passo da publicação para o usuário.

**Publicação, feita pelo usuário:**

1. Na Vercel, instalar a integração do Upstash Redis, no plano grátis e em **São Paulo**. **Não cadastrar cartão no Upstash:** isso passa o banco para o plano pago.
2. Conferir se a integração criou `REDIS_URL` (endereço que começa com `rediss://`). Se o nome for outro, criar essa variável com o valor dela.
3. Publicar.
4. Jogar uma partida de teste antes de chamar os amigos. É a primeira vez que se vê de verdade: a demora de cada toque, o corte de 5 minutos, o app instalado e o consumo nos painéis.
5. Se algo der errado, voltar para a versão anterior (Instant Rollback, disponível no plano grátis).

Publicar uma versão nova não apaga as salas, salvo quando `format` muda.

## Andamento

- [x] Regras, design e arquitetura decididos.
- [ ] Etapa 1
- [ ] Etapa 2
- [ ] Etapa 3
- [ ] Etapa 4
- [ ] Etapa 5
- [ ] Etapa 6

Ao terminar cada etapa, marque aqui e anote o que mudou em relação ao plano. No fim da etapa 6, passe o que ainda for útil para `README.md` e `CLAUDE.md` e apague este arquivo.
