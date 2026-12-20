# AIIDF: Artificial Intelligence Integrated Development Framework

Our workspace for AI-assisted development with Claude Code.

```
AIIDF/
├── README.md                       you are here
├── FRAMEWORK-GUIDE.md              framework anatomy, how Claude loads it, permissions, test results
├── PRODUCT-KNOWLEDGE-GUIDE.md      how the product-knowledge base is organised and kept current
├── KNOWLEDGE-BOOTSTRAP-PROMPT.md   prompt used to build the knowledge base from source material
├── engineering-framework/          the framework: run `claude` from here
├── product-knowledge/              curated product knowledge
├── repos/                          product projects, one git repo each (not tracked here)
└── source-material/                raw inputs (read-only reference, not tracked here)
```

**One git repo.** This repo tracks the guides, `engineering-framework/` and `product-knowledge/`. `repos/` and `source-material/` are never committed here (each project under `repos/` is its own git repo).
```
git clone <remote-url> AIIDF
```
(Use your organisation's remote URL. No remote is configured yet.)

**Start:** `engineering-framework/SETUP.md`. Then `cd engineering-framework` and run `claude`.
