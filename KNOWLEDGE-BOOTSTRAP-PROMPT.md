# Knowledge bootstrap prompt

Used once per product (or area) to turn raw material into `product-knowledge/docs/`. Run Claude from `engineering-framework/`, then paste the prompt below, filling the `<...>`. Review every generated file before trusting it.

```
Build the first version of the product knowledge base for <product/area>.

Inputs (read-only): ../source-material/<subfolder>, and the code in ../repos/<project>.
Output: markdown files under ../product-knowledge/docs/, following ../PRODUCT-KNOWLEDGE-GUIDE.md.

Work in this order and stop after each step for my review:
1. Inventory: list the source documents and modules you found, and propose which doc files you will create in each area folder. Do not write files yet.
2. After I approve: write the files for ONE area (start with architecture). Each file: Owner (leave as TODO), Last verified (today), short body, links to related files.
3. For every factual claim from code, name the file path; for claims from documents, name the source file. If sources conflict or a fact is missing, list it under "Open questions" in the file instead of guessing.

Rules: never copy secrets or personal data; do not modify anything in ../source-material or ../repos; keep each file under ~200 lines.
```

After the pass, ask Claude to list all "Open questions" across the new files so a human can answer them.
