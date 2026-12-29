# Publicar o Perudo

O passo a passo da primeira publicação com o modo online, e de como voltar atrás. O offline não depende de nada disto. Conferido na documentação da Vercel e do Upstash em 28/12/2026; os nomes dos botões podem mudar.

Faça os passos 1 a 3 **antes** de enviar o código: sem o banco (1 e 2), o site abre e o offline funciona, mas o online responde "Sem conexão com o servidor"; sem a senha (3), tudo funciona, mas o banco pode ser apagado depois de um mês sem uso.

## 1. Criar o banco das salas

1. No painel da Vercel, abra o projeto e vá em **Storage** (ou **Integrations**). Instale **Upstash** e escolha o produto **Redis**.
2. Se ele perguntar, deixe a Vercel criar a conta do Upstash.
3. Região principal: **São Paulo (sa-east-1)**. Não acrescente regiões de leitura.
4. Plano: **Free**. **Não cadastre cartão:** no plano pago cada comando é cobrado; no grátis, se a cota acabar, só o online para.
5. Conecte o banco ao projeto. Nos ambientes, marque só **Production** e desmarque **Preview** e **Development**: uma prévia ligada ao mesmo banco usaria as salas de verdade.

## 2. Conferir o endereço do banco

Em **Settings › Environment Variables**, a integração deve ter criado `REDIS_URL`, com um valor que começa com `rediss://` (dois "s": é a conexão protegida).

- Se a Vercel não deixar ver o valor (variável do tipo **Secret**), veja o endereço na página do banco, em **Storage**.
- Se só houver `KV_URL`, crie `REDIS_URL` com o mesmo valor, só em **Production**.
- As variáveis `KV_REST_API_…` não são usadas.
- Não cole esse valor em conversa nem em arquivo do projeto: ele contém a senha.

## 3. Criar a senha da tarefa diária

O Upstash apaga um banco grátis parado há cerca de 30 dias. Uma tarefa diária da Vercel evita isso, e só ela pode chamá-la.

1. No terminal: `openssl rand -hex 24`.
2. Em **Environment Variables**, crie `CRON_SECRET` com esse valor, sem espaço nem quebra de linha, no ambiente **Production**.

A Vercel envia a senha sozinha. Variável criada ou mudada só vale na publicação seguinte.

## 4. Publicar

1. No computador, confira antes: `npm run lint`, `npm test` e `npm run test:e2e`, todos sem falha.
2. Envie o código para a `main`. Se o projeto da Vercel está ligado ao GitHub, **esse envio já publica o site**, sem outra pergunta.
3. Em **Deployments**, espere a publicação ficar **Ready**.

Quando mudar só uma variável, sem código novo, use **Redeploy** na última publicação.

## 5. Conferir, antes de chamar os amigos

- [ ] **Tarefa diária:** em **Observability › Schedules › Cron Jobs**, veja se `/api/keep-alive` aparece. Ela roda uma vez por dia, entre 6h e 7h de Brasília. Se houver um botão para rodar na hora, use-o; se não, olhe **View Logs** logo depois das 7h, porque o plano grátis guarda os registros por pouco tempo. A resposta certa é 200. 401 é `CRON_SECRET` errada, faltando ou criada depois da publicação; 503 é o banco.
- [ ] **Uma partida de verdade**, com um celular fora do Wi-Fi: a demora de cada toque e a lista "Testes para o usuário fazer" do [plano](online-plan.md).
- [ ] **Mais de 5 minutos parado** na mesma tela, e depois um toque: a Vercel corta a conexão nesse tempo, e o app deve trocar de conexão sem ninguém notar.
- [ ] **Conexão que termina com o app:** feche o app num celular e veja, em **Logs**, se a chamada `/api/rooms/…/events` dele acaba logo, e não só perto dos 5 minutos. Olhe na mesma hora, pelo mesmo motivo do item da tarefa diária. Se durar até lá, a opção `supportsCancellation` do `vercel.json` não foi aplicada, e o plano grátis gasta mais do que devia.
- [ ] **App instalado:** instale na tela de início (Android e iPhone), abra uma vez com internet, feche, ligue o modo avião e abra de novo. O offline funciona e o online diz que está sem internet. Só dá para ver isso com https, ou seja, no site publicado.
- [ ] **Tela acesa** durante a partida, também só com https.
- [ ] **Consumo:** depois da partida, veja os comandos no painel do Upstash (500 mil por mês) e **Usage** na Vercel.

## 6. Se der errado

Na Vercel, **Instant Rollback** volta para a publicação anterior; no plano grátis, só para a imediatamente anterior. As salas abertas ficam no banco e somem sozinhas após 2 horas sem toques.

Depois de voltar atrás:

- **Os envios novos deixam de ir ao ar sozinhos.** Corrigido e enviado o código, abra **Manage** no quadro da publicação de produção, escolha a publicação nova e confirme. A partir daí volta ao normal.
- As variáveis não voltam, mas a tarefa diária sim. Se a versão anterior é de antes do online, ela não tem a tarefa, e o Upstash pode apagar o banco depois de uns 30 dias.

## Opcional: limitar abusos

O app não limita quantas salas alguém cria. Se o site ficar conhecido, dá para pôr um limite sem mexer no código. O plano grátis da Vercel inclui uma regra desse tipo:

1. Em **Firewall › Configure › New Rule**: se **Request Path** é igual (**Equals**) a `/api/rooms`, então **Rate Limit**, janela de 60 s, **10** pedidos por **IP**.
2. **Save Rule**, depois **Review Changes** e **Publish**. Sem publicar, a regra não vale.

Esse endereço exato é só o de criar sala: entrar, jogar e manter a conexão não contam, então uma mesa inteira no mesmo Wi-Fi joga sem encostar no limite. Quem passa dele lê "Sem conexão com o servidor" ao criar.

A regra atrapalha uma pessoa insistente, mas não é uma garantia: não limita os outros endereços nem quem usa vários IPs. A garantia contra cobrança é não ter cartão no Upstash.
