# Arquitetura do AgroChain

O AgroChain é um MVP acadêmico com três objetivos:

- registrar lotes agro de um jeito que qualquer pessoa possa conferir
- recompensar quem participa, com staking
- mudar as regras do protocolo por votação

A visão geral, com o diagrama e as telas, está no [README](../README.md). Aqui ficam as regras de cada contrato.

## AgroToken

Token ERC-20 (AGRO) com `ERC20Votes` e `ERC20Permit`, da OpenZeppelin.

- A publicação cria 100.000 AGRO e manda 20.000 para o contrato de staking, que paga as recompensas.
- Ter saldo não basta para votar. A carteira precisa delegar os votos, para ela mesma ou para outra.
- O `ERC20Votes` guarda o histórico de votos por bloco, que a votação consulta.

## AgroLotNFT

Token ERC-721 (ALOT). Cada lote é um item único, por isso NFT e não ERC-20.

- Só quem tem `MINTER_ROLE` emite.
- O contrato guarda os dados do lote: produto, descrição, peso, data da colheita, origem, código do produtor e certificação.
- Os metadados do NFT são montados pelo próprio contrato, sem servidor nem arquivo externo.
- Cada texto tem no máximo 160 bytes, para limitar o custo.

### Caminho do lote

| Etapa | Como entra |
|---|---|
| Colheita | Sozinha, na emissão |
| Transporte e armazenagem | Quantas vezes for preciso |
| Venda | Uma vez, e encerra o histórico |

Cada etapa guarda local, observação, carteira e hora do registro. Só registra quem é dono do NFT ou tem `HANDLER_ROLE`, pensada para transportadoras e armazéns. Uma etapa registrada não pode ser alterada nem apagada.

O app lê os lotes por um nó público, então a página abre sem carteira.

## AgroStaking

A recompensa é proporcional ao valor e ao tempo:

```text
recompensa = valor × APR × tempo / (1 ano × 10.000)
```

Cada período rende com a taxa que valia nele. Uma taxa nova vale só dali para a frente.

O APR é medido em pontos-base: 10.000 equivalem a 100% ao ano. O valor inicial é 300.000, alto de propósito para a recompensa aparecer durante uma demonstração. O teto é 500.000.

O preço ETH/USD da Chainlink ajusta o APR:

| Preço ETH/USD | APR aplicado |
|---|---|
| Abaixo de US$ 2.000 | 90% do APR base |
| De US$ 2.000 a US$ 3.000 | APR base |
| Acima de US$ 3.000 | 110% do APR base |

O preço é lido em cada depósito, em cada mudança de taxa e quando alguém chama `syncApr`, aberto a qualquer carteira. O `activeAprBps` mostra a taxa que está rendendo; o `currentAprBps`, a que o preço de agora daria.

Um preço negativo, incompleto ou com mais de 24 horas é recusado. Sem preço válido não dá para depositar, mas dá para sacar e resgatar. O staking mínimo é de 10 AGRO.

O contrato soma os depósitos em `totalStaked`. Só o que passa dessa soma, a `rewardReserve`, paga recompensas. Se a reserva não cobrir um resgate, o contrato paga o que há e guarda o resto como pendente.

Na rede local, um contrato de teste (`MockV3Aggregator`) faz o papel da Chainlink, com preço fixo de US$ 2.500. Depois de 24 horas esse preço vence, e para depositar de novo é preciso publicar os contratos outra vez.

## AgroDAO

```mermaid
stateDiagram-v2
    direction LR
    state "Pendente" as Pending
    state "Em votação" as Active
    state "Aprovada" as Succeeded
    state "Derrotada" as Defeated
    state "Executada" as Executed
    state "Expirada" as Expired
    [*] --> Pending: propor
    Pending --> Active: após 1 bloco
    Active --> Succeeded: quórum e maioria a favor
    Active --> Defeated: sem quórum ou sem maioria
    Succeeded --> Executed: executar
    Succeeded --> Expired: prazo encerrado
```

| Regra | Valor inicial |
|---|---|
| Votos para criar uma proposta | 100 AGRO |
| Quórum, contado nos votos a favor | 1.000 AGRO |
| Espera antes da votação | 1 bloco |
| Duração da votação | 40 blocos |
| Prazo para executar | 50.400 blocos, cerca de 7 dias |

- Cada carteira vota uma vez por proposta.
- O quórum é gravado quando a proposta é criada. Mudar a regra depois não altera votações antigas.
- O peso do voto é o saldo delegado no bloco em que a espera termina.
- Uma proposta só pode chamar contratos liberados. Na publicação, só o staking é liberado.
- A DAO recebe permissão para mudar os parâmetros do staking, e é assim que uma votação altera o APR.

## Permissões

Os contratos usam `AccessControl` e podem ser pausados. A pausa do staking não impede o saque do depósito. Quem publica recebe todas as permissões no começo.

| Permissão | Contratos | O que libera |
|---|---|---|
| `DEFAULT_ADMIN_ROLE` | Todos | Dar e tirar permissões |
| `PAUSER_ROLE` | Todos | Pausar e retomar o contrato |
| `MINTER_ROLE` | AgroToken e AgroLotNFT | Criar AGRO e emitir lotes |
| `HANDLER_ROLE` | AgroLotNFT | Registrar etapas de lotes de outras carteiras |
| `PARAMETER_ROLE` | AgroStaking e AgroDAO | Mudar o APR, os limites de preço e as regras de votação |
| `TARGET_ROLE` | AgroDAO | Liberar contratos para as propostas |

## Limites do MVP

- **Administração central:** a carteira que publicou continua podendo pausar os contratos e mudar o APR sem votação. Em produção, essas permissões iriam para a DAO.
- **Recompensa finita:** quando a reserva acaba, a recompensa continua sendo contada, mas só é paga se alguém enviar mais AGRO ao contrato.
- **Dependência do preço:** com o preço da Chainlink vencido, ninguém deposita até ele ser atualizado. A taxa também só muda quando alguém deposita ou chama `syncApr`.
- **Pausa do token:** pausar o AgroToken trava todas as transferências, e com elas o saque do staking.
- **Voto e staking:** AGRO em staking não conta como voto.
- **Dados declarados:** o contrato prova quem registrou e quando, não que a informação é verdadeira. Peso, origem e certificação são o que o produtor informou.
- **Dados públicos:** o que entra no lote não pode ser apagado, por isso não deve ter dados pessoais.
