---
name: verify
description: Verification workflow for changes to Mesa a Dois. Use before declaring a Mesa change ready for review.
---
Read docs/PRODUCT.md, docs/DESIGN.md, docs/SECURITY.md and docs/VERIFY.md at the Mesa app root. Run the tests and isolated browser build from that directory. Fix failures within the requested scope. Report what passed, what remains unverified, and the precise changed files. Never test with production accounts or deploy the synthetic build; do not modify other applications.
