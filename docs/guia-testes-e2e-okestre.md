# Testes E2E no Okestre — Visão de negócio

## Propósito

A ferramenta de Testes E2E do Okestre apoia a validação das entregas de um projeto a partir das jornadas reais dos usuários. Seu objetivo é dar à equipe e aos responsáveis pelo negócio uma visão clara do que foi validado, do que apresentou falhas e do que ainda precisa ser verificado antes de disponibilizar uma funcionalidade.

E2E significa “ponta a ponta”: acompanhar uma jornada completa, desde a necessidade inicial do usuário até a obtenção do resultado esperado.

A pergunta central é: **a entrega permite que o usuário realize o que o negócio precisa, nas condições avaliadas?**

## Problema de negócio que resolve

Uma funcionalidade pode estar desenvolvida e ainda apresentar problemas quando utilizada em conjunto com outras partes do produto. Um cadastro pode funcionar, mas a informação não aparecer no pedido. Uma solicitação pode ser enviada, mas não chegar à pessoa responsável. Uma alteração pode corrigir uma tela e comprometer outra etapa da jornada.

Quando a validação fica dispersa em conversas, planilhas ou na memória das pessoas, torna-se difícil saber quais fluxos foram realmente conferidos, quais problemas permanecem abertos e quais evidências sustentam uma aprovação.

O Okestre reúne o planejamento e os registros dessas verificações no contexto do projeto, permitindo acompanhar a qualidade da entrega de maneira organizada.

## Valor para o negócio

| Necessidade | Contribuição da ferramenta |
| --- | --- |
| Reduzir retrabalho | Ajuda a identificar falhas antes que sejam descobertas pelos usuários após a entrega. |
| Preservar a experiência do cliente | Direciona a validação para jornadas completas e resultados percebidos pelo usuário. |
| Dar visibilidade à qualidade | Mostra quais cenários estão aprovados, reprovados, bloqueados ou ainda não executados. |
| Alinhar expectativas | Permite registrar antecipadamente o comportamento esperado para cada cenário. |
| Apoiar a decisão de lançamento | Reúne resultados e evidências para avaliar se uma entrega está pronta ou precisa de ajustes. |
| Manter continuidade entre equipes | Preserva o conhecimento sobre o que foi testado e o que precisa ser repetido em futuras versões. |

Esses benefícios dependem da escolha de cenários relevantes, da execução real das verificações e da qualidade dos registros. Cadastrar testes, por si só, não reduz os riscos de uma entrega.

## O que deve ser validado

A prioridade deve estar nas jornadas que sustentam a operação e a proposta de valor do produto. Exemplos incluem criar uma conta, concluir uma compra, enviar uma solicitação, aprovar um cadastro, realizar um pagamento ou consultar uma informação necessária para tomar uma decisão.

Além do fluxo esperado, é importante verificar situações que podem comprometer o negócio: dados incompletos, acesso sem permissão, indisponibilidade de uma integração ou interrupção antes da conclusão de uma operação.

A seleção dos cenários deve considerar o impacto de uma falha, a frequência de uso da jornada e as mudanças realizadas na entrega. Uma jornada de pagamento, por exemplo, pode exigir prioridade maior do que uma alteração visual sem efeito sobre a operação.

## Como funciona na rotina do projeto

1. **Definir o que precisa funcionar.** A equipe identifica a jornada e o resultado que ela deve produzir para o usuário e para o negócio.
2. **Estabelecer o critério de aceite.** Registra as condições que precisam ser atendidas para considerar o cenário aprovado.
3. **Planejar a verificação.** Define os passos, os dados necessários e o ambiente em que o teste será realizado.
4. **Executar a jornada.** Uma pessoa ou uma automação percorre o fluxo e observa o resultado.
5. **Registrar a conclusão.** A equipe documenta o resultado, as evidências, o responsável e eventuais problemas encontrados.
6. **Tratar pendências.** As falhas seguem para correção; os bloqueios precisam ser resolvidos para permitir a validação.
7. **Reavaliar a entrega.** Após as correções, os cenários afetados são executados novamente e seus resultados apoiam a decisão de disponibilização.

No Okestre, os cenários podem ser relacionados às tarefas e aos requisitos do projeto. A área permite consultar os testes, filtrar seus status e acessar os detalhes de cada verificação.

## Como interpretar os resultados

| Situação | Significado para o negócio |
| --- | --- |
| Não executado | Ainda não existe uma conclusão sobre o funcionamento daquele cenário. |
| Em execução | A validação está em andamento. |
| Aprovado | O resultado esperado foi confirmado nas condições testadas, com evidências registradas. |
| Reprovado | Foi identificada uma diferença entre o comportamento esperado e o observado. |
| Bloqueado | Uma dependência ou impedimento não permitiu concluir a verificação. |

Um cenário bloqueado ou não executado representa uma incerteza, e não uma aprovação. Da mesma forma, um cenário aprovado não comprova o funcionamento de jornadas que não foram avaliadas.

A quantidade de testes aprovados deve ser interpretada junto com a importância dos cenários. Muitos testes simples aprovados não compensam uma falha em uma jornada essencial para a operação.

## Responsabilidades sugeridas

| Participante | Responsabilidade no processo |
| --- | --- |
| Responsável pelo negócio ou produto | Definir as jornadas prioritárias e os critérios de aceite. |
| Equipe de qualidade ou pessoa responsável pelos testes | Planejar e executar as verificações, registrar resultados e apresentar as evidências. |
| Equipe de desenvolvimento | Analisar as falhas, implementar correções e informar os impactos das mudanças. |
| Responsável pela entrega | Avaliar os resultados e decidir sobre a disponibilização, considerando pendências e riscos conhecidos. |

Essa divisão é uma orientação de trabalho. Ela não representa um fluxo de aprovação ou uma distribuição automática de responsabilidades pela ferramenta.

## Exemplo de aplicação

Considere uma plataforma em que empresas publicam demandas e profissionais enviam propostas.

Uma jornada importante para o negócio é: **a empresa publica uma demanda com a classificação correta, e o profissional consegue localizar essa demanda e compreender o serviço solicitado**.

O cenário pode verificar se a categoria, a subcategoria e o serviço selecionados no cadastro aparecem corretamente na consulta. Se a plataforma mostrar um identificador interno no lugar do nome do serviço, o usuário poderá ter dificuldade para entender a solicitação, mesmo que o cadastro tenha sido salvo.

O critério de aceite seria: a demanda deve apresentar os nomes corretos dos itens selecionados, preservar essas informações após ser reaberta e refletir as alterações previstas pelo produto.

A execução desse cenário permite identificar a falha, registrar sua evidência e encaminhar a correção. A nova execução demonstra se o problema foi resolvido nas condições avaliadas e apoia a decisão de liberar a funcionalidade.

## Papel da IA

A IA pode apoiar a elaboração dos cenários, sugerir situações que merecem atenção e ajudar a transformar requisitos em passos e resultados esperados. Isso pode facilitar o planejamento e tornar os registros mais claros.

A confirmação de funcionamento depende da execução e das evidências obtidas. Um cenário escrito pela IA permanece planejado até ser efetivamente realizado.

Na implementação atual, a área E2E organiza e registra as verificações. Salvar um teste não inicia sua execução automaticamente. A tela exige resultado obtido e evidências para registrar uma aprovação, mas a conferência da qualidade dessas informações continua sendo responsabilidade da equipe.

## Apoio à decisão de entrega

Antes de disponibilizar uma versão, os responsáveis podem utilizar os registros para responder:

- As jornadas essenciais para o negócio foram verificadas?
- Há falhas que impedem o usuário de concluir uma operação importante?
- Existem cenários bloqueados ou não executados que deixam riscos sem avaliação?
- As correções foram verificadas novamente?
- As evidências correspondem à versão e ao ambiente que estão sendo avaliados?

A ferramenta fornece organização e visibilidade para essa análise. A decisão de lançamento permanece com os responsáveis pelo produto e pela entrega.

## Resultado esperado para a organização

O uso consistente dos Testes E2E contribui para uma rotina em que o aceite de uma entrega se apoia em critérios claros, resultados observados e evidências consultáveis.

O objetivo é aumentar a confiança nas entregas, reduzir falhas evitáveis e manter o desenvolvimento alinhado ao resultado que o usuário e o negócio esperam alcançar.
