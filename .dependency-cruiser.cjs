// Import rules from .docs/architecture.md: frontend layers and the pieces.

const SOURCE = "^frontend/src";

// Folders each layer must never import.
const FORBIDDEN_IMPORTS = {
  "types|utils|services": "components|contexts|hooks|labs",
  contexts: "components|hooks|labs",
  hooks: "components|labs",
  components: "contexts|labs",
};

const layerRules = Object.entries(FORBIDDEN_IMPORTS).map(([layers, forbidden]) => ({
  name: "layers-point-inward",
  severity: "error",
  comment: "Imports follow the layer table in .docs/architecture.md section 2.",
  from: { path: `${SOURCE}/(${layers})/` },
  to: { path: `${SOURCE}/(${forbidden})/` },
}));

const PIECES = ["frontend", "backend", "analytics"];

const pieceRules = PIECES.map((piece) => ({
  name: "pieces-share-no-code",
  severity: "error",
  comment: "A piece imports only its own files and its packages.",
  from: { path: `^${piece}/` },
  to: { pathNot: [`^${piece}/`, "(^|/)node_modules/", "^cloudflare:"], dependencyTypesNot: ["core"] },
}));

/** Import rules for the frontend layers and the three pieces. */
module.exports = {
  forbidden: [
    ...layerRules,
    {
      name: "labs-are-leaves",
      severity: "error",
      comment: "Nothing outside labs imports a lab page.",
      from: { pathNot: `${SOURCE}/labs/` },
      to: { path: `${SOURCE}/labs/` },
    },
    ...pieceRules,
    {
      name: "backend-core-is-pure",
      severity: "error",
      comment: "Backend core imports only core files and packages.",
      from: { path: "^backend/src/core/" },
      to: { path: "^backend/", pathNot: "^backend/src/core/" },
    },
    {
      name: "no-circular",
      severity: "error",
      comment: "No import cycles, type-only imports included.",
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules|frontend/vendor" },
    exclude: { path: "\\.observablehq/" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.web.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      mainFields: ["module", "main", "types", "typings"],
    },
  },
};
