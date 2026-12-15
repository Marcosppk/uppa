// Tela "Avalie o UPPA Associados" (Android) e o botão "Avaliar o app" de Meus dados → Sobre o app (Android e iPhone).
// O texto segue as regras do Google Play: não oferece nada em troca nem pergunta antes se a pessoa gostou do app.
// Quando a tela aparece: avaliar.ts.
import { Logo, Modal } from '@shared/ui';
import { AVALIAR_APPLE, LOJA_PLAY } from '@shared/lojas.js';
import { adiarConvite, conviteFeito, lojaDoApp } from './avaliar';

export function ConviteAvaliacao({ aoFechar }: { aoFechar: () => void }) {
  const agoraNao = () => {
    adiarConvite();
    aoFechar();
  };
  const feito = () => {
    conviteFeito();
    aoFechar();
  };
  return (
    <Modal titulo="Avalie o UPPA Associados" aoFechar={agoraNao}>
      <div className="stack convite-avaliacao">
        <div className="convite-avaliacao-icone" aria-hidden="true">
          <Logo tamanho={72} />
          <span>⭐</span>
        </div>
        <p style={{ margin: 0 }}>
          Você já usa o app há alguns dias. Conte na <b>Play Store</b> o que está achando!
        </p>
        <p className="muted small" style={{ margin: 0 }}>
          Leva menos de um minuto, ajuda outras famílias a encontrarem a UPPA e mostra para a diretoria o que melhorar.
        </p>
        <a className="btn block" href={LOJA_PLAY} target="_blank" rel="noreferrer" onClick={feito}>
          Avaliar na Play Store
        </a>
        <div className="row" style={{ gap: 8, justifyContent: 'center' }}>
          <button className="btn ghost sm" onClick={agoraNao}>
            Agora não
          </button>
          <button className="btn ghost sm" onClick={feito}>
            Já avaliei
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** Meus dados → Sobre o app: abre a loja já na avaliação. Só aparece no app instalado. */
export function BotaoAvaliar() {
  const loja = lojaDoApp();
  if (!loja) return null;
  return (
    <a className="btn sec sm" href={loja === 'ios' ? AVALIAR_APPLE : LOJA_PLAY} target="_blank" rel="noreferrer" onClick={conviteFeito}>
      Avaliar o app
    </a>
  );
}
