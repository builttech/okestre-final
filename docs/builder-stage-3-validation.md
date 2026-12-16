# Validação da fase 3 em 13/12/2026

O pacote local em `outputs/builder-visual` passou pela verificação de integridade depois da ativação. O SHA-256 do manifesto é `B3506A389481CA9063A867209F84CAA037502EDB63C03164F928AB7AC6D0551C`. A cópia anterior foi preservada em `outputs/builder-before-stage3-610acf58b28c44b3b06ac3c2f7a99f71`.

| Verificação | Resultado | Registro em outputs |
| --- | --- | --- |
| Build do Builder | 25 execuções com 1.379 testes aprovados, incluindo 223 na fase 3. Selagem e verificação aprovadas. | stage3-exclusive-release.log |
| Exportação Next.js | Verificação de tipos e build de produção com Webpack aprovados para a aplicação de prova. | stage3-logic-next.log |
| R07 a R09 | Quatro testes aprovados. Chromium, Firefox e WebKit compararam preview e exportação. Chromium também verificou uma seleção inicial, um item responsivo e outro mestre no mesmo contêiner. | stage3-exclusive-matrix.log |
| Regressão do editor no Edge | Um teste aprovado com banco temporário, salvamento, histórico e reabertura. | stage3-edge-final.log |
| Tipos do editor completo | 397 erros, sem alteração dos diagnósticos em relação ao teste anterior ao ajuste de Active. | stage3-exclusive-types.log |

O teste de Active alternou entre cópias usando clique, Espaço e Enter, mantendo outra barra independente. O teste cobre controles gerados no preview e na aplicação de prova. Não houve homologação manual no Desktop instalado nem conversão automática de variantes comuns. A fase 4 permanece fora deste aceite. O manifesto mantém `productionCertified: false`.
