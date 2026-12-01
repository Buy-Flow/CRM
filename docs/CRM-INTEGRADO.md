# CRM Integrado — implementação em validação

Base: CRM existente, variante crm-filtros. Banco candidato: projeto Lovable Archive Spark Builder (Atendente), identificado pelo ID 2b9bdab2-14b1-40c7-8633-905f109efc24. A consulta encontrou apenas atendimento_fila, com uma linha, RLS e publicação supabase_realtime. Não alterar essa tabela. Os outros dois projetos CRM retornaram erro de acesso. A migração SQL foi bloqueada pelo limite de ações de banco do plano gratuito; não foi executada.

## Implantação segura
1. Exportar backup de cada aparelho, mantendo arquivos em local protegido. Não enviar contatos ao GitHub.
2. Aplicar supabase/migrations/202612010001_crm_integrado.sql somente após verificar que não existem tabelas crm_* homônimas. O SQL cria estruturas independentes; não modifica atendimento_fila.
3. Criar usuários Auth autorizados pelo administrador, desativar cadastro público se aplicável e inserir seus UUIDs reais em crm_members (admin/consultor). Não cadastrar usuário fictício nem armazenar senha em código. Em 01/12/2026 não havia usuários Auth nesse banco.
4. Abrir crm-filtros/index.html no ambiente de teste HTTPS. Em Banco compartilhado informar URL, chave pública e credenciais. A sessão fica em memória; na mesma aba, ao recarregar, o modo compartilhado exige nova autenticação antes de permitir alterações. Modo local continua disponível somente por escolha explícita.
5. Conferir modo compartilhado, exportar backup local e iniciar migração explícita por aparelho. A migração ignora duplicatas de ID/telefone, não sobrescreve registros existentes. Lotes de 100; se interrompida, repetir após conferir contagem.
6. Validar dois dispositivos, inserção/edição, arquivo, duplicatas, conflitos, autenticação e acesso negado. Verificar publicação Realtime. O fallback consulta a cada 12s, e atualizações são adiadas durante edição aberta para não sobrescrever o formulário.
7. Revisar permissões da fila existente separadamente; publicar apenas após validar.

## ChatGPT
A conexão Lovable autorizada permite consultar o banco candidato via query_database quando a cota voltar. O conector SQL possui privilégios elevados; jamais aceitar SQL arbitrário de mensagens, retornar dados mínimos, identificar cliente por ID/telefone e usar controle de revisão. Operações do aplicativo usam crm_apply, que exige usuário membro autenticado. Para integração de produção com ChatGPT, criar um conector/API com identidade de usuário e autorização por operação; não expor service_role. Não declarar integração funcional antes de gravar e ler registro sintético com segurança. Inserções diretas privilegiadas não têm ator Auth, e são registradas no audit com ator nulo.

## Testes
`node --test tests/cloud-utils.test.cjs` para normalização, duplicatas, arquivamento e revisão. Validar manualmente login, dois dispositivos, falha de rede, conflito, migração e backup. O banco e o navegador ainda não foram testados ponta a ponta. Não realizar migração real até confirmar permissões.

## Validação em 01/12/2026
- Arquivos JavaScript relidos do GitHub e compilados para verificação de sintaxe.
- Seis verificações unitárias das funções reais executadas: normalização BR, duplicidade, proteção de arquivados, revisão conhecida, revisão obrigatória e ID repetido.
- Clone no ambiente de execução bloqueado por resolução DNS; testes em navegador e banco não realizados.
- Repositório público: nunca incluir dados pessoais ou credenciais. A página raiz tem autenticação local demonstrativa e não deve ser considerada segurança de produção. O piloto é exclusivamente crm-filtros.

## Implantação 01/12/2026 — segunda etapa
- Estrutura principal e lista privada de e-mails autorizados aplicadas ao banco Atendente; conta do proprietário da Lovable autorizada como admin, sem e-mail no GitHub.
- Confirmados RLS, negação de leitura e RPC para anônimos, publicação Realtime e preservação da linha da fila.
- Teste SQL transacional com registros sintéticos: inserção, atualização, conflito, arquivamento e auditoria; rollback realizado.
- Primeiro acesso pelo botão Criar primeiro acesso e confirmação de e-mail. O banco não contém contatos reais ainda. Migração por dispositivo depende de acesso ao IndexedDB e confirmação do operador.
- GitHub Actions inicial: duas execuções concluídas com sucesso.
