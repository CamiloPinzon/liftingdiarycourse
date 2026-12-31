---
description: Document the coding standards for a specific layer of the app
argument-hint: [layer] ["focus areas"]
arguments: [layer, focus]
disable-model-invocation: true
---

Document the coding standards for one layer of this application.

- Layer: $layer
- Focus areas: $focus
- Output file: docs/$layer.md

If the layer is empty, ask for it and stop. If the focus areas are empty,
cover the most significant conventions you find in the layer.

## Process

1. Locate the code that belongs to this layer. If you can't identify it
   with confidence, ask before continuing.
2. Read CLAUDE.md, the linter, formatter and TypeScript configs, and any
   existing files in docs/.
3. Review several representative files and identify the patterns actually
   in use for the focus areas.
4. If the output file already exists, update it and preserve content that
   is still accurate. Otherwise, create it.
5. Run the docs-indexer agent so CLAUDE.md references the output file.
   Do this every time, even if the file already existed.

## Document structure

1. **Overview**: the layer's responsibility and where its code lives.
2. **Standards**: one subsection per focus area. For each rule, include:
   - The rule, stated as a clear directive
   - A one-sentence rationale
   - A short example from this codebase, with its file path
   - A counterexample, only when it helps avoid a likely mistake
3. **Checklist**: the key rules as verifiable items for code review.

## Constraints

- Base every rule on evidence from the codebase or its configuration.
  Do not add generic best practices.
- Where the code is inconsistent, don't choose silently: list the
  variants under "Open questions" with a recommendation.
- Don't repeat rules already enforced by the linter or formatter;
  reference the config instead.
- Be concise and specific. Avoid vague rules such as "write clean code".
- Do not modify any file other than the output file, except that the
  docs-indexer agent (step 5) may update CLAUDE.md.

When finished, summarize the standards documented, any open questions, and
the lines the docs-indexer added to CLAUDE.md.