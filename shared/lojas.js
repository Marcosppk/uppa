// Endereços do UPPA Associados nas lojas. Usados pela página /baixar (servidor) e pelo convite para avaliar o app.
// O UPPA Financeiro fica de fora: é da equipe e tem distribuição restrita nas duas lojas.

export const LOJA_PLAY = 'https://play.google.com/store/apps/details?id=br.org.uppa.associados';
export const LOJA_APPLE = 'https://apps.apple.com/br/app/uppa-associados/id6842709961';
/** Abre a App Store já na tela de escrever a avaliação: é o jeito que a Apple indica para um botão "Avaliar". */
export const AVALIAR_APPLE = `${LOJA_APPLE}?action=write-review`;
