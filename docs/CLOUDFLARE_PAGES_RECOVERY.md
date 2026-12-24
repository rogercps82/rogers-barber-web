# Hospedagem web da Roger's Barber — Cloudflare Pages

## Configuração do projeto

- Framework preset: Vite
- Production branch: `feat/https-password-recovery-cloudflare` durante a validação (depois usar a branch principal aprovada)
- Build command: `npm install && npm install --no-save @capacitor/core@7 @capacitor/app@7 && npm run build`
- Build output directory: `dist`
- Root directory: `/`

## Variáveis de ambiente

Cadastrar no painel Cloudflare Pages, em Settings → Environment variables, para Production e Preview:

- `VITE_SUPABASE_URL`: URL HTTPS do projeto Supabase.
- `VITE_SUPABASE_PUBLISHABLE_KEY`: chave pública/publishable do projeto.

Nunca cadastrar `service_role`, senha do banco ou segredo privado no frontend.

## URL de recuperação

Depois do primeiro deploy, o endereço será semelhante a:

`https://NOME-DO-PROJETO.pages.dev/auth/recovery`

Adicionar a URL exata no Supabase Dashboard → Authentication → URL Configuration → Redirect URLs. Manter a URL nativa `com.rogersbarber.app://auth/recovery` enquanto o APK antigo ainda precisar dela.

O arquivo `public/_redirects` mantém as rotas da SPA funcionando no Cloudflare Pages.

## Validação

1. Abrir o domínio HTTPS e confirmar que a página carrega.
2. Solicitar um e-mail de recuperação somente depois de confirmar o deploy e a Redirect URL.
3. Abrir o link no navegador e confirmar a tela de definição de nova senha.
4. Confirmar a entrada no APK com a nova senha.

A hospedagem não altera tabelas, usuários, funções, políticas RLS ou credenciais do Supabase.
