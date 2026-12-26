<p align="center">
  <img src="docs/img/capa.png" alt="AgroChain: lotes agro registrados em blockchain, com as telas de governança e staking" width="100%">
</p>

<p align="center">
  <a href="https://github.com/EvilisGlenio/agrochain/actions/workflows/test.yml"><img src="https://github.com/EvilisGlenio/agrochain/actions/workflows/test.yml/badge.svg?branch=main" alt="Situação dos testes"></a>
  <img src="https://img.shields.io/badge/Solidity-0.8.28-363636?logo=solidity&logoColor=white" alt="Solidity 0.8.28">
  <img src="https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white" alt="Next.js 15">
  <img src="https://img.shields.io/badge/rede-Sepolia-627EEA?logo=ethereum&logoColor=white" alt="Rede de testes Sepolia">
  <a href="LICENSE"><img src="https://img.shields.io/badge/licen%C3%A7a-MIT-2f8f1f" alt="Licença MIT"></a>
</p>

O **AgroChain** registra lotes de produção agrícola em blockchain. Cada lote vira um NFT e ganha uma página pública, com QR code e o caminho da colheita à venda. Quem tem o token AGRO pode deixá-lo em staking para ganhar recompensa e votar em mudanças, como a taxa desse rendimento.

**[Abrir a demonstração](https://agrochain-self.vercel.app)**. Ela lê os contratos na rede de testes Sepolia, e você não precisa de carteira para ver.

É um projeto acadêmico, um MVP feito para rodar em rede de testes.

## Telas

| Painel | Lotes |
|:---:|:---:|
| <img src="docs/img/painel.png" alt="Tela inicial do AgroChain" width="420"> | <img src="docs/img/lotes.png" alt="Página pública de um lote, com a linha do tempo, os dados e o QR code" width="420"> |
| Apresenta o projeto e mostra se os contratos estão configurados | Página de um lote, que abre sem carteira |

| Recompensas | Governança |
|:---:|:---:|
| <img src="docs/img/staking.png" alt="Tela de staking de AGRO" width="420"> | <img src="docs/img/governanca.png" alt="Tela de governança, com uma proposta em votação" width="420"> |
| Depósito, saque e recompensa para resgatar | Propostas com o placar, o quórum e o resultado |

> As imagens são de uma rede local, com dados de teste.

## Como funciona

São quatro contratos. O frontend e os scripts conversam direto com eles, sem servidor no meio.

```mermaid
flowchart LR
    U["Carteira<br>MetaMask"] --> F["Frontend<br>Next.js"]
    F --> N["AgroLotNFT<br>lotes"]
    F --> S["AgroStaking<br>recompensas"]
    F --> D["AgroDAO<br>votação"]
    T["AgroToken<br>AGRO"] -->|"saldo em staking"| S
    T -->|"peso do voto"| D
    D -->|"muda a taxa"| S
    O["Chainlink<br>ETH/USD"] -->|"preço"| S
```

- **Leitura aberta:** lotes, staking e votações aparecem sem carteira. Ela só é pedida para enviar uma transação.
- **Lotes:** só carteiras autorizadas emitem. Origem, peso, colheita e certificação ficam no contrato, sem depender de servidor.
- **Caminho do lote:** o dono e carteiras autorizadas registram transporte, armazenagem e venda. A venda encerra o histórico.
- **Votos:** o peso de cada voto é o saldo delegado em um bloco anterior à votação. Comprar token no meio dela não muda o resultado.
- **Execução:** a proposta aprovada é executada pelo contrato, e só em endereços liberados antes.
- **Preço:** o rendimento varia 10% para cima ou para baixo conforme o ETH/USD. Um preço com mais de 24 horas é recusado.
- **Depósito protegido:** a recompensa sai de uma reserva separada, e o saque não depende do preço nem de pausa.

As regras de cada contrato e os limites do MVP estão em [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Experimentar na sua máquina

Você precisa do Node.js 22 e da MetaMask. Não precisa de ETH nem de conta em nenhum serviço.

**1. Suba a rede local** e deixe este terminal aberto:

```bash
git clone https://github.com/EvilisGlenio/agrochain.git
cd agrochain
npm install
npx hardhat node
```

**2. Publique os contratos** em outro terminal, na mesma pasta:

```bash
npx hardhat ignition deploy ignition/modules/AgroChainLocal.ts --network localhost
```

**3. Configure o frontend.** Crie o arquivo `frontend/.env.local` com os endereços que o comando anterior mostrou:

```env
NEXT_PUBLIC_CHAIN_ID=31337
NEXT_PUBLIC_NETWORK_NAME=localhost
NEXT_PUBLIC_AGRO_TOKEN=
NEXT_PUBLIC_AGRO_NFT=
NEXT_PUBLIC_AGRO_STAKING=
NEXT_PUBLIC_AGRO_DAO=
```

**4. Abra o app:**

```bash
cd frontend
npm install
npm run dev
```

**5. Prepare a MetaMask.** Adicione a rede `http://127.0.0.1:8545`, com chain ID `31337`, e importe a chave da `Account #0` que o `hardhat node` mostrou. Ela já tem AGRO e permissão para emitir lotes. Essa chave é pública: use só na rede local.

Abra `http://localhost:3000` e siga pelo menu: emita um lote, faça staking e crie uma proposta. Antes de propor ou votar, use o botão "Ativar meus votos", na tela de governança. Na rede local, a tela de governança tem botões para avançar os blocos e encerrar a votação.

## Usar pelo terminal

Copie o `.env.example` para `.env`, preencha a chave da carteira e os endereços dos contratos e rode:

| Comando | O que faz |
|---|---|
| `npx ts-node scripts/status.ts` | Mostra saldo, votos, staking e número de propostas |
| `npx ts-node scripts/mint-lot.ts` | Emite um lote |
| `npx ts-node scripts/stake.ts` | Coloca AGRO em staking |
| `npx ts-node scripts/claim.ts` | Resgata a recompensa |
| `npx ts-node scripts/delegate.ts` | Delega os votos para a sua carteira |
| `npx ts-node scripts/propose-set-apr.ts` | Propõe uma nova taxa de rendimento |
| `npx ts-node scripts/vote.ts` | Vota em uma proposta |
| `npx ts-node scripts/execute.ts` | Executa uma proposta aprovada |
| `npx ts-node scripts/grant-nft-minter.ts <carteira>` | Autoriza outra carteira a emitir lotes. Com `handler` no fim, autoriza a registrar etapas |

## Contratos na Sepolia

| Contrato | Endereço | Código verificado |
|---|---|---|
| AgroToken | [`0xB0241A4ACA4Aa36eaa49A68630e2dAD38a514a04`](https://sepolia.etherscan.io/address/0xB0241A4ACA4Aa36eaa49A68630e2dAD38a514a04) | [Etherscan](https://sepolia.etherscan.io/address/0xB0241A4ACA4Aa36eaa49A68630e2dAD38a514a04#code) |
| AgroLotNFT | [`0x44F48Bc1B924DD43e0c61D4C04472cb8eA5409a6`](https://sepolia.etherscan.io/address/0x44F48Bc1B924DD43e0c61D4C04472cb8eA5409a6) | [Sourcify](https://repo.sourcify.dev/11155111/0x44F48Bc1B924DD43e0c61D4C04472cb8eA5409a6) |
| AgroStaking | [`0x44bcBC06E08BB6f7ec5023cA988875F3CdBE8196`](https://sepolia.etherscan.io/address/0x44bcBC06E08BB6f7ec5023cA988875F3CdBE8196) | [Sourcify](https://repo.sourcify.dev/11155111/0x44bcBC06E08BB6f7ec5023cA988875F3CdBE8196) |
| AgroDAO | [`0x921764a5cb266B76790E1484A7024473E778f867`](https://sepolia.etherscan.io/address/0x921764a5cb266B76790E1484A7024473E778f867) | [Sourcify](https://repo.sourcify.dev/11155111/0x921764a5cb266B76790E1484A7024473E778f867) |

O frontend já aponta para esses contratos. Sem o `frontend/.env.local`, ele abre na Sepolia. Emitir lotes neles exige autorização de quem publicou.

Para colocar o app na Vercel, importe o repositório e escolha `frontend` como pasta raiz. Não precisa de variáveis de ambiente.

Para publicar os seus, preencha `SEPOLIA_RPC_URL` e `SEPOLIA_PRIVATE_KEY` no `.env` e rode `npm run deploy:sepolia`.

## Por dentro do código

| Onde | O que tem |
|---|---|
| [`contracts/`](contracts) | Os quatro contratos e os mocks usados nos testes |
| [`test/`](test) | 159 testes dos contratos |
| [`test/foundry/`](test/foundry) | O harness, que tenta quebrar os contratos com ações aleatórias |
| [`ignition/modules/`](ignition/modules) | Publicação na Sepolia e na rede local |
| [`scripts/`](scripts) | Os comandos de terminal, com ethers.js |
| [`frontend/`](frontend) | As telas, em Next.js |
| [`docs/`](docs) | [Arquitetura](docs/ARCHITECTURE.md) e [análise de segurança](docs/AUDIT.md) |

## Testes e segurança

```bash
npm run compile
npm test
```

Além dos 159 testes, um **harness** feito com Foundry sorteia milhares de sequências de depósito, saque, voto e passagem do tempo. Depois de cada ação, ele confere regras que nunca podem falhar:

| Regra | Contrato |
|---|---|
| O saldo cobre todos os depósitos | AgroStaking |
| Todo mundo consegue sacar o que depositou | AgroStaking |
| Uma taxa nova não muda o que já rendeu | AgroStaking |
| Uma proposta é executada no máximo uma vez | AgroDAO |
| Uma proposta derrotada não volta atrás | AgroDAO |
| Os votos não passam do total de AGRO | AgroDAO |

Para rodar, instale o [Foundry](https://getfoundry.sh) e use:

```bash
git submodule update --init
npm run test:harness
```

O GitHub Actions roda os testes, o harness, o Slither e a compilação do frontend a cada pull request e a cada push na `main`. As falhas já encontradas e corrigidas estão em [`docs/AUDIT.md`](docs/AUDIT.md). Não houve auditoria externa.

## Licença

[MIT](LICENSE)
