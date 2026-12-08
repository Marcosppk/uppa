# Publicar os apps da UPPA na Play Store (Android)

- **UPPA Associados** (`br.org.uppa.associados`) fica público na Play Store.
- **UPPA Financeiro** (`br.org.uppa.financeiro`) fica só no **teste interno**. Ele não aparece na busca: só instala quem
  estiver na lista de e-mails da equipe e abrir o link. Isso equivale ao "app não listado" da Apple.

A conta de desenvolvedor do Google é a do Marcos, criada em 2010. A regra dos 12 testadores por 14 dias vale só para
contas pessoais criadas depois de novembro de 2023, então o Associados pode ir direto para produção.

**Credenciais:** a chave de envio (`.jks`) e as senhas dela nunca entram no repositório nem em mensagens.

## O que já está pronto no código

- `scripts/preparar-android.mjs` cria o projeto Android a cada compilação e faz o seguinte:
  - coloca o ícone e a tela de abertura;
  - define a versão e o número do build;
  - liga a assinatura.
- `codemagic.yaml` tem os fluxos **"Android — UPPA Associados"** e **"Android — UPPA Financeiro"**, que geram o `.aab`
  assinado.
- `assets/loja-play/<app>/` tem as imagens da ficha da loja, todas com dados fictícios:
  - ícone 512 × 512;
  - destaque 1024 × 500;
  - 6 fotos de tela 1082 × 1922.
- Câmera e anexos:
  - O app não pede permissão de câmera nem de microfone.
  - No Android, "tirar foto" abre o app de câmera do próprio sistema, que não precisa dessas permissões.
  - Por isso, o travamento que a Apple viu no iPad não acontece aqui.
- Exclusão de conta sem o app: a página `https://uppa.concordy.dev.br/suporte#excluir-conta` explica como pedir por e-mail.
  O Google exige esse endereço.
- Número do build: sai da versão e do número da compilação na Codemagic. Exemplo: a 1.19.3 na compilação 4 vira
  **1190304**. O número só aumenta, como o Google exige.

## 1. Chave de envio (uma vez só)

No PowerShell, rode o comando abaixo. Ele pede uma senha: escolha uma forte e guarde-a num lugar seguro. Sem essa chave e
essa senha, não dá para enviar versões novas, a não ser pedindo ao Google para trocar a chave.

```powershell
& "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v -keystore "$env:USERPROFILE\Documents\uppa-upload.jks" -alias uppa -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=UPPA Roraima, O=UPPA, C=BR"
```

Guarde uma cópia do arquivo `Documentos\uppa-upload.jks` fora do computador, num pendrive ou na nuvem pessoal.

## 2. Codemagic

1. Em https://codemagic.io, clique em **Teams → (sua equipe) → codemagic.yaml settings → Code signing identities →
   Android keystores → Add keystore**.
2. Preencha os campos:
   - **Keystore file:** o `uppa-upload.jks`;
   - **Keystore password:** a senha que você escolheu;
   - **Key alias:** `uppa`;
   - **Key password:** a mesma senha;
   - **Reference name:** `uppa_upload`. Precisa ser igual ao `codemagic.yaml`.
3. O GitHub precisa ter a versão do código com os fluxos Android.
4. No app **uppa**, clique em **Start new build** e escolha o fluxo **Android — UPPA Associados**. Quando terminar, baixe o
   `.aab` na lista de artefatos. Faça o mesmo com **Android — UPPA Financeiro**.

## 3. Criar os apps no Play Console

Em https://play.google.com/console, clique em **Criar app**. Faça uma vez para cada app:

| | Associados | Financeiro |
|---|---|---|
| Nome | UPPA Associados | UPPA Financeiro |
| Idioma padrão | Português (Brasil) | Português (Brasil) |
| App ou jogo | App | App |
| Gratuito ou pago | Gratuito | Gratuito |

## 4. Conteúdo do app (Painel → "Configure seu app")

Responda igual nos dois apps, com as diferenças indicadas.

- **Política de privacidade:** `https://uppa.concordy.dev.br/privacidade`
- **Acesso ao app:** "Todas ou algumas funcionalidades são restritas". Adicione as instruções:
  - **Associados:** nome de usuário `52998224725` (CPF), senha `UppaTeste2026`. É a mesma conta de teste usada pela
    Apple.
  - **Financeiro:** usuário `revisor.apple`, senha `UppaTeste2026`.
- **Anúncios:** não contém anúncios.
- **Classificação do conteúdo:**
  - Categoria: **Todos os outros tipos de apps**.
  - Violência, sexo, linguagem, drogas, apostas e conteúdo de terror: **não** em tudo.
  - **Usuários podem interagir:** sim. Há mensagens entre o sócio e a diretoria.
  - **Compartilha a localização:** não.
  - **Compras digitais:** não.
- **Público-alvo:** **18 anos ou mais**. O app é para os sócios, que são pais e adultos.
- **App de notícias:** não.
- **Apps de saúde:** nenhum recurso de saúde. O app só guarda laudos que o sócio envia para a associação.
- **Recursos financeiros:** "Meu app não oferece recursos financeiros". A mensalidade é paga por Pix no app do banco.
- **App governamental:** não.
- **Segurança dos dados:**
  - Coleta dados: **sim**.
  - Criptografados em trânsito: **sim**.
  - O usuário pode pedir a exclusão: **sim**.
  - Endereço para exclusão: `https://uppa.concordy.dev.br/suporte#excluir-conta`
  - Tipos de dados. Para todos, marque **coletado**, **não compartilhado**, **obrigatório** e finalidade **Funcionalidade do
    app** (e **Gerenciamento da conta** onde aparecer):
    - Informações pessoais: nome, e-mail, endereço, telefone, outras informações (CPF, data de nascimento);
    - Informações financeiras: histórico de compras (mensalidades pagas), outras informações financeiras (renda familiar
      da ficha);
    - Saúde e condicionamento físico: informações de saúde (laudos);
    - Fotos e vídeos: fotos (foto do perfil e documentos);
    - Arquivos e documentos (laudos em PDF);
    - Mensagens: outras mensagens no app.

## 5. Ficha da loja (Crescer → Presença na loja → Versão principal da página)

**UPPA Associados**

- **Nome:** `UPPA Associados`
- **Descrição curta** (até 80 caracteres): `A carteirinha, as mensalidades e os avisos da UPPA Roraima no seu celular.`
- **Descrição completa:**

  ```
  O app oficial dos sócios da UPPA Roraima — União de Pais e Pessoas Autistas.

  • Carteirinha digital com foto e QR Code de verificação.
  • Mensalidades: veja o que está em aberto e pague por Pix (QR Code ou copia e cola).
  • Avisos, eventos e o calendário da causa autista, com os aniversários da família.
  • Mensagens diretas com a diretoria.
  • Envie laudos e documentos pela câmera ou em PDF.
  • Sala de acolhimento: atividades calmas para crianças e adultos, como respiração, bolhas, pintura e memória.
  • Acessibilidade: letras maiores, alto contraste, menos animações e tema escuro.

  Ainda não é sócio? Faça a sua inscrição pelo próprio app.
  ```

- **Ícone:** `assets/loja-play/associados/icone-512.png`
- **Recurso gráfico (destaque):** `assets/loja-play/associados/destaque-1024x500.png`
- **Capturas de tela do telefone:** as 6 de `assets/loja-play/associados/`, na ordem dos números.
- **Categoria** (em Configurações da loja): **Estilo de vida**. **E-mail de contato:** o da associação. **Site:**
  `https://uppa.concordy.dev.br/suporte`

**UPPA Financeiro**

- **Descrição curta:** `Gestão interna da UPPA Roraima: sócios, mensalidades e caixa.`
- **Descrição completa:** `App interno da equipe da UPPA Roraima (diretoria e tesouraria): cadastro de sócios,
  mensalidades, caixa, avisos e crachá de identificação. Uso restrito a pessoas autorizadas pela associação.`
- Imagens em `assets/loja-play/financeiro/`. **Categoria:** **Empresa**.

## 6. Enviar o UPPA Associados para produção

1. Abra **Testar e lançar → Produção → Países/regiões** e adicione o **Brasil**, ou todos os países.
2. Clique em **Criar nova versão** e aceite a **Assinatura de apps do Google Play**. O Google guarda a chave final, e a
   sua fica só como chave de envio.
3. Envie o `.aab` do Associados. Nas notas da versão, escreva: `Primeira versão do app dos sócios da UPPA Roraima.`
4. Clique em **Avançar → Salvar → Enviar para revisão**. A análise costuma levar de algumas horas a alguns dias, e a
   resposta chega por e-mail.

> **O servidor precisa estar ligado** durante a análise, como na Apple.

## 7. UPPA Financeiro só para a equipe (teste interno)

1. Abra **Testar e lançar → Testes → Teste interno → Testadores** e crie uma lista, por exemplo "Equipe UPPA".
2. Adicione os e-mails das contas Google da equipe, até 100 pessoas.
3. Clique em **Criar nova versão**, envie o `.aab` do Financeiro e clique em **Salvar → Publicar** na faixa de teste
   interno. Essa faixa não passa pela análise demorada.
4. Copie o **link de participação** e mande para a equipe. Cada pessoa abre o link com a conta Google da lista, aceita e
   instala pela Play Store.
5. Para incluir alguém depois, acrescente o e-mail na lista. Não é preciso enviar outra versão.

Não envie o Financeiro para produção: lá ele ficaria público na busca.

## 8. Versões novas

1. Mude a versão no `package.json`, mande o código para o GitHub e rode o fluxo Android do app na Codemagic.
2. No Play Console, crie uma nova versão na mesma faixa:
   - **Produção** para o Associados;
   - **Teste interno** para o Financeiro.
3. Envie o `.aab`.

## Problemas comuns

- **"O código de versão já foi usado":** rode o fluxo de novo na Codemagic. O número da compilação aumenta sozinho.
- **"O app foi assinado com a chave errada":** o `.aab` precisa sair da Codemagic com a chave `uppa_upload`. Se a chave se
  perder, peça a troca em **Configuração → Integridade do app → Assinatura de apps → Solicitar redefinição da chave de
  envio**.
- **Recusa por "acesso ao app":** confira se a conta de teste ainda existe e se o servidor estava no ar.
