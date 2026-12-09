# Wiki publishing

The Wiki is user space. Keep installation, operation, backup, restore and
troubleshooting pages in `wiki/`; keep contracts, implementation notes, examples
and test instructions under `development/`.

`.github/workflows/wiki-sync.yml` publishes `wiki/*.md` and `wiki/images/` after
matching pushes to `main` (or via manual `workflow_dispatch` from `main`).
Enable the repository Wiki, create its first page, and configure
the `WIKI_TOKEN` Actions secret with write access to that Wiki repository.
Without the secret, synchronization is skipped with a notice. No token belongs
in the USB package.

`tools/sync-wiki.sh` replaces the published Markdown set and `wiki/images/` with the reviewed source
set, including deleting pages or images removed from `wiki/`. Moving developer pages here
therefore removes them from the published Wiki on the next successful sync.
Keep Home and the sidebar limited to user pages.
