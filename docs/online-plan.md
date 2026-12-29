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
- No online, o 1 perde a cor só na rodada de palifico e fica preto como os outros números. No offline ele é sempre colorido (decidido em 28/12/2026).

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
- **Depois da dúvida ninguém sai da rodada por queda**: os dados da pessoa continuam valendo. Na vez dela, quando passa de 1 minuto sem sinal, **o dono pode revelar os dados dela**, em qualquer rodada, ou removê-la. Se ela voltar antes, revela ela mesma.
- Se quem caiu é o dono, o novo dono é que revela por ele.

### Dono

- Se o dono sai, o próximo da ordem assume na hora. Se fica 1 minuto sem conexão, também, e ele volta como jogador comum.
- O dono sem dados continua sendo o dono.

### Fim

- Quem fica sem dados assiste às revelações.
- Sobra um com dados: tela do vencedor. "Nova partida" (só o dono) volta à sala de espera com as mesmas pessoas e a mesma ordem, e gente nova pode entrar.
- A sala é apagada após **2 horas sem nenhum toque de ninguém**, mesmo que alguém a tenha deixado aberta. O sinal automático de "estou aqui" não conta como toque.
- Não há histórico nem ranking.

### Casos que faltava decidir

Ele aprovou todos em 2026-12-27, menos a queda depois da dúvida, que decidiu de outro jeito (acima).

- **Menos de 2 pessoas na rodada** por falta de conexão: a rodada espera ("Esperando os outros voltarem."). Ninguém vence por queda; se o dono remover os ausentes e sobrar um, ele vence.
- **Todos caíram juntos** (o Wi-Fi da casa, por exemplo): quem volta primeiro não tira os outros; o minuto deles recomeça.
- **Assumir como dono**: o próximo da ordem que esteja conectado, com ou sem dados.
- **Resultado visto por quem demora**: quem ainda não chacoalhou continua vendo o resultado anterior, mesmo que outros já estejam na rodada nova.
- **Correção na última rodada**: vale até "Nova partida". Se a correção desfizer o fim, todos voltam ao resultado.
- **Entrar em outra sala** com o mesmo celular: a pessoa sai da anterior.

Apareceram ao escrever as regras (etapa 2):

- **Volta com a rodada esperando**: enquanto há menos de 2 na rodada, quem está conectado e tem dados entra nela na hora, com os dados que já tinha chacoalhado, em vez de esperar a próxima.
- **Sair ou ser removido depois da dúvida**: se a pessoa ainda não revelou, é pulada e os dados dela não contam. A rodada termina igual, mesmo que ela seja quem duvidou ou quem apostou. Se for ela quem perde, não há dado para tirar.
- **Sair por conta própria** e sobrar um com dados: ele vence, como na remoção.
- **Já estava fora quando a dúvida começou**: a pessoa não aparece na lista da revelação, e quem prestar atenção percebe a falta.
- **O vencedor sai** antes da "Nova partida": os outros continuam vendo que ele venceu.
- **Vencer sem revelar** (os outros saíram): os outros veem quem venceu, mas não os dados dele. Uma correção ainda pode fazer a partida continuar.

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
  format: 2;            // muda quando o formato salvo muda; formato desconhecido = sala encerrada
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
| `POST /api/key` | A chave do jogador, antes de pedir lugar |
| `POST /api/rooms` | Criar: `{ roomName, playerName }` |
| `POST /api/rooms/[code]/join` | Entrar: `{ playerName }` |
| `GET /api/rooms/[code]/events` | SSE |
| `POST /api/rooms/[code]/actions` | Um toque |
| `POST /api/rooms/[code]/ping` | "Estou aqui" |
| `GET /api/keep-alive` | Tarefa diária que impede o Upstash de apagar o banco |

Ações: `reorder`, `remove`, `start`, `shake`, `challenge`, `cancelChallenge`, `setBid` (serve para anotar e corrigir), `reveal`, `newGame`, `leave`.

- Toda ação de rodada leva o número da rodada. Um toque atrasado ou repetido não pode valer para outra.
- O servidor confere quem pode: só o dono em `reorder`, `remove`, `start`, `cancelChallenge`, `setBid` e `newGame`; em `reveal`, a pessoa da vez, ou o dono no lugar de quem está sem conexão.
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

Chaves com prefixo: `perudo:room:{code}` e `perudo:seen:{code}`. Os testes usam outro prefixo, para não se misturarem com o desenvolvimento.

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
- Um sinal de quem não está no hash é uma volta. Se um sinal, toque ou entrada chega depois de 45 s sem ninguém ser ouvido, a sala caiu inteira: recomece o minuto dos outros em vez de marcá-los.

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
- Variáveis em `.env.example`, só nomes e explicação: `REDIS_URL` e `CRON_SECRET`. O prefixo das chaves e os três tempos (troca da conexão, ausência e prazo da sala) são fixos em `lib/online/server/config.ts`; os testes os mudam ao iniciar o servidor, sem variável (decidido por ele em 2026-12-29).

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

- [x] `compose.yaml` com Redis 8 alpine, sem guardar dados em disco, e um comando no `package.json` para subir.
- [x] Acesso ao Redis, gravação por versão, aviso, SSE, presença e cookie, com uma ação de teste (um contador).
- [x] `useRoom`: troca de conexão, reconexão e volta do segundo plano.
- [x] `/api/` fora do service worker.
- [x] Testes com **dois servidores Next.js no mesmo Redis**, simulando as instâncias da Vercel. `e2e/helpers.ts` já tem um proxy; faça-o alternar entre os dois.

**Pronto quando:** dois navegadores em servidores diferentes se atualizam; com a conexão trocada a cada poucos segundos, nenhum toque se perde nem se repete; dois toques ao mesmo tempo não se apagam; quem some é marcado como ausente e volta; e o usuário abriu em dois celulares pelo Wi-Fi, bloqueou a tela, trocou de app e voltou.

Nos celulares, use `npm run build && npm start` e o endereço do computador na rede. Em `npm run dev`, o Next.js bloqueia outros endereços, salvo os de `allowedDevOrigins`. Sem https não há service worker nem tela sempre acesa.

### 2. Regras do online

- [x] `room.ts` e `view.ts`, sem telas nem rede.
- [x] Testes: contagem com e sem coringa, aposta no 1, aposta exata, palifico, ordem da revelação, jogador anterior pulando ausentes e eliminados, 2 jogadores, correção (inclusive a que muda quem perde e a que desfaz o fim), cancelar dúvida, quedas em cada fase, troca de dono, remoção, vencedor e nova partida.
- [x] Testes de segredo: a situação de um jogador comum, em cada fase, não contém dados, quantidade de dados nem nomes de quem falta.
- [x] Teste que joga muitas partidas sorteadas até o fim, sem estado impossível.

**Pronto quando:** as regras deste plano têm teste. Mostre ao usuário os casos marcados como propostas.

### 3. Sala

- [x] Início, entrar, criar, erros, sala de espera do dono e do jogador, compartilhar e trocar estilo.
- [x] "Voltar ao início" na folha "?" do offline, com teste: apaga a partida, mantém o estilo, e reabrir o app mostra o início.
- [x] Ordem da mesa com o dedo, o mouse e as setas do teclado.
- [x] Reabrir o app volta à sala.
- [x] Os testes e2e atuais entram pela tela de estilo em `/`: atualize `play` em `e2e/helpers.ts` para passar pelo início.

**Pronto quando:** duas ou mais pessoas entram pelo código e pelo link, veem a ordem mudar ao vivo e recebem o começo da partida.

### 4. Rodada completa

- [x] Chacoalhar, mão, tampar, duvidar, anotar, cancelar, revelar, resultado, corrigir, palifico e vencedor.
- [x] Teste e2e que joga uma partida inteira com três navegadores e confere que todos veem o mesmo resultado.
- [x] Teste e2e que lê o que chega pela rede e confere que não há segredo dos outros.

**Pronto quando:** o usuário joga uma partida até o fim em celulares de verdade.

### 5. Casos especiais

- [x] Fora da rodada e volta, novo dono (saída e queda), remover jogador, sem dados assistindo, sair da sala, sala encerrada e menos de 2 na rodada.
- [x] e2e para cada um, com os tempos encurtados.

**Pronto quando:** derrubar qualquer pessoa, em qualquer fase, não trava a partida.

### 6. Acabamento e publicação

- [x] Três estilos, computador (1440 × 900), tela pequena, teclado e leitor de tela.
- [x] `README.md` (o que é, decisões e onde está cada coisa), `CLAUDE.md` (arquitetura e comandos) e os prints, com os scripts que já existem.
- [x] `lib/appInfo.ts`, se a descrição do app não servir mais.
- [x] Passo a passo da publicação para o usuário: [`publishing.md`](publishing.md).

**Publicação, feita pelo usuário:** o passo a passo completo, com o que conferir no primeiro dia, está em [`publishing.md`](publishing.md).

Publicar uma versão nova não apaga as salas, salvo quando `format` muda.

## Andamento

- [x] Regras, design e arquitetura decididos.
- [x] Etapa 1
- [x] Etapa 2
- [x] Etapa 3
- [x] Etapa 4
- [x] Etapa 5
- [ ] Etapa 6: acabamento feito e testado; falta publicar.

### Testes para o usuário fazer

Ele pediu para seguir e testar depois (2026-12-27), e em 2026-12-28 liberou também a etapa 5: testa tudo junto no final. Uma etapa com teste aqui só é marcada como feita depois dele. Em 2026-12-29 ele fez e marcou todos, sem anotar problema.

Prepare com `npm run redis`, `npm run build` e `npm start`. Com dois celulares no mesmo Wi-Fi do computador, abra `http://<endereço do computador>:3000`. De preferência, um deles iPhone (Safari).

**Etapa 1, a conexão.** Com os dois na mesma sala de espera, o celular 1 como dono:

- [x] Mudar a ordem da mesa no 1: a do 2 muda junto.
- [x] Bloquear a tela do 2 por mais de 1 minuto: o 1 mostra "sem conexão" nele.
- [x] Com o 2 ainda bloqueado, mudar a ordem no 1. Desbloquear o 2: a ordem se atualiza e o "sem conexão" some, sem tocar em nada.
- [x] Trocar de app no 2 e voltar: continua na sala, atualizado.
- [x] Desligar e religar o Wi-Fi do 2: aparece "Sem conexão. Tentando de novo…" e depois volta sozinho.
- [x] Deixar os dois abertos por mais de 5 minutos e mudar a ordem: continua funcionando.

**Etapa 2, as regras.** Não há tela para testar: elas são jogadas na etapa 4. Ele avaliou os [casos que faltava decidir](#casos-que-faltava-decidir) em 2026-12-27.

**Etapa 3, a sala.**

- [x] Criar a sala num celular e entrar pelo código no outro. Digitar o código com o teclado do Android e o do iPhone: sem letra repetida nem perdida.
- [x] "Compartilhar": sem https, o link é copiado e o botão diz "Link copiado". Mandar para o outro celular e entrar por ele.
- [x] Código errado: o aviso aparece e dá para corrigir.
- [x] Arrastar as pessoas com o dedo, com a lista maior que a tela também: não rola a página nem perde a pessoa no meio.
- [x] Trocar o estilo na sala: só muda no seu celular, e vale para o offline.
- [x] Fechar o navegador e abrir o endereço de novo: volta para a sala.
- [x] O dono começa: a rodada abre nos dois.
- [x] Sair da sala, jogar offline, tocar em "?" e segurar "Voltar ao início": o estilo fica e a partida recomeça.
- [x] Virar o celular de lado no início, na entrada e na sala: dá para usar tudo.

**Etapa 4, a rodada.** Dá para fazer tudo numa sessão só: sala (etapa 3), partida (etapa 4) e, no meio dela, os testes de conexão (etapa 1). Com três aparelhos (o terceiro pode ser o navegador do computador) aparece também quem fica sem dados e assiste.

- [x] Jogar uma partida até o fim, com as apostas faladas: todos veem a mesma contagem e a mesma pessoa perdendo o dado.
- [x] Só o dono lê o nome de quem falta chacoalhar.
- [x] "Duvidar" não dispara sem querer: um toque curto só mostra "Segure para duvidar".
- [x] Tampar, bloquear a tela e voltar: os dados continuam tampados.
- [x] O dono cancela uma dúvida, e noutra rodada corrige a aposta depois do resultado.
- [x] Alguém chega ao último dado: a rodada seguinte avisa o palifico, sem dizer quem é, e o 1 aparece preto. Na outra rodada ele volta a ser colorido.
- [x] A animação do copo e a vibração parecem iguais às do offline, também depois de várias rodadas.
- [x] "Nova partida" volta à sala com as mesmas pessoas e a mesma ordem.
- [x] No resultado, bloquear a tela por um minuto e voltar: "Chacoalhar" responde. Depois de "Nova partida", o mesmo com "Começar". Se der, num iPhone.

**Etapa 5, os casos especiais.** Melhor com três aparelhos, no meio de uma partida. "Cair" é bloquear a tela ou desligar o Wi-Fi por mais de 1 minuto.

- [x] Um jogador cai: o dono vê "Sem conexão, fora da rodada" na lista "Jogadores" (o ícone de pessoas, no alto), e os outros seguem jogando sem saber quem caiu.
- [x] Ele volta com a rodada em andamento: lê "Você ficou fora" e joga a rodada seguinte com os mesmos dados que tinha.
- [x] O dono cai: depois de 1 minuto o próximo da mesa lê "Agora você é o dono da sala." e passa a ter a lista e os botões de dono. O antigo volta como jogador comum.
- [x] O dono toca em "?" e segura "Sair da sala": o próximo assume na hora.
- [x] Com a dúvida aberta, cai quem vai revelar: o dono revela os dados dessa pessoa.
- [x] Remover alguém: um toque só mostra "Segure para remover"; segurando 2 segundos, a pessoa sai e lê "Você saiu da sala."
- [x] Ficar só um na rodada: ele lê "Esperando os outros voltarem.", e quem volta entra nela.

**Etapa 6, o acabamento.** Com o site ainda no computador:

- [x] Nos três estilos, olhar o início, a sala e uma rodada: dá para ler tudo, também no sol e com o brilho baixo.
- [x] Virar o celular de lado durante a rodada, a revelação e o resultado: nenhum botão some.
- [x] No iPhone deitado, com o vidro líquido: os botões têm uma cor lisa, sem um pedaço de paisagem encolhido dentro.
- [x] Com o menor celular que tiver, deitado: entrar com um código errado, a sala, escrever a aposta e o resultado mostram os botões inteiros, sem rolar a tela.
- [x] Se der, ligar o leitor de tela (TalkBack ou VoiceOver) e jogar uma rodada: ele lê a mão, o aviso da dúvida e o resultado. Entrar em "Jogar online" e voltar: ele lê o título "Perudo".

O que só dá para ver no site publicado (app instalado, sem internet, tela acesa, demora de cada toque) está em [`publishing.md`](publishing.md#5-conferir-antes-de-chamar-os-amigos).

### Notas da etapa 1

- `REDIS_URL` só é obrigatória na Vercel: `npm start` no computador usa o Redis local.
- `npm run test:e2e` sobe o Redis antes, então precisa do Docker.
- Criar, entrar e agir só aceitam `application/json`: um formulário de outro site trocaria a chave do jogador e ele perderia o lugar.

Para decidir ou conferir depois:

- **Etapa 6:** no primeiro deploy, confirme que a Vercel aplica `supportsCancellation` à rota com `[code]` do `vercel.json`.

### Notas da etapa 2

O que mudou em relação ao plano:

- Cada jogador tem uma versão própria (`viewVersion`), que só sobe quando muda algo que ele vê. A versão da sala, igual para todos, diria quantos já chacoalharam ou caíram.
- Quem ainda não chacoalhou recebe exatamente a situação do resultado anterior, com a fase, a rodada e o dado que vai perder. Nada indica que outros já começaram. Quem não tem dados fica nela até todos chacoalharem, e então ela sai da sala.
- `Room` guarda também o vencedor (`winner`), porque ele pode sair antes dos outros; é recalculado a cada mudança. `Hand` guarda o nome, porque a pessoa pode sair antes do fim da rodada.
- Um toque atrasado, repetido ou de quem não pode não é erro: nada muda, e a resposta traz a situação atual.
- O formato da sala passou a 2: uma sala aberta na etapa 1 conta como encerrada na versão nova.
- **Etapa 4:** a tela da revelação precisa, só para o dono, do botão que revela os dados de quem está sem conexão (não está no design). A situação já diz a ele quem é: `away` em `players` e a vez em `challenge.turn`.
- **Etapa 4:** a tela do vencedor precisa de uma versão sem dados: `winner.diceCount` e `winner.roll` vêm `null` para os outros quando ele venceu sem revelar.
- Limite conhecido, muito raro: se o vencedor sai da sala, sobra um só com o último dado e o dono corrige a aposta duas vezes (ida e volta), o vencedor mostrado fica errado.

### Notas da etapa 3

- `POST /api/key` dá a chave ao celular antes de criar ou entrar. Assim, se a resposta se perde, pedir de novo devolve o mesmo lugar, e não "nome repetido".
- As rotas aceitam todas as ações do jogo, e o contador da etapa 1 saiu. `leave` responde `not-in-room` quando deu certo.
- O nome e o código da sala ficam no aparelho, em `perudo-online`, separados da partida offline. O endereço `/sala` não leva mais o código; o do link é `/online?codigo=K7P4`.
- Entre o início ou o offline e o online, a página é carregada de novo (`lib/loadPage.ts`): cada modo começa do que está salvo e só existe uma mesa por vez. `/?inicio` abre o início sem voltar à partida nem à sala.
- Se uma tela online quebra, "Voltar ao início" sai só da sala; a partida offline continua salva.
- Sair sem internet não avisa o servidor: a pessoa aparece como "sem conexão" até o dono remover ou a sala acabar.
- "Começar" espera a ordem da mesa que ainda está a caminho; se ela não chega, a partida não começa e o dono vê a ordem que vale.
- Quem sai da tela enquanto a entrada ainda não teve resposta fica com o lugar ocupado na sala. Digitar o código de novo devolve o mesmo lugar.
- **Etapa 6:** sem https não há service worker, então abrir ou sair sem internet mostra o erro do navegador. Confira no site publicado.

Ao terminar cada etapa, marque aqui e anote o que mudou em relação ao plano. No fim, com os testes do usuário feitos e o sim dele, passe o que ainda for útil para `README.md` e `CLAUDE.md` e apague este arquivo.

### Notas da etapa 4

O que mudou em relação ao plano ou ao design:

- A mesa 3D continua montada, escondida, durante a dúvida e a revelação: é uma só para a partida inteira, e chacoalhar de novo não espera ela ser refeita.
- Dados tampados continuam tampados quando chega uma dúvida e depois de cancelada (no design, destampam).
- Dados que chegam mais de 10 s depois do toque em "Chacoalhar" chegam tampados: outra pessoa pode estar olhando.
- "Corrigir aposta" aparece também em "Você saiu" e na tela do vencedor, porque a correção vale até alguém chacoalhar ou até "Nova partida".
- O dono sem dados lê "Falta chacoalhar: X." em "Você saiu".
- Com a partida em andamento, "Sair da sala" é de segurar (2 s): quem sai não volta.
- Botões que passam de tela ignoram o toque no primeiro meio segundo, para um toque duplo não valer por dois.
- Segurar um botão e arrastar para fora continua a ação, também no offline (decidido em 2026-12-28), com o dedo e com o mouse. Soltar antes do tempo ainda cancela, mesmo fora do botão.

Para a etapa 6:

- Texto encostado na borda de botões e da mesa com o celular de lado e em 320 px; pouco contraste no estilo de vidro; com o celular de lado e uma aposta muito alta, os botões da revelação só aparecem rolando.
- Num leitor de tela real, confira se o foco no título e o anúncio não leem a mesma frase duas vezes.
- Criar salas não tem limite, e cada uma gasta a cota do Upstash.

### Notas da etapa 5

O que mudou em relação ao plano ou ao design:

- "Remover", durante a partida, é de segurar (2 s), e não um toque como no design: quem é removido não volta. Na sala de espera continua um toque.
- O aviso ao novo dono fica numa linha própria, acima do título, e some quando a rodada muda. No design ele ocupa o lugar de "Falta chacoalhar".
- A lista "Jogadores" ganhou os textos que o design não mostra: "Sem conexão" (ainda na rodada), "Fora da rodada, volta na próxima", "Sem dados, assistindo", "Sem dados e sem conexão" e "Venceu".
- Quem não tem dados lê "Esperando os outros voltarem." quando a rodada espera alguém. É só isso que ele recebe a mais.
- A falha ao remover aparece na lista ou, com ela fechada, acima da tela. Some se a pessoa saiu mesmo assim: a resposta pode ter se perdido.

Para a etapa 6:

- No estilo de vidro, o botão de baixo aparece borrado atrás da lista. Em 320 px e com o celular de lado, o aviso ao novo dono fica colado no título.
- O aviso "Sem conexão com o servidor. Tente de novo." não diz que se trata da remoção. Se o dono fecha a lista e alguém duvida, ele aparece na tela da aposta.

### Notas da etapa 6

- `/api/keep-alive` só responde à Vercel, com a senha `CRON_SECRET`. Na Vercel, sem essa variável, ela recusa todos (401); no computador não precisa de senha.
- Não há limite para criar salas no código. Se um dia precisar, uma regra do firewall da Vercel resolve sem mexer no app, e está no passo a passo. Se a cota grátis do Upstash acabar, o online para e o offline continua, sem custo, desde que não haja cartão cadastrado.
- A descrição do app e os prints do `README.md` passaram a falar dos dois modos. O script dos prints agora precisa do Redis.
- No vidro líquido, só as telas online ganharam cores mais fortes (texto secundário, erro, azul dos botões, contorno do foco), morros mais claros e folhas quase opacas, para o texto pequeno ser lido. A partida offline não mudou.
- Uma remoção que ficou em dúvida diz "Não deu para confirmar a remoção de {nome}. Tente de novo."
- Ao chegar numa tela online vindo de outra tela do app, o foco vai para o título (`lib/focusArrival.ts`); antes, quem usa teclado ou leitor de tela ficava sem lugar. `e2e/layout.test.ts` confere que os botões cabem em 320 × 568, 568 × 320 e 844 × 390.
- Se a própria Vercel recusar um pedido, o app trata como falta de conexão com o servidor.
- Aceito, porque basta rolar: no menor celular, quando uma remoção falha, o aviso empurra para fora da vista o "Compartilhar" da sala (deitado) ou, junto com o aviso de novo dono, uma beirada do "Foi engano, cancelar dúvida" (em pé). Nome de sala muito longo também corta o "Compartilhar", e um código como WWWW corta 7 px do cartão.
- Celular de verdade, iPhone e leitor de tela só foram vistos nos testes do usuário. O Safari do iPhone ignora `background-attachment: fixed`, então nele os botões das telas baixas têm uma cor lisa (regra própria em `app/globals.css`), que nos testes automáticos só foi vista no Chrome, com a regra forçada numa cópia.
- As letras têm tamanho fixo, como já era no offline: aumentar só a fonte do navegador não aumenta o texto; o zoom aumenta.
- Este arquivo só deve ser apagado depois dos testes do usuário, porque a lista deles está aqui.
