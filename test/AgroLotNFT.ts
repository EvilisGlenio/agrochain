import { loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";
import { expect } from "chai";
import hre from "hardhat";
import { AgroLotNFT__factory } from "../typechain-types";

const { ethers } = hre;

function lotData(productType: string, overrides: Record<string, unknown> = {}) {
  return {
    productType,
    description: "Safra 2026",
    weightKg: 2500n,
    harvestedAt: 1_760_000_000n,
    origin: "Mossoró, RN",
    producerCode: "PROD-00182",
    certification: "Orgânico",
    ...overrides,
  };
}

const Stage = { Harvest: 0, Transport: 1, Storage: 2, Sale: 3 };

function decodeMetadata(uri: string) {
  return JSON.parse(Buffer.from(uri.split(",")[1], "base64").toString("utf8"));
}

describe("AgroLotNFT", function () {
  async function deployAgroLotNFTFixture() {
    const [admin, user] = await ethers.getSigners();

    const nft = await new AgroLotNFT__factory(admin).deploy(admin.address);
    await nft.waitForDeployment();

    return { nft, admin, user };
  }

  describe("deployment", function () {
    it("deploys with correct name and symbol", async function () {
      const { nft } = await loadFixture(deployAgroLotNFTFixture);

      expect(await nft.name()).to.equal("AgroChain Lot");
      expect(await nft.symbol()).to.equal("ALOT");
    });

    it("starts nextTokenId at zero", async function () {
      const { nft } = await loadFixture(deployAgroLotNFTFixture);

      expect(await nft.nextTokenId()).to.equal(0n);
    });

    it("grants the initial roles to the admin", async function () {
      const { nft, admin } = await loadFixture(deployAgroLotNFTFixture);

      expect(await nft.hasRole(await nft.DEFAULT_ADMIN_ROLE(), admin.address)).to.equal(true);
      expect(await nft.hasRole(await nft.MINTER_ROLE(), admin.address)).to.equal(true);
      expect(await nft.hasRole(await nft.PAUSER_ROLE(), admin.address)).to.equal(true);
    });

    it("reverts when deployed with the zero address admin", async function () {
      const AgroLotNFT = await ethers.getContractFactory("AgroLotNFT");

      await expect(AgroLotNFT.deploy(ethers.ZeroAddress)).to.be.revertedWith("invalid admin");
    });
  });

  describe("access control", function () {
    it("allows accounts with MINTER_ROLE to mint lots", async function () {
      const { nft, admin } = await loadFixture(deployAgroLotNFTFixture);

      await nft.connect(admin).mintLot(lotData("queijo"));

      expect(await nft.ownerOf(0n)).to.equal(admin.address);
    });

    it("reverts mintLot for accounts without MINTER_ROLE", async function () {
      const { nft, user } = await loadFixture(deployAgroLotNFTFixture);

      await expect(
        nft.connect(user).mintLot(lotData("queijo"))
      ).to.be.revertedWithCustomError(nft, "AccessControlUnauthorizedAccount");
    });

    it("allows accounts with PAUSER_ROLE to pause", async function () {
      const { nft, admin } = await loadFixture(deployAgroLotNFTFixture);

      await nft.connect(admin).pause();

      expect(await nft.paused()).to.equal(true);
    });

    it("reverts pause for accounts without PAUSER_ROLE", async function () {
      const { nft, user } = await loadFixture(deployAgroLotNFTFixture);

      await expect(nft.connect(user).pause()).to.be.revertedWithCustomError(
        nft,
        "AccessControlUnauthorizedAccount"
      );
    });

    it("allows accounts with PAUSER_ROLE to unpause", async function () {
      const { nft, admin } = await loadFixture(deployAgroLotNFTFixture);

      await nft.connect(admin).pause();
      await nft.connect(admin).unpause();

      expect(await nft.paused()).to.equal(false);
    });

    it("reverts unpause for accounts without PAUSER_ROLE", async function () {
      const { nft, admin, user } = await loadFixture(deployAgroLotNFTFixture);

      await nft.connect(admin).pause();

      await expect(nft.connect(user).unpause()).to.be.revertedWithCustomError(
        nft,
        "AccessControlUnauthorizedAccount"
      );
    });
  });

  describe("minting", function () {
    it("creates the first lot with tokenId zero", async function () {
      const { nft, admin } = await loadFixture(deployAgroLotNFTFixture);

      await nft.connect(admin).mintLot(lotData("queijo"));

      expect(await nft.ownerOf(0n)).to.equal(admin.address);
    });

    it("increments nextTokenId after each mint", async function () {
      const { nft, admin } = await loadFixture(deployAgroLotNFTFixture);

      await nft.connect(admin).mintLot(lotData("queijo"));
      expect(await nft.nextTokenId()).to.equal(1n);

      await nft.connect(admin).mintLot(lotData("cafe"));
      expect(await nft.nextTokenId()).to.equal(2n);
    });

    it("builds the metadata on-chain", async function () {
      const { nft, admin } = await loadFixture(deployAgroLotNFTFixture);

      await nft.connect(admin).mintLot(lotData("queijo"));
      const metadata = decodeMetadata(await nft.tokenURI(0n));

      expect(metadata.name).to.equal("Lote #0");
      expect(metadata.description).to.equal("Safra 2026");
      expect(metadata.image).to.match(/^data:image\/svg\+xml;base64,/);
      expect(metadata.attributes).to.deep.include({ trait_type: "Origem", value: "Mossoró, RN" });
      expect(metadata.attributes).to.deep.include({ trait_type: "Peso (kg)", value: 2500 });
      expect(metadata.attributes).to.deep.include({ trait_type: "Certificação", value: "Orgânico" });
    });

    it("keeps the metadata valid with quotes and line breaks, and skips empty fields", async function () {
      const { nft, admin } = await loadFixture(deployAgroLotNFTFixture);
      const description = 'Queijo "curado"\\ 90 dias\n","name":"falso';

      await nft
        .connect(admin)
        .mintLot(lotData("queijo", { description, producerCode: "", certification: "" }));
      const metadata = decodeMetadata(await nft.tokenURI(0n));

      expect(metadata.name).to.equal("Lote #0");
      expect(metadata.description).to.equal(description);
      expect(metadata.attributes).to.have.length(4);
    });

    it("stores the lot data on-chain", async function () {
      const { nft, admin } = await loadFixture(deployAgroLotNFTFixture);
      const productType = "queijo";

      await nft.connect(admin).mintLot(lotData(productType));

      const lot = await nft.getLot(0n);

      expect(lot.producer).to.equal(admin.address);
      expect(lot.data.productType).to.equal(productType);
      expect(lot.data.weightKg).to.equal(2500n);
      expect(lot.data.harvestedAt).to.equal(1_760_000_000n);
      expect(lot.data.origin).to.equal("Mossoró, RN");
      expect(lot.createdAt).to.be.greaterThan(0n);
    });

    it("emits LotMinted with the expected arguments", async function () {
      const { nft, admin } = await loadFixture(deployAgroLotNFTFixture);
      const productType = "queijo";

      await expect(nft.connect(admin).mintLot(lotData(productType)))
        .to.emit(nft, "LotMinted")
        .withArgs(0n, admin.address, productType);
    });

    it("assigns sequential token IDs across multiple mints", async function () {
      const { nft, admin } = await loadFixture(deployAgroLotNFTFixture);

      await nft.connect(admin).mintLot(lotData("queijo"));
      await nft.connect(admin).mintLot(lotData("cafe"));

      expect(await nft.ownerOf(0n)).to.equal(admin.address);
      expect(await nft.ownerOf(1n)).to.equal(admin.address);
      expect(await nft.nextTokenId()).to.equal(2n);
    });

    it("reverts when required data is missing or invalid", async function () {
      const { nft, admin } = await loadFixture(deployAgroLotNFTFixture);
      const mint = (overrides: Record<string, unknown>) => nft.connect(admin).mintLot(lotData("queijo", overrides));

      await expect(mint({ productType: "" })).to.be.revertedWith("empty product");
      await expect(mint({ origin: "" })).to.be.revertedWith("empty origin");
      await expect(mint({ weightKg: 0n })).to.be.revertedWith("invalid weight");
      await expect(mint({ harvestedAt: 0n })).to.be.revertedWith("invalid harvest date");
      await expect(mint({ harvestedAt: 9_999_999_999n })).to.be.revertedWith("invalid harvest date");
      await expect(mint({ description: "a".repeat(161) })).to.be.revertedWith("text too long");
    });

    it("reverts reads of a lot that does not exist", async function () {
      const { nft } = await loadFixture(deployAgroLotNFTFixture);

      for (const read of [nft.getLot, nft.getHistory, nft.tokenURI, nft.isClosed]) {
        await expect(read(9n)).to.be.revertedWithCustomError(nft, "ERC721NonexistentToken");
      }
    });
  });

  describe("history", function () {
    async function deployMintedLotFixture() {
      const fixture = await deployAgroLotNFTFixture();
      await fixture.nft.connect(fixture.admin).mintLot(lotData("queijo"));
      return fixture;
    }

    it("starts with the harvest", async function () {
      const { nft, admin } = await loadFixture(deployMintedLotFixture);
      const history = await nft.getHistory(0n);

      expect(history).to.have.length(1);
      expect(history[0].stage).to.equal(Stage.Harvest);
      expect(history[0].author).to.equal(admin.address);
      expect(history[0].location).to.equal("Mossoró, RN");
    });

    it("lets the owner record stages in order", async function () {
      const { nft, admin } = await loadFixture(deployMintedLotFixture);

      await expect(nft.connect(admin).addEvent(0n, Stage.Transport, "BR-304", "Caminhão refrigerado"))
        .to.emit(nft, "LotEventAdded")
        .withArgs(0n, Stage.Transport, admin.address, "BR-304");
      await nft.connect(admin).addEvent(0n, Stage.Storage, "Natal, RN", "");

      const history = await nft.getHistory(0n);
      expect(history.map((item) => Number(item.stage))).to.deep.equal([0, 1, 2]);
      expect(history[1].note).to.equal("Caminhão refrigerado");
    });

    it("only accepts the owner or a HANDLER_ROLE account", async function () {
      const { nft, admin, user } = await loadFixture(deployMintedLotFixture);
      const add = () => nft.connect(user).addEvent(0n, Stage.Transport, "BR-304", "");

      await expect(add()).to.be.revertedWith("not authorized");

      await nft.connect(admin).grantRole(await nft.HANDLER_ROLE(), user.address);
      await add();
      expect((await nft.getHistory(0n))[1].author).to.equal(user.address);
    });

    it("moves the right to record stages along with the NFT", async function () {
      const { nft, admin, user } = await loadFixture(deployMintedLotFixture);

      await nft.connect(admin).transferFrom(admin.address, user.address, 0n);

      await expect(nft.connect(admin).addEvent(0n, Stage.Sale, "Natal, RN", "")).to.be.revertedWith("not authorized");
      await nft.connect(user).addEvent(0n, Stage.Sale, "Natal, RN", "");
    });

    it("closes the history after the sale", async function () {
      const { nft, admin } = await loadFixture(deployMintedLotFixture);

      expect(await nft.isClosed(0n)).to.equal(false);
      await nft.connect(admin).addEvent(0n, Stage.Sale, "Feira de Natal", "");
      expect(await nft.isClosed(0n)).to.equal(true);

      await expect(nft.connect(admin).addEvent(0n, Stage.Transport, "BR-304", "")).to.be.revertedWith("lot already sold");
    });

    it("rejects a second harvest, an empty place, long text and paused use", async function () {
      const { nft, admin } = await loadFixture(deployMintedLotFixture);
      const add = (stage: number, location: string, note = "") => nft.connect(admin).addEvent(0n, stage, location, note);

      await expect(add(Stage.Harvest, "Natal")).to.be.revertedWith("harvest already recorded");
      await expect(add(Stage.Transport, "")).to.be.revertedWith("empty location");
      await expect(add(Stage.Transport, "Natal", "a".repeat(161))).to.be.revertedWith("text too long");

      await nft.connect(admin).pause();
      await expect(add(Stage.Transport, "Natal")).to.be.revertedWithCustomError(nft, "EnforcedPause");
    });
  });

  describe("pausing", function () {
    it("blocks mintLot while paused", async function () {
      const { nft, admin } = await loadFixture(deployAgroLotNFTFixture);

      await nft.connect(admin).pause();

      await expect(
        nft.connect(admin).mintLot(lotData("queijo"))
      ).to.be.revertedWithCustomError(nft, "EnforcedPause");
    });

    it("blocks transferFrom while paused", async function () {
      const { nft, admin, user } = await loadFixture(deployAgroLotNFTFixture);

      await nft.connect(admin).mintLot(lotData("queijo"));
      await nft.connect(admin).pause();

      await expect(
        nft.connect(admin).transferFrom(admin.address, user.address, 0n)
      ).to.be.revertedWithCustomError(nft, "EnforcedPause");
    });

    it("blocks safeTransferFrom while paused", async function () {
      const { nft, admin, user } = await loadFixture(deployAgroLotNFTFixture);

      await nft.connect(admin).mintLot(lotData("queijo"));
      await nft.connect(admin).pause();

      await expect(
        nft["safeTransferFrom(address,address,uint256)"](admin.address, user.address, 0n)
      ).to.be.revertedWithCustomError(nft, "EnforcedPause");
    });

    it("allows transfers again after unpause", async function () {
      const { nft, admin, user } = await loadFixture(deployAgroLotNFTFixture);

      await nft.connect(admin).mintLot(lotData("queijo"));
      await nft.connect(admin).pause();
      await nft.connect(admin).unpause();
      await nft.connect(admin).transferFrom(admin.address, user.address, 0n);

      expect(await nft.ownerOf(0n)).to.equal(user.address);
    });
  });
});
