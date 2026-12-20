# AIIDF: Artificial Intelligence Integrated Development Framework

Our workspace for AI-assisted development with Claude Code.

```
AIIDF/
├── README.md                       you are here
├── FRAMEWORK-GUIDE.md              framework anatomy, how Claude loads it, permissions, test results
├── PRODUCT-KNOWLEDGE-GUIDE.md      how the product-knowledge base is organised and kept current
├── KNOWLEDGE-BOOTSTRAP-PROMPT.md   prompt used to build the knowledge base from source material
├── engineering-framework/          the framework (own git repo): run `claude` from here
├── product-knowledge/              curated product knowledge (own git repo)
├── repos/                          product projects, one git repo each
└── source-material/                raw inputs (read-only reference)
```

**Three git repos make up the workspace.** This repo holds the guides. The framework and the knowledge base are separate repos cloned inside it; `repos/` and `source-material/` are never committed here.
```
git clone <github-owner>/aiidf.git AIIDF
cd AIIDF
git clone <github-owner>/engineering-framework.git
git clone <github-owner>/product-knowledge.git
```
(Use your organisation's remote URLs.)

**Start:** `engineering-framework/SETUP.md`. Then `cd engineering-framework` and run `claude`.
