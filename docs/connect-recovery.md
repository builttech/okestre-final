# Recuperação da conexão e persistência

Se o Desktop recebe `401 device_not_authorized` em `/api/local/status`,
o Connect não aceita a credencial salva. O WebSocket pode devolver `403`
pela mesma razão. Login do painel e autorização do dispositivo são distintos.

Se o log registra criação do usuário root depois de uma atualização e os
dispositivos desapareceram, confira primeiro o volume de dados. Isso é indício
de banco novo, não prova de que as credenciais simplesmente expiraram.

## Antes de atualizar o servidor

- Identifique o valor efetivo de `GITIDE_DATA_DIR` e o volume montado nesse caminho.
  O Dockerfile atual usa o padrão `/root/.gitide`.
- Preserve a pasta inteira, incluindo `gitide.db`, `local_devices.db`,
  `mcp_oauth.db`, `config.json` e quaisquer outros arquivos de estado.
  Faça backup consistente com o serviço parado, incluindo arquivos WAL/SHM existentes.
- Se houver um volume anterior, recoloque esse mesmo volume; não substitua por
  um volume vazio. Preserve também as variáveis de assinatura/autenticação.
- `compose.connect.yaml` fornece um volume externo com nome estável. Defina
  `OKESTRE_CONNECT_VOLUME` com o volume existente. Por segurança, o Compose não
  cria esse volume automaticamente. Em uma instalação realmente nova, o operador
  deve provisioná-lo explicitamente. Configure o proxy existente para a porta
  local 8000; em plataformas com rede interna, adapte a exposição a essa rede.
- Não execute `docker compose down -v` e não remova volumes durante atualizações.

## Quando não houver estado anterior recuperável

No Desktop atualizado, use **Conexões e permissões → Reconectar minha conta**.
O aplicativo confirma a recusa com o servidor e abre o consentimento no navegador.
Cancelar ou falhar não altera a configuração existente. Somente após a autorização
o novo dispositivo é salvo. Escolha novamente as permissões das pastas: acessos da
identidade anterior não são transferidos automaticamente para outra conta.
Os projetos e arquivos locais permanecem intactos.

Depois, reautorize a conexão OAuth do ChatGPT caso seus tokens também tenham sido
perdidos. Confirme o dispositivo online, os projetos autorizados e a inscrição Work.
Reinicie/recrie o container com o mesmo volume e confira que os identificadores e
as autorizações persistiram. Uma resposta 200 do painel sozinha não valida o relay.

## Easypanel (serviço App)

Abra o serviço Connect e confira **Storage / Armazenamento**. O destino do
Volume deve coincidir com `GITIDE_DATA_DIR` (padrão `/root/.gitide`). Se já houver
volume, preserve o nome e verifique seus dados antes de qualquer alteração.
Uma montagem nova e vazia oculta os arquivos do diretório do container; faça o
backup e restaure os dados no volume antes de publicar. Use uma única réplica,
pois as conexões WebSocket são mantidas em memória neste serviço.

No Easypanel, configure o volume diretamente no painel; não é necessário migrar
um serviço App existente para Compose. Alterações de montagem exigem Deploy.
A configuração Compose deste repositório é uma alternativa para instalações
que já utilizam Compose, não uma etapa obrigatória da recuperação.

Referência: https://easypanel.io/docs/services/app
