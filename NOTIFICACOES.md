# Notificações no celular (push)

Os apps instalados (Android e iPhone) recebem notificações. No navegador, não.

| Quando | Quem recebe | Ao tocar, abre |
|---|---|---|
| Aviso novo publicado (ou a campanha do mês) | todos os sócios ativos | Início |
| A diretoria escreve para o sócio | aquele sócio | Mensagens |
| Mensalidade do mês em aberto: 3 dias antes do vencimento e depois dele | o sócio (uma vez cada, a partir das 9h) | Mensalidades |
| Sócio manda mensagem | a equipe (app Financeiro) | a conversa na ficha do sócio |
| Inscrição nova | presidência, diretoria e administradores | Sócios pendentes |

O texto das mensagens nunca aparece na notificação, só abrindo o app. Quem sai da conta deixa de receber na hora.

O Android recebe pelo **Firebase** (Google). O iPhone recebe direto pela **Apple**, sem o Firebase. As duas chaves ficam guardadas no servidor. Para colocá-las: app Financeiro → **Ajustes → Notificações no celular** (só administradores).

---

## 1. Firebase: criar o projeto (uma vez só)

1. Entre em <https://console.firebase.google.com> com a conta Google da UPPA. Clique em **Criar um projeto** e dê o nome `UPPA`. O Google Analytics pode ficar desligado.
2. No projeto, clique em **Adicionar app → Android** duas vezes, uma para cada app:
   - pacote `br.org.uppa.associados`, apelido "UPPA Associados";
   - pacote `br.org.uppa.financeiro`, apelido "UPPA Financeiro".

   O "SHA-1" não é preciso. Pule as etapas do SDK: o código já está pronto.
3. Em **Configurações do projeto → Geral**, baixe o `google-services.json`. Um arquivo só serve para os dois apps, mas baixe-o depois de adicionar os dois.
4. Salve o arquivo em `assets/android/google-services.json`.
   - Ele vai dentro do app e não é segredo: pode ir para o git, e assim a Codemagic também o usa.
   - Outro caminho é a variável `GOOGLE_SERVICES_JSON` na Codemagic, com o conteúdo do arquivo.
   - Sem esse arquivo a versão assinada **não é gerada**. É de propósito: sem ele, o app fecharia ao entrar na conta.

## 2. Firebase: chave do servidor

1. Em **Configurações do projeto → Contas de serviço**, clique em **Gerar nova chave privada**. Baixa um arquivo `.json`.
2. No app Financeiro, abra **Ajustes → Notificações no celular → Chave da conta de serviço**, escolha esse arquivo e clique em **Salvar**.
3. Depois de salvar, **apague o arquivo baixado**. Ele é a senha do envio: não vai para o git nem para e-mail.

## 3. Apple (iPhone), para a próxima versão do iOS

1. Em <https://developer.apple.com/account> abra **Certificates, IDs & Profiles → Identifiers**. Abra `br.org.uppa.associados`, marque **Push Notifications** e clique em **Save**. Faça o mesmo em `br.org.uppa.financeiro`.
2. Em **Keys → +**, crie a chave:
   - nome "UPPA Push";
   - marque **Apple Push Notifications service (APNs)**;
   - ambiente **Production** (ou "Sandbox & Production");
   - clique em **Register** e em **Download**. O `.p8` só pode ser baixado **uma vez**.
3. Anote os dois códigos:
   - o **Key ID**, que aparece ao lado da chave;
   - o **Team ID**, em **Membership details**.
4. Em **Ajustes → Notificações no celular**, envie o `.p8` e preencha o Key ID e o Team ID. Clique em **Salvar** e apague o `.p8` baixado.
5. A variável `VITE_PUSH_IOS` = `1` já está no `codemagic.yaml` desde 08/12/2026, depois do passo 1.
   - Ela liga o pedido de permissão no iPhone e o "aps-environment" do projeto Xcode.
   - **Nunca ligue a variável sem o passo 1**: sem a marca de Push Notifications no identificador, a assinatura falha.
   - Ligar o Push invalida os perfis de assinatura antigos. Antes da próxima compilação, refaça os perfis na Codemagic (Code signing identities → iOS provisioning profiles → buscar/gerar de novo os dois `br.org.uppa.*`).
   - A chave criada em 08/12/2026 é "UPPA Push": Sandbox & Production, Team Scoped (serve para os dois apps).

## 4. Conferir

1. Instale o app (pela Play ou pelo TestFlight). Entre com a sua conta e toque em **Permitir** quando o app pedir as notificações.
2. No app Financeiro, abra **Ajustes → Notificações no celular** e clique em **Enviar teste para mim**. A tela mostra, para cada celular seu, se a notificação foi ou o que faltou.
3. "Celulares registrados agora" conta os aparelhos de sócios e da equipe que estão com a conta aberta.

## 5. Lojas

- **Play Console → Conteúdo do app → Segurança dos dados**: acrescente **Dispositivo ou outros IDs**, "Coletado", só para **Funcionalidade do app**, não compartilhado. É o endereço de push do aparelho.
- **App Store Connect**: o endereço de push não é rastreamento. Confira a seção de privacidade ao enviar a versão com notificações.

## Problemas comuns

- **"falta a chave do Firebase em Ajustes"** ou **"falta a chave da Apple em Ajustes"**: o passo 2 ou o passo 3 não foi feito.
- **"Nenhum celular seu está registrado"**: entre no app Financeiro instalado no celular e permita as notificações. No navegador não há push.
- **O Android não mostra nada**: em Configurações do celular → Apps → UPPA → Notificações, o canal "Avisos da UPPA" precisa estar ligado.
- **Lembrete de mensalidade**: o dia do vencimento fica em Ajustes (padrão: dia 10). Só recebe quem tem a mensalidade do mês em aberto e o app instalado com a conta aberta.
