# How to write an article

Open a terminal in this folder (`cd connornm777.github.io`).

**1. Write it.** Pick a short name with lowercase letters, digits and dashes:

    ./blog write my-article

This opens nvim. Change the title and tags at the top, write below the second `---`,
then save and quit with `:wq`. It is a draft, so nobody sees it on the site yet. Run
the same command to keep working on it.

**2. Publish it.**

    ./blog publish my-article

About a minute later it is at `https://connornm777.github.io/my-article/` and on the
homepage. To change it later, repeat both steps.

## What to type

    ## A heading

    Normal text, **bold**, *italic*, [a link](https://example.com).

    - a list

    ![](/images/my-article/cat.jpg)

    Math in a sentence, $x^2$, or on its own line:

    $$ \frac{\partial f}{\partial x} $$

Put pictures in the folder `images/my-article/` before you publish.

## See it before publishing (optional)

Install pandoc once (`brew install pandoc` on a Mac, `sudo apt install pandoc` on
Ubuntu), then run `./blog preview` and open http://localhost:8000. With pandoc
installed, publishing also catches broken equations first.

## If a published article does not show up

Look at the [Actions page](https://github.com/connornm777/connornm777.github.io/actions).
A red mark means something is wrong in an article, usually an equation, and the site
stays as it was. Click it to see which one, fix it, and publish again.

## What the folders are

`articles/` is published, `drafts/` is not, `images/` is pictures, `games/` is
the games, and `theme/` is how the site looks.

To add a game, put it in its own folder, like `games/my-game/index.html`, and add a
link to it in `theme/index.html`.
