import { compile } from "json-schema-to-typescript";
import { readFile, writeFile } from "node:fs/promises";
const schema = JSON.parse(
  await readFile("datasets/schemas/contracts.schema.json", "utf8"),
);
const result = await compile(
  {
    $defs: schema.$defs,
    type: "object",
    properties: Object.fromEntries(
      Object.keys(schema.$defs).map((k) => [k, { $ref: `#/$defs/${k}` }]),
    ),
  },
  "ContractModels",
  {
    bannerComment:
      "/* Generated from contracts.schema.json. Run node scripts/generate-types.mjs. */",
    additionalProperties: false,
    ignoreMinAndMaxItems: true,
  },
);
if (process.argv.includes("--check")) {
  if (
    (await readFile("packages/contracts/src/generated.ts", "utf8")) !== result
  )
    throw new Error("Generated contracts are out of date");
} else await writeFile("packages/contracts/src/generated.ts", result);
