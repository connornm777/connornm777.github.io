# connornm777.github.io

    ./blog write my-article     open it in nvim (starts a draft if it's new)
    ./blog preview              see the site and drafts at localhost:8000
    ./blog publish my-article   put it online

Articles are Markdown files. You never touch HTML: GitHub builds it after each push.

- `articles/` is published, `drafts/` is not
- `images/my-article/` holds pictures for that article: `![](/images/my-article/cat.jpg)`
- `theme/` is the look of the site

Every article starts with its title, tags and date:

    ---
    title: "My article"
    tags: [physics]
    date: 2026-12-29
    ---

Math is LaTeX, `$x^2$` in a sentence or `$$x^2$$` on its own line. Use `aligned` with
`\\` to break long equations. If an equation has a mistake, publishing stops and
shows where.

You need nvim, git, and for previews pandoc and python3 (`brew install pandoc` or
`apt install pandoc`).
