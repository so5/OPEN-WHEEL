/* global console, process */
// fail if the coverage of a pull request is lower than that of its base. The tests of the base are not run again:
// the result of the base which storeCoverage.sh kept in the branch coverage-data is used, or that of its newest
// ancestor which has one
// usage: node .github/scripts/coverageGate.mjs <coverage-summary.json of the pull request> <directory in coverage-data>
// set ALLOW_DECREASE=true to report a decrease without failing
// set MAX_DECREASE=<percentage points> to accept a decrease up to it (for a coverage which varies from run to run)
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const metrics = ["lines", "branches"];
const dataBranch = "coverage-data";

/**
 * compare the total coverage of the base and of the pull request
 * @param {object} base - istanbul json-summary of the base (only "total" is used)
 * @param {object} head - istanbul json-summary of the pull request
 * @param {number} maxDecrease - decrease in percentage points which is accepted
 * @returns {{rows: object[], decreased: string[]}} - percentage of each metric and the metrics which decreased
 */
export const compareCoverage = (base, head, maxDecrease = 0) => {
  const rows = metrics.map((name) => {
    const [before, after] = [base, head].map((summary) => {
      const pct = summary.total?.[name]?.pct;
      if (typeof pct !== "number") {
        throw new TypeError(`no number for the coverage of ${name}: ${pct}`);
      }
      return pct;
    });
    return { name, before, after };
  });
  return {
    rows,
    decreased: rows.filter((e) => {
      // compared in 1/100 points, so that 0.1 + 0.2 is not a problem
      return Math.round(e.before * 100) - Math.round(e.after * 100) > Math.round(maxDecrease * 100);
    }).map((e) => {
      return e.name;
    }),
  };
};

/**
 * find the newest commit which has a stored result
 * @param {string[]} shas - commits, newest first
 * @param {(sha: string) => Promise<object|null>} read - returns the stored summary of the commit, or null
 * @returns {Promise<{sha: string, summary: object}|null>} - the result found, or null
 */
export const findBaseline = async (shas, read) => {
  for (const sha of shas) {
    const summary = await read(sha);
    if (summary !== null) {
      return { sha, summary };
    }
  }
  return null;
};

const git = (...args) => {
  return execFileSync("git", args, { encoding: "utf8" });
};

const readFromBranch = (dir) => {
  git("fetch", "--quiet", "origin", dataBranch);
  const files = new Set(git("ls-tree", "--name-only", "FETCH_HEAD", `${dir}/`).split("\n"));
  return async (sha) => {
    const file = `${dir}/${sha}.json`;
    return files.has(file) ? JSON.parse(git("show", `FETCH_HEAD:${file}`)) : null;
  };
};

const main = async (headFile, dir) => {
  if (!headFile || !dir) {
    throw new Error("usage: coverageGate.mjs <coverage-summary.json> <directory in coverage-data>");
  }
  if (git("ls-remote", "origin", `refs/heads/${dataBranch}`) === "") {
    console.log(`::warning::nothing to compare with: the branch ${dataBranch} does not exist yet`);
    return;
  }
  // the first parent of the merge commit of a pull request is its base
  const shas = git("log", "--first-parent", "--format=%H", "-n", "20", "HEAD^1").split("\n")
    .filter(Boolean);
  const found = await findBaseline(shas, readFromBranch(dir));
  if (found === null) {
    console.log(`::warning::nothing to compare with: no stored coverage of ${dir} for the ${shas.length} newest commits of the base`);
    return;
  }
  const maxDecrease = Number(process.env.MAX_DECREASE || 0);
  if (!(maxDecrease >= 0)) {
    throw new TypeError(`MAX_DECREASE must be a number of percentage points: ${process.env.MAX_DECREASE}`);
  }
  const { rows, decreased } = compareCoverage(found.summary, JSON.parse(fs.readFileSync(headFile, "utf8")),
    maxDecrease);
  const report = [
    `### coverage (${dir})`,
    `| | base (${found.sha.slice(0, 8)}) | pull request |`,
    "|---|---|---|",
    ...rows.map((e) => {
      return `| ${e.name} | ${e.before}% | ${e.after}% |`;
    }),
    ...(maxDecrease > 0 ? ["", `a decrease up to ${maxDecrease} points is accepted`] : []),
  ].join("\n");
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
  }
  if (decreased.length === 0) {
    return;
  }
  const message = `the coverage of ${dir} (${decreased.join(" and ")}) decreased`;
  if (process.env.ALLOW_DECREASE === "true") {
    console.log(`::warning::${message} (allowed by the label coverage-decrease-ok of the pull request)`);
    return;
  }
  console.log(`::error::${message}`);
  process.exitCode = 1;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(...process.argv.slice(2));
}
