#!/usr/bin/env node
/**
 * Read-only Informat caller for the UFH weekly report.
 * Reads production credentials from ufh-week-report.env and injects them
 * only into the child process that runs call_informat.js.
 * Never prints or writes token values. Never modifies the informat skill .env.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const DEFAULT_ENV_PATH = path.join(__dirname, "..", "ufh-week-report.env");
const EXPECTED_HOST = "https://next.ufh.com.cn/";
const APP_ID = "qyghtk9klj448";

const WRITE_HINT = /(create|save|edit|update|delete|add|remove|set|move|sort|publish)/i;

const ALLOWED_METHODS = new Set([
  "_query_all_table_list",
  "_query_table_define",
  "_query_table_record_list",
  "_query_table_record_list_count",
  "_get_current_time",
  "_wb_get_login_info",
]);

function usage() {
  console.error(
    "Usage: node call-informat-prod-readonly.js <method> --caller <call_informat.js> [--env <ufh-week-report.env>] [--out file] [--file params.json] [--appId id] [--threadId id] [json]"
  );
}

function fail(error, extra, exitCode) {
  console.error(JSON.stringify(Object.assign({ ok: false, error: error }, extra || {})));
  process.exit(exitCode || 1);
}

function parseEnvFile(filePath) {
  const raw = fs.readFileSync(filePath, "utf8");
  const config = {};
  raw.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.charAt(0) === "#") return;
    const idx = trimmed.indexOf("=");
    if (idx === -1) return;
    config[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
  });
  return config;
}

function normalizeHost(host) {
  return String(host || "").trim().replace(/\/+$/, "") + "/";
}

function parseArgs(argv) {
  const consumed = new Array(argv.length).fill(false);
  let envPath = DEFAULT_ENV_PATH;
  let callerPath = null;
  let outFile = null;

  function takeValue(index, flag) {
    const value = argv[index + 1];
    if (value == null || String(value).startsWith("-")) {
      fail("missing_flag_value", { flag: flag }, 2);
    }
    consumed[index] = true;
    consumed[index + 1] = true;
    return value;
  }

  for (let i = 0; i < argv.length; i++) {
    if (consumed[i]) continue;
    if (argv[i] === "-h" || argv[i] === "--help") {
      usage();
      process.exit(2);
    }
    if (argv[i] === "--env") {
      envPath = takeValue(i, "--env");
      continue;
    }
    if (argv[i] === "--caller") {
      callerPath = takeValue(i, "--caller");
      continue;
    }
    if (argv[i] === "--out") {
      outFile = takeValue(i, "--out");
      continue;
    }
  }

  const rest = argv.filter((_, index) => !consumed[index]);
  return {
    method: rest[0] || null,
    forwarded: rest.slice(1),
    envPath: envPath,
    callerPath: callerPath,
    outFile: outFile,
  };
}

function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0) {
    usage();
    process.exit(2);
  }

  const parsed = parseArgs(argv);
  const method = parsed.method;
  if (!method) {
    usage();
    process.exit(2);
  }
  if (WRITE_HINT.test(method) || !ALLOWED_METHODS.has(method)) {
    fail("blocked_non_readonly_method", { method: method }, 3);
  }
  if (!parsed.callerPath) {
    fail("caller_required", null, 2);
  }

  const envPath = path.resolve(parsed.envPath);
  const callerPath = path.resolve(parsed.callerPath);

  if (!fs.existsSync(envPath)) {
    fail("prod_env_missing", { path: envPath });
  }
  if (!fs.existsSync(callerPath)) {
    fail("caller_missing", { path: callerPath });
  }

  const prod = parseEnvFile(envPath);
  const host = normalizeHost(prod.INFORMAT_HOST);
  const token = String(prod.INFORMAT_AGENT_TOKEN || "").trim();
  const tokenSet = token.length > 0;

  if (host !== EXPECTED_HOST) {
    fail("unexpected_host", {
      host: host,
      expected: EXPECTED_HOST,
      tokenSet: tokenSet,
      tokenLength: token.length,
    });
  }
  if (!tokenSet) {
    fail("token_empty", {
      host: host,
      tokenSet: false,
      tokenLength: 0,
    });
  }

  let hasAppId = false;
  parsed.forwarded.forEach((arg) => {
    if (arg === "--appId") hasAppId = true;
  });

  const childArgs = [callerPath, method].concat(parsed.forwarded);
  if (!hasAppId && !method.startsWith("_wb_") && method !== "_get_current_time") {
    childArgs.push("--appId", APP_ID);
  }

  const childEnv = Object.assign({}, process.env, {
    INFORMAT_HOST: host,
    INFORMAT_AGENT_TOKEN: token,
  });
  delete childEnv.INFORMAT_AGENT_ENFORCE_THREAD_ID;

  const result = spawnSync(process.execPath, childArgs, {
    env: childEnv,
    encoding: "utf8",
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024,
  });

  const meta = {
    ok: result.status === 0,
    method: method,
    host: host,
    tokenSet: tokenSet,
    tokenLength: token.length,
    devEnvUntouched: true,
    exitCode: result.status,
  };

  if (result.error) {
    meta.error = result.error.message;
  }

  let stdout = result.stdout || "";
  let stderr = result.stderr || "";
  if (token && stdout.includes(token)) stdout = stdout.split(token).join("[REDACTED_TOKEN]");
  if (token && stderr.includes(token)) stderr = stderr.split(token).join("[REDACTED_TOKEN]");

  const payload = { meta: meta, stdout: stdout, stderr: stderr };

  if (parsed.outFile) {
    const outFile = path.resolve(parsed.outFile);
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, JSON.stringify(payload, null, 2), "utf8");
    console.log(JSON.stringify(Object.assign({}, meta, { outFile: outFile })));
  } else {
    if (stderr) console.error(stderr);
    if (stdout) process.stdout.write(stdout);
    if (!stdout && !stderr) console.log(JSON.stringify(meta));
  }

  process.exit(result.status == null ? 1 : result.status);
}

main();
