# Editor de documentos do Okestre — integração Docmost

O módulo de escrita reutiliza código original do Docmost, fixado no commit `9974682ab98b9bf1f7eb4f7f62fc475e07738c4a`. Não exige uma instância separada do Docmost. O projeto, as permissões, a persistência, o tema e a IA continuam pertencendo ao Okestre.

## Recursos integrados

- Barra original React do Docmost: estilos de parágrafo, títulos, marcas, cores e realces, listas, alinhamento e histórico de desfazer/refazer.
- Menu original de mídia: imagens, anexos, PDF, áudio e vídeo, com armazenamento autenticado no projeto (limite de 8 MiB por arquivo).
- Menus contextuais originais de tabelas, destaques e colunas.
- Tabelas redimensionáveis, listas de tarefas, links, código, citações, divisores e quebras de página.
- Colunas, destaques, conteúdo recolhível, abas, notas de rodapé, status, datas e fórmulas LaTeX.
- Inserção por menu ou comando `/`; imagens com redimensionamento e edição de texto alternativo por duplo clique.
- Painéis de edição de status, datas e fórmulas por duplo clique; busca e substituição; modo leitura e sumário.
- Salvamento automático, reabertura, exportação Word e aplicação de conteúdo pela IA com proteção de concorrência.

## Originais e adaptações

`vendor/docmost/UPSTREAM.json` registra os hashes e a origem dos arquivos. Os arquivos originais permanecem inalterados. Os adaptadores em `scripts/docmost-*` ligam os componentes e schemas originais aos serviços do Okestre.

As visualizações que dependiam do servidor, do contexto React de páginas ou do armazenamento Docmost foram adaptadas: upload autenticado, imagens/mídia, anexos, abas, status, datas, fórmulas, clipboard e seleção de emoji. A interface usa os mesmos componentes Mantine/Tabler do Docmost para os menus integrados, com o tema do Okestre.

A integração é da área de escrita, não da plataforma completa: gestão de usuários, espaços, compartilhamento público, colaboração multiusuário, comentários e recursos Enterprise do Docmost não foram migrados.

## Preservação

Os documentos existentes não são convertidos em lote. O JSON rico é salvo em `.documents/business-editor`; os arquivos-fonte Harness permanecem preservados. Os uploads ficam em `.documents/assets`, identificados pelo SHA-256. Reabertura mantém os tipos de blocos, atributos e conteúdo.

A projeção de texto enviada à IA é distinta do JSON canônico. A ação existente da IA que substitui o documento por Markdown continua sendo uma substituição explícita, protegida pela revisão capturada; ela não é uma edição estrutural automática de cada bloco rico.

Word mantém o conteúdo textual das abas, notas e colunas em sequência; imagens locais compatíveis são incorporadas. Áudio, vídeo e PDF são exportados como referências, não como conteúdo executável. A exportação não reproduz todos os layouts interativos do editor.

## Compilação e validação

- `npm.cmd run build:documents` gera JS e CSS e prepara as fontes e licenças sem arquivo compactado.
- `.venv-sdk\Scripts\python.exe -m pytest tests/test_docmost_documents.py tests/test_native_documents.py -q`
- Testes usam um projeto temporário e Edge headless; não alteram os documentos reais do usuário.
- A validação da IA usa modelo simulado: verifica aplicação, persistência e proteção contra sobrescrita concorrente, sem provar autenticação externa de Codex/API.

O menu Sobre o editor Docmost disponibiliza a licença AGPL-3.0, o manifesto upstream e o código dos adaptadores. A compilação da interface não atualiza sozinha o executável instalado.
