// "Esqueci minha senha" (igual nos dois apps): 1) CPF ou usuário → código de 6 números no e-mail;
// 2) código + senha nova → já entra no app. A tela nunca diz se o CPF/usuário existe.
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Campo, CampoSenha, Icone } from './ui';

type Post = <T>(caminho: string, corpo: unknown) => Promise<T>;

export function RecuperarSenha({
  app,
  post,
  identInicial = '',
  rotulo,
  campoIdent,
  minimo,
  semEmail,
  voltar,
  aoEntrar,
}: {
  app: 'associados' | 'financeiro';
  post: Post;
  identInicial?: string;
  rotulo: string;
  /** Campo do CPF ou do usuário (recebe o valor e o setter). */
  campoIdent: (valor: string, mudar: (v: string) => void) => ReactNode;
  minimo: number;
  /** Texto para quem não tem e-mail no cadastro. */
  semEmail: ReactNode;
  voltar: ReactNode;
  aoEntrar: (token: string) => void;
}) {
  const [etapa, setEtapa] = useState<'pedir' | 'codigo'>('pedir');
  const [ident, setIdent] = useState(identInicial);
  const [f, setF] = useState({ codigo: '', nova: '', repetir: '' });
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [espera, setEspera] = useState(0); // segundos até poder pedir outro código

  useEffect(() => {
    if (espera <= 0) return;
    const t = setTimeout(() => setEspera(espera - 1), 1000);
    return () => clearTimeout(t);
  }, [espera]);

  const rodar = async (fn: () => Promise<void>) => {
    setErro('');
    setOcupado(true);
    try {
      await fn();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  const pedir = (e?: FormEvent) => {
    e?.preventDefault();
    rodar(async () => {
      await post('/publico/recuperar/pedir', { app, ident });
      setEtapa('codigo');
      setEspera(60);
    });
  };

  const trocar = (e: FormEvent) => {
    e.preventDefault();
    if (f.nova !== f.repetir) return setErro('As duas senhas não são iguais.');
    rodar(async () => {
      const r = await post<{ token: string }>('/publico/recuperar/trocar', { app, ident, codigo: f.codigo, nova: f.nova });
      aoEntrar(r.token);
    });
  };

  if (etapa === 'pedir')
    return (
      <form className="stack" onSubmit={pedir}>
        {voltar}
        <h1>Esqueci minha senha</h1>
        <p className="subtitulo">Digite o seu {rotulo}. Vamos mandar um código de 6 números para o e-mail do seu cadastro.</p>
        {campoIdent(ident, setIdent)}
        {erro && <div className="alert bad">{erro}</div>}
        <button className="btn block" disabled={ocupado}>
          Enviar código
        </button>
        <p className="muted small" style={{ margin: 0 }}>
          {semEmail}
        </p>
      </form>
    );

  return (
    <form className="stack" onSubmit={trocar}>
      <button type="button" className="btn ghost sm" style={{ justifySelf: 'start' }} onClick={() => setEtapa('pedir')}>
        <Icone nome="voltar" /> Voltar
      </button>
      <h1>Digite o código</h1>
      <div className="alert info">
        Se o {rotulo} tiver cadastro com e-mail, o código já foi enviado. Ele vale por <b>15 minutos</b>. Não chegou? Confira a caixa de <b>spam</b> ou <b>lixo eletrônico</b>.
      </div>
      <Campo rotulo="Código de 6 números">
        <input
          className="input codigo-recuperar"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          value={f.codigo}
          onChange={(e) => setF({ ...f, codigo: e.target.value.replace(/\D/g, '').slice(0, 6) })}
          required
          autoFocus
          placeholder="000000"
        />
      </Campo>
      <Campo rotulo="Senha nova" ajuda={`Pelo menos ${minimo} caracteres, diferente de 12345678.`}>
        <CampoSenha value={f.nova} onChange={(e) => setF({ ...f, nova: e.target.value })} required minLength={minimo} autoComplete="new-password" />
      </Campo>
      <Campo rotulo="Repita a senha nova">
        <CampoSenha value={f.repetir} onChange={(e) => setF({ ...f, repetir: e.target.value })} required autoComplete="new-password" />
      </Campo>
      {erro && <div className="alert bad">{erro}</div>}
      <button className="btn block" disabled={ocupado || f.codigo.length !== 6}>
        Salvar senha nova e entrar
      </button>
      <button type="button" className="btn ghost block" disabled={ocupado || espera > 0} onClick={() => pedir()}>
        {espera > 0 ? `Pedir outro código (em ${espera}s)` : 'Pedir outro código'}
      </button>
      <p className="muted small" style={{ margin: 0 }}>
        {semEmail}
      </p>
    </form>
  );
}
