const state = {
  prs: [],
  grokConfigured: false,
  selectedId: "42",
  hunkByPr: {},
  running: new Set(),
  explaining: new Set(),
  tokens: {},
};

const rail = document.querySelector("#rail");
const center = document.querySelector("#center");
const inspector = document.querySelector("#inspector");
const context = document.querySelector("#context");
const runButton = document.querySelector("#run");
const runReason = document.querySelector("#run-reason");
const prCount = document.querySelector("#pr-count");

function h(tag, props, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = String(value);
    else if (key === "pressed") node.setAttribute("aria-pressed", value ? "true" : "false");
    else if (key === "disabled") node.disabled = Boolean(value);
    else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    }
    else node.setAttribute(key, String(value));
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

function selectedPr() {
  return state.prs.find((pr) => pr.id === state.selectedId) || state.prs[0] || null;
}

function selectedHunk(pr) {
  if (!pr) return null;
  const current = state.hunkByPr[pr.id];
  if (current && pr.areas.some((area) => area.id === current)) return current;
  return pr.id === "42" ? "pagination" : pr.areas[0]?.id;
}

function areaOf(pr, hunkId) {
  return pr.areas.find((area) => area.id === hunkId) || pr.areas[0];
}

async function load() {
  const response = await fetch("/api/prs");
  const body = await response.json();
  state.prs = body.prs;
  state.grokConfigured = Boolean(body.grokConfigured);
  if (!state.prs.some((pr) => pr.id === state.selectedId)) state.selectedId = state.prs[0]?.id;
  render("reveal");
}

function selectPr(id) {
  state.selectedId = id;
  render("reveal");
}

function selectHunk(prId, hunkId) {
  state.hunkByPr[prId] = hunkId;
  if (state.selectedId === prId) render("reveal");
}

async function runChecks() {
  const pr = selectedPr();
  if (!pr || !pr.runnable || state.running.has(pr.id)) return;
  const prId = pr.id;
  const token = (state.tokens[prId] || 0) + 1;
  state.tokens[prId] = token;
  state.running.add(prId);
  render("preserve");
  try {
    const response = await fetch("/api/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prId }),
    });
    const body = await response.json();
    if (state.tokens[prId] !== token) return;
    if (!response.ok) throw new Error(body.error || "The check failed.");
    state.running.delete(prId);
    await refresh(prId, token);
  } catch (error) {
    if (state.tokens[prId] !== token) return;
    const current = state.prs.find((item) => item.id === prId);
    if (current) current.runError = error.message || "The check failed.";
    render("preserve");
  } finally {
    state.running.delete(prId);
    if (state.tokens[prId] === token) render("preserve");
  }
}

async function refresh(prId, token) {
  const response = await fetch("/api/prs");
  const body = await response.json();
  if (token != null && state.tokens[prId] !== token) return;
  state.grokConfigured = Boolean(body.grokConfigured);
  state.prs = body.prs;
  render("preserve");
}

async function explain() {
  const pr = selectedPr();
  if (!pr || !pr.check || state.explaining.has(pr.id)) return;
  const prId = pr.id;
  state.explaining.add(prId);
  render("preserve");
  try {
    const response = await fetch("/api/explain", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prId }),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "The explanation failed.");
    const current = state.prs.find((item) => item.id === prId);
    if (current) current.explanation = body;
  } catch (error) {
    const current = state.prs.find((item) => item.id === prId);
    if (current) current.explainError = error.message || "The explanation failed.";
  } finally {
    state.explaining.delete(prId);
    render("preserve");
  }
}

function render(mode) {
  const previous = mode === "preserve" ? center.scrollTop : 0;
  const pr = selectedPr();
  prCount.textContent = String(state.prs.length || 0);
  paintTop(pr);
  paintRail();
  paintCenter(pr);
  paintInspector(pr);
  if (mode === "preserve") center.scrollTop = previous;
  else requestAnimationFrame(revealAnchor);
}

function paintTop(pr) {
  context.textContent = pr ? `${pr.repo} · ${pr.baseBranch} ← ${pr.headBranch}` : "";
  document.title = pr ? `Sightline · #${pr.number}` : "Sightline";
  const running = pr && state.running.has(pr.id);
  if (!pr || !pr.runnable) {
    runButton.disabled = true;
    runButton.textContent = "Run checks";
    runReason.textContent = pr ? pr.runDisabledReason : "";
    runButton.setAttribute("aria-describedby", "run-reason");
    return;
  }
  runReason.textContent = "";
  runButton.removeAttribute("aria-describedby");
  runButton.disabled = Boolean(running);
  runButton.textContent = running ? "Running" : pr.check ? "Re-run checks" : "Run checks";
}

function paintRail() {
  rail.replaceChildren(
    ...state.prs.map((pr) =>
      h(
        "button",
        {
          class: "pr",
          type: "button",
          pressed: pr.id === state.selectedId,
          onClick: () => selectPr(pr.id),
        },
        h("span", { class: "num", text: `#${pr.number}` }),
        h("span", { class: "title", text: pr.title }),
        h("span", { class: `meta evidence ${pr.queue.tone}`, text: `${pr.repo} · ${pr.queue.label}` }),
      ),
    ),
  );
}

function paintCenter(pr) {
  if (!pr) {
    center.replaceChildren(h("p", { class: "empty", text: "No pull requests." }));
    return;
  }
  const hunkId = selectedHunk(pr);
  center.replaceChildren(
    h(
      "div",
      { class: "pr-head" },
      h("h2", { text: `#${pr.number} ${pr.title}` }),
      h("p", { class: "branches", text: `${pr.repo} · ${pr.baseBranch} ← ${pr.headBranch}` }),
    ),
    h(
      "section",
      { class: "codebase" },
      h("h3", { text: "Codebase" }),
      h("p", { class: "summary", text: pr.codebase.summary }),
      ...pr.codebase.files.map((file) =>
        h(
          "div",
          { class: "file-row" },
          h("button", {
            class: "file-jump",
            type: "button",
            text: file.path,
            onClick: () => selectHunk(pr.id, file.hunkId),
          }),
          h("span", { class: "role", text: file.role }),
        ),
      ),
    ),
    h(
      "section",
      { class: "review-block" },
      h("h3", { text: "Review areas" }),
      pr.runnable
        ? null
        : h("p", { class: "empty", text: "No checks run for this sample." }),
    ),
    ...pr.areas.map((area) =>
      h(
        "button",
        {
          class: "area",
          type: "button",
          pressed: area.id === hunkId,
          onClick: () => selectHunk(pr.id, area.id),
        },
        h("span", { class: `marker ${area.tone}`, "aria-hidden": "true" }),
        h(
          "span",
          {},
          h("span", { class: "behavior", text: area.behavior }),
          h(
            "span",
            { class: "area-meta" },
            h("span", { class: "location", text: area.location }),
            h("span", { class: `evidence ${area.tone}`, text: area.evidence }),
          ),
        ),
      ),
    ),
    ...pr.diff.map((file) => renderFile(file, hunkId)),
  );
}

function renderFile(file, hunkId) {
  return h(
    "section",
    { class: "diff-file", "data-file": file.path },
    h(
      "div",
      { class: "diff-path" },
      h("span", { text: file.path }),
      h("span", { class: "file-count", text: `+${file.additions} −${file.deletions}` }),
    ),
    h(
      "div",
      { class: "diff-scroll" },
      ...file.lines.map((line) => {
        const hot = line.changed && line.hunkId === hunkId;
        const anchor = hot && line.anchor;
        return h(
          "div",
          {
            class: `diff-line ${line.type}${hot ? " hot" : ""}`,
            "data-hunk": line.hunkId,
            "data-anchor": anchor ? "true" : "false",
          },
          h("span", { class: "ln", text: line.oldLine ?? "" }),
          h("span", { class: "ln", text: line.newLine ?? "" }),
          h("span", { class: "mark", text: line.type === "add" ? "+" : line.type === "del" ? "-" : "" }),
          h("span", { class: "code", text: line.text }),
        );
      }),
    ),
  );
}

function paintInspector(pr) {
  if (!pr) {
    inspector.replaceChildren();
    return;
  }
  const area = areaOf(pr, selectedHunk(pr));
  const blocks = [
    h("h2", { class: "finding", text: area.behavior }),
    h("p", { class: "location", text: area.location }),
    h(
      "p",
      { class: `status evidence ${area.tone}` },
      h("span", { class: `marker ${area.tone}`, "aria-hidden": "true" }),
      area.evidence,
    ),
    h("h3", { class: "section-label", text: "What changed" }),
    area.changed.before
      ? h("pre", { class: "changed del", text: area.changed.before })
      : null,
    area.changed.after ? h("pre", { class: "changed add", text: area.changed.after }) : null,
    h("h3", { class: "section-label", text: "Evidence" }),
    ...evidenceBlocks(pr, area),
  ];
  if (area.question) {
    blocks.push(
      h("h3", { class: "section-label", text: "Reviewer question" }),
      h("p", { class: "question", text: area.question }),
    );
  }
  const explanation = explanationFor(pr, area.id);
  if (explanation) {
    blocks.push(
      h("h3", { class: "section-label", text: explanation.label }),
      explanation.note ? h("p", { class: "note", text: explanation.note }) : null,
      h("p", { class: "explain-copy", text: explanation.area.whyReview }),
    );
    if (explanation.area.reviewerQuestion && explanation.area.reviewerQuestion !== area.question) {
      blocks.push(h("p", { class: "question", text: explanation.area.reviewerQuestion }));
    }
    if (explanation.area.evidenceIds.length) {
      blocks.push(h("p", { class: "meta", text: `Cites ${explanation.area.evidenceIds.join(", ")}` }));
    }
  }
  if (pr.explainError) blocks.push(h("p", { class: "note", text: pr.explainError }));
  if (pr.runnable && pr.check) {
    blocks.push(
      h(
        "button",
        {
          class: "explain",
          type: "button",
          disabled: state.explaining.has(pr.id),
          text: state.explaining.has(pr.id)
            ? "Explaining"
            : state.grokConfigured
              ? "Explain with Grok"
              : "Explain",
          onClick: explain,
        },
      ),
    );
  }
  inspector.replaceChildren(...blocks.filter(Boolean));
}

function explanationFor(pr, hunkId) {
  const match = pr.explanation?.areas?.find((area) => area.hunkId === hunkId);
  if (!match) return null;
  return { label: pr.explanation.label, note: pr.explanation.note, area: match };
}

function evidenceBlocks(pr, area) {
  if (!pr.runnable) {
    return [h("p", { class: "empty", text: "No checks run for this sample." })];
  }
  if (area.id === "completion-log") {
    return [h("p", { class: "empty", text: area.notCovered })];
  }
  if (area.id === "docs") {
    return [h("p", { class: "empty", text: area.lowerReason })];
  }
  if (!pr.check) {
    const waiting = state.running.has(pr.id)
      ? "Running the same check on base and head."
      : "Not run · Run checks to compare base and head.";
    return [h("p", { class: "empty", text: pr.runError || waiting })];
  }
  const base = pr.check.base;
  const head = pr.check.head;
  const blocks = [];
  if (pr.check.reason) blocks.push(h("p", { class: "reason", text: pr.check.reason }));
  if (base.observed && head.observed) {
    blocks.push(
      h("p", { class: "meta", text: "Records the check collected" }),
      h(
        "div",
        { class: head.observed.pass ? "compare" : "compare bad" },
        h("span", { class: "count", text: String(base.observed.actualCount) }),
        h("span", { class: "arrow", text: "→" }),
        h("span", {
          class: head.observed.pass ? "count" : "count bad",
          text: String(head.observed.actualCount),
        }),
      ),
      observationLine("BASE", base),
      observationLine("HEAD", head),
      h("p", { class: "mono", text: base.observed.assertion }),
      h("p", { class: "mono", text: `Base offsets [${base.observed.offsets.join(", ")}]` }),
      h("p", { class: "mono", text: `Head offsets [${head.observed.offsets.join(", ")}]` }),
      h("p", {
        class: "mono",
        text: `First missing ID ${missingLabel(head.observed.firstMissingId)}`,
      }),
    );
  }
  blocks.push(
    h("p", {
      class: "meta",
      text: `Check ${pr.check.checkId || "unknown"} · revision ${pr.check.revision}`,
    }),
  );
  blocks.push(rawDetails(pr.check));
  return blocks;
}

function observationLine(name, side) {
  const pass = side.observed.pass === true && side.exitCode === 0;
  const word = pass ? "PASS" : "FAIL";
  return h("p", {
    class: `obs ${pass ? "pass" : "fail"}`,
    text: `${name} · ${word} · ${side.observed.actualCount}/${side.observed.expectedCount}`,
  });
}

function missingLabel(value) {
  return value == null ? "none" : String(value);
}

function rawDetails(check) {
  return h(
    "details",
    {},
    h("summary", { text: "Raw output" }),
    h("p", { class: "meta", text: "Base stdout" }),
    h("pre", { class: "raw", text: check.base.stdout || "" }),
    h("p", { class: "meta", text: "Base stderr" }),
    h("pre", { class: "raw", text: check.base.stderr || "" }),
    h("p", { class: "meta", text: "Head stdout" }),
    h("pre", { class: "raw", text: check.head.stdout || "" }),
    h("p", { class: "meta", text: "Head stderr" }),
    h("pre", { class: "raw", text: check.head.stderr || "" }),
  );
}

function revealAnchor() {
  const anchor = center.querySelector('[data-anchor="true"]');
  if (!anchor) return;
  const pane = center.getBoundingClientRect();
  const row = anchor.getBoundingClientRect();
  if (row.top >= pane.top + 40 && row.bottom <= pane.bottom) return;
  center.scrollTop += row.top - pane.top - 80;
}

runButton.addEventListener("click", runChecks);
load();
