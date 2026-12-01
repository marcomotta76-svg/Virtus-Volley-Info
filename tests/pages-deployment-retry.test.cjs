"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const workflow = fs.readFileSync(".github/workflows/pages.yml","utf8");
test("Pages: archivio caricato una sola volta e unico per run_attempt",()=>{
  assert.equal((workflow.match(/uses: actions\/upload-pages-artifact@v3/g)||[]).length,1);
  assert.match(workflow,/name: github-pages-\$\{\{ github\.run_attempt \}\}/);
  assert.equal((workflow.match(/artifact_name: github-pages-\$\{\{ github\.run_attempt \}\}/g)||[]).length,3);
});
test("Pages: ritenta solo la pubblicazione, con attese e fallimento finale non mascherato",()=>{
  assert.equal((workflow.match(/uses: actions\/deploy-pages@v4/g)||[]).length,3);
  assert.match(workflow,/id: deployment_1[\s\S]*?continue-on-error: true/);
  assert.match(workflow,/id: deployment_2[\s\S]*?continue-on-error: true/);
  assert.match(workflow,/id: deployment_3[\s\S]*?artifact_name:/);
  assert.match(workflow,/run: sleep 12/);
  assert.match(workflow,/run: sleep 35/);
  assert.equal((workflow.match(/continue-on-error: true/g)||[]).length,2);
});
test("Pages: salva archivio FIPAV solo dopo deploy riuscito",()=>{
  const deploy=workflow.indexOf("- id: deployment_3");
  const save=workflow.indexOf("- name: Conserva ultima copia verificata in GitHub");
  assert.ok(deploy>0&&save>deploy);
  assert.match(workflow,/steps\.deployment_1\.outputs\.page_url \|\| steps\.deployment_2\.outputs\.page_url \|\| steps\.deployment_3\.outputs\.page_url/);
});
