# Fase 3 do builder

O escopo de R07 a R09 cobre as interações existentes e a fidelidade das instâncias. Não inclui Grupo, Repetidor, novos componentes ou conectores.

## Implementação

O adaptador `scripts/prepare-builder-stage3.mjs` é aplicado sobre a fonte congelada, após a fase 2. Ele conecta o preview e a geração para implantação à mesma transformação de JSX em `builder/interactive-source.ts`. O projeto editável não é regravado por essa transformação.

| Critério | Alteração | Evidência de aceite |
| --- | --- | --- |
| R07 | Raízes HTML e Motion de componentes gerados repassam propriedades da instância e mantêm a identificação do componente mestre. O gerador também reconhece configurações de variantes exportadas. | Duas instâncias aninhadas com textos e larguras diferentes. Alterar uma não muda a outra. |
| R08 | Preview e exportação aplicam a sincronização da variante após a lógica de propriedades. Elementos HTML com eventos de toque passam pelo Motion. O preview reconhece páginas independentes, prioriza a página cliente quando há um par e ignora wrappers órfãos. | Clique, seleção, abertura, fechamento, visibilidade, rota direta, recarga e histórico na aplicação Next.js e no preview. |
| R09 | Controles visuais sem semântica nativa recebem foco e acionamento por teclado. Regras de clique delegadas são resolvidas dentro de cada instância. O código respeita controles nativos e atalhos já definidos. | Tabulação reversa, Enter e Espaço, redimensionamento, estado desabilitado, remontagem e remoção de eventos. |

## Seleção exclusiva com Active

No componente mestre, crie o estado **Active** pelo menu de estados da variante de origem. Coloque as cópias diretamente na mesma barra. Quando uma cópia entra em Active, a anterior volta à variante de origem definida em `parentVariant`. A seleção é independente por componente mestre e por contêiner. Os invólucros responsivos transparentes do runtime não separam os itens. A correção incorporada durante a fase 4 mantém o item selecionado em cliques repetidos. O gerador deixou de ligar Active à variante de origem por clique. A projeção também protege conexões antigas no preview e na exportação.

O comportamento é aplicado no preview e na exportação. Uma variante comum com o nome “Active” continua sendo uma variante comum. Regras explícitas de seleção permanecem sob controle da lógica configurada. O adaptador combina a referência de seleção com a referência de lógica do Builder. Referências personalizadas de terceiros são preservadas e ficam fora da seleção automática.

## Reproduzir

Execute na raiz do repositório com o Node e o npm definidos no manifesto. O teste dos navegadores usa Python com pytest e Playwright 1.59.0 e os navegadores correspondentes. Use um novo diretório de prova para gerar e compilar a aplicação a partir do arquivo de fontes do próprio pacote.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-builder.ps1 -Destination "$PWD/outputs/builder-stage3-validated"
python scripts/builder_release.py verify outputs/builder-stage3-validated
$env:STAGE3_WORK = Join-Path $PWD ("outputs/stage3-proof-" + [guid]::NewGuid().ToString('N'))
python -m pytest tests/test_builder_stage3_browser.py -q -s
```

O teste usa apenas endereços de loopback. O primeiro acesso a um diretório de prova novo extrai a fonte do builder, instala as dependências, gera o projeto com `buildSourceExport`, instala as dependências declaradas no projeto e executa TypeScript e Next.js em modo de produção. A mesma entrada alimenta o preview compilado. Um diretório que já contém o build pode ser reutilizado para depuração.

## Cobertura e limites

O teste integrado usa dois componentes com estado independente e duas instâncias com regras delegadas. Compara posição e dimensões com tolerância de 2 px. A sequência de larguras é 1280, 360, 479, 480, 481, 767, 768, 769, 1920 e 360 px. Os pontos de quebra são 480 e 768 px. O teste exercita Chromium, Firefox e WebKit com movimento reduzido.

O aceite se refere aos casos de R07 a R09. Não comprova a equivalência de todos os itens do catálogo, a acessibilidade completa, a temporização das animações ou a prontidão geral para produção. O contrato reserva a validação ampla para as fases posteriores. O instalador 1.10.89 contém a fase 2.
