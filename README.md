# Gestão — Fase 1 (Fundação)

Sistema de gestão operacional e financeira para bares e restaurantes. Esta fase entrega: cadastro, login, confirmação de e-mail, recuperar senha, onboarding, várias empresas por conta, funções (Proprietário, Gerente, Financeiro, Estoque), convites, dados da empresa, categorias ligadas à DRE, perfil, notificações e registro de ações.

## Estrutura

```
gestao-app/
├── api/                  ← funções da Vercel (backend)
│   ├── _lib/             ← banco, sessão, e-mail e utilidades
│   ├── auth.js           ← cadastro, login, senha, sessões
│   ├── companies.js      ← empresas
│   ├── members.js        ← equipe e convites
│   ├── categories.js     ← categorias
│   ├── profile.js        ← perfil e notificações
│   ├── file.js           ← logotipos e fotos
│   └── status.js         ← checagem do banco
├── public/
├── src/
│   ├── App.jsx           ← rotas, menu e sessão
│   ├── AuthPages.jsx     ← entrar, criar conta, senha, convite
│   ├── Onboarding.jsx
│   ├── Dashboard.jsx
│   ├── Settings.jsx      ← empresa, usuários e categorias
│   ├── Profile.jsx
│   ├── ui.jsx  api.js  shared.js  theme.js  main.jsx
├── tests/
├── index.html
├── package.json
├── vercel.json
└── vite.config.js
```

## Deploy na Vercel

1. Suba esta pasta para um repositório novo no GitHub.
2. Na Vercel: **Add New → Project**, importe o repositório. O preset é detectado como **Vite**. Clique em **Deploy**.
3. No projeto: **Storage → Create Database → Neon (Postgres)** → conecte ao projeto.
4. **Deployments → ⋯ → Redeploy**.

As tabelas são criadas sozinhas no primeiro acesso. Não precisa de mais nenhuma variável.

### E-mail (opcional)

Sem e-mail configurado, a conta é criada sem confirmação e o convite gera um link para copiar. Para enviar e-mails (confirmação, convites, recuperar senha), crie uma conta no [Resend](https://resend.com) e adicione em **Settings → Environment Variables**:

- `RESEND_API_KEY`
- `EMAIL_FROM` — ex.: `Gestão <nao-responda@seudominio.com.br>`

## Rodar no computador

```bash
npm install
cp .env.example .env   # coloque a DATABASE_URL
npm run dev            # http://localhost:3000
npm test
```
