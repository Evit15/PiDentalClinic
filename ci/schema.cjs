// Validate offline against Microsoft's downloaded service-schema.json.
const Ajv = require("../backend/node_modules/ajv");
const yaml = require("../backend/node_modules/js-yaml");
const fs = require("node:fs");
const schema = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const validate = new Ajv({ unknownFormats: "ignore", logger: false }).compile(
  schema,
);
for (const name of fs
  .readdirSync(".")
  .filter((n) => /^azure-pipelines-.*\.yml$/.test(n))) {
  const doc = yaml.load(fs.readFileSync(name, "utf8"));
  for (const job of doc.jobs ?? []) {
    if (!job.steps) continue;
    job.steps = job.steps.flatMap((step) =>
      step.template === "ci/backend.yml"
        ? yaml.load(fs.readFileSync(step.template, "utf8")).steps
        : [step],
    );
  }
  if (!validate(doc)) {
    console.error(
      name,
      validate.errors
        .filter(
          (e) => e.keyword !== "anyOf" && e.keyword !== "additionalProperties",
        )
        .map((e) => [e.dataPath, e.message])
        .slice(0, 6),
    );
    process.exitCode = 1;
  } else console.log("PASS", name);
}
