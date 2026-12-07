# Sistema de Ordens de Serviço e Relatórios Técnicos (OS Campo)

Aplicação web responsiva (PWA) para gestão de atendimentos técnicos em lojas e unidades comerciais, substituindo relatórios em papel por registros digitais com checklist dinâmico, controle de materiais, evidências fotográficas (Antes/Depois), assinatura digital e painel administrativo.

## Tecnologias Utilizadas
- **Frontend:** React 18 + TypeScript + Vite + Tailwind CSS + Lucide Icons
- **Backend & Banco de Dados:** Supabase (PostgreSQL, Auth, Storage e Row Level Security)
- **PWA / Offline:** Suporte a rascunho automático local (`localStorage`) contra quedas de sinal

---

## Como Configurar e Rodar o Projeto

### 1. Configurar o Supabase (Banco de Dados e Storage)
1. Crie uma conta gratuita em [supabase.com](https://supabase.com) e crie um novo projeto.
2. No menu lateral do Supabase, acesse **SQL Editor**, cole todo o conteúdo do arquivo `supabase/schema.sql` e clique em **Run**.
3. Acesse **Authentication -> Users** e crie os usuários iniciais (ex.: e-mail da gestora e dos técnicos).
4. Após criar os usuários no Auth, atualize o perfil da gestora para `'admin'` no **SQL Editor**:
   ```sql
   UPDATE public.perfis SET role = 'admin', nome = 'Gestora Admin' WHERE email = 'email-da-gestora@exemplo.com';
   ```

### 2. Configurar o Frontend Localmente
1. Extraia este ZIP e abra a pasta no **VS Code**.
2. Renomeie o arquivo `.env.example` para `.env.local` (ou crie um novo `.env.local`).
3. Preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` com as chaves encontradas em **Project Settings -> API** no seu painel do Supabase.
4. Instale as dependências e inicie o servidor de desenvolvimento:
   ```bash
   npm install
   npm run dev
   ```

### 3. Publicar Online (Vercel / Netlify)
1. Suba esta pasta para um repositório no GitHub.
2. Importe o repositório na [Vercel](https://vercel.com) ou [Netlify](https://netlify.com).
3. Adicione as mesmas variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` nas configurações de ambiente do deploy.
4. Acesse o link gerado pelo celular e clique em **"Adicionar à tela inicial"** para instalar como aplicativo.
