import type { Metadata } from "next";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";
import { APP_NAME } from "@/lib/brand";
import { getEnv } from "@/lib/env";

export const metadata: Metadata = { title: "Privacidade" };

/**
 * Template privacy policy covering the disclosures required by the YouTube API Services
 * policies and the Spotify Developer Policy. Review with legal counsel before launch.
 */
export default function PrivacyPage() {
  const retention = getEnv().DATA_RETENTION_DAYS;
  return (
    <>
      <SiteHeader signedIn={false} />
      <main id="main" className="px-4 py-16 sm:px-6">
        <article className="mx-auto max-w-2xl space-y-6 text-[15px] leading-relaxed text-muted [&_a]:text-foreground [&_a]:underline [&_h2]:mt-10 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-foreground">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">Política de privacidade</h1>
          <p>
            O {APP_NAME} ajuda você a copiar e sincronizar playlists entre serviços de música. Esta página explica o que acessamos, por quê e como você mantém o controle.
          </p>

          <h2>O que acessamos</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Informações básicas de perfil (nome de exibição, foto e e-mail, quando a plataforma fornece).</li>
            <li>Suas playlists e as faixas delas nas plataformas que você conecta, além da permissão para criar playlists e adicionar ou remover faixas em seu nome.</li>
            <li>Tokens OAuth de acesso e de renovação, guardados com criptografia (AES-256-GCM) e nunca expostos ao seu navegador.</li>
          </ul>
          <p>Nunca pedimos, recebemos ou guardamos suas senhas das plataformas.</p>

          <h2>Como usamos</h2>
          <p>
            Apenas para executar as migrações e sincronizações que você solicita: ler as playlists de origem, encontrar as faixas correspondentes na plataforma de destino e atualizar a playlist de destino. Não vendemos dados, não exibimos anúncios e não criamos perfis.
          </p>

          <h2>Serviços de API do YouTube</h2>
          <p>
            O {APP_NAME} usa os Serviços de API do YouTube. Ao conectar uma conta Google, você concorda com os{" "}
            <a href="https://www.youtube.com/t/terms" rel="noreferrer">Termos de Serviço do YouTube</a>, e seus dados também estão sujeitos à{" "}
            <a href="https://policies.google.com/privacy" rel="noreferrer">Política de Privacidade do Google</a>. Você pode revogar o acesso a qualquer momento nas{" "}
            <a href="https://myaccount.google.com/permissions" rel="noreferrer">configurações de segurança do Google</a>.
          </p>

          <h2>Spotify</h2>
          <p>
            Você pode remover o acesso do {APP_NAME} a qualquer momento na <a href="https://www.spotify.com/account/apps/" rel="noreferrer">página de apps da sua conta Spotify</a>. Conteúdo do Spotify nunca é usado para treinar ou alimentar modelos de IA.
          </p>

          <h2>Retenção e exclusão</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Dados obtidos do YouTube são mantidos por no máximo {retention} dias e depois atualizados ou apagados.</li>
            <li>Desconectar uma plataforma apaga os tokens e os dados obtidos por ela, incluindo sincronizações e detalhes de migração relacionados. Excluir sua conta remove tudo.</li>
            <li>Se você revogar o acesso diretamente na plataforma, os dados relacionados são apagados em até 7 dias após detectarmos a revogação.</li>
          </ul>

          <h2>IA</h2>
          <p>
            A correspondência de faixas é determinística por padrão. Se você ativar a assistência de IA, apenas metadados mínimos (título, artistas, álbum e duração) podem ser enviados ao provedor configurado, e nunca dados de plataformas cujos termos proíbem.
          </p>

          <h2>Cookies</h2>
          <p>Usamos apenas cookies estritamente necessários: um cookie de sessão e um cookie de curta duração que protege o fluxo de login. Não há cookies de rastreamento de terceiros.</p>

          <h2>Contato</h2>
          <p>Dúvidas ou pedidos de exclusão: privacidade@seu-dominio.example (substitua antes do lançamento).</p>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
