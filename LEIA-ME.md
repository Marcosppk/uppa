# UPPA — União de Pais e Pessoas Autistas

Dois apps integrados, com um servidor (API + banco de dados) em comum:

| App | Para quem | O que faz |
|---|---|---|
| **UPPA Financeiro** | Tesouraria e diretoria | Cadastro de sócios (campos da ficha de inscrição/planilha), aprovação de inscrições, mensalidades, caixa (receitas e despesas), avisos, importação da planilha, exportação CSV |
| **UPPA Associados** | Sócios | Ficha de inscrição, carteirinha digital com QR de verificação, mensalidades com PIX (QR e copia-e-cola), "Já paguei", avisos, atualizar os próprios dados |

## Como os dois se integram

- A **inscrição** feita no Associados chega ao Financeiro como *Aguardando aprovação*. Quando a inscrição é aprovada, o sócio recebe a matrícula e a carteirinha.
- O sócio toca em **"Já paguei"**. A mensalidade aparece no Financeiro como *Pagamento informado*, e a tesouraria confere e confirma. A receita entra no caixa sozinha.
- Pagamento registrado pela tesouraria → aparece como **pago** no app do sócio.
- **Avisos** publicados no Financeiro → aparecem na tela inicial do Associados.
- Mudanças de **valores e chave PIX** feitas em Ajustes valem na hora para todos.

## Rodar no computador

Precisa do Node.js 22.13 ou mais novo.

```bash
npm install
npm run build
npm start
```

Abra http://localhost:3333. Os endereços são `/financeiro/` e `/associados/`.

No primeiro acesso ao **Financeiro**, você cria o usuário administrador. Depois disso:

1. Vá em **Ajustes → Importar planilha** e clique em *Conferir antes (simular)*. Se o resultado estiver certo, clique em *Importar*.
2. Em Ajustes, preencha a **chave PIX** da associação.
3. **Primeiro acesso dos sócios** no Associados: **CPF + senha padrão `12345678`**. Logo em seguida o app obriga a criar uma senha própria (diferente da padrão); a sessão aberta com a senha padrão não mostra nenhum dado até a troca e expira em 30 minutos. No Financeiro, "Voltar senha para a padrão" na ficha do sócio refaz esse processo.

Para desenvolver com recarga automática: `npm run dev` (API na porta 3333, Financeiro na 5173, Associados na 5174).

## Link de cadastro

- Qualquer sócio (app Associados → Início → "Convide alguém") ou pessoa do Financeiro (Sócios → **Link de cadastro**) gera o seu link. Ele abre direto a ficha de inscrição: `/associados/#/inscricao?convite=...`. Sem o código (`/associados/#/inscricao`), o link também abre a ficha.
- A inscrição feita pelo link entra como *Aguardando aprovação* e mostra quem convidou. **Só um usuário Administrador do Financeiro pode autorizar.** O tesoureiro vê a inscrição e pode editar os dados, mas não aprova.

## Parabéns automáticos

- **Aniversários.** No dia do aniversário do sócio (campo *Data de nascimento* da ficha) ou de uma pessoa autista da família, a tela inicial do Associados mostra um **envelope de presente**. Ao tocar, ele abre com fogos e confetes e mostra a mensagem. Se o aparelho estiver configurado para reduzir movimentos, a mensagem aparece direto.
- **Datas da causa.** Em **2 de abril** (Dia Mundial de Conscientização sobre o Autismo) e **18 de junho** (Dia do Orgulho Autista):
  - o servidor publica sozinho um aviso para todos os associados, uma vez por ano (fuso de Boa Vista);
  - o aviso pode ser editado ou excluído em Avisos;
  - no mesmo dia, o envelope também aparece para cada sócio.
- **Financeiro → Painel → Aniversariantes.** Lista os aniversários dos próximos 7 ou 30 dias, de sócios ativos e de pessoas autistas da família. Cada nome tem um botão **WhatsApp** com a mensagem de parabéns pronta para enviar.
- **Data de nascimento.** A planilha não tem a data de nascimento do sócio. O sócio informa em *Meus dados* (o Início lembra) ou a tesouraria preenche na ficha. Quando o sócio também está na lista de pessoas autistas, usa-se a data de lá.

## Anexos nos avisos

Em Financeiro → Avisos, cada aviso aceita até **8 anexos de até 10 MB**:

- **imagens:** JPG, PNG, WEBP e GIF;
- **arquivos de texto:** PDF, DOC, DOCX, ODT, RTF e TXT.

Fotos grandes são reduzidas antes do envio. O servidor confere o conteúdo de cada arquivo e recusa outros tipos, como .exe, .html e .svg. No Associados:

- as imagens aparecem em miniatura (tocar abre grande);
- os arquivos aparecem como links.

Os anexos ficam guardados no banco (`uppa.db`), então entram na cópia de segurança.

## Mural de avisos: links e vídeos

- Endereços (`https://…`, `www.…`) e e-mails escritos no texto do aviso viram **links clicáveis**.
- Um link do **YouTube** no texto vira um player que toca no próprio mural. Funciona com `watch`, `youtu.be`, `shorts` e `live`.
- **Vídeos** (MP4, MOV e WEBM, até 60 MB) podem ir como anexo e tocam no mural, sem precisar baixar antes.
- No Associados, cada aviso tem o botão **🔊 Ouvir o aviso**, que lê o texto em voz alta com a voz do celular.

## Aviso de nova inscrição (e-mail, WhatsApp e SMS)

Em Financeiro → Ajustes → **Aviso de nova inscrição** (só administradores):

- **E-mail.** Coloque os e-mails que recebem o aviso, um Gmail da associação que envia as mensagens e a **senha de app** desse Gmail. A senha de app é criada em Conta Google → Segurança → Verificação em duas etapas → Senhas de app; a senha normal não serve.
- **WhatsApp.** Usa o serviço gratuito [CallMeBot](https://www.callmebot.com/blog/free-api-whatsapp-messages/):
  1. Cada pessoa que vai receber manda, do próprio WhatsApp, a mensagem de ativação indicada no site.
  2. A pessoa recebe uma chave (apikey).
  3. Cadastre o número e a chave em Ajustes.
- **SMS.** SMS é **pago por mensagem**, então precisa de uma conta da associação num serviço de SMS. Escolha um dos dois:
  - [Zenvia](https://www.zenvia.com), brasileira, cobra em reais. Precisa do **token da API** (painel → Integrações) e do **remetente** cadastrado.
  - [Twilio](https://www.twilio.com). Precisa do **Account SID** (começa com AC), do **Auth Token** e do **número Twilio** que envia.
  Coloque os celulares que recebem, separados por vírgula. O texto vai sem acentos para caber num SMS só, por exemplo: "UPPA: nova inscricao de Fulano pelo app. Autorize no UPPA Financeiro: …".
- **Enviar teste** confere se está tudo certo e mostra o resultado de cada canal.
- **O que vai na mensagem:** só o nome, a categoria, quem convidou e o link para autorizar. Nada de CPF ou de dados de saúde.
- **Onde ficam as credenciais:** a senha do Gmail, as chaves do WhatsApp e o token do SMS ficam guardados no banco e nunca aparecem na tela.

## Cópias de segurança

O servidor faz sozinho **uma cópia por dia** do banco inteiro (sócios, mensalidades, caixa, avisos e anexos), confere a integridade e guarda em `C:\UPPA\dados\copias`. Ficam guardadas:

- as cópias dos **últimos 14 dias**;
- **uma de cada mês**, por 12 meses;
- as **20 mais novas** feitas pelo botão ou antes de importar.

Antes de cada importação da planilha também é feita uma cópia. Em Ajustes → **Cópias de segurança** (só administradores) dá para:

- ver a última cópia;
- fazer uma cópia na hora;
- baixar uma cópia. O arquivo tem dados pessoais: guarde em lugar seguro.

Para mandar também uma cópia para outra pasta (nuvem, HD externo), defina `UPPA_BACKUP_EXTRA` no serviço.

**Voltar a uma cópia:** no PC do servidor, como administrador:

```
powershell -ExecutionPolicy Bypass -File C:\UPPA\servico\restaurar-copia.ps1 uppa-auto-AAAA-MM-DD_HHMMSS.db
```

O banco atual é guardado antes como `uppa-antes-…db`, então dá para desfazer.

## Versões

- O número da versão fica no `package.json`, e as novidades de cada versão ficam em `CHANGELOG.md`.
- Os dois apps mostram a versão em Ajustes / Meus dados, em **Sobre o app**. O Financeiro também mostra no menu lateral.
- Quando o servidor recebe uma versão nova, quem está com o app aberto vê o aviso **Atualizar agora**.
- O código fica num repositório git local, e cada versão publicada ganha uma etiqueta (`v1.5.0`).

**Publicar uma versão:**
1. Suba o número em `package.json` e escreva as novidades no `CHANGELOG.md`.
2. Na pasta do projeto, rode o comando abaixo. Ele compila, guarda a versão em `C:\UPPA\versoes\<versão>` e coloca no ar. O Windows pede confirmação para reiniciar o serviço.

```
powershell -ExecutionPolicy Bypass -File scripts\publicar.ps1
```

**Voltar a uma versão anterior:**

```
powershell -ExecutionPolicy Bypass -File C:\UPPA\servico\ativar-versao.ps1 1.4.0
```

Os dados não mudam, porque as versões novas só acrescentam colunas ao banco.

## Acessibilidade

Em Ajustes (Financeiro) e Meus dados (Associados) há opções que ficam guardadas no aparelho:

- **Tamanho da letra:** Normal, Grande ou Maior.
- **Alto contraste:** preto e branco, ou amarelo sobre preto no tema escuro.
- **Menos animações:** desliga os fogos, os confetes e os movimentos. Nos jogos, só o movimento da própria atividade continua.

Além disso:

- **"Pular para o conteúdo"** é o primeiro item ao usar a tecla Tab.
- Nas janelas, o foco fica dentro delas e volta ao lugar de antes ao fechar.
- As mensagens são anunciadas pelo leitor de tela.
- Os botões só com ícone têm descrição.

## Foto do sócio

O sócio coloca a foto em **Meus dados → Adicionar foto**. Pode tirar na hora ou escolher da galeria. O app recorta a foto em quadrado e reduz o tamanho.

A foto aparece:
- no Início;
- na **carteirinha**;
- na página que abre ao ler o QR da carteirinha, para quem confere ver que é a mesma pessoa;
- na lista de sócios do Financeiro.

A equipe também pode colocar ou trocar a foto na ficha do sócio.

## Laudos e documentos

Em **Meus dados → Laudos e documentos**, o sócio:
1. escolhe o tipo: laudo, identidade, comprovante de residência, comprovante de benefício ou outro;
2. escreve uma descrição, se quiser;
3. toca em **Tirar foto do documento** (abre a câmera) ou **Escolher foto ou PDF**.

A diretoria vê, anexa e remove documentos na ficha do sócio, na aba **Documentos**. Quem enviou cada documento fica registrado.

Os arquivos ficam no banco e entram nas cópias de segurança. Como têm dados de saúde, o link de cada documento só funciona por **15 minutos** e só é gerado para o próprio sócio ou para a equipe.

## Campanhas do mês

As cores dos apps seguem a campanha de conscientização do mês:

| Mês | Campanha |
|---|---|
| Janeiro | Branco |
| Fevereiro | Roxo |
| Março | Lilás |
| Abril | **Azul (autismo)** |
| Maio | Laranja |
| Junho | Vermelho |
| Julho | Amarelo |
| Agosto | Dourado |
| Setembro | **Verde (inclusão da pessoa com deficiência)** |
| Outubro | Rosa |
| Novembro | Azul |
| Dezembro | Vermelho |

O app dos sócios mostra uma faixa com o laço e o tema do mês.

O alto contraste da acessibilidade tem prioridade sobre a cor da campanha. Para desligar as cores: Ajustes → Associação → **Cores das campanhas do mês**.

## Pix do Sicredi (baixa automática)

Com o Pix do Sicredi ativo, cada mensalidade ganha uma **cobrança Pix própria**: o sistema pede ao Sicredi, que devolve o QR e o código copia e cola. Quando o sócio paga, **a mensalidade fica paga sozinha** e entra no caixa como "Pix Sicredi (automático)". O "Já paguei" e a conferência manual deixam de ser necessários.

**O que a associação precisa fazer:** é a "integração individual" descrita na [documentação do Sicredi](https://developers.sicredi.com.br/public/docs/getting-started-pix).
1. Pedir na cooperativa a **adesão à API Pix** e assinar o termo. Chega por e-mail um ID de Adesão.
2. Ter uma **chave Pix** na conta do Sicredi.
3. Criar conta no **Portal do Desenvolvedor**, abrir o chamado "Acesso à API Pix" com o ID de Adesão e esperar a liberação.
4. No Portal, em Certificados e Credenciais, **registrar o CSR**. Depois da validação, baixar o **certificado** e a **chave privada** e gerar o **Client ID** e o **Client Secret**.

**Configuração:** Financeiro → Ajustes → **Pix do Sicredi (baixa automática)**, só para administradores.
- Preencha a chave Pix, o Client ID e o Client Secret, escolha os arquivos do certificado e da chave privada e marque **Usar o Pix do Sicredi**.
- Ao salvar, o sistema confere a conexão com o Sicredi (certificado mTLS + credenciais). Se algo estiver errado, mostra o motivo e não guarda nada.
- O Client Secret e a chave privada ficam no servidor e nunca aparecem na tela.
- **Renovação do certificado:** a tela mostra até quando o certificado vale e avisa quando faltam menos de 30 dias. Com o certificado vencido, a integração para.

**Como a baixa é conferida:** o servidor **consulta a cobrança no Sicredi** e só dá baixa quando ela está "CONCLUIDA" com o valor certo. A consulta acontece:
- a cada 2 minutos, para as cobranças em aberto;
- a cada poucos segundos, enquanto o sócio está na tela de pagamento.

Um aviso (webhook) para `/api/publico/sicredi/aviso` também é aceito, mas só faz o sistema conferir antes do horário: um aviso falso não paga nada.

Se o Sicredi falhar na hora de gerar o QR, a tela volta para o PIX comum com o "Já paguei".

**Pix comum do app (copia e cola fixo) também dá baixa:** esse código leva a identificação `M<matrícula><AAAAMM>` (sócio e mês). A cada 10 minutos o servidor lê a lista de **Pix recebidos** na conta do Sicredi e, quando acha um Pix com esse código e o valor cobre a mensalidade em aberto daquele mês, dá baixa sozinho ("Pix Sicredi (automático)"). Precisa do escopo **pix.read** na credencial (o Sicredi já libera junto com `cob.read`/`cob.write`; sem ele, só esta parte fica desligada).
- Cada Pix serve para uma mensalidade só (o ID do Pix fica gravado nela).
- Não dá baixa, e só registra no log do servidor: Pix com valor menor que a mensalidade, Pix devolvido, e Pix de um mês que já estava pago ou isento ("Pix a mais", para a tesouraria acertar).
- Pix feito digitando a chave (sem o código do app) não traz sócio nem mês: a lista do Sicredi não informa nome nem CPF de quem pagou. Para esses, use a importação do extrato (abaixo).
- O servidor guarda até onde já leu (`sicredi_pix_lido_ate`); depois de parado, recupera até 35 dias.

## Importar extrato do Sicredi (Pix digitado pela chave)

O extrato da conta em PDF traz o **CPF e o nome** de quem fez cada Pix. Em **Financeiro → Mensalidades → Importar extrato do Sicredi** (administradores), escolha o PDF baixado no internet banking ou no app do Sicredi. Pode ser o mês inteiro ou alguns dias. **Nada é gravado até a confirmação.** O resultado aparece em três listas:
- **Para lançar:** o sócio foi achado pelo CPF dele ou do dependente. Também entra aqui quem foi achado pelo nome dele, do dependente ou da pessoa autista, mas esses vêm desmarcados e com aviso. Cada Pix mostra os meses que vai pagar. Confira, desmarque o que não for mensalidade e toque em **Lançar**. As mensalidades ficam pagas e a receita entra no caixa **na data do Pix**, como "Extrato Sicredi — nome de quem importou". Antes de gravar, o servidor faz uma cópia do banco (`uppa-antes-…`).
- **Para resolver à mão:** o sistema não achou o sócio (doação, parente pagando com outro nome), o nome bate com mais de um sócio, o valor é menor que a mensalidade, o sócio é isento ou está inativo. Resolva pela ficha do sócio ou no Caixa e toque em **Já resolvi** (com uma observação, se quiser). Assim o Pix não volta para a lista. **Reabrir** desfaz o "Já resolvi".
- **Já no sistema:** o Pix já foi importado antes ou já tinha baixa (Pix automático, "Já paguei", baixa manual). O sistema reconhece pelos lançamentos do sócio que somam o valor, na data do Pix ou até alguns dias antes ou depois. O extrato mostra o Pix do fim de semana na segunda-feira.

**Regras dos meses** (combinadas com a tesouraria em 14/12/2026):
- O Pix paga *valor ÷ mensalidade* meses, **terminando no mês do Pix**. Exemplo: R$ 40 com mensalidade de R$ 10 em novembro paga agosto a novembro.
- Mês já pago ou isento é pulado. O sistema não volta antes do último mês pago da planilha antiga, e o que faltar vai para os meses seguintes.
- O mês que ainda não existe é criado com o valor da mensalidade do sócio, como em "Lançar mensalidade do mês".
- Se o valor não fecha meses inteiros (R$ 50 com mensalidade de R$ 20), lança 2 meses e avisa que R$ 10 ficam fora do caixa.
- Ficam desmarcados, com aviso: meses antes da inscrição, Pix num mês em que o sócio está isento e mensalidade existente com outro valor.

Pode ler o mesmo extrato de novo: o que já foi lançado não entra duas vezes. Se um mês lançado for estornado, o Pix volta para "Para lançar". O CPF de quem pagou não fica guardado: o sistema guarda só um resumo de data, documento, valor e ordem no dia, para reconhecer o Pix. Se o saldo de alguma linha não fechar com a linha anterior, o PDF é recusado sem gravar nada. Isso evita lançar um valor lido errado.

## Cartão de crédito (Mercado Pago)

**Configuração:** Ajustes → **Pagamento com cartão** (só administradores):
1. Cole o **Access Token de produção** da conta Mercado Pago da associação (começa com `APP_USR-`). O sistema confere o token com o Mercado Pago antes de guardar.
2. Informe a **taxa do cartão** do seu plano, em porcentagem, e uma taxa fixa, se o plano tiver.
3. Marque **Oferecer pagamento com cartão**.

**A taxa é paga pelo sócio.** O valor no cartão é calculado para que, descontada a taxa, a associação receba a mensalidade inteira. Com taxa de 4,98%:
- mensalidade de R$ 10,00 → R$ 10,53 no cartão;
- mensalidade de R$ 20,00 → R$ 21,05 no cartão.

**Pagamento:** o sócio toca em **Pagar → Pagar no cartão**. O pagamento é feito no site seguro do Mercado Pago, à vista, e o número do cartão nunca passa pelo servidor da UPPA.

**Baixa automática:** a mensalidade é baixada como "Cartão (Mercado Pago)" e entra no caixa com o valor da mensalidade. Isso acontece de dois jeitos:
- pelo aviso que o Mercado Pago manda para `/api/publico/mercadopago/aviso`;
- quando o sócio volta para o app.

Nos dois casos o servidor **consulta o pagamento no Mercado Pago** antes de dar baixa, então um aviso falso não paga nada.

## Calendário

No Financeiro, o menu **Agenda** tem reuniões, oficinas e eventos, com data, horário, local e descrição. Os eventos publicados aparecem:
- no **calendário do app dos sócios**, junto com o 2 de abril, o 18 de junho e os aniversários da família;
- em **Próximos eventos**, no Início.

Cada evento tem o botão **Adicionar à minha agenda**, que gera um arquivo .ics para a agenda do celular.

## Mensagens privadas

A diretoria escreve para um sócio na ficha dele, aba **Mensagens**, ou pelo menu **Mensagens**, que tem a caixa de conversas e a busca de sócio.

No app do sócio:
- o Início mostra o aviso de mensagem nova, com contador;
- o sócio lê e responde em **Mensagens**.

Respostas não lidas aparecem no Painel do Financeiro. Cada conversa só é vista pelo sócio e pela equipe.

## Sala de acolhimento

No app Associados, aba **Acolhimento**, há um cantinho calmo com 7 atividades:

- **Como estou**: figuras de sentimentos e necessidades que aparecem em tela cheia, para mostrar a alguém.
- **Respirar**: respiração guiada.
- **Bolhas**: estourar bolhas.
- **Jogo da memória**.
- **Separar cores**.
- **Pintar**: com carimbos.
- **Piano de cores**: tocar livre ou seguir a música.

Não tem tempo, pontuação negativa nem jeito de perder. Os sons começam desligados. Dentro de uma atividade a barra de navegação some, para a criança não sair sem querer. Nada é enviado ao servidor.

## Lembrar de mim

O login dos dois apps tem **Lembrar de mim**, marcado por padrão. Marcado: o acesso fica salvo no aparelho por 30 dias e o CPF ou usuário já vem preenchido. Desmarcado: o acesso vale por até 12 horas e sai ao fechar o app.

## Importação da planilha

- Ninguém é duplicado. O mesmo CPF atualiza o cadastro (sem CPF, vale o mesmo nome). Pode importar de novo sempre que chegarem respostas novas.
- As pessoas autistas (até 5 por família) viram uma lista com nome e data de nascimento. Quando a data na planilha não é legível, o texto original fica guardado.
- A taxa "R$ 10 / R$ 20 / isento" vira o valor da mensalidade ou a isenção (dependente, diretoria ou outro motivo).
- Cada "PG Abr2026" da coluna *Controle de Contribuição* vira uma mensalidade **paga** daquele mês. A data do pagamento fica como dia 1, porque a planilha não informa o dia. Essas mensalidades **não** entram no caixa. O texto original da coluna aparece na ficha do sócio.

## Publicar na internet

O `render.yaml` publica no Render com um **disco persistente**, que é o plano pago *Starter*. Sem esse disco, o banco SQLite é apagado a cada reinício. Também dá para rodar o servidor num computador da associação (`npm start`). O banco fica no arquivo `data/uppa.db`, ou no caminho definido em `UPPA_DB`. **Faça cópia de segurança desse arquivo.**

## Apps de celular (Android / iOS)

Os dois apps também funcionam como PWA: dá para abrir no navegador do celular e usar *Adicionar à tela inicial*.

**iPhone (App Store):** os apps são compilados na nuvem pelo Codemagic (`codemagic.yaml`), sem precisar de Mac. O passo a passo completo, da conta da Apple ao envio para revisão, está em **[PUBLICAR-APP-STORE.md](PUBLICAR-APP-STORE.md)**. Num Mac com Xcode 26, `npm run app:associados:ios` (ou `app:financeiro:ios`) gera o projeto em `apps/<app>/ios` com ícone, permissões e versão já ajustados (`scripts/preparar-ios.mjs`).

**Android:** com o Capacitor,

```bash
VITE_API_URL=https://endereco-do-servidor VITE_PUBLIC_URL=https://endereco-do-servidor/associados npm run app:associados:android
```

O comando cria `apps/associados/android`, que você abre no Android Studio (antes, instale o pacote `@capacitor/android`). Para o Financeiro, use `app:financeiro:android`. Os identificadores são `br.org.uppa.associados` e `br.org.uppa.financeiro`.

**Convite para avaliar o UPPA Associados** (`apps/associados/src/avaliar.ts` e `Avaliacao.tsx`): só no app instalado; no navegador não aparece. O app conta os dias em que o sócio abriu o app conectado, e no 3º dia, se ele estiver ativo, o convite aparece no Início. Ele nunca aparece junto com o tour, com o "o que há de novo" ou com os parabéns do dia.
- **Android:** aparece a tela "Avalie o UPPA Associados", com o botão que abre a Play Store. "Agora não" convida de novo em 30 dias; "Avaliar" ou "Já avaliei" encerra os convites.
- **iPhone:** aparece o pedido de estrelas da própria Apple, pelo plugin `@capacitor-community/in-app-review`. A regra 5.6.1 da App Store não aceita janela própria pedindo avaliação. Quem decide se o pedido aparece é o iPhone, no máximo 3 vezes por ano; o app repete o pedido a cada 120 dias.
- **A qualquer momento:** Meus dados → Sobre o app → **Avaliar o app** abre a loja já na avaliação.
- **Onde fica guardado:** só no aparelho. Os endereços das lojas ficam em `shared/lojas.js`, junto com os da página `/baixar`.

O convite só chega aos celulares numa versão nova do app nas lojas, porque o plugin é nativo. Publicar o servidor não basta.

**Aviso de versão nova** (`shared/versao.tsx` e `shared/atualizacao.ts`), nos dois apps:
- **No navegador:** o app compara a versão dele com a do servidor (`/api/saude`). Se a do servidor for mais nova, aparece "Saiu a versão X do app" com **Atualizar agora**, que recarrega a página.
- **No app instalado:** quem diz se há versão nova é a própria loja, pelo plugin `@capawesome/capacitor-app-update`, e não o servidor. Isso é necessário porque as telas vêm dentro do app e o servidor muda de versão até em mudanças só do site. O app pergunta à loja ao abrir e ao voltar para ele, no máximo de hora em hora. No iPhone a pergunta é à App Store do Brasil.
- **Botão Atualizar:** no Android, a Play Store atualiza por cima do app (atualização imediata do Google) e o app reinicia já na versão nova; se o Google não permitir, abre a página do app na Play Store. No iPhone, abre a página do app na App Store, pelo número dele em `shared/lojas.js`.
- **Agora não:** o aviso só volta na versão seguinte. Fica guardado no aparelho.
- **Quando não aparece:** app instalado fora da loja, sem internet, ou loja que ainda não mostra a versão nova. A consulta pública da App Store pode levar algumas horas para mostrar uma versão recém-lançada.
- **Cuidado ao mexer:** o objeto do plugin (`AppUpdate`) nunca pode ser o resultado de uma promessa (`.then(m => m.AppUpdate)`). O Capacitor trata o `.then` como chamada ao celular, e o aviso deixa de funcionar sem dar erro na tela.

O aviso de versão nova também só chega aos celulares a partir da versão das lojas que traz o plugin (1.23.0).

Dentro do app instalado, o que seria "baixar arquivo" no navegador (planilha CSV, cópia do banco, evento para a agenda, desenho) abre a opção de compartilhar do celular, de onde dá para salvar em Arquivos ou mandar por WhatsApp. A impressão do crachá só funciona pelo navegador.

## Estrutura

```
server/          API (Express + SQLite nativo do Node)
shared/          código comum: opções do formulário, formulário do sócio, estilo, componentes
apps/financeiro  app da tesouraria (React)
apps/associados  app do sócio (React)
```

## Dados pessoais (LGPD)

O cadastro tem CPF, endereço e informações de saúde (autismo, BPC). Siga estes cuidados:

- Dê acesso ao Financeiro só a quem precisa. Cada pessoa usa o próprio usuário.
- Publique sempre com **HTTPS**.
- O link para divulgar o app aos sócios é `/baixar` (texto em `server/baixar.mjs`): no Android abre a Play Store, no iPhone e no iPad abre a App Store, e no computador mostra os dois botões e um QR Code. Para ver a página no celular sem ir para a loja, use `/baixar?pagina`.
- A política de privacidade fica em `/privacidade` no servidor (texto em `server/privacidade.mjs`). Se o sistema passar a guardar ou compartilhar outros dados, atualize o texto e a data.
- O sócio pode excluir a própria conta em **Meus dados → Excluir minha conta** (exigência da App Store). Isso apaga a ficha, a família, as mensalidades, a foto, os documentos e as mensagens. Os lançamentos do caixa ficam, sem o nome. É o mesmo que "Excluir sócio" no Financeiro.
- A planilha do Google está aberta para "qualquer pessoa com o link". Depois da importação, vale restringir o compartilhamento. Se fizer isso, importe por arquivo CSV (Arquivo → Fazer download → .csv).
