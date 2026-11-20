import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react';
import { Campo, CampoSenha, Logo, Carregando, Icone } from '@shared/ui';
import { VERSAO } from '@shared/versao';
import { lembrarLogin } from '@shared/lembrar';
import { api, type Usuario } from './api';

const memoria = lembrarLogin('uppa-financeiro');
const RecuperarSenha = lazy(() => import('@shared/RecuperarSenha').then((m) => ({ default: m.RecuperarSenha })));

export function Entrar({ aoEntrar }: { aoEntrar: (u: Usuario) => void }) {
  const [primeiro, setPrimeiro] = useState<boolean | null>(null);
  const [f, setF] = useState({ nome: '', login: memoria.usuario, senha: '' });
  const [lembrar, setLembrar] = useState(memoria.lembrar);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  // Primeiro acesso com a senha padrão: antes de entrar, a pessoa cria a senha dela.
  const [criarSenha, setCriarSenha] = useState(false);
  const [recuperar, setRecuperar] = useState(false);

  useEffect(() => {
    api.get<{ precisa: boolean }>('/admin/setup').then((r) => setPrimeiro(r.precisa)).catch((e) => setErro(e.message));
  }, []);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setOcupado(true);
    try {
      const r = await api.post<{ token: string; trocarSenha?: boolean }>(primeiro ? '/admin/setup' : '/admin/login', { ...f, lembrar });
      api.gravarToken(r.token, lembrar);
      memoria.salvar(lembrar, f.login);
      if (r.trocarSenha) return setCriarSenha(true);
      aoEntrar(await api.get<Usuario>('/admin/me'));
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  if (recuperar)
    return (
      <div className="tela-entrada">
        <div className="cartao-entrada">
          <div className="marca-entrada">
            <Logo tamanho={32} /> UPPA Financeiro
          </div>
          <Suspense fallback={<Carregando />}>
            <RecuperarSenha
              app="financeiro"
              post={api.post}
              identInicial={f.login}
              rotulo="usuário"
              minimo={8}
              campoIdent={(v, mudar) => (
                <Campo rotulo="Usuário">
                  <input className="input" value={v} onChange={(e) => mudar(e.target.value)} required autoComplete="username" autoCapitalize="none" autoFocus />
                </Campo>
              )}
              semEmail={<>Não cadastrou seu e-mail em Ajustes? Peça à presidência ou a um administrador para redefinir sua senha em Ajustes → Pessoas com acesso.</>}
              voltar={
                <button type="button" className="btn ghost sm" style={{ justifySelf: 'start' }} onClick={() => setRecuperar(false)}>
                  <Icone nome="voltar" /> Voltar
                </button>
              }
              aoEntrar={async (t) => {
                api.gravarToken(t, lembrar);
                aoEntrar(await api.get<Usuario>('/admin/me'));
              }}
            />
          </Suspense>
        </div>
      </div>
    );

  if (criarSenha)
    return (
      <div className="tela-entrada">
        <div className="cartao-entrada">
          <div className="marca-entrada">
            <Logo tamanho={32} /> UPPA Financeiro
          </div>
          <CriarSenha
            lembrar={lembrar}
            aoCriar={async () => aoEntrar(await api.get<Usuario>('/admin/me'))}
            aoVoltar={() => {
              api.post('/admin/sair').catch(() => {});
              api.gravarToken(null);
              setF({ ...f, senha: '' });
              setCriarSenha(false);
            }}
          />
        </div>
      </div>
    );

  return (
    <div className="tela-entrada">
      <form className="cartao-entrada" onSubmit={enviar}>
        <div className="marca-entrada">
          <Logo tamanho={32} /> UPPA Financeiro
        </div>
        {memoria.usuario && !primeiro && (
          <span className="pilula" aria-label="Usuário lembrado neste computador">
            <Icone nome="perfil" /> {memoria.usuario}
          </span>
        )}
        <h1>{primeiro ? 'Criar o administrador' : 'Entrar na tesouraria'}</h1>
        <p className="subtitulo">{primeiro ? 'Primeiro acesso: crie o usuário administrador da UPPA.' : 'Sócios, mensalidades, caixa e avisos da UPPA Roraima.'}</p>
        {primeiro === null && !erro && <Carregando />}
        {primeiro && (
          <Campo rotulo="Seu nome">
            <input className="input" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} required autoComplete="name" />
          </Campo>
        )}
        {primeiro !== null && (
          <>
            <Campo rotulo="Usuário">
              <input className="input" value={f.login} onChange={(e) => setF({ ...f, login: e.target.value })} required autoComplete="username" autoCapitalize="none" />
            </Campo>
            <Campo rotulo="Senha" ajuda={primeiro ? 'Pelo menos 8 caracteres.' : undefined}>
              <CampoSenha value={f.senha} onChange={(e) => setF({ ...f, senha: e.target.value })} required autoComplete={primeiro ? 'new-password' : 'current-password'} />
            </Campo>
            <label className="check">
              <input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} />
              <span>
                Lembrar de mim <span className="muted small">(não marque em computador compartilhado)</span>
              </span>
            </label>
          </>
        )}
        {erro && <div className="alert bad">{erro}</div>}
        {primeiro !== null && (
          <button className="btn block" disabled={ocupado}>
            {primeiro ? 'Criar administrador e entrar' : 'Entrar'}
          </button>
        )}
        {primeiro === false && (
          <button type="button" className="link-entrada" onClick={() => setRecuperar(true)}>
            Esqueci minha senha
          </button>
        )}
      </form>
      <footer className="rodape-entrada">
        <span>UPPA Roraima — União de Pais e Pessoas Autistas</span>
        <span>Acesso restrito à diretoria e à tesouraria</span>
        <span>Versão {VERSAO}</span>
      </footer>
    </div>
  );
}

/** Troca obrigatória da senha padrão no primeiro acesso. */
function CriarSenha({ lembrar, aoCriar, aoVoltar }: { lembrar: boolean; aoCriar: () => Promise<void>; aoVoltar: () => void }) {
  const [f, setF] = useState({ nova: '', repetir: '' });
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    if (f.nova !== f.repetir) return setErro('As duas senhas não são iguais.');
    setOcupado(true);
    try {
      await api.post('/admin/definir-senha', { nova: f.nova, lembrar });
      await aoCriar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <form className="stack" onSubmit={enviar}>
      <h1>Crie sua senha</h1>
      <p className="subtitulo">Bem-vindo(a)! Por segurança, troque a senha padrão por uma senha só sua. Você vai usá-la com o seu usuário nas próximas vezes.</p>
      <Campo rotulo="Nova senha" ajuda="Pelo menos 8 caracteres, diferente de 12345678.">
        <CampoSenha value={f.nova} onChange={(e) => setF({ ...f, nova: e.target.value })} required autoComplete="new-password" autoFocus />
      </Campo>
      <Campo rotulo="Repita a nova senha">
        <CampoSenha value={f.repetir} onChange={(e) => setF({ ...f, repetir: e.target.value })} required autoComplete="new-password" />
      </Campo>
      {erro && <div className="alert bad">{erro}</div>}
      <button className="btn block" disabled={ocupado}>
        Salvar senha e entrar
      </button>
      <button type="button" className="btn ghost block" onClick={aoVoltar}>
        Voltar
      </button>
    </form>
  );
}
