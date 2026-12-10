# Preview do Builder no navegador externo

No Electron, `window.open` é encaminhado ao navegador padrão. Essa janela não compartilha `window.opener`, cookies ou armazenamento com o editor. O protocolo anterior dependia de `postMessage` entre as duas janelas e deixava o preview vazio.

O botão **Open in browser** agora prepara uma sessão no servidor local autenticado antes de abrir a URL. O navegador recebe os arquivos por uma chave aleatória temporária, restrita ao preview, sem receber o cookie administrativo do Builder.

- Captura o conteúdo atual após descarregar a fila de edições.
- Preserva a página/componente selecionado, idioma e tema.
- Atualiza a sessão quando os arquivos do editor mudam.
- Consulta a versão a cada dois segundos, sem retransmitir arquivos quando nada mudou.
- Recupera a sessão após navegação e recarga na mesma aba.
- Exibe uma mensagem quando a sessão expira ou o servidor fica indisponível.
- Mantém o preview interno e o protocolo original fora do ambiente Okestre.

As sessões ficam somente na memória, duram até duas horas e são limitadas a oito por servidor. O Desktop deve permanecer aberto. Novos pedidos de sessão exigem autenticação; consultas exigem a chave do preview, com verificação de origem quando presente. Nenhuma operação de escrita no projeto é exposta ao navegador externo.

Validação: navegador em contexto separado sem opener/cookies, renderização, recarga, atualização dos arquivos, preservação de ações e campos, rejeição de acesso não autenticado, sessão inválida e origem externa.
