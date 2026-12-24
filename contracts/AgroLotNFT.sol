// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import { AccessControl } from "@openzeppelin/contracts/access/AccessControl.sol";
import { Pausable } from "@openzeppelin/contracts/utils/Pausable.sol";
import { ReentrancyGuard } from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import { Base64 } from "@openzeppelin/contracts/utils/Base64.sol";
import { Strings } from "@openzeppelin/contracts/utils/Strings.sol";
import { ERC721 } from "@openzeppelin/contracts/token/ERC721/ERC721.sol";

contract AgroLotNFT is ERC721, AccessControl, Pausable, ReentrancyGuard {
    using Strings for uint256;
    using Strings for string;

    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    /// @notice Transportadoras e armazéns, que registram etapas de lotes que não são deles.
    bytes32 public constant HANDLER_ROLE = keccak256("HANDLER_ROLE");

    /// @notice Tamanho máximo de cada texto, em bytes. Letras com acento ocupam dois.
    uint256 public constant MAX_TEXT_BYTES = 160;

    enum Stage {
        Harvest,
        Transport,
        Storage,
        Sale
    }

    /// @dev O que o produtor informa ao registrar o lote.
    struct LotData {
        string productType;
        string description;
        uint64 weightKg;
        uint64 harvestedAt;
        string origin;
        string producerCode;
        string certification;
    }

    struct Lot {
        LotData data;
        address producer;
        uint64 createdAt;
    }

    struct LotEvent {
        Stage stage;
        address author;
        uint64 recordedAt;
        string location;
        string note;
    }

    uint256 public nextTokenId;

    mapping(uint256 => Lot) private _lots;
    mapping(uint256 => LotEvent[]) private _history;

    event LotMinted(uint256 indexed tokenId, address indexed producer, string productType);
    event LotEventAdded(uint256 indexed tokenId, Stage indexed stage, address indexed author, string location);

    constructor(address admin) ERC721("AgroChain Lot", "ALOT") {
        require(admin != address(0), "invalid admin");

        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(MINTER_ROLE, admin);
        _grantRole(PAUSER_ROLE, admin);
    }

    /// @notice Registra o lote e a colheita, que é sempre a primeira etapa.
    function mintLot(LotData calldata data)
        external
        onlyRole(MINTER_ROLE)
        whenNotPaused
        nonReentrant
        returns (uint256 tokenId)
    {
        require(bytes(data.productType).length > 0, "empty product");
        require(bytes(data.origin).length > 0, "empty origin");
        require(data.weightKg > 0, "invalid weight");
        require(data.harvestedAt > 0 && data.harvestedAt <= block.timestamp, "invalid harvest date");
        _checkText(data.productType);
        _checkText(data.description);
        _checkText(data.origin);
        _checkText(data.producerCode);
        _checkText(data.certification);

        tokenId = nextTokenId;
        nextTokenId += 1;

        Lot storage lot = _lots[tokenId];
        lot.data = data;
        lot.producer = msg.sender;
        lot.createdAt = uint64(block.timestamp);

        emit LotMinted(tokenId, msg.sender, data.productType);
        _addEvent(tokenId, Stage.Harvest, data.origin, "");

        _safeMint(msg.sender, tokenId);
    }

    /// @notice Registra uma etapa depois da colheita. A venda encerra o histórico.
    function addEvent(uint256 tokenId, Stage stage, string calldata location, string calldata note)
        external
        whenNotPaused
    {
        require(_requireOwned(tokenId) == msg.sender || hasRole(HANDLER_ROLE, msg.sender), "not authorized");
        require(stage != Stage.Harvest, "harvest already recorded");
        require(!isClosed(tokenId), "lot already sold");
        require(bytes(location).length > 0, "empty location");
        _checkText(location);
        _checkText(note);

        _addEvent(tokenId, stage, location, note);
    }

    function getLot(uint256 tokenId) external view returns (Lot memory) {
        _requireOwned(tokenId);
        return _lots[tokenId];
    }

    function getHistory(uint256 tokenId) external view returns (LotEvent[] memory) {
        _requireOwned(tokenId);
        return _history[tokenId];
    }

    /// @notice Diz se o lote já foi vendido e não aceita mais etapas.
    function isClosed(uint256 tokenId) public view returns (bool) {
        _requireOwned(tokenId);
        LotEvent[] storage history = _history[tokenId];
        return history[history.length - 1].stage == Stage.Sale;
    }

    function pause() external onlyRole(PAUSER_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(PAUSER_ROLE) {
        _unpause();
    }

    /// @notice Metadados gerados pelo contrato, sem depender de um servidor.
    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        LotData storage data = _lots[tokenId].data;

        bytes memory attributes = abi.encodePacked(
            _textAttribute("Produto", data.productType),
            ",",
            _textAttribute("Origem", data.origin),
            ',{"trait_type":"Peso (kg)","value":',
            uint256(data.weightKg).toString(),
            '},{"trait_type":"Colheita","display_type":"date","value":',
            uint256(data.harvestedAt).toString(),
            "}"
        );

        if (bytes(data.producerCode).length > 0) {
            attributes = abi.encodePacked(attributes, ",", _textAttribute("Produtor", data.producerCode));
        }

        if (bytes(data.certification).length > 0) {
            attributes = abi.encodePacked(attributes, ",", _textAttribute(unicode"Certificação", data.certification));
        }

        bytes memory json = abi.encodePacked(
            '{"name":"Lote #',
            tokenId.toString(),
            '","description":"',
            data.description.escapeJSON(),
            '","image":"',
            _image(tokenId),
            '","attributes":[',
            attributes,
            "]}"
        );

        return string.concat("data:application/json;base64,", Base64.encode(json));
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721, AccessControl)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }

    function _update(address to, uint256 tokenId, address auth)
        internal
        override
        whenNotPaused
        returns (address)
    {
        return super._update(to, tokenId, auth);
    }

    function _addEvent(uint256 tokenId, Stage stage, string calldata location, string memory note) internal {
        _history[tokenId].push(
            LotEvent({
                stage: stage,
                author: msg.sender,
                recordedAt: uint64(block.timestamp),
                location: location,
                note: note
            })
        );

        emit LotEventAdded(tokenId, stage, msg.sender, location);
    }

    function _checkText(string calldata text) internal pure {
        require(bytes(text).length <= MAX_TEXT_BYTES, "text too long");
    }

    function _textAttribute(string memory name, string memory value) internal pure returns (bytes memory) {
        return abi.encodePacked('{"trait_type":"', name, '","value":"', value.escapeJSON(), '"}');
    }

    /// @dev Só o número entra no desenho. Texto digitado por alguém poderia quebrar o SVG.
    function _image(uint256 tokenId) internal pure returns (string memory) {
        bytes memory svg = abi.encodePacked(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#123524"/>',
            '<path d="M200 230V120m0 60c-50 0-70-25-70-60 45 0 70 20 70 60m0-20c0-40 25-60 70-60 0 35-20 60-70 60" ',
            'fill="none" stroke="#7bd66a" stroke-width="10" stroke-linejoin="round"/>',
            '<text x="200" y="310" fill="#fff" font-family="sans-serif" font-size="44" text-anchor="middle">Lote #',
            tokenId.toString(),
            "</text></svg>"
        );

        return string.concat("data:image/svg+xml;base64,", Base64.encode(svg));
    }
}
