import Ajv from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { readFileSync } from "node:fs";
const schema = JSON.parse(
  readFileSync(
    new URL("../datasets/schemas/contracts.schema.json", import.meta.url),
    "utf8",
  ),
);
const ajv = new Ajv({ allErrors: true, strict: true });
addFormats(ajv);
ajv.addSchema(schema);
export function validateContract(name, value) {
  const validate = ajv.getSchema(`${schema.$id}#/$defs/${name}`);
  if (!validate(value))
    throw new Error(`${name}: ${ajv.errorsText(validate.errors)}`);
  return value;
}
