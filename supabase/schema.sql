-- ============================================================================
-- SCHEMA COMPLETO DO SISTEMA DE ORDENS DE SERVIÇO (OS CAMPO)
-- Execute este script no SQL Editor do Supabase
-- ============================================================================

-- 1. EXTENSÕES
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 2. TABELA DE PERFIS (Vinculada ao Supabase Auth)
CREATE TABLE IF NOT EXISTS public.perfis (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  email TEXT NOT NULL,
  telefone TEXT,
  role TEXT NOT NULL DEFAULT 'tecnico' CHECK (role IN ('admin', 'tecnico')),
  ativo BOOLEAN NOT NULL DEFAULT true,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Trigger para criar perfil automaticamente ao cadastrar usuário no Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.perfis (id, nome, email, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'nome', split_part(NEW.email, '@', 1)),
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'role', 'tecnico')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. TABELA DE LOJAS / UNIDADES
CREATE TABLE IF NOT EXISTS public.lojas (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  nome TEXT NOT NULL,
  razao_social TEXT,
  codigo_ou_cnpj TEXT,
  cnpj_cpf TEXT,
  endereco TEXT NOT NULL,
  telefone TEXT,
  contato_local TEXT,
  email_contato TEXT,
  observacoes TEXT,
  criado_por UUID REFERENCES public.perfis(id),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.lojas
  ADD COLUMN IF NOT EXISTS razao_social TEXT,
  ADD COLUMN IF NOT EXISTS cnpj_cpf TEXT,
  ADD COLUMN IF NOT EXISTS telefone TEXT,
  ADD COLUMN IF NOT EXISTS email_contato TEXT,
  ADD COLUMN IF NOT EXISTS observacoes TEXT;

-- 3.1 SETORES DA LOJA
CREATE TABLE IF NOT EXISTS public.loja_setores (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  loja_id UUID NOT NULL REFERENCES public.lojas(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  descricao TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3.2 APARELHOS MEMORIZADOS POR LOJA (com histórico e notas de corretiva/limpeza)
CREATE TABLE IF NOT EXISTS public.loja_aparelhos (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  loja_id UUID NOT NULL REFERENCES public.lojas(id) ON DELETE CASCADE,
  setor_id UUID REFERENCES public.loja_setores(id) ON DELETE SET NULL,
  nome TEXT NOT NULL,
  marca_modelo TEXT,
  potencia_btus TEXT,
  quantidade INTEGER NOT NULL DEFAULT 1,
  numero_serie TEXT,
  observacoes TEXT,
  ultima_manutencao_em TIMESTAMPTZ,
  ultimo_tipo_servico TEXT CHECK (ultimo_tipo_servico IN ('instalacao', 'limpeza', 'corretiva', 'alteracao')),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3.3 CATÁLOGO GLOBAL DE MODELOS MEMORIZADOS (reaproveitável entre lojas)
CREATE TABLE IF NOT EXISTS public.aparelhos_catalogo (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  nome TEXT NOT NULL,
  marca_modelo TEXT,
  potencia_btus TEXT,
  observacoes_padrao TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_aparelhos_catalogo_unico
  ON public.aparelhos_catalogo (
    LOWER(TRIM(nome)),
    COALESCE(LOWER(TRIM(marca_modelo)), ''),
    COALESCE(LOWER(TRIM(potencia_btus)), '')
  );

-- 4. TABELA DE CHECKLISTS CONFIGURÁVEIS PELA GESTORA
CREATE TABLE IF NOT EXISTS public.checklist_templates (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tipo_servico TEXT NOT NULL CHECK (tipo_servico IN ('instalacao', 'limpeza', 'corretiva', 'alteracao')),
  descricao_item TEXT NOT NULL,
  ordem INTEGER NOT NULL DEFAULT 0,
  ativo BOOLEAN NOT NULL DEFAULT true,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Dados iniciais padrão dos checklists (insere apenas se ainda não houver registros)
INSERT INTO public.checklist_templates (tipo_servico, descricao_item, ordem)
SELECT * FROM (VALUES
  ('instalacao', 'Fixação e nivelamento do equipamento principal', 1),
  ('instalacao', 'Passagem, crimpagem e identificação de cabos', 2),
  ('instalacao', 'Teste de alimentação elétrica e aterramento', 3),
  ('instalacao', 'Configuração inicial e validação de funcionamento', 4),
  ('limpeza', 'Desligamento seguro e isolamento da área', 1),
  ('limpeza', 'Limpeza interna, filtros e remoção de poeira', 2),
  ('limpeza', 'Higienização externa e organização de chicotes', 3),
  ('limpeza', 'Religamento e verificação de temperatura/ruído', 4),
  ('corretiva', 'Diagnóstico da falha relatada pela loja', 1),
  ('corretiva', 'Substituição ou reparo do componente defeituoso', 2),
  ('corretiva', 'Reaperto de conexões elétricas e lógicas', 3),
  ('corretiva', 'Teste de estresse pós-reparo aprovado', 4),
  ('alteracao', 'Conferência do escopo solicitado pela gestão', 1),
  ('alteracao', 'Remanejamento físico ou atualização de layout', 2),
  ('alteracao', 'Atualização de parâmetros/configurações', 3),
  ('alteracao', 'Validação final junto ao responsável da loja', 4)
) AS v(tipo_servico, descricao_item, ordem)
WHERE NOT EXISTS (SELECT 1 FROM public.checklist_templates LIMIT 1);

-- 5. TABELA DE ORDENS DE SERVIÇO (RELATÓRIOS)
CREATE TABLE IF NOT EXISTS public.ordens_servico (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  numero_os SERIAL,
  codigo_os TEXT,
  loja_id UUID NOT NULL REFERENCES public.lojas(id) ON DELETE RESTRICT,
  setor_id UUID REFERENCES public.loja_setores(id) ON DELETE SET NULL,
  aparelho_id UUID REFERENCES public.loja_aparelhos(id) ON DELETE SET NULL,
  tecnico_id UUID NOT NULL REFERENCES public.perfis(id) ON DELETE RESTRICT,
  tipo_servico TEXT NOT NULL CHECK (tipo_servico IN ('instalacao', 'limpeza', 'corretiva', 'alteracao')),
  status TEXT NOT NULL DEFAULT 'concluido' CHECK (status IN ('concluido', 'pendente')),
  motivo_pendencia TEXT,
  inicio_em TIMESTAMPTZ NOT NULL,
  fim_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  checklist_itens JSONB NOT NULL DEFAULT '[]'::jsonb,
  relatorio_texto TEXT NOT NULL,
  pecas_usadas JSONB NOT NULL DEFAULT '[]'::jsonb,
  assinante_nome TEXT NOT NULL,
  assinante_doc TEXT NOT NULL,
  assinatura_url TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.ordens_servico
  ADD COLUMN IF NOT EXISTS codigo_os TEXT,
  ADD COLUMN IF NOT EXISTS setor_id UUID REFERENCES public.loja_setores(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS aparelho_id UUID REFERENCES public.loja_aparelhos(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_loja_setores_loja_id ON public.loja_setores(loja_id);
CREATE INDEX IF NOT EXISTS idx_loja_aparelhos_loja_id ON public.loja_aparelhos(loja_id);
CREATE INDEX IF NOT EXISTS idx_ordens_servico_aparelho_id ON public.ordens_servico(aparelho_id);

-- 6. TABELA DE FOTOS (ANTES / DEPOIS)
CREATE TABLE IF NOT EXISTS public.os_fotos (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  os_id UUID NOT NULL REFERENCES public.ordens_servico(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('antes', 'depois')),
  url_publica TEXT NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. STORAGE BUCKET PARA FOTOS E ASSINATURAS
INSERT INTO storage.buckets (id, name, public)
VALUES ('evidencias-os', 'evidencias-os', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Acesso autenticado upload evidencias" ON storage.objects;
CREATE POLICY "Acesso autenticado upload evidencias"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'evidencias-os');

DROP POLICY IF EXISTS "Leitura publica evidencias" ON storage.objects;
CREATE POLICY "Leitura publica evidencias"
ON storage.objects FOR SELECT TO public
USING (bucket_id = 'evidencias-os');

-- 8. ROW LEVEL SECURITY (RLS)
ALTER TABLE public.perfis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lojas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loja_setores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loja_aparelhos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aparelhos_catalogo ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.checklist_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ordens_servico ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.os_fotos ENABLE ROW LEVEL SECURITY;

-- Políticas de Perfis
DROP POLICY IF EXISTS "Usuarios autenticados leem perfis" ON public.perfis;
CREATE POLICY "Usuarios autenticados leem perfis" ON public.perfis FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins gerenciam perfis" ON public.perfis;
CREATE POLICY "Admins gerenciam perfis" ON public.perfis FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.perfis WHERE id = auth.uid() AND role = 'admin'));

-- Políticas de Lojas
DROP POLICY IF EXISTS "Autenticados leem lojas" ON public.lojas;
CREATE POLICY "Autenticados leem lojas" ON public.lojas FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Autenticados criam lojas" ON public.lojas;
CREATE POLICY "Autenticados criam lojas" ON public.lojas FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Admins editam lojas" ON public.lojas;
CREATE POLICY "Admins editam lojas" ON public.lojas FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.perfis WHERE id = auth.uid() AND role = 'admin'));

-- Políticas de Setores
DROP POLICY IF EXISTS "Autenticados leem setores" ON public.loja_setores;
CREATE POLICY "Autenticados leem setores" ON public.loja_setores FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Autenticados gerenciam setores" ON public.loja_setores;
CREATE POLICY "Autenticados gerenciam setores" ON public.loja_setores FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Políticas de Aparelhos Memorizados por Loja
DROP POLICY IF EXISTS "Autenticados leem aparelhos" ON public.loja_aparelhos;
CREATE POLICY "Autenticados leem aparelhos" ON public.loja_aparelhos FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Autenticados gerenciam aparelhos" ON public.loja_aparelhos;
CREATE POLICY "Autenticados gerenciam aparelhos" ON public.loja_aparelhos FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Políticas do Catálogo Global de Modelos Memorizados
DROP POLICY IF EXISTS "Autenticados leem catalogo aparelhos" ON public.aparelhos_catalogo;
CREATE POLICY "Autenticados leem catalogo aparelhos" ON public.aparelhos_catalogo FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Autenticados gerenciam catalogo aparelhos" ON public.aparelhos_catalogo;
CREATE POLICY "Autenticados gerenciam catalogo aparelhos" ON public.aparelhos_catalogo FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Políticas de Checklist Templates
DROP POLICY IF EXISTS "Autenticados leem checklists" ON public.checklist_templates;
CREATE POLICY "Autenticados leem checklists" ON public.checklist_templates FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins gerenciam checklists" ON public.checklist_templates;
CREATE POLICY "Admins gerenciam checklists" ON public.checklist_templates FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.perfis WHERE id = auth.uid() AND role = 'admin'));

-- Políticas de Ordens de Serviço
DROP POLICY IF EXISTS "Tecnicos veem proprias OS e Admins veem todas" ON public.ordens_servico;
CREATE POLICY "Tecnicos veem proprias OS e Admins veem todas" ON public.ordens_servico FOR SELECT TO authenticated
  USING (
    tecnico_id = auth.uid() OR
    EXISTS (SELECT 1 FROM public.perfis WHERE id = auth.uid() AND role = 'admin')
  );

DROP POLICY IF EXISTS "Tecnicos e Admins criam OS" ON public.ordens_servico;
CREATE POLICY "Tecnicos e Admins criam OS" ON public.ordens_servico FOR INSERT TO authenticated
  WITH CHECK (tecnico_id = auth.uid());

DROP POLICY IF EXISTS "Admins atualizam OS" ON public.ordens_servico;
CREATE POLICY "Admins atualizam OS" ON public.ordens_servico FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.perfis WHERE id = auth.uid() AND role = 'admin'));

-- Políticas de Fotos
DROP POLICY IF EXISTS "Autenticados leem fotos" ON public.os_fotos;
CREATE POLICY "Autenticados leem fotos" ON public.os_fotos FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Autenticados inserem fotos" ON public.os_fotos;
CREATE POLICY "Autenticados inserem fotos" ON public.os_fotos FOR INSERT TO authenticated WITH CHECK (true);