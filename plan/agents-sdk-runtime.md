# Agente nativo — primeira etapa SDK

## Execução

Instale `requirements.txt` no ambiente Python usado pelo servidor e reinicie-o. O pacote fixado é `openai-agents==0.24.0`. O ambiente `.venv-sdk` deste checkout foi usado para validação isolada; não altera o Python global.

Na configuração do Agente IA, selecione OpenAI e um modelo disponível na sua conta. `gpt-4.1-mini` foi validado nesta etapa. Deixe a chave em branco para usar `OPENAI_API_KEY` do processo do servidor. O ambiente do terminal de testes e o de um serviço/desktop já aberto podem ser diferentes. Uma chave preenchida na configuração tem precedência. Nenhuma chave do ambiente é retornada à interface.

Configurações existentes não são sobrescritas. Se a configuração anterior ainda selecionar Gemini, a chave OpenAI não será usada para esse provedor. Gemini e Ollama têm adaptadores compatíveis com Chat Completions, ainda sem validação real de paridade. Modelos sem function calling retornam erro; não existe fallback textual.

As ferramentas QA/Ops antes implícitas precisam ser selecionadas e salvas na mesma lista de permissões das ferramentas principais. Habilitação não substitui as regras de acesso dos serviços de negócio.

## Validação reproduzível

```powershell
.venv-sdk\Scripts\python.exe -m pytest tests/test_agents_sdk.py -q
.venv-sdk\Scripts\python.exe -m scripts.smoke_agents_sdk --model gpt-4.1-mini
```

O smoke usa a chave somente do ambiente, limita a execução a quatro turnos/60 segundos e cria um projeto sintético temporário. A saída contém apenas resultado, nome do modelo e tipos de eventos. Em 27/10/2026: smoke aprovado e nove testes aprovados, incluindo o endpoint real. Testes determinísticos usam `agents.testing.ScriptedModel` com o Runner real; não são evidência de qualidade de um modelo real.

## Limites atuais

- Esta entrega substitui o loop do agente nativo. Gerações auxiliares/Discovery ainda precisam migrar, conforme o plano principal.
- Histórico continua no formato atual do produto; ainda não há execução durável, sessão SDK persistida, aprovação SDK retomável ou reconexão por cursor.
- Fechar o stream cancela a execução SDK. Um subprocesso ou operação remota já iniciado no worker pode continuar; não reenviar automaticamente pedidos de escrita.
- Autorização e confinamento continuam nos serviços existentes. A migração não certifica todos os comandos SQL, SSH, Git ou shell como seguros. Ferramentas de escrita não ganharam aprovação durável nesta etapa.
- O frontend preserva eventos de progresso e resposta final. Ainda não exibe texto token a token.
- Exportação de tracing desativada para não enviar conteúdo do projeto automaticamente. Erros do provedor são apresentados por categoria, sem corpos de requisições ou URLs com credenciais.
- Navegador, desktop empacotado, reinício/reconexão e deploy não foram validados nesta etapa.
