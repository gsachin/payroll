#!/usr/bin/env node
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const yaml = require("js-yaml");

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../..");
const specPath = resolve(repoRoot, "handoff/openapi.yaml");
const outputDir = resolve(
  here,
  "../core/network/src/main/kotlin/com/payroll/mobile/network/generated",
);

const spec = yaml.load(readFileSync(specPath, "utf8"));

const SELECTED_OPERATIONS = [
  "getAppConfig",
  "login",
  "refresh",
  "logout",
  "getMe",
  "getCapabilities",
  "registerDeviceKey",
  "setPin",
  "stepUpChallenge",
  "stepUpVerify",
  "listProjects",
  "getRoster",
  "markAttendance",
  "getOverview",
  "getAttendanceReport",
  "exportAttendance",
  "getDayHistory",
  "correctDay",
  "listPeople",
  "createPerson",
  "getPerson",
  "updatePerson",
  "deleteTestPerson",
  "archivePerson",
  "createUpload",
  "finalizeUpload",
  "previewImport",
  "commitImport",
  "listClients",
  "createClient",
  "updateClient",
  "createProject",
  "updateProject",
  "listJobRoles",
  "createJobRole",
  "updateJobRole",
  "listPlacements",
  "createPlacement",
  "updatePlacement",
  "getPayrollSummary",
  "listPayRuns",
  "draftPayRun",
  "getPayRun",
  "lockPayRun",
  "voidPayRun",
  "payLine",
  "reversePayLine",
  "listAdjustments",
  "createAdjustment",
  "listMyPayslips",
  "getMyPayslip",
  "listAdvances",
  "giveAdvance",
  "adjustAdvance",
  "listMyAdvances",
  "exitPerson",
  "getSettlement",
  "finaliseSettlement",
  "paySettlement",
  "previewInvoice",
  "createInvoice",
  "listInvoices",
  "getInvoice",
  "listPayments",
  "recordPayment",
  "createDownload",
  "getMyAttendance",
  "saveTimesheet",
  "getTimesheet",
  "listRequests",
  "createRequest",
  "getRequest",
  "addMessage",
  "decideRequest",
  "cancelRequest",
  "getLeaveBalances",
  "listLeaveTypes",
  "listActivity",
  "commentActivity",
  "listNotifications",
  "readNotification",
  "readAllNotifications",
  "putPushToken",
  "deletePushToken",
  "updatePreferences",
  "changePassword",
  "getOrganization",
];

const operationDefinitions = new Map();
for (const [path, pathItem] of Object.entries(spec.paths ?? {})) {
  for (const [method, operation] of Object.entries(pathItem ?? {})) {
    if (!operation || typeof operation !== "object" || !operation.operationId) {
      continue;
    }
    operationDefinitions.set(operation.operationId, {
      operationId: operation.operationId,
      method: method.toUpperCase(),
      path,
      operation,
      parameters: pathItem.parameters ?? [],
    });
  }
}

const schemaNames = new Set(["Meta"]);
const queue = [];

function refName(schema) {
  if (!schema || typeof schema !== "object") return null;
  if (typeof schema.$ref === "string" && schema.$ref.startsWith("#/components/schemas/")) {
    return schema.$ref.slice("#/components/schemas/".length);
  }
  if (schema.allOf && Array.isArray(schema.allOf)) {
    const names = schema.allOf.map(refName).filter(Boolean);
    return names.length === 1 ? names[0] : null;
  }
  return null;
}

function collectSchema(name) {
  if (!name || schemaNames.has(name)) return;
  if (!spec.components?.schemas?.[name]) {
    throw new Error(`Unknown schema referenced by openapi.yaml: ${name}`);
  }
  schemaNames.add(name);
  queue.push(name);
}

function collectFromSchema(schema) {
  const direct = refName(schema);
  if (direct) {
    collectSchema(direct);
    return;
  }
  if (!schema || typeof schema !== "object") return;
  if (schema.type === "array") collectFromSchema(schema.items);
  if (schema.type === "object" && schema.properties) {
    for (const property of Object.values(schema.properties)) {
      collectFromSchema(property);
    }
  }
  if (schema.additionalProperties && typeof schema.additionalProperties === "object") {
    collectFromSchema(schema.additionalProperties);
  }
}

function responseSchema(operation) {
  const response = operation.responses?.["200"];
  if (!response?.content?.["application/json"]?.schema) return null;
  const schema = response.content["application/json"].schema;
  const data = schema.properties?.data;
  if (!data) return null;
  return data;
}

function requestSchema(operation) {
  return (
    operation.requestBody?.content?.["application/json"]?.schema ?? null
  );
}

collectSchema("FieldError");
collectSchema("Error");

const selectedOperations = SELECTED_OPERATIONS.map((operationId) => {
  const definition = operationDefinitions.get(operationId);
  if (!definition) {
    throw new Error(`Operation not found in openapi.yaml: ${operationId}`);
  }
  const request = requestSchema(definition.operation);
  const response = responseSchema(definition.operation);
  collectFromSchema(request);
  collectFromSchema(response);
  return { ...definition, request, response };
});

while (queue.length > 0) {
  const name = queue.shift();
  const schema = spec.components.schemas[name];
  collectFromSchema(schema);
}

function kotlinName(value) {
  const cleaned = value.replace(/[^A-Za-z0-9_]/g, "_");
  if (/^[0-9]/.test(cleaned)) return `_${cleaned}`;
  return cleaned;
}

function kotlinString(value) {
  return JSON.stringify(value);
}

function typeFor(schema, required) {
  if (!schema || typeof schema !== "object") return required ? "String" : "String?";
  const ref = refName(schema);
  let base;
  if (ref) {
    base = kotlinName(ref);
  } else if (schema.type === "array") {
    const itemType = typeFor(schema.items ?? {}, true).replace(/\?$/, "");
    base = `List<${itemType}>`;
  } else if (schema.type === "integer") {
    base = schema.format === "int64" ? "Long" : "Int";
  } else if (schema.type === "number") {
    base = "Double";
  } else if (schema.type === "boolean") {
    base = "Boolean";
  } else if (schema.type === "object") {
    if (schema.additionalProperties && typeof schema.additionalProperties === "object") {
      const valueType = typeFor(schema.additionalProperties, true).replace(/\?$/, "");
      base = `Map<String, ${valueType}>`;
    } else {
      base = "JsonObject";
    }
  } else {
    base = "String";
  }
  return required ? base : `${base}?`;
}

function mergeAllOf(schema) {
  if (!schema.allOf) return schema;
  const merged = { type: "object", properties: {}, required: [] };
  for (const part of schema.allOf) {
    const name = refName(part);
    const resolved = name ? spec.components.schemas[name] : part;
    Object.assign(merged.properties, resolved.properties ?? {});
    merged.required.push(...(resolved.required ?? []));
  }
  return merged;
}

function renderModel(name, rawSchema) {
  const schema = mergeAllOf(rawSchema);
  const required = new Set(schema.required ?? []);
  const properties = Object.entries(schema.properties ?? {});
  const lines = [`@Serializable`, `data class ${kotlinName(name)}(`];
  properties.forEach(([propertyName, propertySchema], index) => {
    const isRequired = required.has(propertyName);
    const type = typeFor(propertySchema, isRequired);
    const defaultSuffix = isRequired ? "" : " = null";
    const comma = index === properties.length - 1 ? "" : ",";
    lines.push(
      `    @SerialName(${kotlinString(propertyName)})`,
      `    val ${kotlinName(propertyName)}: ${type}${defaultSuffix}${comma}`,
    );
  });
  lines.push(")");
  return lines.join("\n");
}

const sortedSchemas = [...schemaNames].sort();
const models = [
  "package com.payroll.mobile.network.generated",
  "",
  "import kotlinx.serialization.SerialName",
  "import kotlinx.serialization.Serializable",
  "import kotlinx.serialization.json.JsonObject",
  "",
  "@Serializable",
  "data class ApiEnvelope<T>(",
  "    val data: T,",
  "    val requestId: String? = null,",
  "    val meta: Meta? = null,",
  ")",
  "",
  "@Serializable",
  "data class ApiErrorEnvelope(",
  "    val error: Error,",
  "    val requestId: String? = null,",
  ")",
  "",
  ...sortedSchemas.map((name) => renderModel(name, spec.components.schemas[name])),
  "",
].join("\n");

function returnTypeFor(schema) {
  if (!schema) return "Unit";
  const ref = refName(schema);
  const base = ref ? kotlinName(ref) : typeFor(schema, true).replace(/\?$/, "");
  return `ApiEnvelope<${base}>`;
}

function methodNameFor(operationId) {
  return kotlinName(operationId);
}

function requestTypeFor(schema) {
  if (!schema) return null;
  const ref = refName(schema);
  return ref ? kotlinName(ref) : typeFor(schema, true).replace(/\?$/, "");
}

function resolveParameter(parameter) {
  if (typeof parameter?.$ref === "string" && parameter.$ref.startsWith("#/components/parameters/")) {
    const name = parameter.$ref.slice("#/components/parameters/".length);
    return spec.components?.parameters?.[name] ?? parameter;
  }
  return parameter;
}

function methodParameters(definition) {
  const merged = [
    ...(definition.parameters ?? []),
    ...(definition.operation.parameters ?? []),
  ].map(resolveParameter).filter(Boolean);
  // createRequest accepts an optional step-up grant for sensitive profile
  // changes (backend requestService.requireGrantForProfileChange).
  if (
    definition.operationId === "createRequest" &&
    !merged.some((parameter) => parameter.in === "header" && parameter.name === "X-Step-Up-Grant")
  ) {
    merged.push({
      name: "X-Step-Up-Grant",
      in: "header",
      required: false,
      schema: { type: "string" },
    });
  }
  const pathParams = [];
  const required = [];
  const body = [];
  const optional = [];
  for (const parameter of merged) {
    const isRequired = Boolean(parameter.required);
    const parameterName = kotlinName(parameter.name ?? "");
    if (parameter.in === "path") {
      pathParams.push({
        text: `@Path(${kotlinString(parameter.name)}) ${parameterName}: ${typeFor(parameter.schema ?? {}, true)}`,
      });
    } else if (parameter.in === "query") {
      const entry = {
        text: `@Query(${kotlinString(parameter.name)}) ${parameterName}: ${typeFor(parameter.schema ?? {}, isRequired)}${isRequired ? "" : " = null"}`,
      };
      (isRequired ? required : optional).push(entry);
    } else if (parameter.in === "header") {
      const entry = {
        text: `@Header(${kotlinString(parameter.name)}) ${parameterName}: ${typeFor(parameter.schema ?? {}, isRequired)}${isRequired ? "" : " = null"}`,
      };
      (isRequired ? required : optional).push(entry);
    }
  }
  const requestType = requestTypeFor(definition.request);
  if (requestType) {
    body.push({ text: `@Body body: ${requestType}` });
  }
  return [...pathParams, ...required, ...body, ...optional].map((entry) => entry.text);
}

const apiLines = [
  "package com.payroll.mobile.network.generated",
  "",
  "import retrofit2.Response",
  "import retrofit2.http.Body",
  "import retrofit2.http.DELETE",
  "import retrofit2.http.GET",
  "import retrofit2.http.Header",
  "import retrofit2.http.PATCH",
  "import retrofit2.http.POST",
  "import retrofit2.http.Path",
  "import retrofit2.http.Query",
  "",
  "interface MobileApi {",
];

for (const definition of selectedOperations) {
  const annotation = `@${definition.method}(${kotlinString(definition.path.replace(/^\//, ""))})`;
  const parameters = methodParameters(definition).join(", ");
  apiLines.push(
    `    ${annotation}`,
    `    suspend fun ${methodNameFor(definition.operationId)}(${parameters}): Response<${returnTypeFor(definition.response)}>`,
    "",
  );
}
apiLines.push("}");

const contractLines = [
  "package com.payroll.mobile.network.generated",
  "",
  "object GeneratedContract {",
  "    val operations: Map<String, String> = linkedMapOf(",
  ...selectedOperations.map(
    (definition) =>
      `        ${kotlinString(definition.operationId)} to ${kotlinString(`${definition.method} ${definition.path}`)},`,
  ),
  "    )",
  "",
  "    val requiredFields: Map<String, Set<String>> = mapOf(",
  ...sortedSchemas.map((name) => {
    const schema = mergeAllOf(spec.components.schemas[name]);
    const fields = (schema.required ?? []).map(kotlinString).join(", ");
    return `        ${kotlinString(name)} to setOf(${fields}),`;
  }),
  "    )",
  "}",
  "",
];

mkdirSync(outputDir, { recursive: true });
writeFileSync(resolve(outputDir, "Models.kt"), models);
writeFileSync(resolve(outputDir, "MobileApi.kt"), `${apiLines.join("\n")}\n`);
writeFileSync(resolve(outputDir, "GeneratedContract.kt"), contractLines.join("\n"));

console.log(
  `Generated ${sortedSchemas.length} schemas and ${selectedOperations.length} operations from handoff/openapi.yaml`,
);
