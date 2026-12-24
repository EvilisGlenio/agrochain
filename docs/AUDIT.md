# Análise de segurança do AgroChain

Revisão interna dos quatro contratos, feita com testes, harness e análise estática. Não substitui uma auditoria externa.

A primeira análise, com Slither e Mythril, não apontou achado crítico ou alto. Uma revisão posterior da lógica encontrou os seis problemas abaixo, que essas ferramentas não pegaram. Todos foram reproduzidos em teste e corrigidos.

## Problemas corrigidos

| # | Gravidade | Problema | Correção | Teste |
|---|---|---|---|---|
| 1 | Alta | A recompensa de uma pessoa podia sair do depósito de outra | O contrato separa os depósitos (`totalStaked`) da reserva de recompensas | `never pays rewards out of another user's deposit` |
| 2 | Alta | Com o preço vencido ou o contrato pausado, o depósito ficava preso | `unstake` não lê o preço e funciona durante a pausa | `allows unstake with a stale oracle, but not stake` e `still allows unstake while paused` |
| 3 | Média | Uma taxa nova valia também para o tempo passado | Cada período rende com a taxa da época | `does not apply a new APR to past time` |
| 4 | Média | O preço na hora do resgate definia o rendimento de todo o período | O preço novo vale só dali para a frente | `does not let the price at claim time change past rewards` |
| 5 | Média | Mudar o quórum alterava votações encerradas, e uma proposta derrotada podia ser executada | O quórum fica gravado na proposta, e a execução tem prazo | `does not revive a defeated proposal when the quorum drops` e `expires an approved proposal after the execution window` |
| 6 | Baixa | A taxa não tinha limite | Teto de 5.000% ao ano (`MAX_APR_BPS`) | `reverts an APR above the cap` |

### Exemplo do problema 1

Duas pessoas depositam 10.000 AGRO cada, com 20.000 na reserva. Depois de 30 dias, a primeira resgata 24.657 de recompensa e saca o depósito. Sobravam 5.342 AGRO no contrato, e a segunda não conseguia sacar os 10.000 dela.

Agora a primeira recebe os 20.000 da reserva, o restante fica pendente, e as duas sacam o depósito inteiro.

## Harness

Os arquivos em [`test/foundry/`](../test/foundry) sorteiam ações de quatro usuários: 256 sequências de 128 ações para cada regra. As regras conferidas estão no [README](../README.md#testes-e-segurança).

## Slither

O GitHub Actions falha se o Slither apontar algo de gravidade média ou alta. A versão atual tem só avisos baixos ou informativos, todos aceitos:

- **Chamada de baixo nível em `AgroDAO.execute`:** é como a DAO executa uma proposta, e só em contratos liberados.
- **Uso de `timestamp`:** necessário para calcular o rendimento, a idade do preço e recusar colheita com data futura.
- **Leitura com `this` em `_refreshActiveApr`:** permite tratar um preço inválido sem travar a mudança de taxa.
- **`minStake` poderia ser `immutable`:** economia de gas, sem efeito na segurança.

O Mythril não foi executado de novo depois das correções.

## O que continua em aberto

Os limites conhecidos, como a administração central, estão em [Limites do MVP](ARCHITECTURE.md#limites-do-mvp).
