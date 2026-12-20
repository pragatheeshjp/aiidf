# AIIDF: Artificial Intelligence Integrated Development Framework

Our workspace for AI-assisted development with Claude Code.

```
AIIDF/
├── README.md                       you are here
├── FRAMEWORK-GUIDE.md              framework anatomy, how Claude loads it, permissions, test results
├── PRODUCT-KNOWLEDGE-GUIDE.md      how the product-knowledge base is organised and kept current
├── KNOWLEDGE-BOOTSTRAP-PROMPT.md   prompt used to build the knowledge base from source material
├── engineering-framework/          the framework: run `claude` from here
├── product-knowledge/              curated product knowledge (its own git repo, pulled in separately; empty here)
├── repos/                          product projects, one git repo each, cloned in (empty here)
└── source-material/                raw inputs (read-only reference, not tracked here)
```

**One git repo for the structure.** This repo tracks the guides and `engineering-framework/`. `repos/`, `product-knowledge/` and `source-material/` are always present but empty (placeholder files only); their content is pulled from their own git repos and never committed here.
```
git clone <aiidf-remote-url> AIIDF                    # structure + framework
git clone <project-remote-url> AIIDF/repos/<project>  # one per project
```
Product knowledge is pulled into the placeholder folder separately: see `engineering-framework/SETUP.md` step 2. (No remotes are configured yet.)

**Start:** `engineering-framework/SETUP.md`. Then `cd engineering-framework` and run `claude`.
