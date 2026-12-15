// Endereços do UPPA Associados nas lojas. Usados pela página /baixar (servidor) e pelo convite para avaliar o app.
// O UPPA Financeiro fica de fora dos endereços: é da equipe e tem distribuição restrita nas duas lojas. Dele só entra
// o número na App Store, para o próprio app abrir a página dele quando sair versão nova.

/** Número de cada app na App Store (o "id…" do endereço da loja; no App Store Connect é o "ID da Apple"). */
export const APPLE_ID_ASSOCIADOS = '6842709961';
export const APPLE_ID_FINANCEIRO = '6842710110';

export const LOJA_PLAY = 'https://play.google.com/store/apps/details?id=br.org.uppa.associados';
export const LOJA_APPLE = `https://apps.apple.com/br/app/uppa-associados/id${APPLE_ID_ASSOCIADOS}`;
/** Abre a App Store já na tela de escrever a avaliação: é o jeito que a Apple indica para um botão "Avaliar". */
export const AVALIAR_APPLE = `${LOJA_APPLE}?action=write-review`;
